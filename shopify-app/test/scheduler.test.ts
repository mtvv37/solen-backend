import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jobLogLine } from "../app/services/jobs.server";
import { evaluationEveryMinutes, schedule, scheduleOnce } from "../app/services/scheduler.server";

const MIN = 60_000;
const quiet = { info: vi.fn(), error: vi.fn() };

describe("built-in scheduler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    quiet.info.mockClear();
    quiet.error.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("reads the interval: hourly in production, off elsewhere, 5 minutes minimum", () => {
    expect(evaluationEveryMinutes({ NODE_ENV: "production" })).toBe(60);
    expect(evaluationEveryMinutes({ NODE_ENV: "development" })).toBe(0);
    expect(evaluationEveryMinutes({ NODE_ENV: "test" })).toBe(0);
    expect(evaluationEveryMinutes({ NODE_ENV: "production", SOLEN_EVALUATE_EVERY_MINUTES: " 15 " })).toBe(15);
    expect(evaluationEveryMinutes({ NODE_ENV: "production", SOLEN_EVALUATE_EVERY_MINUTES: "0" })).toBe(0);
    expect(evaluationEveryMinutes({ NODE_ENV: "production", SOLEN_EVALUATE_EVERY_MINUTES: "hourly" })).toBe(0);
    expect(evaluationEveryMinutes({ NODE_ENV: "development", SOLEN_EVALUATE_EVERY_MINUTES: "2" })).toBe(5);
  });

  it("runs after boot, then every interval, never twice at once, and survives errors", async () => {
    let calls = 0;
    let release: () => void = () => {};
    const job = vi.fn(async () => {
      calls += 1;
      if (calls === 1) await new Promise<void>((r) => (release = r)); // the first run is slow
      if (calls === 2) throw new Error("boom");
    });
    const s = schedule(job, 60, { firstDelayMs: MIN, log: quiet })!;
    await vi.advanceTimersByTimeAsync(MIN - 1);
    expect(job).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(job).toHaveBeenCalledTimes(1);
    // The interval fires while the first run is still going: no second run in parallel.
    await vi.advanceTimersByTimeAsync(60 * MIN);
    expect(job).toHaveBeenCalledTimes(1);
    release();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(60 * MIN);
    expect(job).toHaveBeenCalledTimes(2);
    expect(quiet.error).toHaveBeenCalledTimes(1); // "boom" is logged, the schedule goes on
    await vi.advanceTimersByTimeAsync(60 * MIN);
    expect(job).toHaveBeenCalledTimes(3);
    s.stop();
    await vi.advanceTimersByTimeAsync(5 * 60 * MIN);
    expect(job).toHaveBeenCalledTimes(3);
  });

  it("stays off at 0 and starts a named job once per process", async () => {
    expect(schedule(async () => {}, 0)).toBeNull();
    const job = vi.fn(async () => {});
    const first = scheduleOnce("test-job", 30, job, { firstDelayMs: 1000, log: quiet });
    const again = scheduleOnce("test-job", 30, job, { firstDelayMs: 1000, log: quiet });
    expect(again).toBe(first);
    expect(quiet.info).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(job).toHaveBeenCalledTimes(1);
    first!.stop();
  });

  it("logs a line only when the evaluation did something", () => {
    const purged = { visitorDays: 0, productDays: 0, allocations: 0 };
    expect(jobLogLine({ evaluated: 2, reports: [{ shopId: "a", actions: [], published: null }], purged })).toBeNull();
    expect(
      jobLogLine({
        evaluated: 2,
        reports: [
          { shopId: "a", actions: ["winner:x1"], published: true },
          { shopId: "b", error: "no session" },
        ],
        purged: { ...purged, visitorDays: 3 },
      }),
    ).toBe("[solen] evaluation: 2 shop(s); actions winner:x1; errors b: no session; purged 3 row(s)");
  });
});
