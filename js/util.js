/* =============================================================================
 *  GEAR & CIRCUIT FACTORY  —  util.js   (shared formatting helpers)
 * ========================================================================== */
(function (root) {
  'use strict';

  // Korean myriad grouping (만 / 억 / 조) for big numbers, commas for small.
  function abbr(n) {
    const neg = n < 0; n = Math.abs(n);
    let s;
    if (n >= 1e12) s = trim(n / 1e12) + '조';
    else if (n >= 1e8) s = trim(n / 1e8) + '억';
    else if (n >= 1e4) s = trim(n / 1e4) + '만';
    else s = Math.round(n).toLocaleString('en-US');
    return (neg ? '-' : '') + s;
  }
  function trim(x) {
    // up to 1 decimal, drop trailing .0, group the integer part
    const r = Math.round(x * 10) / 10;
    const i = Math.floor(r);
    const dec = Math.round((r - i) * 10);
    const ip = i.toLocaleString('en-US');
    return dec ? ip + '.' + dec : ip;
  }
  function money(n) { return abbr(n) + '원'; }

  // Plain count: integers for whole, 1 decimal for small fractions.
  function num(n) {
    if (n >= 1000) return abbr(n);
    if (n >= 10) return Math.round(n).toString();
    return (Math.round(n * 10) / 10).toString();
  }
  function pct(x) { return Math.round(x * 100) + '%'; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  const Fmt = { abbr, money, num, pct, clamp };
  if (typeof module !== 'undefined' && module.exports) module.exports = Fmt;
  else root.Fmt = Fmt;
})(typeof window !== 'undefined' ? window : globalThis);
