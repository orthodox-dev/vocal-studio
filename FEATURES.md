# Vocal Studio (Cantara): Feature Catalog

Planned features for the Cantara vocal trainer in this folder. Work on one feature at a time. Read `AGENTS.md` first.

When B asks to commit completed stages, update this file and `AGENTS.md` in that same commit, or immediately after. Mark each stage here closed or open to match the code. In `AGENTS.md`, record the branch, stack, done work, next work, and deferred items. The markdown must match the repo.

**Handoff:** Stages 1–9 are closed. Stages 10–12 are written on `bot-vocal-studio` in commit `3d6f544` and are not confirmed on a phone yet. The layout pass below is on this branch and is not on `main`. Do not deploy either to `main`.

Run locally on Windows with `npx vite dev --host 127.0.0.1 --port 8080` (`npm run dev` fails on Windows because `scripts/with-app-env.mjs` cannot spawn `vite`).

---

## 1. Color schemes and layout overhaul — closed

- Selectable color themes, saved in Settings. Done. The brown Booth palette is replaced. Five themes: Sunny morning (default), Mountain, Rainy, Coffee shop, and Wildflower.
- Screen layout stays the current structure. Color on every screen comes from the selected theme.

## 2. Expanded capture exercise library — closed

Done. The library is categories plus a setup form, not one list of every key. Go beyond 5-note scales and simple arpeggios. Each pattern is a category. Choosing one opens a setup — starting note, range, tempo, vowel, and repeats — instead of a list of every key. The starting note defaults inside the saved voice type’s comfortable range (bass E2–E4, baritone G2–G4, tenor C3–C5, alto F3–F5, mezzo A3–A5, soprano C4–C6). Notes outside that range stay available and are marked as a stretch.

- Octave arpeggio (1-3-5-8-5-3-1)
- Octave slide
- Triad and descending five-note patterns
- 9-note scale (1 up to 9 and back)
- Rossini scale (octave-and-a-half run, agility)
- Messa di voce (single sustained note, crescendo then decrescendo, pitch steady)
- Staccato-to-legato arpeggio
- Triplet runs (flexibility)
- Registration exercise (chest voice going up, lighter voice coming down)
- Grand scale (octave scales up and down)
- "Queen of scales" (two octaves on one breath on "ah")

Sources: NATS music theater resources (https://www.nats.org/Music_Theater_-_Resources.html), Singing Success (https://singingsuccess.com/voice-scales-for-singers/), Petersen Voice Studio on the Rossini scale (https://petersenvoicestudio.com/2014/01/24/the-rossini-scale/), Elizabeth Parcells daily exercises (https://www.elizabethparcells.com/interviews/Daily%20Vocal%20Exercises.pdf).

## 3. Recording countdown with metronome — closed

- Before recording, play a count-in (one bar of metronome clicks) synced to the tempo and time signature.
- The first sung note must land on beat one of the first bar.
- Optional metronome during the take: quiet clicks stay on that same grid while recording. They are playback only. They are not stored in the line, and a microphone frame that is just the click pitch is dropped.

## 4. Lyric capture — closed

Sung words are written under the notes by whisper.cpp in the browser. Recognized words are written into the note fields as soon as they are ready, including after recording has stopped. Singing is not treated as non-speech.

Includes the capture-page lyric request.

- The recognizer is a WebAssembly build of whisper.cpp. Audio stays in the browser and is not uploaded.
- Weights are the multilingual Whisper tiny model, so English, Arabic, and Spanish are in the same file. The q5_1 build ships at `public/models/ggml-tiny-q5_1.bin`. Capture loads that local file. It does not download a model when someone sings.
- MIT notices for the weights, whisper.cpp, and the wasm wrapper ship in `public/models/NOTICE.txt`.
- Word timestamps from the model are placed under the notes on Capture. The language control offers English, Arabic, and Spanish, and English is the default.
- Capture runs that local engine and writes each word into the note’s text field when recognition finishes, including after Stop. The singer can still edit a word by hand.
- Sliding a word onto a different note is not in this stage. It waits for stage 6.

## 5. Audio preview when dragging a note — closed

- While dragging a note up or down on the staff or the pitch roll, the new pitch plays and holds until the drag ends. A sideways drag changes length or order and stays silent. Arrow up and arrow down play a short tone of the new pitch.

## 6. Grid-based horizontal drag snapping — closed

- A sideways drag on a note or a rest snaps to the duration grid: whole, half, quarter, eighth, or sixteenth. A short drag does not change the length. One full step moves to the next value, and it stops at a sixteenth and a whole. The other notes stay as they are.
- A word under a note can be dragged onto another note.

## 7. End-to-end capture accuracy — closed

Includes the capture-page sheet-music look.

- Singing, or playing guitar or piano, produces accurate editable sheet music with the correct notes and timing. Pitch listens from the low piano range through a high guitar note and prefers the sounding fundamental when a harmonic is louder. Timing snaps to the tempo and the meter, down to a sixteenth, including rests. The written values add up to the length that was played.
- The capture page looks like a full page of sheet music and fills in as the user sings: full lines across the page, like piano sheet music, with real bass-clef and treble-clef images. Middle C and above sit on the treble staff. Lower notes sit on the bass staff.

## 8. Octave shift — closed

On Capture, after a line is written, Octave up and Octave down move every pitched note by one octave, or only the notes you tap. Rests stay. Words stay on their notes. A slide moves with its note. Tap a note on the staff or the pitch roll to select it, and tap again to clear it. With nothing selected, the buttons move the whole line. If the move would leave C1–C8, the line stays put.

Record, play, save, practice, octave, note and pause edits, time, tempo, metronome, language, and volume sit in one bar at the top of Capture. That bar stays on screen while the page scrolls, and the same controls wrap on a narrow screen.

## 9. Harmony companion view — closed

Includes the capture-page chord identification request.

Done. On Capture, each bar gets a chord name above the staff. A guitar or piano chord is named from the pitches sounding together: a G chord registers as G, and piano chords use the same names. A sung line suggests a chord from the notes in that bar. A collapsible panel beside the score switches among Piano, Guitar, and Names. The keyboard or fretboard lights the current chord, and playback moves the highlight with the bar. On a narrow screen the panel is a bottom sheet.

## Capture edits after stage 9 — closed

On Capture, Erase note, Add note, Erase pause, and Add pause edit the line. A new note or pause is a quarter, placed after the selection or at the end. Beat one drops every pause in front of the first note. A late entrance shifts the whole take so the first sound is beat one, and a rest later in the line stays. The metronome can stay on before, during, and after a take until it is turned off. It is not written into the line.

## 10. Lyrics on a real iPhone — in code, not confirmed on a phone

Tested on an iPhone 15 Pro against the deployed site, not the local server. The microphone permission was granted, and the sung words still never landed.

Done in commit `3d6f544`, waiting for a phone check off `main`:

- The live site sent `Cross-Origin-Embedder-Policy: credentialless`. iPhone Safari ignores that, so the page is not cross-origin isolated and whisper’s threaded WebAssembly never starts. The model file itself was already on the server.
- Production responses now send `require-corp`, which is the value Safari isolates. The dev server stays on `credentialless`. The Grok extensions script has no CORS header, so production serves it from `/grok-extensions.js` on the same origin.
- The recognizer was only fed through a silent script processor, which iPhone does not run. Capture now copies the microphone from the analyser path that already hears pitch.
- If the page is still not isolated, Capture uses the phone’s speech recognition, started in the record tap. That path is the backup. The on-device model is the one to confirm.

## 11. Faster word passes — in code, not confirmed on a phone

Whisper felt very slow on the phone. The old pass re-read the whole take every eight seconds and always computed token times.

Done in commit `3d6f544`:

- While recording, each pass reads about the last ten seconds, skips token timestamps, and runs about every three seconds. A pass already running is not stacked.
- Stop runs one full pass with token timestamps and writes those words onto the notes.

## 12. Show words while they are heard — in code, not confirmed on a phone

The singer could not tell whether Capture had picked up any words. The only cue was a small status line under the control bar.

Done in commit `3d6f544`:

- A banner at the top of Capture says when the model is loading, when it is listening, and prints the words as they arrive. After Stop it says it is writing them onto the notes. A failure stays in that same banner.

## Layout pass — closed

The same compact layout on a phone and on a wide window. The music stays the page. The controls stay small enough that the context still fits.

- Changing a field in the exercise setup does not jump the page to the top. Opening a different exercise still starts at the top.
- Begin stays above the tab bar on a narrow screen.
- The harmony panel sits in the page. On a phone it is under the staff. On a wide screen it is beside the staff.
- Page titles and the grand staff are smaller, and a wide window uses those same sizes. Capture’s record controls are a short row. Note edits sit on the staff. Nothing in that bar scrolls sideways.
- The pitch names beside the staves are gone, so the page can stay short. Once a line has notes, Names lays each note’s name on the notehead.