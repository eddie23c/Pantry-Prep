// Pantry Prep scan worker (Cloudflare Workers, free plan).
// The app posts shrunk JPEG photos here. The worker checks the site, the optional invite
// code and the daily limits, then asks Claude what food is in the photos and returns the list.
// It holds the only copy of the Anthropic key, and it does not store the photos.
//
// Testers (anyone with TESTER_CODE) can also run a compare scan: one photo through several
// models side by side (COMPARE_MODELS), pick the most accurate list, and see a running tally.
import Anthropic from "@anthropic-ai/sdk";
import { SCAN_SCHEMA, scanPrompt } from "../../src/scanPrompt";
import {
  allowedOrigin, burstKey, codeMatches, compareModels, costUsd, dayKey, decideTake, deviceAllowance, maxBodyChars, monthKey,
  monthlyAllowance, monthlyLimits, nextMonthStart, parseScanRequest, spendUsd, underSpendCaps, type Limit, type Plan,
} from "./rules";

export interface Env {
  ANTHROPIC_API_KEY: string;
  /** Only for local testing against a mock. */
  ANTHROPIC_BASE_URL?: string;
  ACCESS_CODE?: string;
  ALLOWED_ORIGINS: string;
  SCAN_MODEL: string;
  SCAN_EFFORT: string;
  PHOTOS_PER_SCAN: string;
  DEVICE_DAILY_PHOTOS: string;
  IP_DAILY_PHOTOS: string;
  TOTAL_DAILY_PHOTOS: string;
  /** Turns on compare scans for people who know it. Unset = compare scans off. */
  TESTER_CODE?: string;
  COMPARE_MODELS?: string;
  TESTER_DAILY_COMPARES?: string;
  TOTAL_DAILY_COMPARES?: string;
  /** Photos one internet address may send in any BURST_MINUTES window. */
  IP_BURST_PHOTOS?: string;
  BURST_MINUTES?: string;
  /** Spending guard in US dollars: no Claude calls once today's or this month's scans cost this much. */
  DAILY_SPEND_USD?: string;
  MONTHLY_SPEND_USD?: string;
  /** Daily photos for a paid phone, once a paid tier exists (see deviceAllowance). */
  PLUS_DAILY_PHOTOS?: string;
  /** Free photo scans per phone per calendar month (UTC). 0 = no monthly cap. */
  FREE_MONTHLY_SCANS?: string;
  /** Monthly scans one internet address may use across all its phones (stops id resets). 0 = no address cap. */
  IP_MONTHLY_SCANS?: string;
  /** Monthly scans for a paid phone, once a paid tier exists. 0 = no monthly cap for paid phones. */
  PLUS_MONTHLY_SCANS?: string;
  /** Cloudflare Turnstile secret. Set = every scan must pass the invisible "are you a person" check. */
  TURNSTILE_SECRET?: string;
  QUOTA: DurableObjectNamespace;
}

const PROMPT = scanPrompt();
const int = (v: string | undefined, d: number) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.floor(Number(v)) : d);

function json(body: unknown, status: number, origin: string | null): Response {
  const headers: Record<string, string> = { "content-type": "application/json", "cache-control": "no-store" };
  if (origin) Object.assign(headers, { "access-control-allow-origin": origin, vary: "Origin" });
  return new Response(JSON.stringify(body), { status, headers });
}

/**
 * Asks a Quota instance to take (or give back) from its allowances. "daily" counts photos and
 * resets each UTC day; "monthly" counts scans and resets on the 1st of each UTC month.
 */
async function quota(env: Env, op: "take" | "give", limits: Limit[], n: number, instance: "daily" | "monthly" = "daily"): Promise<{ ok: boolean; error?: string; remaining: number }> {
  const stub = env.QUOTA.get(env.QUOTA.idFromName(instance));
  const now = new Date();
  const period = instance === "monthly" ? monthKey(now) : dayKey(now);
  const res = await stub.fetch("https://quota/" + op, { method: "POST", body: JSON.stringify({ day: period, limits, n }) });
  return res.json();
}

/** Today's and this month's spend on Claude, in US dollars, kept in the "spend" instance. */
async function spend(env: Env, op: "get" | "add", usd = 0): Promise<{ day: number; month: number }> {
  const stub = env.QUOTA.get(env.QUOTA.idFromName("spend"));
  const now = new Date();
  const res = await stub.fetch("https://quota/spend-" + op, { method: "POST", body: JSON.stringify({ day: dayKey(now), month: monthKey(now), usd }) });
  return res.json();
}

const money = (v: string | undefined, d: number) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d);

/** True if the spending caps leave room for another Claude call. */
async function canSpend(env: Env): Promise<boolean> {
  const spent = await spend(env, "get");
  return underSpendCaps(spent, { day: money(env.DAILY_SPEND_USD, 3), month: money(env.MONTHLY_SPEND_USD, 25) });
}

/**
 * Checks the Turnstile token with Cloudflare. Skipped (passes) when no secret is set, so the
 * worker still runs before Eddie has made the Turnstile keys.
 */
async function isHuman(env: Env, token: string, ip: string): Promise<boolean> {
  if (!env.TURNSTILE_SECRET) return true;
  if (!token) return false;
  try {
    const form = new FormData();
    form.append("secret", env.TURNSTILE_SECRET);
    form.append("response", token);
    if (ip !== "unknown") form.append("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
    const out = (await res.json()) as { success?: boolean };
    return out.success === true;
  } catch {
    return false;
  }
}

const HUMAN_FAIL = { error: "human_check", message: "Could not check this is a person. Try again." };
const BUSY = { error: "busy", message: "Photo scanning is full for today" };

async function votes(env: Env, op: "record" | "vote" | "tally", body: unknown): Promise<any> {
  const stub = env.QUOTA.get(env.QUOTA.idFromName("votes"));
  const res = await stub.fetch("https://quota/" + op, { method: "POST", body: JSON.stringify(body) });
  return res.json();
}

const effortOf = (env: Env) => (["low", "medium", "high"].includes(env.SCAN_EFFORT) ? env.SCAN_EFFORT : "medium") as "low" | "medium" | "high";

/** One Claude call. `fallback` lets a declined request run on another model (not used when comparing). */
async function scanOnce(env: Env, client: Anthropic, model: string, effort: "low" | "medium" | "high", images: string[], fallback: boolean) {
  const started = Date.now();
  const response = await client.beta.messages.create({
    model,
    max_tokens: 12000,
    ...(fallback && !model.startsWith("claude-haiku") ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    output_config: { effort, format: { type: "json_schema", schema: SCAN_SCHEMA } },
    messages: [
      {
        role: "user",
        content: [
          ...images.map((data) => ({ type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data } })),
          { type: "text" as const, text: PROMPT },
        ],
      },
    ],
  });
  const seconds = (Date.now() - started) / 1000;
  const { input_tokens: input, output_tokens: output } = response.usage;
  // One log line per call, visible in the Cloudflare dashboard, for the real cost per scan.
  console.log(JSON.stringify({ scan: { photos: images.length, model: response.model, stop: response.stop_reason, input, output, seconds } }));
  await spend(env, "add", spendUsd(response.model, input, output));
  if (response.stop_reason === "refusal") return { refused: true as const, model: response.model, seconds, input, output };
  const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const data = JSON.parse(text) as { food: unknown[]; kit: unknown[] };
  return { refused: false as const, model: response.model, seconds, input, output, food: data.food, kit: data.kit };
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const origin = allowedOrigin(req.headers.get("origin"), env.ALLOWED_ORIGINS);

    if (req.method === "OPTIONS") {
      if (!origin) return new Response(null, { status: 403 });
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": origin,
          "access-control-allow-methods": "POST, OPTIONS",
          "access-control-allow-headers": "content-type",
          "access-control-max-age": "86400",
          vary: "Origin",
        },
      });
    }
    if (url.pathname === "/" && req.method === "GET") return json({ ok: true, service: "pantry-prep-scan" }, 200, origin);
    const routes = ["/scan", "/compare", "/vote", "/tally"];
    if (!routes.includes(url.pathname) || req.method !== "POST") return json({ error: "not_found" }, 404, origin);
    if (!origin) return json({ error: "forbidden", message: "This site may not use the scanner" }, 403, null);
    if (!env.ANTHROPIC_API_KEY) return json({ error: "failed", message: "Scanner not set up yet" }, 503, origin);

    // Refuse oversized uploads before reading them: the most photos any route takes, plus JSON.
    const limit = maxBodyChars(Math.max(int(env.PHOTOS_PER_SCAN, 3), 1));
    if (Number(req.headers.get("content-length") || 0) > limit) return json({ error: "too_big", message: "Upload too large" }, 413, origin);
    let body: unknown;
    try {
      const text = await req.text();
      if (text.length > limit) return json({ error: "too_big", message: "Upload too large" }, 413, origin);
      body = JSON.parse(text);
    } catch {
      return json({ error: "bad_request", message: "Expected JSON" }, 400, origin);
    }
    const ip = req.headers.get("cf-connecting-ip") || "unknown";
    if (url.pathname !== "/scan") return tester(url.pathname, body as Record<string, unknown>, env, origin, ip);
    const parsed = parseScanRequest(body, int(env.PHOTOS_PER_SCAN, 3));
    if ("error" in parsed) return json({ error: parsed.error, message: parsed.message }, parsed.status, origin);

    if (env.ACCESS_CODE) {
      if (!parsed.code) return json({ error: "code_needed", message: "Enter your invite code" }, 401, origin);
      if (!codeMatches(parsed.code, env.ACCESS_CODE)) return json({ error: "bad_code", message: "That invite code is not right" }, 401, origin);
    }

    if (!(await isHuman(env, parsed.human, ip))) return json(HUMAN_FAIL, 403, origin);
    if (!(await canSpend(env))) return json(BUSY, 429, origin);

    // Paid tier hook: every phone is "free" until a paid plan exists.
    const plan: Plan = "free";
    const deviceMax = deviceAllowance(plan, int(env.DEVICE_DAILY_PHOTOS, 12), int(env.PLUS_DAILY_PHOTOS, 60));
    // Monthly free scans first: one scan however many photos it has.
    const monthly = monthlyLimits(
      parsed.device, ip,
      monthlyAllowance(plan, int(env.FREE_MONTHLY_SCANS, 3), int(env.PLUS_MONTHLY_SCANS, 0)),
      int(env.IP_MONTHLY_SCANS, 20),
    );
    const resets = nextMonthStart(new Date());
    let freeLeft: number | null = null;
    if (monthly.length) {
      const m = await quota(env, "take", monthly, 1, "monthly");
      if (!m.ok) {
        return json({ error: "monthly_limit", message: "No free photo scans left this month", freeLeft: 0, resets }, 429, origin);
      }
      freeLeft = m.remaining;
    }
    const giveMonthly = () => (monthly.length ? quota(env, "give", monthly, 1, "monthly") : Promise.resolve(null));
    const withMonthly = (r: number) => (freeLeft === null ? {} : { freeLeft: r, resets });

    const limits: Limit[] = [
      { key: `device:${parsed.device}`, max: deviceMax, error: "daily_limit" },
      { key: `ip:${ip}`, max: int(env.IP_DAILY_PHOTOS, 36), error: "daily_limit" },
      { key: `burst:${ip}:${burstKey(new Date(), int(env.BURST_MINUTES, 10) || 10)}`, max: int(env.IP_BURST_PHOTOS, 9), error: "slow_down" },
      { key: "total", max: int(env.TOTAL_DAILY_PHOTOS, 300), error: "busy" },
    ];
    const n = parsed.images.length;
    const taken = await quota(env, "take", limits, n);
    if (!taken.ok) {
      await giveMonthly();
      const message = taken.error === "busy" ? BUSY.message : taken.error === "slow_down" ? "Too many scans in a few minutes" : "No photo scans left today on this phone";
      return json({ error: taken.error, message, remaining: taken.remaining, ...withMonthly((freeLeft ?? 0) + 1) }, 429, origin);
    }

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined, maxRetries: 1 });
    try {
      const r = await scanOnce(env, client, env.SCAN_MODEL || "claude-haiku-5-5", effortOf(env), parsed.images, true);
      if (r.refused) {
        await Promise.all([quota(env, "give", limits, n), giveMonthly()]);
        return json({ error: "refused", message: "Claude could not scan these photos", remaining: taken.remaining + n, ...withMonthly((freeLeft ?? 0) + 1) }, 422, origin);
      }
      return json({ food: r.food, kit: r.kit, remaining: taken.remaining, ...withMonthly(freeLeft ?? 0) }, 200, origin);
    } catch (err) {
      // A scan that did not finish does not use up a free scan.
      await Promise.all([quota(env, "give", limits, n), giveMonthly()]);
      const back = withMonthly((freeLeft ?? 0) + 1);
      if (err instanceof Anthropic.RateLimitError) return json({ error: "rate_limited", message: "Too many scans just now", remaining: taken.remaining + n, ...back }, 429, origin);
      logError(err);
      return json({ error: "failed", message: "The scan did not finish", remaining: taken.remaining + n, ...back }, 502, origin);
    }
  },
};

function logError(err: unknown) {
  if (err instanceof Anthropic.APIError) console.log(JSON.stringify({ scanError: { status: err.status, message: err.message } }));
  else console.log(JSON.stringify({ scanError: { message: err instanceof Error ? err.message : String(err) } }));
}

/** Compare scans, votes and the tally. Only for people with the tester code. */
async function tester(path: string, b: Record<string, unknown>, env: Env, origin: string, ip: string): Promise<Response> {
  if (!env.TESTER_CODE) return json({ error: "compare_off", message: "Model comparison is not turned on" }, 403, origin);
  if (typeof b.tester !== "string" || !codeMatches(b.tester, env.TESTER_CODE)) return json({ error: "bad_tester", message: "That tester code is not right" }, 401, origin);
  const models = compareModels(env.COMPARE_MODELS);

  if (path === "/tally") return json(await votes(env, "tally", { models }), 200, origin);
  if (path === "/vote") {
    const pick = typeof b.model === "string" ? b.model : "";
    if (pick !== "none" && !models.includes(pick)) return json({ error: "bad_request", message: "Unknown model" }, 400, origin);
    return json(await votes(env, "vote", { model: pick, models }), 200, origin);
  }

  // /compare: one photo through every model at once.
  const parsed = parseScanRequest(b, 1);
  if ("error" in parsed) return json({ error: parsed.error, message: parsed.error === "too_big" ? "Compare one photo at a time" : parsed.message }, parsed.status, origin);
  if (!(await isHuman(env, parsed.human, ip))) return json(HUMAN_FAIL, 403, origin);
  if (!(await canSpend(env))) return json(BUSY, 429, origin);
  const limits: Limit[] = [
    { key: `compare:${parsed.device}`, max: int(env.TESTER_DAILY_COMPARES, 20), error: "daily_limit" },
    { key: "compare-total", max: int(env.TOTAL_DAILY_COMPARES, 40), error: "busy" },
  ];
  const taken = await quota(env, "take", limits, 1);
  if (!taken.ok) return json({ error: taken.error, message: "No compare scans left today", remaining: taken.remaining }, 429, origin);

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined, maxRetries: 1 });
  const settled = await Promise.allSettled(models.map((m) => scanOnce(env, client, m, effortOf(env), parsed.images, false)));
  const results = settled.map((s, i) => {
    const model = models[i];
    if (s.status === "rejected") { logError(s.reason); return { model, ok: false, error: "failed" }; }
    const r = s.value;
    const usd = costUsd(model, r.input, r.output);
    if (r.refused) return { model, ok: false, error: "refused", seconds: r.seconds, usd };
    return { model, ok: true, food: r.food, kit: r.kit, seconds: r.seconds, input: r.input, output: r.output, usd };
  });
  if (!results.some((r) => r.ok)) await quota(env, "give", limits, 1);
  await votes(env, "record", {
    runs: results.filter((r) => r.ok).map((r) => ({
      model: r.model,
      items: ((r.food as { count?: number }[]) || []).reduce((t, f) => t + (Number(f.count) || 0), 0),
      seconds: r.seconds || 0,
      usd: r.usd || 0,
    })),
  });
  return json({ results, remaining: taken.remaining }, 200, origin);
}

/**
 * Today's photo counts for every device, IP and the whole service. One instance ("daily")
 * handles every request, which is plenty for a beta. Yesterday's counts are wiped at the
 * first request of a new day (UTC). The "monthly" instance works the same way with the month
 * as its period, counting free scans per phone and per address.
 */
export class Quota {
  constructor(private state: DurableObjectState) {}

  async fetch(req: Request): Promise<Response> {
    const op = new URL(req.url).pathname.slice(1);
    const storage = this.state.storage;
    if (op === "record" || op === "vote" || op === "tally") return this.votes(op, await req.json());
    if (op === "spend-get" || op === "spend-add") return this.spend(op, await req.json());
    const { day, limits, n } = (await req.json()) as { day: string; limits: Limit[]; n: number };
    if ((await storage.get<string>("day")) !== day) {
      await storage.deleteAll();
      await storage.put("day", day);
    }
    const keys = limits.map((l) => l.key);
    const stored = await storage.get<number>(keys);
    const counts: Record<string, number> = {};
    for (const k of keys) counts[k] = stored.get(k) || 0;

    if (op === "give") {
      const next: Record<string, number> = {};
      for (const k of keys) next[k] = Math.max(0, counts[k] - n);
      await storage.put(next);
      return Response.json({ ok: true, remaining: 0 });
    }
    const result = decideTake(counts, limits, n);
    if (result.ok) {
      const next: Record<string, number> = {};
      for (const k of keys) next[k] = counts[k] + n;
      await storage.put(next);
    }
    return Response.json(result);
  }

  /**
   * The "spend" instance: what Claude calls have cost, in US dollars, per day and per month.
   * A few numbers a month, kept so the caps hold across restarts.
   */
  private async spend(op: string, body: { day: string; month: string; usd: number }): Promise<Response> {
    const storage = this.state.storage;
    const dayK = `day:${body.day}`;
    const monthK = `month:${body.month}`;
    const got = await storage.get<number>([dayK, monthK]);
    let day = got.get(dayK) || 0;
    let month = got.get(monthK) || 0;
    const usd = Number(body.usd);
    if (op === "spend-add" && Number.isFinite(usd) && usd > 0) {
      day += usd;
      month += usd;
      await storage.put({ [dayK]: day, [monthK]: month });
    }
    return Response.json({ day, month });
  }

  /**
   * The "votes" instance: running totals per model across every compare scan, kept until
   * Eddie wipes them (delete and redeploy the worker, or rename the instance).
   */
  private async votes(op: string, body: any): Promise<Response> {
    const storage = this.state.storage;
    const bump = async (key: string, by: number) => storage.put(key, ((await storage.get<number>(key)) || 0) + by);
    if (op === "record") {
      for (const r of body.runs as { model: string; items: number; seconds: number; usd: number }[]) {
        await bump(`runs:${r.model}`, 1);
        await bump(`items:${r.model}`, r.items);
        await bump(`seconds:${r.model}`, r.seconds);
        await bump(`usd:${r.model}`, r.usd);
      }
      await bump("compares", 1);
      return Response.json({ ok: true });
    }
    if (op === "vote") {
      await bump(`wins:${body.model}`, 1);
      await bump("votes", 1);
    }
    const models = body.models as string[];
    const get = async (k: string) => (await storage.get<number>(k)) || 0;
    const rows = [];
    for (const m of models) {
      const runs = await get(`runs:${m}`);
      rows.push({
        model: m, runs, wins: await get(`wins:${m}`),
        avgItems: runs ? (await get(`items:${m}`)) / runs : 0,
        avgSeconds: runs ? (await get(`seconds:${m}`)) / runs : 0,
        avgUsd: runs ? (await get(`usd:${m}`)) / runs : 0,
      });
    }
    return Response.json({ compares: await get("compares"), votes: await get("votes"), none: await get("wins:none"), models: rows });
  }
}
