import { estimatePercentileMs } from './statistics-percentiles';

describe('estimatePercentileMs', () => {
  const empty = { le50: 0, le100: 0, le250: 0, le500: 0, le1000: 0, le2000: 0, gt2000: 0 };

  it('returns null when no requests were counted', () => {
    expect(estimatePercentileMs(empty, 0.95, 0)).toBeNull();
  });

  it('interpolates inside the bucket that holds the rank', () => {
    const histogram = { ...empty, le50: 50, le100: 50 };

    expect(estimatePercentileMs(histogram, 0.5, 100)).toBe(50);
    expect(estimatePercentileMs(histogram, 0.95, 100)).toBeGreaterThan(50);
    expect(estimatePercentileMs(histogram, 0.95, 100)).toBeLessThanOrEqual(100);
  });

  it('uses maxMs as the top of the open last bucket', () => {
    const histogram = { ...empty, gt2000: 10 };

    expect(estimatePercentileMs(histogram, 0.5, 4000)).toBeGreaterThan(2000);
    expect(estimatePercentileMs(histogram, 0.5, 4000)).toBeLessThanOrEqual(4000);
  });
});
