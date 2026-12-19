// AnaTap question bank.
//
// Every entry names one answer and the model structures that count as hitting it.
// Structure names are the model's own (Z-Anatomy), with the ".l" / ".r" side suffix
// removed, so left and right both count.
//
//   layer   the layer the answer is on: surface | muscle | skeleton | organs | vessels
//   tier    difficulty 1 (everyone knows it) to 5 (anatomy student)
//   common  everyday name, with its article. Omitted when there isn't one.
//   medical anatomical name, with its article.
//   match   exact structure name, a list of them, or a pattern
//
// Surface answers are regions of skin. The skin is one undivided mesh, so a region
// is defined as "the skin lying over" some deeper structure:
//   over    { layer, match } of that deeper structure
//
// Tiers and common names are editorial judgement and have NOT been reviewed by an
// anatomist. `npm run check-bank` verifies every entry matches the model.

const q = (layer, tier, common, medical, match) => ({ layer, tier, common, medical, match });
const skin = (tier, common, overLayer, match) => ({ layer: 'surface', tier, common, over: { layer: overLayer, match } });

export const BANK = [
  // ------------------------------------------------------------------ surface
  { layer: 'surface', tier: 1, common: 'the tip of the nose', point: 'noseTip', radiusMm: 12 },
  skin(1, 'the forehead', 'skeleton', 'Frontal bone'),
  skin(1, 'the jaw', 'skeleton', 'Mandible'),
  skin(1, 'the heel', 'skeleton', 'Calcaneus'),
  skin(1, 'the shin', 'skeleton', 'Tibia'),
  skin(1, 'the calf', 'muscle', /head of gastrocnemius$/),
  skin(1, 'a buttock', 'muscle', 'Gluteus maximus muscle'),
  skin(1, 'the chest', 'muscle', /head of pectoralis major muscle$/),
  skin(1, 'a thumb', 'skeleton', /phalanx of first finger of hand$/),
  skin(1, 'a big toe', 'skeleton', /phalanx of first finger of foot$/),
  skin(1, 'a little finger', 'skeleton', /phalanx of fifth finger of hand$/),
  skin(1, 'an index finger', 'skeleton', /phalanx of second finger of hand$/),
  skin(1, 'a middle finger', 'skeleton', /phalanx of third finger of hand$/),
  skin(2, 'a ring finger', 'skeleton', /phalanx of fourth finger of hand$/),
  skin(1, 'a little toe', 'skeleton', /phalanx of fifth finger of foot$/),
  skin(1, 'the palm of a hand', 'muscle', 'Palmar aponeurosis'),
  skin(2, 'the sole of a foot', 'muscle', 'Plantar aponeurosis'),
  skin(2, 'a cheekbone', 'skeleton', 'Zygomatic bone'),
  skin(2, 'the bridge of the nose', 'skeleton', 'Nasal bone'),
  skin(2, 'the back of the head', 'skeleton', 'Occipital bone'),
  skin(2, 'a temple', 'muscle', 'Temporalis muscle'),
  skin(2, 'a kneecap, through the skin', 'skeleton', 'Patella'),
  skin(2, 'a collarbone, through the skin', 'skeleton', 'Clavicle'),

  // ----------------------------------------------------------------- skeleton
  q('skeleton', 1, 'the skull', 'the cranium', ['Frontal bone', 'Parietal bone', 'Occipital bone', 'Temporal bone', 'Sphenoid bone', 'Zygomatic bone', 'Maxilla', 'Nasal bone']),
  q('skeleton', 1, 'a rib', 'a rib', / rib$/),
  q('skeleton', 1, 'the spine', 'the vertebral column', /^Vertebra |^Atlas|^Axis|^Sacrum$|^Coccyx$/),
  q('skeleton', 1, 'a thigh bone', 'the femur', 'Femur'),
  q('skeleton', 1, 'a kneecap', 'the patella', 'Patella'),
  q('skeleton', 1, 'a collarbone', 'the clavicle', 'Clavicle'),
  q('skeleton', 1, 'the jawbone', 'the mandible', 'Mandible'),
  q('skeleton', 1, 'a shin bone', 'the tibia', 'Tibia'),
  q('skeleton', 1, 'a shoulder blade', 'the scapula', 'Scapula'),
  q('skeleton', 1, 'the breastbone', 'the sternum', ['Body of sternum', 'Manubrium of sternum', 'Xiphoid process']),
  q('skeleton', 1, 'a tooth', 'a tooth', /incisor|canine|molar|premolar/),
  q('skeleton', 2, 'an upper arm bone', 'the humerus', 'Humerus'),
  q('skeleton', 2, 'a hip bone', 'the os coxae', 'Hip bone'),
  q('skeleton', 2, 'a calf bone', 'the fibula', 'Fibula'),
  q('skeleton', 2, 'the tailbone', 'the coccyx', 'Coccyx'),
  q('skeleton', 2, 'a heel bone', 'the calcaneus', 'Calcaneus'),
  q('skeleton', 2, 'a cheekbone', 'the zygomatic bone', 'Zygomatic bone'),
  q('skeleton', 2, 'a finger bone', 'a phalanx of the hand', /phalanx of .* finger of hand$/),
  q('skeleton', 2, 'a toe bone', 'a phalanx of the foot', /phalanx of .* finger of foot$/),
  q('skeleton', 2, 'the forehead bone', 'the frontal bone', 'Frontal bone'),
  q('skeleton', 2, 'a canine tooth', 'a canine', /canine$/),
  q('skeleton', 2, 'a molar', 'a molar tooth', /molar tooth$/),
  q('skeleton', 2, 'an incisor', 'an incisor tooth', /incisor$/),
  q('skeleton', 3, null, 'the radius', 'Radius'),
  q('skeleton', 3, null, 'the ulna', 'Ulna'),
  q('skeleton', 3, null, 'the sacrum', 'Sacrum'),
  q('skeleton', 3, 'a bone of the palm', 'a metacarpal', /metacarpal bone$/),
  q('skeleton', 3, 'a long bone of the foot', 'a metatarsal', /metatarsal bone$/),
  q('skeleton', 3, null, 'a parietal bone', 'Parietal bone'),
  q('skeleton', 3, null, 'the occipital bone', 'Occipital bone'),
  q('skeleton', 3, null, 'a temporal bone', 'Temporal bone'),
  q('skeleton', 3, 'the upper jaw', 'the maxilla', 'Maxilla'),
  q('skeleton', 3, null, 'a nasal bone', 'Nasal bone'),
  q('skeleton', 3, 'a neck vertebra', 'a cervical vertebra', /^Vertebra C|^Atlas|^Axis/),
  q('skeleton', 3, 'a lower-back vertebra', 'a lumbar vertebra', /^Vertebra L/),
  q('skeleton', 3, 'a chest vertebra', 'a thoracic vertebra', /^Vertebra T/),
  q('skeleton', 3, 'a floating rib', 'the eleventh or twelfth rib', ['Eleventh rib', 'Twelfth rib']),
  q('skeleton', 3, null, 'the first rib', 'First rib'),
  q('skeleton', 3, 'a premolar', 'a premolar tooth', /premolar$/),
  q('skeleton', 4, null, 'the atlas (C1)', 'Atlas (C1)'),
  q('skeleton', 4, null, 'the axis (C2)', 'Axis (C2)'),
  q('skeleton', 4, null, 'the talus', 'Talus'),
  q('skeleton', 4, null, 'the navicular', 'Navicular bone'),
  q('skeleton', 4, null, 'the cuboid', 'Cuboid bone'),
  q('skeleton', 4, null, 'a cuneiform', /cuneiform bone$/),
  q('skeleton', 4, null, 'the hyoid bone', 'Hyoid bone'),
  q('skeleton', 4, null, 'the manubrium', 'Manubrium of sternum'),
  q('skeleton', 4, null, 'the xiphoid process', 'Xiphoid process'),
  q('skeleton', 4, null, 'the scaphoid', 'Scaphoid bone'),
  q('skeleton', 4, null, 'the pisiform', 'Pisiform bone'),
  q('skeleton', 4, null, 'the first metacarpal', 'First metacarpal bone'),
  q('skeleton', 4, null, 'the fifth metatarsal', 'Fifth metatarsal bone'),
  q('skeleton', 4, null, 'vertebra C7', 'Vertebra C7'),
  q('skeleton', 4, null, 'vertebra L5', 'Vertebra L5'),
  q('skeleton', 4, null, 'the twelfth rib', 'Twelfth rib'),
  q('skeleton', 5, null, 'the sphenoid bone', 'Sphenoid bone'),
  q('skeleton', 5, null, 'the vomer', 'Vomer'),
  q('skeleton', 5, null, 'a lacrimal bone', 'Lacrimal bone'),
  q('skeleton', 5, null, 'the lunate', 'Lunate bone'),
  q('skeleton', 5, null, 'the triquetrum', 'Triquetrum bone'),
  q('skeleton', 5, null, 'the trapezium', 'Trapezium bone'),
  q('skeleton', 5, null, 'the trapezoid', 'Trapezoid bone'),
  q('skeleton', 5, null, 'the capitate', 'Capitate bone'),
  q('skeleton', 5, null, 'the hamate', 'Hamate bone'),
  q('skeleton', 5, null, 'vertebra T12', 'Vertebra T12'),
  q('skeleton', 5, null, 'the medial cuneiform', 'Medial cuneiform bone'),
  q('skeleton', 5, null, 'an inferior nasal concha', 'Inferior nasal concha bone'),
  q('skeleton', 5, null, 'the ethmoid bone', 'Ethmoid bone'),
  q('skeleton', 5, null, 'a palatine bone', 'Palatine bone'),

  // ------------------------------------------------------------------- muscle
  q('muscle', 1, 'a biceps', 'the biceps brachii', /head of biceps brachii$/),
  q('muscle', 1, 'a triceps', 'the triceps brachii', /head of triceps brachii$/),
  q('muscle', 1, 'the pecs', 'the pectoralis major', /head of pectoralis major muscle$/),
  q('muscle', 1, 'the glutes', 'the gluteus maximus', 'Gluteus maximus muscle'),
  q('muscle', 1, 'a calf muscle', 'the gastrocnemius', /head of gastrocnemius$/),
  q('muscle', 1, 'an Achilles tendon', 'the calcaneal tendon', 'Calcaneal tendon'),
  q('muscle', 2, 'a shoulder muscle', 'the deltoid', /part of deltoid muscle$/),
  q('muscle', 2, 'the quads', 'the quadriceps femoris', ['Rectus femoris muscle', 'Vastus lateralis muscle', 'Vastus medialis muscle', 'Vastus intermedius muscle']),
  q('muscle', 2, 'the hamstrings', 'the hamstring muscles', ['Long head of biceps femoris', 'Short head of biceps femoris', 'Semitendinosus muscle', 'Semimembranosus muscle']),
  q('muscle', 2, 'the traps', 'the trapezius', /part of trapezius muscle$/),
  q('muscle', 2, 'the lats', 'the latissimus dorsi', 'Latissimus dorsi muscle'),
  q('muscle', 2, 'the obliques', 'the external abdominal oblique', 'External abdominal oblique muscle'),
  q('muscle', 3, 'a chewing muscle', 'the masseter', /part of masseter$/),
  q('muscle', 3, 'the IT band', 'the iliotibial tract', 'Iliotibial tract'),
  q('muscle', 3, null, 'the sartorius', 'Sartorius muscle'),
  q('muscle', 3, null, 'the soleus', 'Soleus muscle'),
  q('muscle', 3, null, 'the tibialis anterior', 'Tibialis anterior muscle'),
  q('muscle', 3, null, 'the brachialis', 'Brachialis muscle'),
  q('muscle', 3, null, 'the brachioradialis', 'Brachioradialis muscle'),
  q('muscle', 3, null, 'the sternocleidomastoid', 'Sternocleidomastoid muscle'),
  q('muscle', 3, null, 'the serratus anterior', 'Serratus anterior muscle'),
  q('muscle', 3, null, 'the gluteus medius', 'Gluteus medius muscle'),
  q('muscle', 3, null, 'the rectus femoris', 'Rectus femoris muscle'),
  q('muscle', 3, null, 'the vastus lateralis', 'Vastus lateralis muscle'),
  q('muscle', 3, null, 'the vastus medialis', 'Vastus medialis muscle'),
  q('muscle', 3, null, 'the biceps femoris', /head of biceps femoris$/),
  q('muscle', 3, null, 'the temporalis', 'Temporalis muscle'),
  q('muscle', 3, 'the forehead muscle', 'the frontalis', 'Frontalis muscle'),
  q('muscle', 3, 'the muscle that closes the eye', 'the orbicularis oculi', /part of orbicularis oculi$/),
  q('muscle', 3, 'the muscle that purses the lips', 'the orbicularis oris', 'Orbicularis oris muscle'),
  q('muscle', 4, null, 'the platysma', 'Platysma'),
  q('muscle', 4, null, 'the teres major', 'Teres major muscle'),
  q('muscle', 4, null, 'the infraspinatus', 'Infraspinatus muscle'),
  q('muscle', 4, null, 'the gracilis', 'Gracilis muscle'),
  q('muscle', 4, null, 'the adductor longus', 'Adductor longus'),
  q('muscle', 4, null, 'the pectineus', 'Pectineus muscle'),
  q('muscle', 4, null, 'the tensor fasciae latae', 'Tensor fasciae latae'),
  q('muscle', 4, null, 'the semitendinosus', 'Semitendinosus muscle'),
  q('muscle', 4, null, 'the semimembranosus', 'Semimembranosus muscle'),
  q('muscle', 4, null, 'the fibularis longus', 'Fibularis longus muscle'),
  q('muscle', 4, null, 'the extensor digitorum', 'Extensor digitorum'),
  q('muscle', 4, null, 'the flexor carpi radialis', 'Flexor carpi radialis'),
  q('muscle', 4, null, 'the zygomaticus major', 'Zygomaticus major muscle'),
  q('muscle', 4, null, 'the linea alba', 'Linea alba'),
  q('muscle', 4, null, 'the inguinal ligament', 'Inguinal ligament'),
  q('muscle', 4, null, 'the iliacus', 'Iliacus muscle'),
  q('muscle', 5, null, 'the palmaris longus', 'Palmaris longus muscle'),
  q('muscle', 5, null, 'the pronator teres', /head of pronator teres$/),
  q('muscle', 5, null, 'the anconeus', 'Anconeus muscle'),
  q('muscle', 5, null, 'the teres minor', 'Teres minor muscle'),
  q('muscle', 5, null, 'the levator scapulae', 'Levator scapulae'),
  q('muscle', 5, null, 'the splenius capitis', 'Splenius capitis muscle'),
  q('muscle', 5, null, 'the buccinator', 'Bucinator'),
  q('muscle', 5, null, 'the mentalis', 'Mentalis muscle'),
  q('muscle', 5, null, 'the procerus', 'Procerus muscle'),
  q('muscle', 5, null, 'the nasalis', 'Nasalis muscle'),
  q('muscle', 5, null, 'the risorius', 'Risorius muscle'),
  q('muscle', 5, null, 'the popliteus', 'Popliteus muscle'),
  q('muscle', 5, null, 'the plantaris', 'Plantaris muscle'),
  q('muscle', 5, null, 'the extensor hallucis longus', 'Extensor hallucis longus'),
  q('muscle', 5, null, 'the abductor pollicis brevis', 'Abductor pollicis brevis'),
  q('muscle', 5, null, 'the abductor hallucis', 'Abductor hallucis'),
  q('muscle', 5, null, 'the digastric', /belly of digastric muscle$/),
  q('muscle', 5, null, 'the epicranial aponeurosis', 'Epicranial aponeurosis'),
  q('muscle', 5, null, 'the extensor carpi radialis longus', 'Extensor carpi radialis longus'),
  q('muscle', 5, null, 'the flexor carpi ulnaris', /head of flexor carpi ulnaris$/),

  // ------------------------------------------------------------------- organs
  q('organs', 1, 'the heart', 'the heart', ['Left atrium', 'Right atrium', 'Left ventricle', 'Right ventricle']),
  q('organs', 1, 'a lung', 'a lung', /lobe of (right|left) lung$/),
  q('organs', 1, 'the liver', 'the liver', 'Liver'),
  q('organs', 1, 'the stomach', 'the stomach', 'Stomach'),
  q('organs', 1, 'a kidney', 'a kidney', 'Kidney'),
  q('organs', 1, 'the windpipe', 'the trachea', 'Trachea'),
  q('organs', 1, 'the bladder', 'the urinary bladder', 'Urinary bladder'),
  q('organs', 1, 'the tongue', 'the tongue', 'Tongue'),
  q('organs', 2, 'the small intestine', 'the duodenum or jejunum', ['Duodenum', 'Jejunum']),
  q('organs', 2, 'the large intestine', 'the colon', / colon$/),
  q('organs', 2, 'the gullet', 'the esophagus', 'Oesophagus'),
  q('organs', 2, null, 'the spleen', 'Spleen'),
  q('organs', 2, null, 'the gallbladder', 'Gallbladder'),
  q('organs', 2, 'the appendix', 'the vermiform appendix', 'Vermiform appendix'),
  q('organs', 2, 'a testicle', 'a testis', 'Testis'),
  q('organs', 3, null, 'the pancreas', 'Pancreas'),
  q('organs', 3, null, 'the thyroid gland', 'Thyroid gland'),
  q('organs', 3, null, 'the duodenum', 'Duodenum'),
  q('organs', 3, null, 'the ascending colon', 'Ascending colon'),
  q('organs', 3, null, 'the transverse colon', 'Transverse colon'),
  q('organs', 3, null, 'the descending colon', 'Descending colon'),
  q('organs', 3, null, 'a ureter', 'Ureter'),
  q('organs', 3, 'an adrenal gland', 'a suprarenal gland', 'Suprarenal gland'),
  q('organs', 3, null, 'the prostate', 'Prostate'),
  q('organs', 3, 'a main airway to a lung', 'a main bronchus', /main bronchus$/),
  q('organs', 4, null, 'the jejunum', 'Jejunum'),
  q('organs', 4, null, 'the sigmoid colon', 'Sigmoid colon'),
  q('organs', 4, null, 'the middle lobe of the right lung', 'Middle lobe of right lung'),
  q('organs', 4, null, 'the superior lobe of the left lung', 'Superior lobe of left lung'),
  q('organs', 4, null, 'the thymus', /lobe of thymus$/),
  q('organs', 4, null, 'a parotid gland', 'Parotid gland'),
  q('organs', 4, null, 'a ductus deferens', 'Ductus deferens'),
  q('organs', 4, null, 'a palatine tonsil', 'Palatine tonsil'),
  q('organs', 4, null, 'the right ventricle', 'Right ventricle'),
  q('organs', 4, null, 'the left atrium', 'Left atrium'),
  q('organs', 5, null, 'an epididymis', 'Epididymis'),
  q('organs', 5, null, 'a seminal gland', 'Seminal gland'),
  q('organs', 5, null, 'a submandibular gland', 'Submandibular gland'),
  q('organs', 5, null, 'a sublingual gland', 'Sublingual gland'),
  q('organs', 5, null, 'the bile duct', 'Bile duct'),
  q('organs', 5, null, 'the pituitary gland', /hypophysis$/),
  q('organs', 5, null, 'the pineal gland', 'Pineal gland'),
  q('organs', 5, null, 'a parathyroid gland', /parathyroid gland$/),
  q('organs', 5, null, 'the inferior lobe of the right lung', 'Inferior lobe of right lung'),

  // ------------------------------------------------------------------ vessels
  q('vessels', 2, 'the main artery of the body', 'the aorta', ['Ascending aorta', 'Aortic arch', 'Thoracic aorta', 'Abdominal aorta']),
  q('vessels', 2, 'a jugular vein', 'a jugular vein', /jugular vein$/),
  q('vessels', 2, 'a carotid artery', 'a carotid artery', /carotid artery$/),
  q('vessels', 3, null, 'the superior vena cava', 'Superior vena cava'),
  q('vessels', 3, null, 'the inferior vena cava', /^Inferior vena cava/),
  q('vessels', 3, null, 'a pulmonary artery', ['Pulmonary trunk', 'Right pulmonary artery', 'Left pulmonary artery']),
  q('vessels', 3, null, 'a pulmonary vein', /(superior|inferior) pulmonary vein$/),
  q('vessels', 3, null, 'a femoral artery', 'Femoral artery'),
  q('vessels', 3, null, 'a brachial artery', 'Brachial artery'),
  q('vessels', 3, null, 'a radial artery', 'Radial artery'),
  q('vessels', 3, null, 'a coronary artery', /^(Left|Right) coronary artery$/),
  q('vessels', 3, null, 'the aortic arch', 'Aortic arch'),
  q('vessels', 3, null, 'the abdominal aorta', 'Abdominal aorta'),
  q('vessels', 3, null, 'an internal jugular vein', 'Internal jugular vein'),
  q('vessels', 3, null, 'a common carotid artery', /common carotid artery$/),
  q('vessels', 4, null, 'the thoracic aorta', 'Thoracic aorta'),
  q('vessels', 4, null, 'a femoral vein', 'Femoral vein'),
  q('vessels', 4, null, 'an ulnar artery', 'Ulnar artery'),
  q('vessels', 4, null, 'a subclavian artery', /subclavian artery$/),
  q('vessels', 4, null, 'a subclavian vein', /subclavian vein$/),
  q('vessels', 4, null, 'a renal artery', /^(Left|Right) renal artery$/),
  q('vessels', 4, null, 'a renal vein', /^(Left|Right) renal vein$/),
  q('vessels', 4, null, 'a common iliac artery', 'Common iliac artery'),
  q('vessels', 4, null, 'a popliteal artery', 'Popliteal artery'),
  q('vessels', 4, null, 'a great saphenous vein', 'Great saphenous vein'),
  q('vessels', 4, null, 'a cephalic vein', 'Cephalic vein'),
  q('vessels', 4, null, 'an axillary artery', 'Axillary artery'),
  q('vessels', 4, null, 'an external jugular vein', 'External jugular vein'),
  q('vessels', 4, null, 'an internal carotid artery', 'Internal carotid artery'),
  q('vessels', 5, null, 'a basilic vein', 'Basilic vein'),
  q('vessels', 5, null, 'an external iliac artery', 'External iliac artery'),
  q('vessels', 5, null, 'the hepatic portal vein', 'Hepatic portal vein'),
  q('vessels', 5, null, 'the superior mesenteric artery', 'Superior mesenteric artery'),
  q('vessels', 5, null, 'the celiac trunk', 'Coeliac trunk'),
  q('vessels', 5, null, 'the brachiocephalic trunk', 'Brachiocephalic trunk'),
  q('vessels', 5, null, 'a brachiocephalic vein', /brachiocephalic vein$/),
  q('vessels', 5, null, 'the azygos vein', 'Azygos vein'),
  q('vessels', 5, null, 'an anterior tibial artery', 'Anterior tibial artery'),
  q('vessels', 5, null, 'a posterior tibial artery', 'Posterior tibial artery'),
  q('vessels', 5, null, 'a dorsalis pedis artery', 'Dorsalis pedis artery'),
  q('vessels', 5, null, 'a facial artery', 'Facial artery'),
  q('vessels', 5, null, 'a superficial temporal artery', 'Superficial temporal artery'),
  q('vessels', 5, null, 'a vertebral artery', 'Vertebral artery'),
  q('vessels', 5, null, 'the basilar artery', 'Basilar artery'),
  q('vessels', 5, null, 'the splenic artery', 'Splenic artery'),
  q('vessels', 5, null, 'a small saphenous vein', 'Small saphenous vein'),
];

// Left out for now because they are buried: on their own layer nothing can reach
// them without first removing what lies on top (the in-game audit, anatap.auditBank()
// in the browser console, found under 3% of sight lines reach them). They can come
// back once layers can be peeled.
//   muscle: rectus abdominis ("the abs"), pectoralis minor, diaphragm, omohyoid,
//           gluteus minimus, psoas major, rhomboid major, subscapularis, supraspinatus,
//           piriformis, quadratus lumborum, sternohyoid, mylohyoid, coracobrachialis
//   organs: epiglottis, renal pelvis, urethra, left ventricle, right atrium

// ---------------------------------------------------------------------------
// Helpers shared by the game and the checker
// ---------------------------------------------------------------------------
export const baseName = (label) => label.replace(/\.[lr]$/, '');

export function matcher(match) {
  if (match instanceof RegExp) return (label) => match.test(baseName(label));
  const names = new Set([].concat(match));
  return (label) => names.has(baseName(label));
}

const bare = (phrase) => phrase.replace(/^(the|an|a) /, '');
const slug = (text) => bare(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Easy rounds use the everyday name with the anatomical one in brackets;
// the hardest rounds use the anatomical name alone.
export function promptFor(entry) {
  if (entry.layer === 'surface') return `Tap ${entry.common}`;
  if (entry.common && entry.tier <= 3) {
    return bare(entry.common) === bare(entry.medical)
      ? `Tap ${entry.common}`
      : `Tap ${entry.common} <small>(${bare(entry.medical)})</small>`;
  }
  return `Tap ${entry.medical}`;
}

// How the answer is named on the result card: always both names when there are two.
export function answerName(entry) {
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  if (entry.layer === 'surface') return cap(bare(entry.common));
  if (entry.common && bare(entry.common) !== bare(entry.medical)) return `${cap(bare(entry.medical))} (${bare(entry.common)})`;
  return cap(bare(entry.medical));
}

BANK.forEach((entry) => {
  entry.id = `${entry.layer}:${slug(entry.layer === 'surface' ? entry.common : entry.medical)}`;
});
