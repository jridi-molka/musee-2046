# HUMANITY 2046 — Le musée des réussites de l'Humanité

An immersive, first-person 3D museum built with Three.js for La Nuit de l'Info 2026.
Visitors pass through a portal, explore a hall of seven thematic capsules, dive into
each capsule's exhibition room and walk from 2006 to 2046. Every exhibit tells a
six-step story drawn **only** from the project's research files, with voice narration.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173  (development, hot reload)
npm run build      # production build in dist/
npm run preview    # serve dist/ on http://localhost:4173
```

Requirements: Node 18+. The only runtime dependency is `three`; Vite is the dev server and bundler.
The built `dist/` folder is static and uses relative paths, so it can be deployed to any web host
(GitHub Pages, Netlify, a school server) or opened from a USB key through any local static server.
Do not open `index.html` directly with `file://`: browsers block the JSON loading.

## The journey

| Stage | What happens | Code |
|---|---|---|
| 1. Intro | Start screen → an explorer walks across a light bridge above the Earth to the 2046 loop, reaches in, dissolves; the camera dives through. Skip button and `Échap`. | `world/intro.js`, `world/astronaut.js` |
| 2. Capsule hall | Circular gallery: animated floor, glass light-pillars, a 21-panel chronological frieze 2006 → 2046 on the wall, the "thread of time" column (one light per exhibit at its year, blue below 2026, orange above), seven capsule pods. Approaching or pointing at a pod highlights it and shows a preview. | `world/museum.js`, `world/capsules.js` |
| 3. Entering a capsule | Camera approaches the pod, the pod opens, rings and light column surge, the camera dives in, warp tunnel in the capsule's colour, arrival in the room. | `main.js#enterCapsule`, `scene3d.js#transition`, `world/portals.js` |
| 4. Exhibition room | Walkable room per capsule with its own atmosphere (clinic, data centre, biosphere, observatory, agora, city, archive). Exhibits stand left and right in chronological order along a floor timeline; a "2026 · aujourd'hui" arch separates documented history (capsule colour) from future scenarios (orange wireframe). The end wall is the "2046 → 2066" window, with a portal back to the hall. | `world/rooms.js`, `world/models.js` |
| 5. Discovery | Approach or click an exhibit: the model lifts, the camera frames the holographic story panel, which pages through **Contexte · Problème · Innovation · Solution · Impact · Vers 2046 · Sources**. Narration reads the same text and turns the pages as it goes. | `ui/holoPanel.js`, `audio/narration.js`, `ui/interface.js` |

## Controls

- **Desktop**: drag to look; click empty space for full mouse-look (pointer lock, `Échap` to release). `W A S D` / `↑ ↓` walk, `← →` turn, `Shift` runs. Click or `Entrée` enters a capsule or opens an exhibit.
- **In an exhibit**: `← →` story steps, `Espace` play/pause narration, `N` / `P` next/previous exhibit, `Échap` leave.
- **Anywhere**: `R` back to the hall, `M` map, `T` text version, `V` sound, `H` help.
- **Touch**: left thumb joystick to walk, drag on the right to look, tap to open.
- **Accessible alternatives**: the *Plan* drawer flies the camera to any capsule or exhibit without walking; *Texte* opens the complete museum as structured HTML (all stories, sources and links); each exhibit has a *Texte* transcript; narration has captions. If WebGL is unavailable, the text museum is offered instead.

## Data integration

The JSON files in `public/data/` are the single source of truth and are copied unchanged from the research deliverable:

| File | Used for |
|---|---|
| `capsules.json` | The 7 pods and rooms: number, name, tagline, central question |
| `achievements.json` | The 21 exhibits (13 `REAL`, 8 `FUTURE_SCENARIO`) |
| `timelines.json` | Exhibit order inside each room (cross-checked against achievements) |
| `awareness.json` | The "2046 → 2066" window: messages, remaining problems, actions today |
| `sources.json` | The *Sources* step of each exhibit (title, author, date, type, URL) |

How the six-step story maps onto existing fields (`src/data/content.js#buildStory`):

| Step | REAL exhibit | FUTURE_SCENARIO exhibit |
|---|---|---|
| Contexte | `historical_context` | `historical_context` |
| Problème | `problem` | `problem` |
| Innovation | `how_it_works` + `people_and_organizations` | same |
| Solution | `solution` + `milestones` | `solution` + `development_roadmap` |
| Impact | `impact` + `before_after` | `impact` + `before_after` |
| Vers 2046 | `remaining_challenges` + the linked scenario, if any | `scientific_foundation` + `risks_and_limitations` + `awareness_message` |
| Sources | `confidence_level`, `confidence_justification`, `sources` resolved in `sources.json` | same |

A real exhibit is linked to the scenario of the same capsule that cites the same sources (for example HEALTH-001 → HEALTH-F001). When no scenario is linked, the panel says so instead of inventing a future.
Scenarios always show their `disclaimer`, a "≈" before the year, an orange badge "SCÉNARIO FUTUR · NON RÉALISÉ", and an orange wireframe model.
`content.js` validates required fields and source IDs at load time and lists anything missing in the console and at the end of the text museum. With the stage-1 data, nothing is missing.

`docs/stage2_backlog_UNVERIFIED.json` (unverified leads) is deliberately **not** loaded: it has no sources and its own header says not to publish it as facts. `docs/` also keeps the research PDF, the catalogue CSV and the visual references.

**Adding content**: add entries to `achievements.json` / `timelines.json` / `sources.json` with the same schema. Rooms grow in length automatically, the hall frieze and time column update, and a new capsule in `capsules.json` gets a pod (add its colours and atmosphere to `CAPSULE_STYLE` in `content.js`).

## Narration

`src/audio/narration.js` uses a provider interface:

- **BrowserSpeechProvider** (default): the Web Speech API, picking a French voice (natural/neural voices first). Works offline with no key.
- **RemoteTTSProvider**: set `window.HUMANITY_TTS_ENDPOINT = '/api/tts'` before `main.js` loads. The frontend POSTs `{ text, lang }` and plays the returned audio. Your server holds the AI TTS key; **no key ever goes in frontend code**.
- **CaptionOnlyProvider**: automatic fallback when no voice exists. Captions advance at reading pace so the visit still works.

Narration never starts on its own. It reads the text shown on the panel, sentence by sentence, with captions, a progress bar, Play / Pause / Resume / Stop, and it turns the 3D panel to the step being read.

## Architecture

```
index.html                 entry point + DOM interface skeleton
src/main.js                App: boot, journey state machine, navigation, keyboard, settings
src/scene3d.js             Engine: renderer, bloom post-process, render loop, world switching + disposal, warp transition
src/camera.js              First-person camera rig + cinematic flyTo
src/controls.js            Keyboard, mouse drag / pointer lock, touch joystick
src/world/intro.js         Stage 1 cinematic
src/world/astronaut.js     Procedural jointed explorer
src/world/museum.js        Stage 2 hall
src/world/capsules.js      Capsule pods (hover, preview, opening)
src/world/rooms.js         Stage 4 rooms, stations, focus mode, collisions
src/world/portals.js       Portal rings, energy membrane shader, warp tunnel
src/world/models.js        21 procedural exhibit models + hologram materials
src/interactions/raycasting.js   Picking + hover registry
src/ui/holoPanel.js        Canvas-rendered 3D panels (labels, story pages, boards)
src/ui/interface.js        HUD, exhibit dock, captions, transcript, guide, dialogs, overlays
src/audio/narration.js     TTS providers + narrator
src/audio/sfx.js           Synthesised ambience and sound effects (Web Audio)
src/data/content.js        JSON loading, validation, mapping to exhibits and stories
src/effects/particles.js   Dust, stars, bursts
src/utils/                 tween engine, GPU disposal
public/data/               research JSON (source of truth)
```

Worlds share one interface (`root`, `enter()`, `update(dt)`, `collide(pos, r)`, `dispose()`). The engine runs a single `requestAnimationFrame` loop. On every world change it disposes all geometries, materials and textures of the previous world, builds the next one while the warp tunnel hides the work, and precompiles its shaders before revealing it.

All 3D content is procedural: no model, texture or audio files to download. The first load is ~180 KB of gzipped JavaScript plus ~60 KB of JSON.

## Performance and accessibility

- Quality presets (Élevée / Équilibrée / Légère) control pixel ratio and bloom. Weaker or touch devices start in *Équilibrée*. If the hall runs below ~28 fps for 5 s, the quality drops one step on its own.
- `prefers-reduced-motion` (or the setting) skips the cinematic intro and the warp, replaces them with fades, and slows ambient motion.
- Every action has a keyboard path. Dialogs move keyboard focus inside when they open and give it back when they close; controls carry labels, and the text museum covers the full content.
- Audio is created only after a click on the start screen, and it can be muted at any time.

## Known limitations

- Exhibit "experiences" described in the data (interactive maps, simulators, folding workshops…) are shown as planned experiences on each panel. They are not implemented as mini-games.
- Voice quality depends on the voices installed with the browser and system (Edge and Chrome include good French neural voices; some Linux setups have none, and fall back to captions).
- Pointer lock is unavailable inside some embedded previews (iframes). Drag-to-look still works there.
- Stage-1 data covers 21 exhibits. The layout scales to more, but the research targets (15–25 achievements per capsule) are for the team to source and verify.
