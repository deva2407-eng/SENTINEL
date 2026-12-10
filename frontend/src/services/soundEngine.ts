/**
 * Original Web Audio API SOC Alert Sound Engine for SENTINEL.
 * Generates clearly distinguishable, non-copyrighted tones:
 *  - CRITICAL: Urgent two-tone rising/falling SOC siren pulse
 *  - HIGH: Shorter, cleaner dual-chime priority alert
 *  - MEDIUM / LOW: Strictly silent
 */

class SentinelSoundEngine {
  private ctx: AudioContext | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    return this.ctx;
  }

  public isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    return Boolean(
      window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    );
  }

  public getState(): 'unsupported' | 'running' | 'suspended' {
    if (!this.isSupported()) return 'unsupported';
    if (!this.ctx) return 'suspended';
    return this.ctx.state === 'running' ? 'running' : 'suspended';
  }

  public async unlock(): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      return ctx.state === 'running';
    } catch {
      return false;
    }
  }

  /**
   * Urgent, unmistakable Critical SOC siren-style 3-pulse sequence (~1.35s).
   * Returns true ONLY if AudioContext is actively running and audio was scheduled.
   */
  public async playCriticalSiren(volume = 0.75): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (ctx.state !== 'running') return false;

      const gainLevel = Math.max(0.05, Math.min(0.45, volume * 0.4));
      const now = ctx.currentTime + 0.02;

      for (let pulse = 0; pulse < 3; pulse++) {
        const start = now + pulse * 0.42;
        const osc = ctx.createOscillator();
        const sub = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sawtooth';
        sub.type = 'triangle';

        // Urgent rising-to-falling SOC siren sweep
        osc.frequency.setValueAtTime(680, start);
        osc.frequency.linearRampToValueAtTime(980, start + 0.18);
        osc.frequency.linearRampToValueAtTime(640, start + 0.36);

        sub.frequency.setValueAtTime(340, start);
        sub.frequency.linearRampToValueAtTime(490, start + 0.18);
        sub.frequency.linearRampToValueAtTime(320, start + 0.36);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(gainLevel, start + 0.03);
        gain.gain.setValueAtTime(gainLevel * 0.85, start + 0.30);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.38);

        osc.connect(gain);
        sub.connect(gain);
        gain.connect(ctx.destination);

        osc.start(start);
        sub.start(start);
        osc.stop(start + 0.39);
        sub.stop(start + 0.39);
      }

      return true;
    } catch {
      return false;
    }
  }

  /**
   * Shorter, noticeable High-priority double chime (~0.45s).
   * Clearly distinct and less urgent than Critical.
   */
  public async playHighTone(volume = 0.75): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (ctx.state !== 'running') return false;

      const gainLevel = Math.max(0.05, Math.min(0.35, volume * 0.3));
      const now = ctx.currentTime + 0.02;
      const notes = [523.25, 659.25]; // C5 -> E5 crisp SOC priority tone

      notes.forEach((freq, idx) => {
        const start = now + idx * 0.17;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(gainLevel, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(start);
        osc.stop(start + 0.23);
      });

      return true;
    } catch {
      return false;
    }
  }
}

export const sentinelSoundEngine = new SentinelSoundEngine();
