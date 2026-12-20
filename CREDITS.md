# Credits

## Anatomical model

The files in `models/source/` and `public/models/` are adapted from third-party work and are shared under
**Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)**.

- "Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0" — <https://github.com/Z-Anatomy/Models-of-human-anatomy>
- "BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan" — <https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html>
- GLB export of the Z-Anatomy body (`skin.glb`, `muscle.glb`, `bone.glb`, `organ.glb`, `vessel.glb`) from Acu361 — <https://github.com/Elwyn921/Acu361> (data CC BY-SA 4.0).
  Its changes to the upstream meshes are listed in `models/source/UPSTREAM_ATTRIBUTIONS.md`.

## Changes made here

`public/models/*.glb` were produced from `models/source/*.glb` with gltf-transform:
mesh simplification (muscle and bone ratio 0.35, organ ratio 0.6, error 0.0004; vessels not simplified), quantization and meshopt compression.
Node names and `extras` are unchanged. At runtime the viewer hides fascia and retinaculum sheets, organ membranes and linings, liver segments and lymph nodes.
The skin mesh is shown as modelled; `?figure=mannequin` smooths its groin at runtime instead.

Because the model is share-alike, anything distributed that includes these files (or adaptations of them)
must carry this attribution and the same license.
