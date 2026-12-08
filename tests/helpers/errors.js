// Generic error-assertion helpers (not a test file). No dependency on application modules.

/**
 * Runs `fn` synchronously and returns what it threw: `null` if nothing, the error's `code` if it
 * is an instance of `ErrorClass`, otherwise `String(error)` (so an unexpected error type shows up
 * in the assertion message instead of passing as a code).
 */
function syncErrorCode(fn, ErrorClass) {
  try { fn(); return null; } catch (e) { return e instanceof ErrorClass ? e.code : String(e); }
}

module.exports = { syncErrorCode };
