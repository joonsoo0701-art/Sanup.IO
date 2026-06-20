/* Headless DOM smoke test via jsdom. Boots the real page, stubs canvas, drives
 * frames, and clicks real UI controls to catch runtime wiring bugs.
 * Run: node test/dom.js */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const root = path.join(__dirname, '..');

let errors = 0;
const vc = new VirtualConsole();
vc.on('jsdomError', e => { errors++; console.error('jsdomError:', (e.detail && (e.detail.stack || e.detail)) || e.message); });

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'dangerously', virtualConsole: vc });
const { window } = dom;
const { document } = window;

// ---- stubs ---------------------------------------------------------------
let raf = null, clk = 0;
window.requestAnimationFrame = cb => { raf = cb; return 1; };
window.cancelAnimationFrame = () => {};
window.performance = { now: () => clk };       // manual monotonic clock
window.devicePixelRatio = 2;
const mem = {};
window.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
if (!window.btoa) window.btoa = s => Buffer.from(s, 'binary').toString('base64');
if (!window.atob) window.atob = s => Buffer.from(s, 'base64').toString('binary');

// canvas 2d context mock
const grad = { addColorStop() {} };
function makeCtx() {
  const store = {};
  return new Proxy(store, {
    get(t, p) {
      if (p === 'createLinearGradient' || p === 'createRadialGradient') return () => grad;
      if (p === 'measureText') return () => ({ width: 8 });
      if (p in t) return t[p];
      return () => {};                 // no-op for any drawing method
    },
    set(t, p, v) { t[p] = v; return true; },
  });
}
const ctx = makeCtx();
window.HTMLCanvasElement.prototype.getContext = function () { ctx.canvas = this; return ctx; };

// ---- errors --------------------------------------------------------------
window.addEventListener('error', e => { errors++; console.error('window error:', e.error && e.error.stack || e.message); });

// ---- load scripts in order (real <script> tags so window globals resolve) -
['js/util.js', 'js/data.js', 'js/engine.js', 'js/render.js', 'js/ui.js', 'js/game.js']
  .forEach(f => {
    const s = document.createElement('script');
    s.textContent = fs.readFileSync(path.join(root, f), 'utf8');
    document.body.appendChild(s);
  });
// game.js may defer boot() until DOMContentLoaded
if (window.GAME && !window.GAME.st) document.dispatchEvent(new window.Event('DOMContentLoaded'));

function step(ms) { clk += (ms || 80); const cb = raf; raf = null; if (cb) { try { cb(clk); } catch (e) { errors++; console.error('frame error:', e.stack); } } }
function frames(n, ms) { for (let i = 0; i < n; i++) step(ms || 80); }

console.log('booted; GAME exists:', !!window.GAME, '| active:', window.GAME && window.GAME.st.active);

// drive a few frames (game starts paused-modal but loop runs)
frames(10);

// close intro modal
const ok = document.getElementById('okGo'); if (ok && ok.onclick) ok.onclick();

// buy a water wheel + some looms via the real build buttons
function clickBuy(rowName, which) {
  const rows = [...document.querySelectorAll('#panelBuild .row')];
  const row = rows.find(r => r.querySelector('.nm') && r.querySelector('.nm').textContent.includes(rowName));
  if (!row) { console.error('row not found:', rowName); errors++; return; }
  const btns = row.querySelectorAll('.buy button');
  const b = [...btns].find(x => x.textContent === (which || '+1'));
  if (b && b.onclick) b.onclick();
}
clickBuy('수차', '+1');
clickBuy('베틀', '+10');
clickBuy('제지기', '+1');
frames(40);

console.log('after buying: money', Math.round(window.GAME.st.money),
  '| looms', window.GAME.st.ind.light.machines.loom,
  '| cloth stock', Math.round(window.GAME.st.ind.light.stock.cloth || 0),
  '| cloth prof', Math.round(window.GAME.st.prof.cloth));

// switch tabs
['prod', 'auto', 'res', 'build'].forEach(t => {
  const b = [...document.querySelectorAll('.tabs button')].find(x => x.dataset.tab === t);
  if (b && b.onclick) b.onclick();
  frames(3);
});

// gear slider
const slider = document.querySelector('#powerPanel input[type=range]');
if (slider) { slider.value = '0.5'; slider.oninput && slider.oninput(); frames(5); }

// add an automation controller (build panel must be active again -> go auto)
[...document.querySelectorAll('.tabs button')].find(x => x.dataset.tab === 'auto').onclick();
frames(2);
const add = document.querySelector('#afAdd'); if (add && add.onclick) add.onclick();
frames(5);
console.log('controllers:', window.GAME.st.ind.light.controllers.length);

// research: buy a speed upgrade if affordable
window.GAME.st.research = 999;
[...document.querySelectorAll('.tabs button')].find(x => x.dataset.tab === 'res').onclick();
frames(2);
const upBtn = document.querySelector('#panelRes .row .buy button'); if (upBtn && upBtn.onclick) upBtn.onclick();
console.log('speed upgrade lvl:', window.GAME.st.upgrades.speed);

// fast-forward a lot to reach next industry & open it
window.GAME.speed = 4;
for (let i = 0; i < 400 && !window.Engine.checkUnlock(window.GAME.st); i++) frames(5, 250);
const avail = window.Engine.checkUnlock(window.GAME.st);
console.log('next industry available:', avail ? avail.name : 'no', '| lifetime', Math.round(window.GAME.st.lifetimeEarnings));
if (avail) {
  window.GAME.st.money += avail.invest;             // ensure affordable
  const ub = document.getElementById('btnUnlock'); window.GAME.speed = 1; frames(2);
  if (ub && ub.onclick) ub.onclick();
  console.log('opened:', window.GAME.st.active, '| unlockedCount', window.GAME.st.unlockedCount);
  frames(10);
}

// refresh many frames to exercise render/ui across an unlocked, possibly hazardous industry
frames(30);

console.log('\nTOTAL ERRORS:', errors);
process.exit(errors ? 1 : 0);
