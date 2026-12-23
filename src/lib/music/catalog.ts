import type { SynthTone, Technique } from "@/lib/music/types";

export type Role =
  | "kit"
  | "kick"
  | "ekick"
  | "snare"
  | "sidestick"
  | "hat"
  | "ohat"
  | "rtom"
  | "ftom"
  | "ride"
  | "crash"
  | "china"
  | "frame"
  | "gong"
  | "anvil"
  | "shaker"
  | "tamb"
  | "upright"
  | "violin"
  | "viola"
  | "cello"
  | "harp"
  | "bass"
  | "guitar"
  | "synth"
  | "piano"
  | "epiano"
  | "organ"
  | "flute"
  | "horn"
  | "drone"
  | "bells"
  | "mandolin"
  | "ocarina"
  | "jewharp";

export type Instrument = {
  id: string;
  name: string;
  short: string;
  group: string;
  pitched: boolean;
  low: number;
  high: number;
  role: Role;
  gain: number;
  pan: number;
  techniques?: Technique[];
  tones?: SynthTone[];
};

export const GROUP_ORDER = [
  "Kit",
  "Kit pieces",
  "Percussion",
  "Guitars & basses",
  "Strings",
  "Keys & synth",
  "Winds",
  "Folk",
];

export const INSTRUMENTS: Instrument[] = [
  { id: "drum-set", name: "Drum set", short: "Kit", group: "Kit", pitched: false, low: 0, high: 0, role: "kit", gain: 0.9, pan: 0 },
  { id: "kick", name: "Kick", short: "Kick", group: "Kit pieces", pitched: false, low: 0, high: 0, role: "kick", gain: 0.85, pan: 0 },
  { id: "ekick", name: "Electronic kick", short: "E-kick", group: "Kit pieces", pitched: false, low: 0, high: 0, role: "ekick", gain: 0.8, pan: 0 },
  { id: "snare", name: "Snare", short: "Snare", group: "Kit pieces", pitched: false, low: 0, high: 0, role: "snare", gain: 0.7, pan: -0.05 },
  { id: "sidestick", name: "Sidestick", short: "Stick", group: "Kit pieces", pitched: false, low: 0, high: 0, role: "sidestick", gain: 0.55, pan: 0.08 },
  { id: "chat", name: "Closed hat", short: "Hat", group: "Kit pieces", pitched: false, low: 0, high: 0, role: "hat", gain: 0.38, pan: 0.15 },
  { id: "ohat", name: "Open hat", short: "Open", group: "Kit pieces", pitched: false, low: 0, high: 0, role: "ohat", gain: 0.4, pan: 0.18 },
  { id: "rtom", name: "Rack tom", short: "Tom", group: "Kit pieces", pitched: false, low: 0, high: 0, role: "rtom", gain: 0.6, pan: -0.2 },
  { id: "ftom", name: "Floor tom", short: "Floor", group: "Kit pieces", pitched: false, low: 0, high: 0, role: "ftom", gain: 0.65, pan: 0.12 },
  { id: "ride", name: "Ride", short: "Ride", group: "Kit pieces", pitched: false, low: 0, high: 0, role: "ride", gain: 0.4, pan: 0.28 },
  { id: "crash", name: "Crash", short: "Crash", group: "Kit pieces", pitched: false, low: 0, high: 0, role: "crash", gain: 0.48, pan: -0.22 },
  { id: "china", name: "China", short: "China", group: "Kit pieces", pitched: false, low: 0, high: 0, role: "china", gain: 0.42, pan: 0.32 },
  { id: "frame", name: "Frame drum", short: "Frame", group: "Percussion", pitched: false, low: 0, high: 0, role: "frame", gain: 0.7, pan: -0.1 },
  { id: "gong", name: "Gong", short: "Gong", group: "Percussion", pitched: false, low: 0, high: 0, role: "gong", gain: 0.55, pan: 0 },
  { id: "anvil", name: "Anvil", short: "Anvil", group: "Percussion", pitched: false, low: 0, high: 0, role: "anvil", gain: 0.5, pan: 0.05 },
  { id: "shaker", name: "Shaker", short: "Shaker", group: "Percussion", pitched: false, low: 0, high: 0, role: "shaker", gain: 0.35, pan: 0.2 },
  { id: "tamb", name: "Tambourine", short: "Tamb", group: "Percussion", pitched: false, low: 0, high: 0, role: "tamb", gain: 0.4, pan: -0.18 },
  { id: "gtr5", name: "Guitar · 5-string", short: "Gtr 5", group: "Guitars & basses", pitched: true, low: 35, high: 86, role: "guitar", gain: 0.5, pan: -0.32 },
  { id: "gtr6", name: "Guitar · 6-string", short: "Gtr 6", group: "Guitars & basses", pitched: true, low: 40, high: 86, role: "guitar", gain: 0.5, pan: -0.32 },
  { id: "gtr7", name: "Guitar · 7-string", short: "Gtr 7", group: "Guitars & basses", pitched: true, low: 35, high: 86, role: "guitar", gain: 0.5, pan: -0.28 },
  { id: "bass4", name: "Bass guitar · 4-string", short: "Bass 4", group: "Guitars & basses", pitched: true, low: 28, high: 60, role: "bass", gain: 0.72, pan: 0.02 },
  { id: "bass5", name: "Bass guitar · 5-string", short: "Bass 5", group: "Guitars & basses", pitched: true, low: 23, high: 62, role: "bass", gain: 0.72, pan: 0.02 },
  { id: "bass6", name: "Bass guitar · 6-string", short: "Bass 6", group: "Guitars & basses", pitched: true, low: 23, high: 72, role: "bass", gain: 0.7, pan: 0.04 },
  {
    id: "upright",
    name: "Standing bass",
    short: "Upright",
    group: "Guitars & basses",
    pitched: true,
    low: 28,
    high: 57,
    role: "upright",
    gain: 0.68,
    pan: -0.06,
    techniques: ["pluck", "slap", "bow"],
  },
  { id: "violin", name: "Violin", short: "Violin", group: "Strings", pitched: true, low: 55, high: 96, role: "violin", gain: 0.42, pan: 0.38 },
  { id: "viola", name: "Viola", short: "Viola", group: "Strings", pitched: true, low: 48, high: 84, role: "viola", gain: 0.4, pan: 0.22 },
  { id: "cello", name: "Cello", short: "Cello", group: "Strings", pitched: true, low: 36, high: 76, role: "cello", gain: 0.48, pan: -0.16 },
  { id: "harp", name: "Harp", short: "Harp", group: "Strings", pitched: true, low: 36, high: 91, role: "harp", gain: 0.4, pan: 0.26 },
  { id: "mandolin", name: "Mandolin", short: "Mando", group: "Strings", pitched: true, low: 55, high: 91, role: "mandolin", gain: 0.36, pan: 0.18 },
  {
    id: "synth",
    name: "Synth",
    short: "Synth",
    group: "Keys & synth",
    pitched: true,
    low: 24,
    high: 96,
    role: "synth",
    gain: 0.4,
    pan: -0.12,
    tones: ["lead", "drone", "stab"],
  },
  { id: "piano", name: "Piano", short: "Piano", group: "Keys & synth", pitched: true, low: 33, high: 96, role: "piano", gain: 0.46, pan: -0.08 },
  { id: "epiano", name: "Electric piano", short: "E-piano", group: "Keys & synth", pitched: true, low: 36, high: 90, role: "epiano", gain: 0.4, pan: 0.1 },
  { id: "organ", name: "Organ", short: "Organ", group: "Keys & synth", pitched: true, low: 36, high: 86, role: "organ", gain: 0.36, pan: 0 },
  { id: "bells", name: "Bells", short: "Bells", group: "Keys & synth", pitched: true, low: 72, high: 108, role: "bells", gain: 0.32, pan: 0.3 },
  { id: "flute", name: "Flute", short: "Flute", group: "Winds", pitched: true, low: 60, high: 96, role: "flute", gain: 0.34, pan: 0.34 },
  { id: "horn", name: "Horn", short: "Horn", group: "Winds", pitched: true, low: 41, high: 77, role: "horn", gain: 0.4, pan: -0.2 },
  { id: "drone", name: "Drone pipe", short: "Drone", group: "Winds", pitched: true, low: 40, high: 72, role: "drone", gain: 0.32, pan: 0 },
  { id: "ocarina", name: "Ocarina", short: "Ocarina", group: "Folk", pitched: true, low: 60, high: 91, role: "ocarina", gain: 0.38, pan: 0.3 },
  { id: "jewharp", name: "Jew's harp (mouth harp)", short: "Jew harp", group: "Folk", pitched: true, low: 36, high: 72, role: "jewharp", gain: 0.5, pan: -0.24 },
];

const BY_ID = new Map(INSTRUMENTS.map((item) => [item.id, item]));

export function instrumentById(id: string): Instrument | undefined {
  return BY_ID.get(id);
}

export const MAX_STEMS = 15;
