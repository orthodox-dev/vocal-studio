## Demo

Live demo: https://lemonchiffon-chamois-754344.hostingersite.com/

![Cantara home: voice type, known range, and practice patterns](docs/screenshots/01-home.png)

![Exercise library: pick a pattern, then set the starting note, range, and tempo](docs/screenshots/02-exercise-library.png)

![Practice view: the notated exercise, live pitch, and a pitch guide with target notes](docs/screenshots/03-practice-pitch-guide.png)

![Capture: sing or play a line and it becomes editable sheet music](docs/screenshots/04-capture-sheet-music.png)

## Built with Grok

Cantara is built iteratively with Grok Build (CLI + editor) and Cursor. I plan in markdown first, then let the agent implement, test, and refine.

**How I plan**

- Write the brief and the rules in markdown before any code, so a new agent session can continue from the files alone.
- Update the docs in the same commit as the code, or the one right after.

**Markdown files in this repo**

- `AGENTS.md`: the workspace contract and handoff state: branch, stack, what is done, what is next, and what is deferred.
- `FEATURES.md`: the stage catalog, with each stage marked open or closed.
- `.grok/references/*.md`: deeper notes the agent opens on demand (browser QA, deploy target, data and auth, scaffolding, generated art, hibernate and revive).
- A newer working branch that is not published yet also keeps `START_HERE.md` (session brief), `PROGRESS.md` (what is done now), and `LOG.md` (step log).

**How the work moves**

- Develop on a `bot-*` branch and keep `main` stable. A push to `main` rebuilds the live site, so changes are checked locally and get a review pass first.
- I decide when anything is pushed.

**Agent routing**

- A primary Grok Bot routes work to specialist bots: `coder-v1` for code, `astro-review` for the review pass before a commit, `ui-taste` for UI advice, and `ticket-router` for tickets.

# Cantara

Cantara is a browser-based vocal studio. Find your voice type, map your range, practice scored patterns, and capture what you sing as editable sheet music. Pitch detection and lyric recognition run on your device, and audio is not uploaded.

**Live:** https://lemonchiffon-chamois-754344.hostingersite.com/

## Update history

Newest first. Each entry is one commit on `main` (date and short hash). Stage numbers match [FEATURES.md](FEATURES.md).

- **2026-10-29 · `b4be70f`** — Smaller Capture controls. Note names appear on the noteheads only when asked.
- **2026-10-28 · `d360901`** — Layout pass: the same compact screens on a phone and a wide window, so the music stays in reach.
- **2026-10-28 · `2ac83f1`** — Recorded the iPhone lyric follow-up in the feature catalog and agent notes.
- **2026-10-28 · `3d6f544`** — Stages 10–12: on-device lyrics on iPhone, faster word passes while recording, and a banner that shows words as they are heard. Not yet confirmed on a phone.
- **2026-10-28 · `674a33b`** — Builds for a Hostinger Node.js server.
- **2026-10-26 · `956fc45`** — Add or erase notes and pauses, keep the metronome running, and snap a late entrance to beat one.
- **2026-10-26 · `05ef650`** — Stage 9: hear and see the chords beside a take. Each sung word is written as its own note for as long as it is held.
- **2026-10-26 · `10bd590`** — Stages 7–8: sung takes are written on a grand staff, a line can shift by an octave, and Capture's controls share one bar.
- **2026-10-24 · `ba82213`** — Stage 6: sideways drags snap to the duration grid, and a word can slide onto another note.
- **2026-10-24 · `b3d2cd0`** — Noted that `main` is pushed only on request.
- **2026-10-24 · `d1ad922`** — Stage 5: the new pitch plays while a note is dragged up or down.
- **2026-10-24 · `ab65250`** — Stage 2: the voice-aware exercise library. Stages 1–4 marked closed.
- **2026-10-24 · `2846010`** — Stage 4: recognized words are written into the note fields as soon as Whisper finishes.
- **2026-10-24 · `c6206ff`** — Stage 3: a one-bar count-in so the first note lands on beat one.
- **2026-10-23 · `49c8366`** — Stage 1: five saved color themes replace the brown booth palette.
- **2026-10-23 · `ab4641b`** — Initial backup of the Cantara vocal studio.

## Features

The app has five main tabs: **Home**, **Library**, **Capture**, **Progress**, and **Settings**.

- **Find your voice:** sing five comfortable notes and Cantara names your voice type (bass through soprano).
- **Range sweep:** sing a sweep and Cantara marks the bottom, the top, and the easy middle of your range.
- **Practice and results:** pattern exercises (five-note scales, arpeggios, lip trills, sirens) with live pitch and a score for each take.
- **Exercise library:** each pattern is a category with a setup form for starting note, range, tempo, vowel, and repeats. Patterns include octave arpeggios and slides, the 9-note scale, the Rossini scale, messa di voce, staccato-to-legato, triplet runs, registration, grand scales, and two-octave "queen of scales". Starting notes default to your comfortable range, and notes outside it are marked as a stretch.
- **Capture:**
  - Sing, or play guitar or piano, and the take is written as sheet music on a grand staff, snapped to the tempo and meter down to a sixteenth, including rests.
  - A one-bar count-in, plus an optional quiet metronome that is not saved into the line.
  - Sung words are recognized on-device by whisper.cpp (WebAssembly, Whisper tiny model, shipped locally) and written under the notes. English, Arabic, and Spanish.
  - Edit the line: drag a note up or down to hear the new pitch, drag sideways to snap its length, slide a word onto another note, add or erase notes and pauses, and shift the whole line or selected notes by an octave.
  - A harmony panel names a chord for each bar and shows it on piano, guitar, or as chord names, following playback.
- **Progress:** best score by exercise, from takes saved on this device.
- **Settings:** five color themes (Sunny morning, Mountain, Rainy, Coffee shop, Wildflower), the pitch engine, and history on this device.

## Tech stack

- [TanStack Start](https://tanstack.com/start) with React 19, TanStack Router, and Vite
- Tailwind CSS 4 and Radix UI components
- Zustand, saved to the browser's `localStorage`
- whisper.cpp compiled to WebAssembly for on-device lyrics
- Nitro (`node-server` preset) for the production build
- TypeScript, ESLint, Prettier, and Node's built-in test runner

## Run locally

You need Node.js and npm.

```
npm install
npm run dev
```

This starts the dev server on port 8080. On Windows, `npm run dev` does not start, so run Vite directly:

```
npx vite dev --host 127.0.0.1 --port 8080
```

Then open http://127.0.0.1:8080/.

Other scripts:

```
npm run build       # production build (output in .output/)
npm run typecheck
npm test
npm run lint
```

## Project structure

```
src/
  routes/        Pages: home, voice, range, library, practice, results, capture, progress, settings
  components/    The screen for each page and shared UI
  lib/           Pitch detection, scoring, notation, chords, transcription, and app state
public/
  clefs/         Treble and bass clef images
  models/        Whisper tiny model and its license notices (NOTICE.txt)
server/          Server-side code for the Nitro build
scripts/         Dev, build, and check scripts
FEATURES.md      Feature stages and their status
AGENTS.md        Notes for agents working in this repo
```

## Deployment

The site is a Hostinger Node.js website. A push to `main` rebuilds it, and Hostinger starts `.output/server/index.mjs`. Accounts and the database are off. Everything a singer saves stays in their browser.

## Branches

- `main` is production and deploys the live site.
- `bot-vocal-studio` is where development happens.

## Credits

The Whisper model weights, whisper.cpp, and the WebAssembly wrapper are MIT licensed. Their notices ship in `public/models/NOTICE.txt`.