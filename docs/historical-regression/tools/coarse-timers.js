// Simulates Windows' default ~15.6 ms timer granularity (and optional jitter) for flakiness audits.
const orig = global.setTimeout;
const GRAIN = Number(process.env.TIMER_GRAIN || 15.625);
const JITTER = Number(process.env.TIMER_JITTER || 0);
global.setTimeout = function (fn, ms = 0, ...args) {
  const base = ms > 0 ? Math.ceil(ms / GRAIN) * GRAIN : 0;
  return orig(fn, base + Math.random() * JITTER, ...args);
};
