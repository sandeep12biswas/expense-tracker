/**
 * Hybrid Logical Clock (03-design §4.1): `<16-digit ms>-<4-digit counter>-<8-char deviceId>`.
 * Values compare correctly as plain strings and never go backwards on one device, even when
 * the wall clock does. `receiveHlc` merges in clocks seen from other devices (US-106), so a local
 * write made after seeing a remote change always sorts after it, whatever the wall clocks say.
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

/**
 * The HLC receive rule: after seeing `remote`, the next local timestamp must be greater than
 * both it and everything this device issued before, and as close to `now` as possible.
 */
export function receiveHlc(local: Hlc | null, remote: Hlc, now: number, deviceId: string): Hlc {
  const localPt = local?.pt ?? -1;
  const pt = Math.max(localPt, remote.pt, now);
  let counter: number;
  if (pt === localPt && pt === remote.pt) counter = Math.max(local!.counter, remote.counter) + 1;
  else if (pt === localPt) counter = local!.counter + 1;
  else if (pt === remote.pt) counter = remote.counter + 1;
  else counter = 0;
  // Counter exhausted within one millisecond: borrow the next millisecond.
  return counter > MAX_COUNTER ? { pt: pt + 1, counter: 0, deviceId } : { pt, counter, deviceId };
}
