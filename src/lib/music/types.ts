export type TransientMode = "natural" | "digitizer" | "tube";

export type Denominator = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export type DriftMode = "cyclic" | "continuous";

export type ModeId = "phrygian" | "minor" | "dorian" | "harmonicMinor";

export type Technique = "slap" | "bow" | "pluck";

export type SynthTone = "lead" | "drone" | "stab";

export type Cell = {
  rest: boolean;
  degree: number;
  accent: boolean;
  relOctave: number;
};

export type Measure = {
  cells: Cell[];
};

export type Piece = {
  name: string;
  key: string;
  mode: ModeId;
  /** Quarter-note tempo. The bearing only changes how this is counted. */
  quarterBpm: number;
  measures: Measure[];
  /** 1-based measure where the ending region begins. */
  endingStart: number;
  /** How long this piece's level takes to fall after the last bar line. */
  fadeSixteenths: number;
  /** 0 = ring only, 1 = fall to silence. Stored on the piece, not a preset. */
  fadeDepth: number;
};

export type Stem = {
  id: string;
  instrumentId: string;
  meterNum: number;
  meterDen: Denominator;
  /** 1-based. Loops return here, not to measure 1. */
  entrance: number;
  transient: TransientMode;
  /** 0–1, how hard the processing color is driven. */
  transientAmount: number;
  /** 0–1 blend from the played instrument toward the circuit edge. */
  grain: number;
  /** -3..3 for pitched instruments. Percussion stays 0. */
  octave: number;
  /** Sixteenths the pattern slips, per bar, only at the bar line. */
  drift: number;
  /** Cyclic shifts at bar lines; continuous shifts gradually across each bar. */
  driftMode: DriftMode;
  mute: boolean;
  solo: boolean;
  gain: number;
  technique?: Technique;
  synthTone?: SynthTone;
};

export type Persisted = {
  piece: Piece;
  stems: Stem[];
  pacerId: string;
  selectedId: string;
  selectedMeasure: number;
};
