import '@fontsource-variable/inter';
import * as THREE from 'three';
import { BANK, matcher, promptFor, answerName } from './questions.js';
import { MULTIPLIERS, dateKey, puzzleNumber, pickDaily, pickPractice, loadState, saveDay, streak } from './daily.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

// ---------------------------------------------------------------------------
// Tunables. The model is in millimetres (body height ~1710).
// ---------------------------------------------------------------------------
const SCORE = {
  hit: 100, // tap lands on the target itself
  missMax: 85, // best possible score for a near miss (touching the target's neighbour)
  // A miss decays as exp(-distance / falloff). The falloff grows with the target,
  // so 10 mm off a wrist bone costs far more than 10 mm off the femur.
  falloffPerSize: 0.5, // falloff = this x the target's characteristic size (mm)
  falloffMin: 8,
  falloffMax: 70,
  pointFalloffMm: 30, // for surface landmarks defined as a point
  wrongLayer: 0.7, // multiplier when the tap was made on the wrong layer
  regionMax: 30, // most a miss can earn just for being in the right part of the body
  regionFalloffMm: 180, // how fast that fades with distance from the target
  skinSlackMm: 15, // surface answers: how far to the side of the structure beneath still counts as a hit
  skinDepthMm: 25, // surface answers: how much deeper than its shallowest point the structure may sit
};

// The five questions in play: set from the daily puzzle (or a practice deal) at start.
let QUESTIONS = [];

const LAYER_FILES = { surface: 'skin', muscle: 'muscle', skeleton: 'bone', organs: 'organ', vessels: 'vessel' };
const LAYER_LABEL = { surface: 'surface', muscle: 'muscle', skeleton: 'skeleton', organs: 'organs', vessels: 'vessels' };

// Sheets of fascia wrap whole muscle groups and hide the muscles beneath.
const HIDE = /\bfascia\b|retinaculum/i;
// Organ-layer wrappers and duplicates: membranes that cover the organs beneath them,
// linings that sit inside an organ, and liver segments that overlap the whole liver.
// Lymph nodes are left out for now: hundreds of bead-sized structures that belong to a
// lymphatic layer of their own.
const HIDE_ORGAN = /^Pleura$|omentum$|^Mesocolon$|^Meso-appendix$|^Mucosa of|segment of liver|nodes?(\.[lr])?$|^Node of/i;
const TENDON = /tendon|aponeurosis|tarsus|trochlea|ligament|sheath|tract|band|linea alba|galea/i;

// ---------------------------------------------------------------------------
// Renderer, camera, controls
// ---------------------------------------------------------------------------
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x000000, 0);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 10, 20000);
const HOME_TARGET = new THREE.Vector3(0, 900, 0);
camera.position.set(0, 950, 4200);

const controls = new OrbitControls(camera, canvas);
controls.target.copy(HOME_TARGET);
controls.enableDamping = true;
controls.dampingFactor = 0.12;
controls.minDistance = 120;
controls.maxDistance = 5200;
controls.zoomToCursor = true;
controls.update();

let dirty = true;
controls.addEventListener('change', () => (dirty = true));

let resizeTarget = null; // set once the outline pass exists
function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // Keep the whole figure in view on tall, narrow phone screens.
  camera.fov = w / h < 0.7 ? 40 : 32;
  camera.updateProjectionMatrix();
  if (resizeTarget) resizeTarget();
  dirty = true;
}
window.addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------------------
// Painted-plate look.
// Each structure is shaded like a painted anatomical illustration. Alongside the
// colour, every pixel records its surface normal, a per-structure id and its depth,
// which the outline pass below turns into drawn lines.
// ---------------------------------------------------------------------------
const VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vW;
  varying vec3 vNw;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vec4 mv = viewMatrix * world;
    vW = world.xyz;
    vNw = mat3(modelMatrix) * normal;
    vN = normalMatrix * normal;
    vV = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;

// Painted-illustration shading: smooth light-to-shadow modelling with a soft
// drawn core-shadow edge, a rim that darkens toward the outline, a small sheen,
// and, on muscle, fibres that run along the muscle and pale into tendon at its ends.
const FRAG = /* glsl */ `
  layout(location = 1) out highp vec4 gData;
  uniform vec3 uColor;
  uniform vec3 uShadow;
  uniform vec3 uTendonColor;
  uniform vec3 uInk;
  uniform vec3 uPaper;
  uniform float uGhost;
  uniform float uSoft;
  uniform float uId;
  uniform float uPx;
  uniform float uDim;
  uniform float uKind; // 0 plain, 1 muscle, 2 tendon
  uniform float uSpec;
  uniform vec3 uAxis;
  uniform vec3 uAxis2;
  uniform vec3 uCenter;
  uniform float uHalf;
  uniform float uTendon;
  uniform float uSeed;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vW;
  varying vec3 vNw;

  float hash1(float x) { return fract(sin(x * 127.1 + uSeed * 311.7) * 43758.5453); }

  // One family of fibre lines. s counts fibres across the muscle; each fibre gets its
  // own offset and width so the lines look drawn rather than ruled. Lines fade out
  // when they would be finer than a pixel.
  float fibres(float s, out float cell) {
    float fw = fwidth(s);
    float i = floor(s);
    cell = hash1(i);
    float centre = 0.3 + 0.4 * cell;
    float w = 0.05 + 0.09 * hash1(i * 1.7 + 3.1);
    float line = 1.0 - smoothstep(w, w + fw * 1.3 + 0.02, abs(fract(s) - centre));
    return line * (1.0 - smoothstep(0.3, 0.7, fw));
  }

  void main() {
    vec3 n = normalize(vN);
    if (!gl_FrontFacing) n = -n;
    vec3 v = normalize(vV);
    float ndv = clamp(dot(n, v), 0.0, 1.0);
    if (uGhost > 0.5) {
      float a = smoothstep(0.72, 0.97, 1.0 - ndv) * 0.45 + pow(1.0 - ndv, 2.5) * 0.18;
      gl_FragColor = vec4(uInk, a);
      gData = vec4(0.0);
      #include <colorspace_fragment>
      return;
    }

    vec3 L = normalize(vec3(-0.6, 0.55, 0.55));
    float diff = dot(n, L) * 0.5 + 0.5;
    float shade = smoothstep(0.18, 0.82, diff);
    shade = mix(shade, smoothstep(0.42, 0.5, diff), 0.25);
    float rim = smoothstep(0.0, 0.6, ndv);

    vec3 base = uColor;
    float lines = 0.0;
    if (uKind > 0.5) {
      vec3 rel = vW - uCenter;
      // Fibre lines are slices through the muscle that all contain its long axis. A
      // single set of slices smears into wood-grain rings wherever the surface runs
      // parallel to them, so there are two sets at right angles and each pixel uses
      // whichever cuts its surface more squarely.
      vec3 nw = normalize(vNw);
      vec3 g1 = normalize(uAxis2 + 0.62 * cross(uAxis, uAxis2));
      vec3 g2 = cross(uAxis, g1);
      float d1 = dot(nw, g1);
      float d2 = dot(nw, g2);
      float pick = smoothstep(-0.2, 0.2, d2 * d2 - d1 * d1);
      float bA, bB, strand;
      float coarse = mix(fibres(dot(rel, g2) / 7.0, bB), fibres(dot(rel, g1) / 7.0, bA), pick);
      float fine = mix(fibres(dot(rel, g2) / 2.4 + 11.3, strand), fibres(dot(rel, g1) / 2.4 + 11.3, strand), pick);
      float bundle = mix(bB, bA, pick);
      if (uKind < 1.5) {
        // Muscle belly: each muscle and each bundle is a slightly different red,
        // and the ends pale into tendon along a ragged, interleaved edge.
        float along = abs(dot(rel, uAxis)) / uHalf;
        float tendon = uTendon * smoothstep(0.62, 0.92, along + (bundle - 0.5) * 0.16);
        base *= 0.92 + 0.16 * hash1(uId);
        base = mix(base, base * vec3(1.08, 0.9, 0.86), bundle * 0.35);
        base = mix(base, uTendonColor, tendon);
        lines = max(coarse * 0.5, fine * 0.32) * (1.0 - 0.5 * tendon);
      } else {
        lines = max(coarse * 0.24, fine * 0.15);
      }
    }

    vec3 col = base * mix(uShadow, vec3(1.0), shade);
    col *= mix(0.72, 1.0, rim);
    col = mix(col, col * uShadow * 0.8, lines);
    col += pow(max(dot(n, normalize(L + v)), 0.0), 28.0) * uSpec * vec3(1.0, 0.96, 0.9);
    col = mix(col, uPaper, uDim); // everything but the answer fades back during the reveal
    gl_FragColor = vec4(col, 1.0);
    // Skin of the groin is flagged (by offsetting the stored normal) so the outline pass
    // draws its lines faint and thin: modelled by shading, like the chest, not inked.
    float soft = uSoft * step(abs(vW.x), 52.0) * step(690.0, vW.y) * step(vW.y, 862.0) * step(-25.0, vW.z);
    gData = vec4(n.x + 4.0 * soft, n.y, uId, length(vV));
    #include <colorspace_fragment>
  }`;

const INK = new THREE.Color('#2b1d17');
const uPx = { value: renderer.getPixelRatio() };
const uDim = { value: 0 };
const uPaper = { value: new THREE.Color('#f4f1ea') };
const uTendonColor = { value: new THREE.Color('#f3e6cf') };
function plate(color, opts = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uShadow: { value: new THREE.Vector3(...(opts.shadow || [0.75, 0.7, 0.7])) }, // tint multiplied into the shadows
      uTendonColor,
      uInk: { value: INK },
      uGhost: { value: opts.ghost ? 1 : 0 },
      uSoft: { value: opts.soft ? 1 : 0 },
      uId: { value: 0 },
      uPx,
      uDim: opts.noDim ? { value: 0 } : uDim,
      uPaper,
      uKind: { value: opts.kind || 0 },
      uSpec: { value: opts.spec || 0 },
      uAxis: { value: new THREE.Vector3(0, 1, 0) },
      uAxis2: { value: new THREE.Vector3(1, 0, 0) },
      uCenter: { value: new THREE.Vector3() },
      uHalf: { value: 1 },
      uTendon: { value: 0 },
      uSeed: { value: 0 },
    },
    side: opts.double ? THREE.DoubleSide : THREE.FrontSide,
    transparent: !!opts.ghost,
    depthWrite: !opts.ghost,
    depthTest: !opts.ghost,
  });
}

function sizeTarget() {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  target.setSize(size.x, size.y);
  inkPass.uniforms.uTexel.value.set(1 / size.x, 1 / size.y);
}

const REVEAL_A = new THREE.Color('#2563eb');
const REVEAL_B = new THREE.Color('#8fd3ff');
// On the vessel layer blue already means "vein", so the answer pulses green there.
const REVEAL_VESSEL_A = new THREE.Color('#12a150');
const REVEAL_VESSEL_B = new THREE.Color('#a7f3c0');
const DIM_AMOUNT = 0.62;

const MAT = {
  // Skin is double-sided so seams between skin patches never show the page through.
  skin: plate('#ecc0a2', { double: true, shadow: [0.72, 0.56, 0.52], spec: 0.05, soft: true }),
  muscle: plate('#d2543d', { double: true, kind: 1, shadow: [0.6, 0.4, 0.42], spec: 0.2 }),
  tendon: plate('#f0e3cc', { double: true, kind: 2, shadow: [0.8, 0.77, 0.8], spec: 0.12 }),
  bone: plate('#f1e5c7', { shadow: [0.68, 0.59, 0.47], spec: 0.1 }),
  reveal: plate('#2563eb', { double: true, noDim: true, shadow: [0.62, 0.68, 0.85], spec: 0.15 }),
  ghost: plate('#000000', { ghost: true }),
};

// The model has no fibre-direction data, so each structure's long axis stands in for
// it: the direction its vertices spread the most. That is right for the strap-like
// muscles of the limbs and only approximate for fan-shaped ones (pectoralis, deltoid).
function principalAxes(mesh) {
  const pos = mesh.geometry.attributes.position;
  const step = Math.max(1, Math.floor(pos.count / 400));
  const pts = [];
  const mean = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += step) {
    const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    pts.push(p);
    mean.add(p);
  }
  mean.divideScalar(pts.length);
  const d = new THREE.Vector3();
  const dominant = (exclude) => {
    const c = [0, 0, 0, 0, 0, 0]; // xx xy xz yy yz zz
    for (const p of pts) {
      d.copy(p).sub(mean);
      if (exclude) d.addScaledVector(exclude, -d.dot(exclude));
      c[0] += d.x * d.x; c[1] += d.x * d.y; c[2] += d.x * d.z;
      c[3] += d.y * d.y; c[4] += d.y * d.z; c[5] += d.z * d.z;
    }
    const v = new THREE.Vector3(0.31, 0.74, 0.59);
    let value = 0;
    for (let i = 0; i < 28; i++) {
      v.set(c[0] * v.x + c[1] * v.y + c[2] * v.z, c[1] * v.x + c[3] * v.y + c[4] * v.z, c[2] * v.x + c[4] * v.y + c[5] * v.z);
      value = v.length();
      if (value < 1e-9) break;
      v.divideScalar(value);
    }
    return { v, value };
  };
  const first = dominant(null);
  const second = dominant(first.v);
  second.v.addScaledVector(first.v, -second.v.dot(first.v)).normalize();
  let lo = Infinity, hi = -Infinity;
  for (const p of pts) {
    const t = d.copy(p).sub(mean).dot(first.v);
    lo = Math.min(lo, t);
    hi = Math.max(hi, t);
  }
  return {
    axis: first.v,
    axis2: second.v,
    center: mean.addScaledVector(first.v, (lo + hi) / 2),
    half: Math.max((hi - lo) / 2, 1),
    elongation: Math.sqrt(first.value / Math.max(second.value, 1e-6)),
  };
}

// Materials are shared, so each mesh hands over its own id, fibre axes and tendon
// amount just before it is drawn.
let nextId = 1;
function tagForOutline(mesh) {
  const id = nextId++;
  const a = principalAxes(mesh);
  // Only clearly elongated muscles get tendon-coloured ends.
  const tendon = mesh.userData.baseMaterial === MAT.muscle ? THREE.MathUtils.smoothstep(a.elongation, 1.6, 3.0) : 0;
  const seed = (id * 0.6180339) % 1;
  mesh.onBeforeRender = (_r, _s, _c, _g, material) => {
    const u = material.uniforms;
    if (!u || !u.uId) return;
    u.uId.value = id;
    u.uAxis.value.copy(a.axis);
    u.uAxis2.value.copy(a.axis2);
    u.uCenter.value.copy(a.center);
    u.uHalf.value = a.half;
    u.uTendon.value = tendon;
    u.uSeed.value = seed;
    material.uniformsNeedUpdate = true;
  };
}

// ---------------------------------------------------------------------------
// Outline pass: ink wherever the structure id, depth or surface direction jumps
// ---------------------------------------------------------------------------
const OVERLAY = 1; // three.js layer for things drawn on top: pin, answer marker, body ghost
const canOutline = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
const target = new THREE.WebGLRenderTarget(4, 4, { count: 2, samples: 4, type: THREE.HalfFloatType });
target.textures[1].minFilter = target.textures[1].magFilter = THREE.NearestFilter;

const inkPass = new THREE.ShaderMaterial({
  uniforms: {
    tColor: { value: target.textures[0] },
    tData: { value: target.textures[1] },
    uTexel: { value: new THREE.Vector2() },
    uSil: { value: 1 },
    uInk: { value: INK },
    uPx,
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tColor;
    uniform sampler2D tData;
    uniform vec2 uTexel;
    uniform vec3 uInk;
    uniform float uPx;
    uniform float uSil;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    // Reads the data texture, taking the "soft lines" flag back out of the normal.
    float soft = 0.0;
    vec4 data(vec2 uv) {
      vec4 d = texture2D(tData, uv);
      float f = step(2.0, d.r);
      soft = max(soft, f);
      d.r -= 4.0 * f;
      return d;
    }
    void main() {
      vec4 col = texture2D(tColor, vUv);
      vec4 c = data(vUv);
      vec2 o = uTexel * uPx * 0.5;
      vec4 s1 = data(vUv + vec2(o.x, 0.0));
      vec4 s2 = data(vUv - vec2(o.x, 0.0));
      vec4 s3 = data(vUv + vec2(0.0, o.y));
      vec4 s4 = data(vUv - vec2(0.0, o.y));
      // Interior lines: between structures, at depth steps and at sharp creases.
      float idE = max(max(abs(s1.b - c.b), abs(s2.b - c.b)), max(abs(s3.b - c.b), abs(s4.b - c.b)));
      idE = smoothstep(0.1, 0.45, idE);
      float dE = smoothstep(0.004, 0.012, abs(s1.a + s2.a + s3.a + s4.a - 4.0 * c.a) / max(c.a, 1.0));
      float nE = max(max(distance(s1.rg, c.rg), distance(s2.rg, c.rg)), max(distance(s3.rg, c.rg), distance(s4.rg, c.rg)));
      nE = smoothstep(0.4, 0.85, nE) * 0.75;
      float inner = max(idE, max(dE, nE));
      // Silhouette: a heavier line where the figure meets the page.
      vec2 o2 = uTexel * uPx * 1.3;
      float m0 = step(0.5, c.b);
      float sil = abs(step(0.5, data(vUv + vec2(o2.x, 0.0)).b) - m0);
      sil = max(sil, abs(step(0.5, data(vUv - vec2(o2.x, 0.0)).b) - m0));
      sil = max(sil, abs(step(0.5, data(vUv + vec2(0.0, o2.y)).b) - m0));
      sil = max(sil, abs(step(0.5, data(vUv - vec2(0.0, o2.y)).b) - m0));
      // uSil is 0 on the vessel layer: a heavy outline would swallow tubes that are only
      // a pixel or two wide, so there the lines stay inside each vessel.
      float edge = max(inner * 0.92, sil * uSil) * mix(m0, 1.0, uSil) * mix(1.0, 0.3, soft);
      vec3 base = col.a > 0.001 ? col.rgb / col.a : uInk;
      // Interior lines are a deep shade of the colour they sit on, as in a painted plate;
      // the silhouette is full ink.
      vec3 lineCol = mix(base * mix(0.38, 0.2, uSil), uInk, max(sil, 1.0 - m0) * uSil);
      lineCol = mix(lineCol, (col.a > 0.001 ? base : vec3(0.75, 0.55, 0.47)) * 0.6, soft);
      vec3 rgb = mix(base, lineCol, edge);
      float a = max(col.a, edge);
      gl_FragColor = vec4(rgb * a, a);
      #include <colorspace_fragment>
    }`,
  depthTest: false,
  depthWrite: false,
  blending: THREE.NoBlending,
});
const inkScene = new THREE.Scene();
const inkQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), inkPass);
inkQuad.frustumCulled = false;
inkScene.add(inkQuad);
const inkCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
resizeTarget = sizeTarget;
sizeTarget();
renderer.info.autoReset = false;

function renderFrame() {
  renderer.info.reset();
  if (!canOutline) {
    camera.layers.enableAll();
    renderer.render(scene, camera);
    return;
  }
  camera.layers.set(0);
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  renderer.render(inkScene, inkCamera);
  renderer.autoClear = false;
  camera.layers.set(OVERLAY);
  renderer.render(scene, camera);
  renderer.autoClear = true;
}

// ---------------------------------------------------------------------------
// Model loading
// ---------------------------------------------------------------------------
const layers = {}; // name -> { group, meshes[] }
const landmarks = {};
let ghostSkin = null;
let activeLayer = 'surface';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

// Organ colours follow the conventions of anatomical plates. First match wins.
const ORGAN_COLORS = [
  [/atrium|ventricle|leaflet|papillary/i, '#c23b2e'],
  [/lobe of (right|left) lung/i, '#eba9a4'],
  [/bronch|trachea|epiglottis/i, '#e8e1cf'],
  [/^liver$/i, '#96503a'],
  [/gallbladder|bile duct/i, '#6f9b4c'],
  [/pancrea/i, '#e8c676'],
  [/spleen/i, '#80405c'],
  [/suprarenal/i, '#e2b04e'],
  [/kidney/i, '#a44d3f'],
  [/renal pelvis|ureter|bladder|urethra/i, '#ead28f'],
  [/nodes?(\.[lr])?$|node of|tonsil|thymus/i, '#9fc48c'],
  [/tongue/i, '#d8736a'],
  [/colon|appendix|taenia/i, '#d9987c'],
  [/jejunum|duodenum|ileum/i, '#eaa893'],
  [/stomach|oesophagus|pharynx|palate|gingiva|uvula/i, '#e39f8b'],
  [/thyroid|gland|hypophysis/i, '#d98d78'],
  [/testis|epididymis|deferens|seminal|prostate|ejaculatory|penis/i, '#dcaa9c'],
];
const tinted = new Map();
function tint(color, opts) {
  if (!tinted.has(color)) tinted.set(color, plate(color, opts));
  return tinted.get(color);
}

function materialFor(layer, label, group) {
  if (layer === 'surface') return MAT.skin;
  if (layer === 'skeleton') return MAT.bone;
  if (layer === 'muscle') return TENDON.test(label) ? MAT.tendon : MAT.muscle;
  if (layer === 'organs') {
    const hit = ORGAN_COLORS.find(([re]) => re.test(label));
    return tint(hit ? hit[1] : '#dba08f', { double: true, shadow: [0.66, 0.5, 0.5], spec: 0.25 });
  }
  // Vessels: arteries red, veins blue. Small branches are only named in their parent
  // group. The pulmonary circuit is the exception: its arteries carry blue blood.
  const text = `${label} ${group}`;
  let vein = /vein|vena|venous|sinus/i.test(label) || (!/arter|aort|trunk|arch/i.test(label) && /vein|vena|venous|sinus/i.test(group));
  if (/pulmonary/i.test(text)) vein = !vein;
  return vein
    ? tint('#3f72b8', { double: true, shadow: [0.58, 0.64, 0.82], spec: 0.25 })
    : tint('#d63a2d', { double: true, shadow: [0.6, 0.4, 0.42], spec: 0.25 });
}

async function loadLayer(name) {
  const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/${LAYER_FILES[name]}.glb`);
  const group = gltf.scene;
  const meshes = [];
  group.updateMatrixWorld(true);
  group.traverse((o) => {
    if (!o.isMesh) return;
    o.userData.layer = name;
    // GLTFLoader strips dots and spaces from node names; the original is kept in userData.
    o.userData.label = o.userData.name || o.name;
    o.userData.group = o.userData.group_en || '';
    o.material = materialFor(name, o.userData.label, o.userData.group);
    o.userData.baseMaterial = o.material;
    if (HIDE.test(o.userData.label) || (name === 'organs' && HIDE_ORGAN.test(o.userData.label))) {
      o.visible = false;
      return;
    }
    if (name === 'surface') MANNEQUIN ? mannequinize(o) : smoothNormals(o);
    o.geometry.computeBoundsTree();
    tagForOutline(o);
    meshes.push(o);
  });
  group.visible = false;
  scene.add(group);
  layers[name] = { group, meshes };
}

// The source skin is an anatomically explicit male figure. For the surface layer we
// want a neutral mannequin, so the groin is relaxed into a smooth membrane: every
// vertex in the region is repeatedly moved to the average of its neighbours while
// the surrounding skin stays fixed.
const MANNEQUIN_MOVE_MM = 9;
// The surface figure is shown as modelled. ?figure=mannequin brings back the smoothed version.
const MANNEQUIN = new URLSearchParams(location.search).get('figure') === 'mannequin';
function mannequinize(mesh) {
  const g = mesh.geometry;
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const idx = g.index;
  const M = mesh.matrixWorld;
  const inv = M.clone().invert();
  const v = new THREE.Vector3();
  const P = new Float32Array(pos.count * 3);
  const region = [];
  const inRegion = new Uint8Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(M);
    P.set([v.x, v.y, v.z], i * 3);
    if (Math.abs(v.x) < 46 && v.y > 690 && v.y < 852 && v.z > -70) {
      inRegion[i] = 1;
      region.push(i);
    }
  }
  const near = new Map(region.map((i) => [i, new Set()]));
  // The skin is stitched from separate patches whose rims are not welded together.
  // Rim vertices (on an edge used by only one triangle) must stay put, otherwise a
  // patch has nothing holding it and shrinks away, leaving a hole.
  const edgeUse = new Map();
  for (let t = 0; t < idx.count; t += 3) {
    const tri = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
    for (const a of tri) if (inRegion[a]) for (const b of tri) if (b !== a) near.get(a).add(b);
    if (!tri.some((i) => inRegion[i])) continue;
    for (let e = 0; e < 3; e++) {
      const a = tri[e], b = tri[(e + 1) % 3];
      const key = a < b ? a * pos.count + b : b * pos.count + a;
      edgeUse.set(key, (edgeUse.get(key) || 0) + 1);
    }
  }
  const rim = new Set();
  for (const [key, n] of edgeUse) if (n === 1) { rim.add(Math.floor(key / pos.count)); rim.add(key % pos.count); }
  const relax = (lists, iterations) => {
    for (let iter = 0; iter < iterations; iter++) {
      for (const [i, ns] of lists) {
        let x = 0, y = 0, z = 0;
        for (const n of ns) { x += P[n * 3]; y += P[n * 3 + 1]; z += P[n * 3 + 2]; }
        P[i * 3] = x / ns.length; P[i * 3 + 1] = y / ns.length; P[i * 3 + 2] = z / ns.length;
      }
    }
  };
  // Trial run over the whole box: skin that is already smooth (inner thighs, lower
  // belly) barely moves, while the protruding parts move a lot. Only those, plus a
  // few rings of neighbours for a soft blend, are relaxed for real.
  const P0 = P.slice();
  const all = region.filter((i) => !rim.has(i)).map((i) => [i, [...near.get(i)]]);
  relax(all, 400);
  let chosen = new Set(all.map(([i]) => i).filter((i) => Math.hypot(P[i * 3] - P0[i * 3], P[i * 3 + 1] - P0[i * 3 + 1], P[i * 3 + 2] - P0[i * 3 + 2]) > MANNEQUIN_MOVE_MM));
  for (let ring = 0; ring < 3; ring++) {
    const grown = new Set(chosen);
    for (const i of chosen) for (const n of near.get(i)) if (inRegion[n] && !rim.has(n)) grown.add(n);
    chosen = grown;
  }
  P.set(P0);
  relax(all.filter(([i]) => chosen.has(i)), 1500);
  region.length = 0;
  region.push(...chosen);
  console.log(`[anatap] mannequin: relaxed ${chosen.size} of ${region.length} skin vertices in the box, ${rim.size} rim vertices held`);
  for (const i of region) {
    v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).applyMatrix4(inv);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  if (pos.data) pos.data.needsUpdate = true;

  smoothNormals(mesh, P);
}

// The stored skin normals are 8-bit, which shows as small dark facets where patches
// of the mesh meet, so they are rebuilt in float from the triangles. P is the
// world-space vertex positions, if already to hand.
function smoothNormals(mesh, P) {
  const g = mesh.geometry;
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const idx = g.index;
  const v = new THREE.Vector3();
  if (!P) {
    P = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      P.set([v.x, v.y, v.z], i * 3);
    }
  }
  const N = new Float32Array(pos.count * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < idx.count; t += 3) {
    const ia = idx.getX(t), ib = idx.getX(t + 1), ic = idx.getX(t + 2);
    a.fromArray(P, ia * 3); b.fromArray(P, ib * 3); c.fromArray(P, ic * 3);
    b.sub(a); c.sub(a); b.cross(c);
    for (const i of [ia, ib, ic]) { N[i * 3] += b.x; N[i * 3 + 1] += b.y; N[i * 3 + 2] += b.z; }
  }
  for (let i = 0; i < pos.count; i++) {
    v.fromArray(N, i * 3).normalize();
    nor.setXYZ(i, v.x, v.y, v.z);
  }
  nor.needsUpdate = true;
  if (nor.data) nor.data.needsUpdate = true;
  g.computeBoundingBox();
  g.computeBoundingSphere();
}

function findNoseTip(skin) {
  // Most anterior skin vertex on the head. +Z is anterior, +Y is up.
  const pos = skin.geometry.attributes.position;
  const v = new THREE.Vector3();
  const best = new THREE.Vector3(0, 0, -Infinity);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(skin.matrixWorld);
    if (v.y > 1500 && v.z > best.z) best.copy(v);
  }
  return best;
}

// ---------------------------------------------------------------------------
// Layers
// ---------------------------------------------------------------------------
const layerButtons = [...document.querySelectorAll('#layers button')];

function setLayer(name) {
  activeLayer = name;
  for (const [k, l] of Object.entries(layers)) l.group.visible = k === name;
  if (ghostSkin) ghostSkin.visible = name !== 'surface';
  inkPass.uniforms.uSil.value = name === 'vessels' ? 0 : 1;
  layerButtons.forEach((b) => b.classList.toggle('on', b.dataset.layer === name));
  document.getElementById('layers').style.setProperty('--i', Object.keys(LAYER_FILES).indexOf(name));
  // A pin belongs to the layer it was placed on.
  if (pin.visible && tap && tap.layer !== name && !revealed) clearPin();
  dirty = true;
}
layerButtons.forEach((b) => b.addEventListener('click', () => setLayer(b.dataset.layer)));

// ---------------------------------------------------------------------------
// Tap handling: a tap is a short press that doesn't move; anything else is a drag
// ---------------------------------------------------------------------------
const pin = new THREE.Mesh(
  new THREE.SphereGeometry(1, 20, 14),
  new THREE.MeshBasicMaterial({ color: '#111827', depthTest: false }),
);
pin.renderOrder = 11;
pin.visible = false;
scene.add(pin);
// White halo so the pin reads against red muscle as well as pale bone.
const halo = new THREE.Mesh(pin.geometry, new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false }));
halo.renderOrder = 10;
halo.scale.setScalar(1.45);
pin.add(halo);
pin.layers.set(OVERLAY);
halo.layers.set(OVERLAY);

// Answer markers for surface questions, which have no structure of their own to light up.
const markerMaterial = new THREE.MeshBasicMaterial({ color: '#2563eb', depthTest: false });
const haloMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false });
const markers = Array.from({ length: 4 }, () => {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(1, 20, 14),
    markerMaterial,
  );
  m.renderOrder = 9;
  m.layers.set(OVERLAY);
  const ring = new THREE.Mesh(m.geometry, haloMaterial);
  ring.renderOrder = 8;
  ring.scale.setScalar(1.4);
  ring.layers.set(OVERLAY);
  m.add(ring);
  m.visible = false;
  scene.add(m);
  return m;
});

// Tap picking: how far around the touched point to look for something nearer the
// camera, and how much nearer (mm) it must be before it wins.
const coarse = window.matchMedia('(pointer: coarse)').matches;
const PICK = { radiusPx: { touch: 12, mouse: 4 }, behindMm: 12 };
const raycaster = new THREE.Raycaster();
raycaster.firstHitOnly = true;
const pointers = new Map();
let tap = null; // { point, mesh, layer }
let revealed = false;
let ready = false;

canvas.addEventListener('pointerdown', (e) => {
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), moved: false, multi: pointers.size > 0 });
  if (pointers.size > 1) pointers.forEach((p) => (p.multi = true));
});
canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) p.moved = true;
});
canvas.addEventListener('pointercancel', (e) => pointers.delete(e.pointerId));
canvas.addEventListener('pointerup', (e) => {
  const p = pointers.get(e.pointerId);
  pointers.delete(e.pointerId);
  if (!p || p.moved || p.multi || performance.now() - p.t > 600) return;
  if (!ready || revealed) return;
  placePin(e.clientX, e.clientY);
});

function placePin(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const cast = (dx, dy) => {
    const ndc = new THREE.Vector2(((clientX + dx - rect.left) / rect.width) * 2 - 1, -((clientY + dy - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.intersectObjects(layers[activeLayer].meshes, false)[0];
  };
  // A fingertip is wider than a small bone. If the exact point slips past the edge of
  // something in the foreground and lands on a structure well behind it (or on nothing),
  // take the foreground structure: that is what the player saw under their finger.
  let hit = cast(0, 0);
  const reach = PICK.radiusPx[coarse ? 'touch' : 'mouse'];
  let front = null;
  for (const r of [reach / 2, reach]) {
    for (let i = 0; i < 8; i++) {
      const h = cast(Math.cos((i * Math.PI) / 4) * r, Math.sin((i * Math.PI) / 4) * r);
      if (h && (!front || h.distance < front.distance)) front = h;
    }
    if (front && (!hit || hit.distance - front.distance > PICK.behindMm)) break;
  }
  if (front && (!hit || hit.distance - front.distance > PICK.behindMm)) hit = front;
  if (!hit) return;
  cast(0, 0); // leave the ray through the point actually touched
  tap = {
    point: hit.point.clone(),
    mesh: hit.object,
    layer: activeLayer,
    ray: raycaster.ray.clone(),
    normal: hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : raycaster.ray.direction.clone().negate(),
    depth: hit.distance,
  };
  pin.position.copy(hit.point);
  pin.visible = true;
  confirmBtn.hidden = false;
  dirty = true;
}

function clearPin() {
  tap = null;
  pin.visible = false;
  confirmBtn.hidden = true;
  dirty = true;
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------
const _local = new THREE.Vector3();
const _inv = new THREE.Matrix4();
const _hit = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 };

const _closest = new THREE.Vector3();

// Closest point on a mesh's surface to a world-space point. Returns the distance.
function closestOnMesh(worldPoint, mesh, out = _closest) {
  _inv.copy(mesh.matrixWorld).invert();
  _local.copy(worldPoint).applyMatrix4(_inv);
  mesh.geometry.boundsTree.closestPointToPoint(_local, _hit);
  out.copy(_hit.point).applyMatrix4(mesh.matrixWorld);
  return out.distanceTo(worldPoint);
}

// How far the line of sight through the tap passes from a mesh: 0 if it goes
// straight through. Used for wrong-layer taps, so that tapping the skin directly
// over a bone counts as "right place" rather than being charged for the depth.
function aimDistanceToMesh(ray, mesh, info) {
  _inv.copy(mesh.matrixWorld).invert();
  const localRay = ray.clone().applyMatrix4(_inv);
  if (mesh.geometry.boundsTree.raycastFirst(localRay, THREE.DoubleSide)) {
    if (info) info.along = -Infinity;
    return 0;
  }
  // Alternate between "nearest point on the mesh" and "nearest point on the ray".
  const onRay = tap.point.clone();
  const onMesh = new THREE.Vector3();
  let d = Infinity;
  for (let i = 0; i < 4; i++) {
    d = closestOnMesh(onRay, mesh, onMesh);
    ray.closestPointToPoint(onMesh, onRay);
  }
  d = Math.min(d, closestOnMesh(onRay, mesh, onMesh));
  if (info) info.along = onRay.distanceTo(ray.origin); // how far down the line of sight the near miss is
  return d;
}

// The structures that count as the answer. For a surface question these are the
// deeper structures whose overlying skin is the answer.
function answerMeshes(q) {
  if (q.point) return [];
  if (!q.meshes) {
    const where = q.over ? q.over.layer : q.layer;
    const test = matcher((q.over || q).match);
    q.meshes = layers[where].meshes.filter((m) => test(m.userData.label));
  }
  return q.meshes;
}
const sideOf = (mesh) => (mesh.userData.label.match(/\.([lr])$/) || [, 'mid'])[1];

// For a surface question: the skin point nearest the underlying structure on each
// side (where the answer marker goes), and how deep the structure sits there.
let skinPoints = null;
function skinOver(q) {
  if (q.skin) return q.skin;
  const skinMesh = layers.surface.meshes[0];
  if (!skinPoints) {
    const pos = skinMesh.geometry.attributes.position;
    skinPoints = Array.from({ length: pos.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(skinMesh.matrixWorld));
  }
  const sides = {};
  for (const m of answerMeshes(q)) (sides[sideOf(m)] ||= []).push(m);
  const points = [];
  let depth = Infinity;
  for (const group of Object.values(sides)) {
    const box = new THREE.Box3();
    group.forEach((m) => box.expandByObject(m));
    box.expandByScalar(90);
    let best = Infinity;
    let bestPoint = null;
    for (const p of skinPoints) {
      if (!box.containsPoint(p)) continue;
      for (const m of group) {
        const d = closestOnMesh(p, m);
        if (d < best) { best = d; bestPoint = p; }
      }
    }
    if (bestPoint) { points.push(bestPoint.clone()); depth = Math.min(depth, best); }
  }
  return (q.skin = { points, depth: Number.isFinite(depth) ? depth : 0 });
}

// Characteristic size of the target in mm: cube root of its bounding-box volume,
// taken per side (a muscle split into several parts counts as one structure).
function targetSize(q) {
  if (q.size) return q.size;
  const boxes = {};
  for (const m of answerMeshes(q)) (boxes[sideOf(m)] ||= new THREE.Box3()).expandByObject(m);
  const sizes = Object.values(boxes).map((b) => {
    const s = b.getSize(new THREE.Vector3());
    return Math.cbrt(s.x * s.y * s.z);
  });
  return (q.size = sizes.reduce((a, v) => a + v, 0) / sizes.length);
}

function falloffFor(q) {
  if (q.point) return q.falloffMm || SCORE.pointFalloffMm;
  return THREE.MathUtils.clamp(SCORE.falloffPerSize * targetSize(q), SCORE.falloffMin, SCORE.falloffMax);
}

const _inward = new THREE.Ray();
function scoreTap(q) {
  const rightLayer = tap.layer === q.layer;
  let distance;
  if (q.point) {
    const d = rightLayer ? tap.point.distanceTo(landmarks[q.point]) : tap.ray.distanceToPoint(landmarks[q.point]);
    distance = Math.max(0, d - q.radiusMm);
  } else {
    const targets = answerMeshes(q);
    if (!rightLayer) {
      // Judged by aim, so the depth between layers isn't counted as a miss.
      distance = targets.includes(tap.mesh) ? 0 : Math.min(...targets.map((m) => aimDistanceToMesh(tap.ray, m)));
    } else if (q.over) {
      // Skin tap: how far to the side of the structure beneath the tap is. The offset
      // to the structure's nearest point is split into "straight down through the skin"
      // (depth, which is free) and "sideways" (which is the miss).
      // A tap also can't be "over" something that is much deeper than the structure
      // ever sits, however the skin happens to be angled there.
      let best = Infinity;
      const nearest = new THREE.Vector3();
      const depth = skinOver(q).depth;
      for (const m of targets) {
        const d = closestOnMesh(tap.point, m, nearest);
        nearest.sub(tap.point);
        // Sideways is the lesser of two readings, because the offset to the nearest point
        // overstates it on a curved structure: the offset across the skin, and how far the
        // line straight in through the skin passes from the structure.
        _inward.origin.copy(tap.point).addScaledVector(tap.normal, 2);
        _inward.direction.copy(tap.normal).negate();
        const sideways = Math.min(
          nearest.addScaledVector(tap.normal, -nearest.dot(tap.normal)).length(),
          aimDistanceToMesh(_inward, m),
        );
        best = Math.min(best, Math.max(sideways - SCORE.skinSlackMm, d - depth - SCORE.skinDepthMm));
      }
      distance = Math.max(0, best);
    } else {
      distance = targets.includes(tap.mesh) ? 0 : Math.min(...targets.map((m) => closestOnMesh(tap.point, m)));
      // If the tap slipped past the target and landed on something behind it, the miss is
      // how far to the side the line of sight passed, not how deep the thing behind is.
      if (distance > 0) {
        const info = {};
        for (const m of targets) {
          const side = aimDistanceToMesh(tap.ray, m, info);
          if (side > 0 && info.along < tap.depth) distance = Math.min(distance, side);
        }
      }
    }
  }
  // A miss earns the larger of two things: closeness to the target itself (steep for a
  // small target), or a little for being in the right region of the body (shallow, and
  // the same for every target), so a far miss on a tiny structure isn't a flat zero.
  let base =
    distance === 0
      ? SCORE.hit
      : Math.max(SCORE.missMax * Math.exp(-distance / falloffFor(q)), SCORE.regionMax * Math.exp(-distance / SCORE.regionFalloffMm));
  if (!rightLayer) base *= SCORE.wrongLayer;
  return { distance, rightLayer, base: Math.round(base), points: Math.round(base) * q.mult };
}

// ---------------------------------------------------------------------------
// Game flow
// ---------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const confirmBtn = $('confirm');
const roundEl = $('round');
const questionEl = $('question');
const resultEl = $('result');
const summaryEl = $('summary');
const nextBtn = $('next');

const params = new URLSearchParams(location.search);
const TODAY = /^\d{4}-\d\d-\d\d$/.test(params.get('date') || '') ? params.get('date') : dateKey(); // ?date= is for testing
let mode = 'daily'; // or 'practice'
let round = 0;
let history = []; // per round: { id, base, points }
let highlighted = [];
let revealStart = 0;
let lit = false; // the answer is highlighted (partway through the reveal onward)

function prettyName(name) {
  const m = name.match(/^(.*)\.([lr])$/);
  return m ? `${m[1]} (${m[2] === 'l' ? 'left' : 'right'})` : name;
}

// A bank entry is playable if the model actually has something to tap for it.
const playable = (entry) => !!entry.point || answerMeshes({ ...entry }).length > 0;
const toRound = (entry, i) => ({ ...entry, ask: promptFor(entry), name: answerName(entry), mult: MULTIPLIERS[i] });

function startGame(nextMode) {
  mode = nextMode;
  QUESTIONS = (mode === 'daily' ? pickDaily(TODAY, BANK, playable) : pickPractice(BANK, playable)).map(toRound);
  history = [];
  if (mode === 'daily') {
    // Pick up where the player left off; a finished day goes straight to the summary.
    const saved = loadState().days[TODAY];
    if (saved && saved.rounds.every((r, i) => QUESTIONS[i] && r.id === QUESTIONS[i].id)) history = saved.rounds;
  }
  round = history.length;
  summaryEl.hidden = true;
  if (round >= QUESTIONS.length) showSummary();
  else showQuestion();
}

function clearReveal() {
  revealRun++; // abandons a reveal sequence still in progress
  controls.enabled = true;
  lit = false;
  revealed = false;
  uDim.value = 0;
  resultEl.hidden = true;
  markers.forEach((m) => (m.visible = false));
  highlighted.forEach((m) => (m.material = m.userData.baseMaterial));
  highlighted = [];
  clearPin();
}

const modeLabel = () => (mode === 'daily' ? `Daily #${puzzleNumber(TODAY)}` : 'Practice');

function showQuestion() {
  const q = QUESTIONS[round];
  clearReveal();
  roundEl.textContent = `${modeLabel()}  ·  Round ${round + 1} of ${QUESTIONS.length}  ·  ×${q.mult}`;
  questionEl.innerHTML = q.ask;
  setLayer('surface');
  // Each question starts from the same front view, wherever the last reveal ended up.
  flyTo(HOME_TARGET, 4200, { dir: new THREE.Vector3(0, 0, 1) });
}

// ---------------------------------------------------------------------------
// Reveal: a short sequence after the tap is confirmed. Pull back so the tap and the
// answer are both in view, switch to the answer's layer if the player was on another
// one, drop a marker on the answer, then move in on it and show the score card.
// ---------------------------------------------------------------------------
const quick = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, quick ? 0 : ms));
const VIEW_DIRS = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1], [0, 0.6, 1], [0, 0.6, -1]].map((d) =>
  new THREE.Vector3(...d).normalize(),
);
const _from = new THREE.Vector3();

// What the reveal points at: the part of the answer nearest the tap (one side of a
// paired structure), as sample points on its surface plus a bounding sphere.
function answerFocus(q) {
  const samples = [];
  const box = new THREE.Box3();
  let meshes = [];
  if (q.point || q.over) {
    const spots = q.point ? [landmarks[q.point]] : skinOver(q).points;
    const spot = spots.slice().sort((a, b) => a.distanceTo(tap.point) - b.distanceTo(tap.point))[0];
    samples.push(spot.clone());
    box.expandByPoint(spot);
    box.expandByScalar(60);
    meshes = layers.surface.meshes;
  } else {
    const sides = {};
    for (const m of answerMeshes(q)) (sides[sideOf(m)] ||= []).push(m);
    let best = Infinity;
    for (const group of Object.values(sides)) {
      const d = Math.min(...group.map((m) => closestOnMesh(tap.point, m)));
      if (d < best) { best = d; meshes = group; }
    }
    for (const m of meshes) {
      box.expandByObject(m);
      const pos = m.geometry.attributes.position;
      const step = Math.max(1, Math.floor(pos.count / 10));
      for (let i = 0; i < pos.count; i += step) samples.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
    }
  }
  return { samples, meshes, sphere: box.getBoundingSphere(new THREE.Sphere()), isSpot: !!(q.point || q.over) };
}

// Which of the focus's sample points can be seen from a direction, on the answer's layer.
function visibleSamples(q, focus, dir) {
  const seen = [];
  for (const p of focus.samples) {
    _from.copy(p).addScaledVector(dir, 2500);
    raycaster.set(_from, dir.clone().negate());
    const hit = raycaster.intersectObjects(layers[q.layer].meshes, false)[0];
    if (hit && (hit.point.distanceTo(p) < 4 || (!focus.isSpot && focus.meshes.includes(hit.object)))) seen.push(p);
  }
  return seen;
}

// Keep the player's viewing angle if the answer shows from there; otherwise turn to
// the standard view that shows the most of it.
function answerView(q, focus) {
  const current = camera.position.clone().sub(controls.target).normalize();
  let best = { dir: current, seen: visibleSamples(q, focus, current) };
  if (best.seen.length < Math.max(1, focus.samples.length * 0.35)) {
    for (const dir of VIEW_DIRS) {
      const seen = visibleSamples(q, focus, dir);
      const better = seen.length > best.seen.length || (seen.length === best.seen.length && seen.length && dir.dot(current) > best.dir.dot(current));
      if (better) best = { dir, seen };
    }
  }
  // The marker goes on the visible point nearest the middle of the structure.
  const pool = best.seen.length ? best.seen : focus.samples;
  const spot = pool.slice().sort((a, b) => a.distanceTo(focus.sphere.center) - b.distanceTo(focus.sphere.center))[0];
  return { dir: best.dir, spot };
}

// Where to put the camera so a sphere sits inside the part of the screen left free
// between the question and the score card (measured in advance).
function frameInFreeArea(sphere, dir, freeRect, pad, minDistance) {
  const rect = canvas.getBoundingClientRect();
  const half = THREE.MathUtils.degToRad(camera.fov) / 2;
  const fracY = Math.max(0.2, freeRect.height / rect.height);
  const fracX = Math.max(0.2, freeRect.width / rect.width);
  const narrow = Math.min(Math.atan(Math.tan(half) * fracY), Math.atan(Math.tan(half) * camera.aspect * fracX));
  const distance = Math.max((sphere.radius * pad) / Math.sin(narrow), minDistance);
  // Shift the look-at point so the sphere lands at the centre of the free area.
  const ndcY = 1 - ((freeRect.top + freeRect.height / 2 - rect.top) / rect.height) * 2;
  const right = new THREE.Vector3().crossVectors(camera.up, dir).normalize();
  const up = new THREE.Vector3().crossVectors(dir, right).normalize();
  const target = sphere.center.clone().addScaledVector(up, -ndcY * distance * Math.tan(half));
  return { target, distance };
}

function fillResultCard(q, s) {
  const chose = prettyName(tap.mesh.userData.label);
  $('result-score').innerHTML = `+${s.points} <small>${s.base} × ${q.mult}</small>`;
  $('result-chose').textContent = s.rightLayer ? chose : `${chose}, on the ${LAYER_LABEL[tap.layer]} layer`;
  $('result-answer').textContent = q.name;
  const notes = [];
  if (s.distance === 0) notes.push(s.rightLayer ? 'Direct hit' : 'Right place');
  else notes.push(`${Math.round(s.distance)} mm off`);
  const layerName = LAYER_LABEL[q.layer];
  notes.push(`${layerName[0].toUpperCase()}${layerName.slice(1)} layer`);
  if (!s.rightLayer) notes.push(`wrong layer earns ${Math.round(SCORE.wrongLayer * 100)}%`);
  $('result-detail').textContent = notes.join('  ·  ');
  nextBtn.textContent = round === QUESTIONS.length - 1 ? 'See total' : 'Next';
}

// The screen area the answer should sit in once the card is up.
function freeArea() {
  resultEl.classList.add('measuring');
  resultEl.hidden = false;
  const card = resultEl.getBoundingClientRect();
  resultEl.hidden = true;
  resultEl.classList.remove('measuring');
  const rect = canvas.getBoundingClientRect();
  const top = questionEl.getBoundingClientRect().bottom + 12;
  const bottom = Math.max(top + 80, card.top - 16);
  return { top, height: bottom - top, left: rect.left, width: rect.width };
}

let revealRun = 0;
confirmBtn.addEventListener('click', async () => {
  if (!tap || revealed) return;
  const q = QUESTIONS[round];
  const s = scoreTap(q);
  history.push({ id: q.id, base: s.base, points: s.points });
  if (mode === 'daily') saveDay(TODAY, { rounds: history, done: history.length === QUESTIONS.length });
  revealed = true;
  confirmBtn.hidden = true;
  const run = ++revealRun;
  const stale = () => run !== revealRun;
  controls.enabled = false;
  fillResultCard(q, s);
  const free = freeArea();

  const focus = answerFocus(q);
  const view = answerView(q, focus);
  const startDistance = camera.position.distanceTo(controls.target);

  // 1. Context: the tap and the answer together, from far enough back to see where on the body they are.
  const both = new THREE.Box3().setFromPoints([tap.point]).expandByPoint(focus.sphere.center).expandByScalar(focus.sphere.radius);
  const context = frameInFreeArea(both.getBoundingSphere(new THREE.Sphere()), view.dir, free, 1.5, 1500);
  const alreadyThere = startDistance >= context.distance * 0.85 && view.dir.dot(camera.position.clone().sub(controls.target).normalize()) > 0.97;
  await flyTo(context.target, Math.max(context.distance, Math.min(startDistance, 4200)), { dir: view.dir, ms: alreadyThere ? 450 : 800 });
  if (stale()) return;

  // 2. Wrong layer: switch to the right one, where the player can watch it happen.
  if (!s.rightLayer) {
    await wait(200);
    if (stale()) return;
    setLayer(q.layer);
    await wait(550);
    if (stale()) return;
  }

  // 3. The correct tap goes down and the answer lights up.
  const spots = q.point ? [landmarks[q.point]] : q.over ? skinOver(q).points : [view.spot];
  markerMaterial.color.set(q.layer === 'vessels' ? '#059669' : '#2563eb');
  spots.slice(0, markers.length).forEach((p, i) => {
    markers[i].position.copy(p);
    markers[i].visible = true;
  });
  if (!q.point && !q.over) {
    highlighted = answerMeshes(q).slice();
    highlighted.forEach((m) => (m.material = MAT.reveal));
  }
  lit = true;
  revealStart = performance.now();
  dirty = true;
  await wait(700);
  if (stale()) return;

  // 4. In on the answer, framed above where the card will sit.
  const detail = frameInFreeArea(focus.sphere, view.dir, free, 1.5, 420);
  await flyTo(detail.target, detail.distance, { dir: view.dir, ms: 900 });
  if (stale()) return;

  // 5. Score card.
  resultEl.hidden = false;
  controls.enabled = true;
});

nextBtn.addEventListener('click', () => {
  round++;
  if (round < QUESTIONS.length) showQuestion();
  else showSummary();
});

const square = (base) => (base >= 80 ? '🟩' : base >= 40 ? '🟨' : '🟥');

function shareText() {
  const total = history.reduce((a, r) => a + r.points, 0);
  const max = QUESTIONS.reduce((a, q) => a + SCORE.hit * q.mult, 0);
  const lines = [`AnaTap #${puzzleNumber(TODAY)}  ${total}/${max}`, history.map((r) => square(r.base)).join('')];
  if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) lines.push(location.origin + location.pathname);
  return lines.join('\n');
}

function showSummary() {
  clearReveal();
  revealed = true; // no tapping until a new game starts; the figure can still be explored
  setLayer('surface');
  flyTo(HOME_TARGET, 4200);
  const total = history.reduce((a, r) => a + r.points, 0);
  const max = QUESTIONS.reduce((a, q) => a + SCORE.hit * q.mult, 0);
  roundEl.textContent = `${modeLabel()}  ·  Finished`;
  questionEl.textContent = mode === 'daily' ? 'Come back tomorrow for a new five' : 'Practice round over';
  $('summary-total').innerHTML = `${total} <small>of ${max}</small>`;
  $('summary-squares').textContent = history.map((r) => square(r.base)).join(' ');
  $('summary-rounds').replaceChildren(
    ...QUESTIONS.map((q, i) => {
      const li = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = q.name;
      const pts = document.createElement('b');
      pts.textContent = `+${history[i].points}`;
      li.append(name, pts);
      return li;
    }),
  );
  const days = streak(TODAY);
  $('summary-note').textContent = mode === 'daily' ? (days > 1 ? `${days}-day streak` : 'Day 1 of your streak') : 'Practice rounds are not saved';
  $('share').hidden = mode !== 'daily';
  $('share').textContent = 'Copy result';
  summaryEl.hidden = false;
}

$('share').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(shareText());
    $('share').textContent = 'Copied';
  } catch {
    $('share').textContent = 'Copy failed';
  }
});
$('practice').addEventListener('click', () => startGame('practice'));
$('credits-open').addEventListener('click', () => $('credits').showModal());

// First-visit tutorial: a short series of cards, each pointing at the part of the
// screen it describes. "How to play" in the footer brings it back.
const TOUR_KEY = 'anatap:tour';
const tourEl = $('tour');
let tourStep = 0;
const tourSteps = () => [
  { at: 'middle', welcome: true, title: 'Welcome to AnaTap.', body: 'The daily anatomy learning game.' },
  {
    at: 'top',
    focus: 'header',
    title: 'Five questions a day',
    body: 'The question is always up here. Everyone gets the same five each day. They start easy and get harder, and the later rounds are worth more: ×1, ×1, ×2, ×2, ×3.',
  },
  {
    at: 'middle',
    title: 'Look around the body',
    body: window.matchMedia('(pointer: coarse)').matches
      ? 'Drag to turn the figure. Pinch to zoom in. Drag with two fingers to slide to another part of the body.'
      : 'Drag to turn the figure. Scroll to zoom in. Right-drag or Shift-drag to slide to another part of the body.',
  },
  {
    at: 'bottom',
    focus: '#layers',
    title: 'Choose the layer',
    body: `Skin, muscles, bones, organs and vessels are separate layers. The question won't say which one the answer is on. That's part of the puzzle. The right spot on the wrong layer still earns ${Math.round(SCORE.wrongLayer * 100)}% of the points.`,
  },
  {
    at: 'middle',
    title: 'Tap, then confirm',
    body: 'Tap to drop a pin, move it as often as you like, then press Confirm. A direct hit scores 100. A near miss scores less the further off you are, and small targets are less forgiving.',
  },
];

function showTour(i) {
  const steps = tourSteps();
  document.querySelectorAll('.tour-focus').forEach((el) => el.classList.remove('tour-focus'));
  if (i >= steps.length || i < 0) {
    tourEl.hidden = true;
    try {
      localStorage.setItem(TOUR_KEY, '1');
    } catch {
      // not remembered; the tour will simply show again next visit
    }
    return;
  }
  tourStep = i;
  const step = steps[i];
  tourEl.dataset.at = step.at;
  // The welcome card isn't a numbered step.
  const numbered = steps.filter((x) => !x.welcome);
  tourEl.classList.toggle('welcome', !!step.welcome);
  $('tour-count').textContent = step.welcome ? '' : `${numbered.indexOf(step) + 1} of ${numbered.length}`;
  $('tour-title').textContent = step.title;
  $('tour-body').textContent = step.body;
  $('tour-next').textContent = step.welcome ? 'How to play' : i === steps.length - 1 ? 'Start playing' : 'Next';
  $('tour-skip').hidden = i === steps.length - 1;
  if (step.focus) document.querySelector(step.focus).classList.add('tour-focus');
  tourEl.hidden = false;
}
$('tour-next').addEventListener('click', () => showTour(tourStep + 1));
$('tour-skip').addEventListener('click', () => showTour(-1));
$('tour-open').addEventListener('click', () => showTour(0));
function maybeShowTour() {
  let seen = false;
  try {
    seen = !!localStorage.getItem(TOUR_KEY);
  } catch {
    // storage unavailable: show the tour
  }
  if (!seen) showTour(0);
}

// Development check: which answers can actually be tapped? For each question, rays
// are fired at the answer from 14 directions; if none ever reaches it before
// hitting something else on its layer, the answer is buried and unplayable.
function auditBank() {
  const dirs = [];
  for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) {
    if ((x || y || z) && Math.abs(x) + Math.abs(y) + Math.abs(z) !== 2) dirs.push(new THREE.Vector3(x, y, z).normalize());
  }
  const rc = new THREE.Raycaster();
  rc.firstHitOnly = true;
  const v = new THREE.Vector3();
  const report = [];
  for (const entry of BANK) {
    if (entry.point || entry.over) continue;
    const targets = answerMeshes({ ...entry });
    let seen = 0;
    let tried = 0;
    for (const m of targets) {
      const pos = m.geometry.attributes.position;
      const step = Math.max(1, Math.floor(pos.count / 10));
      for (let i = 0; i < pos.count; i += step) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        for (const d of dirs) {
          rc.set(v.clone().addScaledVector(d, -3000), d);
          const hit = rc.intersectObjects(layers[entry.layer].meshes, false)[0];
          tried++;
          if (hit && targets.includes(hit.object)) seen++;
        }
      }
    }
    report.push({ id: entry.id, tier: entry.tier, visible: tried ? seen / tried : 0 });
  }
  return report.sort((a, b) => a.visible - b.visible);
}

// ---------------------------------------------------------------------------
// Camera moves
// ---------------------------------------------------------------------------
let fly = null;
// Moves the camera to look at `target` from `distance`, keeping the viewing direction
// unless `dir` is given. Resolves when the move ends or is interrupted.
function flyTo(target, distance, { dir, ms = 650 } = {}) {
  endFly();
  const fromDir = camera.position.clone().sub(controls.target);
  const fromD = fromDir.length();
  fromDir.normalize();
  return new Promise((resolve) => {
    fly = {
      t0: performance.now(),
      ms: quick ? 1 : ms,
      fromT: controls.target.clone(),
      toT: target.clone(),
      fromDir,
      turn: new THREE.Quaternion().setFromUnitVectors(fromDir, (dir || fromDir).clone().normalize()),
      fromD,
      toD: distance,
      resolve,
    };
  });
}
function endFly() {
  if (!fly) return;
  const done = fly.resolve;
  fly = null;
  done();
}
const _turn = new THREE.Quaternion();
const _noTurn = new THREE.Quaternion();
const _dir = new THREE.Vector3();
// A drag or scroll takes over from a camera move, except during the reveal sequence.
canvas.addEventListener('pointerdown', () => controls.enabled && endFly());
canvas.addEventListener('wheel', () => controls.enabled && endFly(), { passive: true });

// ---------------------------------------------------------------------------
// Render loop (only draws when something changed)
// ---------------------------------------------------------------------------
const statsEl = $('stats');
statsEl.hidden = !new URLSearchParams(location.search).has('debug');
let markerPulse = 1;
const PAN_MIN = new THREE.Vector3(-420, 0, -200);
const PAN_MAX = new THREE.Vector3(420, 1720, 200);
let frames = 0;
let lastStat = performance.now();

function tick(now) {
  requestAnimationFrame(tick);
  if (fly) {
    const k = Math.min(1, (now - fly.t0) / fly.ms);
    const e = k * k * (3 - 2 * k);
    controls.target.lerpVectors(fly.fromT, fly.toT, e);
    _dir.copy(fly.fromDir).applyQuaternion(_turn.slerpQuaternions(_noTurn, fly.turn, e));
    // Distance eases in proportion, so a long pull-back doesn't rush at the start.
    camera.position.copy(controls.target).addScaledVector(_dir, fly.fromD * Math.pow(fly.toD / fly.fromD, e));
    if (k === 1) endFly();
    dirty = true;
  }
  // Panning can't carry the view off the figure (the reveal may frame past the edge).
  if (!lit) controls.target.clamp(PAN_MIN, PAN_MAX);
  controls.update();
  if (lit) {
    // Pulse the answer; ease the rest of the figure back.
    const t = (now - revealStart) / 1000;
    const pulse = 0.5 - 0.5 * Math.cos(t * 5.2);
    const onVessels = !!QUESTIONS[round] && QUESTIONS[round].layer === 'vessels';
    MAT.reveal.uniforms.uColor.value.lerpColors(onVessels ? REVEAL_VESSEL_A : REVEAL_A, onVessels ? REVEAL_VESSEL_B : REVEAL_B, pulse);
    MAT.reveal.uniforms.uShadow.value.set(...(onVessels ? [0.6, 0.78, 0.66] : [0.62, 0.68, 0.85]));
    uDim.value = DIM_AMOUNT * Math.min(1, t / 0.35);
    // The marker drops in large and settles, then pulses gently.
    markerPulse = (1 + 0.3 * pulse) * (1 + 1.6 * Math.pow(Math.max(0, 1 - t / 0.4), 2));
    dirty = true;
  }
  if (!dirty) return;
  dirty = false;
  for (const m of [pin, ...markers]) {
    if (m.visible) m.scale.setScalar(camera.position.distanceTo(m.position) * 0.0075 * (m === pin ? 1 : markerPulse));
  }
  renderFrame();
  frames++;
  if (now - lastStat > 1000) {
    const info = renderer.info.render;
    statsEl.textContent = `${Math.round((frames * 1000) / (now - lastStat))} fps while moving · ${info.calls} draws · ${(info.triangles / 1000).toFixed(0)}k tris`;
    frames = 0;
    lastStat = now;
  }
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
$('hint').textContent = coarse
  ? 'Drag to rotate  ·  Pinch to zoom  ·  Two fingers to move'
  : 'Drag to rotate  ·  Scroll to zoom  ·  Right-drag or Shift-drag to move';

async function boot() {
  const t0 = performance.now();
  requestAnimationFrame(tick);
  await loadLayer('surface');
  const skin = layers.surface.meshes[0];
  landmarks.noseTip = findNoseTip(skin);
  ghostSkin = new THREE.Mesh(skin.geometry, MAT.ghost);
  ghostSkin.matrixAutoUpdate = false;
  ghostSkin.matrix.copy(skin.matrixWorld);
  ghostSkin.raycast = () => {};
  ghostSkin.renderOrder = 5;
  ghostSkin.layers.set(OVERLAY);
  ghostSkin.visible = false;
  scene.add(ghostSkin);
  setLayer('surface');

  questionEl.textContent = 'Loading the inner layers…';
  await Promise.all(['muscle', 'skeleton', 'organs', 'vessels'].map(loadLayer));
  // The vessel layer reads poorly without the heart it runs to, so the four chambers
  // from the organ layer are shown there as well.
  for (const m of layers.organs.meshes.filter((o) => /^(Left|Right) (atrium|ventricle)$/.test(o.userData.label))) {
    const copy = new THREE.Mesh(m.geometry, m.material);
    copy.name = m.name;
    copy.userData = { ...m.userData, layer: 'vessels' };
    copy.matrixAutoUpdate = false;
    copy.matrix.copy(m.matrixWorld);
    layers.vessels.group.add(copy);
    copy.updateMatrixWorld(true);
    tagForOutline(copy);
    layers.vessels.meshes.push(copy);
  }
  console.log(`[anatap] ready in ${Math.round(performance.now() - t0)} ms`, {
    muscles: layers.muscle.meshes.length,
    bones: layers.skeleton.meshes.length,
  });
  ready = true;
  startGame('daily');
  maybeShowTour();
}

boot().catch((err) => {
  console.error(err);
  questionEl.textContent = 'The model failed to load.';
});

// Handy for poking at the spike from the console.
window.anatap = { layers, landmarks, setLayer, camera, controls, BANK, SCORE, scoreTap, falloffFor, targetSize, auditBank, startGame, get questions() { return QUESTIONS; }, get tap() { return tap; } };
