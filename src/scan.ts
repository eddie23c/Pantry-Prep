// Photo scanning with Claude. Two routes:
// 1. Hosted (the default when the app is built with VITE_SCAN_URL): photos go to the Pantry
//    Prep scan worker (worker/), which holds the key, applies daily limits and calls Claude.
//    Nobody needs their own key. The worker does not keep the photos.
// 2. Own key (advanced): the browser calls Anthropic directly with the person's own key,
//    kept only in this browser's storage.
import { SCAN_SCHEMA, scanPrompt } from "./scanPrompt";

/** The scan worker's address, set at build time. Empty means hosted scanning is off. */
export const SCAN_URL: string = ((import.meta.env.VITE_SCAN_URL as string | undefined) || "").replace(/\/+$/, "");
const DEVICE_STORE = "pantry-prep-device";
const INVITE_STORE = "pantry-prep-invite";
const TESTER_STORE = "pantry-prep-tester";

const KEY_STORE = "pantry-prep-anthropic-key";
export const SCAN_MODEL = "claude-opus-5-5";
// Longest edge sent. Big enough to read most labels on a shelf photo, small enough to keep
// uploads around 300 KB and each photo near 1,600 image tokens.
const MAX_SIDE = 1400;
export const MAX_PHOTOS = 3;
// Upload size the app aims for. A busy shelf photo can come out bigger, so it is re-saved at
// lower quality and then smaller until it fits. The worker refuses anything over about 1 MB.
const TARGET_BYTES = 450_000;
const STEPS: [number, number][] = [[MAX_SIDE, 0.8], [MAX_SIDE, 0.65], [1200, 0.6], [1000, 0.55]];

export function getApiKey(): string {
  try {
    return localStorage.getItem(KEY_STORE) || "";
  } catch {
    return "";
  }
}

export function setApiKey(key: string): void {
  try {
    if (key) localStorage.setItem(KEY_STORE, key);
    else localStorage.removeItem(KEY_STORE);
  } catch {
    /* storage blocked */
  }
}

export function looksLikeKey(key: string): boolean {
  return /^sk-ant-[A-Za-z0-9_-]{20,}$/.test(key.trim());
}

/**
 * Shrinks a photo to at most MAX_SIDE pixels on its longest edge and returns base64 JPEG,
 * re-saving smaller until it is under TARGET_BYTES (or the smallest step is reached).
 */
export async function toJpegBase64(file: Blob): Promise<string> {
  const bitmap = await createImageBitmap(file);
  let blob: Blob | null = null;
  try {
    for (const [side, quality] of STEPS) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not read photo"))), "image/jpeg", quality),
      );
      if (blob.size <= TARGET_BYTES) break;
    }
  } finally {
    bitmap.close();
  }
  if (!blob) throw new Error("Could not read photo");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export type ScanErrorCode =
  | "no_key" | "bad_key" | "rate_limited" | "refused" | "network" | "failed"
  | "code_needed" | "bad_code" | "daily_limit" | "busy" | "too_big" | "bad_tester" | "compare_off"
  | "slow_down" | "human_check" | "monthly_limit";

export class ScanError extends Error {
  constructor(public code: ScanErrorCode, message: string, public remaining: number | null = null) {
    super(message);
  }
}

// ---------- Free scans a month ----------
// The worker decides how many free photo scans a phone has left this month and says so with
// every reply. The app remembers the last number it heard, for this month only, so it can show
// it before the next scan and skip uploading photos once none are left.
const FREE_STORE = "pantry-prep-free-scans";
/** How many free scans a month the app expects (matches FREE_MONTHLY_SCANS in worker/wrangler.toml). Only for wording. */
export const FREE_SCANS_PER_MONTH = 3;
/** Shown on the "no free scans left" card. Plus has no checkout yet, so it says "coming soon". */
export const PLUS = { name: "Pantry Prep Plus", price: "about £1.99 a month", live: false };

export interface FreeScans {
  /** Free photo scans left this month on this phone. */
  left: number;
  /** When they come back, YYYY-MM-DD. */
  resets: string;
}

const thisMonth = (now = new Date()) => now.toISOString().slice(0, 7);

/** The last count the worker gave for this month, or null if none (or a new month has started). */
export function getFreeScans(now = new Date()): FreeScans | null {
  try {
    const v = JSON.parse(store(FREE_STORE) || "null") as (FreeScans & { month: string }) | null;
    if (!v || v.month !== thisMonth(now) || typeof v.left !== "number") return null;
    return { left: v.left, resets: v.resets };
  } catch {
    return null;
  }
}

export function saveFreeScans(f: FreeScans | null, now = new Date()): void {
  store(FREE_STORE, f ? JSON.stringify({ ...f, month: thisMonth(now) }) : "");
}

/** Reads freeLeft/resets from a worker reply, if it sent them. */
function freeFrom(body: any): FreeScans | null {
  if (!body || typeof body.freeLeft !== "number") return null;
  const resets = typeof body.resets === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.resets) ? body.resets : "";
  return { left: Math.max(0, Math.floor(body.freeLeft)), resets };
}

function store(key: string, value?: string): string {
  try {
    if (value === undefined) return localStorage.getItem(key) || "";
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    /* storage blocked */
  }
  return value || "";
}

/** A random id for this browser, so the worker can give each phone its own daily allowance. */
export function deviceId(): string {
  let id = store(DEVICE_STORE);
  if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) {
    id = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    store(DEVICE_STORE, id);
  }
  return id;
}

export const getInviteCode = () => store(INVITE_STORE);
export const setInviteCode = (code: string) => store(INVITE_STORE, code.trim());

export interface HostedResult {
  data: unknown;
  /** Photo scans left today on this phone, if the worker said. */
  remaining: number | null;
  /** Free scans left this month, if the worker has a monthly cap. */
  free: FreeScans | null;
}

export const getTesterCode = () => store(TESTER_STORE);
export const setTesterCode = (code: string) => store(TESTER_STORE, code.trim());

const KNOWN: ScanErrorCode[] = ["code_needed", "bad_code", "daily_limit", "busy", "too_big", "refused", "rate_limited", "bad_tester", "compare_off", "slow_down", "human_check", "monthly_limit"];

/** Cloudflare Turnstile site key, set at build time. Empty means the person check is off. */
export const TURNSTILE_SITE_KEY: string = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) || "";

type Turnstile = {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  execute(id: string): void;
  reset(id: string): void;
};
let turnstileReady: Promise<Turnstile> | null = null;
let widgetId = "";
let pending: ((token: string) => void) | null = null;

function loadTurnstile(): Promise<Turnstile> {
  turnstileReady ??= new Promise<Turnstile>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => {
      const ts = (window as unknown as { turnstile?: Turnstile }).turnstile;
      if (ts) resolve(ts); else reject(new Error("no turnstile"));
    };
    s.onerror = () => { turnstileReady = null; reject(new Error("no turnstile")); };
    document.head.appendChild(s);
  });
  return turnstileReady;
}

/**
 * Gets a fresh Turnstile token: an invisible check that a person, not a script, is scanning.
 * It only shows a tick box in the rare case Cloudflare is unsure. Returns "" when the check
 * is off or cannot load, and the worker then decides (it refuses if it needs a token).
 */
export async function humanToken(): Promise<string> {
  if (!TURNSTILE_SITE_KEY) return "";
  try {
    const ts = await loadTurnstile();
    if (!widgetId) {
      const box = document.createElement("div");
      box.id = "human-check";
      box.style.cssText = "position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:1000";
      document.body.appendChild(box);
      widgetId = ts.render(box, {
        sitekey: TURNSTILE_SITE_KEY,
        execution: "execute",
        appearance: "interaction-only",
        action: "scan",
        callback: (t: string) => { pending?.(t); pending = null; },
        "error-callback": () => { pending?.(""); pending = null; },
        "expired-callback": () => ts.reset(widgetId),
      });
    } else ts.reset(widgetId);
    return await new Promise<string>((resolve) => {
      const timer = setTimeout(() => { pending = null; resolve(""); }, 30_000);
      pending = (t) => { clearTimeout(timer); resolve(t); };
      ts.execute(widgetId);
    });
  } catch {
    return "";
  }
}

/** Posts JSON to the scan worker and returns the reply, or throws a ScanError. */
async function post(path: string, payload: unknown, signal?: AbortSignal): Promise<any> {
  if (!SCAN_URL) throw new ScanError("failed", "Hosted scanning is not set up");
  let res: Response;
  try {
    res = await fetch(`${SCAN_URL}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload), signal });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new ScanError("network", "No connection");
  }
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    /* not JSON */
  }
  const remaining = body && typeof body.remaining === "number" ? body.remaining : null;
  if (path === "/scan") {
    const free = freeFrom(body);
    if (free) saveFreeScans(free);
    else if (res.ok) saveFreeScans(null); // the worker has no monthly cap (any more)
  }
  if (!res.ok) {
    const code = body && typeof body.error === "string" ? body.error : "";
    throw new ScanError(KNOWN.includes(code as ScanErrorCode) ? (code as ScanErrorCode) : "failed", (body && body.message) || `Scan failed (${res.status})`, remaining);
  }
  return body;
}

/** Sends the photos to the Pantry Prep scan worker. */
export async function scanHosted(files: Blob[], signal?: AbortSignal): Promise<HostedResult> {
  const images = await Promise.all(files.slice(0, MAX_PHOTOS).map(toJpegBase64));
  const body = await post("/scan", { device: deviceId(), code: getInviteCode(), images, human: await humanToken() }, signal);
  return { data: body, remaining: typeof body.remaining === "number" ? body.remaining : null, free: freeFrom(body) };
}

export interface CompareRun {
  model: string;
  ok: boolean;
  error?: string;
  food?: unknown[];
  kit?: unknown[];
  seconds?: number;
  usd?: number | null;
}

export interface Tally {
  compares: number;
  votes: number;
  none: number;
  models: { model: string; runs: number; wins: number; avgItems: number; avgSeconds: number; avgUsd: number }[];
}

/** Testers only: one photo through every compare model at once. */
export async function scanCompare(file: Blob, signal?: AbortSignal): Promise<{ results: CompareRun[]; remaining: number | null }> {
  const images = [await toJpegBase64(file)];
  const body = await post("/compare", { device: deviceId(), code: getInviteCode(), tester: getTesterCode(), images, human: await humanToken() }, signal);
  return { results: Array.isArray(body.results) ? body.results : [], remaining: typeof body.remaining === "number" ? body.remaining : null };
}

/** Records which model's list was most accurate ("none" if none were). Returns the new tally. */
export const sendVote = (model: string): Promise<Tally> => post("/vote", { tester: getTesterCode(), model });
export const getTally = (): Promise<Tally> => post("/tally", { tester: getTesterCode() });

/** Short names for the models a compare scan can show. */
export function modelLabel(id: string): string {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d+))?/.exec(id);
  if (!m) return id;
  return `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? "." + m[3] : ""}`;
}

/** US dollars to pence, roughly, for showing costs. */
export const pence = (usd: number) => `${(usd * 79).toFixed(usd * 79 < 1 ? 2 : 1)}p`;

/** Sends the photos to Claude and returns the raw result: { food: [...], kit: [...] }. */
export async function scanWithApiKey(files: Blob[], signal?: AbortSignal): Promise<unknown> {
  const apiKey = getApiKey();
  if (!apiKey) throw new ScanError("no_key", "No API key saved");
  const images = await Promise.all(files.slice(0, MAX_PHOTOS).map(toJpegBase64));
  // Loaded only when a scan runs, so the SDK does not slow the first page load.
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  // The key belongs to the person using the app and is only sent to Anthropic.
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1 });
  try {
    const response = await client.beta.messages.create(
      {
        model: SCAN_MODEL,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "medium", format: { type: "json_schema", schema: SCAN_SCHEMA } },
        messages: [
          {
            role: "user",
            content: [
              ...images.map((data) => ({ type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data } })),
              { type: "text" as const, text: scanPrompt() },
            ],
          },
        ],
      },
      { signal },
    );
    if (response.stop_reason === "refusal") throw new ScanError("refused", "Claude declined to scan these photos");
    const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    return JSON.parse(text);
  } catch (err) {
    if (err instanceof ScanError) throw err;
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) throw new ScanError("bad_key", "API key was not accepted");
    if (err instanceof Anthropic.RateLimitError) throw new ScanError("rate_limited", "Rate limited");
    if (err instanceof Anthropic.APIUserAbortError) throw err;
    if (err instanceof Anthropic.APIConnectionError) throw new ScanError("network", "No connection");
    if (err instanceof SyntaxError) throw new ScanError("failed", "Unexpected reply");
    throw new ScanError("failed", err instanceof Error ? err.message : "Scan failed");
  }
}
