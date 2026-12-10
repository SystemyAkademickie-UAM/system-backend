import {
  REQUEST_METRICS_DURATION_BOUNDS_MS,
  STATISTICS_TENTHS,
} from '../../constants/statistics-constants';

export type DurationHistogram = {
  le50: number;
  le100: number;
  le250: number;
  le500: number;
  le1000: number;
  le2000: number;
  gt2000: number;
};

type HistogramBin = {
  count: number;
  lower: number;
  upper: number;
};

/**
 * Estimates a percentile from the exclusive duration histogram.
 * Returns null when the histogram is empty. The last bin runs up to `maxMs`.
 */
export function estimatePercentileMs(
  histogram: DurationHistogram,
  percentile: number,
  maxMs: number,
): number | null {
  const bins = buildBins(histogram, maxMs);
  const total = bins.reduce((sum, bin) => sum + bin.count, 0);
  if (total <= 0) {
    return null;
  }
  const rank = percentile * total;
  let cumulative = 0;
  for (const bin of bins) {
    if (bin.count <= 0) {
      continue;
    }
    const next = cumulative + bin.count;
    if (rank <= next) {
      const fraction = (rank - cumulative) / bin.count;
      return Math.round(bin.lower + fraction * (bin.upper - bin.lower));
    }
    cumulative = next;
  }
  return Math.round(maxMs);
}

/**
 * Rounds to one decimal place. Used for milliseconds and percents.
 */
export function roundToTenths(value: number): number {
  return Math.round(value * STATISTICS_TENTHS) / STATISTICS_TENTHS;
}

function buildBins(histogram: DurationHistogram, maxMs: number): HistogramBin[] {
  const counts = [
    histogram.le50,
    histogram.le100,
    histogram.le250,
    histogram.le500,
    histogram.le1000,
    histogram.le2000,
    histogram.gt2000,
  ];
  const uppers = [...REQUEST_METRICS_DURATION_BOUNDS_MS, Math.max(maxMs, REQUEST_METRICS_DURATION_BOUNDS_MS[REQUEST_METRICS_DURATION_BOUNDS_MS.length - 1])];
  let lower = 0;
  return counts.map((count, index) => {
    const upper = uppers[index];
    const bin = { count, lower, upper: Math.max(upper, lower) };
    lower = upper;
    return bin;
  });
}
