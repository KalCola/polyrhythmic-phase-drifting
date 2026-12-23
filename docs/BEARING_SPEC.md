# Bearing: App Intentions and Development Direction

_Saved Dec 23, 2026 from Caleb's shared spec. This is the authoritative design reference; outside-AI summaries/proposals are validated against it and against source, not the reverse._

## 1. What Bearing is intended to be

Bearing is a musical composition and rhythmic experimentation environment designed to create complex, layered, polyrhythmic music through independently interpreted instrument stems that all belong to one shared composition.

Its purpose is to let you construct music that evolves through:

- Polyrhythms.
- Independent time signatures.
- Phase drifting.
- Syncopation.
- Changing rhythmic emphasis.
- Layered instrumental arrangements.
- Different interpretations of the same musical composition.

The goal is not simply to make a conventional digital audio workstation or a drum sequencer. Bearing is intended to explore how one musical composition can take on different rhythmic identities depending on which instrument establishes the reference.

The intended sound world is primarily dark Viking industrial metal, with room for orchestral, electronic, traditional and other instrumental influences.

## 2. The central concept: the bearing

The bearing is the central rhythmic reference around which the entire composition is interpreted.

It is selectable from the active instrument stems.

It is not:

- A master clock.
- An instrument that controls when other instruments play.
- The owner of the composition's ending.
- A command to rewrite other stems' rhythms.
- A mechanism that forces every instrument into the same meter.

It establishes the reference perspective for the shared composition.

### Example: changing from drums to bass

Imagine the following arrangement:

- Drums: 4/4.
- Bass: 8/4.
- Violin: 7/8.
- Harp: 5/4.

Initially, the drums are selected as the bearing. The composition is perceived through the drum stem's 4/4 grouping.

You then select the bass as the bearing. Now the bass's 8/4 grouping becomes the reference. The drums retain their established 4/4 behavior, meaning two drum cycles occur within one bass measure.

The other instruments retain their own meters and rhythmic identities. Their relationships to the reference change naturally.

The underlying shared pulse does not abruptly change. The reference changes how the composition is grouped, accented and perceived.

This is one of the most important characteristics of Bearing: changing the bearing can make the same underlying composition feel like a substantially different musical arrangement.

## 3. The shared composition

All instruments play the same underlying musical piece. They do not each have independently authored compositions.

The composition is shared across all stems, with each instrument interpreting its musical material through its own rhythmic configuration.

The intended architecture includes:

- A shared musical page.
- Measures containing editable musical events.
- Notes, accents, rests and octave adjustments.
- Up to 15 individually configurable stems.
- Each stem independently interprets the shared material according to its own meter and phase relationship.

This is intended to preserve the identity of one composition while allowing its individual instrumental layers to interact in complex ways.

## 4. Individual instrument stems

Bearing should support up to 15 individual stems. These are actual individual instrument parts or vocal sections, not consolidated instrument-family buses.

Each stem should have independent controls for:

| Control | Purpose |
| --- | --- |
| Instrument | Select the individual instrument |
| Time signature | Independently configure numerator and denominator |
| Entrance | Define when the instrument begins playing |
| Phase drift | Control its evolving rhythmic relationship |
| Bearing eligibility | Allow the stem to become the reference |
| Mute | Silence the stem |
| Solo | Isolate the stem |
| Gain | Adjust its individual level |
| Octave | Adjust register for pitched instruments |
| Playing technique | Define how the instrument is performed |
| Sound character | Natural, Digitizer or Tube |

The instrument catalog should include, at minimum:

- Synthesizer.
- Drum set.
- Individual drum components such as kick, snare, hats, toms and cymbals.
- Standing/upright bass, including plucked, slapped and bowed techniques.
- Violin, viola and cello.
- Harp.
- Mandolin.
- 5-, 6- and 7-string guitars.
- 4-, 5- and 6-string bass guitars.
- Piano, electric piano and organ.
- Flute, horn, bells and other appropriate instruments.
- Ocarina (hollow-shell woodwind, distinct from flute) and Jew's harp / mouth harp (twanger), added 2026-12-23 at Caleb's direction.

A complete drum kit can be represented by one stem, or divided into individual stems. Both arrangements should be possible.

## 5. Time signatures

Every instrument stem must have independently configurable time signatures.

The intended interface uses two numeric fields:

- Beats per measure: numerator.
- Note that receives the beat: denominator.

The intended configuration range is:

- Numerator: 2 through 16.
- Denominator: 2 through 12.

These are manually entered values, not a restrictive list of preset signatures. The purpose is to permit unusual and unconventional combinations without forcing the user to choose from a conventional time-signature menu.

## 6. Phase drift and rhythmic evolution

Phase drift is a fundamental creative feature, not an incidental timing effect. It allows each instrument's rhythmic relationship to evolve against the shared composition and the selected bearing.

Two behaviors are intended:

**Continuous drift** — The phase relationship evolves continuously over time without automatically returning to its original position.

**Cyclic drift** — The phase relationship evolves through a repeating cycle, returning to a recurring pattern of relationships.

Both behaviors should be available independently for each stem.

Drift is intended to create musical tension, anticipation, release and evolving syncopation. It should not merely be a mathematical trick for moving instruments into alignment.

## 7. Playback and composition lifecycle

### Starting playback

Every new stop/start cycle begins at the beginning of the composition. All stems reset to their configured starting positions, entrances and phase-drift calculations.

### Changing the bearing

Changing the bearing during playback does not immediately reorient the active composition. The newly selected bearing takes effect on the next playback cycle.

### Instrument entrances

A stem configured to enter at measure 4 remains silent until its entrance. It should not replay the silent introductory measures when it loops.

### Looping

If a stem completes its musical page before the other stems, it returns to its own configured entrance point on a clean bar line. It continues playing until the composition reaches its authored ending.

### Ending

The ending is part of the composition itself, not a universal preset. The composition should define an ending region. Once the stems reach the appropriate ending point:

- New attacks stop except for explicitly written ending material.
- Existing notes and resonances are allowed to decay.
- Each instrument follows its own release characteristics.
- The composition applies its authored fade length and depth.

The desired effect is a natural musical ending with sustained resonance, rather than an abrupt global stop.

## 8. Instrument sound generation

One of the major problems identified in development is that the initial sound engine sounded too much like generic keyboards, regardless of instrument selection or processing.

The intended solution is to make each instrument sound like the instrument itself before applying additional sound processing.

### Plucked instruments

Guitar, bass, harp, mandolin and upright plucked/slapped bass should use instrument-specific excitation:

- Pick or finger attack.
- A bright transient that decays naturally.
- String resonance.
- Different decay characteristics for short and sustained notes.
- Slap articulation where applicable.

A guitar should not simply play three full-volume oscillators at the root, fifth and octave.

### Bowed instruments

Violin, viola, cello and bowed upright bass should have their own bowed-string behavior:

- Bow friction.
- A natural onset.
- Sustained string excitation.
- Instrument-specific resonance.
- Different tonal and response characteristics between instruments.

### Drums and metal percussion

Drums should have distinct physical sound identities. For example:

- Kick: pitch drop and beater transient.
- Snare: shell resonance and wire response.
- Cymbals: uneven metallic resonance and wash.
- Toms: individual drum body and pitch characteristics.

### Other instruments

Piano should have hammer excitation and decaying string behavior. Synthesizers should retain their electronic identity. Organ, electric piano, flute and horn should sound appropriate to their respective instrument types.

## 9. Natural, Digitizer and Tube

Each stem independently selects its processing character. These are intended as sound-processing choices, not substitutions for the underlying instrument.

| Mode | Intended behavior |
| --- | --- |
| Natural | Preserve the instrument's natural sound |
| Digitizer | Introduce digital attack character, potentially extending into the note body |
| Tube | Introduce amplifier drive, warmth, saturation, sag and cabinet response |

Two additional controls were discussed:

**Intensity** — Determines how much the processing character influences the instrument. For Tube, this controls the degree of amplifier character. For Digitizer, it controls how far the digital attack character extends into the note.

**Grain** — Blends the Player and Circuit characteristics. Player retains the original instrument character; Circuit introduces more pronounced digital character.

The intention is to retain the actual instrument underneath the processing, even when both controls are pushed toward their extreme settings. A guitar through Tube should still sound like a guitar through an amplifier, not a generic distorted oscillator.

## 10. Application interface and experience

The intended application is a focused, dark-themed musical composition environment.

Its established interface concepts include:

- A central bearing compass.
- Playback transport.
- Shared composition page.
- Individual stem list.
- Stem detail/configuration panel.
- Instrument picker grouped by family.
- Individual mute, solo and gain controls.
- Rhythmic relationship visualization.

The compass should help make the relationship between the selected bearing and other stems understandable. The interface should support experimentation without burying the musical concepts under unnecessary technical complexity.

## 11. Persistence and future output

The initial application is intended to work locally in the browser, without requiring an account. The composition and its configurations should persist locally.

A further development objective is to produce a useful synthesis guide or reference document that captures the composition and how each instrument interprets it. That handoff should eventually describe:

- The shared composition.
- Each instrument and its configuration.
- Time signatures.
- Entrances.
- Phase-drift settings.
- Bearing selection.
- Articulations.
- Processing settings.
- Ending behavior.

This is important because Bearing is intended to help develop musical ideas that can be taken beyond the application into a fuller production workflow.

## 12. What has been established versus what remains under development

| Feature | Development status |
| --- | --- |
| Shared composition | Established and initially implemented |
| Up to 15 individual stems | Established and initially implemented |
| Independent time signatures | Established and initially implemented |
| Selectable bearing | Established and initially implemented |
| Independent entrances | Established and initially implemented |
| Clean looping | Established in design and initially implemented |
| Authored ending | Established in design and initially implemented |
| D Dorian default | Established and implemented |
| Individual mute/solo/gain | Established and implemented |
| Instrument catalog | Initially implemented |
| Continuous and cyclic drift | Design established; implementation needs verification |
| Manual numeric meter entry | Required; implementation needs verification |
| Bearing reinterpretation | Core design established; engine needs validation |
| Physical instrument sound models | Development priority |
| Intensity and Grain | Processing design established; implementation needs validation |
| Full rhythmic precision | Requires further development |
| Composition visualization | Requires improvement |
| Synthesis-guide export | Future development |

## 13. The overall intention

Bearing is meant to be an environment where the rhythm is not dictated by one conventional master instrument, but explored through the relationships between independently interpreted parts of one composition.

The bearing provides the reference. The shared composition provides the musical material. The individual stems provide the independent instrumental identities and rhythmic interpretations. Phase drift creates movement between those identities. Instrument-specific synthesis provides the sound.

And the resulting composition should be capable of changing its perceived rhythmic character simply by changing the instrument used as its bearing.

The central idea is that the same musical piece can reveal different rhythmic personalities without becoming a different underlying composition.

That is the design principle everything else should serve.
