import type { Denominator, ModeId, Stem } from "@/lib/music/types";

export const CELLS = 8;

export const MODES: Record<ModeId, number[]> = {
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  minor: [0, 2, 3, 5, 7, 8, 10],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
};

export const MODE_LABELS: Record<ModeId, string> = {
  dorian: "Dorian",
  phrygian: "Phrygian",
  minor: "Minor",
  harmonicMinor: "Harmonic minor",
};

export const KEYS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"] as const;

const KEY_PITCH: Record<string, number> = {
  C: 0,
  "C#": 1,
  D: 2,
  Eb: 3,
  E: 4,
  F: 5,
  "F#": 6,
  G: 7,
  Ab: 8,
  A: 9,
  Bb: 10,
  B: 11,
};

const DEGREE_NAMES = ["1", "b2", "2", "b3", "3", "4", "#4", "5", "b6", "6", "b7", "7"];

export function sixteenthsPerBar(numerator: number, denominator: number): number {
  const den = denominator || 4;
  // The scheduler runs on a sixteenth-note grid. Non-power-of-two denominators
  // retain their rational bar length here; event placement is quantized to that grid.
  return Math.max(1, numerator * (16 / den));
}

export function mod(n: number, m: number): number {
  if (m <= 0) return 0;
  return ((n % m) + m) % m;
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

export function asDenominator(n: number): Denominator {
  const rounded = Number.isFinite(n) ? Math.round(n) : 4;
  return (clamp(rounded, 2, 12) as Denominator);
}

/** Beat the bearing counts: /4 is a quarter, /8 an eighth. */
export function displayBpm(quarterBpm: number, denominator: number): number {
  return Math.round(quarterBpm * (denominator / 4));
}

export function quarterFromDisplay(display: number, denominator: number): number {
  const den = denominator || 4;
  return display * (4 / den);
}

export function beatUnit(denominator: number): string {
  if (denominator === 2) return "halves";
  if (denominator === 8) return "eighths";
  if (denominator === 16) return "sixteenths";
  if (denominator === 4) return "quarters";
  return `1/${denominator} notes`;
}

export function sixteenthSeconds(quarterBpm: number): number {
  const q = clamp(quarterBpm, 60, 180);
  return 60 / q / 4;
}

export function degreeLabel(mode: ModeId, degree: number): string {
  const semis = MODES[mode][mod(degree, 7)] ?? 0;
  return DEGREE_NAMES[semis] ?? String(degree + 1);
}

export function foldMidi(midi: number, low: number, high: number): number {
  if (high <= low) return low;
  let m = Math.round(midi);
  let guard = 0;
  while (m < low && guard < 16) {
    m += 12;
    guard += 1;
  }
  guard = 0;
  while (m > high && guard < 16) {
    m -= 12;
    guard += 1;
  }
  return clamp(m, low, high);
}

export function noteMidi(
  key: string,
  mode: ModeId,
  degree: number,
  octave: number,
  relOctave: number,
  low: number,
  high: number,
): number {
  const root = (KEY_PITCH[key] ?? 2) + 12 * 4;
  const semis = MODES[mode][mod(degree, 7)] ?? 0;
  const midi = root + semis + (octave + relOctave) * 12;
  return foldMidi(midi, low, high);
}

export function midiHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export type Location = {
  waiting: boolean;
  done: boolean;
  measure: number;
  step: number;
  readStep: number;
  epb: number;
  cell: number;
  onset: boolean;
};

function cellIndex(readStep: number, epb: number): number {
  if (epb <= 0) return 0;
  return Math.min(CELLS - 1, Math.floor((readStep * CELLS) / epb));
}

function onsetAt(readStep: number, epb: number): boolean {
  const cur = cellIndex(readStep, epb);
  const prev = cellIndex(mod(readStep - 1, epb), epb);
  return cur !== prev;
}

type ClockStem = Pick<Stem, "meterNum" | "meterDen" | "entrance" | "drift" | "driftMode">;

/**
 * Where a stem is at global sixteenth `g`.
 * Silent measures before the entrance still advance the clock.
 * After every stem has reached the ending, the current pass finishes
 * on a bar line and does not loop again.
 */
export function locate(stem: ClockStem, measureCount: number, g: number, gate: number): Location {
  const count = Math.max(1, measureCount);
  const epb = sixteenthsPerBar(stem.meterNum, stem.meterDen);
  const entrance = clamp(Math.round(stem.entrance), 1, count);
  const intro = (entrance - 1) * epb;
  const loopBars = Math.max(1, count - entrance + 1);
  const loopLen = loopBars * epb;
  const safeG = Math.max(0, g);

  const build = (
    step: number,
    measure: number,
    waiting: boolean,
    done: boolean,
    barsElapsed: number,
  ): Location => {
    const rawWithinPass = Math.max(0, safeG - intro);
    const phase = stem.driftMode === "continuous"
      ? (rawWithinPass * stem.drift) / epb
      : barsElapsed * stem.drift;
    const readStep = mod(step + phase, epb);
    return {
      waiting,
      done,
      measure: clamp(measure, 1, count),
      step,
      readStep,
      epb,
      cell: cellIndex(readStep, epb),
      onset: !waiting && !done && onsetAt(readStep, epb),
    };
  };

  if (safeG < intro) {
    return build(mod(Math.floor(safeG), epb), Math.floor(safeG / epb) + 1, true, false, 0);
  }

  const raw = safeG - intro;

  if (safeG < gate) {
    const cyclePos = raw % loopLen;
    return build(
      cyclePos % epb,
      entrance + Math.floor(cyclePos / epb),
      false,
      false,
      Math.floor(raw / epb),
    );
  }

  const gateRaw = Math.max(0, gate - intro);
  const gatePos = gateRaw % loopLen;
  if (gatePos === 0 && gateRaw > 0) {
    return build(epb - 1, count, false, true, Math.floor(gateRaw / epb));
  }

  const endRaw = gateRaw + (loopLen - gatePos);
  if (raw >= endRaw) {
    return build(epb - 1, count, false, true, Math.floor(raw / epb));
  }

  const cyclePos = gatePos + (raw - gateRaw);
  return build(
    cyclePos % epb,
    entrance + Math.floor(cyclePos / epb),
    false,
    false,
    Math.floor(raw / epb),
  );
}

export function endingGate(stems: ClockStem[], measureCount: number, endingStart: number): number {
  const count = Math.max(1, measureCount);
  const ending = clamp(Math.round(endingStart), 1, count);
  let gate = 0;
  for (const stem of stems) {
    const epb = sixteenthsPerBar(stem.meterNum, stem.meterDen);
    const entrance = clamp(Math.round(stem.entrance), 1, count);
    const target = Math.min(count, Math.max(ending, entrance));
    const arrival = (target - 1) * epb;
    if (arrival > gate) gate = arrival;
  }
  return gate;
}

export function playoutEnd(stems: ClockStem[], measureCount: number, gate: number): number {
  const count = Math.max(1, measureCount);
  let end = gate;
  for (const stem of stems) {
    const epb = sixteenthsPerBar(stem.meterNum, stem.meterDen);
    const entrance = clamp(Math.round(stem.entrance), 1, count);
    const intro = (entrance - 1) * epb;
    const loopLen = Math.max(1, count - entrance + 1) * epb;
    if (gate < intro) {
      end = Math.max(end, intro + loopLen);
      continue;
    }
    const gateRaw = Math.max(0, gate - intro);
    const gatePos = gateRaw % loopLen;
    const stemEnd =
      gatePos === 0 && gateRaw > 0 ? gate : intro + gateRaw + (loopLen - gatePos);
    if (stemEnd > end) end = stemEnd;
  }
  return end;
}

export function levelAt(g: number, playout: number, fadeLen: number, depth: number): number {
  if (g <= playout || fadeLen <= 0 || depth <= 0) return 1;
  const t = clamp((g - playout) / fadeLen, 0, 1);
  return 1 - depth * t * t;
}

export function fadeBeatsFromSixteenths(fadeSixteenths: number, denominator: number): number {
  const per = 16 / (denominator || 4);
  return Math.round((fadeSixteenths / per) * 10) / 10;
}

export function sixteenthsFromFadeBeats(beats: number, denominator: number): number {
  const per = 16 / (denominator || 4);
  return clamp(Math.round(beats * per), 4, 256);
}
