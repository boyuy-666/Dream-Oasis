/**
 * Lets Node's built-in test runner load the app's TypeScript sources: `.ts`/`.tsx` files are
 * transpiled on the fly with the project's own `typescript` package (no type checking here;
 * `npm run typecheck` does that) and `@/…` imports resolve to `src/…`, as in Metro.
 * Every test file requires this first.
 */
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const ROOT = path.resolve(path.dirname(module.filename), '..', '..');

const originalResolve = Module._resolveFilename;
Module._resolveFilename = function resolve(request, parent, ...rest) {
  if (request.startsWith('@/')) {
    const base = path.join(ROOT, 'src', request.slice(2));
    for (const ext of ['.ts', '.tsx', '/index.ts']) {
      if (fs.existsSync(base + ext)) return base + ext;
    }
  }
  return originalResolve.call(this, request, parent, ...rest);
};

for (const ext of ['.ts', '.tsx']) {
  require.extensions[ext] = (module, file) => {
    const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      fileName: file,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
    });
    module._compile(outputText, file);
  };
}

/** Absolute path of a file in the repository. */
const repo = (...parts) => path.join(ROOT, ...parts);

module.exports = { ROOT, repo };
