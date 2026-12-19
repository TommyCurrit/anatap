"""Print the unique structure names (left/right suffix removed) in each GLB given."""
import json, re, struct, sys
for path in sys.argv[1:]:
    with open(path, "rb") as f:
        f.read(12)
        n, _ = struct.unpack("<II", f.read(8))
        g = json.loads(f.read(n))
    names = sorted({re.sub(r"\.[lr]$", "", x["name"]) for x in g["nodes"]})
    print(f"== {path} ({len(names)} unique)")
    print("; ".join(names))
