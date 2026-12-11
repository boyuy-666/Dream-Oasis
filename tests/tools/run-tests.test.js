// Phase 3.0.6: permanent regression tests for the shared test runner (tools/run-tests.cjs) and
// its strict result validation (tools/strict-reporter.cjs).
// Every scenario builds its own scratch repository in the OS temp directory, whose path contains
// spaces: copies of the two tool scripts plus minimal fictional test files. Never the real tests/,
// and never this suite itself. It is removed afterwards, including links, even when an assertion
// fails. Runner processes are started with process.execPath, a bounded timeout and without the
// inherited NODE_TEST_CONTEXT, so the nested test runner behaves as a top-level one.
// No test here is ever skipped: where an operating system refuses an operation, the test either
// fails or (only for a Windows file symbolic link refused for lack of privilege, RT8) runs a
// documented fallback and says so in its diagnostics.
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const TOOLS = path.resolve(path.dirname(module.filename), '..', '..', 'tools');
const CATEGORY_DIRS = ['voice', 'i18n', 'dreams', 'storage', 'helpers', 'tools'];
const RUN_TIMEOUT_MS = 60000;
const passing = (name) => `const { test } = require('node:test');\ntest(${JSON.stringify(name)}, () => {});\n`;

/** Writes `content` to root/rel (creating directories) and returns the absolute path. */
function write(root, rel, content) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}
/** A temporary directory removed after the test, whatever its outcome. */
function tempDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
/** A scratch repository: the tool scripts and one passing test file per registered category. */
function scratch(t, { categories = CATEGORY_DIRS } = {}) {
  const root = tempDir(t, 'run tests ');
  for (const f of ['run-tests.cjs', 'strict-reporter.cjs']) {
    write(root, `tools/${f}`, fs.readFileSync(path.join(TOOLS, f)));
  }
  for (const c of categories) write(root, `tests/${c}/${c}.test.js`, passing(`${c} passes`));
  return root;
}
/** The scratch copy of the runner as a module (its root is the scratch repository). */
const load = (root) => require(path.join(root, 'tools', 'run-tests.cjs'));
/** Runs the scratch runner from an unrelated working directory (extraEnv is added to a clean env). */
function run(root, args, extraEnv = {}) {
  const env = { ...process.env, ...extraEnv };
  if (!('NODE_TEST_CONTEXT' in extraEnv)) delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, [path.join(root, 'tools', 'run-tests.cjs'), ...args],
    { cwd: os.tmpdir(), env, encoding: 'utf8', timeout: RUN_TIMEOUT_MS });
  assert.equal(r.error, undefined, `the runner process itself failed: ${r.error && r.error.message}`);
  return r;
}
const linkDir = (target, link) => fs.symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir');

/**
 * Creates a native file symbolic link. Returns false only when Windows refuses it with EPERM (no
 * symbolic-link privilege: neither Developer Mode nor an elevated process); any other error, and
 * any refusal on another platform, is thrown. `platform` and `symlink` are injectable for RT20.
 */
function tryFileSymlink(target, link, { platform = process.platform, symlink = fs.symlinkSync } = {}) {
  try {
    symlink(target, link, 'file');
    return true;
  } catch (error) {
    if (platform === 'win32' && error && error.code === 'EPERM') return false;
    throw error;
  }
}
/** Native check: a real file symbolic link in tests/dreams/ is neither selected nor executed. */
function assertNativeLinkExcluded(root) {
  const link = path.join(root, 'tests', 'dreams', 'linked.test.js');
  assert.ok(fs.lstatSync(link).isSymbolicLink(), 'precondition: a real file symbolic link exists');
  const { selectFiles } = load(root);
  assert.deepEqual(selectFiles('dreams'), ['tests/dreams/dreams.test.js'], 'the linked file is skipped by the category');
  assert.ok(!selectFiles('all').includes('tests/dreams/linked.test.js'), 'and by all');
  const r = run(root, ['dreams']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /dreams passes/);
  assert.doesNotMatch(r.stdout, /outside the repository/, 'the linked external test is not executed');
}
/**
 * Fallback check: the real discovery code of the scratch runner reads a directory listing that
 * also contains a simulated symbolic-link entry named *.test.js (node:fs readdirSync is wrapped
 * for that one directory only; every other entry is the real one). The link must be excluded and
 * an ordinary test file next to it kept. The wrapper is restored even when an assertion fails.
 */
function assertSimulatedLinkExcluded(t, root) {
  write(root, 'tests/dreams/ordinary.test.js', passing('ordinary'));
  const { selectFiles } = load(root);
  const dreamsDir = path.join(root, 'tests', 'dreams');
  const realReaddir = fs.readdirSync;
  const linkEntry = {
    name: 'linked.test.js', parentPath: dreamsDir, path: dreamsDir,
    isFile: () => false, isDirectory: () => false, isSymbolicLink: () => true,
    isBlockDevice: () => false, isCharacterDevice: () => false, isFIFO: () => false, isSocket: () => false,
  };
  // Real paths: the runner's root comes from its own resolved module path, which can differ in
  // spelling from the temp path (a /var → /private/var link on macOS, 8.3 short names on Windows).
  const realKey = (p) => {
    const real = fs.realpathSync.native(p);
    return process.platform === 'win32' ? real.toLowerCase() : real;
  };
  const dreamsKey = realKey(dreamsDir);
  let reads = 0;
  const wrapper = t.mock.method(fs, 'readdirSync', (dir, options) => {
    const entries = realReaddir.call(fs, dir, options);
    if (!(options && options.withFileTypes) || realKey(String(dir)) !== dreamsKey) return entries;
    reads += 1;
    return [...entries, linkEntry];
  });
  try {
    assert.deepEqual(selectFiles('dreams'), ['tests/dreams/dreams.test.js', 'tests/dreams/ordinary.test.js'],
      'the simulated link is excluded by the category; the ordinary file is kept');
    const all = selectFiles('all');
    assert.ok(!all.includes('tests/dreams/linked.test.js'), 'and by all');
    assert.ok(all.includes('tests/dreams/ordinary.test.js'));
  } finally {
    wrapper.mock.restore();
  }
  assert.equal(reads, 2, 'the real discovery read the listing with the simulated entry (category and all)');
}
/** RT8: native verification where the link can be created, else the fallback. Returns the mode used. */
function verifyLinkedFileExclusion(t, root, target, options) {
  if (tryFileSymlink(target, path.join(root, 'tests', 'dreams', 'linked.test.js'), options)) {
    assertNativeLinkExcluded(root);
    return 'native';
  }
  assertSimulatedLinkExcluded(t, root);
  return 'fallback';
}

describe('Arguments and categories', () => {
  test('RT1 one registered category or all, optionally with --strict; anything else is refused', (t) => {
    const { parseArgs, CATEGORIES, UsageError } = load(scratch(t));
    assert.deepEqual(Object.keys(CATEGORIES), CATEGORY_DIRS, 'the six registered categories');
    for (const category of ['all', ...CATEGORY_DIRS]) {
      assert.deepEqual(parseArgs([category]), { strict: false, category });
      assert.deepEqual(parseArgs(['--strict', category]), { strict: true, category });
      assert.deepEqual(parseArgs([category, '--strict']), { strict: true, category });
    }
    for (const bad of [[], ['voice', 'i18n'], ['--strict'], ['--strict', '--strict', 'all'], ['--verbose', 'all'], ['-s', 'all']]) {
      assert.throws(() => parseArgs(bad), UsageError, `refuses ${JSON.stringify(bad)}`);
    }
  });
  test('RT2 unknown and prototype-related category names are refused', (t) => {
    const { selectFiles, UsageError } = load(scratch(t));
    for (const name of ['everything', 'Voice', '', 'constructor', '__proto__', 'toString', 'hasOwnProperty']) {
      assert.throws(() => selectFiles(name), (e) => e instanceof UsageError && /unknown test category/.test(e.message), `refuses "${name}"`);
    }
  });
});

describe('Discovery', () => {
  test('RT3 all is recursive and finds new directories; a category reads only its own directory; order is sorted', (t) => {
    const root = scratch(t);
    for (const rel of ['tests/dreams/b.test.js', 'tests/ui/x.test.js', 'tests/dreams/nested/c.test.js', 'tests/dreams/a.test.js', 'tests/root-level.test.js']) {
      write(root, rel, passing(rel));
    }
    const { selectFiles } = load(root);
    const all = [
      'tests/dreams/a.test.js', 'tests/dreams/b.test.js', 'tests/dreams/dreams.test.js', 'tests/dreams/nested/c.test.js',
      'tests/helpers/helpers.test.js', 'tests/i18n/i18n.test.js', 'tests/root-level.test.js', 'tests/storage/storage.test.js',
      'tests/tools/tools.test.js', 'tests/ui/x.test.js', 'tests/voice/voice.test.js',
    ];
    assert.deepEqual(selectFiles('all'), all, 'every test file under tests/, sorted, including an unregistered directory');
    assert.deepEqual(selectFiles('all'), all, 'the same order every time');
    assert.deepEqual(selectFiles('dreams'), ['tests/dreams/a.test.js', 'tests/dreams/b.test.js', 'tests/dreams/dreams.test.js'],
      'only the files directly in tests/dreams/');
    assert.deepEqual(selectFiles('tools'), ['tests/tools/tools.test.js']);
  });
  test('RT4 support files, archives, hidden directories and node_modules are excluded; names with spaces work', (t) => {
    const root = scratch(t);
    for (const rel of ['tests/fixtures/dreams.js', 'tests/helpers/storage.js', 'tests/dreams/helper.test.cjs', 'tests/dreams/README.md',
      'docs/historical-regression/node/dates.regression.js', 'docs/elsewhere.test.js', 'tests/.cache/hidden.test.js',
      'tests/node_modules/pkg/inside.test.js']) {
      write(root, rel, passing(rel));
    }
    write(root, 'tests/dreams/with space.test.js', passing('spaced'));
    const { selectFiles } = load(root);
    const expected = [...CATEGORY_DIRS.map((c) => `tests/${c}/${c}.test.js`), 'tests/dreams/with space.test.js'].sort();
    assert.deepEqual(selectFiles('all'), expected, 'only the real test files, including the name with a space');
    assert.deepEqual(selectFiles('dreams'), ['tests/dreams/dreams.test.js', 'tests/dreams/with space.test.js']);
  });
});

describe('Missing or empty selections', () => {
  test('RT5 a missing root, a missing or empty category, an empty suite and a file in place of a directory are refused', (t) => {
    const expectRefusal = (root, category, pattern) => {
      const { selectFiles, UsageError } = load(root);
      assert.throws(() => selectFiles(category), (e) => e instanceof UsageError && pattern.test(e.message), `${category}: ${pattern}`);
    };
    const noRoot = scratch(t);
    fs.rmSync(path.join(noRoot, 'tests'), { recursive: true });
    expectRefusal(noRoot, 'all', /test directory not found: tests\//);
    expectRefusal(noRoot, 'voice', /test directory not found: tests\//);

    const missing = scratch(t);
    fs.rmSync(path.join(missing, 'tests', 'storage'), { recursive: true });
    expectRefusal(missing, 'storage', /test directory not found: tests\/storage\//);
    expectRefusal(missing, 'all', /test directory not found: tests\/storage\//);

    const empty = scratch(t);
    fs.rmSync(path.join(empty, 'tests', 'helpers', 'helpers.test.js'));
    write(empty, 'tests/helpers/support.js', 'module.exports = {};\n');
    expectRefusal(empty, 'helpers', /category "helpers" has no test files/);
    expectRefusal(empty, 'all', /registered category "helpers" has no test files/);

    const nothing = scratch(t, { categories: [] });
    fs.mkdirSync(path.join(nothing, 'tests'));
    expectRefusal(nothing, 'all', /no \*\.test\.js files found under tests\//);

    const fileInstead = scratch(t);
    fs.rmSync(path.join(fileInstead, 'tests', 'i18n'), { recursive: true });
    write(fileInstead, 'tests/i18n', 'not a directory\n');
    expectRefusal(fileInstead, 'i18n', /not a directory: tests\/i18n/);
    expectRefusal(fileInstead, 'all', /not a directory: tests\/i18n/);
  });
});

describe('Symbolic links', () => {
  test('RT6 a linked tests root or category directory is refused, by its category and by all', (t) => {
    const outside = tempDir(t, 'outside ');
    write(outside, 'outside.test.js', passing('outside the repository'));
    const expectLinkRefusal = (root, category, dir) => {
      const { selectFiles, UsageError } = load(root);
      assert.throws(() => selectFiles(category),
        (e) => e instanceof UsageError && e.message === `test directory must not be a symbolic link: ${dir}`, `${category} refuses ${dir}`);
    };
    const linkedRoot = scratch(t);
    fs.renameSync(path.join(linkedRoot, 'tests'), path.join(linkedRoot, 'real-tests'));
    linkDir(path.join(linkedRoot, 'real-tests'), path.join(linkedRoot, 'tests'));
    expectLinkRefusal(linkedRoot, 'all', 'tests');
    expectLinkRefusal(linkedRoot, 'dreams', 'tests');

    const linkedCategory = scratch(t);
    fs.rmSync(path.join(linkedCategory, 'tests', 'dreams'), { recursive: true });
    linkDir(outside, path.join(linkedCategory, 'tests', 'dreams'));
    expectLinkRefusal(linkedCategory, 'dreams', 'tests/dreams');
    expectLinkRefusal(linkedCategory, 'all', 'tests/dreams');
  });
  test('RT7 a nested linked directory is not traversed', (t) => {
    const outside = tempDir(t, 'outside ');
    write(outside, 'outside.test.js', passing('outside the repository'));
    const root = scratch(t);
    linkDir(outside, path.join(root, 'tests', 'dreams', 'linked'));
    linkDir(outside, path.join(root, 'tests', 'linked-top'));
    const { selectFiles } = load(root);
    assert.ok(!selectFiles('all').some((f) => f.includes('outside')), 'all does not follow nested links');
    assert.deepEqual(selectFiles('dreams'), ['tests/dreams/dreams.test.js']);
  });
  test('RT8 a linked test file is not selected: native file symbolic link where permitted, else the documented fallback', (t) => {
    const outside = tempDir(t, 'outside ');
    const target = write(outside, 'outside.test.js', passing('outside the repository'));
    const root = scratch(t);
    const mode = verifyLinkedFileExclusion(t, root, target);
    if (process.platform !== 'win32') assert.equal(mode, 'native', 'Linux and macOS always verify a real file symbolic link');
    if (mode === 'native') {
      t.diagnostic('native file symbolic link verification: executed and passed');
    } else {
      t.diagnostic('native file symbolic link verification: UNAVAILABLE, not tested (Windows refused to create the link with EPERM: '
        + 'no symbolic-link privilege; see "Platform notes" in tests/helpers/README.md to run it natively)');
      t.diagnostic('fallback discovery verification (simulated symbolic-link directory entry, real discovery code): executed and passed');
    }
  });
  test('RT19 fallback: a simulated symbolic-link entry is excluded by the real discovery, an ordinary file is kept', (t) => {
    // Runs on every platform, so the fallback used on permission-limited Windows is always exercised.
    assertSimulatedLinkExcluded(t, scratch(t));
  });
  test('RT20 only a Windows EPERM refusal selects the fallback; every other link error is a failure', (t) => {
    const refuse = (code) => () => { throw Object.assign(new Error(`simulated ${code}`), code ? { code } : {}); };
    const outside = tempDir(t, 'outside ');
    const target = write(outside, 'outside.test.js', passing('outside the repository'));
    // Simulated permission denial on Windows (this does not claim a real Windows run).
    assert.equal(tryFileSymlink(target, path.join(outside, 'l1.test.js'), { platform: 'win32', symlink: refuse('EPERM') }), false);
    assert.equal(verifyLinkedFileExclusion(t, scratch(t), target, { platform: 'win32', symlink: refuse('EPERM') }), 'fallback',
      'the fallback assertions ran and passed');
    for (const [platform, code] of [['linux', 'EPERM'], ['darwin', 'EPERM'], ['win32', 'EACCES'], ['win32', 'ENOENT'], ['win32', 'EEXIST'],
      ['win32', 'EINVAL'], ['win32', undefined]]) {
      assert.throws(() => verifyLinkedFileExclusion(t, scratch(t), target, { platform, symlink: refuse(code) }),
        (e) => e.message === `simulated ${code}`, `${platform} ${code} stays a failure`);
    }
    let created = false;
    assert.equal(tryFileSymlink(target, 'unused', { platform: 'win32', symlink: () => { created = true; } }), true);
    assert.ok(created, 'a permitted link is created natively, never replaced by the fallback');
  });
  test('RT21 broken symbolic-link handling in discovery fails both the fallback and the native check', (t) => {
    const root = scratch(t);
    const runner = path.join(root, 'tools', 'run-tests.cjs');
    const source = fs.readFileSync(runner, 'utf8');
    const broken = source.replace('entry.isFile() && TEST_FILE.test(entry.name)', '!entry.isDirectory() && TEST_FILE.test(entry.name)');
    assert.notEqual(broken, source, 'precondition: the file check was found in the runner copy');
    fs.writeFileSync(runner, broken);
    assert.throws(() => assertSimulatedLinkExcluded(t, root), assert.AssertionError, 'the fallback detects the broken discovery');
    const outside = tempDir(t, 'outside ');
    const target = write(outside, 'outside.test.js', passing('outside the repository'));
    if (tryFileSymlink(target, path.join(root, 'tests', 'dreams', 'linked.test.js'))) {
      assert.throws(() => assertNativeLinkExcluded(root), assert.AssertionError, 'the native check detects it too');
    } else {
      t.diagnostic('native file symbolic link check of the broken copy: UNAVAILABLE (Windows EPERM); the fallback check above ran');
    }
  });
});

describe('Execution', () => {
  test('RT9 a passing selection exits 0 and keeps the test output visible', (t) => {
    const root = scratch(t);
    const r = run(root, ['dreams']);
    assert.equal(r.status, 0);
    assert.match(r.stderr, /\[run-tests\] dreams: 1 test file/, 'the runner line on stderr');
    assert.match(r.stdout, /dreams passes/, "the test runner's own output on stdout");
    // Started from inside a node:test process (NODE_TEST_CONTEXT set), it still runs as a top-level run.
    const nested = run(root, ['dreams'], { NODE_TEST_CONTEXT: 'child-v8' });
    assert.equal(nested.status, 0);
    assert.match(nested.stdout, /dreams passes/, 'readable output, not the serialized child protocol');
  });
  test('RT10 a failing test and a crashing test file both exit non-zero, with the failure visible', (t) => {
    const failing = scratch(t);
    write(failing, 'tests/dreams/fails.test.js',
      "const { test } = require('node:test');\nconst assert = require('node:assert/strict');\ntest('fails on purpose', () => assert.equal(1, 2));\n");
    const r1 = run(failing, ['dreams']);
    assert.notEqual(r1.status, 0, 'a failing test');
    assert.match(r1.stdout, /fails on purpose/);
    const crashing = scratch(t);
    write(crashing, 'tests/storage/crash.test.js', 'process.exit(3);\n');
    assert.notEqual(run(crashing, ['storage']).status, 0, 'a crashing test file');
  });
  test('RT11 a test runner that cannot start, or is killed, never counts as success', (t) => {
    const noLaunch = scratch(t);
    const runner = path.join(noLaunch, 'tools', 'run-tests.cjs');
    const source = fs.readFileSync(runner, 'utf8');
    const patched = source.replace('spawnSync(process.execPath,', "spawnSync(path.join(ROOT, 'no-such-node-binary'),");
    assert.notEqual(patched, source, 'precondition: the launch call was found in the runner copy');
    fs.writeFileSync(runner, patched);
    const r1 = run(noLaunch, ['dreams']);
    assert.equal(r1.status, 1);
    assert.match(r1.stderr, /could not start the Node test runner/);

    const killed = scratch(t);
    write(killed, 'tests/dreams/kill.test.js',
      "const { test } = require('node:test');\ntest('kills the test runner', () => { process.kill(process.ppid, 'SIGKILL'); return new Promise(() => {}); });\n");
    const r2 = run(killed, ['dreams']);
    assert.notEqual(r2.status, 0, 'a killed test runner');
    if (process.platform !== 'win32') assert.match(r2.stderr, /terminated by SIGKILL/);
  });
  test('RT12 a test file name with a glob character is refused before anything runs', (t) => {
    const root = scratch(t);
    write(root, 'tests/dreams/odd[1].test.js', passing('odd'));
    const r = run(root, ['dreams']);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /glob character, rename it: tests\/dreams\/odd\[1\]\.test\.js/);
  });
});

describe('Strict result validation', () => {
  // Pure validator cases with a fixed fictional root and platform, so they behave the same everywhere.
  const ROOT = '/repo root';
  const posix = { root: ROOT, platform: 'linux' };
  const abs = (file) => `${ROOT}/${file}`;
  /** Consistent counts: `tests` is the sum of the outcomes unless given explicitly. */
  const counts = (over = {}) => {
    const c = { passed: 2, failed: 0, cancelled: 0, skipped: 0, todo: 0, suites: 0, topLevel: 2, ...over };
    return { tests: c.passed + c.failed + c.cancelled + c.skipped + c.todo, ...c, ...('tests' in over ? { tests: over.tests } : {}) };
  };
  const sum = (list) => counts(Object.fromEntries(['passed', 'failed', 'cancelled', 'skipped', 'todo']
    .map((k) => [k, list.reduce((n, c) => n + c[k], 0)])));
  /** A results document as written by the strict reporter: per-file entries, then the overall summary. */
  const results = (perFile, { overall, success = true, ...extra } = {}) => ({
    format: 'dream-oasis-test-summaries', version: 2, skippedSuites: 0, todoSuites: 0,
    summaries: [
      ...Object.entries(perFile).map(([file, c]) => ({ file: abs(file), counts: c, success: true })),
      { file: null, counts: overall || sum(Object.values(perFile)), success },
    ],
    ...extra,
  });
  const files = ['tests/a.test.js', 'tests/b c.test.js'];
  const clean = () => ({ 'tests/a.test.js': counts(), 'tests/b c.test.js': counts() });
  const has = (problems, pattern, label) => assert.ok(problems.some((p) => pattern.test(p)), `${label}: ${pattern} in ${JSON.stringify(problems)}`);

  test('RT13 a clean run passes; failed, cancelled, skipped, todo or no passing test is reported', (t) => {
    const { validateStrictResults } = load(scratch(t));
    assert.deepEqual(validateStrictResults(results(clean()), files, posix), [], 'clean, including a path with a space');
    for (const [over, pattern] of [
      [{ passed: 1, failed: 1 }, /^1 test failed$/], [{ passed: 0, cancelled: 2 }, /^2 tests cancelled$/], [{ passed: 1, skipped: 1 }, /^1 test skipped$/],
      [{ todo: 3 }, /^3 tests todo$/],
    ]) {
      const perFile = { ...clean(), 'tests/a.test.js': counts(over) };
      has(validateStrictResults(results(perFile), files, posix), pattern, JSON.stringify(over));
    }
    const nothingPassed = { 'tests/a.test.js': counts({ passed: 0, skipped: 1 }), 'tests/b c.test.js': counts({ passed: 0, todo: 1 }) };
    has(validateStrictResults(results(nothingPassed), files, posix), /^no test passed$/, 'no passing test');
  });
  test('RT14 missing or invalid result information, and a file without tests of its own, are reported', (t) => {
    const { validateStrictResults } = load(scratch(t));
    const unreadable = ['the structured test results are missing or unreadable'];
    for (const bad of [null, undefined, 'text', {}, { summaries: [] }, results(clean(), { format: 'other' }), results(clean(), { version: 1 }),
      results(clean(), { summaries: 'x' }), results(clean(), { skippedSuites: undefined }), results(clean(), { todoSuites: -1 }),
      results(clean(), { skippedSuites: 0.5 })]) {
      assert.deepEqual(validateStrictResults(bad, files, posix), unreadable, JSON.stringify(bad));
    }
    const noOverall = results(clean());
    noOverall.summaries.pop();
    has(validateStrictResults(noOverall, files, posix), /expected exactly one overall test summary, found 0 \(this needs Node\.js 22\.10\.0/, 'no overall');
    const twoOverall = results(clean());
    twoOverall.summaries.push({ ...twoOverall.summaries.at(-1) });
    has(validateStrictResults(twoOverall, files, posix), /expected exactly one overall test summary, found 2/, 'two overall');
    const withoutB = { 'tests/a.test.js': counts() };
    assert.deepEqual(validateStrictResults(results(withoutB), files, posix),
      ['tests/b c.test.js: no test results of its own (it registered no tests, or it crashed)'], 'a selected file without its own summary');
    assert.deepEqual(validateStrictResults(results({ ...clean(), 'tests/b c.test.js': counts({ passed: 0 }) }, { overall: counts() }), files, posix),
      ['tests/b c.test.js: registered no tests']);
    assert.deepEqual(validateStrictResults(results(clean()), [], posix).slice(0, 1), ['no test files were selected']);
  });
  test('RT22 duplicate, unexpected, unsuccessful, inconsistent or invalid summaries cannot pass', (t) => {
    const { validateStrictResults } = load(scratch(t));
    const check = (doc, pattern, label, list = files) => has(validateStrictResults(doc, list, posix), pattern, label);

    const duplicate = results(clean());
    duplicate.summaries.unshift({ file: abs('tests/a.test.js'), counts: counts(), success: true });
    check(duplicate, /^tests\/a\.test\.js: 2 test summaries, expected exactly one$/, 'duplicate per-file summary');
    const concealing = results({ 'tests/a.test.js': counts(), 'tests/extra.test.js': counts() });
    const problems = validateStrictResults(concealing, files, posix);
    has(problems, /^tests\/b c\.test\.js: no test results of its own/, 'a missing selected file is not concealed by another summary');
    has(problems, /^unexpected test summary for a file that was not selected: \/repo root\/tests\/extra\.test\.js$/, 'unexpected summary');

    const fileFailed = results(clean());
    fileFailed.summaries[0].success = false;
    check(fileFailed, /^tests\/a\.test\.js: its test summary reports a failure$/, 'per-file success is respected');
    check(results(clean(), { success: false }), /^the overall test summary reports a failure$/, 'overall success is respected');

    for (const [label, bad] of [
      ['tests ≠ sum of outcomes', counts({ tests: 5 })], ['negative', counts({ failed: -1, passed: 3 })], ['fraction', { ...counts(), passed: 1.5 }],
      ['string', { ...counts(), passed: '2' }], ['missing key', { tests: 2, passed: 2 }], ['no counts', undefined],
    ]) {
      const doc = results(clean());
      doc.summaries[0].counts = bad;
      check(doc, /^1 test summary is invalid$/, label);
      check(doc, /^tests\/a\.test\.js: no test results of its own/, `${label}: the file is not accepted`);
    }
    for (const [label, entry] of [['null entry', null], ['text entry', 'x'], ['empty file name', { file: '', counts: counts(), success: true }],
      ['numeric file', { file: 42, counts: counts(), success: true }], ['no success', { file: abs('tests/a.test.js'), counts: counts() }],
      ['string success', { file: abs('tests/a.test.js'), counts: counts(), success: 'true' }]]) {
      const doc = results(clean());
      doc.summaries.push(entry);
      check(doc, /^1 test summary is invalid$/, label);
    }
    check(results(clean(), { overall: counts({ passed: 5 }) }),
      /^the overall test summary does not match the per-file summaries/, 'overall counts must equal the sum of the per-file counts');
    const suites = validateStrictResults(results(clean(), { skippedSuites: 1, todoSuites: 2 }), files, posix);
    assert.deepEqual(suites, ['1 suite skipped', '2 suites todo'], 'skipped and todo suites');
  });
  test('RT23 result paths: absolute paths match relative selections, case-insensitively on Windows only; spaces work', (t) => {
    const { validateStrictResults, resultFileKey } = load(scratch(t));
    assert.equal(resultFileKey('tests/a b.test.js', '/repo root', 'linux'), '/repo root/tests/a b.test.js');
    assert.equal(resultFileKey('/repo root/tests/a b.test.js', '/repo root', 'darwin'), '/repo root/tests/a b.test.js');
    assert.notEqual(resultFileKey('/repo root/Tests/A b.test.js', '/repo root', 'linux'), resultFileKey('tests/a b.test.js', '/repo root', 'linux'));
    assert.equal(resultFileKey('C:\\Repo Root\\Tests\\A B.test.js', 'c:\\repo root', 'win32'), resultFileKey('tests/a b.test.js', 'C:\\Repo Root', 'win32'));
    assert.equal(resultFileKey('tests/a b.test.js', 'C:\\Repo Root', 'win32'), 'c:\\repo root\\tests\\a b.test.js');
    const win = { root: 'C:\\Repo Root', platform: 'win32' };
    const doc = {
      format: 'dream-oasis-test-summaries', version: 2, skippedSuites: 0, todoSuites: 0,
      summaries: [{ file: 'c:\\repo root\\TESTS\\b c.test.js', counts: counts(), success: true }, { file: null, counts: counts(), success: true }],
    };
    assert.deepEqual(validateStrictResults(doc, ['tests/b c.test.js'], win), [], 'Windows: drive and letter case do not matter');
    const posixDoc = { ...doc, summaries: [{ file: '/repo root/TESTS/b c.test.js', counts: counts(), success: true }, doc.summaries[1]] };
    const problems = validateStrictResults(posixDoc, ['tests/b c.test.js'], posix);
    has(problems, /no test results of its own/, 'POSIX: letter case matters');
    has(problems, /unexpected test summary/, 'POSIX: the other spelling is unexpected');
  });
});

describe('Strict mode end to end', () => {
  /** Runs strict mode with a private temp directory and checks that the run left nothing in it. */
  const runStrict = (t, root, category) => {
    const tmp = tempDir(t, 'results tmp ');
    const r = run(root, ['--strict', category], { TMPDIR: tmp, TMP: tmp, TEMP: tmp });
    assert.deepEqual(fs.readdirSync(tmp), [], 'the per-run results directory was removed');
    return r;
  };
  test('RT15 strict passes a clean selection, through the real reporter', (t) => {
    const root = scratch(t);
    const r = runStrict(t, root, 'all');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stderr, /strict check passed/);
    assert.doesNotMatch(r.stderr, /strict check failed/);
  });
  test('RT16 skipped and todo tests and suites and a file without tests pass normally but fail strict mode', (t) => {
    const root = scratch(t);
    write(root, 'tests/dreams/skipped.test.js', "const { test } = require('node:test');\ntest.skip('skipped on purpose', () => {});\n");
    write(root, 'tests/dreams/todo.test.js', "const { test } = require('node:test');\ntest.todo('todo on purpose');\n");
    write(root, 'tests/dreams/empty.test.js', '// registers no tests\n');
    assert.equal(run(root, ['dreams']).status, 0, 'the normal command accepts them (documented limitation)');
    const r = runStrict(t, root, 'dreams');
    assert.equal(r.status, 1);
    for (const pattern of [/1 test skipped/, /1 test todo/, /tests\/dreams\/empty\.test\.js: no test results of its own/]) {
      assert.match(r.stderr, pattern);
    }
    // Node counts neither a skipped suite nor the tests inside it in any summary.
    const suites = scratch(t);
    write(suites, 'tests/storage/suites.test.js', "const { describe, test } = require('node:test');\n"
      + "describe.skip('skipped suite', () => { test('hidden', () => {}); });\ndescribe.todo('todo suite', () => {});\ntest('real', () => {});\n");
    assert.equal(run(suites, ['storage']).status, 0, 'the normal command accepts them');
    const r2 = runStrict(t, suites, 'storage');
    assert.equal(r2.status, 1);
    assert.match(r2.stderr, /strict check failed: 1 suite skipped/);
    assert.match(r2.stderr, /strict check failed: 1 suite todo/);
  });
  test('RT17 strict mode reports failed and cancelled tests and keeps the non-zero status', (t) => {
    const root = scratch(t);
    write(root, 'tests/storage/fails.test.js', "const { test } = require('node:test');\ntest('fails on purpose', () => { throw new Error('x'); });\n");
    write(root, 'tests/storage/times-out.test.js', "const { test } = require('node:test');\ntest('times out', { timeout: 20 }, () => new Promise(() => {}));\n");
    const r = runStrict(t, root, 'storage');
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /1 test failed/);
    assert.match(r.stderr, /1 test cancelled/);
  });
  test('RT18 missing or unreadable result information fails strict mode; results of an earlier run are never reused', (t) => {
    const root = scratch(t);
    assert.equal(runStrict(t, root, 'dreams').status, 0, 'a first, clean run');
    for (const reporter of [
      "module.exports = async function* silent(source) { for await (const e of source) void e; };\n",
      "module.exports = async function* broken(source) { for await (const e of source) void e; yield 'not json'; };\n",
      "module.exports = async function* old(source) { for await (const e of source) void e; yield JSON.stringify({ format: 'dream-oasis-test-summaries', version: 1, summaries: [] }); };\n",
    ]) {
      write(root, 'tools/strict-reporter.cjs', reporter);
      const r = runStrict(t, root, 'dreams');
      assert.equal(r.status, 1, reporter);
      assert.match(r.stderr, /structured test results are missing or unreadable/);
      assert.doesNotMatch(r.stderr, /strict check passed/);
    }
  });
  test('RT24 a non-zero test process status is never overridden by clean structured results', (t) => {
    const root = scratch(t);
    // The real reporter writes clean, valid results; the test process then exits with status 7.
    fs.renameSync(path.join(root, 'tools', 'strict-reporter.cjs'), path.join(root, 'tools', 'strict-reporter-real.cjs'));
    write(root, 'tools/strict-reporter.cjs',
      "'use strict';\nprocess.on('exit', () => { process.exitCode = 7; });\nmodule.exports = require('./strict-reporter-real.cjs');\n");
    const r = runStrict(t, root, 'dreams');
    assert.equal(r.status, 7, r.stderr);
    const failures = r.stderr.split('\n').filter((line) => line.includes('strict check failed'));
    assert.deepEqual(failures, ['[run-tests] strict check failed: the Node test runner exited with status 7'],
      'the structured results were clean; only the status failed the run');
    assert.doesNotMatch(r.stderr, /strict check passed/);
    // With strict problems as well, the process status is still the one returned.
    write(root, 'tests/dreams/empty.test.js', '// registers no tests\n');
    const r2 = runStrict(t, root, 'dreams');
    assert.equal(r2.status, 7, r2.stderr);
    assert.match(r2.stderr, /strict check failed: tests\/dreams\/empty\.test\.js: no test results of its own/);
  });
  test('RT25 every strict run writes its results into a new directory of its own, removed afterwards', (t) => {
    const root = scratch(t);
    // The reporter records the results destination it was given, then works as usual.
    fs.renameSync(path.join(root, 'tools', 'strict-reporter.cjs'), path.join(root, 'tools', 'strict-reporter-real.cjs'));
    write(root, 'tools/strict-reporter.cjs', "'use strict';\nconst fs = require('node:fs');\nconst path = require('node:path');\n"
      + "const option = '--test-reporter-destination=';\n"
      + "const dest = process.execArgv.filter((a) => a.startsWith(option)).map((a) => a.slice(option.length)).find((d) => d.endsWith('results.json'));\n"
      + "fs.appendFileSync(path.join(path.dirname(module.filename), '..', 'destinations.txt'), `${dest}\\n`);\n"
      + "module.exports = require('./strict-reporter-real.cjs');\n");
    const tmp = tempDir(t, 'results tmp ');
    const env = { TMPDIR: tmp, TMP: tmp, TEMP: tmp };
    assert.equal(run(root, ['--strict', 'dreams'], env).status, 0, 'first run');
    write(root, 'tests/dreams/fails.test.js', "const { test } = require('node:test');\ntest('fails on purpose', () => { throw new Error('x'); });\n");
    assert.notEqual(run(root, ['--strict', 'dreams'], env).status, 0, 'second run, failing');
    const destinations = fs.readFileSync(path.join(root, 'destinations.txt'), 'utf8').trim().split('\n');
    assert.equal(destinations.length, 2);
    assert.notEqual(path.dirname(destinations[0]), path.dirname(destinations[1]), 'a different directory for each run');
    for (const dest of destinations) {
      assert.equal(path.dirname(path.dirname(dest)), tmp, 'inside the temp directory of that run');
      assert.ok(!fs.existsSync(path.dirname(dest)), `removed after the run: ${dest}`);
    }
    assert.deepEqual(fs.readdirSync(tmp), [], 'nothing left in the temp directory, after success and after failure');
  });
});
