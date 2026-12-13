// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { compareHlc, formatHlc, parseHlc, tickHlc } from '../../src/sync/hlc';

const device = 'a1b2c3d4';

describe('HLC format', () => {
  it('formats as <16-digit ms>-<4-digit counter>-<deviceId>', () => {
    expect(formatHlc({ pt: 1765012345678, counter: 3, deviceId: device })).toBe(
      '0001765012345678-0003-a1b2c3d4',
    );
  });

  it('round-trips through parse', () => {
    const hlc = { pt: 1765012345678, counter: 42, deviceId: device };
    expect(parseHlc(formatHlc(hlc))).toEqual(hlc);
  });

  it('sorts correctly as plain strings', () => {
    const values = [
      formatHlc({ pt: 1000, counter: 0, deviceId: device }),
      formatHlc({ pt: 999, counter: 5, deviceId: device }),
      formatHlc({ pt: 1000, counter: 1, deviceId: device }),
      formatHlc({ pt: 1000, counter: 1, deviceId: '00000000' }),
    ];
    expect([...values].sort()).toEqual([values[1], values[0], values[3], values[2]]);
    expect(compareHlc(values[0]!, values[2]!)).toBe(-1);
    expect(compareHlc(values[2]!, values[0]!)).toBe(1);
    expect(compareHlc(values[0]!, values[0]!)).toBe(0);
  });

  it.each(['', '123-0001-a1b2c3d4', '0001765012345678-1-a1b2c3d4', '0001765012345678-0001-XYZ'])(
    'rejects malformed %j',
    (value) => {
      expect(() => parseHlc(value)).toThrow(RangeError);
    },
  );

  it('refuses out-of-range parts', () => {
    expect(() => formatHlc({ pt: -1, counter: 0, deviceId: device })).toThrow(RangeError);
    expect(() => formatHlc({ pt: 1, counter: 10000, deviceId: device })).toThrow(RangeError);
    expect(() => formatHlc({ pt: 1, counter: 0, deviceId: 'short' })).toThrow(RangeError);
  });
});

describe('tickHlc', () => {
  it('starts at the wall clock with counter 0', () => {
    expect(tickHlc(null, 5000, device)).toEqual({ pt: 5000, counter: 0, deviceId: device });
  });

  it('increments the counter within the same millisecond', () => {
    const first = tickHlc(null, 5000, device);
    expect(tickHlc(first, 5000, device)).toEqual({ pt: 5000, counter: 1, deviceId: device });
  });

  it('resets the counter when time moves forward', () => {
    const last = { pt: 5000, counter: 7, deviceId: device };
    expect(tickHlc(last, 6000, device)).toEqual({ pt: 6000, counter: 0, deviceId: device });
  });

  it('never goes backwards when the wall clock does', () => {
    const last = { pt: 5000, counter: 2, deviceId: device };
    const next = tickHlc(last, 1000, device);
    expect(next).toEqual({ pt: 5000, counter: 3, deviceId: device });
    expect(compareHlc(formatHlc(next), formatHlc(last))).toBe(1);
  });

  it('moves to the next millisecond when the counter is exhausted', () => {
    const last = { pt: 5000, counter: 9999, deviceId: device };
    expect(tickHlc(last, 5000, device)).toEqual({ pt: 5001, counter: 0, deviceId: device });
  });
});
