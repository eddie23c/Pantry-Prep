// Pure checks for the scan worker: request validation, origins and daily limits.
// No Cloudflare APIs here, so the app's test runner covers it (rules.test.ts).

// The app sends photos of at most 1,400 px, usually 150 to 400 KB. Anything far bigger did
// not come from the app, so it is refused before Claude sees it (and before it costs anything).
export const MAX_IMAGE_CHARS = 1_400_000; // about 1 MB of JPEG once decoded
/** Longest edge, in pixels, the worker accepts. The app sends 1,400. */
export const MAX_IMAGE_SIDE = 2000;
/** Whole request body, in characters, for `maxPhotos` photos plus a little JSON. */
export const maxBodyChars = (maxPhotos: number) => maxPhotos * MAX_IMAGE_CHARS + 20_000;

export interface ScanRequest {
  device: string;
  code: string;
  images: string[];
  /** Cloudflare Turnstile token from the app ("are you a person" check). Empty if none. */
  human: string;
}

export type Invalid = { error: string; message: string; status: number };

export function parseScanRequest(body: unknown, maxPhotos: number): ScanRequest | Invalid {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const device = typeof b.device === "string" ? b.device : "";
  if (!/^[A-Za-z0-9-]{8,64}$/.test(device)) return { error: "bad_request", message: "Missing device id", status: 400 };
  const images = Array.isArray(b.images) ? b.images : [];
  if (!images.length) return { error: "bad_request", message: "No photos", status: 400 };
  if (images.length > maxPhotos) return { error: "too_big", message: `Up to ${maxPhotos} photos per scan`, status: 413 };
  for (const img of images) {
    if (typeof img !== "string" || !img.startsWith("/9j/")) return { error: "bad_request", message: "Photos must be JPEG", status: 400 };
    if (img.length > MAX_IMAGE_CHARS) return { error: "too_big", message: "Photo too large", status: 413 };
    const size = jpegSize(img);
    if (!size) return { error: "bad_request", message: "Photos must be JPEG", status: 400 };
    if (Math.max(size.width, size.height) > MAX_IMAGE_SIDE) return { error: "too_big", message: "Photo too large", status: 413 };
  }
  return {
    device,
    code: typeof b.code === "string" ? b.code.trim().slice(0, 64) : "",
    images: images as string[],
    human: typeof b.human === "string" ? b.human.slice(0, 2048) : "",
  };
}

/**
 * Reads a base64 JPEG's width and height from its frame header, or null if it is not a
 * readable JPEG. Only the start of the file is decoded, so it is cheap.
 */
export function jpegSize(b64: string): { width: number; height: number } | null {
  let bin: string;
  try {
    bin = atob(b64.slice(0, 65536)); // 65,536 is a multiple of 4, so this is whole base64
  } catch {
    return null;
  }
  const at = (i: number) => bin.charCodeAt(i);
  if (at(0) !== 0xff || at(1) !== 0xd8) return null;
  let i = 2;
  while (i + 9 < bin.length) {
    if (at(i) !== 0xff) return null;
    const marker = at(i + 1);
    if (marker === 0xff) { i++; continue; }
    const len = (at(i + 2) << 8) | at(i + 3);
    // Start-of-frame markers (baseline, progressive and the rarer kinds), not DHT/JPG/DAC.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const height = (at(i + 5) << 8) | at(i + 6);
      const width = (at(i + 7) << 8) | at(i + 8);
      return width && height ? { width, height } : null;
    }
    if (marker === 0xda || len < 2) return null; // image data reached with no frame header
    i += 2 + len;
  }
  return null;
}

export function allowedOrigin(origin: string | null, list: string): string | null {
  if (!origin) return null;
  const allowed = list.split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
  return allowed.includes(origin.replace(/\/+$/, "")) ? origin : null;
}

/** Constant-time-ish comparison for the invite code. */
export function codeMatches(given: string, expected: string): boolean {
  const a = given.trim().toLowerCase();
  const b = expected.trim().toLowerCase();
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export const dayKey = (now: Date) => now.toISOString().slice(0, 10);
export const monthKey = (now: Date) => now.toISOString().slice(0, 7);
/** Which 10-minute (or `minutes`) window `now` falls in, for short burst limits. */
export const burstKey = (now: Date, minutes = 10) => `${dayKey(now)}T${Math.floor((now.getUTCHours() * 60 + now.getUTCMinutes()) / minutes)}`;

/**
 * Which plan a phone is on. Everyone is on "free" for now. When a paid tier exists, this is
 * where a signed-in or paid phone gets "plus", and the worker gives it PLUS_DAILY_PHOTOS.
 */
export type Plan = "free" | "plus";
export function deviceAllowance(plan: Plan, free: number, plus: number): number {
  return plan === "plus" ? Math.max(free, plus) : free;
}

/**
 * Free photo scans a month. A "scan" is one press of Find food (up to PHOTOS_PER_SCAN photos),
 * which is what people see and count. `free` is FREE_MONTHLY_SCANS; 0 turns the monthly cap off.
 * A paid phone gets `plus` (PLUS_MONTHLY_SCANS), where 0 means no monthly cap, only the daily ones.
 * Returns null when there is no monthly cap.
 */
export function monthlyAllowance(plan: Plan, free: number, plus: number): number | null {
  if (plan === "plus") return plus > 0 ? Math.max(free, plus) : null;
  return free > 0 ? free : null;
}

/**
 * The monthly limits for one scan: the phone's own allowance first (so `remaining` is what the
 * app shows), then a looser cap per internet address, so clearing the app's storage to get a new
 * phone id does not give endless free scans. Households and mobile networks share addresses,
 * so the address cap is several phones' worth.
 */
export function monthlyLimits(device: string, ip: string, perDevice: number | null, perIp: number): Limit[] {
  if (perDevice === null) return [];
  const limits: Limit[] = [{ key: `device:${device}`, max: perDevice, error: "monthly_limit" }];
  if (perIp > 0) limits.push({ key: `ip:${ip}`, max: Math.max(perIp, perDevice), error: "monthly_limit" });
  return limits;
}

/** The first day of next month (UTC), when free scans come back, as YYYY-MM-DD. */
export function nextMonthStart(now: Date): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
}

/**
 * The spending guard. `spent` is what scans have cost today and this month, in US dollars.
 * Returns false once either cap is reached, so no more Claude calls are made until it resets.
 * A cap of 0 means no cap.
 */
export function underSpendCaps(spent: { day: number; month: number }, caps: { day: number; month: number }): boolean {
  if (caps.day > 0 && spent.day >= caps.day) return false;
  if (caps.month > 0 && spent.month >= caps.month) return false;
  return true;
}

export interface Limit {
  key: string; // e.g. "device:abc", "ip:1.2.3.4", "total"
  max: number;
  /** Which error to give when this limit is reached. */
  error: "daily_limit" | "monthly_limit" | "busy" | "slow_down";
}

export type TakeResult = { ok: true; remaining: number } | { ok: false; error: Limit["error"]; remaining: number };

/**
 * Decides whether `n` more photos fit under every limit, given today's counts.
 * `remaining` is what is left on the first limit (the device's own allowance).
 */
export function decideTake(counts: Record<string, number>, limits: Limit[], n: number): TakeResult {
  const left = (l: Limit) => Math.max(0, l.max - (counts[l.key] || 0));
  const own = limits.length ? left(limits[0]) : 0;
  for (const l of limits) if (left(l) < n) return { ok: false, error: l.error, remaining: own };
  if (!limits.length) return { ok: true, remaining: 0 };
  return { ok: true, remaining: own - n };
}

/** Standard API prices in US dollars per million tokens (input, output), for cost reporting. */
export const PRICES: Record<string, [number, number]> = {
  "claude-haiku-5-5": [0.1, 0.5],
  "claude-sonnet-5-5": [2, 10],
  "claude-opus-5-5": [4, 20],
  "claude-fable-5-2": [8, 40],
};

/** Cost for the spending guard: unknown models are priced like the dearest known one. */
export function spendUsd(model: string, input: number, output: number): number {
  return costUsd(model, input, output) ?? (input * 8 + output * 40) / 1e6;
}

export function costUsd(model: string, input: number, output: number): number | null {
  const key = Object.keys(PRICES).find((k) => model.startsWith(k));
  if (!key) return null;
  const [i, o] = PRICES[key];
  return (input * i + output * o) / 1e6;
}

/** The models a compare scan runs, from a comma-separated var. At most 4, known ids only. */
export function compareModels(list: string | undefined): string[] {
  const all = (list || "claude-haiku-5-5,claude-sonnet-5-5,claude-opus-5-5").split(",").map((s) => s.trim()).filter((m) => /^claude-[a-z0-9-]+$/.test(m));
  return [...new Set(all)].slice(0, 4);
}
