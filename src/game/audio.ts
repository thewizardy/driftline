import { RadioStationId, SurfaceType } from './types';

export type EngineVoice = 'boxer' | 'ev' | 'roadster';

/**
 * Procedural Web Audio synthesizer for serene driving ambience:
 * - RPM- & load-reactive engine synth tailored to car voice (boxer, ev, roadster)
 * - Speed-scaled stereo-feeling wind rush
 * - Surface-dependent tire foley (dry, wet, gravel, grass, bridge)
 * - Gentle rain patter
 * - 3 generative radio stations (Ambient, Lo-Fi, Classical) + Off
 * - Settings menu audio ducking & voice-limited suspension thuds
 * - Subtle vista / last-light emotional chord swell
 */
export class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private chordTimer = 0;
  private chordIdx = 0;
  private initialized = false;
  private lastThudMs = 0;
  private lastSwellMs = 0;

  private muted = false;
  private volume = 0.65;
  private radioStation: RadioStationId = 'ambient';
  private engineVoice: EngineVoice = 'boxer';
  private ducked = false;

  private readonly stationChords: Record<Exclude<RadioStationId, 'off'>, ReadonlyArray<ReadonlyArray<number>>> = {
    ambient: [
      [174.61, 220.0, 261.63, 329.63, 392.0], // Fmaj9
      [164.81, 196.0, 246.94, 293.66, 392.0], // Em7
      [146.83, 174.61, 220.0, 261.63, 329.63], // Dm9
      [130.81, 164.81, 196.0, 246.94, 293.66], // Cmaj9
    ],
    lofi: [
      [196.0, 246.94, 293.66, 369.99], // Gmaj7
      [164.81, 196.0, 246.94, 293.66], // Em7
      [130.81, 164.81, 196.0, 246.94], // Cmaj7
      [146.83, 185.0, 220.0, 261.63], // D7
    ],
    classical: [
      [130.81, 196.0, 261.63, 329.63], // C
      [146.83, 220.0, 261.63, 349.23], // Dm7
      [110.0, 164.81, 220.0, 261.63], // Am
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
    ],
  };

  isUnlocked(): boolean {
    return this.initialized && this.ctx !== null && this.ctx.state === 'running';
  }

  unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const duck = ctx.createGain();
    duck.gain.value = this.ducked ? 0.35 : 1.0;
    duck.connect(ctx.destination);
    this.duckGain = duck;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.volume;
    master.connect(duck);
    this.masterGain = master;

    // Pink-ish noise buffer reused for wind, surface foley, and rain
    const bufLen = ctx.sampleRate * 3;
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    for (let i = 0; i < bufLen; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      b3 = 0.72 * b3 + white * 0.14;
      data[i] = (b0 + b1 + b2 + b3) * 0.75;
    }

    // Wind rush loop
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 320;
    windFilter.Q.value = 0.8;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.015;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    windSrc.start();
    this.windFilter = windFilter;
    this.windGain = windGain;

    // Tire/surface foley loop
    const tireSrc = ctx.createBufferSource();
    tireSrc.buffer = noiseBuf;
    tireSrc.loop = true;
    const tireFilter = ctx.createBiquadFilter();
    tireFilter.type = 'lowpass';
    tireFilter.frequency.value = 180;
    tireFilter.Q.value = 1.4;
    const tireGain = ctx.createGain();
    tireGain.gain.value = 0.0;
    tireSrc.connect(tireFilter);
    tireFilter.connect(tireGain);
    tireGain.connect(master);
    tireSrc.start();
    this.tireFilter = tireFilter;
    this.tireGain = tireGain;

    // Gentle rain patter loop
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = noiseBuf;
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 1150;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0.0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(master);
    rainSrc.start();
    this.rainGain = rainGain;

    // RPM-reactive gentle engine voice
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 190;
    engineFilter.Q.value = 1.1;
    const engineGain = ctx.createGain();
    engineGain.gain.value = 0.0;
    osc1.connect(engineFilter);
    osc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    osc1.start();
    osc2.start();
    this.engineOsc1 = osc1;
    this.engineOsc2 = osc2;
    this.engineFilter = engineFilter;
    this.engineGain = engineGain;
    this.applyEngineVoice();

    // Radio music bus
    const musicBus = ctx.createGain();
    musicBus.gain.value = this.radioStation === 'off' ? 0 : 0.16;
    const musicFilter = ctx.createBiquadFilter();
    musicFilter.type = 'lowpass';
    musicFilter.frequency.value = 820;
    musicBus.connect(musicFilter);
    musicFilter.connect(master);
    this.musicGain = musicBus;

    this.initialized = true;
    if (this.radioStation !== 'off') {
      this.triggerRadioPhrase();
    }
  }

  private applyEngineVoice(): void {
    if (!this.engineOsc1 || !this.engineOsc2 || !this.engineFilter) return;
    if (this.engineVoice === 'ev') {
      this.engineOsc1.type = 'sine';
      this.engineOsc2.type = 'sine';
      this.engineFilter.frequency.value = 460;
    } else if (this.engineVoice === 'roadster') {
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc2.type = 'triangle';
      this.engineFilter.frequency.value = 260;
    } else {
      this.engineOsc1.type = 'triangle';
      this.engineOsc2.type = 'sawtooth';
      this.engineFilter.frequency.value = 185;
    }
  }

  setEngineVoice(voice: EngineVoice): void {
    this.engineVoice = voice;
    this.applyEngineVoice();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.08);
    }
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.06);
    }
  }

  setRadioStation(station: RadioStationId): void {
    const changed = station !== this.radioStation;
    this.radioStation = station;
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(station === 'off' ? 0 : 0.16, this.ctx.currentTime, 0.35);
      if (changed && station !== 'off' && this.ctx.state === 'running') {
        this.chordTimer = 0;
        this.triggerRadioPhrase();
      }
    }
  }

  setDucked(ducked: boolean): void {
    this.ducked = ducked;
    if (this.duckGain && this.ctx) {
      this.duckGain.gain.setTargetAtTime(ducked ? 0.32 : 1.0, this.ctx.currentTime, 0.18);
    }
  }

  playVistaSwell(): void {
    if (!this.initialized || !this.ctx || !this.musicGain || this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastSwellMs < 14000) return;
    this.lastSwellMs = nowMs;

    const now = this.ctx.currentTime;
    const notes = [261.63, 392.0, 493.88];
    for (const freq of notes) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.075, now + 1.8);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 6.5);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 6.8);
    }
  }

  update(
    dt: number,
    speedMs: number,
    rpmRatio: number,
    engineLoad: number,
    surface: SurfaceType,
    isRaining: boolean,
    suspImpulse: number,
    drifting: boolean,
  ): void {
    if (!this.initialized || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const speedRatio = Math.min(Math.abs(speedMs) / 34, 1);

    // Wind rush scales gently with speed and rain
    if (this.windFilter && this.windGain) {
      this.windFilter.frequency.setTargetAtTime(240 + speedRatio * 580, now, 0.15);
      this.windGain.gain.setTargetAtTime(
        0.02 + speedRatio * 0.135 + (isRaining ? 0.04 : 0),
        now,
        0.15,
      );
    }

    // Surface-specific tire foley
    if (this.tireFilter && this.tireGain) {
      let baseFreq = 145;
      let gainScale = 0.11;
      switch (surface) {
        case 'wet':
          baseFreq = 420;
          gainScale = 0.14;
          break;
        case 'bridge':
          baseFreq = 105;
          gainScale = 0.16;
          break;
        case 'gravel':
          baseFreq = 320;
          gainScale = 0.2;
          break;
        case 'grass':
          baseFreq = 260;
          gainScale = 0.17;
          break;
        case 'water':
          baseFreq = 560;
          gainScale = 0.24;
          break;
        default:
          break;
      }
      this.tireFilter.frequency.setTargetAtTime(baseFreq + speedRatio * 290, now, 0.12);
      this.tireGain.gain.setTargetAtTime(speedRatio * gainScale + (drifting ? 0.08 : 0), now, 0.12);
    }

    // RPM-reactive engine purr (soft & meditative, never harsh)
    if (this.engineOsc1 && this.engineOsc2 && this.engineFilter && this.engineGain) {
      if (this.engineVoice === 'ev') {
        const f = 140 + speedRatio * 420;
        this.engineOsc1.frequency.setTargetAtTime(f, now, 0.08);
        this.engineOsc2.frequency.setTargetAtTime(f * 2.0, now, 0.08);
        this.engineGain.gain.setTargetAtTime(speedRatio * 0.016, now, 0.1);
      } else {
        const base = this.engineVoice === 'roadster' ? 68 : 48;
        const f = base + rpmRatio * (this.engineVoice === 'roadster' ? 92 : 64);
        this.engineOsc1.frequency.setTargetAtTime(f, now, 0.07);
        this.engineOsc2.frequency.setTargetAtTime(f * 1.5, now, 0.07);
        this.engineFilter.frequency.setTargetAtTime(150 + rpmRatio * 240 + engineLoad * 120, now, 0.09);
        const targetG = (0.018 + rpmRatio * 0.028 + engineLoad * 0.015) * (speedRatio > 0.02 ? 1 : 0.45);
        this.engineGain.gain.setTargetAtTime(targetG, now, 0.09);
      }
    }

    // Soft rain patter
    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(isRaining ? 0.11 : 0.0, now, 0.45);
    }

    // Voice-limited suspension thud on crest landing / bump
    if (suspImpulse > 0.22) {
      const nowMs = performance.now();
      if (nowMs - this.lastThudMs > 180) {
        this.lastThudMs = nowMs;
        this.playSuspensionThud(suspImpulse);
      }
    }

    // Cycle radio phrasing
    if (this.radioStation !== 'off') {
      const interval = this.radioStation === 'lofi' ? 6.2 : this.radioStation === 'classical' ? 5.6 : 8.5;
      this.chordTimer += dt;
      if (this.chordTimer >= interval) {
        this.chordTimer = 0;
        this.triggerRadioPhrase();
      }
    }
  }

  private playSuspensionThud(intensity: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(76 + intensity * 18, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.14);
    g.gain.setValueAtTime(Math.min(0.11, intensity * 0.09), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  private triggerRadioPhrase(): void {
    if (!this.ctx || !this.musicGain || this.radioStation === 'off') return;
    const now = this.ctx.currentTime;
    const bank = this.stationChords[this.radioStation];
    const chord = bank[this.chordIdx % bank.length];
    this.chordIdx++;

    if (this.radioStation === 'classical') {
      // Gentle arpeggiated piano-like harp shimmer
      chord.forEach((freq, i) => {
        if (!this.ctx || !this.musicGain) return;
        const start = now + i * 0.55;
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq * 1.5, start);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(0.14, start + 0.06);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 3.6);
        osc.connect(g);
        g.connect(this.musicGain);
        osc.start(start);
        osc.stop(start + 3.8);
      });
      return;
    }

    const dur = this.radioStation === 'lofi' ? 6.8 : 9.2;
    chord.forEach((freq, i) => {
      if (!this.ctx || !this.musicGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = this.radioStation === 'lofi' ? 'triangle' : i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.detune.value = (Math.random() - 0.5) * (this.radioStation === 'lofi' ? 11.5 : 6.0);

      const noteGain = this.ctx.createGain();
      const attack = this.radioStation === 'lofi' ? 0.35 + i * 0.08 : 1.6 + i * 0.18;
      const peak = i === 0 ? 0.22 : 0.12;
      noteGain.gain.setValueAtTime(0.0001, now);
      noteGain.gain.linearRampToValueAtTime(peak, now + attack);
      noteGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(noteGain);
      noteGain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + dur + 0.3);
    });
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
