import { describe, expect, it } from "vitest";
import {
  allowedOrigin, burstKey, codeMatches, compareModels, costUsd, decideTake, deviceAllowance, jpegSize, MAX_IMAGE_CHARS,
  parseScanRequest, spendUsd, underSpendCaps, type Limit,
} from "./rules";

/** The start of a real JPEG: SOI, a JFIF APP0 block, then a baseline frame header of w x h. */
function jpegOf(w: number, h: number, frame = 0xc0): string {
  const bytes = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, frame, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01, 0xff, 0xda];
  return btoa(String.fromCharCode(...bytes));
}
const jpeg = jpegOf(1400, 1050);

describe("scan worker rules", () => {
  it("accepts a good request and rejects bad ones", () => {
    expect(parseScanRequest({ device: "abcd-1234", images: [jpeg], code: " Beta ", human: "tok" }, 3)).toEqual({ device: "abcd-1234", code: "Beta", images: [jpeg], human: "tok" });
    expect(parseScanRequest({ device: "x", images: [jpeg] }, 3)).toMatchObject({ status: 400 });
    expect(parseScanRequest({ device: "abcd-1234", images: [] }, 3)).toMatchObject({ status: 400 });
    expect(parseScanRequest({ device: "abcd-1234", images: ["iVBOR"] }, 3)).toMatchObject({ message: "Photos must be JPEG" });
    expect(parseScanRequest({ device: "abcd-1234", images: [jpeg, jpeg, jpeg, jpeg] }, 3)).toMatchObject({ error: "too_big" });
    expect(parseScanRequest(null, 3)).toMatchObject({ status: 400 });
  });

  it("refuses photos that did not come from the app", () => {
    expect(jpegSize(jpeg)).toEqual({ width: 1400, height: 1050 });
    expect(jpegSize(jpegOf(800, 600, 0xc2))).toEqual({ width: 800, height: 600 }); // progressive
    expect(jpegSize("/9j/4AAQSkZJRg")).toBeNull(); // starts like a JPEG but has no frame
    expect(jpegSize("not base64!!")).toBeNull();
    const ok = { device: "abcd-1234" };
    expect(parseScanRequest({ ...ok, images: ["/9j/4AAQSkZJRg"] }, 3)).toMatchObject({ message: "Photos must be JPEG" });
    expect(parseScanRequest({ ...ok, images: [jpegOf(4000, 3000)] }, 3)).toMatchObject({ error: "too_big", status: 413 });
    expect(parseScanRequest({ ...ok, images: [jpeg + "A".repeat(MAX_IMAGE_CHARS)] }, 3)).toMatchObject({ error: "too_big" });
  });

  it("has burst windows, spending caps and a paid-tier allowance", () => {
    expect(burstKey(new Date("2026-11-30T10:09:59Z"))).toBe(burstKey(new Date("2026-11-30T10:00:00Z")));
    expect(burstKey(new Date("2026-11-30T10:10:00Z"))).not.toBe(burstKey(new Date("2026-11-30T10:09:59Z")));
    expect(burstKey(new Date("2026-12-01T10:00:00Z"))).not.toBe(burstKey(new Date("2026-11-30T10:00:00Z")));
    const caps = { day: 3, month: 25 };
    expect(underSpendCaps({ day: 2.99, month: 10 }, caps)).toBe(true);
    expect(underSpendCaps({ day: 3, month: 10 }, caps)).toBe(false);
    expect(underSpendCaps({ day: 0.5, month: 25 }, caps)).toBe(false);
    expect(underSpendCaps({ day: 99, month: 99 }, { day: 0, month: 0 })).toBe(true);
    expect(spendUsd("claude-haiku-5-5", 1e6, 0)).toBeCloseTo(0.1);
    expect(spendUsd("claude-mystery-9", 1e6, 0)).toBeCloseTo(8); // priced like the dearest model
    expect(deviceAllowance("free", 12, 60)).toBe(12);
    expect(deviceAllowance("plus", 12, 60)).toBe(60);
  });

  it("only lets listed sites call it", () => {
    const list = "https://eddie23c.github.io, http://localhost:5173";
    expect(allowedOrigin("https://eddie23c.github.io", list)).toBe("https://eddie23c.github.io");
    expect(allowedOrigin("https://evil.example", list)).toBeNull();
    expect(allowedOrigin(null, list)).toBeNull();
  });

  it("matches invite codes without caring about case or spaces", () => {
    expect(codeMatches(" pantry ", "PANTRY")).toBe(true);
    expect(codeMatches("pantr", "pantry")).toBe(false);
  });

  it("stops at whichever daily limit runs out first", () => {
    const limits: Limit[] = [
      { key: "device:a", max: 12, error: "daily_limit" },
      { key: "ip:1", max: 36, error: "daily_limit" },
      { key: "total", max: 300, error: "busy" },
    ];
    expect(decideTake({}, limits, 3)).toEqual({ ok: true, remaining: 9 });
    expect(decideTake({ "device:a": 10 }, limits, 3)).toEqual({ ok: false, error: "daily_limit", remaining: 2 });
    expect(decideTake({ total: 299 }, limits, 2)).toEqual({ ok: false, error: "busy", remaining: 12 });
  });
});

describe("compare scans", () => {
  it("prices a scan per model", () => {
    expect(costUsd("claude-haiku-5-5", 3300, 3000)).toBeCloseTo(0.00183, 5);
    expect(costUsd("claude-opus-5-5", 1_000_000, 0)).toBe(4);
    expect(costUsd("mystery", 1, 1)).toBeNull();
  });
  it("reads the model list safely", () => {
    expect(compareModels(undefined)).toEqual(["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"]);
    expect(compareModels("claude-haiku-5-5, claude-haiku-5-5, bad model, claude-fable-5-2")).toEqual(["claude-haiku-5-5", "claude-fable-5-2"]);
  });
});
