#!/usr/bin/env python3
"""Inspect a GLB/GLTF file without any 3D dependencies.

Prints the embedded JSON's node names, mesh names, animation clip names and the
accessor min/max bounds so the game code can figure out what to reference and
how big a model is (metres per model unit).

Usage:
    python3 inspect_glb.py FILE...
    python3 inspect_glb.py --tsv FILE...        # machine readable
    python3 inspect_glb.py --filter desk FILE...
"""
import base64
import json
import os
import struct
import sys


def read_gltf_json(path):
    """Return (json_dict, source_kind) for a .glb or .gltf path."""
    with open(path, "rb") as fh:
        blob = fh.read()
    if blob[:4] == b"glTF":
        version, total = struct.unpack("<II", blob[4:12])
        off = 12
        while off + 8 <= min(total, len(blob)):
            chunk_len, chunk_type = struct.unpack("<II", blob[off:off + 8])
            payload = blob[off + 8: off + 8 + chunk_len]
            if chunk_type == 0x4E4F534A:  # 'JSON'
                return json.loads(payload.decode("utf-8", "replace")), "glb v%d" % version
            off += 8 + chunk_len
        raise ValueError("no JSON chunk in GLB: %s" % path)
    return json.loads(blob.decode("utf-8", "replace")), "gltf"


def _buffers(json_data):
    out = []
    for b in json_data.get("buffers", []):
        uri = b.get("uri", "")
        if uri.startswith("data:"):
            out.append(base64.b64decode(uri.split(",", 1)[1]))
        else:
            out.append(None)
    return out


def collect_bounds(json_data):
    """Return (mins, maxs) merged over mesh POSITION accessors.

    Only POSITION accessors are trusted: NORMAL accessors are also VEC3 and
    carry min/max of -1..1, which would make every model look 2 units tall.
    """
    wanted = set()
    for mesh in json_data.get("meshes", []):
        for prim in mesh.get("primitives", []):
            idx = prim.get("attributes", {}).get("POSITION")
            if idx is not None:
                wanted.add(idx)
    mins = maxs = None
    candidates = []
    accessors = json_data.get("accessors", [])
    for idx in sorted(wanted):
        if idx < len(accessors):
            candidates.append(accessors[idx])
    if not candidates:  # nodes reference meshes through scenes only; be generous
        candidates = [a for a in accessors
                      if a.get("type") == "VEC3" and "min" in a and "max" in a]
    for acc in candidates:
        lo, hi = acc.get("min"), acc.get("max")
        if not lo or not hi:
            continue
        if mins is None:
            mins, maxs = list(lo[:3]), list(hi[:3])
            continue
        for i in range(3):
            mins[i] = min(mins[i], lo[i])
            maxs[i] = max(maxs[i], hi[i])
    return mins, maxs


def mesh_names(json_data):
    # glTF meshes have no name requirement; fall back to "mesh_<index>".
    return [m.get("name") or "mesh_%d" % i for i, m in enumerate(json_data.get("meshes", []))]


def inspect(path, deep=False):
    json_data, kind = read_gltf_json(path)
    nodes = json_data.get("nodes", [])
    named = [n["name"] for n in nodes if n.get("name")]
    meshes = mesh_names(json_data)
    anims = [a.get("name") or "anim_%d" % i
             for i, a in enumerate(json_data.get("animations", []))]
    mins, maxs = collect_bounds(json_data)
    size = [None if a is None else round(b - a, 4) for a, b in zip(mins or [], maxs or [])]
    skins = len(json_data.get("skins", []))
    rec = {
        "file": path,
        "kind": kind,
        "bytes": os.path.getsize(path),
        "nodes": named,
        "meshes": meshes,
        "animations": anims,
        "skins": skins,
        "min": mins,
        "max": maxs,
        "size": size,
    }
    if not deep:
        return rec
    rec["mesh_primitives"] = [len(m.get("primitives", [])) for m in json_data.get("meshes", [])]
    rec["images"] = [len(i.get("uri", "") or "") for i in json_data.get("images", [])]
    return rec


def main(argv):
    tsv = "--tsv" in argv
    filt = None
    if "--filter" in argv:
        i = argv.index("--filter")
        filt = argv[i + 1].lower()
        del argv[i:i + 2]
    paths = [a for a in argv if not a.startswith("--")]
    if not paths:
        print(__doc__)
        return 2
    rows = []
    for p in paths:
        try:
            rows.append(inspect(p, deep=tsv))
        except Exception as exc:  # noqa: BLE001
            print("ERR %s: %s" % (p, exc), file=sys.stderr)
    if tsv:
        print("file\tbytes\tnode\tmesh\tanimations\tsizeX\tsizeY\tsizeZ")
        for r in rows:
            node = (r["nodes"] or r["meshes"] or [""])[0]
            dims = r["size"] or ["", "", ""]
            dims = [""] * 3 if not r["size"] else dims
            print("%s\t%d\t%s\t%s\t%s\t%s\t%s\t%s" % (
                r["file"], r["bytes"], node, (r["meshes"] or [""])[0],
                ",".join(r["animations"]), dims[0], dims[1], dims[2]))
        return 0
    for r in rows:
        if filt and filt not in os.path.basename(r["file"]).lower():
            continue
        dims = "  ".join("n/a" if v is None else str(v) for v in (r["size"] or []))
        print("%s [%s %dB]" % (os.path.basename(r["file"]), r["kind"], r["bytes"]))
        print("   nodes: %s" % (", ".join(r["nodes"][:8]) or "(unnamed)"))
        print("   meshes: %s" % (", ".join(r["meshes"][:8]) or "(none)"))
        print("   anims: %s   skins: %d" % (", ".join(r["animations"][:12]) or "(none)", r["skins"]))
        print("   bounds size (xyz): %s" % dims)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
