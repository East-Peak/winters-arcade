/**
 * The only file that touches Tone. Synth patches, the signal chain and the
 * scheduling plumbing live here; every decision about *what* to play is made
 * by the pure score / oneshots modules and the engine. Not unit-testable in
 * node (no AudioContext), so it is deliberately all configuration.
 */
import { claimPlayback } from './session';
import type * as ToneModule from 'tone';
import type { Backend } from './engine';
import { ducksMusic, type OneShot, type OneShotNote, type VoiceName } from './oneshots';
import { heartPair } from './heartbeat';
import { claimVoice, startTracker } from './voicePool';
import { noteToMidi, midiToFreq, type Layers, type ScoreEvent } from './score';
import { TUNES, type Tune, type TuneId } from './tune';

type Tone = typeof ToneModule;
type Voice = ToneModule.FMSynth | ToneModule.MembraneSynth | ToneModule.Synth;
type UiVoice = Extract<VoiceName, `ui${string}`>;
const UI_VOICES: Record<UiVoice, { wave: 'sine' | 'triangle'; db: number }> = {
  uiMoveVoice: { wave: 'sine', db: -20 },
  uiOptionVoice: { wave: 'triangle', db: -18 },
  uiConfirmVoice: { wave: 'triangle', db: -16 },
  uiBackVoice: { wave: 'triangle', db: -20 },
  uiNopeVoice: { wave: 'sine', db: -22 },
  uiRandomVoice: { wave: 'triangle', db: -18 },
};

const MASTER_DB = -10;
const LIMITER_DB = -1;
/** The voices of the empty-press cues: routed to their own bus so a hush can cut them. */
const CUE_VOICES: ReadonlySet<VoiceName> = new Set<VoiceName>(['quack', 'churn']);
/** The heart's thump: quiet under the music. Its strength per beat comes from the caller (0..1). */
const HEART_DB = -1;
/** Music sits about 4 dB under a one-shot while it rings. */
const DUCK_GAIN = 10 ** (-4 / 20);
const DUCK_RECOVER = 0.25;
/** Gain changes ramp over this long: still reads as a hard cut, without the click. */
const RAMP = 0.004;
/** One-shots start this long after the call (their own start, not Tone's 0.1 s lookAhead). */
const SHOT_DELAY = 0.005;
const BAR_STEPS = 16;

interface FmPatch {
  harmonicity: number;
  modulationIndex: number;
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  /** How long the FM brightness takes to settle, in seconds. */
  modDecay: number;
  db: number;
  /** Carrier and modulator waves; a sine carrier under a square modulator unless a tune says so. */
  carrier?: 'sine' | 'triangle' | 'square' | 'sawtooth' | 'fatsawtooth';
  modulator?: 'sine' | 'triangle' | 'square' | 'sawtooth';
}

const patch = (p: FmPatch) => p;

const FM_PATCHES = {
  bass: patch({
    harmonicity: 1,
    modulationIndex: 3.5,
    attack: 0.004,
    decay: 0.12,
    sustain: 0.35,
    release: 0.06,
    modDecay: 0.09,
    db: -6,
  }),
  lead: patch({
    harmonicity: 2,
    modulationIndex: 6,
    attack: 0.01,
    decay: 0.22,
    sustain: 0.35,
    release: 0.18,
    modDecay: 0.35,
    db: -12,
  }),
  arp: patch({
    harmonicity: 1,
    modulationIndex: 2,
    attack: 0.003,
    decay: 0.07,
    sustain: 0,
    release: 0.05,
    modDecay: 0.06,
    db: -19,
  }),
  whistle: patch({
    harmonicity: 1,
    modulationIndex: 1.4,
    attack: 0.01,
    decay: 0.05,
    sustain: 0.9,
    release: 0.03,
    modDecay: 0.1,
    db: -9,
  }),
  chirp: patch({
    harmonicity: 2,
    modulationIndex: 6,
    attack: 0.002,
    decay: 0.08,
    sustain: 0.2,
    release: 0.05,
    modDecay: 0.08,
    db: -10,
  }),
  glug: patch({
    harmonicity: 1,
    modulationIndex: 3,
    attack: 0.003,
    decay: 0.08,
    sustain: 0.1,
    release: 0.04,
    modDecay: 0.06,
    db: -8,
  }),
  brass: patch({
    harmonicity: 1,
    modulationIndex: 8,
    attack: 0.02,
    decay: 0.1,
    sustain: 0.7,
    release: 0.15,
    modDecay: 0.25,
    db: -9,
  }),
  pad: patch({
    harmonicity: 1,
    modulationIndex: 0.8,
    attack: 0.05,
    decay: 0.1,
    sustain: 0.6,
    release: 0.2,
    modDecay: 0.2,
    db: -12,
  }),
  // A duck: a buzzy square-modulated FM voice, bright and nasal.
  quack: patch({
    harmonicity: 2.01,
    modulationIndex: 13,
    attack: 0.004,
    decay: 0.1,
    sustain: 0.5,
    release: 0.04,
    modDecay: 0.15,
    db: 2,
  }),
  // An engine pop: low, ratcheting, a rough half-harmonic.
  churn: patch({
    harmonicity: 0.5,
    modulationIndex: 9,
    attack: 0.004,
    decay: 0.06,
    sustain: 0.6,
    release: 0.05,
    modDecay: 0.1,
    db: 4,
  }),
  // A hand bell: a high inharmonic ratio, a bright strike that rings out.
  bell: patch({
    harmonicity: 3.5,
    modulationIndex: 5,
    attack: 0.001,
    decay: 0.4,
    sustain: 0,
    release: 0.3,
    modDecay: 0.3,
    db: -13,
  }),
  click: patch({
    harmonicity: 3,
    modulationIndex: 4,
    attack: 0.001,
    decay: 0.015,
    sustain: 0,
    release: 0.005,
    modDecay: 0.01,
    db: -14,
  }),
} satisfies Record<string, FmPatch>;

interface NoiseSpec {
  decay: number;
  highpass: number;
  db: number;
  /** Above zero, the burst holds until the note ends and is then cut short: a gated sound. */
  sustain?: number;
}

/** What each tune plays its music on. Tune a's values are the original patches, unchanged. */
interface Kit {
  bass: FmPatch;
  lead: FmPatch;
  arp: FmPatch;
  /** The lead goes through a chorus. */
  chorus: boolean;
  kick: { pitchDecay: number; octaves: number; decay: number; db: number };
  snare: NoiseSpec;
  hat: NoiseSpec;
}

const KITS: Record<TuneId, Kit> = {
  a: {
    bass: FM_PATCHES.bass,
    lead: FM_PATCHES.lead,
    arp: FM_PATCHES.arp,
    chorus: false,
    kick: { pitchDecay: 0.04, octaves: 5, decay: 0.22, db: -4 },
    snare: { decay: 0.13, highpass: 1500, db: -14 },
    hat: { decay: 0.03, highpass: 8000, db: -26 },
  },
  // Bright and 1980s: a detuned saw lead under a chorus, a snappy saw bass, a gated snare.
  b: {
    bass: patch({
      harmonicity: 1,
      modulationIndex: 2,
      attack: 0.002,
      decay: 0.07,
      sustain: 0.2,
      release: 0.03,
      modDecay: 0.05,
      db: -7,
      carrier: 'sawtooth',
    }),
    lead: patch({
      harmonicity: 1,
      modulationIndex: 1.2,
      attack: 0.008,
      decay: 0.2,
      sustain: 0.55,
      release: 0.15,
      modDecay: 0.25,
      db: -14,
      carrier: 'fatsawtooth',
    }),
    arp: patch({
      harmonicity: 3,
      modulationIndex: 3,
      attack: 0.002,
      decay: 0.09,
      sustain: 0,
      release: 0.05,
      modDecay: 0.07,
      db: -19,
    }),
    chorus: true,
    kick: { pitchDecay: 0.03, octaves: 7, decay: 0.2, db: -3 },
    // The held burst is kept short and low: at full length it read as static over the tune.
    snare: { decay: 0.05, highpass: 1400, db: -19, sustain: 0.3 },
    hat: { decay: 0.025, highpass: 9000, db: -30 },
  },
  // Playful and 1990s: a round plucky bass, a square-ish lead, short bright saw stabs, busy tight hats.
  c: {
    bass: patch({
      harmonicity: 1,
      modulationIndex: 1.5,
      attack: 0.002,
      decay: 0.08,
      sustain: 0.05,
      release: 0.04,
      modDecay: 0.05,
      db: -5,
      carrier: 'triangle',
    }),
    lead: patch({
      harmonicity: 1,
      modulationIndex: 2,
      attack: 0.005,
      decay: 0.15,
      sustain: 0.5,
      release: 0.08,
      modDecay: 0.15,
      db: -14,
      carrier: 'square',
    }),
    arp: patch({
      harmonicity: 1,
      modulationIndex: 5,
      attack: 0.006,
      decay: 0.07,
      sustain: 0.2,
      release: 0.03,
      modDecay: 0.08,
      db: -18,
      carrier: 'sawtooth',
    }),
    chorus: false,
    kick: { pitchDecay: 0.035, octaves: 5, decay: 0.18, db: -4 },
    snare: { decay: 0.1, highpass: 1800, db: -13 },
    hat: { decay: 0.02, highpass: 9000, db: -28 },
  },
};

/** One-shot voice -> FM patch (peep is a whistle without the vibrato) and polyphony. */
const VOICES: Record<
  Exclude<VoiceName, 'thump' | UiVoice>,
  { patch: keyof typeof FM_PATCHES; count: number; vibrato?: boolean }
> = {
  whistle: { patch: 'whistle', count: 1, vibrato: true },
  peep: { patch: 'whistle', count: 1 },
  chirp: { patch: 'chirp', count: 2 },
  glug: { patch: 'glug', count: 1 },
  brass: { patch: 'brass', count: 4 },
  pad: { patch: 'pad', count: 2 },
  click: { patch: 'click', count: 1 },
  bell: { patch: 'bell', count: 2 },
  quack: { patch: 'quack', count: 2 },
  churn: { patch: 'churn', count: 3 },
};

class ToneBackend implements Backend {
  private readonly t: Tone;
  private readonly ctx: AudioContext;
  private readonly nodes: ToneModule.ToneAudioNode[] = [];

  private readonly muteGain: ToneModule.Gain;
  private readonly musicLevel: ToneModule.Gain;
  private readonly duck: ToneModule.Gain;
  private readonly musicCut: ToneModule.Gain;
  /** The player's music switch: all seven score parts pass through it; one-shots and the heart do not. */
  private readonly musicSwitch: ToneModule.Gain;
  private readonly shots: ToneModule.Gain;
  /** The heart's own bus: after the master mute, but outside the duck and the music cut. */
  private readonly heartBus: ToneModule.Gain;
  /** The heart's two thumps (lub, dub); dropped and rebuilt by `hush` so nothing booked can sound. */
  private heart: { lub: ToneModule.MembraneSynth; dub: ToneModule.MembraneSynth } | null = null;
  private heartStarts = startTracker();
  /** The empty-press cues (quack, engine) have a bus of their own too, so `hush` can cut them. */
  private readonly cueBus: ToneModule.Gain;

  private readonly bass: Voice;
  private readonly lead: Voice;
  private readonly arp: Voice;
  private readonly arpDouble: Voice;
  private readonly kick: ToneModule.MembraneSynth;
  private readonly snare: ToneModule.NoiseSynth;
  private readonly hat: ToneModule.NoiseSynth;

  private readonly pools = new Map<VoiceName, { voices: Voice[]; starts: number[] }>();

  /** When each music voice was last booked: a loop restart must not ask for an earlier start. */
  private readonly musicStarts = startTracker();

  private part: ToneModule.Part<ScoreEvent> | null = null;
  private readonly barQueue: (() => void)[] = [];
  private layers: Layers = { hats: true, arpDouble: false };
  private semitones = 0;
  private musicMuted = false;
  private paused = false;

  private readonly tune: Tune;

  constructor(t: Tone, ctx: AudioContext, tune: Tune) {
    this.t = t;
    this.ctx = ctx;
    this.tune = tune;
    const kit = KITS[tune.id];

    const out = this.own(new t.Gain(t.dbToGain(MASTER_DB)));
    const limiter = this.own(new t.Limiter(LIMITER_DB));
    out.chain(limiter, t.getDestination());
    this.muteGain = this.own(new t.Gain(1)).connect(out);
    this.duck = this.own(new t.Gain(1)).connect(this.muteGain);
    this.musicLevel = this.own(new t.Gain(1)).connect(this.duck);
    this.musicSwitch = this.own(new t.Gain(1)).connect(this.musicLevel);
    this.musicCut = this.own(new t.Gain(1)).connect(this.musicSwitch);
    this.shots = this.own(new t.Gain(1)).connect(this.muteGain);
    this.heartBus = this.own(new t.Gain(1)).connect(this.muteGain);
    this.cueBus = this.own(new t.Gain(1)).connect(this.muteGain);

    this.bass = this.fm(kit.bass, this.musicCut);
    this.lead = this.fm(kit.lead, kit.chorus ? this.chorus() : this.musicCut);
    this.arp = this.fm(kit.arp, this.musicCut);
    this.arpDouble = this.fm(kit.arp, this.musicCut);

    this.kick = this.own(
      new t.MembraneSynth({
        pitchDecay: kit.kick.pitchDecay,
        octaves: kit.kick.octaves,
        envelope: { attack: 0.001, decay: kit.kick.decay, sustain: 0, release: 0.05 },
        volume: kit.kick.db,
      }),
    ).connect(this.musicCut);
    this.snare = this.noise(kit.snare);
    this.hat = this.noise(kit.hat);
  }

  // --- construction helpers ------------------------------------------------

  private own<N extends ToneModule.ToneAudioNode>(node: N): N {
    this.nodes.push(node);
    return node;
  }

  private fm(p: FmPatch, dest: ToneModule.ToneAudioNode): ToneModule.FMSynth {
    const synth = this.own(
      new this.t.FMSynth({
        harmonicity: p.harmonicity,
        modulationIndex: p.modulationIndex,
        oscillator: { type: p.carrier ?? 'sine' },
        modulation: { type: p.modulator ?? 'square' },
        envelope: { attack: p.attack, decay: p.decay, sustain: p.sustain, release: p.release },
        modulationEnvelope: {
          attack: p.attack,
          decay: p.modDecay,
          sustain: 0.2,
          release: p.release,
        },
        volume: p.db,
      }),
    );
    synth.connect(dest);
    return synth;
  }

  /** A chorus in front of the music bus; the lead plugs into it. */
  private chorus(): ToneModule.Chorus {
    const chorus = this.own(
      new this.t.Chorus({ frequency: 1.5, delayTime: 3.5, depth: 0.6, wet: 0.5 }),
    );
    chorus.start();
    chorus.connect(this.musicCut);
    return chorus;
  }

  private noise(spec: NoiseSpec): ToneModule.NoiseSynth {
    const synth = this.own(
      new this.t.NoiseSynth({
        noise: { type: 'white' },
        envelope: { attack: 0.001, decay: spec.decay, sustain: spec.sustain ?? 0, release: 0.02 },
        volume: spec.db,
      }),
    );
    synth.chain(this.own(new this.t.Filter(spec.highpass, 'highpass')), this.musicCut);
    return synth;
  }

  // --- music ---------------------------------------------------------------

  /** Click-free gain change from `now` (not Tone's lookAhead), keeping any ramp already in flight. */
  private ramp(param: ToneModule.Param<'gain'>, value: number): void {
    const at = this.t.immediate();
    param.cancelAndHoldAtTime(at);
    param.linearRampToValueAtTime(value, at + RAMP);
  }

  private get transport() {
    return this.t.getTransport();
  }

  private get sixteenth() {
    return this.transport.PPQ / 4;
  }

  scheduleLoop(events: readonly ScoreEvent[]): void {
    this.stopLoop();
    const st = this.sixteenth;
    const part = new this.t.Part<ScoreEvent>((time, e) => this.play(e, time));
    for (const e of events) part.add(`${e.time * st}i`, e);
    part.loop = true;
    part.loopStart = 0;
    part.loopEnd = `${this.tune.loopSteps * st}i`;
    part.start(0);
    this.part = part;

    // One repeating event just before every bar line drains the queued callbacks.
    const bar = BAR_STEPS * st;
    this.transport.scheduleRepeat(() => this.drainBar(), `${bar}i`, `${bar - 1}i`);
    if (!this.paused) this.transport.start('+0.05');
    // Open the music bus as the loop starts, so the old loop's release tails stay shut out.
    const open = this.t.immediate() + 0.05;
    this.musicCut.gain.cancelAndHoldAtTime(open);
    this.musicCut.gain.linearRampToValueAtTime(this.musicMuted ? 0 : 1, open + RAMP);
  }

  stopLoop(): void {
    this.part?.dispose();
    this.part = null;
    this.transport.stop();
    this.transport.cancel(0);
    this.barQueue.length = 0;
    this.ramp(this.musicCut.gain, 0);
  }

  private drainBar(): void {
    for (const cb of this.barQueue.splice(0)) {
      try {
        cb();
      } catch {
        /* a failed callback must not stop the transport */
      }
    }
  }

  private play(e: ScoreEvent, wanted: number): void {
    if (this.musicMuted) return;
    // Tone throws if a source starts at or before its last start (after clamping to the clock);
    // the Part's lookahead can book the old loop's last note after the new loop's first
    // (restart, resume, tempo change), and a stalled thread delivers notes already past.
    const time = this.musicStarts.next(e.part, wanted, this.ctx.currentTime);
    const dur = `${e.duration * this.sixteenth}i`;
    const freq = () => midiToFreq(noteToMidi(e.note) + this.semitones);
    switch (e.part) {
      case 'bass':
        this.bass.triggerAttackRelease(freq(), dur, time);
        break;
      case 'lead':
        this.lead.triggerAttackRelease(freq(), dur, time);
        break;
      case 'arp':
        this.arp.triggerAttackRelease(freq(), dur, time);
        break;
      case 'arpDouble':
        if (this.layers.arpDouble) this.arpDouble.triggerAttackRelease(freq(), dur, time);
        break;
      case 'kick':
        this.kick.triggerAttackRelease(50, dur, time);
        break;
      case 'snare':
        this.snare.triggerAttackRelease(dur, time);
        break;
      case 'hat':
        if (this.layers.hats) this.hat.triggerAttackRelease(dur, time);
        break;
    }
  }

  setBpm(bpm: number): void {
    this.transport.bpm.value = bpm;
  }

  setLayers(layers: Layers): void {
    this.layers = layers;
  }

  setTranspose(semitones: number): void {
    this.semitones = semitones;
  }

  muteMusic(muted: boolean): void {
    this.musicMuted = muted;
    this.ramp(this.musicCut.gain, muted ? 0 : 1);
  }

  setMusicLevel(db: number, seconds: number): void {
    const at = this.ctx.currentTime;
    const gain = this.musicLevel.gain;
    gain.cancelAndHoldAtTime(at);
    gain.linearRampToValueAtTime(10 ** (db / 20), at + seconds);
  }

  setMusicOff(off: boolean): void {
    this.ramp(this.musicSwitch.gain, off ? 0 : 1);
  }

  setMuted(muted: boolean): void {
    this.ramp(this.muteGain.gain, muted ? 0 : 1);
  }

  nextBar(cb: () => void): void {
    this.barQueue.push(cb);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.part) return;
    if (paused) this.transport.pause();
    else this.transport.start();
  }

  // --- one-shots -----------------------------------------------------------

  trigger(shot: OneShot): void {
    // A cue cut by `hush` left its bus closed and its voices dropped: open it for this one.
    if (shot.notes.some((n) => CUE_VOICES.has(n.voice))) this.ramp(this.cueBus.gain, 1);
    const t0 = this.t.immediate() + SHOT_DELAY;
    for (const note of shot.notes) this.voice(note, t0 + note.at);
    if (shot.duration > 0 && ducksMusic(shot.name)) {
      const end = t0 + shot.duration;
      const g = this.duck.gain;
      g.cancelAndHoldAtTime(t0);
      g.linearRampToValueAtTime(DUCK_GAIN, t0 + RAMP);
      g.setValueAtTime(DUCK_GAIN, end);
      g.linearRampToValueAtTime(1, end + DUCK_RECOVER);
    }
  }

  // --- the heart -------------------------------------------------------------

  private buildHeart(): { lub: ToneModule.MembraneSynth; dub: ToneModule.MembraneSynth } {
    const thump = (): ToneModule.MembraneSynth =>
      new this.t.MembraneSynth({
        pitchDecay: 0.04,
        octaves: 2.5,
        envelope: { attack: 0.004, decay: 0.11, sustain: 0, release: 0.06 },
        volume: HEART_DB,
      }).connect(this.heartBus);
    return { lub: thump(), dub: thump() };
  }

  heartbeat(delay: number, loudness: number, period: number): void {
    const notes = heartPair(loudness, period);
    if (notes.length === 0) return;
    const heart = (this.heart ??= this.buildHeart());
    // A hush closed the bus; the synths are new, so nothing stale can sound when it opens.
    this.ramp(this.heartBus.gain, 1);
    const t0 = this.t.immediate() + SHOT_DELAY + Math.max(0, delay);
    notes.forEach((note, i) => {
      const name = i === 0 ? 'lub' : 'dub';
      const at = this.heartStarts.next(name, t0 + note.at, this.ctx.currentTime);
      heart[name].triggerAttackRelease(note.freq, note.duration, at, note.gain);
    });
  }

  /** Cut the empty-press cues: close their bus and drop their voices, notes booked and ringing tails with them. */
  private hushCues(): void {
    let any = false;
    for (const name of CUE_VOICES) {
      const pool = this.pools.get(name);
      if (!pool) continue;
      any = true;
      this.pools.delete(name);
      for (const voice of pool.voices) {
        try {
          voice.dispose();
        } catch {
          /* already gone */
        }
      }
    }
    if (!any) return;
    this.ramp(this.cueBus.gain, 0);
    // Release the music duck the cue asked for.
    const g = this.duck.gain;
    const at = this.t.immediate();
    g.cancelAndHoldAtTime(at);
    g.linearRampToValueAtTime(1, at + DUCK_RECOVER);
  }

  hush(): void {
    this.hushCues();
    const heart = this.heart;
    if (!heart) return;
    this.heart = null;
    this.heartStarts = startTracker();
    // Close the bus now, then drop the synths: whatever was booked on them dies with them.
    this.ramp(this.heartBus.gain, 0);
    for (const voice of [heart.lub, heart.dub]) {
      try {
        voice.dispose();
      } catch {
        /* already gone */
      }
    }
  }

  private voice(note: OneShotNote, wanted: number): void {
    // Tone throws if a source is started at or before its last start: the pool says where.
    const { voice: v, at } = this.pick(note.voice, wanted);
    v.frequency.cancelScheduledValues(at); // a pooled voice may still be mid-glide
    v.triggerAttack(note.freq, at);
    if (note.glideTo !== undefined)
      v.frequency.exponentialRampToValueAtTime(note.glideTo, at + note.duration);
    v.triggerRelease(at + note.duration);
  }

  private pick(name: VoiceName, wanted: number): { voice: Voice; at: number } {
    let pool = this.pools.get(name);
    if (!pool) {
      const voices = this.build(name);
      pool = { voices, starts: voices.map(() => -Infinity) };
      this.pools.set(name, pool);
    }
    const { index, at } = claimVoice(pool.starts, wanted, this.ctx.currentTime);
    pool.starts[index] = at;
    return { voice: pool.voices[index]!, at };
  }

  private build(name: VoiceName): Voice[] {
    if (name === 'thump') {
      const thump = this.own(
        new this.t.MembraneSynth({
          pitchDecay: 0.05,
          octaves: 3,
          envelope: { attack: 0.001, decay: 0.18, sustain: 0, release: 0.05 },
          volume: -6,
        }),
      );
      thump.connect(this.shots);
      return [thump];
    }
    if (name in UI_VOICES) {
      const spec = UI_VOICES[name as UiVoice];
      return Array.from({ length: 3 }, () => {
        const envelope = { attack: 0.003, decay: 0.02, sustain: 0.5, release: 0.008 };
        const voice =
          name === 'uiMoveVoice'
            ? new this.t.FMSynth({
                oscillator: { type: 'sine' },
                harmonicity: 3,
                modulationIndex: 2,
                envelope,
                modulationEnvelope: envelope,
                volume: spec.db,
              })
            : new this.t.Synth({ oscillator: { type: spec.wave }, envelope, volume: spec.db });
        return this.own(voice).connect(this.shots);
      });
    }
    const spec = VOICES[name as Exclude<VoiceName, 'thump' | UiVoice>];
    let dest: ToneModule.ToneAudioNode = CUE_VOICES.has(name) ? this.cueBus : this.shots;
    if (spec.vibrato) {
      // A quick wobble on the pitch is what makes it a whistle and not a sine beep.
      dest = this.own(new this.t.Vibrato({ frequency: 14, depth: 0.35 })).connect(this.shots);
    }
    return Array.from({ length: spec.count }, () => this.fm(FM_PATCHES[spec.patch], dest));
  }

  // --- lifecycle -----------------------------------------------------------

  resume(): void {
    // 'interrupted' is iOS-only and missing from lib.dom's union.
    if ((this.ctx.state as string) === 'running') return;
    this.ctx.resume().catch(() => {});
  }

  private disposeNodes(): void {
    try {
      this.hush();
    } catch {
      /* nothing booked */
    }
    try {
      this.stopLoop();
    } catch {
      /* already stopped */
    }
    for (const n of this.nodes) {
      try {
        n.dispose();
      } catch {
        /* already disposed */
      }
    }
  }

  replaceTune(tune: Tune): Backend {
    this.disposeNodes();
    return new ToneBackend(this.t, this.ctx, tune);
  }

  dispose(): void {
    this.disposeNodes();
    // Disposing Tone's context closes the raw one too; nothing may be left running.
    try {
      if (this.t.getContext().rawContext === this.ctx) {
        this.t.getContext().dispose();
      }
    } catch {
      /* fall through to the raw close */
    }
    if (this.ctx.state !== 'closed') this.ctx.close().catch(() => {});
  }
}

let attempt = 0;
let pending: AudioContext | null = null;

/** Re-wake the context of an attempt still in flight; called on every tap. */
export function nudgeContext(): void {
  pending?.resume().catch(() => {});
}

/**
 * Build the Tone backend. Everything before the first `await` runs inside the
 * caller's user gesture: the AudioContext is created and nudged awake there,
 * because iOS will not unlock one created or resumed after an await.
 */
export async function loadToneBackend(tune: Tune = TUNES.a): Promise<Backend> {
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) throw new Error('Web Audio is not available');
  claimPlayback(navigator);
  const mine = ++attempt;
  const ctx = new Ctor({ latencyHint: 'interactive' });
  pending = ctx;
  ctx.resume().catch(() => {});
  const unlock = ctx.createBufferSource();
  unlock.buffer = ctx.createBuffer(1, 1, 22050);
  unlock.connect(ctx.destination);
  unlock.start(0);

  try {
    const Tone = await import('tone');
    if (mine !== attempt) throw new Error('superseded');
    // `true` disposes the default context Tone made on import, which would otherwise run forever.
    Tone.setContext(ctx, true);
    await Tone.start();
    if (mine !== attempt) throw new Error('superseded');
    return new ToneBackend(Tone, ctx, tune);
  } catch (err) {
    ctx.close().catch(() => {});
    throw err;
  } finally {
    if (pending === ctx) pending = null;
  }
}
