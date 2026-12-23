# Bearing

A musical composition and rhythmic experimentation environment: one shared
musical page, interpreted independently by up to 15 instrument stems, each in
its own time signature, with phase drift, entrances, a selectable bearing,
and an authored ending. The same piece reveals different rhythmic
personalities depending on which stem is the bearing.

The intended sound world is primarily dark Viking industrial metal, with room
for orchestral, electronic, and traditional influences. The default piece,
"Cold Gate," is in D Dorian.

Authoritative design: [docs/BEARING_SPEC.md](docs/BEARING_SPEC.md).
Development history: [docs/bearing-development-transcript.md](docs/bearing-development-transcript.md).

## Core rules

- **One shared composition.** Stems do not have independently authored parts;
  each interprets the same page through its own meter and phase relationship.
- **The bearing is a reference, not a master clock.** It never rewrites other
  stems, forces a common meter, moves the shared pulse, or owns the ending.
  Changing it during playback takes effect on the next stop/start cycle.
- **Meters are manual:** numerator 2–16, denominator 2–12, per stem.
- **Phase drift** is per stem, fractional, continuous (never auto-returns)
  or cyclic (repeating relationship).
- **Entrances loop to the entrance** on a clean bar line; the silent intro is
  not replayed.
- **The ending is authored** on the piece: ending region, resonance decay,
  fade length and depth — not a preset.
- **Instrument body before processing.** Plucked, bowed, drum, piano, and
  other bodies are synthesized as instruments first; Natural / Tube /
  Digitizer color them afterward, with Intensity and Grain (Player ↔ Circuit).
  The instrument stays audible underneath at extreme settings.
- Local browser app, no account; the piece persists in `localStorage`.

## Develop

```bash
npm ci --ignore-scripts
npm run dev
```

## Verify

```bash
npm run typecheck
npm test
```

Note: `npm run build` also runs the database migration step
(`db:migrate`); it is a deploy build, not a plain compile check.

## Honest status

- The scheduler still runs on an integer sixteenth-note grid. Fractional bar
  lengths for uncommon denominators are preserved in the rhythm math, but
  event placement quantizes to that grid — full rhythmic precision is future
  work.
- Bearing reinterpretation is currently grouping/accent emphasis against the
  latched bearing plus tempo counting and compass reference; deeper
  reinterpretation remains development work.
- Synthesis-guide export (composition + per-stem configuration handoff) is a
  future objective, not implemented.
- Instrument bodies are synthesized approximations (string, bow, drum, and
  key models in Web Audio), not samples.
