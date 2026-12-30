import type { MoveClassification } from '../types/chess';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  frequency: number,
  durationSec: number,
  type: OscillatorType = 'triangle',
  volume = 0.08,
  endFrequency?: number,
  delaySec = 0
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(frequency, now);
  if (endFrequency) {
    osc.frequency.exponentialRampToValueAtTime(endFrequency, now + durationSec);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export function playMoveSound(kind: 'move' | 'capture' | 'castle' | 'check' | 'gameover', enabled: boolean): void {
  if (!enabled) return;
  if (kind === 'move') {
    playTone(170, 0.075, 'triangle', 0.14, 95);
    playTone(540, 0.03, 'sine', 0.04, 240);
  } else if (kind === 'capture') {
    playTone(230, 0.09, 'sawtooth', 0.1, 80);
    playTone(860, 0.04, 'triangle', 0.06, 300);
  } else if (kind === 'castle') {
    playTone(175, 0.06, 'triangle', 0.12, 100, 0);
    playTone(195, 0.065, 'triangle', 0.12, 105, 0.09);
  } else if (kind === 'check') {
    playTone(460, 0.09, 'triangle', 0.1, 380);
    playTone(620, 0.11, 'sine', 0.07, 520, 0.05);
  } else if (kind === 'gameover') {
    playTone(392, 0.14, 'triangle', 0.09, 392, 0);
    playTone(523.25, 0.16, 'triangle', 0.09, 523.25, 0.11);
    playTone(659.25, 0.28, 'triangle', 0.09, 659.25, 0.22);
  }
}

export function playFeedbackChime(classification: MoveClassification, enabled: boolean): void {
  if (!enabled) return;
  if (classification === 'brilliant' || classification === 'great') {
    playTone(587.33, 0.1, 'sine', 0.06, 587.33, 0.05);
    playTone(880, 0.18, 'sine', 0.05, 880, 0.12);
  } else if (classification === 'blunder' || classification === 'miss') {
    playTone(220, 0.13, 'triangle', 0.06, 165, 0.06);
  }
}
