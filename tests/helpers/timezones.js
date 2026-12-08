/**
 * Runs a self-contained function in a child Node.js process with an explicit `TZ`, so
 * time-zone-dependent code can be tested in several zones from one test run, whatever the host
 * zone is.
 *
 * - Cross-platform: the child is `process.execPath` reading its script from stdin (no shell, no
 *   `-e` quoting, no command-line length limit, no machine paths). The inherited environment is
 *   kept, with `TZ` set and `NODE_TEST_CONTEXT` removed, so the child never reports to the
 *   parent's test runner.
 * - Bounded: every child has a timeout (`timeoutMs`).
 * - Fails loudly: an exception in the child, a non-zero exit, a timeout or a missing result
 *   throws an Error naming the zone and the caller's `label`.
 * - Verified: the child reports its resolved zone and its actual UTC offsets at fixed probe
 *   instants, including the 2026 US and EU daylight-saving transitions. They must equal the
 *   explicit table below, so a `TZ` setting that is silently ignored cannot produce a false pass.
 *
 * Generic: no application modules. A child that needs the app's TypeScript sources passes
 * `preload: [repo('tests', 'helpers', 'register.js')]`.
 */
const { spawnSync } = require('node:child_process');

/** Probe instants (UTC ms): mid-winter, mid-summer, and one minute either side of each 2026 DST switch. */
const PROBES = Object.freeze([
  ['2026-01-15 12:00Z winter', Date.UTC(2026, 0, 15, 12, 0)],
  ['2026-07-15 12:00Z summer', Date.UTC(2026, 6, 15, 12, 0)],
  ['2026-03-08 06:59Z before US spring-forward', Date.UTC(2026, 2, 8, 6, 59)],
  ['2026-03-08 07:00Z after US spring-forward', Date.UTC(2026, 2, 8, 7, 0)],
  ['2026-11-01 05:59Z before US fall-back', Date.UTC(2026, 10, 1, 5, 59)],
  ['2026-11-01 06:00Z after US fall-back', Date.UTC(2026, 10, 1, 6, 0)],
  ['2026-03-29 00:59Z before EU spring-forward', Date.UTC(2026, 2, 29, 0, 59)],
  ['2026-03-29 01:00Z after EU spring-forward', Date.UTC(2026, 2, 29, 1, 0)],
  ['2026-10-25 00:59Z before EU fall-back', Date.UTC(2026, 9, 25, 0, 59)],
  ['2026-10-25 01:00Z after EU fall-back', Date.UTC(2026, 9, 25, 1, 0)],
].map(([name, at]) => Object.freeze({ name, at })));

/** Expected offsets in minutes EAST of UTC at each probe, in PROBES order. */
const EXPECTED_OFFSETS = Object.freeze({
  'UTC': [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Pacific/Kiritimati': [840, 840, 840, 840, 840, 840, 840, 840, 840, 840], // UTC+14, no DST
  'Pacific/Pago_Pago': [-660, -660, -660, -660, -660, -660, -660, -660, -660, -660], // UTC−11, no DST
  'Asia/Shanghai': [480, 480, 480, 480, 480, 480, 480, 480, 480, 480], // UTC+8, no DST
  'America/New_York': [-300, -240, -300, -240, -240, -300, -240, -240, -240, -240], // US DST
  'Europe/Berlin': [60, 120, 60, 60, 60, 60, 60, 120, 120, 60], // EU DST
});

/** The six zones of the date matrix: UTC, UTC+14, UTC−11, UTC+8 and two DST zones. */
const TIME_ZONES = Object.freeze(Object.keys(EXPECTED_OFFSETS));

const RESULT_MARK = '<<tz-result>>';
const UTC_ALIASES = ['UTC', 'Etc/UTC', 'Etc/GMT', 'GMT', 'Etc/Universal', 'Etc/Zulu'];

/**
 * Runs `fn(input)` (sync or async, self-contained: it cannot see the caller's variables) in a
 * child process with `TZ=zone`. Returns `{ zone, resolvedZone, offsets, value }`, where `value`
 * is `fn`'s JSON-serialisable result and `offsets` lists `{ name, at, minutes }` per probe.
 */
function runInTimeZone(zone, fn, { input = null, preload = [], timeoutMs = 20000, label = 'runInTimeZone' } = {}) {
  const where = `[${label}] [TZ=${zone}]`;
  const expected = EXPECTED_OFFSETS[zone];
  if (!expected) throw new Error(`${where} unsupported zone; add its expected offsets to tests/helpers/timezones.js`);
  if (typeof fn !== 'function') throw new TypeError(`${where} fn must be a function`);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1) throw new Error(`${where} timeoutMs must be a positive integer`);

  const script = [
    ...preload.map((file) => `require(${JSON.stringify(file)});`),
    `const probes = ${JSON.stringify(PROBES.map((p) => p.at))};`,
    `(async () => {`,
    `  const value = await (${fn.toString()})(${JSON.stringify(input)});`,
    `  const report = {`,
    `    resolvedZone: Intl.DateTimeFormat().resolvedOptions().timeZone,`,
    `    offsets: probes.map((at) => -new Date(at).getTimezoneOffset()),`,
    `    value: value === undefined ? null : value,`,
    `  };`,
    `  process.stdout.write('\\n' + ${JSON.stringify(RESULT_MARK)} + JSON.stringify(report) + '\\n');`,
    `})().catch((e) => { process.stderr.write(String((e && e.stack) || e)); process.exitCode = 1; });`,
  ].join('\n');

  const env = { ...process.env, TZ: zone };
  delete env.NODE_TEST_CONTEXT;
  const child = spawnSync(process.execPath, ['-'], {
    input: script, env, encoding: 'utf8', timeout: timeoutMs, windowsHide: true, maxBuffer: 64 * 1024 * 1024,
  });

  if (child.error) {
    const why = child.error.code === 'ETIMEDOUT' ? `timed out after ${timeoutMs} ms` : child.error.message;
    throw new Error(`${where} child process failed: ${why}`);
  }
  if (child.signal) throw new Error(`${where} child process was killed (${child.signal})`);
  if (child.status !== 0) {
    throw new Error(`${where} child process exited with ${child.status}:\n${(child.stderr || '').trim()}`);
  }
  const at = (child.stdout || '').lastIndexOf(RESULT_MARK);
  if (at < 0) throw new Error(`${where} child process produced no result:\n${(child.stderr || '').trim()}`);
  const report = JSON.parse(child.stdout.slice(at + RESULT_MARK.length));

  const zoneOk = report.resolvedZone === zone || (zone === 'UTC' && UTC_ALIASES.includes(report.resolvedZone));
  if (!zoneOk) throw new Error(`${where} TZ was not applied: the child resolved ${report.resolvedZone}`);
  const offsets = PROBES.map((p, i) => ({ name: p.name, at: p.at, minutes: report.offsets[i] }));
  const wrong = offsets.filter((o, i) => o.minutes !== expected[i]);
  if (wrong.length) {
    const list = wrong.map((o) => `${o.name}: ${o.minutes} min (expected ${expected[offsets.indexOf(o)]})`).join('; ');
    throw new Error(`${where} unexpected UTC offsets, so the time-zone data is missing or TZ was ignored: ${list}`);
  }
  return { zone, resolvedZone: report.resolvedZone, offsets, value: report.value };
}

/** `YYYY-MM-DD` of an instant in `zone`, computed independently of the app with Intl. */
function zonedDateKey(at, zone) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(at));
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

module.exports = { TIME_ZONES, PROBES, EXPECTED_OFFSETS, runInTimeZone, zonedDateKey };
