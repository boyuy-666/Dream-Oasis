#!/usr/bin/env node
/**
 * Unified test runner behind the npm test commands. Development only: not part of the app.
 *
 *   node tools/run-tests.cjs [--strict] <category>
 *   categories: all | voice | i18n | dreams | storage | helpers | tools
 *
 * It discovers the category's test files itself, refuses an empty or missing selection, then
 * runs Node's built-in test runner (`node --test`) on exactly those files and exits with its
 * status. Why not just `node --test "<glob>"`: Node exits 0 with "tests 0" when a glob matches
 * nothing, so a missing test directory would look like a pass.
 *
 * - `all`: every `*.test.js` under tests/, recursively (new directories are picked up
 *   automatically). Every registered category must also contain at least one test file.
 * - a category: the `*.test.js` files directly in tests/<category>/.
 * - Symbolic links: tests/ and a selected category directory must be real directories (a link is
 *   refused); nested links, to files or directories, are skipped.
 * - `--strict` (used by `npm run check`): additionally collects Node's structured test events
 *   (tools/strict-reporter.cjs, into a new temporary directory per run, removed afterwards) and
 *   fails if any test failed, was cancelled, skipped or todo, if a suite was skipped or todo, if a
 *   selected file reported no tests of its own, or if the results are missing, invalid or
 *   inconsistent (see validateStrictResults). A non-zero status of the test process always wins.
 *   Needs Node.js 22.10.0 or later (test:summary events); older versions fail the strict check.
 * - Exit codes: 0 all tests passed · non-zero any test failed (Node's status) · 2 usage or
 *   discovery error · 1 the test process could not start or ended abnormally, or a strict check
 *   failed.
 *
 * No shell is involved. Node is started via process.execPath with explicit arguments, from the
 * repository root derived from this file's location, whatever the caller's working directory.
 */
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(path.dirname(module.filename), '..');
const TESTS_DIR = 'tests';
/** Registered categories: category name → directory under tests/. */
const CATEGORIES = Object.freeze({
  voice: 'voice',
  i18n: 'i18n',
  dreams: 'dreams',
  storage: 'storage',
  helpers: 'helpers',
  tools: 'tools',
});
const TEST_FILE = /\.test\.js$/;
/** `node --test` reads its arguments as glob patterns, so a path with these characters could match other files. */
const GLOB_CHARS = /[*?[\]{}()!]/;
const STRICT_REPORTER = './tools/strict-reporter.cjs'; // resolved by Node from the working directory (ROOT)
const OUTCOME_KEYS = ['passed', 'failed', 'cancelled', 'skipped', 'todo'];
const COUNT_KEYS = ['tests', ...OUTCOME_KEYS];
const RESULTS_FORMAT = 'dream-oasis-test-summaries';
const RESULTS_VERSION = 2;

class UsageError extends Error {}

const toPosix = (p) => p.split(path.sep).join('/');

/**
 * Requires `dir` (relative to the root) to be a real directory, not a symbolic link, so discovery
 * never leaves the repository's own test directories. lstat does not follow links (on Windows,
 * Node also reports directory junctions as symbolic links).
 */
function assertRealDirectory(dir) {
  let stat;
  try {
    stat = fs.lstatSync(path.join(ROOT, dir));
  } catch (error) {
    if (error.code === 'ENOENT') throw new UsageError(`test directory not found: ${toPosix(dir)}/`);
    throw error;
  }
  if (stat.isSymbolicLink()) throw new UsageError(`test directory must not be a symbolic link: ${toPosix(dir)}`);
  if (!stat.isDirectory()) throw new UsageError(`not a directory: ${toPosix(dir)}`);
}

/** Repository-relative POSIX paths of the test files in `dir` (relative to the root), sorted. */
function findTests(dir, { recursive }) {
  assertRealDirectory(TESTS_DIR); // checked first: a linked tests/ would otherwise be followed below
  if (dir !== TESTS_DIR) assertRealDirectory(dir);
  const found = [];
  const walk = (relDir) => {
    // withFileTypes: symbolic links are neither followed nor treated as files.
    for (const entry of fs.readdirSync(path.join(ROOT, relDir), { withFileTypes: true })) {
      const rel = path.join(relDir, entry.name);
      if (entry.isDirectory()) {
        if (recursive && !entry.name.startsWith('.') && entry.name !== 'node_modules') walk(rel);
      } else if (entry.isFile() && TEST_FILE.test(entry.name)) {
        found.push(toPosix(rel));
      }
    }
  };
  walk(dir);
  return found.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** The files to run for a category; throws UsageError for an unknown category or an empty selection. */
function selectFiles(category) {
  if (category === 'all') {
    const files = findTests(TESTS_DIR, { recursive: true });
    if (!files.length) throw new UsageError(`no *.test.js files found under ${TESTS_DIR}/`);
    for (const [name, dir] of Object.entries(CATEGORIES)) {
      assertRealDirectory(path.join(TESTS_DIR, dir)); // a linked or missing category is named as such
      const prefix = `${TESTS_DIR}/${dir}/`;
      if (!files.some((f) => f.startsWith(prefix) && !f.slice(prefix.length).includes('/'))) {
        throw new UsageError(`registered category "${name}" has no test files (${prefix}*.test.js)`);
      }
    }
    return files;
  }
  if (!Object.prototype.hasOwnProperty.call(CATEGORIES, category)) {
    throw new UsageError(`unknown test category "${category}"`);
  }
  const dir = path.join(TESTS_DIR, CATEGORIES[category]);
  const files = findTests(dir, { recursive: false });
  if (!files.length) throw new UsageError(`category "${category}" has no test files (${toPosix(dir)}/*.test.js)`);
  return files;
}

/** `[--strict] <category>` → { strict, category }; throws UsageError otherwise. */
function parseArgs(argv) {
  const usage = `usage: node tools/run-tests.cjs [--strict] <${['all', ...Object.keys(CATEGORIES)].join(' | ')}>`;
  const options = argv.filter((a) => a.startsWith('-'));
  const positional = argv.filter((a) => !a.startsWith('-'));
  const unknown = options.find((o) => o !== '--strict');
  if (unknown) throw new UsageError(`unknown option "${unknown}"; ${usage}`);
  if (options.length > 1 || positional.length !== 1) throw new UsageError(usage);
  return { strict: options.length === 1, category: positional[0] };
}

/** Node's test:summary counts: non-negative integers, with `tests` equal to the sum of the outcomes. */
function isCounts(c) {
  if (!c || typeof c !== 'object' || !COUNT_KEYS.every((k) => Number.isInteger(c[k]) && c[k] >= 0)) return false;
  return c.tests === OUTCOME_KEYS.reduce((sum, k) => sum + c[k], 0);
}
const isSummary = (s) => !!s && typeof s === 'object' && (s.file === null || (typeof s.file === 'string' && s.file !== ''))
  && typeof s.success === 'boolean' && isCounts(s.counts);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Comparison key of a test file path: absolute, and case-insensitive on Windows. Node reports
 * absolute paths in its summaries; the runner selects repository-relative POSIX paths.
 */
function resultFileKey(file, root = ROOT, platform = process.platform) {
  if (platform === 'win32') return path.win32.resolve(root, file).toLowerCase();
  return path.posix.resolve(root, file);
}

/**
 * Strict validation of the document written by strict-reporter.cjs. Returns the problems found
 * (empty when the run is acceptable). `files` are the selected repository-relative test files.
 * Required: exactly one overall summary and exactly one summary per selected file, no summary for
 * anything else, all successful with consistent counts, the overall counts equal to the sum of
 * the per-file counts (a crash or a failure outside a file's own tests breaks this), no failed,
 * cancelled, skipped or todo test, no skipped or todo suite, and at least one passing test.
 */
function validateStrictResults(results, files, { root = ROOT, platform = process.platform } = {}) {
  if (!results || typeof results !== 'object' || results.format !== RESULTS_FORMAT || results.version !== RESULTS_VERSION
    || !Array.isArray(results.summaries) || !Number.isInteger(results.skippedSuites) || results.skippedSuites < 0
    || !Number.isInteger(results.todoSuites) || results.todoSuites < 0) {
    return ['the structured test results are missing or unreadable'];
  }
  const problems = [];
  if (!files.length) problems.push('no test files were selected');
  const invalid = results.summaries.filter((s) => !isSummary(s)).length;
  if (invalid) problems.push(`${plural(invalid, 'test summary')} ${invalid === 1 ? 'is' : 'are'} invalid`);
  const summaries = results.summaries.filter(isSummary);

  const overall = summaries.filter((s) => s.file === null);
  if (overall.length !== 1) {
    problems.push(`expected exactly one overall test summary, found ${overall.length} (this needs Node.js 22.10.0 or later, which emits test:summary events)`);
  } else {
    const { counts: c, success } = overall[0];
    for (const key of ['failed', 'cancelled', 'skipped', 'todo']) if (c[key] > 0) problems.push(`${plural(c[key], 'test')} ${key}`);
    if (c.passed === 0) problems.push('no test passed');
    if (!success) problems.push('the overall test summary reports a failure');
  }
  if (results.skippedSuites > 0) problems.push(`${plural(results.skippedSuites, 'suite')} skipped`);
  if (results.todoSuites > 0) problems.push(`${plural(results.todoSuites, 'suite')} todo`);

  const byFile = new Map();
  for (const s of summaries) {
    if (s.file === null) continue;
    const key = resultFileKey(s.file, root, platform);
    byFile.set(key, [...(byFile.get(key) || []), s]);
  }
  const selected = [];
  for (const file of files) {
    const key = resultFileKey(file, root, platform);
    const own = byFile.get(key) || [];
    byFile.delete(key);
    if (own.length === 0) problems.push(`${file}: no test results of its own (it registered no tests, or it crashed)`);
    else if (own.length > 1) problems.push(`${file}: ${own.length} test summaries, expected exactly one`);
    else if (own[0].counts.tests === 0) problems.push(`${file}: registered no tests`);
    else if (!own[0].success) problems.push(`${file}: its test summary reports a failure`);
    else selected.push(own[0]);
  }
  for (const others of byFile.values()) problems.push(`unexpected test summary for a file that was not selected: ${others[0].file}`);

  if (overall.length === 1 && selected.length === files.length && byFile.size === 0
    && !COUNT_KEYS.every((k) => overall[0].counts[k] === selected.reduce((sum, s) => sum + s.counts[k], 0))) {
    problems.push('the overall test summary does not match the per-file summaries (a test file crashed, or failed outside its own tests)');
  }
  return problems;
}

function main(argv) {
  const { strict, category } = parseArgs(argv);
  const files = selectFiles(category);
  const unsafe = files.find((f) => GLOB_CHARS.test(f));
  if (unsafe) throw new UsageError(`test file name contains a glob character, rename it: ${unsafe}`);

  process.stderr.write(`[run-tests] ${category}${strict ? ' (strict)' : ''}: ${files.length} test file${files.length === 1 ? '' : 's'}\n`);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT; // set when this runner itself runs inside a node:test process
  let resultsDir = null;
  const args = ['--test'];
  if (strict) {
    resultsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dream-oasis-test-results-'));
    // The default human reporter is kept (spec on a terminal, otherwise tap); the strict reporter
    // writes the structured summaries to a temporary file.
    args.push(`--test-reporter=${process.stdout.isTTY ? 'spec' : 'tap'}`, '--test-reporter-destination=stdout',
      `--test-reporter=${STRICT_REPORTER}`, `--test-reporter-destination=${path.join(resultsDir, 'results.json')}`);
  }
  try {
    const result = spawnSync(process.execPath, [...args, ...files], { cwd: ROOT, stdio: 'inherit', env });
    if (result.error) {
      process.stderr.write(`[run-tests] could not start the Node test runner: ${result.error.message}\n`);
      return 1;
    }
    if (result.signal) {
      process.stderr.write(`[run-tests] the Node test runner was terminated by ${result.signal}\n`);
      return 1;
    }
    if (typeof result.status !== 'number') {
      process.stderr.write('[run-tests] the Node test runner ended without an exit status\n');
      return 1;
    }
    if (!strict) return result.status;

    let results = null;
    try {
      results = JSON.parse(fs.readFileSync(path.join(resultsDir, 'results.json'), 'utf8'));
    } catch {
      results = null;
    }
    const problems = validateStrictResults(results, files);
    for (const problem of problems) process.stderr.write(`[run-tests] strict check failed: ${problem}\n`);
    if (result.status !== 0) {
      // Never overridden by the structured results, however clean they look.
      if (!problems.length) process.stderr.write(`[run-tests] strict check failed: the Node test runner exited with status ${result.status}\n`);
      return result.status;
    }
    if (problems.length) return 1;
    process.stderr.write('[run-tests] strict check passed: no failed, cancelled, skipped or todo tests or suites; every file reported tests\n');
    return 0;
  } finally {
    if (resultsDir) fs.rmSync(resultsDir, { recursive: true, force: true });
  }
}

if (require.main === module) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    if (error instanceof UsageError) {
      process.stderr.write(`[run-tests] error: ${error.message}\n`);
    } else {
      process.stderr.write(`[run-tests] unexpected error during test discovery: ${(error && error.stack) || error}\n`);
    }
    process.exitCode = 2;
  }
}

module.exports = { CATEGORIES, UsageError, parseArgs, selectFiles, validateStrictResults, resultFileKey };
