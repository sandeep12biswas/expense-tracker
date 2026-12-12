/**
 * Hybrid Logical Clock (03-design §4.1): `<16-digit ms>-<4-digit counter>-<8-char deviceId>`.
 * Values compare correctly as plain strings and never go backwards on one device, even when
 * the wall clock does. Merging remote clocks (`receive`) arrives with the sync engine (US-106).
 */
export interface Hlc {
  /** Physical time in milliseconds. */
  pt: number;
  counter: number;
  deviceId: string;
}

const MAX_COUNTER = 9999;
const HLC_PATTERN = /^(\d{16})-(\d{4})-([0-9a-f]{8})$/;
const DEVICE_ID_PATTERN = /^[0-9a-f]{8}$/;

export function formatHlc({ pt, counter, deviceId }: Hlc): string {
  if (!Number.isSafeInteger(pt) || pt < 0 || pt >= 1e16) {
    throw new RangeError(`Invalid HLC time: ${pt}`);
  }
  if (!Number.isInteger(counter) || counter < 0 || counter > MAX_COUNTER) {
    throw new RangeError(`Invalid HLC counter: ${counter}`);
  }
  if (!DEVICE_ID_PATTERN.test(deviceId)) {
    throw new RangeError(`Invalid device id: ${deviceId}`);
  }
  return `${String(pt).padStart(16, '0')}-${String(counter).padStart(4, '0')}-${deviceId}`;
}

export function parseHlc(value: string): Hlc {
  const match = HLC_PATTERN.exec(value);
  if (!match) {
    throw new RangeError(`Malformed HLC: ${value}`);
  }
  const [, pt = '', counter = '', deviceId = ''] = match;
  return { pt: Number(pt), counter: Number(counter), deviceId };
}

export function compareHlc(a: string, b: string): -1 | 0 | 1 {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Next timestamp for a local write: always strictly greater than `last`. */
export function tickHlc(last: Hlc | null, now: number, deviceId: string): Hlc {
  if (!last || now > last.pt) {
    return { pt: now, counter: 0, deviceId };
  }
  if (last.counter < MAX_COUNTER) {
    return { pt: last.pt, counter: last.counter + 1, deviceId };
  }
  // Counter exhausted within one millisecond: borrow the next millisecond.
  return { pt: last.pt + 1, counter: 0, deviceId };
}
