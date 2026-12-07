import { analyzeWindow as analyzeV6Window, type AnalysisResult } from './analysis-v6.ts';
import { confirmVfMorphology, morphologySeconds } from './vf-morphology.ts';
import { vfMorphologyModel } from './model/vf-morphology-model.ts';
import { confirmLowAmplitudeVf as confirmVfSpectrum, eligibleForLowAmplitudeVf as eligibleForVfSpectrum } from './vf-low-amplitude.ts';
import { vfSpectrumModel } from './model/vf-spectrum-model.ts';

export { analysisNames, classifyFeatures, type AnalysisLabel, type AnalysisResult } from './analysis-v6.ts';
export { analyzeV6Window };

export function analyzeWindow(input: ArrayLike<number>, sampleRate: number): AnalysisResult {
  return applyVfSpectrum(analyzeV7Window(input, sampleRate), input, sampleRate);
}

export function analyzeV7Window(input: ArrayLike<number>, sampleRate: number): AnalysisResult {
  return applyVfMorphology(analyzeV6Window(input, sampleRate), input, sampleRate);
}

export function applyVfSpectrum(baseline: AnalysisResult, input: ArrayLike<number>, sampleRate: number): AnalysisResult {
  if (!eligibleForVfSpectrum(baseline)) return baseline;
  const witness = confirmVfSpectrum(input, sampleRate, vfSpectrumModel);
  if (witness === null) return baseline;
  return {
    ...baseline,
    label: 'vf',
    score: witness,
    scores: { ...baseline.scores, vfSpectrum: witness },
    windowSeconds: 8 + Math.max(...vfSpectrumModel.offsets),
    explanation: 'Experimenteller VF-Hinweis aus zeitlich bestätigten EKG-Spektralmerkmalen. Der Score ist nicht klinisch kalibriert.',
  };
}

export function applyVfMorphology(baseline: AnalysisResult, input: ArrayLike<number>, sampleRate: number): AnalysisResult {
  if (baseline.label !== 'vt' && baseline.label !== 'unknown') return baseline;

  const witness = confirmVfMorphology(input, sampleRate, vfMorphologyModel);
  if (witness === null) return baseline;

  return {
    ...baseline,
    label: 'vf',
    score: witness,
    scores: { ...baseline.scores, vfMorphology: witness },
    windowSeconds: morphologySeconds + Math.max(...vfMorphologyModel.offsets),
    explanation: 'Experimenteller VF/VFL-Hinweis aus bestätigten EKG-Formmerkmalen. Keine gesicherte Diagnose. Der Score ist nicht klinisch kalibriert.',
  };
}

/** Causal history for 8 s rhythm, 16 s VF confirmation, and 32 s AF analysis. */
export class RhythmAnalyzer {
  private buffer: Float32Array;
  private index = 0;
  private count = 0;
  private since = 0;
  result: AnalysisResult = { label: 'collecting', score: 0, scores: {}, explanation: 'Signal sammeln', windowSeconds: 0 };
  readonly sampleRate: number;

  constructor(sampleRate = 500) {
    this.sampleRate = sampleRate;
    this.buffer = new Float32Array(sampleRate * 32);
  }

  push(mv: number): AnalysisResult {
    this.buffer[this.index] = mv;
    this.index = (this.index + 1) % this.buffer.length;
    this.count++;
    this.since++;

    if (this.count >= this.sampleRate * 8 && this.since >= this.sampleRate * 2) {
      const length = Math.min(this.count, this.buffer.length);
      const ordered = new Float32Array(length);
      const start = (this.index - length + this.buffer.length) % this.buffer.length;
      for (let i = 0; i < length; i++) ordered[i] = this.buffer[(start + i) % this.buffer.length];
      this.result = analyzeWindow(ordered, this.sampleRate);
      this.since = 0;
    }
    return this.result;
  }
}
