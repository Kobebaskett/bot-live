import type { FxEventType, GiftTier } from '../shared/types';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  private ensureCtx(): AudioContext | null {
    if (!this.enabled) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      this.ctx = new AudioCtor();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.08,
    delay = 0,
  ): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + duration);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainPeak, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  public playFx(type: FxEventType, tier?: GiftTier): void {
    if (!this.enabled) return;
    switch (type) {
      case 'attack':
        this.tone(420, 120, 0.14, 'sawtooth', 0.055);
        this.tone(760, 260, 0.09, 'triangle', 0.04, 0.02);
        break;
      case 'fire':
        this.tone(240, 85, 0.28, 'sawtooth', 0.075);
        this.tone(580, 140, 0.24, 'square', 0.03, 0.03);
        break;
      case 'shield':
        this.tone(330, 520, 0.22, 'sine', 0.06);
        this.tone(495, 660, 0.24, 'triangle', 0.04, 0.05);
        break;
      case 'heal':
        this.tone(523, 659, 0.22, 'sine', 0.055);
        this.tone(659, 784, 0.26, 'sine', 0.05, 0.07);
        break;
      case 'go':
        this.tone(392, 523, 0.16, 'triangle', 0.06);
        this.tone(523, 659, 0.18, 'triangle', 0.06, 0.06);
        this.tone(659, 784, 0.24, 'triangle', 0.07, 0.12);
        break;
      case 'gift':
        if (tier === 'large') {
          this.tone(261, 523, 0.35, 'sawtooth', 0.06);
          this.tone(392, 784, 0.38, 'triangle', 0.065, 0.08);
          this.tone(523, 1046, 0.45, 'triangle', 0.075, 0.16);
        } else if (tier === 'medium') {
          this.tone(392, 587, 0.24, 'triangle', 0.065);
          this.tone(587, 880, 0.28, 'sine', 0.055, 0.08);
        } else {
          this.tone(660, 880, 0.18, 'sine', 0.05);
          this.tone(880, 1046, 0.16, 'sine', 0.04, 0.06);
        }
        break;
      case 'boss_attack':
        this.tone(140, 48, 0.38, 'sawtooth', 0.095);
        this.tone(92, 34, 0.42, 'square', 0.04, 0.04);
        break;
      case 'burst':
        this.tone(220, 440, 0.28, 'sawtooth', 0.065);
        this.tone(440, 880, 0.34, 'triangle', 0.07, 0.09);
        break;
      case 'follow':
        this.tone(587, 784, 0.18, 'sine', 0.045);
        break;
      case 'share':
        this.tone(494, 659, 0.2, 'triangle', 0.05);
        break;
      case 'victory':
        this.tone(392, 392, 0.18, 'triangle', 0.075, 0);
        this.tone(494, 494, 0.18, 'triangle', 0.075, 0.14);
        this.tone(587, 587, 0.2, 'triangle', 0.075, 0.28);
        this.tone(784, 784, 0.55, 'triangle', 0.085, 0.42);
        break;
      case 'defeat':
        this.tone(220, 185, 0.32, 'sawtooth', 0.06, 0);
        this.tone(174, 130, 0.55, 'sawtooth', 0.065, 0.22);
        break;
      default:
        break;
    }
  }
}

export const soundEngine = new SoundEngine();
