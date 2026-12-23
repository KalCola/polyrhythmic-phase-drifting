import type { Role } from "@/lib/music/catalog";

/**
 * Real instrument samples: FluidR3_GM by Frank Wen, rendered to MP3 by
 * Benjamin Gleitzman (midi-js-soundfonts), CC BY 3.0.
 * See docs/SAMPLE_CREDITS.md. Fetched lazily per instrument on first
 * play and cached in memory; if the fetch fails (offline/blocked) the
 * engine falls back to its synthesized bodies, so playback never breaks.
 */
const SAMPLE_BASE = "https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM";

const ROLE_SAMPLE: Partial<Record<Role, string>> = {
  guitar: "acoustic_guitar_steel",
  bass: "electric_bass_finger",
  upright: "acoustic_bass",
  violin: "violin",
  viola: "viola",
  cello: "cello",
  harp: "orchestral_harp",
  mandolin: "acoustic_guitar_steel",
  piano: "acoustic_grand_piano",
  epiano: "electric_piano_1",
  organ: "drawbar_organ",
  bells: "tubular_bells",
  flute: "flute",
  horn: "french_horn",
};

const NOTE_SEMIS: Record<string, number> = {
  C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11,
};

type Bank = Map<number, string>; // midi -> base64 mp3
const banks = new Map<string, Bank>();
const bankLoads = new Map<string, Promise<void>>();
const buffers = new Map<string, AudioBuffer>();

export function sampleSlugForRole(role: Role): string | null {
  return ROLE_SAMPLE[role] ?? null;
}

/** Kick off loading banks for the given roles; safe to call repeatedly. */
export function preloadSamples(roles: Role[]): void {
  for (const role of roles) {
    const slug = ROLE_SAMPLE[role];
    if (!slug || banks.has(slug) || bankLoads.has(slug)) continue;
    const load = fetch(`${SAMPLE_BASE}/${slug}-mp3.js`)
      .then((res) => (res.ok ? res.text() : Promise.reject(new Error(String(res.status)))))
      .then((text) => {
        const bank: Bank = new Map();
        for (const match of text.matchAll(/"([A-G]b?)(\d)":\s*"data:audio\/mp3;base64,([^"]+)"/g)) {
          const semi = NOTE_SEMIS[match[1] ?? ""];
          if (semi === undefined) continue;
          bank.set(semi + (Number(match[2]) + 1) * 12, match[3] ?? "");
        }
        if (bank.size) banks.set(slug, bank);
      })
      .catch(() => {
        // Offline/blocked: synth fallback covers playback.
      })
      .finally(() => bankLoads.delete(slug));
    bankLoads.set(slug, load);
  }
}

/**
 * Decoded buffer for the nearest sampled note, or null if the bank has
 * not loaded yet (caller falls back to synthesis for that note).
 */
export function sampleBuffer(
  ctx: BaseAudioContext,
  role: Role,
  midi: number,
): { buffer: AudioBuffer; sampleMidi: number } | null {
  const slug = ROLE_SAMPLE[role];
  if (!slug) return null;
  const bank = banks.get(slug);
  if (!bank) {
    preloadSamples([role]);
    return null;
  }
  let nearest = -1;
  for (const candidate of bank.keys()) {
    if (nearest < 0 || Math.abs(candidate - midi) < Math.abs(nearest - midi)) nearest = candidate;
  }
  if (nearest < 0) return null;
  const key = `${slug}:${nearest}`;
  const cached = buffers.get(key);
  if (cached) return { buffer: cached, sampleMidi: nearest };
  const base64 = bank.get(nearest);
  if (!base64) return null;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  void ctx
    .decodeAudioData(bytes.buffer as ArrayBuffer)
    .then((buffer) => buffers.set(key, buffer))
    .catch(() => {});
  return null; // first hit decodes async; next notes use it
}
