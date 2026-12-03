export function mean(values: number[]): number {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function quantile(values: number[], q: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * Math.min(1, Math.max(0, q));
  const base = Math.floor(position);
  const rest = position - base;
  return sorted[base + 1] !== undefined
    ? sorted[base] + rest * (sorted[base + 1] - sorted[base])
    : sorted[base];
}

export function standardDeviation(values: number[]): number {
  if (values.length < 2) return 0;
  const avg = mean(values);
  return Math.sqrt(values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / (values.length - 1));
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Exponentially weighted mean, oldest → newest. Half-life in observations. */
export function exponentiallyWeightedMean(values: number[], halfLife = 8): number {
  if (!values.length) return 0;
  const alpha = 1 - Math.pow(0.5, 1 / Math.max(1, halfLife));
  let weighted = values[0];
  let weight = 1;
  for (let i = 1; i < values.length; i += 1) {
    weight = weight * (1 - alpha) + alpha;
    weighted = weighted * (1 - alpha) + values[i] * alpha;
  }
  return weighted;
}

/** Distance between two minute-of-day values on a 24-hour circle. */
export function circularMinuteDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 1440;
  return Math.min(diff, 1440 - diff);
}

export function weightedMean(items: { value: number; weight: number }[]): number {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  if (total <= 0) return 0;
  return items.reduce((sum, item) => sum + item.value * item.weight, 0) / total;
}

export function mae(errors: number[]): number {
  if (!errors.length) return 0;
  return mean(errors.map((error) => Math.abs(error)));
}

export function rmse(errors: number[]): number {
  if (!errors.length) return 0;
  return Math.sqrt(mean(errors.map((error) => error ** 2)));
}

export function roundingToFive(value: number): number {
  return Math.max(0, Math.round(value / 5) * 5);
}

export function safeNumber(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** Ordinary least squares, used for the lightweight departure-time regression. */
export function linearRegression(points: { x: number; y: number }[]): { slope: number; intercept: number; r2: number } {
  if (points.length < 2) return { slope: 0, intercept: points[0]?.y ?? 0, r2: 0 };
  const xMean = mean(points.map((p) => p.x));
  const yMean = mean(points.map((p) => p.y));
  let numerator = 0;
  let denominator = 0;
  for (const point of points) {
    numerator += (point.x - xMean) * (point.y - yMean);
    denominator += (point.x - xMean) ** 2;
  }
  if (denominator === 0) return { slope: 0, intercept: yMean, r2: 0 };
  const slope = numerator / denominator;
  const intercept = yMean - slope * xMean;
  const ssTot = points.reduce((sum, p) => sum + (p.y - yMean) ** 2, 0);
  const ssRes = points.reduce((sum, p) => sum + (p.y - (intercept + slope * p.x)) ** 2, 0);
  return { slope, intercept, r2: ssTot === 0 ? 0 : 1 - ssRes / ssTot };
}
