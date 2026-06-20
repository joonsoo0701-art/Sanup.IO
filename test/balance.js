/* Headless balance / smoke test. Run: node test/balance.js
 * Simulates a naive auto-player through all 7 industries and reports the
 * sim-time spent per stage, plus power/quality/hazard sanity checks. */
const E = require('../js/engine.js');
const { Actions, INDUSTRIES } = E;
const fmt = n => Math.abs(n) >= 1e9 ? (n / 1e9).toFixed(1) + 'B'
  : Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1) + 'M'
  : Math.round(n).toLocaleString();

function tickN(st, seconds, dt = 0.2) { for (let i = 0; i < seconds / dt; i++) E.tick(st, dt); }
function power(st, id) { return E.resolvePower(INDUSTRIES.find(i => i.id === id), st.ind[id], st); }

// A crude "auto-player": for the active industry, keep power ahead of demand,
// buy producing machines, and keep hazard cooled.
function play(st) {
  const id = st.active;
  const ind = INDUSTRIES.find(i => i.id === id);
  const S = st.ind[id];
  const P = power(st, id);
  const producers = ind.machines.filter(m => m.output);
  const coolers = ind.machines.filter(m => m.cooler);

  // Keep hazard managed.
  if (ind.hazard) {
    if (S.hazard > ind.hazard.limit * 0.55 && coolers[0]) Actions.buyMachine(st, id, coolers[0].id);
    // safety interlock controller (built once)
    if (!S.controllers.length) {
      const prod = producers.find(m => m.heat) || producers[0];
      Actions.addController(st, id, { signal: 'hazard', op: '>', value: ind.hazard.limit * 0.8, action: 'disable', target: prod.id });
    }
  }
  // Power: if mech bottlenecked buy a source; if elec bottlenecked buy a generator.
  const wantTorque = (S._tDemand || 0) > P.busTorque * 0.9;
  const wantWatt = (S._wDemand || 0) > P.gridForMachines * 0.9;
  if (wantTorque && st.money > ind.sources[0].cost * 1.2) Actions.buySource(st, id, ind.sources[ind.sources.length - 1].id);
  if (wantWatt && ind.generators[0] && st.money > ind.generators[0].cost * 1.2) Actions.buyGen(st, id, ind.generators[0].id);

  // Buy the cheapest producer we can afford, biased to base products.
  for (const m of producers) {
    const cost = E.effectiveCost(m.cost, S.machines[m.id]);
    if (st.money > cost * 3) { Actions.buyMachine(st, id, m.id); break; }
  }
}

let st = E.newState();
Actions.buySource(st, 'light', 'wheel');
let prevLifetime = 0, stageStart = 0, totalT = 0;
const report = [];

for (let stage = 0; stage < INDUSTRIES.length; stage++) {
  const ind = INDUSTRIES[stage];
  const goal = ind.goal;
  let t = 0;
  while (totalT < 6000) {
    tickN(st, 2); t += 2; totalT += 2;
    play(st);
    // open next industry as soon as affordable
    if (E.checkUnlock(st) && st.money > INDUSTRIES[st.unlockedCount].invest * 1.1) {
      Actions.openNextIndustry(st);
    }
    if (st.unlockedCount > stage + 1) break;      // advanced past this stage
    if (goal === Infinity && st.dyson >= ind.dyson.target) break;
    if (goal === Infinity) { // endgame: feed dyson
      if ((st.ind.star.stock.segment || 0) > 1) Actions.contributeDyson(st);
    }
  }
  const P = power(st, ind.id);
  report.push(`${ind.emoji} ${ind.name.padEnd(8)} | ~${String(t).padStart(4)}s | money ${fmt(st.money).padStart(8)} | lifetime ${fmt(st.lifetimeEarnings).padStart(7)} | mechEff ${(st.ind[ind.id]._mechEff||0).toFixed(2)} elecEff ${(st.ind[ind.id]._elecEff||0).toFixed(2)} | hazard ${(st.ind[ind.id].hazard||0).toFixed(0)}`);
  if (st.unlockedCount <= stage + 1 && goal !== Infinity) { report.push(`  >> STUCK on ${ind.name}`); break; }
  if (goal === Infinity) break;
}

console.log('=== FULL PROGRESSION ===');
report.forEach(r => console.log(r));
console.log(`\ntotal sim-time ${totalT}s (~${(totalT/60).toFixed(1)} min)  unlocked ${st.unlockedCount}/7  incidents ${st.stats.incidents}  dyson ${st.dyson}  won ${st.won}`);

// Quality spread of light products (artisan vs scale visibility).
console.log('\nlight grades:', INDUSTRIES[0].products.map(p =>
  `${p.name}=${E.CONFIG.quality[E.qualityGrade(st.prof[p.id])].name}`).join('  '));

// Save round-trip.
const back = E.importCode(E.exportCode(st));
console.log('\nsave round-trip ok:', !!back && Math.round(back.money) === Math.round(st.money) && back.unlockedCount === st.unlockedCount);
console.log('DONE');
