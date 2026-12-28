/** All sound is synthesized, so there is nothing to download. */
export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  muted = false;

  /** Must first be called from a click or key press. */
  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const ctx = (this.ctx = new AudioContext());
    this.out = ctx.createGain();
    this.out.gain.value = this.muted ? 0 : 0.6;
    const comp = ctx.createDynamicsCompressor();
    this.out.connect(comp).connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.drone();
  }
  toggle() {
    this.muted = !this.muted;
    if (this.ctx) this.out.gain.setTargetAtTime(this.muted ? 0 : 0.6, this.ctx.currentTime, 0.02);
  }

  private env(vol: number, dur: number, at: number) {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    g.connect(this.out);
    return g;
  }
  private hiss(vol: number, dur: number, freq: number, type: BiquadFilterType = 'lowpass', delay = 0, to = freq) {
    if (!this.ctx) return;
    const at = this.ctx.currentTime + delay, s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter();
    s.buffer = this.noise;
    f.type = type;
    f.frequency.setValueAtTime(freq, at);
    f.frequency.exponentialRampToValueAtTime(to, at + dur);
    s.connect(f).connect(this.env(vol, dur, at));
    s.start(at, Math.random());
    s.stop(at + dur);
  }
  private tone(vol: number, dur: number, from: number, to: number, type: OscillatorType = 'sine', delay = 0) {
    if (!this.ctx) return;
    const at = this.ctx.currentTime + delay, o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, at + dur);
    o.connect(this.env(vol, dur, at));
    o.start(at);
    o.stop(at + dur);
  }
  private drone() {
    const ctx = this.ctx!, g = ctx.createGain(), f = ctx.createBiquadFilter(), lfo = ctx.createOscillator(), depth = ctx.createGain();
    g.gain.value = 0.09;
    f.frequency.value = 260;
    lfo.frequency.value = 0.07;
    depth.gain.value = 140;
    lfo.connect(depth).connect(f.frequency);
    lfo.start();
    for (const hz of [55, 55.4, 82.2, 116.5]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = hz;
      o.connect(f);
      o.start();
    }
    f.connect(g).connect(this.out);
  }

  shot() { this.hiss(0.9, 0.28, 5200, 'lowpass', 0, 300); this.tone(0.8, 0.16, 170, 38); }
  dry() { this.hiss(0.25, 0.04, 3200, 'highpass'); }
  reload() { this.hiss(0.35, 0.05, 2400, 'bandpass'); this.hiss(0.45, 0.07, 1500, 'bandpass', 0.13); this.tone(0.12, 0.05, 900, 500, 'square', 0.13); }
  hit() { this.hiss(0.5, 0.12, 900, 'lowpass', 0, 200); this.tone(0.4, 0.1, 120, 50); }
  kill() { this.hiss(0.6, 0.3, 700, 'lowpass', 0, 90); this.tone(0.2, 0.5, 150, 45, 'sawtooth'); }
  groan() { const p = 65 + Math.random() * 50; this.tone(0.13, 0.9, p * 1.5, p, 'sawtooth'); this.hiss(0.1, 0.8, 500, 'bandpass'); }
  hurt() { this.hiss(0.8, 0.35, 1400, 'lowpass', 0, 120); this.tone(0.6, 0.45, 220, 50, 'square'); }
  throwing() { this.hiss(0.25, 0.4, 600, 'bandpass', 0, 2200); }
  clang() { this.tone(0.3, 0.35, 2100, 1900, 'triangle'); this.tone(0.2, 0.3, 3170, 2900, 'triangle'); }
  roar() { this.tone(0.5, 1.4, 130, 38, 'sawtooth'); this.hiss(0.5, 1.3, 600, 'lowpass', 0, 120); }
  bad() { this.tone(0.35, 0.5, 300, 90, 'square'); }
  good() { [523, 659, 784].forEach((f, i) => this.tone(0.2, 0.3, f, f, 'triangle', i * 0.09)); }
  win() { [262, 330, 392, 523, 659].forEach((f, i) => this.tone(0.22, 0.9, f, f, 'triangle', i * 0.16)); }
  lose() { [220, 207, 185, 110].forEach((f, i) => this.tone(0.3, 0.9, f, f * 0.97, 'sawtooth', i * 0.3)); }
}
