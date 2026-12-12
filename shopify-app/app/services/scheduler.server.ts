// Runs a job on a fixed interval inside the server process. The evaluation uses it, so guardrails
// act even when no merchant opens the app and no external cron is configured.
// One run at a time per process. Runs in other processes are harmless (see lock.server.ts).

type Log = Pick<Console, "info" | "error">;

/** SOLEN_EVALUATE_EVERY_MINUTES: 60 by default in production, off elsewhere, 0 turns it off, 5 minimum. */
export function evaluationEveryMinutes(env: Record<string, string | undefined> = process.env): number {
  const raw = env.SOLEN_EVALUATE_EVERY_MINUTES?.trim();
  if (!raw) return env.NODE_ENV === "production" ? 60 : 0;
  const minutes = Number(raw);
  if (!Number.isFinite(minutes) || minutes <= 0) return 0;
  return Math.max(5, Math.round(minutes));
}

export interface Scheduled {
  stop(): void;
  /** Runs the job now, or returns the run in progress. */
  runNow(): Promise<void>;
}

export function schedule(job: () => Promise<void>, everyMinutes: number, opts: { firstDelayMs?: number; log?: Log } = {}): Scheduled | null {
  if (!(everyMinutes > 0)) return null;
  const log = opts.log ?? console;
  let running: Promise<void> | null = null;
  const runNow = () => {
    running ??= Promise.resolve()
      .then(job)
      .catch((err) => log.error("[solen] scheduled job failed", err))
      .finally(() => {
        running = null;
      });
    return running;
  };
  // First run shortly after boot, not during it; then every interval.
  const first = setTimeout(runNow, opts.firstDelayMs ?? 60_000);
  const every = setInterval(runNow, everyMinutes * 60_000);
  first.unref?.();
  every.unref?.();
  return {
    stop() {
      clearTimeout(first);
      clearInterval(every);
    },
    runNow,
  };
}

const registry = globalThis as typeof globalThis & { __solenScheduled?: Map<string, Scheduled | null> };

/** Starts a named job once per process (module reloads in development do not stack timers). */
export function scheduleOnce(name: string, everyMinutes: number, job: () => Promise<void>, opts: { firstDelayMs?: number; log?: Log } = {}): Scheduled | null {
  const jobs = (registry.__solenScheduled ??= new Map());
  if (jobs.has(name)) return jobs.get(name) ?? null;
  const scheduled = schedule(job, everyMinutes, opts);
  jobs.set(name, scheduled);
  if (scheduled) (opts.log ?? console).info(`[solen] scheduler: ${name} every ${everyMinutes} min`);
  return scheduled;
}
