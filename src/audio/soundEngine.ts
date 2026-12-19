const MUTE_KEY = 'helios_grid_muted';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    } catch {
      // ignore
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.08,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playHover(): void {
    this.tone(620, 680, 0.04, 'sine', 0.02);
  }

  public playBuild(): void {
    this.tone(240, 480, 0.12, 'triangle', 0.09);
    this.tone(520, 760, 0.14, 'sine', 0.06, 0.04);
  }

  public playUpgrade(): void {
    this.tone(440, 440, 0.1, 'triangle', 0.08, 0);
    this.tone(554.37, 554.37, 0.12, 'triangle', 0.08, 0.07);
    this.tone(659.25, 880, 0.22, 'sine', 0.09, 0.14);
  }

  public playDemolish(): void {
    this.tone(220, 90, 0.18, 'sawtooth', 0.055);
  }

  public playCash(): void {
    this.tone(880, 880, 0.08, 'sine', 0.06, 0);
    this.tone(1174.66, 1318.51, 0.16, 'sine', 0.065, 0.06);
  }

  public playTechUnlock(): void {
    this.tone(392, 392, 0.12, 'sine', 0.07, 0);
    this.tone(493.88, 493.88, 0.12, 'sine', 0.07, 0.08);
    this.tone(587.33, 587.33, 0.12, 'sine', 0.07, 0.16);
    this.tone(783.99, 1046.5, 0.3, 'triangle', 0.08, 0.24);
  }

  public playWarning(): void {
    this.tone(320, 260, 0.2, 'sawtooth', 0.05, 0);
    this.tone(260, 220, 0.24, 'sawtooth', 0.05, 0.22);
  }

  public playError(): void {
    this.tone(190, 140, 0.12, 'square', 0.04);
  }
}

export const soundEngine = new SoundEngine();
