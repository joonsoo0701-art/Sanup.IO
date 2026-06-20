/* =============================================================================
 *  GEAR & CIRCUIT FACTORY  —  game.js
 *  Main loop: fixed-step simulation, canvas rendering, UI refresh, autosave.
 * ========================================================================== */
(function (root) {
  'use strict';
  const Engine = root.Engine, Render = root.Render, UI = root.UI, CONFIG = Engine.CONFIG;

  const GAME = { st: null, speed: 1 };
  let canvas, ctx, acc = 0, last = 0, saveAcc = 0, uiAcc = 0;
  let prevLifetime = 0, wasWon = false;

  /* ---- persistence ----------------------------------------------------- */
  function save() {
    try { localStorage.setItem(CONFIG.saveKey, Engine.serialize(GAME.st)); } catch (e) {}
  }
  function load() {
    try { const j = localStorage.getItem(CONFIG.saveKey); if (j) return Engine.deserialize(j); } catch (e) {}
    return null;
  }
  const api = {
    st: () => GAME.st,
    save,
    doExport: () => Engine.exportCode(GAME.st),
    doImport: code => { const s = Engine.importCode(code); if (s) { GAME.st = s; prevLifetime = s.lifetimeEarnings; save(); return true; } return false; },
    reset: () => { GAME.st = Engine.newState(); prevLifetime = 0; wasWon = false; save(); },
    setSpeed: s => { GAME.speed = s; },
    getSpeed: () => GAME.speed,
  };

  /* ---- canvas sizing --------------------------------------------------- */
  function resize() {
    const dpr = Math.min(2, root.devicePixelRatio || 1);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /* ---- main loop ------------------------------------------------------- */
  function frame(now) {
    const dtReal = Math.min(0.25, (now - last) / 1000 || 0); last = now;
    const dt = dtReal * GAME.speed;

    // fixed-step simulation
    if (GAME.speed > 0) {
      acc += dt;
      const step = 1 / CONFIG.tickHz;
      let guard = 0;
      while (acc >= step && guard++ < 600) { Engine.tick(GAME.st, step); acc -= step; }
    }

    // money pop-ups follow realized sales (lifetimeEarnings only grows on sales)
    const dEarn = GAME.st.lifetimeEarnings - prevLifetime;
    if (dEarn > 0) Render.noteIncome(dEarn);
    prevLifetime = GAME.st.lifetimeEarnings;

    // win
    if (GAME.st.won && !wasWon) { wasWon = true; UI.winModal(); }

    // render every frame, refresh UI ~15Hz
    Render.update(Math.min(0.05, dtReal), GAME.st, Engine);
    Render.draw(ctx, GAME.st, Engine);
    uiAcc += dtReal;
    if (uiAcc >= 1 / 15) { UI.refresh(); uiAcc = 0; }

    // autosave
    saveAcc += dtReal;
    if (saveAcc >= CONFIG.autosaveEverySec) { save(); saveAcc = 0; }

    requestAnimationFrame(frame);
  }

  /* ---- boot ------------------------------------------------------------ */
  function boot() {
    canvas = document.getElementById('factory');
    ctx = canvas.getContext('2d');
    GAME.st = load() || Engine.newState();
    prevLifetime = GAME.st.lifetimeEarnings; wasWon = !!GAME.st.won;
    resize();
    root.addEventListener('resize', resize);
    UI.init(api);
    // keyboard: space = pause toggle
    root.addEventListener('keydown', e => {
      if (e.code === 'Space' && e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') {
        e.preventDefault();
        GAME.speed = GAME.speed === 0 ? 1 : 0;
        document.querySelectorAll('.speed button').forEach(x => x.classList.toggle('sel', +x.dataset.speed === GAME.speed));
      }
    });
    root.addEventListener('beforeunload', save);
    last = performance.now();
    requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  root.GAME = GAME;
})(typeof window !== 'undefined' ? window : globalThis);
