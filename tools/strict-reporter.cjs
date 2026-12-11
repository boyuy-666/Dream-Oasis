/**
 * node:test reporter used by `node tools/run-tests.cjs --strict <category>`. Development only.
 *
 * It collects structured events of Node's test runner and writes them as one JSON document to its
 * reporter destination; `run-tests.cjs` then validates them (see validateStrictResults there). It
 * reads no human-readable output.
 * - `test:summary` events: one per test file that ran tests (with its absolute `file`), plus one
 *   overall summary (without `file`). Node.js 22.10.0 or later emits them; on an older version
 *   none arrive and the strict check fails.
 * - Skipped and todo suites (`describe.skip`, `describe.todo`, `{ skip }` / `{ todo }` on a
 *   suite): Node does not count a skipped suite, or the tests inside it, in any summary, so the
 *   suite-level `test:pass` / `test:fail` events are counted here.
 */
'use strict';

const marked = (flag) => flag !== undefined && flag !== false;

module.exports = async function* strictReporter(source) {
  const summaries = [];
  let skippedSuites = 0;
  let todoSuites = 0;
  for await (const event of source) {
    if (event.type === 'test:summary') {
      const { file, counts, success } = event.data;
      summaries.push({ file: file ?? null, counts, success });
    } else if ((event.type === 'test:pass' || event.type === 'test:fail') && event.data.details?.type === 'suite') {
      if (marked(event.data.skip)) skippedSuites += 1;
      if (marked(event.data.todo)) todoSuites += 1;
    }
  }
  yield `${JSON.stringify({ format: 'dream-oasis-test-summaries', version: 2, summaries, skippedSuites, todoSuites })}\n`;
};
