import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Compass as CompassIcon, Minus, Play, Plus, Square, Trash2 } from "lucide-react";
import { GROUP_ORDER, INSTRUMENTS, MAX_STEMS, instrumentById } from "@/lib/music/catalog";
import { Engine, type EngineView } from "@/lib/music/engine";
import { loadSession, saveSession } from "@/lib/music/session";
import { snapshot, useSession } from "@/lib/music/store";
import type {
  DriftMode,
  ModeId,
  Stem,
  Technique,
  SynthTone,
  TransientMode,
} from "@/lib/music/types";
import {
  beatUnit,
  degreeLabel,
  displayBpm,
  endingGate,
  fadeBeatsFromSixteenths,
  KEYS,
  locate,
  MODE_LABELS,
  mod,
  playoutEnd,
  sixteenthsPerBar,
} from "@/lib/music/theory";

const TRANSIENTS: { id: TransientMode; label: string }[] = [
  { id: "natural", label: "Natural" },
  { id: "digitizer", label: "Digitizer" },
  { id: "tube", label: "Tube" },
];

export function Studio() {
  const session = useSession();
  const engineRef = useRef<Engine | null>(null);
  const [view, setView] = useState<EngineView>({
    playing: false,
    g: 0,
    ended: false,
    latchedBearingId: null,
    latchedMeterNum: null,
    latchedMeterDen: null,
  });
  const [picker, setPicker] = useState(false);
  const [query, setQuery] = useState("");
  const [cell, setCell] = useState(0);

  useEffect(() => {
    const loaded = loadSession();
    if (loaded) useSession.getState().hydrate(loaded);
    else useSession.getState().markReady();
    const engine = new Engine(() => snapshot(useSession.getState()));
    engineRef.current = engine;
    let frame = 0;
    let last = 0;
    const loop = (now: number) => {
      if (now - last > 80) {
        last = now;
        setView(engine.view());
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA")
      ) {
        return;
      }
      if (event.code === "Space") {
        event.preventDefault();
        engine.toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    const unsub = useSession.subscribe((state) => {
      if (!state.ready) return;
      saveSession(snapshot(state));
    });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey);
      unsub();
      engine.dispose();
    };
  }, []);

  const { piece, stems, pacerId, selectedId, selectedMeasure } = session;
  const pacer = stems.find((stem) => stem.id === pacerId) ?? stems[0];
  const selected = stems.find((stem) => stem.id === selectedId) ?? stems[0];
  const selectedInst = selected ? instrumentById(selected.instrumentId) : undefined;
  const count = piece.measures.length;
  const gate = endingGate(stems, count, piece.endingStart);
  const playout = playoutEnd(stems, count, gate);
  // While playing, the bearing latched at start() governs display, compass
  // and tempo counting. Choosing a new bearing only takes effect on the
  // next stop/start cycle (spec section 7).
  const latchedActive = view.playing && view.latchedBearingId !== null;
  const bearingId = latchedActive ? view.latchedBearingId! : pacerId;
  const bearingStem = stems.find((stem) => stem.id === bearingId) ?? pacer;
  const bearingMeterNum =
    latchedActive && view.latchedMeterNum !== null
      ? view.latchedMeterNum
      : (bearingStem?.meterNum ?? 4);
  const bearingMeterDen =
    latchedActive && view.latchedMeterDen !== null
      ? view.latchedMeterDen
      : (bearingStem?.meterDen ?? 4);
  const bearingPending = view.playing && pacerId !== bearingId;
  const shownBpm = displayBpm(piece.quarterBpm, bearingMeterDen);
  const bpmMin = displayBpm(72, bearingMeterDen);
  const bpmMax = displayBpm(150, bearingMeterDen);
  const unit = beatUnit(bearingMeterDen);
  const fadeBeats = fadeBeatsFromSixteenths(piece.fadeSixteenths, bearingMeterDen);
  const measure = piece.measures[selectedMeasure];
  const activeCell = measure?.cells[cell];

  const locations = useMemo(
    () => stems.map((stem) => ({ stem, loc: locate(stem, count, view.g, gate) })),
    [stems, count, view.g, gate],
  );
  const bearingEpb = sixteenthsPerBar(bearingMeterNum, bearingMeterDen);
  const bearingStep = latchedActive
    ? mod(view.g, bearingEpb)
    : (locations.find((item) => item.stem.id === bearingId)?.loc.step ?? 0);

  const phaseLabel = view.ended
    ? "The piece has rung out."
    : view.g >= playout
      ? "Resonance — this piece is falling away."
      : view.g >= gate
        ? "Ending. Loops have stopped. Each stem finishes on its own bar line."
        : "Body. A stem that finishes early loops back to its entrance.";

  return (
    <main className="mx-auto grid w-full max-w-6xl gap-4 px-4 py-4 lg:grid-cols-12 lg:px-6 lg:py-6">
      <section className="flex flex-col gap-4 lg:col-span-7">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-display text-4xl leading-none tracking-widest text-fg uppercase">
              Bearing
            </p>
            <p className="mt-1 text-sm text-muted">One page. Each stem in its own meter.</p>
          </div>
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-2 rounded-md bg-accent px-4 text-sm font-medium text-accent-fg"
            onClick={() => engineRef.current?.toggle()}
          >
            {view.playing ? (
              <Square className="size-4" aria-hidden />
            ) : (
              <Play className="size-4" aria-hidden />
            )}
            {view.playing ? "Stop" : view.ended ? "Play again" : "Play"}
          </button>
        </header>

        <div className="rounded-md border border-border bg-surface p-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-xs tracking-widest text-muted uppercase">Tempo feel</p>
              <p className="font-display text-5xl leading-none tabular-nums text-fg">{shownBpm}</p>
              <p className="mt-1 text-sm text-muted">
                {unit}
                {bearingStem
                  ? ` · ${instrumentById(bearingStem.instrumentId)?.name ?? "Stem"} ${bearingMeterNum}/${bearingMeterDen}`
                  : ""}
              </p>
            </div>
            <div className="flex gap-2">
              <IconButton
                label="Slower"
                onClick={() => session.setDisplayBpm(shownBpm - 1, bearingMeterDen)}
              >
                <Minus className="size-4" />
              </IconButton>
              <IconButton
                label="Faster"
                onClick={() => session.setDisplayBpm(shownBpm + 1, bearingMeterDen)}
              >
                <Plus className="size-4" />
              </IconButton>
            </div>
          </div>
          <input
            className="mt-3 h-11 w-full"
            type="range"
            min={bpmMin}
            max={bpmMax}
            value={shownBpm}
            aria-label="Tempo feel"
            onChange={(event) => session.setDisplayBpm(Number(event.target.value), bearingMeterDen)}
          />
          <p className="text-sm text-muted">
            Counted from the bearing. Changing it does not lurch the page.
          </p>
          {bearingPending ? (
            <p className="mt-1 text-sm text-accent" role="status">
              New bearing pending — it takes effect on the next play. This pass still counts from{" "}
              {bearingStem
                ? (instrumentById(bearingStem.instrumentId)?.name ?? "the latched stem")
                : "the latched stem"}
              .
            </p>
          ) : null}
        </div>

        <Compass
          locations={locations}
          pacerId={bearingId}
          pacerStep={bearingStep}
          pacerEpb={bearingEpb}
        />
        <p className="text-sm text-muted">{phaseLabel}</p>

        <div className="rounded-md border border-border bg-surface p-4">
          <label className="block">
            <span className="text-xs tracking-widest text-muted uppercase">Piece</span>
            <input
              value={piece.name}
              aria-label="Piece name"
              className="mt-1 w-full bg-transparent font-display text-3xl tracking-widest text-fg uppercase outline-none"
              onChange={(event) => session.setName(event.target.value)}
            />
          </label>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Field label="Key">
              <Select value={piece.key} onChange={(value) => session.setKey(value)}>
                {KEYS.map((key) => (
                  <option key={key} value={key}>
                    {key}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Mode">
              <Select value={piece.mode} onChange={(value) => session.setMode(value as ModeId)}>
                {Object.entries(MODE_LABELS).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="mt-4 flex items-center justify-between gap-2">
            <p className="text-xs tracking-widest text-muted uppercase">Measures</p>
            <Stepper
              value={count}
              label="Measure count"
              onPrev={() => session.setMeasureCount(count - 1)}
              onNext={() => session.setMeasureCount(count + 1)}
            />
          </div>
          <div className="mt-2 grid grid-cols-8 gap-1">
            {piece.measures.map((_, index) => {
              const number = index + 1;
              const ending = number >= piece.endingStart;
              const here =
                selected &&
                locations.find((item) => item.stem.id === selected.id)?.loc.measure === number;
              return (
                <button
                  key={number}
                  type="button"
                  aria-pressed={index === selectedMeasure}
                  className={`min-h-11 rounded-md border text-sm tabular-nums ${
                    index === selectedMeasure
                      ? "border-accent bg-accent text-accent-fg"
                      : ending
                        ? "border-accent/50 bg-accent/15 text-fg"
                        : "border-border bg-surface-2 text-fg"
                  }`}
                  onClick={() => session.selectMeasure(index)}
                >
                  {number}
                  {here ? <span className="mt-0.5 block text-xs">now</span> : null}
                </button>
              );
            })}
          </div>

          <div className="mt-4">
            <p className="text-xs tracking-widest text-muted uppercase">
              Measure {selectedMeasure + 1} · same notes for every stem
            </p>
            <div className="mt-2 grid grid-cols-8 gap-1">
              {measure?.cells.map((item, index) => (
                <button
                  key={index}
                  type="button"
                  aria-pressed={cell === index}
                  className={`min-h-14 rounded-md border px-1 text-sm ${
                    cell === index
                      ? "border-accent"
                      : item.accent
                        ? "border-fg/40"
                        : "border-border"
                  } ${item.rest ? "bg-bg text-muted" : "bg-surface-2 text-fg"}`}
                  onClick={() => {
                    setCell(index);
                    session.cycleCell(selectedMeasure, index);
                  }}
                >
                  <span className="block font-display text-lg leading-none">
                    {item.rest ? "—" : degreeLabel(piece.mode, item.degree)}
                  </span>
                  <span className="text-xs">{item.accent ? "accent" : " "}</span>
                </button>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <TextButton
                onClick={() => session.toggleAccent(selectedMeasure, cell)}
                disabled={!activeCell || activeCell.rest}
              >
                {activeCell?.accent ? "Clear accent" : "Accent"}
              </TextButton>
              <TextButton onClick={() => session.cycleCell(selectedMeasure, cell)}>
                Next degree
              </TextButton>
            </div>
            <p className="mt-2 text-sm text-muted">
              Accents are written once. Each meter puts them on a different beat.
            </p>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <Field label="Ending begins">
              <Stepper
                value={piece.endingStart}
                label="Ending start measure"
                onPrev={() => session.setEndingStart(piece.endingStart - 1)}
                onNext={() => session.setEndingStart(piece.endingStart + 1)}
              />
            </Field>
            <Field label={`Resonance · ${fadeBeats} ${unit}`}>
              <input
                className="h-11 w-full"
                type="range"
                min={1}
                max={16}
                step={0.5}
                value={fadeBeats}
                aria-label="Resonance length"
                onChange={(event) =>
                  session.setFadeBeats(Number(event.target.value), bearingMeterDen)
                }
              />
            </Field>
            <Field label={`Fall · ${Math.round(piece.fadeDepth * 100)}%`}>
              <input
                className="h-11 w-full"
                type="range"
                min={0}
                max={100}
                value={Math.round(piece.fadeDepth * 100)}
                aria-label="How far the level falls"
                onChange={(event) => session.setFadeDepth(Number(event.target.value) / 100)}
              />
            </Field>
          </div>
          <p className="mt-2 text-sm text-muted">
            The fall is written on this piece, not picked from a preset. Tube hangs, digitizer dies
            short, natural follows the instrument.
          </p>
        </div>
      </section>

      <section className="flex flex-col gap-3 lg:col-span-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-2xl tracking-widest uppercase">
            Stems {stems.length}/{MAX_STEMS}
          </h2>
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-2 rounded-md border border-border bg-surface px-3 text-sm disabled:opacity-40"
            disabled={stems.length >= MAX_STEMS}
            onClick={() => setPicker(true)}
          >
            <Plus className="size-4" aria-hidden />
            Add
          </button>
        </div>
        <ul className="flex flex-col gap-2">
          {locations.map(({ stem, loc }) => {
            const inst = instrumentById(stem.instrumentId);
            const isPacer = stem.id === pacerId;
            const status = loc.done
              ? "Done"
              : view.g >= playout
                ? "Ringing"
                : loc.waiting
                  ? "Waiting"
                  : `m${loc.measure}`;
            return (
              <li key={stem.id}>
                <div
                  className={`rounded-md border p-3 ${
                    stem.id === selectedId ? "border-accent bg-surface" : "border-border bg-surface"
                  } ${isPacer ? "border-l-4 border-l-accent" : ""}`}
                >
                  <button
                    type="button"
                    className="w-full text-left"
                    onClick={() => session.select(stem.id)}
                  >
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-medium">{inst?.name ?? "Stem"}</span>
                      <span className="shrink-0 text-sm text-muted tabular-nums">{status}</span>
                    </span>
                    <span className="mt-1 block text-sm text-muted">
                      {stem.meterNum}/{stem.meterDen} · in at {stem.entrance} ·{" "}
                      {labelTransient(stem.transient)}
                      {inst?.pitched ? ` · oct ${stem.octave > 0 ? "+" : ""}${stem.octave}` : ""}
                      {stem.drift
                        ? ` · drift ${stem.drift > 0 ? "+" : ""}${formatDrift(stem.drift)} ${stem.driftMode}`
                        : ""}
                    </span>
                  </button>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <TextButton pressed={isPacer} onClick={() => session.setPacer(stem.id)}>
                      <CompassIcon className="size-4" aria-hidden />
                      {isPacer
                        ? bearingPending
                          ? "Bearing (next play)"
                          : "Bearing"
                        : "Make bearing"}
                    </TextButton>
                    <TextButton
                      pressed={stem.mute}
                      onClick={() => session.updateStem(stem.id, { mute: !stem.mute })}
                    >
                      Mute
                    </TextButton>
                    <TextButton
                      pressed={stem.solo}
                      onClick={() => session.updateStem(stem.id, { solo: !stem.solo })}
                    >
                      Solo
                    </TextButton>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        {selected && selectedInst ? (
          <div id="stem-detail" className="rounded-md border border-border bg-surface p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-2xl tracking-wide uppercase">
                  {selectedInst.name}
                </h3>
                <p className="text-sm text-muted">
                  {selectedInst.pitched ? "Pitched · octave folds into range" : "Unpitched"}
                </p>
              </div>
              <button
                type="button"
                className="inline-flex min-h-11 items-center gap-2 rounded-md border border-border px-3 text-sm disabled:opacity-40"
                disabled={stems.length <= 1}
                onClick={() => session.removeStem(selected.id)}
              >
                <Trash2 className="size-4" aria-hidden />
                Remove
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <Field label="Beats (2–16)">
                <MeterNumberField
                  key={`${selected.id}-num`}
                  value={selected.meterNum}
                  min={2}
                  max={16}
                  label="Time signature numerator, 2 to 16"
                  onCommit={(value) => session.updateStem(selected.id, { meterNum: value })}
                />
              </Field>
              <Field label="Division (2–12)">
                <MeterNumberField
                  key={`${selected.id}-den`}
                  value={selected.meterDen}
                  min={2}
                  max={12}
                  label="Time signature denominator, 2 to 12"
                  onCommit={(value) =>
                    session.updateStem(selected.id, { meterDen: value as Stem["meterDen"] })
                  }
                />
              </Field>
              <Field label="Entrance">
                <Stepper
                  value={selected.entrance}
                  label="Entrance measure"
                  onPrev={() =>
                    session.updateStem(selected.id, { entrance: selected.entrance - 1 })
                  }
                  onNext={() =>
                    session.updateStem(selected.id, { entrance: selected.entrance + 1 })
                  }
                />
              </Field>
              <Field label="Drift mode">
                <Select
                  value={selected.driftMode}
                  onChange={(value) =>
                    session.updateStem(selected.id, { driftMode: value as DriftMode })
                  }
                >
                  <option value="cyclic">Cyclic — shifts at bar lines</option>
                  <option value="continuous">Continuous — slides within the bar</option>
                </Select>
              </Field>
            </div>
            <Field
              label={`Phase drift · ${selected.drift > 0 ? "+" : ""}${formatDrift(selected.drift)} steps/bar (${selected.driftMode})`}
            >
              <input
                className="h-11 w-full"
                type="range"
                min={-2}
                max={2}
                step={0.25}
                value={selected.drift}
                aria-label="Phase drift in steps per bar"
                onChange={(event) =>
                  session.updateStem(selected.id, { drift: Number(event.target.value) })
                }
              />
              <span className="flex justify-between text-xs text-muted">
                <span>−2</span>
                <span>0</span>
                <span>+2</span>
              </span>
            </Field>

            <div className="mt-3 grid grid-cols-3 gap-2">
              {TRANSIENTS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected.transient === item.id}
                  className={`min-h-11 rounded-md border text-sm ${
                    selected.transient === item.id
                      ? "border-accent bg-accent text-accent-fg"
                      : "border-border bg-surface-2 text-fg"
                  }`}
                  onClick={() => session.updateStem(selected.id, { transient: item.id })}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <Field label={`Intensity · ${Math.round(selected.transientAmount * 100)}%`}>
              <input
                className="h-11 w-full"
                type="range"
                min={0}
                max={100}
                value={Math.round(selected.transientAmount * 100)}
                aria-label="Processing intensity"
                onChange={(event) =>
                  session.updateStem(selected.id, {
                    transientAmount: Number(event.target.value) / 100,
                  })
                }
              />
            </Field>
            {selected.transient !== "natural" ? (
              <Field label={`Grain · ${Math.round(selected.grain * 100)}%`}>
                <input
                  className="h-11 w-full"
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(selected.grain * 100)}
                  aria-label="Grain, player to circuit"
                  onChange={(event) =>
                    session.updateStem(selected.id, { grain: Number(event.target.value) / 100 })
                  }
                />
                <span className="flex justify-between text-xs text-muted">
                  <span>Player</span>
                  <span>Circuit</span>
                </span>
              </Field>
            ) : null}

            {selectedInst.pitched ? (
              <Field label="Octave">
                <Stepper
                  value={selected.octave}
                  label="Octave shift"
                  onPrev={() => session.updateStem(selected.id, { octave: selected.octave - 1 })}
                  onNext={() => session.updateStem(selected.id, { octave: selected.octave + 1 })}
                />
              </Field>
            ) : null}

            {selectedInst.techniques ? (
              <Field label="Standing bass">
                <Select
                  value={selected.technique ?? "pluck"}
                  onChange={(value) =>
                    session.updateStem(selected.id, { technique: value as Technique })
                  }
                >
                  {selectedInst.techniques.map((item) => (
                    <option key={item} value={item}>
                      {item === "pluck" ? "Plucked" : item === "slap" ? "Slap" : "Bow"}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}

            {selectedInst.tones ? (
              <Field label="Synth">
                <Select
                  value={selected.synthTone ?? "lead"}
                  onChange={(value) =>
                    session.updateStem(selected.id, { synthTone: value as SynthTone })
                  }
                >
                  {selectedInst.tones.map((item) => (
                    <option key={item} value={item}>
                      {item === "lead" ? "Lead" : item === "drone" ? "Drone" : "Stab"}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}

            <Field label={`Level · ${Math.round(selected.gain * 100)}%`}>
              <input
                className="h-11 w-full"
                type="range"
                min={0}
                max={100}
                value={Math.round(selected.gain * 100)}
                aria-label="Stem level"
                onChange={(event) =>
                  session.updateStem(selected.id, { gain: Number(event.target.value) / 100 })
                }
              />
            </Field>
          </div>
        ) : null}

        <button
          type="button"
          className="min-h-11 self-start rounded-md px-1 text-sm text-muted underline-offset-2 hover:underline"
          onClick={() => session.reset()}
        >
          Restore Cold Gate
        </button>
      </section>

      {picker ? (
        <div
          className="fixed inset-0 z-20 flex items-end bg-bg/80 sm:items-center sm:justify-center"
          role="presentation"
        >
          <div
            role="dialog"
            aria-label="Add an instrument"
            className="max-h-[85dvh] w-full overflow-auto rounded-t-md border border-border bg-surface p-4 sm:max-w-lg sm:rounded-md"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-2xl tracking-widest uppercase">Add a stem</h2>
              <button
                type="button"
                className="min-h-11 px-3 text-sm"
                onClick={() => setPicker(false)}
              >
                Close
              </button>
            </div>
            <input
              value={query}
              placeholder="Search instruments"
              aria-label="Search instruments"
              className="mt-3 min-h-11 w-full rounded-md border border-border bg-bg px-3 text-fg"
              onChange={(event) => setQuery(event.target.value)}
            />
            <div className="mt-4 flex flex-col gap-4">
              {GROUP_ORDER.map((group) => {
                const items = INSTRUMENTS.filter(
                  (item) =>
                    item.group === group &&
                    item.name.toLowerCase().includes(query.trim().toLowerCase()),
                );
                if (items.length === 0) return null;
                return (
                  <div key={group}>
                    <p className="text-xs tracking-widest text-muted uppercase">{group}</p>
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {items.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className="min-h-11 rounded-md border border-border bg-surface-2 px-3 text-left text-sm"
                          onClick={() => {
                            session.addStem(item.id);
                            setPicker(false);
                            setQuery("");
                          }}
                        >
                          {item.name}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}

function formatDrift(drift: number): string {
  return Number.isInteger(drift) ? String(drift) : drift.toFixed(2).replace(/0$/, "");
}

/**
 * Manual numeric meter entry. Invalid text never silently becomes a
 * different value: it shows a hint and reverts to the current value.
 */
function MeterNumberField({
  value,
  min,
  max,
  label,
  onCommit,
}: {
  value: number;
  min: number;
  max: number;
  label: string;
  onCommit: (value: number) => void;
}) {
  const [text, setText] = useState(String(value));
  const [hint, setHint] = useState<string | null>(null);

  useEffect(() => {
    setText(String(value));
  }, [value]);

  const commit = () => {
    const parsed = Number(text);
    if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
      setHint(`Enter a whole number from ${min} to ${max}. Kept ${value}.`);
      setText(String(value));
      return;
    }
    setHint(null);
    onCommit(parsed);
  };

  return (
    <span className="block">
      <input
        className="min-h-11 w-full rounded-md border border-border bg-surface-2 px-3 text-center font-display text-2xl tabular-nums text-fg"
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={1}
        value={text}
        aria-label={label}
        aria-invalid={hint !== null}
        onChange={(event) => {
          setText(event.target.value);
          const parsed = Number(event.target.value);
          setHint(
            event.target.value !== "" && (!Number.isInteger(parsed) || parsed < min || parsed > max)
              ? `Whole number, ${min}–${max}.`
              : null,
          );
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          }
        }}
      />
      {hint ? (
        <span className="mt-1 block text-xs text-accent" role="status">
          {hint}
        </span>
      ) : null}
    </span>
  );
}

function Compass({
  locations,
  pacerId,
  pacerStep,
  pacerEpb,
}: {
  locations: { stem: Stem; loc: ReturnType<typeof locate> }[];
  pacerId: string;
  pacerStep: number;
  pacerEpb: number;
}) {
  const pacerFrac = pacerStep / Math.max(1, pacerEpb);
  return (
    <div className="flex justify-center">
      <svg
        viewBox="0 0 200 200"
        className="h-56 w-56"
        role="img"
        aria-label="Phase against the bearing"
      >
        <circle cx="100" cy="100" r="78" className="fill-surface stroke-border" strokeWidth="1.5" />
        <circle cx="100" cy="100" r="4" className="fill-accent" />
        <text
          x="100"
          y="28"
          textAnchor="middle"
          className="fill-accent font-display text-xs tracking-widest"
        >
          N
        </text>
        {locations.map(({ stem, loc }) => {
          const frac = loc.step / Math.max(1, loc.epb);
          const delta = mod(frac - pacerFrac, 1);
          const angle = delta * Math.PI * 2 - Math.PI / 2;
          const radius = stem.id === pacerId ? 68 : 56;
          const x = 100 + Math.cos(angle) * radius;
          const y = 100 + Math.sin(angle) * radius;
          return (
            <circle
              key={stem.id}
              cx={x}
              cy={y}
              r={stem.id === pacerId ? 6 : 4}
              className={
                stem.id === pacerId
                  ? "fill-accent"
                  : loc.waiting || loc.done
                    ? "fill-muted"
                    : "fill-fg"
              }
            />
          );
        })}
      </svg>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="mt-3 block">
      <span className="text-xs tracking-widest text-muted uppercase">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

function Select({
  value,
  onChange,
  children,
}: {
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <select
      value={value}
      className="min-h-11 w-full rounded-md border border-border bg-surface-2 px-2 text-fg"
      onChange={(event) => onChange(event.target.value)}
    >
      {children}
    </select>
  );
}

function Stepper({
  value,
  label,
  onPrev,
  onNext,
}: {
  value: number;
  label: string;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <IconButton label={`Decrease ${label}`} onClick={onPrev}>
        <Minus className="size-4" />
      </IconButton>
      <span className="min-w-8 text-center font-display text-2xl tabular-nums">{value}</span>
      <IconButton label={`Increase ${label}`} onClick={onNext}>
        <Plus className="size-4" />
      </IconButton>
    </div>
  );
}

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      className="inline-flex size-11 items-center justify-center rounded-md border border-border bg-surface-2 text-fg"
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function TextButton({
  children,
  onClick,
  pressed,
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  pressed?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      className={`inline-flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm disabled:opacity-40 ${
        pressed ? "border-accent bg-accent text-accent-fg" : "border-border bg-surface-2 text-fg"
      }`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function labelTransient(mode: TransientMode): string {
  if (mode === "digitizer") return "Digitizer";
  if (mode === "tube") return "Tube";
  return "Natural";
}
