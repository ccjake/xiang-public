/**
 * 纯前端 Web Audio API 落子音效合成器（零外部音频文件）
 * 合成清脆的木质棋子落盘声、吃子双响、将军警报、错着提示与绝杀和弦。
 */

class XiangqiSoundSynth {
  private ctx: AudioContext | null = null;
  private enabled = true;

  public setEnabled(value: boolean) {
    this.enabled = value;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /** 合成一次木质击打声 */
  private triggerWoodTap(
    ctx: AudioContext,
    startTime: number,
    baseFreq = 260,
    gainScale = 1
  ) {
    // 1. 短促带通噪声（模拟木质棋子撞击棋盘瞬态“哒”声）
    const bufferSize = Math.floor(ctx.sampleRate * 0.032);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.exp(-i / (ctx.sampleRate * 0.006));
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1450, startTime);
    filter.Q.setValueAtTime(2.2, startTime);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.32 * gainScale, startTime);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.03);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(startTime);

    // 2. 低中频腔体共振（模拟实木棋盘共鸣）
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq, startTime);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.42, startTime + 0.055);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.28 * gainScale, startTime);
    oscGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.06);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + 0.065);
  }

  public playMove() {
    const ctx = this.getContext();
    if (!ctx) return;
    this.triggerWoodTap(ctx, ctx.currentTime, 275, 0.95);
  }

  public playCapture() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.triggerWoodTap(ctx, now, 340, 1.15);
    this.triggerWoodTap(ctx, now + 0.028, 210, 0.75);
  }

  public playCheck() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.triggerWoodTap(ctx, now, 320, 1.1);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now + 0.03);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.16);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.12, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + 0.03);
    osc.stop(now + 0.25);
  }

  public playMistake() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    [260, 210].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.11, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.12);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.13);
    });
  }

  /** 棋子入场落地的低频重击 + 木质脆响 */
  public playSpawnImpact(heavy = false) {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(heavy ? 120 : 150, now);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 38 : 55, now + (heavy ? 0.32 : 0.18));

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(heavy ? 0.55 : 0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.4 : 0.22));

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (heavy ? 0.42 : 0.24));

    this.triggerWoodTap(ctx, now, heavy ? 230 : 300, heavy ? 1.35 : 0.85);
  }

  public playVictory() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // 中国五声音阶（宫商角徵羽）上行清雅和声
    const notes = [523.25, 587.33, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const t = now + i * 0.075;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }
}

export const soundFX = new XiangqiSoundSynth();
