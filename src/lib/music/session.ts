import { instrumentById, MAX_STEMS } from "@/lib/music/catalog";
import type {
  Cell,
  DriftMode,
  ModeId,
  Persisted,
  Piece,
  Stem,
  Technique,
  TransientMode,
} from "@/lib/music/types";
import { CELLS, asDenominator, clamp } from "@/lib/music/theory";

// v3: corrected default octaves/gain staging (guitar/bass/synth were
// two-plus octaves too low and stem gain double-counted instrument trim).
export const STORAGE_KEY = "bearing-piece-v4";

function cell(degree: number, accent = false, relOctave = 0): Cell {
  return { rest: false, degree, accent, relOctave };
}

function rest(): Cell {
  return { rest: true, degree: 0, accent: false, relOctave: 0 };
}

export function emptyCell(): Cell {
  return rest();
}

export function defaultPiece(): Piece {
  return {
    name: "Cold Gate",
    key: "Bb",
    mode: "dorian",
    quarterBpm: 112,
    endingStart: 7,
    fadeSixteenths: 64,
    fadeDepth: 0.92,
    measures: [
      {
        cells: [
          cell(0, true),
          cell(0),
          cell(2, true),
          cell(0),
          cell(3, true),
          cell(4),
          cell(5),
          cell(4),
        ],
      },
      {
        cells: [
          cell(0, true),
          cell(2),
          cell(3),
          cell(4, true),
          rest(),
          cell(5, true),
          cell(4),
          cell(3),
        ],
      },
      {
        cells: [
          cell(3, true),
          cell(3),
          cell(2, true),
          cell(0),
          cell(5),
          cell(4, true),
          cell(3),
          rest(),
        ],
      },
      {
        cells: [
          cell(0, true),
          rest(),
          cell(2),
          cell(3, true),
          cell(4),
          rest(),
          cell(6),
          cell(0, true),
        ],
      },
      {
        cells: [
          cell(5, true),
          cell(5),
          cell(4),
          cell(3, true),
          cell(0),
          cell(2),
          cell(4, true),
          rest(),
        ],
      },
      {
        cells: [
          cell(0, true),
          cell(0),
          cell(2, true),
          rest(),
          cell(3),
          cell(5, true),
          rest(),
          cell(4),
        ],
      },
      { cells: [cell(0, true, -1), rest(), rest(), cell(5), rest(), rest(), rest(), rest()] },
      { cells: [cell(0, true), rest(), rest(), rest(), rest(), rest(), rest(), rest()] },
    ],
  };
}

function stem(id: string, instrumentId: string, patch: Partial<Stem> = {}): Stem {
  const inst = instrumentById(instrumentId);
  return {
    id,
    instrumentId,
    meterNum: 4,
    meterDen: 4,
    entrance: 1,
    transient: "natural",
    transientAmount: 0.65,
    grain: 0.15,
    octave: 0,
    drift: 0,
    driftMode: "cyclic",
    mute: false,
    solo: false,
    gain: 0.85,
    technique: inst?.techniques?.[0],
    synthTone: inst?.tones?.[0],
    ...patch,
  };
}

export function defaultSession(): Persisted {
  return {
    piece: defaultPiece(),
    pacerId: "kit",
    selectedId: "gtr",
    selectedMeasure: 0,
    stems: [
      stem("kit", "drum-set", { transient: "natural", transientAmount: 0.7 }),
      stem("gtr", "gtr6", { transient: "tube", transientAmount: 0.62, octave: 0 }),
      stem("bass", "bass6", {
        meterNum: 7,
        meterDen: 8,
        transient: "tube",
        transientAmount: 0.55,
        octave: -1,
      }),
      stem("vln", "violin", {
        meterNum: 7,
        meterDen: 8,
        entrance: 3,
        transient: "natural",
        transientAmount: 0.45,
        octave: 1,
        drift: 1,
      }),
      stem("syn", "synth", {
        transient: "digitizer",
        transientAmount: 0.6,
        octave: -1,
        synthTone: "drone",
        gain: 0.5,
      }),
      stem("hrp", "harp", {
        meterNum: 5,
        meterDen: 4,
        entrance: 5,
        octave: 1,
        transientAmount: 0.4,
      }),
    ],
  };
}

export function newStemId(): string {
  return `s${Math.random().toString(36).slice(2, 8)}`;
}

export function createStem(instrumentId: string): Stem | null {
  if (!instrumentById(instrumentId)) return null;
  return stem(newStemId(), instrumentId);
}

const TRANSIENTS: TransientMode[] = ["natural", "digitizer", "tube"];
const TECHNIQUES: Technique[] = ["slap", "bow", "pluck"];
const TONES = ["lead", "drone", "stab"] as const;
const MODES: ModeId[] = ["phrygian", "minor", "dorian", "harmonicMinor"];
const DRIFT_MODES: DriftMode[] = ["cyclic", "continuous"];

export const DEFAULT_GRAIN = 0.15;

function finiteOr(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function cleanCell(value: unknown): Cell {
  const raw = (value ?? {}) as Partial<Cell>;
  return {
    rest: Boolean(raw.rest),
    degree: clamp(Math.round(Number(raw.degree) || 0), 0, 6),
    accent: Boolean(raw.accent),
    relOctave: clamp(Math.round(Number(raw.relOctave) || 0), -1, 1),
  };
}

function cleanStem(value: unknown): Stem | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<Stem>;
  if (!raw.id || !raw.instrumentId || !instrumentById(raw.instrumentId)) return null;
  const inst = instrumentById(raw.instrumentId)!;
  const transient = TRANSIENTS.includes(raw.transient as TransientMode)
    ? (raw.transient as TransientMode)
    : "natural";
  const technique = TECHNIQUES.includes(raw.technique as Technique)
    ? (raw.technique as Technique)
    : inst.techniques?.[0];
  const synthTone = TONES.includes(raw.synthTone as (typeof TONES)[number])
    ? raw.synthTone
    : inst.tones?.[0];
  return {
    id: String(raw.id),
    instrumentId: raw.instrumentId,
    meterNum: clamp(Math.round(finiteOr(raw.meterNum, 4)) || 4, 2, 16),
    meterDen: asDenominator(Number(raw.meterDen)),
    entrance: clamp(Math.round(Number(raw.entrance) || 1), 1, 16),
    transient,
    transientAmount: clamp(finiteOr(raw.transientAmount, 0.65), 0, 1),
    grain: clamp(finiteOr(raw.grain, DEFAULT_GRAIN), 0, 1),
    octave: inst.pitched ? clamp(Math.round(Number(raw.octave) || 0), -3, 3) : 0,
    drift: clamp(finiteOr(raw.drift, 0), -2, 2),
    driftMode: DRIFT_MODES.includes(raw.driftMode as DriftMode)
      ? (raw.driftMode as DriftMode)
      : "cyclic",
    mute: Boolean(raw.mute),
    solo: Boolean(raw.solo),
    gain: clamp(finiteOr(raw.gain, inst.gain), 0, 1),
    technique,
    synthTone,
  };
}

export function sanitize(input: Persisted): Persisted {
  const fallback = defaultSession();
  const pieceIn = input.piece;
  const mode = MODES.includes(pieceIn?.mode) ? pieceIn.mode : fallback.piece.mode;
  const measures = Array.isArray(pieceIn?.measures) ? pieceIn.measures : fallback.piece.measures;
  const cleanedMeasures = measures.slice(0, 16).map((measure) => {
    const cells = Array.isArray(measure?.cells) ? measure.cells : [];
    const next: Cell[] = [];
    for (let i = 0; i < CELLS; i += 1) next.push(cleanCell(cells[i]));
    return { cells: next };
  });
  if (cleanedMeasures.length < 2) return fallback;
  const count = cleanedMeasures.length;
  const stems = (Array.isArray(input.stems) ? input.stems : [])
    .map(cleanStem)
    .filter((item): item is Stem => item !== null)
    .slice(0, MAX_STEMS)
    .map((item) => ({ ...item, entrance: clamp(item.entrance, 1, count) }));
  if (stems.length === 0) return fallback;
  const pacerId = stems.some((item) => item.id === input.pacerId) ? input.pacerId : stems[0]!.id;
  const selectedId = stems.some((item) => item.id === input.selectedId)
    ? input.selectedId
    : stems[0]!.id;
  return {
    pacerId,
    selectedId,
    selectedMeasure: clamp(Math.round(input.selectedMeasure) || 0, 0, count - 1),
    stems,
    piece: {
      name: String(pieceIn.name || "Untitled").slice(0, 48),
      key: String(pieceIn.key || "Bb"),
      mode,
      quarterBpm: clamp(Number(pieceIn.quarterBpm) || 112, 72, 150),
      measures: cleanedMeasures,
      endingStart: clamp(Math.round(pieceIn.endingStart) || count, 1, count),
      fadeSixteenths: clamp(Math.round(pieceIn.fadeSixteenths) || 64, 4, 256),
      fadeDepth: clamp(Number(pieceIn.fadeDepth ?? 0.9), 0, 1),
    },
  };
}

export function loadSession(): Persisted | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return sanitize(JSON.parse(raw) as Persisted);
  } catch {
    return null;
  }
}

export function saveSession(data: Persisted) {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}
