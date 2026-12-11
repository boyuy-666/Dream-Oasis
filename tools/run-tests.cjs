#!/usr/bin/env node
/**
 * Unified test runner behind the npm test commands. Development only: not part of the app.
 *
 *   node tools/run-tests.cjs <category>      all | voice | i18n | dreams | storage | helpers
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
 * - Exit codes: 0 all tests passed · non-zero any test failed · 2 usage or discovery error
 *   (unknown category, missing or empty directory) · 1 the test process could not start or
 *   ended abnormally.
 *
 * No shell is involved. Node is started via process.execPath with explicit arguments, from the
 * repository root derived from this file's location, whatever the caller's working directory.
 */
'use strict';

const fs = require('node:fs');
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
});
const TEST_FILE = /\.test\.js$/;
/** `node --test` reads its arguments as glob patterns, so a path with these characters could match other files. */
const GLOB_CHARS = /[*?[\]{}()!]/;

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

function main(argv) {
  const usage = `usage: node tools/run-tests.cjs <${['all', ...Object.keys(CATEGORIES)].join(' | ')}>`;
  if (argv.length !== 1) throw new UsageError(usage);
  const files = selectFiles(argv[0]);
  const unsafe = files.find((f) => GLOB_CHARS.test(f));
  if (unsafe) throw new UsageError(`test file name contains a glob character, rename it: ${unsafe}`);

  process.stderr.write(`[run-tests] ${argv[0]}: ${files.length} test file${files.length === 1 ? '' : 's'}\n`);
  const result = spawnSync(process.execPath, ['--test', ...files], { cwd: ROOT, stdio: 'inherit' });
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
  return result.status;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  if (error instanceof UsageError) {
    process.stderr.write(`[run-tests] error: ${error.message}\n`);
    process.exitCode = 2;
  } else {
    process.stderr.write(`[run-tests] unexpected error during test discovery: ${(error && error.stack) || error}\n`);
    process.exitCode = 2;
  }
}
