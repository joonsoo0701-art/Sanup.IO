/* =============================================================================
 *  GEAR & CIRCUIT FACTORY  —  engine.js
 *  Pure simulation core. No DOM. Operates on a plain `state` object so it can be
 *  serialized for save/load and exercised head-less under Node for balancing.
 *
 *  Two coupled power systems per industry:
 *    • Mechanical bus  — sources produce torque@rpm, a gear ratio trades
 *      rpm <-> torque, machines need a minimum rpm and draw shared torque.
 *    • Electric grid   — generators supply watts (standalone, or mech-driven
 *      converting bus torque), machines & coolers draw watts.
 *  Generators bridge rotation -> electricity; some "sources" are electric
 *  motors that bridge electricity -> rotation.
 * ========================================================================== */
(function (root) {
  'use strict';

  const DATA = (typeof module !== 'undefined' && module.exports)
    ? require('./data.js') : root.DATA;
  const { CONFIG, INDUSTRIES, PRODUCTS, MACHINES } = DATA;

  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const log10 = x => Math.log(x) / Math.LN10;

  /* ---- Economy helpers ---------------------------------------------------- */
  function qualityGrade(prof) {
    let g = 0;
    for (const t of CONFIG.qualityThresholds) if (prof >= t) g++;
    return g; // 0..4
  }
  function skillSpeed(prof) {
    const f = log10(1 + prof) / log10(1 + CONFIG.masteryAt);
    return 1 + CONFIG.skillSpeedCap * clamp(f, 0, 1);
  }
  function skillSave(prof) {
    const f = log10(1 + prof) / log10(1 + CONFIG.masteryAt);
    return CONFIG.skillSaveCap * clamp(f, 0, 1);
  }
  function sellPrice(st, productId) {
    const p = PRODUCTS[productId];
    const prof = st.prof[productId] || 0;
    const q = CONFIG.quality[qualityGrade(prof)].mult;
    const demand = st.demand[productId] || 1;
    return p.base * q * demand;
  }

  /* ---- Fresh state -------------------------------------------------------- */
  function freshIndustryState(ind) {
    const S = {
      gear: 1.0,
      sources: {}, gens: {}, machines: {}, enabled: {}, autosell: {},
      stock: {}, reserve: {}, controllers: [], hazard: 0, downtime: 0,
    };
    ind.sources.forEach(s => { S.sources[s.id] = 0; });
    ind.generators.forEach(g => { S.gens[g.id] = 0; });
    ind.machines.forEach(m => {
      S.machines[m.id] = 0;
      S.enabled[m.id] = true;
      if (m.output) { S.stock[m.output] = 0; S.autosell[m.output] = true; S.reserve[m.output] = 0; }
    });
    return S;
  }

  function newState() {
    const st = {
      version: 3,
      money: CONFIG.startMoney,
      lifetimeEarnings: 0,
      research: 0,
      time: 0,
      active: INDUSTRIES[0].id,
      unlockedCount: 1,
      prof: {},
      demand: {},
      ind: {},
      upgrades: { speed: 0, gearEff: 0, autoSlots: 0, market: 0 },
      dyson: 0,
      stats: { incidents: 0, peakMoney: CONFIG.startMoney, unitsSold: 0, sales: 0 },
      events: [],          // active events {id,name,until,...}
      log: [],
      _eventTimer: 0,
      won: false,
    };
    Object.values(PRODUCTS).forEach(p => { st.prof[p.id] = 0; st.demand[p.id] = 1.0; });
    // First industry is open from the start.
    st.ind[INDUSTRIES[0].id] = freshIndustryState(INDUSTRIES[0]);
    st.ind[INDUSTRIES[0].id].sources[INDUSTRIES[0].sources[0].id] = 1; // free hand-crank
    return st;
  }

  function logMsg(st, type, text) {
    st.log.unshift({ t: st.time, type, text });
    if (st.log.length > 60) st.log.pop();
  }

  /* ---- Power resolution for one industry ---------------------------------- */
  function resolvePower(ind, S, st) {
    const gearEff = CONFIG.gearEfficiency * (1 + 0.04 * st.upgrades.gearEff);
    const gear = clamp(S.gear, CONFIG.gearMin, CONFIG.gearMax);

    let selfTorque = 0, repRPM = 0;
    let elecSrcW = 0, elecSrcTorque = 0, elecSrcRPM = 0;
    for (const src of ind.sources) {
      const n = S.sources[src.id] || 0; if (!n) continue;
      if (src.drive === 'elec') {
        elecSrcW += src.watts * n; elecSrcTorque += src.torque * n;
        elecSrcRPM = Math.max(elecSrcRPM, src.rpm);
      } else {
        selfTorque += src.torque * n; repRPM = Math.max(repRPM, src.rpm);
      }
    }

    // Mechanical generators convert (geared) self torque into watts.
    let selfBus = selfTorque / gear * gearEff;
    let mechgenClaim = 0, mechgenW = 0, standalone = 0;
    for (const g of ind.generators) {
      const n = S.gens[g.id] || 0; if (!n) continue;
      if (g.kind === 'mechgen') {
        const want = g.torqueDraw * n;
        const claim = Math.min(want, Math.max(0, selfBus - mechgenClaim));
        mechgenClaim += claim; mechgenW += g.wattsPerTorque * claim;
      } else if (g.kind === 'standalone') {
        standalone += g.watts * n;
      }
    }
    if (hasEvent(st, 'blackout')) standalone *= 0.5;   // event: external power array dips
    const gridSupply = standalone + mechgenW;

    // Electric-motor "sources" draw grid power (priority) and add bus torque.
    let srcFrac = 1;
    if (elecSrcW > 0) srcFrac = clamp(gridSupply / elecSrcW, 0, 1);
    const gridForMachines = Math.max(0, gridSupply - elecSrcW * srcFrac);

    if (elecSrcRPM > 0) repRPM = Math.max(repRPM, elecSrcRPM);
    const busRPM = repRPM * gear;
    let busTorque = (selfBus - mechgenClaim) + (elecSrcTorque * srcFrac) / gear * gearEff;
    busTorque = Math.max(0, busTorque);

    return { busRPM, busTorque, gridSupply, gridForMachines, repRPM, gear };
  }

  /* ---- Pull a linked (upstream) product from any industry stock ----------- */
  function totalStock(st, productId) {
    let s = 0;
    for (const id in st.ind) s += st.ind[id].stock[productId] || 0;
    return s;
  }
  function consumeStock(st, productId, qty) {
    let need = qty;
    for (const id in st.ind) {
      const stk = st.ind[id].stock;
      if (!(productId in stk) || stk[productId] <= 0) continue;
      const take = Math.min(stk[productId], need);
      stk[productId] -= take; need -= take;
      if (need <= 0) break;
    }
    return qty - need;
  }

  /* ---- Automation controllers ---------------------------------------------
   *  A controller reads a signal (sensor/comparator), and enables or disables a
   *  target machine group — the building block for AND/OR/interlock logic. */
  function evalControllers(ind, S, st) {
    for (const c of S.controllers) {
      let v = 0;
      if (c.signal === 'stock') v = totalStock(st, c.product);
      else if (c.signal === 'hazard') v = S.hazard;
      else if (c.signal === 'money') v = st.money;
      else if (c.signal === 'power') v = (S._power ? S._power.gridForMachines : 0);
      const cond = c.op === '>' ? v > c.value : v < c.value; // comparator output
      // action 'enable'  => machine ON  while condition true
      // action 'disable' => machine OFF while condition true (e.g. SCRAM interlock)
      S.enabled[c.target] = c.action === 'enable' ? cond : !cond;
    }
  }

  /* ---- Simulate one industry for dt seconds ------------------------------- */
  function simIndustry(ind, st, dt) {
    const S = st.ind[ind.id];
    if (!S) return;
    if (S.downtime > 0) S.downtime = Math.max(0, S.downtime - dt);

    const P = resolvePower(ind, S, st);
    S._power = P;                 // cache for UI + 'power' signal
    evalControllers(ind, S, st);  // sensors/comparators may react to power & hazard

    const hazard = ind.hazard;
    const speedUp = 1 + 0.05 * st.upgrades.speed;
    const rawMult = hasEvent(st, 'spike') ? 1.5 : 1; // event: material price surge
    const down = S.downtime > 0;

    // Torque / watt demand from currently-running machines.
    let tDemand = 0, wDemand = 0, coolPower = 0, coolerW = 0;
    for (const m of ind.machines) {
      const n = S.machines[m.id] || 0; if (!n || !S.enabled[m.id]) continue;
      if (m.cooler) { wDemand += m.watts * n; coolerW += m.watts * n; continue; }
      if (m.drive === 'mech') tDemand += m.reqTorque * n;
      else wDemand += m.watts * n;
    }
    const torqueFactor = tDemand > 0 ? clamp(P.busTorque / tDemand, 0, 1) : 1;
    const elecFactor = wDemand > 0 ? clamp(P.gridForMachines / wDemand, 0, 1) : 1;
    S._mechEff = torqueFactor; S._elecEff = elecFactor;
    S._tDemand = tDemand; S._wDemand = wDemand;

    let heatGen = 0;
    // Coolers first (so their effect applies this tick).
    for (const m of ind.machines) {
      if (!m.cooler) continue;
      const n = S.machines[m.id] || 0; if (!n || !S.enabled[m.id]) continue;
      coolPower += (hazard ? hazard.coolPower : 0) * n * elecFactor;
    }

    // Producing machines.
    for (const m of ind.machines) {
      if (m.cooler || !m.output) continue;
      const n = S.machines[m.id] || 0;
      if (!n || !S.enabled[m.id] || down) { continue; } // post-incident downtime halts output

      let eff;
      if (m.drive === 'mech') {
        const rpmFactor = P.busRPM >= m.reqRPM ? 1 : P.busRPM / m.reqRPM;
        eff = rpmFactor * torqueFactor;
      } else {
        eff = elecFactor;
      }
      if (eff <= 0) continue;

      const prof = st.prof[m.output] || 0;
      const spd = skillSpeed(prof) * speedUp;
      const save = skillSave(prof);
      let units = n * m.rate * eff * spd * dt;
      if (units <= 0) continue;

      // Limit by inputs.  perUnitRaw = buyable-material cost to make ONE unit.
      let perUnitRaw = 0;
      for (const inp of m.inputs) {
        const qty = inp.qty * (1 - save);
        if (inp.buy != null) {
          perUnitRaw += qty * inp.buy * rawMult;     // raw material — buyable
        } else {
          const avail = totalStock(st, inp.item);
          const maxByInput = qty > 0 ? avail / qty : Infinity;
          if (maxByInput < units) units = maxByInput; // upstream bottleneck
        }
      }
      if (units <= 1e-9) continue;

      // Throttle to what we can afford in raw materials.
      if (perUnitRaw > 0) {
        const affordable = st.money / perUnitRaw;
        if (affordable < units) units = Math.max(0, affordable);
      }
      if (units <= 1e-9) continue;

      // Pay raw, consume links.
      st.money -= perUnitRaw * units;
      for (const inp of m.inputs) {
        if (inp.buy != null) continue;
        consumeStock(st, inp.item, inp.qty * (1 - save) * units);
      }

      // Produce.
      S.stock[m.output] = (S.stock[m.output] || 0) + units;
      st.prof[m.output] = (st.prof[m.output] || 0) + units;
      heatGen += (m.heat || 0) * (hazard ? hazard.perRun : 0) * units;
      st.research += sellPrice(st, m.output) * units * CONFIG.researchPerValue * (1 + 0.1 * st.upgrades.market);
    }

    // Hazard accounting.
    if (hazard) {
      S.hazard = Math.max(0, S.hazard + heatGen * dt * 6 - coolPower * dt);
      if (S.hazard >= hazard.limit) {
        const loss = st.money * hazard.penalty;
        st.money -= loss;
        S.hazard = hazard.limit * 0.3;
        S.downtime = hazard.meltdown ? 8 : 4;
        st.stats.incidents++;
        logMsg(st, 'danger', `${ind.name}: ${hazard.label} 발생! 손실 ${Math.round(loss).toLocaleString()}원`);
      }
    }
  }

  /* ---- Auto-sell surplus (after all industries produced/consumed) --------- */
  function autoSell(st, dt) {
    let earned = 0;
    for (const ind of INDUSTRIES) {
      const S = st.ind[ind.id]; if (!S) continue;
      for (const p of ind.products) {
        if (!S.autosell[p.id]) continue;
        const reserve = S.reserve[p.id] || 0;
        const sellNow = (S.stock[p.id] || 0) - reserve;
        if (sellNow <= 0) continue;
        const price = sellPrice(st, p.id);
        const rev = sellNow * price;
        S.stock[p.id] -= sellNow;
        st.money += rev; earned += rev;
        st.stats.unitsSold += sellNow; st.stats.sales++;
        // Selling a lot softly depresses demand; idle products recover.
        st.demand[p.id] = clamp((st.demand[p.id] || 1) - sellNow * 0.00002, CONFIG.demandMin, CONFIG.demandMax);
      }
    }
    if (earned > 0) st.lifetimeEarnings += earned;
    st.money = Math.max(0, st.money);
    st.stats.peakMoney = Math.max(st.stats.peakMoney, st.money);
  }

  /* ---- Market demand drift & random events -------------------------------- */
  function tickMarket(st, dt) {
    for (const id in st.demand) {
      const target = 1 + (Math.sin(st.time * 0.05 + id.length) * 0.15);
      st.demand[id] += (target - st.demand[id]) * CONFIG.demandDrift * dt
        + (Math.random() - 0.5) * 0.01 * dt;
      st.demand[id] = clamp(st.demand[id], CONFIG.demandMin, CONFIG.demandMax);
    }
    // Expire events.
    st.events = st.events.filter(e => e.until > st.time);

    st._eventTimer += dt;
    if (st._eventTimer >= CONFIG.eventCheckSec) {
      st._eventTimer = 0;
      if (Math.random() < CONFIG.eventChance) triggerEvent(st);
    }
  }

  const EVENTS = [
    { id: 'boom', name: '시장 호황', dur: 30, apply: st => { for (const k in st.demand) st.demand[k] = Math.min(CONFIG.demandMax, st.demand[k] * 1.25); },
      msg: '시장 호황! 모든 제품 수요 급등' },
    { id: 'crash', name: '수요 침체', dur: 30, apply: st => { for (const k in st.demand) st.demand[k] = Math.max(CONFIG.demandMin, st.demand[k] * 0.8); },
      msg: '수요 침체… 가격이 잠시 내려갑니다' },
    { id: 'blackout', name: '정전', dur: 18, apply: () => {}, flag: 'blackout',
      msg: '정전 발생! 외부 전원 어레이 출력 저하' },
    { id: 'spike', name: '원자재 가격 급등', dur: 25, apply: () => {}, flag: 'spike',
      msg: '원자재 가격 급등! 매입 비용 상승' },
  ];
  function triggerEvent(st) {
    const e = EVENTS[Math.floor(Math.random() * EVENTS.length)];
    e.apply(st);
    st.events.push({ id: e.id, name: e.name, until: st.time + e.dur, flag: e.flag });
    logMsg(st, e.id === 'boom' ? 'good' : 'warn', e.msg);
  }
  function hasEvent(st, flag) { return st.events.some(e => e.flag === flag); }

  /* ---- Progression -------------------------------------------------------- */
  function checkUnlock(st) {
    if (st.unlockedCount >= INDUSTRIES.length) return null;
    const goal = INDUSTRIES[st.unlockedCount - 1].goal;
    if (st.lifetimeEarnings >= goal) return INDUSTRIES[st.unlockedCount]; // available to open
    return null;
  }
  function openNextIndustry(st) {
    const next = checkUnlock(st);
    if (!next) return false;
    if (st.money < next.invest) return false;
    st.money -= next.invest;
    st.ind[next.id] = freshIndustryState(next);
    st.ind[next.id].sources[next.sources[0].id] = 1;
    st.unlockedCount++;
    st.active = next.id;
    logMsg(st, 'good', `새 산업 개설: ${next.emoji} ${next.name}`);
    return true;
  }

  /* ---- Master tick -------------------------------------------------------- */
  function tick(st, dt) {
    if (st.won) { st.time += dt; return; }
    st.time += dt;
    for (let i = 0; i < st.unlockedCount; i++) simIndustry(INDUSTRIES[i], st, dt);
    autoSell(st, dt);
    tickMarket(st, dt);

    // Dyson sphere endgame: feed segments into the megastructure.
    if (st.ind.star && st.unlockedCount >= 7) {
      // (manual contribution handled via action; check win)
      if (st.dyson >= INDUSTRIES[6].dyson.target && !st.won) {
        st.won = true;
        logMsg(st, 'good', '🌟 다이슨 스피어 완성! 문명이 항성을 감쌌습니다.');
      }
    }
  }

  /* ---- Player actions ----------------------------------------------------- */
  function effectiveCost(base, owned) {
    // Gentle cost scaling so expansion stays meaningful but affordable.
    return Math.ceil(base * Math.pow(1.18, owned));
  }
  const Actions = {
    buySource(st, indId, srcId) {
      const ind = INDUSTRIES.find(i => i.id === indId); const S = st.ind[indId];
      const src = ind.sources.find(s => s.id === srcId);
      const cost = effectiveCost(src.cost, S.sources[srcId] || 0);
      if (src.cost === 0 || st.money >= cost) { if (src.cost) st.money -= cost; S.sources[srcId]++; return true; }
      return false;
    },
    buyGen(st, indId, genId) {
      const ind = INDUSTRIES.find(i => i.id === indId); const S = st.ind[indId];
      const g = ind.generators.find(x => x.id === genId);
      const cost = effectiveCost(g.cost, S.gens[genId] || 0);
      if (st.money >= cost) { st.money -= cost; S.gens[genId]++; return true; } return false;
    },
    buyMachine(st, indId, mId) {
      const ind = INDUSTRIES.find(i => i.id === indId); const S = st.ind[indId];
      const m = ind.machines.find(x => x.id === mId);
      const cost = effectiveCost(m.cost, S.machines[mId] || 0);
      if (st.money >= cost) { st.money -= cost; S.machines[mId]++;
        // auto-raise reserves for intermediates so chains don't starve
        for (const inp of m.inputs) if (inp.buy == null) {
          const owner = INDUSTRIES.find(i => i.products.some(p => p.id === inp.item));
          if (owner && st.ind[owner.id]) st.ind[owner.id].reserve[inp.item] = Math.max(st.ind[owner.id].reserve[inp.item] || 0, 50);
        }
        return true; }
      return false;
    },
    sellMachine(st, indId, mId) {
      const ind = INDUSTRIES.find(i => i.id === indId); const S = st.ind[indId];
      if ((S.machines[mId] || 0) <= 0) return false;
      const m = ind.machines.find(x => x.id === mId);
      const cost = effectiveCost(m.cost, (S.machines[mId] - 1));
      S.machines[mId]--; st.money += Math.floor(cost * 0.5); return true;
    },
    setGear(st, indId, g) { st.ind[indId].gear = clamp(g, CONFIG.gearMin, CONFIG.gearMax); },
    toggleEnabled(st, indId, mId) { const S = st.ind[indId]; S.enabled[mId] = !S.enabled[mId]; },
    toggleAutosell(st, indId, pId) { const S = st.ind[indId]; S.autosell[pId] = !S.autosell[pId]; },
    setReserve(st, indId, pId, v) { st.ind[indId].reserve[pId] = Math.max(0, v | 0); },
    sellStock(st, indId, pId) {
      const S = st.ind[indId]; const q = S.stock[pId] || 0; if (q <= 0) return 0;
      const rev = q * sellPrice(st, pId); S.stock[pId] = 0; st.money += rev;
      st.lifetimeEarnings += rev; st.stats.unitsSold += q; return rev;
    },
    addController(st, indId, c) {
      const S = st.ind[indId];
      const max = 2 + st.upgrades.autoSlots;
      if (S.controllers.length >= max) return false;
      S.controllers.push(Object.assign({ id: 'c' + Date.now() + Math.random().toString(36).slice(2, 5) }, c));
      return true;
    },
    removeController(st, indId, cid) {
      const S = st.ind[indId]; S.controllers = S.controllers.filter(c => c.id !== cid);
    },
    setActive(st, indId) { if (st.ind[indId]) st.active = indId; },
    openNextIndustry(st) { return openNextIndustry(st); },
    buyUpgrade(st, key) {
      const lvl = st.upgrades[key] || 0;
      const cost = Math.ceil(20 * Math.pow(2.6, lvl));
      if (st.research >= cost) { st.research -= cost; st.upgrades[key] = lvl + 1; return true; }
      return false;
    },
    upgradeCost(st, key) { return Math.ceil(20 * Math.pow(2.6, st.upgrades[key] || 0)); },
    contributeDyson(st) {
      const S = st.ind.star; if (!S) return false;
      const have = Math.floor(S.stock.segment || 0);
      if (have < 1) return false;
      const give = have;
      S.stock.segment -= give; st.dyson += give;
      logMsg(st, 'good', `다이슨 스피어 +${give} 세그먼트 (${st.dyson}/${INDUSTRIES[6].dyson.target})`);
      if (st.dyson >= INDUSTRIES[6].dyson.target) { st.won = true; logMsg(st, 'good', '🌟 다이슨 스피어 완성!'); }
      return true;
    },
  };

  /* ---- Save / load -------------------------------------------------------- */
  function serialize(st) { return JSON.stringify(st); }
  function deserialize(json) {
    try {
      const loaded = JSON.parse(json);
      const base = newState();
      // Shallow-merge into a fresh state for forward-compatibility.
      const merged = Object.assign(base, loaded);
      merged.prof = Object.assign(base.prof, loaded.prof || {});
      merged.demand = Object.assign(base.demand, loaded.demand || {});
      merged.upgrades = Object.assign(base.upgrades, loaded.upgrades || {});
      merged.stats = Object.assign(base.stats, loaded.stats || {});
      merged.ind = loaded.ind || base.ind;
      return merged;
    } catch (e) { return null; }
  }
  function exportCode(st) {
    const json = serialize(st);
    if (typeof btoa !== 'undefined') return btoa(unescape(encodeURIComponent(json)));
    return Buffer.from(json, 'utf8').toString('base64');
  }
  function importCode(code) {
    try {
      const json = (typeof atob !== 'undefined')
        ? decodeURIComponent(escape(atob(code.trim())))
        : Buffer.from(code.trim(), 'base64').toString('utf8');
      return deserialize(json);
    } catch (e) { return null; }
  }

  const Engine = {
    CONFIG, INDUSTRIES, PRODUCTS, MACHINES,
    newState, tick, Actions,
    qualityGrade, skillSpeed, skillSave, sellPrice,
    resolvePower, totalStock, checkUnlock, effectiveCost, hasEvent,
    serialize, deserialize, exportCode, importCode,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Engine;
  else root.Engine = Engine;
})(typeof window !== 'undefined' ? window : globalThis);
