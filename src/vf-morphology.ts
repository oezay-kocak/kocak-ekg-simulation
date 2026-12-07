import { vfWaveformUsable } from './vf-temporal.ts';

const featureRate = 100;
export const morphologySeconds = 8;

function quantile(values: ArrayLike<number>, fraction: number): number {
  const sorted = Array.from(values).sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) * fraction)];
}

function filteredWindow(input: ArrayLike<number>, rate: number, end: number, size: number): Float64Array {
  const start = end - size;
  const alpha = 1 - Math.exp(-2 * Math.PI * 25 / rate);
  const prefiltered = new Float64Array(size);
  let previous = input[start];
  for (let i = 0; i < size; i++) {
    previous += alpha * (input[start + i] - previous);
    prefiltered[i] = previous;
  }
  const output = new Float64Array(featureRate * morphologySeconds);
  const baselineAlpha = 1 - Math.exp(-2 * Math.PI / featureRate);
  let baseline = prefiltered[0];
  for (let i = 0; i < output.length; i++) {
    const at = i * rate / featureRate;
    const j = Math.floor(at);
    const v = prefiltered[j] + (at - j) * (prefiltered[Math.min(j + 1, size - 1)] - prefiltered[j]);
    baseline += baselineAlpha * (v - baseline);
    output[i] = v - baseline;
  }
  return output;
}

function correlation(x: Float64Array, lag: number): number {
  let dot = 0, recent = 0, earlier = 0;
  for (let i = lag; i < x.length; i++) {
    dot += x[i] * x[i - lag];
    recent += x[i] ** 2;
    earlier += x[i - lag] ** 2;
  }
  return dot / (Math.sqrt(recent * earlier) || 1);
}

function spectralFeatures(x: Float64Array): number[] {
  // Four 2-s spectra reveal frequency changes that an average spectrum conceals.
  const segmentLength = 2 * featureRate;
  const spectra: number[][] = [];
  for (let start = 0; start < x.length; start += segmentLength) {
    const window = x.slice(start, start + segmentLength);
    for (let i = 0; i < window.length; i++) window[i] *= .5 - .5 * Math.cos(2 * Math.PI * i / (window.length - 1));
    const bins: number[] = [];
    for (let hz = 1; hz <= 25; hz += .5) {
      const coefficient = 2 * Math.cos(2 * Math.PI * hz / featureRate);
      let q1 = 0, q2 = 0;
      for (const v of window) {
        const next = v + coefficient * q1 - q2;
        q2 = q1;
        q1 = next;
      }
      bins.push(Math.max(0, q1 * q1 + q2 * q2 - coefficient * q1 * q2));
    }
    const total = bins.reduce((sum, v) => sum + v, 0) || 1;
    spectra.push(bins.map(v => v / total));
  }
  const meanSpectrum = spectra[0].map((_, i) => spectra.reduce((sum, bins) => sum + bins[i], 0) / spectra.length);
  const bucket = (lo: number, hi: number) => meanSpectrum.slice((lo - 1) * 2, (hi - 1) * 2).reduce((sum, v) => sum + v, 0);
  const peaks = spectra.map(bins => 1 + bins.indexOf(Math.max(...bins)) / 2);
  const crest = spectra.map(bins => Math.max(...bins));
  const entropy = meanSpectrum.reduce((sum, v) => v > 0 ? sum - v * Math.log(v) : sum, 0) / Math.log(meanSpectrum.length);
  return [bucket(1, 3), bucket(3, 5), bucket(5, 8), bucket(8, 13), bucket(13, 25.5),
    quantile(peaks, .5), Math.max(...peaks) - Math.min(...peaks), Math.min(...crest), Math.max(...crest), entropy];
}

/** Shape features of the preceding eight seconds, in signal units independent of recording gain. */
export function vfMorphologyFeatures(input: ArrayLike<number>, rate: number, offset = 0): number[] | null {
  if (!Number.isFinite(rate) || rate < 100) return null;
  const end = input.length - Math.round(offset * rate), size = Math.round(morphologySeconds * rate);
  if (end < size) return null;
  const raw = Float32Array.from({ length: size }, (_, i) => input[end - size + i]);
  if (!vfWaveformUsable(raw, size / morphologySeconds)) return null;
  const x = filteredWindow(raw, rate, size, size);
  const abs = x.map(Math.abs);
  const scale = quantile(abs, .95);
  if (scale < .025) return null;
  const slope = x.slice(1).map((v, i) => Math.abs(v - x[i]));
  const slopeSum = slope.reduce((sum, v) => sum + v, 0);
  const burst = new Float64Array(x.length / 10);
  let cross = 0, refractoryCross = 0, sign = 0, quiet = 0, maxQuiet = 0, quietRun = 0, slope2 = 0;
  for (let i = 0; i < x.length; i++) {
    const relative = x[i] / scale;
    if (i && x[i] * x[i - 1] < 0) cross++;
    if (relative > .16 || relative < -.16) {
      const next = Math.sign(relative);
      if (sign && sign !== next) refractoryCross++;
      sign = next;
    }
    if (Math.abs(relative) < .15) {
      quiet++;
      quietRun++;
      maxQuiet = Math.max(maxQuiet, quietRun);
    } else quietRun = 0;
    if (i) {
      burst[Math.floor(i / 10)] += slope[i - 1] ** 2;
      slope2 += slope[i - 1] ** 2;
    }
  }
  const periodicity = (from: number, to: number, inverted = false) => {
    let maximum = -1;
    for (let lag = from; lag <= to; lag++) maximum = Math.max(maximum, (inverted ? -1 : 1) * correlation(x, lag));
    return maximum;
  };
  return [quantile(abs, .25) / scale, quantile(abs, .5) / scale, quantile(abs, .75) / scale,
    Math.max(...abs) / scale, quantile(slope, .5) / scale, quantile(slope, .95) / scale,
    slopeSum / x.length / scale, cross / morphologySeconds, refractoryCross / morphologySeconds,
    quiet / x.length, maxQuiet / featureRate, quantile(burst, .2) / (slope2 || 1),
    quantile(burst, .5) / (slope2 || 1), Math.max(...burst) / (slope2 || 1),
    periodicity(12, 35), periodicity(36, 65), periodicity(66, 120), periodicity(6, 25, true),
    ...spectralFeatures(x)];
}

type TreeNode = readonly [leaf: -1, probability: number] |
  readonly [feature: number, split: number, left: number, right: number];
export interface VfMorphologyModel {
  offsets: readonly number[];
  threshold: number;
  forest: readonly (readonly TreeNode[])[];
}

/** Return the weakest witness only after every causal window supports VF/VFL. */
export function confirmVfMorphology(input: ArrayLike<number>, rate: number, model: VfMorphologyModel): number | null {
  const history = morphologySeconds + Math.max(...model.offsets);
  if (input.length < history * rate) return null;
  let confidence = 1;
  for (const offset of model.offsets) {
    const features = vfMorphologyFeatures(input, rate, offset)?.map(Math.fround);
    if (!features) return null;
    let sum = 0;
    for (const tree of model.forest) {
      let node = tree[0];
      while (node.length === 4) node = tree[features[node[0]] <= node[1] ? node[2] : node[3]];
      sum += node[1];
    }
    const score = sum / model.forest.length;
    if (score < model.threshold) return null;
    confidence = Math.min(confidence, score);
  }
  return confidence;
}
