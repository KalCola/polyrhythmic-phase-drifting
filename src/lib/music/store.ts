import { create } from "zustand";
import { instrumentById, MAX_STEMS } from "@/lib/music/catalog";
import { createStem, defaultSession, sanitize } from "@/lib/music/session";
import type { ModeId, Persisted, Stem } from "@/lib/music/types";
import {
  asDenominator,
  clamp,
  quarterFromDisplay,
  sixteenthsFromFadeBeats,
} from "@/lib/music/theory";

type State = Persisted & {
  ready: boolean;
  hydrate: (data: Persisted) => void;
  markReady: () => void;
  select: (id: string) => void;
  selectMeasure: (index: number) => void;
  setPacer: (id: string) => void;
  updateStem: (id: string, patch: Partial<Stem>) => void;
  addStem: (instrumentId: string) => void;
  removeStem: (id: string) => void;
  cycleCell: (measureIndex: number, cellIndex: number) => void;
  toggleAccent: (measureIndex: number, cellIndex: number) => void;
  setName: (name: string) => void;
  setKey: (key: string) => void;
  setMode: (mode: ModeId) => void;
  setDisplayBpm: (bpm: number, denominator?: number) => void;
  setMeasureCount: (count: number) => void;
  setEndingStart: (measure: number) => void;
  setFadeBeats: (beats: number, denominator?: number) => void;
  setFadeDepth: (depth: number) => void;
  reset: () => void;
};

function withPiece(state: Persisted, piece: Persisted["piece"]): Pick<Persisted, "piece" | "stems" | "selectedMeasure"> {
  const count = piece.measures.length;
  return {
    piece: { ...piece, endingStart: clamp(piece.endingStart, 1, count) },
    stems: state.stems.map((stem) => ({ ...stem, entrance: clamp(stem.entrance, 1, count) })),
    selectedMeasure: clamp(state.selectedMeasure, 0, count - 1),
  };
}

export const useSession = create<State>((set, get) => ({
  ...defaultSession(),
  ready: false,
  hydrate: (data) => set({ ...sanitize(data), ready: true }),
  markReady: () => set({ ready: true }),
  select: (id) => set({ selectedId: id }),
  selectMeasure: (index) =>
    set((state) => ({ selectedMeasure: clamp(index, 0, state.piece.measures.length - 1) })),
  setPacer: (id) => {
    if (get().stems.some((stem) => stem.id === id)) set({ pacerId: id });
  },
  updateStem: (id, patch) =>
    set((state) => ({
      stems: state.stems.map((stem) => {
        if (stem.id !== id) return stem;
        const inst = instrumentById(stem.instrumentId);
        const next: Stem = { ...stem, ...patch };
        next.meterNum = clamp(Math.round(next.meterNum), 2, 16);
        next.meterDen = asDenominator(next.meterDen);
        next.entrance = clamp(Math.round(next.entrance), 1, state.piece.measures.length);
        next.octave = inst?.pitched ? clamp(Math.round(next.octave), -3, 3) : 0;
        next.drift = clamp(Number(next.drift), -2, 2);
        next.transientAmount = clamp(next.transientAmount, 0, 1);
        next.grain = clamp(next.grain, 0, 1);
        next.gain = clamp(next.gain, 0, 1);
        return next;
      }),
    })),
  addStem: (instrumentId) =>
    set((state) => {
      if (state.stems.length >= MAX_STEMS) return state;
      const created = createStem(instrumentId);
      if (!created) return state;
      return { stems: [...state.stems, created], selectedId: created.id };
    }),
  removeStem: (id) =>
    set((state) => {
      if (state.stems.length <= 1) return state;
      const stems = state.stems.filter((stem) => stem.id !== id);
      const pacerId = stems.some((stem) => stem.id === state.pacerId) ? state.pacerId : stems[0]!.id;
      const selectedId = stems.some((stem) => stem.id === state.selectedId) ? state.selectedId : stems[0]!.id;
      return { stems, pacerId, selectedId };
    }),
  cycleCell: (measureIndex, cellIndex) =>
    set((state) => ({
      piece: {
        ...state.piece,
        measures: state.piece.measures.map((measure, index) => {
          if (index !== measureIndex) return measure;
          return {
            cells: measure.cells.map((item, cell) => {
              if (cell !== cellIndex) return item;
              if (item.rest) return { ...item, rest: false, degree: 0 };
              if (item.degree >= 6) return { ...item, rest: true, degree: 0, accent: false };
              return { ...item, degree: item.degree + 1 };
            }),
          };
        }),
      },
    })),
  toggleAccent: (measureIndex, cellIndex) =>
    set((state) => ({
      piece: {
        ...state.piece,
        measures: state.piece.measures.map((measure, index) => {
          if (index !== measureIndex) return measure;
          return {
            cells: measure.cells.map((item, cell) =>
              cell === cellIndex && !item.rest ? { ...item, accent: !item.accent } : item,
            ),
          };
        }),
      },
    })),
  setName: (name) => set((state) => ({ piece: { ...state.piece, name: name.slice(0, 48) } })),
  setKey: (key) => set((state) => ({ piece: { ...state.piece, key } })),
  setMode: (mode) => set((state) => ({ piece: { ...state.piece, mode } })),
  setDisplayBpm: (bpm, denominator) =>
    set((state) => {
      const pacer = state.stems.find((stem) => stem.id === state.pacerId) ?? state.stems[0];
      const quarter = quarterFromDisplay(bpm, denominator ?? pacer?.meterDen ?? 4);
      return { piece: { ...state.piece, quarterBpm: clamp(quarter, 72, 150) } };
    }),
  setMeasureCount: (count) =>
    set((state) => {
      const nextCount = clamp(Math.round(count), 2, 16);
      const measures = state.piece.measures.slice(0, nextCount);
      const seed = state.piece.measures[0] ?? defaultSession().piece.measures[0]!;
      while (measures.length < nextCount) {
        measures.push({ cells: seed.cells.map((item) => ({ ...item })) });
      }
      return withPiece(state, { ...state.piece, measures });
    }),
  setEndingStart: (measure) =>
    set((state) => ({
      piece: { ...state.piece, endingStart: clamp(Math.round(measure), 1, state.piece.measures.length) },
    })),
  setFadeBeats: (beats, denominator) =>
    set((state) => {
      const pacer = state.stems.find((stem) => stem.id === state.pacerId) ?? state.stems[0];
      return {
        piece: {
          ...state.piece,
          fadeSixteenths: sixteenthsFromFadeBeats(beats, denominator ?? pacer?.meterDen ?? 4),
        },
      };
    }),
  setFadeDepth: (depth) =>
    set((state) => ({ piece: { ...state.piece, fadeDepth: clamp(depth, 0, 1) } })),
  reset: () => set({ ...defaultSession(), ready: true }),
}));

export function snapshot(state: State): Persisted {
  return {
    piece: state.piece,
    stems: state.stems,
    pacerId: state.pacerId,
    selectedId: state.selectedId,
    selectedMeasure: state.selectedMeasure,
  };
}

