# Asset contract

The engine (`src/`) reads only what this file lists. The art pipeline (`art/`, `scripts/build-art.ts`) and the audio module (`src/audio/`) must produce exactly this.

## Look

- Internal resolution 256x224, integer scaled, no smoothing.
- Every sprite and tileset is an indexed Aseprite file with at most 16 colors. Index 0 is transparent.
- Colors are snapped to BGR555 (each channel a multiple of 8).
- Outlines use a dark tinted color of the ramp (brightness 6% to 16%), never pure black.
- Ramps have 3 to 5 shades, moderate saturation, a few vivid accents. Light comes from the top left.
- Mediavida orange is the accent of the whole game: around `#f88820`, with a dark ramp to `#582810`.

## Pipeline

- Art sources live in `art/src/*.ts` as palettes plus ASCII pixel grids. They are TypeScript data only.
- `bun run art` turns each source into a Lua script in `.art-build/` (gitignored), runs Aseprite in batch mode, saves the editable file to `art/aseprite/<group>/<id>.aseprite` and exports the sheet to `public/assets/<group>/<id>.png` plus `<id>.json` (Aseprite `json-array` with `--list-tags`).
- Aseprite: `C:\Program Files (x86)\Steam\steamapps\common\Aseprite\Aseprite.exe` (1.3.18). Override with `ASEPRITE_PATH`.

### Manual retouches and test exports

- `bun run art [groups...]` first renders each requested group into a temporary staging directory, then checks `art/aseprite/<group>/*.aseprite` against the last generated hashes in `.art-build/protect/<group>.json`. If an original differs from both the staged copy and the manifest, the build warns and asks `[s/N]` before replacing anything. Enter/N or closing stdin cancels that group: its originals and `public/assets/<group>` stay untouched. Other clean groups still regenerate.
- `--force` (or `-y`) accepts overwriting detected edits without prompting. `--out <dir>` writes the full result (`art/aseprite`, `public/assets`, extra files such as `art/TILES.md`) under `<dir>` and never touches the project outputs; a new or empty directory is valid:
  - Preview a source change: `bun scripts/build-art.ts tiles --out .art-build/preview`
  - Compare `public/assets/tiles/*.png` there with the current files before rebuilding the project.
- If `.art-build/protect/` is missing (for example after `rm -rf .art-build`), detection falls back to comparing each existing original byte-for-byte with a freshly staged copy, so manual edits are still caught on the first run. On that first run, a source change without a manifest also differs and is reported as a candidate; confirm with `s` or `--force`.
- To keep a manual retouch made in Aseprite:
  1. Make the change in `art/aseprite/<group>/<id>.aseprite` and save. Running `bun run art <group>` warns; cancel (Enter/N) to preserve the file.
  2. Translate the change back into the palette/ASCII grid in `art/src/` (the source of truth), for example `art/src/tiles/<set>.ts`.
  3. Export to a test destination with `bun scripts/build-art.ts <group> --out <empty-dir>` and compare the PNG with the edited original.
  4. Once it matches, run `bun scripts/build-art.ts <group>` and confirm `s` (or use `--force`) to regenerate the canonical original and update its manifest.

## Characters: `public/assets/chars/<id>.png|json`

- Frame 16x32. Feet touch the bottom row; the sprite origin is bottom center.
- Tags (Aseprite frame tags, exact names):
  - `idle-down`, `walk-down`, `idle-up`, `walk-up`, `idle-side`, `walk-side` (side faces LEFT; the engine flips it for right). Walk tags have 4 frames, idle tags 1 or 2.
  - `attack` (3 frames, side view facing left), `hurt` (1), `cast` (2), `ko` (1, lying down, may use the bottom 16 rows only), `victory` (2).
  - Only the seven playable characters append `weary`, `recover`, `weary-down`, `hurt-down`, `recover-down` (1 frame each, 32 frames total per sheet). ATB uses the side poses, including the existing `hurt`; tactical combat uses the front-facing `-down` poses. Keep the feet aligned with the corresponding idle frame.
- Ids: `novato` (the silent hero), the party members listed in `src/data/party.ts`, and NPCs `npc-<name>`.

## Faces: `public/assets/faces/<id>.png`

- One 32x32 portrait per party member and per named NPC, same palette as the sprite.

## Enemies: `public/assets/enemies/<id>.png|json`

- Frame size free per enemy (16x16 up to 64x64; bosses up to 96x96), origin bottom center.
- Tags: `idle` (2 frames), `attack` (2), `hurt` (1).
- `bun scripts/build-art.ts enemies` exports both Gran Troll sheets. Map and ATB use `gran-troll` (64x64). The tactical board loads `gran-troll-tactical` (32x32, source `art/src/enemies/gran-troll-pose.ts`) and falls back to the original sheet if unavailable. Both use the same tags and bottom-center origin. Only `gran-troll` is an encounter ID.
- The same command exports `<id>-damaged` for `gran-troll`, `gran-troll-tactical`, `banhammer`, `ia-suprema` and `lagvos` from `art/src/enemies/boss-damage.ts`. Each variant keeps its original sheet's dimensions, origin, palette, tags and frame durations, including the tactical Troll's 180/300 ms attack and the four ATB bosses' 120/360 ms attacks.
- ATB and tactical combat select the damaged sheet while the boss is alive and below half HP, falling back to the original if unavailable. Reduced motion holds the first idle frame. These variants are visual only and have no encounter IDs.

## Tilesets: `public/assets/tiles/<set>.png|json`

- 16x16 tiles in a grid 16 tiles wide.
- `<set>.tiles.json` (written by the pipeline, not Aseprite): `{ "tileSize": 16, "columns": 16, "tiles": { "<name>": { "index": n, "solid": bool, "frames"?: [n, n, ...], "fps"?: number, "over"?: bool } } }`.
  - `over: true` tiles draw above characters (tree tops, roof edges).
  - Animated tiles list every frame index; `index` is the first.
- Sets: `plaza` (2026 fair town), `lan` (2005 LAN party hall and IRC tavern), `oro` (2011 OFF-Topic town and the Mafia mansion), `fin` (the End of the Thread hub, a void with a floating platform and light pillars), `futuro` (2036 ruined server halls), `cueva` (generic dungeon: the server sewers).

## Effects: `public/assets/fx/<id>.png|json`

- Frame 32x32, tag `play`. Ids: `slash`, `flame`, `ice`, `bolt`, `shadow`, `heal`, `buff`, `portal`, `sparkle`, `explosion`.

## UI: `public/assets/ui/`

- `window.png`: 24x24, a 3x3 grid of 8x8 pieces for a 9-slice window. The fill is a vertical gradient that tiles vertically.
- `cursor.png|json`: 16x16 pointing hand, tag `play` 2 frames.
- `icons.png|json`: 8x8 icons, one frame each, named by frame tags: `fire`, `ice`, `bolt`, `shadow`, `potion`, `ether`, `revive`, `key`, `sword`, `armor`, `helmet`, `accessory`.
- `font.png` + `font.json`: cells 8x12, 16 per row, glyph baseline at row 9. `font.json` is `{ "cell": [8, 12], "chars": "<every glyph in sheet order>", "widths": [n, ...] }`. Glyphs: printable ASCII plus `ÁÉÍÓÚáéíóúÑñÜü¿¡«»…`.
- `title.png`: 256x224 title backdrop, `logo.png|json`: the "MEDIAVIDA TRIGGER" logo.

## Audio: `src/audio/`

- `audio.ts` exports `playMusic(id: MusicId)`, `stopMusic()`, `playSfx(id: SfxId)`, `setVolume(music: number, sfx: number)`, `unlockAudio()` (call on first input).
- Everything is synthesized with WebAudio from TypeScript note data. All melodies are original.
- `MusicId`: `title`, `plaza`, `lan`, `oro`, `fin`, `futuro`, `cueva`, `battle`, `boss`, `final`, `victory`, `gameover`, `ending`, `tension`.
- `SfxId`: `cursor`, `confirm`, `cancel`, `hit`, `crit`, `miss`, `heal`, `fire`, `ice`, `bolt`, `shadow`, `levelup`, `chest`, `door`, `portal`, `save`, `text`, `run`, `buzz`.
