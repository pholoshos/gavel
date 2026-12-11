# GAVEL — third-party asset licences

All 3D assets under `public/assets/` are **CC0 (Creative Commons Zero, public domain)**.
No attribution is legally required for any of them. Downloaded **2026-12-11**.

The in-game credit line below is voluntary (Kenney asks for it, explicitly not mandatory).
Recommended single line for the credits screen:

> 3D assets by [Kenney](https://kenney.nl) — CC0.

---

## kenney-furniture — Furniture Kit (2.0)

- **Pack name:** Furniture Kit (2.0)
- **Source URL:** https://kenney.nl/assets/furniture-kit
- **Downloaded from:** signed link returned by `https://kenney.nl/download-link/<id>` (see *Notes* for the flow)
- **License (verbatim):** `License: (Creative Commons Zero, CC0)` — http://creativecommons.org/publicdomain/zero/1.0/
- **Attribution requirement:** none. Verbatim text from the bundled `License.txt`:
  > "This content is free to use in personal, educational and commercial projects.
  > Support us by crediting Kenney or www.kenney.nl (this is not mandatory)"
- **Date downloaded:** 2026-12-11
- **Retained:** 90 of 140 `.glb` files, in `kenney-furniture/furniture/` and `kenney-furniture/structure/`.
  Dropped the kitchen / bathroom / laundry / bedroom subsets (irrelevant to a courtroom + classroom).
- **Self-contained:** yes. These GLBs carry no image files; materials use `pbrMetallicRoughness.baseColorFactor`
  (e.g. `desk.glb` → material `wood` = `[0.896, 0.602, 0.393, 1]`, `metal` = `[0.741, 0.823, 0.840, 1]`).
- **Node naming quirk:** root nodes are exported from Unity and are suffixed `(Clone)`, e.g. `desk(Clone)`,
  and the child meshes are named `Mesh desk` / `Mesh drawer`. `manifest.json` records the root node name.

## kenney-shop — Mini Shop (2.1)

- **Pack name:** Mini Shop (2.1)
- **Source URL:** https://kenney.nl/assets/mini-shop
- **License (verbatim):** `License: (Creative Commons Zero, CC0)` — http://creativecommons.org/publicdomain/zero/1.0/
- **Attribution requirement:** none. Verbatim:
  > "You can use this content for personal, educational, and commercial purposes.
  > Support by crediting 'Kenney' or 'www.kenney.nl' (this is not a requirement)"
- **Date downloaded:** 2026-12-11
- **Retained:** 30 of 30 `.glb` files, in `kenney-shop/shop/`, `kenney-shop/structure/`, `kenney-shop/character/`.
- **External texture:** every GLB references `Textures/colormap.png` (relative URI). A copy of the pack's
  37 KB atlas sits in each category folder so three.js `GLTFLoader` resolves it. Recorded per entry as
  `texture` in the manifest.

## kenney-arena — Mini Arena (1.1)

- **Pack name:** Mini Arena (1.1)
- **Source URL:** https://kenney.nl/assets/mini-arena
- **License (verbatim):** `License: (Creative Commons Zero, CC0)` — http://creativecommons.org/publicdomain/zero/1.0/
- **Attribution requirement:** none, but the bundled `License.txt` carries
  > "Additional credit(s): Tony Schär"

  Tony Schär is a co-author. CC0 means no obligation; name them if you add a courtesy credit anyway.
- **Date downloaded:** 2026-12-11
- **Retained:** 19 of 22 `.glb` files in `kenney-arena/venue/`. Dropped `character-soldier.glb` (duplicate rig,
  wrong costume) and `weapon-spear.glb` / `weapon-sword.glb`.
- **External texture:** `Textures/colormap.png` (9 KB), same handling as Mini Shop.

## kenney-characters — Mini Characters (2.0)

- **Pack name:** Mini Characters (2.0)
- **Source URL:** https://kenney.nl/assets/mini-characters
- **License (verbatim):** `License: (Creative Commons Zero, CC0)` — http://creativecommons.org/publicdomain/zero/1.0/
- **Attribution requirement:** none (same wording as Mini Shop).
- **Date downloaded:** 2026-12-11
- **Retained:** 14 of 43 `.glb` files in `kenney-characters/character/`. Dropped the fantasy / medical /
  accessibility subsets (`character-alien`, `-robot`, `-knight`, `-raider`, `-soldier`, `-zombie`,
  `wheelchair*`, `aid-*`, `weapon-*`, `shield-*`, `item-luggage*`) — `aid-cane-*` and `wheelchair*` were
  dropped only because the current cast list doesn't call for them; they are still in the original zip.
- **External texture:** `Textures/colormap.png` (11 KB).
- **Rig:** 7 joints (`root`, `leg-left`, `leg-right`, `torso`, `arm-left`, `arm-right`, `head`), 2 skinned
  meshes (`body-mesh`, `head-mesh`), 2 skins, **33 embedded clips** per file. The debate-relevant ones:
  `idle`, `emote-yes`, `emote-no`, `interact-right`, `interact-left`, `holding-both`, `sit`, `walk`, `static`.
  Full list is in `characters[].allAnimations`.

---

## How the "suit / casual / judge" character ids were chosen

Kenney does not label these characters by occupation, so the assignment was verified rather than guessed:
each character's `body-mesh` `TEXCOORD_0` set was sampled against `Textures/colormap.png` and the dominant
colours counted. `character-male-d` is ~79% near-black (#303030–#404040) on the body with a skin-toned head
→ `speaker-suitable`. `character-male-c` is ~51% near-black → `judge`. `character-female-e` is dark body plus
light grey/white (shirt-and-tie read) → `speaker-suitable-f`. `character-male-a`/`-b` are multi-colour
→ `speaker-casual`. Treat these as costume hints, not lore.

## Sources that were rejected

- **quaternius.com** — reachable and CC0 (every pack page links `creativecommons.org/publicdomain/zero/1.0/`),
  but the free releases ship **Blends / FBX / OBJ only**. Confirmed by scraping the linked Google Drive
  folders for `ultimatefurniture` (`1n85oUi0RN5ZUXEIMKA-AnBsPErVXWcma`) and `animatedmen`
  (`17LibivOaUidsQhSkcxP3YYvDr0n7wIwu`): both contain exactly `Blends/`, `FBX/`, `OBJ/`, `License.txt`,
  previews — no glTF/GLB. The pack descriptions say so in terms ("All in FBX, OBJ and Blend formats").
  glTF variants are Patreon/itch purchases, so nothing was taken from them.
- **kenney.nl** packs with no GLTF output (e.g. `tiny-city`, which is a 2D tileset) were downloaded, verified
  as valid archives, and discarded for having zero `.glb` files.

## Notes on the Kenney download flow

Plain `curl` to `https://kenney.nl/assets/<slug>` needs a browser User-Agent, and the zip is *not* linked in
the HTML. The page exposes `data-download-id='<hex>'` (hex of `assets/<slug>`); a `GET` to
`https://kenney.nl/download-link/<hex>` **with `Referer` and `X-Requested-With: XMLHttpRequest`** returns
`{"url": "<signed link>"}`, and that link serves the zip.
