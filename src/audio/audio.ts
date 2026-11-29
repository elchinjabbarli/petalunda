/**
 * Petalunda audio — every sound is synthesized live with WebAudio.
 * No audio files means zero licensing risk and instant loading.
 * iOS unlocks audio on the first user gesture.
 */

type Ctx = AudioContext;

class AudioEngine {
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private musicTimer: number | null = null;
  private chordIdx = 0;
  private melodyStep = 0;
  sfxOn = true;
  musicOn = true;
  hapticsOn = true;

  /** Must be called from a user gesture on iOS. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(this.ctx.destination);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 0.5;
      this.sfxBus.connect(this.master);
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0.16;
      this.musicBus.connect(this.master);
    } catch { /* audio unsupported — the game plays silently */ }
  }

  private now(): number { return this.ctx ? this.ctx.currentTime : 0; }

  vibrate(ms: number | number[]): void {
    if (!this.hapticsOn) return;
    try { navigator.vibrate?.(ms); } catch { /* not supported */ }
  }

  // ------------------------------------------------------------- helpers
  private env(gain: GainNode, t0: number, attack: number, decay: number, peak: number): void {
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak), t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
  }

  private tone(opts: {
    freq: number; type?: OscillatorType; attack?: number; decay?: number;
    peak?: number; when?: number; slideTo?: number; detune?: number;
    destination?: GainNode | null;
  }): void {
    if (!this.ctx || !this.sfxOn) return;
    const { freq, type = 'sine', attack = 0.008, decay = 0.2, peak = 0.4,
      when = 0, slideTo, detune = 0 } = opts;
    const t0 = this.now() + when;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + attack + decay);
    if (detune) osc.detune.value = detune;
    const g = this.ctx.createGain();
    this.env(g, t0, attack, decay, peak);
    osc.connect(g);
    g.connect(opts.destination ?? this.sfxBus!);
    osc.start(t0);
    osc.stop(t0 + attack + decay + 0.05);
  }

  private noise(opts: {
    attack?: number; decay?: number; peak?: number; when?: number;
    filterFrom?: number; filterTo?: number; q?: number;
  }): void {
    if (!this.ctx || !this.sfxOn) return;
    const { attack = 0.01, decay = 0.25, peak = 0.3, when = 0,
      filterFrom = 400, filterTo = 2000, q = 1 } = opts;
    const t0 = this.now() + when;
    const len = Math.ceil(this.ctx.sampleRate * (attack + decay + 0.05));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.Q.value = q;
    filt.frequency.setValueAtTime(filterFrom, t0);
    filt.frequency.exponentialRampToValueAtTime(filterTo, t0 + attack + decay);
    const g = this.ctx.createGain();
    this.env(g, t0, attack, decay, peak);
    src.connect(filt); filt.connect(g); g.connect(this.sfxBus!);
    src.start(t0);
  }

  // ------------------------------------------------------------- sfx
  tap(): void {
    this.tone({ freq: 620, type: 'sine', decay: 0.07, peak: 0.18 });
    this.tone({ freq: 930, type: 'sine', decay: 0.05, peak: 0.1, when: 0.02 });
  }

  drop(): void {
    // water plop: fast downward sine + splash noise
    this.tone({ freq: 720, slideTo: 190, type: 'sine', attack: 0.004, decay: 0.16, peak: 0.5 });
    this.noise({ attack: 0.006, decay: 0.16, peak: 0.16, filterFrom: 2400, filterTo: 500, q: 0.8 });
    this.vibrate(8);
  }

  slide(dist: number): void {
    // soft whoosh scaled by travel distance
    const d = Math.min(1, dist / 7);
    this.noise({ attack: 0.05 + d * 0.05, decay: 0.12 + d * 0.2, peak: 0.08 + d * 0.1,
      filterFrom: 500, filterTo: 1400 + d * 900, q: 1.4 });
  }

  bump(): void {
    this.tone({ freq: 150, slideTo: 70, type: 'triangle', attack: 0.004, decay: 0.12, peak: 0.4 });
    this.vibrate(12);
  }

  teleport(): void {
    this.tone({ freq: 400, slideTo: 1500, type: 'sine', attack: 0.01, decay: 0.22, peak: 0.25 });
    this.tone({ freq: 800, slideTo: 300, type: 'triangle', attack: 0.01, decay: 0.2, peak: 0.15 });
  }

  dye(): void {
    this.tone({ freq: 500, type: 'triangle', decay: 0.1, peak: 0.25 });
    this.tone({ freq: 750, type: 'triangle', decay: 0.12, peak: 0.25, when: 0.06 });
  }

  charge(): void {
    this.tone({ freq: 520, type: 'sine', decay: 0.18, peak: 0.3 });
    this.tone({ freq: 655, type: 'sine', decay: 0.2, peak: 0.22, when: 0.07 });
  }

  /** bright bell when a flower blooms — note index climbs with combo */
  bloom(combo = 0): void {
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];
    const f = scale[Math.min(scale.length - 1, combo)];
    this.tone({ freq: f, type: 'sine', attack: 0.005, decay: 0.5, peak: 0.42 });
    this.tone({ freq: f * 2.01, type: 'sine', attack: 0.005, decay: 0.3, peak: 0.12 });
    this.tone({ freq: f * 3.02, type: 'sine', attack: 0.005, decay: 0.15, peak: 0.05 });
    this.vibrate([0, 18, 30, 14]);
  }

  win(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this.tone({ freq: f, type: 'triangle', attack: 0.01, decay: 0.4, peak: 0.3, when: i * 0.09 });
    });
    this.tone({ freq: 1568, type: 'sine', attack: 0.01, decay: 0.7, peak: 0.16, when: 0.36 });
  }

  lose(): void {
    this.tone({ freq: 392, type: 'triangle', decay: 0.3, peak: 0.25 });
    this.tone({ freq: 311, type: 'triangle', decay: 0.4, peak: 0.25, when: 0.18 });
  }

  star(): void {
    this.tone({ freq: 1200, type: 'sine', decay: 0.25, peak: 0.25 });
    this.tone({ freq: 1800, type: 'sine', decay: 0.2, peak: 0.15, when: 0.05 });
  }

  coin(): void {
    this.tone({ freq: 900, type: 'square', decay: 0.06, peak: 0.06 });
    this.tone({ freq: 1350, type: 'square', decay: 0.1, peak: 0.05, when: 0.05 });
  }

  ui(): void {
    this.tone({ freq: 700, type: 'sine', decay: 0.05, peak: 0.12 });
  }

  // ------------------------------------------------------------- music
  private static readonly CHORDS = [
    [220.00, 261.63, 329.63],  // A minor-ish pad
    [174.61, 220.00, 261.63],  // F
    [196.00, 246.94, 293.66],  // G
    [164.81, 207.65, 246.94],  // E
  ];
  private static readonly MELODY = [440, 494, 523, 587, 659, 587, 523, 494];

  startMusic(): void {
    if (!this.ctx || !this.musicOn || this.musicTimer !== null) return;
    const playChord = () => {
      if (!this.ctx || !this.musicBus) return;
      const chord = AudioEngine.CHORDS[this.chordIdx % AudioEngine.CHORDS.length];
      this.chordIdx++;
      const t0 = this.now();
      const dur = 7.5;
      for (const f of chord) {
        for (const det of [-4, 4]) {
          const osc = this.ctx.createOscillator();
          osc.type = 'sawtooth';
          osc.frequency.value = f;
          osc.detune.value = det;
          const filt = this.ctx.createBiquadFilter();
          filt.type = 'lowpass';
          filt.frequency.value = 750;
          filt.Q.value = 0.4;
          const lfo = this.ctx.createOscillator();
          lfo.frequency.value = 0.09 + Math.random() * 0.05;
          const lfoGain = this.ctx.createGain();
          lfoGain.gain.value = 260;
          lfo.connect(lfoGain); lfoGain.connect(filt.frequency);
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(0.16, t0 + 2.4);
          g.gain.setValueAtTime(0.16, t0 + dur - 2.4);
          g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
          osc.connect(filt); filt.connect(g); g.connect(this.musicBus);
          osc.start(t0); osc.stop(t0 + dur + 0.1);
          lfo.start(t0); lfo.stop(t0 + dur + 0.1);
        }
      }
      // sparse bell melody
      const steps = 2 + Math.floor(Math.random() * 2);
      for (let i = 0; i < steps; i++) {
        const when = 1.5 + Math.random() * 5;
        this.tone({
          freq: AudioEngine.MELODY[this.melodyStep % AudioEngine.MELODY.length] * (Math.random() < 0.3 ? 2 : 1),
          type: 'sine', attack: 0.01, decay: 1.6, peak: 0.10, when,
          destination: this.musicBus,
        });
        this.melodyStep += 1 + Math.floor(Math.random() * 2);
      }
      this.musicTimer = window.setTimeout(playChord, 7600);
    };
    playChord();
  }

  stopMusic(): void {
    if (this.musicTimer !== null) {
      clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
  }

  setMusicEnabled(on: boolean): void {
    this.musicOn = on;
    if (on) this.startMusic(); else this.stopMusic();
  }
}

export const audio = new AudioEngine();
