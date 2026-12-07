import type { AnalysisResult } from './analysis.ts';
import type { VfMorphologyModel } from './vf-morphology.ts';

const rateHz = 100;
const seconds = 8;
const blockLength = 2 * rateHz;
const hann = Array.from({ length: blockLength }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / (blockLength - 1)));
const frequencies = Array.from({ length: 49 }, (_, i) => 1 + .5 * i);
const goertzel = frequencies.map(hz => 2 * Math.cos(2 * Math.PI * hz / rateHz));

function summarize(values: number[]): number[] {
  return [Math.min(...values), values.reduce((sum, value) => sum + value, 0) / values.length, Math.max(...values)];
}

function power(block: number[]): number[] {
  const tapered = block.map((value, i) => value * hann[i]);
  const bins = goertzel.map(coefficient => {
    let a = 0, b = 0;
    for (const value of tapered) {
      const next = value + coefficient * a - b;
      b = a;
      a = next;
    }
    return Math.max(0, a * a + b * b - coefficient * a * b);
  });
  const total = bins.reduce((sum, value) => sum + value, 0) || 1;
  return bins.map(value => value / total);
}

function lagCorrelation(x: number[], offset: number): number {
  let dot = 0, a = 0, b = 0;
  for (let i = offset; i < x.length; i++) {
    dot += x[i] * x[i - offset];
    a += x[i] ** 2;
    b += x[i - offset] ** 2;
  }
  return dot / (Math.sqrt(a * b) || 1);
}

/** Shape and absolute amplitude on the current eight seconds, in calibrated mV. */
export function lowAmplitudeVfFeatures(input: ArrayLike<number>, rate: number, offset = 0): number[] | null {
  if (!Number.isFinite(rate) || rate < rateHz || !Number.isFinite(offset) || offset < 0) return null;
  const count = Math.round(seconds * rate), end = input.length - Math.round(offset * rate);
  if (end < count) return null;
  const start = end - count;
  const lowpass = 1 - Math.exp(-2 * Math.PI * 28 / rate);
  const baseline = 1 - Math.exp(-2 * Math.PI * 1.15 / rate);
  const filtered = new Float64Array(count);
  let prior = input[start], low = prior, drift = prior, constant = 0;
  for (let i = 0; i < count; i++) {
    const raw = input[start + i];
    if (!Number.isFinite(raw) || Math.abs(raw) > 20) return null;
    constant = i && raw === prior ? constant + 1 : 0;
    if (constant >= .3 * rate) return null;
    prior = raw;
    low += lowpass * (raw - low);
    drift += baseline * (low - drift);
    filtered[i] = low - drift;
  }
  const x = Array.from({ length: seconds * rateHz }, (_, i) => {
    const at = i * rate / rateHz, j = Math.floor(at);
    return filtered[j] + (at - j) * (filtered[Math.min(j + 1, count - 1)] - filtered[j]);
  });
  const widths: number[] = [], vfBand: number[] = [], highBand: number[] = [], frequenciesAtPeak: number[] = [];
  const pulseCrests: number[] = [], energyConcentration: number[] = [], entropy: number[] = [];
  for (let at = 0; at < x.length; at += blockLength) {
    const block = x.slice(at, at + blockLength);
    const sorted = [...block].sort((a, b) => a - b);
    const edge = Math.floor(.02 * (sorted.length - 1));
    const width = sorted[sorted.length - 1 - edge] - sorted[edge];
    // Below this threshold a nearly flat, quantized signal supplies no evidence.
    if (width < .010) return null;
    widths.push(width);
    pulseCrests.push((sorted.at(-1)! - sorted[0]) / width);
    const bins = power(block);
    const sumBand = (lo: number, hi: number) => bins.slice((lo - 1) * 2, (hi - 1) * 2).reduce((s, p) => s + p, 0);
    vfBand.push(sumBand(2.5, 10));
    highBand.push(sumBand(11, 25.5));
    const peak = bins.indexOf(Math.max(...bins));
    frequenciesAtPeak.push(frequencies[peak]);
    energyConcentration.push(bins.slice(Math.max(0, peak - 2), peak + 3).reduce((s, p) => s + p, 0));
    entropy.push(-bins.reduce((s, p) => s + (p > 0 ? p * Math.log(p) : 0), 0) / Math.log(bins.length));
  }
  const rhythmPeriodicity = (from: number, to: number) => {
    let score = 0;
    for (let lag = from; lag <= to; lag += 2) score = Math.max(score, lagCorrelation(x, lag));
    return score;
  };
  const [minWidth, meanWidth, maxWidth] = summarize(widths);
  return [meanWidth, minWidth / maxWidth, maxWidth, ...summarize(vfBand), ...summarize(highBand),
    ...summarize(frequenciesAtPeak), ...summarize(pulseCrests), ...summarize(energyConcentration),
    ...summarize(entropy), rhythmPeriodicity(12, 40), rhythmPeriodicity(42, 80), rhythmPeriodicity(82, 160)];
}

export const eligibleForLowAmplitudeVf = (result: AnalysisResult): boolean =>
  result.label === 'unknown' || result.label === 'vt' || result.label === 'asystole' ||
  (result.label === 'noise' && result.score > 0);

export interface LowAmplitudeVfModel extends VfMorphologyModel {
  maxBlockWidth: number;
}

export function confirmLowAmplitudeVf(input: ArrayLike<number>, rate: number, model: LowAmplitudeVfModel): number | null {
  let weakest = 1;
  for (const offset of model.offsets) {
    const features = lowAmplitudeVfFeatures(input, rate, offset)?.map(Math.fround);
    if (!features || features[2] > model.maxBlockWidth) return null;
    let probability = 0;
    for (const tree of model.forest) {
      let node = tree[0];
      while (node.length === 4) node = tree[features[node[0]] <= node[1] ? node[2] : node[3]];
      probability += node[1] / model.forest.length;
    }
    if (probability < model.threshold) return null;
    weakest = Math.min(weakest, probability);
  }
  return weakest;
}
