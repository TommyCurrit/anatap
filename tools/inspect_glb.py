"""Print a summary of a GLB file: extensions, node/mesh counts, triangle count, names."""
import json
import struct
import sys


def read_json(path):
    with open(path, "rb") as f:
        magic, version, length = struct.unpack("<4sII", f.read(12))
        assert magic == b"glTF"
        clen, ctype = struct.unpack("<II", f.read(8))
        assert ctype == 0x4E4F534A
        return json.loads(f.read(clen))


for path in sys.argv[1:]:
    g = read_json(path)
    nodes = g.get("nodes", [])
    meshes = g.get("meshes", [])
    acc = g.get("accessors", [])
    tris = 0
    verts = 0
    for m in meshes:
        for p in m["primitives"]:
            if "indices" in p:
                tris += acc[p["indices"]]["count"] // 3
            verts += acc[p["attributes"]["POSITION"]]["count"]
    mesh_nodes = [n for n in nodes if "mesh" in n]
    print("==", path)
    print(" extensionsUsed:", g.get("extensionsUsed"))
    print(" nodes:", len(nodes), "mesh nodes:", len(mesh_nodes), "meshes:", len(meshes))
    print(" triangles:", tris, "vertices:", verts)
    print(" materials:", len(g.get("materials", [])), "textures:", len(g.get("textures", [])))
    print(" attributes:", sorted({a for m in meshes for p in m["primitives"] for a in p["attributes"]}))
    pmin = [1e9] * 3
    pmax = [-1e9] * 3
    for m in meshes:
        for p in m["primitives"]:
            a = acc[p["attributes"]["POSITION"]]
            for i in range(3):
                pmin[i] = min(pmin[i], a["min"][i])
                pmax[i] = max(pmax[i], a["max"][i])
    print(" local bounds:", [round(x, 3) for x in pmin], [round(x, 3) for x in pmax])
    has_xf = sum(1 for n in nodes if any(k in n for k in ("matrix", "translation", "rotation", "scale")))
    print(" nodes with transforms:", has_xf, "with extras:", sum(1 for n in nodes if "extras" in n))
    names = [n.get("name", "?") for n in mesh_nodes]
    print(" sample names:", names[:25])
    ex = next((n for n in nodes if "extras" in n), None)
    if ex:
        print(" sample extras:", ex["name"], ex["extras"])
    if "--names" in sys.argv:
        pass
