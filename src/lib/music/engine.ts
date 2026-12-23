import { instrumentById, type Instrument, type Role } from "@/lib/music/catalog";
import type { Denominator, DriftMode, Persisted, TransientMode } from "@/lib/music/types";
import {
  endingGate,
  levelAt,
  locate,
  midiHz,
  mod,
  noteMidi,
  playoutEnd,
  sixteenthSeconds,
} from "@/lib/music/theory";

export type EngineView = {
  playing: boolean;
  g: number;
  ended: boolean;
  /** Bearing latched at start(); null before the first play. */
  latchedBearingId: string | null;
  latchedMeterNum: number | null;
  latchedMeterDen: number | null;
};

type GetSession = () => Persisted;
type Stem = Persisted["stems"][number];

type LatchedBearing = {
  id: string;
  meterNum: number;
  meterDen: Denominator;
  entrance: number;
  drift: number;
  driftMode: DriftMode;
};

/**
 * Bearing playback engine.
 *
 * Order of construction for every note (spec sections 8-9):
 *   instrument body -> Natural / Tube / Digitizer processing -> mix.
 * No processing mode swaps the body's waveform or replaces its sustain.
 *
 * The bearing is latched at start(). While playing it only changes how
 * grouping is emphasized (velocity on its bar lines and beats) and how
 * tempo is counted in the studio. It never rewrites stems, forces a
 * common meter, moves the shared pulse, or owns the ending.
 */
export class Engine {
  private ctx: AudioContext | null = null;
  private fade: GainNode | null = null;
  private dry: GainNode | null = null;
  private wet: ConvolverNode | null = null;
  private noise: AudioBuffer | null = null;
  private curves = new Map<string, Float32Array<ArrayBuffer>>();
  private timer = 0;
  private playing = false;
  private ended = false;
  private nextG = 0;
  private nextTime = 0;
  private originTime = 0;
  private originG = 0;
  private holdG = 0;
  private sixteenth = 0.12;
  private latched: LatchedBearing | null = null;

  constructor(private readonly getSession: GetSession) {}

  view(): EngineView {
    return {
      playing: this.playing,
      g: this.currentG(),
      ended: this.ended,
      latchedBearingId: this.latched?.id ?? null,
      latchedMeterNum: this.latched?.meterNum ?? null,
      latchedMeterDen: this.latched?.meterDen ?? null,
    };
  }

  toggle() {
    if (this.playing) this.stop(false);
    else this.start();
  }

  stop(natural: boolean) {
    window.clearInterval(this.timer);
    this.timer = 0;
    this.playing = false;
    if (natural) {
      this.ended = true;
      this.holdG = this.currentG();
      return;
    }
    this.ended = false;
    this.holdG = 0;
    if (this.fade && this.ctx) {
      const now = this.ctx.currentTime;
      this.fade.gain.cancelScheduledValues(now);
      this.fade.gain.setValueAtTime(Math.max(0.0001, this.fade.gain.value), now);
      this.fade.gain.linearRampToValueAtTime(0.0001, now + 0.12);
    }
  }

  dispose() {
    this.stop(false);
    void this.ctx?.close();
    this.ctx = null;
    this.latched = null;
  }

  private currentG(): number {
    if (!this.playing || !this.ctx) return this.holdG;
    const step = this.sixteenth || 0.12;
    return Math.max(0, this.originG + (this.ctx.currentTime - this.originTime) / step);
  }

  private start() {
    const ctx = this.ensure();
    void ctx.resume();
    const session = this.getSession();
    // Latch the bearing for this whole pass. Changing it mid-playback
    // takes effect on the next stop/start cycle.
    const bearing = session.stems.find((stem) => stem.id === session.pacerId) ?? session.stems[0];
    this.latched = bearing
      ? {
          id: bearing.id,
          meterNum: bearing.meterNum,
          meterDen: bearing.meterDen,
          entrance: bearing.entrance,
          drift: bearing.drift,
          driftMode: bearing.driftMode,
        }
      : null;
    this.sixteenth = sixteenthSeconds(session.piece.quarterBpm);
    this.playing = true;
    this.ended = false;
    this.holdG = 0;
    this.nextG = 0;
    this.originG = 0;
    this.originTime = ctx.currentTime + 0.05;
    this.nextTime = this.originTime;
    if (this.fade) {
      this.fade.gain.cancelScheduledValues(ctx.currentTime);
      this.fade.gain.setValueAtTime(0.8, ctx.currentTime);
    }
    this.timer = window.setInterval(() => this.tick(), 25);
    this.tick();
  }

  private ensure(): AudioContext {
    if (this.ctx) return this.ctx;
    const ctx = new AudioContext();
    this.ctx = ctx;
    const highpass = ctx.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.value = 28;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 10;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.22;
    const fade = ctx.createGain();
    fade.gain.value = 0.8;
    this.fade = fade;
    const dry = ctx.createGain();
    dry.gain.value = 1;
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    const convolver = ctx.createConvolver();
    convolver.buffer = this.impulse(ctx, 1.8, 2.4);
    fade.connect(highpass);
    highpass.connect(comp);
    comp.connect(ctx.destination);
    dry.connect(fade);
    wet.connect(fade);
    convolver.connect(wet);
    this.dry = dry;
    this.wet = convolver;
    this.noise = this.makeNoise(ctx);
    return ctx;
  }

  /**
   * Velocity emphasis from the latched bearing's grouping: strongest on
   * its bar line, lighter on its beats, slightly under elsewhere. This
   * is perception only — timing, meter and the shared pulse are untouched.
   */
  private bearingEmphasis(count: number, g: number, gate: number, stemId: string): number {
    if (!this.latched) return 1;
    const loc = locate(this.latched, count, g, gate);
    if (loc.waiting || loc.done) return 1;
    const beatLen = 16 / Math.max(1, this.latched.meterDen);
    const nearBarLine = loc.step < 1 || loc.epb - loc.step < 0.5;
    if (nearBarLine) return stemId === this.latched.id ? 1.2 : 1.14;
    if (mod(loc.step, beatLen) < 1) return 1.06;
    return 0.97;
  }

  private tick() {
    const ctx = this.ctx;
    const dry = this.dry;
    const wet = this.wet;
    const fade = this.fade;
    if (!ctx || !dry || !wet || !fade || !this.playing) return;
    const session = this.getSession();
    this.sixteenth = sixteenthSeconds(session.piece.quarterBpm);
    const count = session.piece.measures.length;
    const gate = endingGate(session.stems, count, session.piece.endingStart);
    const playout = playoutEnd(session.stems, count, gate);
    const fadeLen = session.piece.fadeSixteenths;
    const horizon = ctx.currentTime + 0.16;
    const anySolo = session.stems.some((stem) => stem.solo);
    let steps = 0;
    while (this.nextTime < horizon && this.nextG < playout + fadeLen + 1 && steps < 32) {
      const g = this.nextG;
      const time = this.nextTime;
      const level = levelAt(g, playout, fadeLen, session.piece.fadeDepth);
      fade.gain.setValueAtTime(Math.max(0.0001, 0.8 * level), time);
      if (g < playout) {
        for (const stem of session.stems) {
          if (stem.mute || (anySolo && !stem.solo)) continue;
          const inst = instrumentById(stem.instrumentId);
          if (!inst) continue;
          const loc = locate(stem, count, g, gate);
          if (!loc.onset) continue;
          const measure = session.piece.measures[loc.measure - 1];
          const note = measure?.cells[loc.cell];
          if (!note || note.rest) continue;
          const emphasis = this.bearingEmphasis(count, g, gate, stem.id);
          this.trigger(
            ctx,
            dry,
            wet,
            time,
            session,
            stem,
            inst,
            loc.measure,
            loc.cell,
            note,
            loc.epb,
            emphasis,
          );
        }
      }
      this.nextG += 1;
      this.nextTime += this.sixteenth;
      steps += 1;
    }
    if (this.nextG >= playout + fadeLen && ctx.currentTime > this.nextTime - this.sixteenth) {
      this.stop(true);
    }
  }

  private trigger(
    ctx: AudioContext,
    dry: AudioNode,
    wet: AudioNode,
    time: number,
    session: Persisted,
    stem: Stem,
    inst: Instrument,
    measure: number,
    cellIndex: number,
    note: Persisted["piece"]["measures"][number]["cells"][number],
    epb: number,
    emphasis: number,
  ) {
    const sec = this.sixteenth;
    const span = Math.max(1, epb / 8);
    let extra = 0;
    const cells = session.piece.measures[measure - 1]?.cells ?? [];
    for (let i = cellIndex + 1; i < cells.length; i += 1) {
      if (!cells[i]?.rest) break;
      extra += 1;
    }
    let dur = (1 + extra) * span * sec * 0.92;
    const vel = (note.accent ? 1 : 0.74) * stem.gain * inst.gain * emphasis;
    const ending = measure >= session.piece.endingStart;
    if (!inst.pitched) {
      this.triggerDrum(ctx, dry, wet, inst, time, dur, vel, stem, note.accent, ending, cellIndex);
      return;
    }
    if (stem.synthTone === "drone" && !(note.accent || cellIndex === 0)) return;
    if (inst.role === "guitar" && extra < 2) dur = Math.min(dur, 0.16);
    if (inst.role === "bass" && extra < 2) dur = Math.min(dur, 0.22);
    if (stem.synthTone === "stab") dur = Math.min(dur, 0.16);
    if (stem.synthTone === "drone" || inst.role === "drone" || inst.role === "organ") {
      dur = Math.max(dur, sec * 10);
    }
    const midi = noteMidi(
      session.piece.key,
      session.piece.mode,
      note.degree,
      stem.octave,
      note.relOctave,
      inst.low,
      inst.high,
    );
    this.triggerTonal(ctx, dry, wet, inst, midiHz(midi), time, dur, vel, stem, ending, extra);
  }

  // ---- Drums ------------------------------------------------------------

  private triggerDrum(
    ctx: AudioContext,
    dry: AudioNode,
    wet: AudioNode,
    inst: Instrument,
    time: number,
    motifDur: number,
    vel: number,
    stem: Stem,
    accent: boolean,
    ending: boolean,
    cellIndex: number,
  ) {
    const hit = (kind: Role, gain: number, dur: number) => {
      this.drumVoice(ctx, dry, wet, kind, time, dur, vel * gain, stem, inst.pan);
    };
    if (inst.role === "kit") {
      const kick = accent || cellIndex % 2 === 0;
      const snare = accent || cellIndex % 2 === 1;
      if (kick) hit("kick", 1, 0.22);
      if (snare) hit(accent ? "snare" : "sidestick", accent ? 0.85 : 0.45, accent ? 0.18 : 0.06);
      hit(accent ? "ohat" : "hat", accent ? 0.55 : 0.7, accent ? 0.18 : 0.045);
      if (ending && cellIndex === 0) hit("crash", 0.8, Math.max(1.2, motifDur));
      return;
    }
    const longs: Partial<Record<Role, number>> = {
      kick: 0.24,
      ekick: 0.55,
      snare: 0.2,
      sidestick: 0.07,
      hat: 0.045,
      ohat: 0.28,
      rtom: 0.28,
      ftom: 0.36,
      ride: 0.35,
      crash: Math.max(1.3, motifDur),
      china: 0.9,
      frame: 0.4,
      gong: Math.max(1.8, motifDur),
      anvil: 0.45,
      shaker: 0.05,
      tamb: 0.14,
    };
    const role = inst.role;
    const play =
      role === "crash" || role === "china" || role === "gong"
        ? accent || cellIndex === 0 || ending
        : role === "ohat" || role === "snare"
          ? accent || cellIndex % 2 === 1
          : role === "kick" || role === "ekick" || role === "ftom"
            ? accent || cellIndex % 2 === 0
            : true;
    if (!play) return;
    hit(role, 1, longs[role] ?? 0.12);
  }

  private drumVoice(
    ctx: AudioContext,
    dry: AudioNode,
    wet: AudioNode,
    role: Role,
    time: number,
    dur: number,
    vel: number,
    stem: Stem,
    pan: number,
  ) {
    const peak = Math.max(0.001, vel);
    const send = role === "crash" || role === "gong" || role === "ride" ? 0.34 : 0.08;
    const finish = (body: AudioNode) =>
      this.process(
        ctx,
        body,
        dry,
        wet,
        time,
        dur,
        stem.transient,
        stem.transientAmount,
        stem.grain,
        send,
        pan,
      );

    if (
      role === "kick" ||
      role === "ekick" ||
      role === "rtom" ||
      role === "ftom" ||
      role === "frame"
    ) {
      // Shell/body pitch drop plus a beater or stick transient.
      const startF =
        role === "ekick"
          ? 110
          : role === "ftom"
            ? 130
            : role === "frame"
              ? 105
              : role === "rtom"
                ? 195
                : 155;
      const endF =
        role === "ekick"
          ? 34
          : role === "ftom"
            ? 58
            : role === "frame"
              ? 54
              : role === "rtom"
                ? 84
                : 43;
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(startF, time);
      osc.frequency.exponentialRampToValueAtTime(endF, time + Math.min(0.12, dur));
      const body = this.envelope(ctx, time, dur, 0.003, peak, 0.12);
      osc.connect(body);
      osc.start(time);
      osc.stop(time + dur + 0.5);
      const click = this.noiseBurst(
        ctx,
        time,
        0.012,
        peak * 0.5,
        "highpass",
        role === "kick" ? 2500 : 1600,
        0.7,
      );
      click.connect(body);
      finish(body);
      return;
    }

    if (role === "snare" || role === "sidestick") {
      const body = this.envelope(ctx, time, dur, 0.001, peak, 0.06);
      // Shell resonance.
      const shell = ctx.createOscillator();
      shell.type = "triangle";
      shell.frequency.setValueAtTime(role === "sidestick" ? 840 : 192, time);
      shell.frequency.exponentialRampToValueAtTime(role === "sidestick" ? 620 : 168, time + 0.05);
      const shellGain = this.envelope(ctx, time, 0.09, 0.001, peak * 0.55, 0.04);
      shell.connect(shellGain);
      shellGain.connect(body);
      shell.start(time);
      shell.stop(time + 0.25);
      // Wires / stick snap.
      const wires = this.noiseBurst(
        ctx,
        time,
        dur,
        peak * (role === "sidestick" ? 0.5 : 0.9),
        "bandpass",
        role === "sidestick" ? 1900 : 3400,
        0.6,
      );
      wires.connect(body);
      const snap = this.noiseBurst(ctx, time, 0.015, peak * 0.45, "highpass", 6000, 0.7);
      snap.connect(body);
      finish(body);
      return;
    }

    if (role === "anvil" || role === "bells" || role === "gong") {
      const base = role === "anvil" ? 540 : role === "bells" ? 880 : 98;
      finish(this.fmMetal(ctx, time, dur, peak, base, role === "gong"));
      return;
    }

    if (
      role === "hat" ||
      role === "ohat" ||
      role === "ride" ||
      role === "crash" ||
      role === "china" ||
      role === "tamb"
    ) {
      // Uneven metallic partials over a noise wash — not one noise key.
      const body = this.envelope(
        ctx,
        time,
        dur,
        0.001,
        peak,
        role === "crash" || role === "china" ? 0.7 : 0.08,
      );
      const base =
        role === "ride"
          ? 4200
          : role === "china"
            ? 3600
            : role === "crash"
              ? 4800
              : role === "tamb"
                ? 6800
                : 7600;
      const ratios = [1, 1.34, 1.67, 2.11, 2.71];
      ratios.forEach((ratio, index) => {
        const osc = ctx.createOscillator();
        osc.type = "square";
        osc.frequency.value = base * ratio;
        const partial = this.envelope(
          ctx,
          time,
          dur * (1 - index * 0.14),
          0.001,
          peak * (0.16 / (index + 1)),
          0.05,
        );
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 6200;
        osc.connect(hp);
        hp.connect(partial);
        partial.connect(body);
        osc.start(time);
        osc.stop(time + dur + 0.6);
      });
      const wash = this.noiseBurst(
        ctx,
        time,
        dur,
        peak * (role === "crash" || role === "china" ? 0.85 : 0.5),
        "highpass",
        role === "ride" ? 5200 : 6800,
        0.4,
      );
      wash.connect(body);
      if (role === "ride") {
        const ping = ctx.createOscillator();
        ping.type = "sine";
        ping.frequency.value = 6120;
        const pingGain = this.envelope(ctx, time, 0.14, 0.001, peak * 0.22, 0.08);
        ping.connect(pingGain);
        pingGain.connect(body);
        ping.start(time);
        ping.stop(time + 0.4);
      }
      finish(body);
      return;
    }

    // Shaker and any remaining percussion: filtered noise body.
    const body = this.envelope(ctx, time, dur, 0.002, peak, 0.04);
    const noise = this.noiseBurst(
      ctx,
      time,
      dur,
      peak,
      "bandpass",
      role === "shaker" ? 6200 : 2400,
      0.8,
    );
    noise.connect(body);
    finish(body);
  }

  // ---- Tonal bodies -------------------------------------------------------

  private triggerTonal(
    ctx: AudioContext,
    dry: AudioNode,
    wet: AudioNode,
    inst: Instrument,
    freq: number,
    time: number,
    dur: number,
    vel: number,
    stem: Stem,
    ending: boolean,
    extraCells: number,
  ) {
    const peak = Math.max(0.001, vel);
    const role = inst.role;
    const sustained = extraCells >= 2 || ending;
    let body: GainNode;
    let send = 0.2;

    const plucked =
      role === "guitar" ||
      role === "bass" ||
      role === "harp" ||
      role === "mandolin" ||
      (role === "upright" && stem.technique !== "bow");
    const bowed =
      role === "violin" ||
      role === "viola" ||
      role === "cello" ||
      (role === "upright" && stem.technique === "bow");

    if (plucked) {
      body = this.pluckedString(
        ctx,
        role,
        freq,
        time,
        dur,
        peak,
        stem.technique === "slap",
        sustained,
        ending,
      );
      send = role === "harp" ? 0.34 : 0.16;
    } else if (bowed) {
      body = this.bowedString(ctx, role, freq, time, dur, peak, ending);
      send = 0.34;
    } else if (role === "piano") {
      body = this.pianoBody(ctx, freq, time, dur, peak, ending);
      send = 0.24;
    } else if (role === "epiano") {
      body = this.epianoBody(ctx, freq, time, dur, peak, ending);
      send = 0.22;
    } else if (role === "organ" || role === "drone") {
      body = this.organBody(ctx, role, freq, time, dur, peak, ending);
      send = 0.3;
    } else if (role === "flute") {
      body = this.fluteBody(ctx, freq, time, dur, peak, ending);
      send = 0.3;
    } else if (role === "horn") {
      body = this.hornBody(ctx, freq, time, dur, peak, ending);
      send = 0.28;
    } else if (role === "bells") {
      body = this.fmMetal(ctx, time, Math.max(dur, 0.6), peak, freq, false);
      send = 0.36;
    } else {
      // Synth keeps its electronic identity on purpose.
      body = this.synthBody(ctx, freq, time, dur, peak, stem.synthTone, ending);
      send = stem.transient === "digitizer" ? 0.08 : 0.18;
    }

    this.process(
      ctx,
      body,
      dry,
      wet,
      time,
      dur,
      stem.transient,
      stem.transientAmount,
      stem.grain,
      send,
      inst.pan,
    );
  }

  /**
   * Karplus-Strong style string: a pick/finger noise burst into a tuned
   * feedback delay. One pitch per note; bright edge dies first; short
   * notes choke, sustained notes ring.
   */
  private pluckedString(
    ctx: AudioContext,
    role: Role,
    freq: number,
    time: number,
    dur: number,
    peak: number,
    slap: boolean,
    sustained: boolean,
    ending: boolean,
  ): GainNode {
    const release = ending ? 1.1 : sustained ? 0.55 : 0.1;
    const body = this.envelope(ctx, time, Math.max(0.06, dur), 0.002, peak, release);
    const brightness =
      role === "harp" || role === "mandolin"
        ? 11
        : role === "guitar"
          ? 8.5
          : role === "bass"
            ? 5
            : 6;
    const ring = ending ? 2.6 : sustained ? Math.max(0.7, dur * 1.6) : Math.max(0.16, dur * 1.1);

    const string = (f: number, gain: number) => {
      const period = 1 / Math.max(28, f);
      const delay = ctx.createDelay(0.06);
      delay.delayTime.value = period;
      const damp = ctx.createBiquadFilter();
      damp.type = "lowpass";
      damp.frequency.value = Math.min(9200, Math.max(650, f * brightness * (slap ? 1.35 : 1)));
      damp.Q.value = 0.4;
      const feedback = ctx.createGain();
      const fb = Math.min(0.985, Math.max(0.72, Math.pow(0.001, period / ring)));
      feedback.gain.setValueAtTime(fb, time);
      feedback.gain.linearRampToValueAtTime(0, time + dur + release + 0.1);
      delay.connect(damp);
      damp.connect(feedback);
      feedback.connect(delay);
      const tap = ctx.createGain();
      tap.gain.value = gain;
      delay.connect(tap);
      tap.connect(body);

      // Pick/finger excitation fills the string, then gets out of the way.
      const burst = this.noiseSource(ctx);
      const exciteFilter = ctx.createBiquadFilter();
      exciteFilter.type = "bandpass";
      exciteFilter.frequency.value = Math.min(7600, Math.max(700, f * (slap ? 9 : 6)));
      exciteFilter.Q.value = 0.65;
      const exciteGain = ctx.createGain();
      const burstLen = Math.min(0.035, Math.max(0.004, period * (slap ? 2.2 : 1.4)));
      exciteGain.gain.setValueAtTime(peak * gain * (slap ? 1.5 : 1.05), time);
      exciteGain.gain.exponentialRampToValueAtTime(0.0001, time + burstLen);
      burst.connect(exciteFilter);
      exciteFilter.connect(exciteGain);
      exciteGain.connect(delay);
      // Direct pick transient, quieter than the string it started.
      const pickTap = ctx.createGain();
      pickTap.gain.value = 0.32;
      exciteGain.connect(pickTap);
      pickTap.connect(body);
      burst.start(time);
      burst.stop(time + burstLen + 0.03);
    };

    string(freq, 1);
    if (role === "mandolin") string(freq * 1.0035, 0.45); // double course
    if (role === "bass" || role === "upright") {
      // Fundamental weight under the string, not a stacked chord.
      const sub = ctx.createOscillator();
      sub.type = "sine";
      sub.frequency.value = freq;
      const subGain = this.envelope(
        ctx,
        time,
        Math.max(0.06, dur),
        0.004,
        peak * 0.34,
        release * 0.7,
      );
      sub.connect(subGain);
      subGain.connect(body);
      sub.start(time);
      sub.stop(time + dur + release + 0.2);
    }
    if (slap) {
      const hit = this.noiseBurst(ctx, time, 0.03, peak * 0.75, "bandpass", 1150, 0.8);
      hit.connect(body);
    }
    return body;
  }

  /** Bow friction into a sustained string with per-instrument formant. */
  private bowedString(
    ctx: AudioContext,
    role: Role,
    freq: number,
    time: number,
    dur: number,
    peak: number,
    ending: boolean,
  ): GainNode {
    const attack =
      role === "violin" ? 0.085 : role === "viola" ? 0.11 : role === "cello" ? 0.15 : 0.13;
    const body = this.sustainEnvelope(ctx, time, dur, attack, peak, ending ? 0.9 : 0.38);
    const brightness =
      role === "violin" ? 3400 : role === "viola" ? 2700 : role === "cello" ? 1900 : 1300;
    const formant =
      role === "violin" ? 2900 : role === "viola" ? 2300 : role === "cello" ? 1500 : 950;

    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = freq;
    // Vibrato arrives after the bow speaks, it is not there at the attack.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = role === "cello" || role === "upright" ? 4.6 : 5.4;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, time);
    depth.gain.linearRampToValueAtTime(7, time + attack + 0.28);
    lfo.connect(depth);
    depth.connect(osc.detune);
    lfo.start(time);
    lfo.stop(time + dur + 1);

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.setValueAtTime(brightness * 0.55, time);
    lowpass.frequency.linearRampToValueAtTime(brightness, time + attack + 0.08);
    lowpass.Q.value = 0.5;
    osc.connect(lowpass);
    lowpass.connect(body);

    const formantFilter = ctx.createBiquadFilter();
    formantFilter.type = "bandpass";
    formantFilter.frequency.value = formant;
    formantFilter.Q.value = 1.6;
    const formantGain = ctx.createGain();
    formantGain.gain.value = 0.42;
    osc.connect(formantFilter);
    formantFilter.connect(formantGain);
    formantGain.connect(body);

    // Bow hair friction: scrape at the onset, faint hair while sustained.
    const friction = this.noiseSource(ctx);
    const frictionFilter = ctx.createBiquadFilter();
    frictionFilter.type = "bandpass";
    frictionFilter.frequency.value = Math.min(5200, Math.max(900, freq * 3.2));
    frictionFilter.Q.value = 0.7;
    const frictionGain = ctx.createGain();
    frictionGain.gain.setValueAtTime(0.0001, time);
    frictionGain.gain.exponentialRampToValueAtTime(peak * 0.14, time + attack * 0.7);
    frictionGain.gain.exponentialRampToValueAtTime(peak * 0.035, time + attack + 0.16);
    frictionGain.gain.setValueAtTime(peak * 0.035, time + Math.max(attack + 0.16, dur));
    frictionGain.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.4);
    friction.connect(frictionFilter);
    frictionFilter.connect(frictionGain);
    frictionGain.connect(body);
    friction.start(time);
    friction.stop(time + dur + 0.6);

    osc.start(time);
    osc.stop(time + dur + 1);
    return body;
  }

  /** Hammer strike into inharmonic decaying string partials. */
  private pianoBody(
    ctx: AudioContext,
    freq: number,
    time: number,
    dur: number,
    peak: number,
    ending: boolean,
  ): GainNode {
    const release = ending ? 1.2 : 0.5;
    const body = this.envelope(ctx, time, Math.max(0.1, dur), 0.002, peak, release);
    const darkening = ctx.createBiquadFilter();
    darkening.type = "lowpass";
    darkening.frequency.setValueAtTime(Math.min(8200, freq * 14), time);
    darkening.frequency.exponentialRampToValueAtTime(
      Math.max(700, freq * 4),
      time + Math.max(0.25, dur),
    );
    darkening.connect(body);
    const partials: [number, number, number][] = [
      [1, 1, 1],
      [2.005, 0.48, 0.55],
      [2.99, 0.2, 0.3],
      [4.2, 0.07, 0.16],
    ];
    for (const [ratio, gain, decay] of partials) {
      const osc = ctx.createOscillator();
      osc.type = ratio === 1 ? "triangle" : "sine";
      osc.frequency.value = freq * ratio;
      const partial = this.envelope(
        ctx,
        time,
        Math.max(0.08, dur * decay),
        0.002,
        peak * gain,
        release * decay,
      );
      osc.connect(partial);
      partial.connect(darkening);
      osc.start(time);
      osc.stop(time + dur + release + 0.2);
    }
    const hammer = this.noiseBurst(ctx, time, 0.018, peak * 0.4, "bandpass", 2600, 0.8);
    hammer.connect(body);
    return body;
  }

  private epianoBody(
    ctx: AudioContext,
    freq: number,
    time: number,
    dur: number,
    peak: number,
    ending: boolean,
  ): GainNode {
    const release = ending ? 0.9 : 0.4;
    const body = this.envelope(ctx, time, Math.max(0.1, dur), 0.003, peak, release);
    const carrier = ctx.createOscillator();
    carrier.type = "sine";
    carrier.frequency.value = freq;
    const tine = ctx.createOscillator();
    tine.type = "sine";
    tine.frequency.value = freq * 3.01;
    const tineGain = this.envelope(ctx, time, 0.22, 0.001, peak * 0.5, 0.12);
    tine.connect(tineGain);
    tineGain.connect(body);
    // Gentle tremolo, the electric-piano tell.
    const tremolo = ctx.createGain();
    tremolo.gain.value = 0.92;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 4.4;
    const depth = ctx.createGain();
    depth.gain.value = 0.08;
    lfo.connect(depth);
    depth.connect(tremolo.gain);
    carrier.connect(tremolo);
    tremolo.connect(body);
    carrier.start(time);
    tine.start(time);
    lfo.start(time);
    carrier.stop(time + dur + release + 0.2);
    tine.stop(time + 0.6);
    lfo.stop(time + dur + release + 0.2);
    return body;
  }

  private organBody(
    ctx: AudioContext,
    role: Role,
    freq: number,
    time: number,
    dur: number,
    peak: number,
    ending: boolean,
  ): GainNode {
    const body = this.sustainEnvelope(
      ctx,
      time,
      dur,
      role === "drone" ? 0.16 : 0.025,
      peak,
      ending ? 0.8 : 0.22,
    );
    const drawbars: [number, number][] =
      role === "drone"
        ? [
            [1, 0.9],
            [1.005, 0.4],
            [2, 0.22],
            [0.5, 0.3],
          ]
        : [
            [1, 0.9],
            [2, 0.48],
            [3, 0.22],
            [4, 0.1],
          ];
    for (const [ratio, gain] of drawbars) {
      const osc = ctx.createOscillator();
      osc.type = role === "drone" && ratio === 1 ? "sawtooth" : "sine";
      osc.frequency.value = freq * ratio;
      const partial = ctx.createGain();
      partial.gain.value = gain;
      if (role === "drone" && ratio === 1) {
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = Math.max(500, freq * 5);
        osc.connect(lp);
        lp.connect(partial);
      } else {
        osc.connect(partial);
      }
      partial.connect(body);
      osc.start(time);
      osc.stop(time + dur + 1);
    }
    if (role === "organ") {
      const click = this.noiseBurst(ctx, time, 0.01, peak * 0.16, "highpass", 3200, 0.7);
      click.connect(body);
    }
    return body;
  }

  private fluteBody(
    ctx: AudioContext,
    freq: number,
    time: number,
    dur: number,
    peak: number,
    ending: boolean,
  ): GainNode {
    const body = this.sustainEnvelope(ctx, time, dur, 0.07, peak, ending ? 0.7 : 0.28);
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, time);
    depth.gain.linearRampToValueAtTime(6, time + 0.35);
    lfo.connect(depth);
    depth.connect(osc.detune);
    const harmonic = ctx.createOscillator();
    harmonic.type = "sine";
    harmonic.frequency.value = freq * 2;
    const harmonicGain = ctx.createGain();
    harmonicGain.gain.value = 0.16;
    osc.connect(body);
    harmonic.connect(harmonicGain);
    harmonicGain.connect(body);
    const breath = this.noiseBurst(
      ctx,
      time,
      Math.max(0.1, dur),
      peak * 0.12,
      "bandpass",
      freq * 2,
      1.4,
    );
    breath.connect(body);
    osc.start(time);
    harmonic.start(time);
    lfo.start(time);
    osc.stop(time + dur + 0.8);
    harmonic.stop(time + dur + 0.8);
    lfo.stop(time + dur + 0.8);
    return body;
  }

  private hornBody(
    ctx: AudioContext,
    freq: number,
    time: number,
    dur: number,
    peak: number,
    ending: boolean,
  ): GainNode {
    const body = this.sustainEnvelope(ctx, time, dur, 0.11, peak, ending ? 0.8 : 0.32);
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = freq;
    const bell = ctx.createBiquadFilter();
    bell.type = "lowpass";
    bell.frequency.setValueAtTime(Math.max(420, freq * 2.2), time);
    bell.frequency.linearRampToValueAtTime(Math.min(3600, Math.max(1100, freq * 6.5)), time + 0.16);
    bell.Q.value = 0.8;
    osc.connect(bell);
    bell.connect(body);
    const formant = ctx.createBiquadFilter();
    formant.type = "bandpass";
    formant.frequency.value = 920;
    formant.Q.value = 1.3;
    const formantGain = ctx.createGain();
    formantGain.gain.value = 0.3;
    osc.connect(formant);
    formant.connect(formantGain);
    formantGain.connect(body);
    osc.start(time);
    osc.stop(time + dur + 0.9);
    return body;
  }

  private synthBody(
    ctx: AudioContext,
    freq: number,
    time: number,
    dur: number,
    peak: number,
    tone: Stem["synthTone"],
    ending: boolean,
  ): GainNode {
    const drone = tone === "drone";
    const body = drone
      ? this.sustainEnvelope(ctx, time, dur, 0.18, peak, ending ? 0.9 : 0.4)
      : this.envelope(ctx, time, Math.max(0.06, dur), 0.004, peak, ending ? 0.6 : 0.18);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = tone === "stab" ? 4 : 1.1;
    filter.frequency.setValueAtTime(Math.min(7200, freq * (tone === "stab" ? 16 : 9)), time);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(500, freq * 3),
      time + Math.max(0.12, dur),
    );
    filter.connect(body);
    const voices: [OscillatorType, number, number][] =
      tone === "stab"
        ? [
            ["sawtooth", 1, 0.8],
            ["square", 1, 0.28],
            ["sine", 0.5, 0.4],
          ]
        : drone
          ? [
              ["sawtooth", 1, 0.55],
              ["sawtooth", 1.006, 0.45],
              ["sine", 0.5, 0.5],
            ]
          : [
              ["sawtooth", 1, 0.85],
              ["sine", 0.5, 0.35],
            ];
    for (const [type, ratio, gain] of voices) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq * ratio;
      const partial = ctx.createGain();
      partial.gain.value = gain;
      osc.connect(partial);
      partial.connect(filter);
      osc.start(time);
      osc.stop(time + dur + 1);
    }
    return body;
  }

  private fmMetal(
    ctx: AudioContext,
    time: number,
    dur: number,
    peak: number,
    freq: number,
    low: boolean,
  ): GainNode {
    const body = this.envelope(ctx, time, dur, 0.002, peak, low ? 1.1 : 0.45);
    const ratios = low ? [1, 1.48, 2.09, 2.94] : [1, 2.41, 3.83, 5.2];
    ratios.forEach((ratio, index) => {
      const carrier = ctx.createOscillator();
      carrier.type = "sine";
      carrier.frequency.value = freq * ratio;
      const mod = ctx.createOscillator();
      mod.type = "sine";
      mod.frequency.value = freq * ratio * 1.41;
      const modGain = ctx.createGain();
      modGain.gain.setValueAtTime(freq * ratio * (index === 0 ? 2.4 : 1.1), time);
      modGain.gain.exponentialRampToValueAtTime(1, time + dur * (1 - index * 0.16));
      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      const partial = this.envelope(
        ctx,
        time,
        dur * (1 - index * 0.15),
        0.001,
        peak * (index === 0 ? 0.95 : 0.4 / index),
        low ? 0.8 : 0.35,
      );
      carrier.connect(partial);
      partial.connect(body);
      carrier.start(time);
      mod.start(time);
      carrier.stop(time + dur + 1.2);
      mod.stop(time + dur + 1.2);
    });
    return body;
  }

  // ---- Processing (after the body) ---------------------------------------

  /**
   * Natural leaves the body alone. Tube is an amp: soft uneven saturation,
   * a cabinet that is brighter on the attack then darkens, and sag;
   * Intensity is drive. Digitizer is a sampler on the attack that reaches
   * further into the body as Intensity rises. Grain blends a parallel
   * circuit edge (Player -> Circuit); the played instrument always stays
   * audible underneath — no square swap, no crushed sustain.
   */
  private process(
    ctx: AudioContext,
    input: AudioNode,
    dry: AudioNode,
    wet: AudioNode,
    time: number,
    dur: number,
    mode: TransientMode,
    intensityRaw: number,
    grainRaw: number,
    send: number,
    pan: number,
  ) {
    const intensity = Math.min(1, Math.max(0, Number.isFinite(intensityRaw) ? intensityRaw : 0.5));
    const grain = Math.min(1, Math.max(0, Number.isFinite(grainRaw) ? grainRaw : 0.15));
    const out = ctx.createGain();
    out.gain.value = mode === "tube" ? 0.82 : 1;
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.min(1, Math.max(-1, pan));
    out.connect(panner);
    panner.connect(dry);
    const sendGain = ctx.createGain();
    sendGain.gain.value = send;
    panner.connect(sendGain);
    sendGain.connect(wet);

    if (mode === "natural") {
      input.connect(out);
      return;
    }

    if (mode === "tube") {
      const pre = ctx.createGain();
      pre.gain.value = 1 + intensity * 2.4;
      const shaper = ctx.createWaveShaper();
      shaper.curve = this.curve(`tube-${(1.4 + intensity * 4.2).toFixed(2)}`, () =>
        this.tubeCurve(1.4 + intensity * 4.2),
      );
      shaper.oversample = "2x";
      const cabinet = ctx.createBiquadFilter();
      cabinet.type = "lowpass";
      cabinet.Q.value = 0.7;
      cabinet.frequency.setValueAtTime(6400 - intensity * 1400, time);
      cabinet.frequency.exponentialRampToValueAtTime(2900 - intensity * 800, time + 0.22);
      const cabinetFloor = ctx.createBiquadFilter();
      cabinetFloor.type = "highpass";
      cabinetFloor.frequency.value = 72;
      const sag = ctx.createGain();
      sag.gain.setValueAtTime(1 + intensity * 0.28, time);
      sag.gain.linearRampToValueAtTime(1 - intensity * 0.2, time + 0.05);
      sag.gain.linearRampToValueAtTime(1, time + 0.18);
      const main = ctx.createGain();
      main.gain.value = 1 - grain * 0.22;
      input.connect(pre);
      pre.connect(shaper);
      shaper.connect(cabinet);
      cabinet.connect(cabinetFloor);
      cabinetFloor.connect(sag);
      sag.connect(main);
      main.connect(out);
      if (grain > 0.02) this.circuitEdge(ctx, input, out, time, dur, grain, 0.3);
      return;
    }

    // Digitizer: body intact, sampler character on the attack.
    const main = ctx.createGain();
    main.gain.value = 1 - intensity * grain * 0.18;
    input.connect(main);
    main.connect(out);
    const attackDur = 0.025 + intensity * intensity * Math.min(Math.max(dur, 0.05), 0.9);
    const bits = Math.round(11 - grain * 6);
    const shaper = ctx.createWaveShaper();
    shaper.curve = this.curve(`quant-${bits}`, () => this.bitCurve(bits));
    shaper.oversample = "none";
    const samplerFilter = ctx.createBiquadFilter();
    samplerFilter.type = "lowpass";
    samplerFilter.frequency.value = 9200 - grain * 4600;
    const attackGain = ctx.createGain();
    const attackPeak = 0.1 + intensity * (0.28 + grain * 0.62);
    attackGain.gain.setValueAtTime(attackPeak, time);
    attackGain.gain.exponentialRampToValueAtTime(0.0001, time + attackDur);
    input.connect(shaper);
    shaper.connect(samplerFilter);
    samplerFilter.connect(attackGain);
    attackGain.connect(out);
  }

  /** Parallel stepped/aliased edge for Grain; never replaces the body. */
  private circuitEdge(
    ctx: AudioContext,
    input: AudioNode,
    out: AudioNode,
    time: number,
    dur: number,
    grain: number,
    level: number,
  ) {
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 1700;
    const bits = Math.max(4, Math.round(10 - grain * 5));
    const shaper = ctx.createWaveShaper();
    shaper.curve = this.curve(`quant-${bits}`, () => this.bitCurve(bits));
    shaper.oversample = "none";
    const edge = ctx.createGain();
    edge.gain.setValueAtTime(grain * level, time);
    edge.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, grain * level * 0.35),
      time + Math.max(0.08, Math.min(dur, 0.7)),
    );
    input.connect(hp);
    hp.connect(shaper);
    shaper.connect(edge);
    edge.connect(out);
  }

  // ---- Helpers ------------------------------------------------------------

  private envelope(
    ctx: AudioContext,
    time: number,
    dur: number,
    attack: number,
    peak: number,
    release: number,
  ) {
    const gain = ctx.createGain();
    const a = Math.max(0.001, Math.min(attack, dur * 0.45));
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), time + a);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(a + 0.02, dur) + release);
    return gain;
  }

  private sustainEnvelope(
    ctx: AudioContext,
    time: number,
    dur: number,
    attack: number,
    peak: number,
    release: number,
  ) {
    const gain = ctx.createGain();
    const a = Math.max(0.005, Math.min(attack, dur * 0.6));
    const holdUntil = time + Math.max(a + 0.03, dur);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), time + a);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, peak * 0.78), time + a + 0.14);
    gain.gain.setValueAtTime(Math.max(0.001, peak * 0.78), holdUntil);
    gain.gain.exponentialRampToValueAtTime(0.0001, holdUntil + release);
    return gain;
  }

  private noiseBurst(
    ctx: AudioContext,
    time: number,
    dur: number,
    peak: number,
    type: BiquadFilterType,
    freq: number,
    q: number,
  ): GainNode {
    const src = this.noiseSource(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    src.connect(filter);
    const gain = this.envelope(ctx, time, Math.max(0.008, dur), 0.001, Math.max(0.001, peak), 0.03);
    filter.connect(gain);
    src.start(time);
    src.stop(time + dur + 0.15);
    return gain;
  }

  private noiseSource(ctx: AudioContext): AudioBufferSourceNode {
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    return src;
  }

  private makeNoise(ctx: AudioContext): AudioBuffer {
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private impulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel += 1) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < length; i += 1) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
      }
    }
    return buffer;
  }

  private curve(key: string, build: () => Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
    const cached = this.curves.get(key);
    if (cached) return cached;
    const next = build();
    this.curves.set(key, next);
    return next;
  }

  private bitCurve(bits: number): Float32Array<ArrayBuffer> {
    const size = 512;
    const curve = new Float32Array(size);
    const steps = 2 ** bits;
    for (let i = 0; i < size; i += 1) {
      const x = (i / (size - 1)) * 2 - 1;
      curve[i] = Math.round(x * steps) / steps;
    }
    return curve;
  }

  private tubeCurve(drive: number): Float32Array<ArrayBuffer> {
    const size = 1024;
    const curve = new Float32Array(size);
    for (let i = 0; i < size; i += 1) {
      const x = (i / (size - 1)) * 2 - 1;
      // Soft, uneven saturation: positive and negative halves differ.
      const shaped = x >= 0 ? Math.tanh(x * drive) : Math.tanh(x * drive * 0.82) * 0.94;
      curve[i] = shaped * 0.86;
    }
    return curve;
  }
}
