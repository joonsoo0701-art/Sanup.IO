/* =============================================================================
 *  GEAR & CIRCUIT FACTORY  —  ui.js
 *  Builds and live-updates the DOM control panels and wires every interaction
 *  to Engine.Actions. Heavy lists are built once per active industry and then
 *  updated in place each frame (no flicker / focus loss).
 * ========================================================================== */
(function (root) {
  'use strict';
  const Engine = root.Engine, Fmt = root.Fmt;
  const A = Engine.Actions;
  const $ = s => document.querySelector(s);
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };

  let api;                 // { st(), save, doExport, doImport, setSpeed, getSpeed }
  let builtFor = null;     // active industry id panels were built for
  let buildRows = [], prodRows = [], pwr = {};
  const S = () => api.st();

  /* ===================================================================== */
  function init(_api) {
    api = _api;
    // speed
    document.querySelectorAll('.speed button').forEach(b => b.onclick = () => {
      api.setSpeed(+b.dataset.speed);
      document.querySelectorAll('.speed button').forEach(x => x.classList.toggle('sel', x === b));
    });
    $('#btnSave').onclick = () => { api.save(); toast('저장되었습니다 💾'); };
    $('#btnData').onclick = dataModal;
    $('#btnHelp').onclick = helpModal;
    $('#modalX').onclick = closeModal;
    $('#modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };
    document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => switchTab(b.dataset.tab));
    $('#btnUnlock').onclick = doUnlock;
    buildIndustryList();
    rebuildPanels();
    const st = S();
    if (st.time === 0 && st.lifetimeEarnings === 0 && st.unlockedCount === 1) helpModal(true); // intro on fresh game only
  }

  function switchTab(tab) {
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('sel', b.dataset.tab === tab));
    ['build', 'prod', 'auto', 'res'].forEach(t =>
      $('#panel' + t[0].toUpperCase() + t.slice(1)).classList.toggle('hidden', t !== tab));
  }

  /* ---- industry list --------------------------------------------------- */
  function buildIndustryList() {
    const st = S(), box = $('#industryList'); box.innerHTML = '';
    Engine.INDUSTRIES.forEach((ind, i) => {
      const unlocked = i < st.unlockedCount;
      const row = el('div', 'ind' + (ind.id === st.active ? ' active' : '') + (unlocked ? '' : ' locked'));
      row.innerHTML = `<span class="emo">${ind.emoji}</span>
        <span class="nm">${ind.name}<small>${unlocked ? ind.tagline : '🔒 미해금'}</small></span>
        <span class="dot"></span>`;
      if (unlocked) row.onclick = () => { A.setActive(st, ind.id); buildIndustryList(); rebuildPanels(); };
      box.appendChild(row);
    });
  }

  /* ---- rebuild per-industry panels ------------------------------------- */
  function rebuildPanels() {
    const st = S(); const ind = curInd();
    builtFor = st.active;
    buildPowerPanel(ind);
    buildBuildPanel(ind);
    buildProdPanel(ind);
    buildAutoPanel(ind);
    buildResPanel();
  }
  function curInd() { return Engine.INDUSTRIES.find(i => i.id === S().active); }

  /* ---- POWER & GEAR panel --------------------------------------------- */
  function buildPowerPanel(ind) {
    const box = $('#powerPanel'); box.innerHTML = ''; pwr = {};
    const mk = (lbl, key) => { const r = el('div', 'pwrow'); r.innerHTML = `<span>${lbl}</span><b></b>`;
      pwr[key] = r.querySelector('b'); box.appendChild(r); return r; };
    pwr.rpmRow = mk('회전 속도 (RPM)', 'rpm');
    pwr.tqRow = mk('토크 공급 / 수요', 'tq');
    box.appendChild(meter('tq'));
    pwr.wRow = mk('전력 공급 / 수요', 'w');
    box.appendChild(meter('w'));

    const gb = el('div', 'gearbox');
    gb.innerHTML = `<label><span>⚙️ 기어비 (속도 ↔ 토크)</span><b id="gearVal"></b></label>`;
    const slider = el('input'); slider.type = 'range';
    slider.min = Engine.CONFIG.gearMin; slider.max = Engine.CONFIG.gearMax; slider.step = 0.05;
    slider.value = S().ind[ind.id].gear;
    slider.oninput = () => { A.setGear(S(), ind.id, +slider.value); };
    gb.appendChild(slider);
    gb.appendChild(el('div', 'hint', '높이면 빠르지만 토크↓ · 낮추면 느리지만 토크↑'));
    pwr.gearVal = gb.querySelector('#gearVal'); pwr.slider = slider;
    box.appendChild(gb);

    function meter(cls) { const m = el('div', 'meter'); const f = el('div', 'f ' + cls); m.appendChild(f);
      pwr[cls + 'Meter'] = f; return m; }
  }

  /* ---- BUILD panel ----------------------------------------------------- */
  function buildBuildPanel(ind) {
    const box = $('#panelBuild'); box.innerHTML = ''; buildRows = [];
    const st = S();
    box.appendChild(el('h3', null, '동력원 🔧'));
    ind.sources.forEach(s => box.appendChild(buyRow('source', s, ind)));
    if (ind.generators.length) { box.appendChild(el('h3', null, '발전기 ⚡')); ind.generators.forEach(g => box.appendChild(buyRow('gen', g, ind))); }
    box.appendChild(el('h3', null, '기계 🏭'));
    ind.machines.forEach(m => box.appendChild(buyRow('machine', m, ind)));
  }

  function buyRow(kind, item, ind) {
    const st = S(), id = ind.id;
    const row = el('div', 'row');
    const tag = kind === 'source' ? `<span class="tag ${item.drive === 'elec' ? 'elec' : 'mech'}">${item.drive === 'elec' ? '전기구동' : '기계'}</span>`
      : kind === 'gen' ? `<span class="tag elec">${item.kind === 'mechgen' ? '기계→전기' : '독립전원'}</span>`
        : `<span class="tag ${item.cooler ? 'cool' : item.drive}">${item.cooler ? '냉각' : item.drive === 'mech' ? '기계' : '전기'}</span>${item.heat ? '<span class="tag heat">발열</span>' : ''}`;
    row.innerHTML = `<div class="top"><div class="nm">${item.name}${tag}</div><div class="cnt"></div></div>
      <div class="sub"></div>
      <div class="top" style="margin-top:7px"><div class="price"></div><div class="buy"></div></div>`;
    const cntEl = row.querySelector('.cnt'), subEl = row.querySelector('.sub'),
      priceEl = row.querySelector('.price'), buyEl = row.querySelector('.buy');

    // spec sub-text
    subEl.innerHTML = specText(kind, item);

    // buttons
    const b1 = el('button', 'b1', '+1'); const b10 = el('button', 'b1', '+10');
    b1.onclick = () => { buy(kind, id, item.id, 1); }; b10.onclick = () => { buy(kind, id, item.id, 10); };
    buyEl.appendChild(b1); buyEl.appendChild(b10);
    if (kind === 'machine') {
      const tg = el('button', 'toggle', ''); tg.onclick = () => { A.toggleEnabled(S(), id, item.id); };
      const sell = el('button', 'b1', '−1'); sell.title = '판매(50% 환급)';
      sell.onclick = () => { A.sellMachine(S(), id, item.id); };
      buyEl.insertBefore(tg, b1); buyEl.appendChild(sell); row._toggle = tg;
    }

    const update = () => {
      const st = S(); const Sx = st.ind[id];
      const owned = kind === 'source' ? Sx.sources[item.id] : kind === 'gen' ? Sx.gens[item.id] : Sx.machines[item.id];
      cntEl.textContent = '보유 ×' + owned;
      const cost = Engine.effectiveCost(item.cost, owned);
      priceEl.textContent = item.cost === 0 ? '무료' : Fmt.money(cost);
      const afford = item.cost === 0 || st.money >= cost;
      b1.disabled = !afford; b10.disabled = !afford;
      if (kind === 'machine') {
        const en = Sx.enabled[item.id];
        row._toggle.textContent = en ? 'ON' : 'OFF';
        row._toggle.className = 'toggle ' + (en ? 'on' : 'off');
      }
    };
    update(); buildRows.push(update);
    return row;
  }

  function specText(kind, item) {
    if (kind === 'source') return item.drive === 'elec'
      ? `토크 <span class="hl">${item.torque}</span> @ ${item.rpm}rpm · 소비 <span class="hl">${item.watts}W</span>`
      : `토크 <span class="hl">${item.torque}</span> @ ${item.rpm}rpm`;
    if (kind === 'gen') return item.kind === 'mechgen'
      ? `토크 ${item.torqueDraw} 소비 → <span class="hl">${item.wattsPerTorque * item.torqueDraw}W</span> 생산`
      : `<span class="hl">${item.watts}W</span> 독립 공급`;
    // machine
    const drv = item.drive === 'mech' ? `기계: ${item.reqRPM}rpm·토크 ${item.reqTorque}` : `전기: ${item.watts}W`;
    if (item.cooler) return `${drv} · 위험도 냉각 전용`;
    const ins = item.inputs.map(i => `${PNAME(i.item)}×${i.qty}${i.buy != null ? ` (${Fmt.money(i.buy)})` : ''}`).join(' + ') || '—';
    return `${drv}<br>속도 ${item.rate}/s · 투입 ${ins}<br>→ <span class="hl">${PNAME(item.output)}</span>`;
  }
  function PNAME(id) { const p = Engine.PRODUCTS[id]; return p ? p.name : id; }

  function buy(kind, indId, itemId, n) {
    const st = S(); let ok = false;
    for (let i = 0; i < n; i++) {
      const r = kind === 'source' ? A.buySource(st, indId, itemId)
        : kind === 'gen' ? A.buyGen(st, indId, itemId)
          : A.buyMachine(st, indId, itemId);
      if (!r) break; ok = true;
    }
    if (!ok) toast('자금이 부족합니다');
  }

  /* ---- PRODUCTION panel ------------------------------------------------ */
  function buildProdPanel(ind) {
    const box = $('#panelProd'); box.innerHTML = ''; prodRows = [];
    box.appendChild(el('div', 'hint', '숙련도가 쌓이면 품질 등급↑ → 판매가↑. 자동 판매를 끄면 다음 산업의 원자재로 비축됩니다.'));
    ind.products.forEach(p => box.appendChild(prodRow(p, ind)));
  }
  function prodRow(p, ind) {
    const id = ind.id;
    const row = el('div', 'row');
    row.innerHTML = `<div class="top"><div class="nm">${p.name}</div><div class="qbadge"></div></div>
      <div class="qbar"><div class="f"></div></div>
      <div class="sub"></div>
      <div class="top" style="margin-top:7px"><div class="buy"></div><div class="buy"></div></div>`;
    const badge = row.querySelector('.qbadge'), qf = row.querySelector('.f'),
      sub = row.querySelector('.sub'), left = row.querySelectorAll('.buy')[0], rightSide = row.querySelectorAll('.buy')[1];

    const tg = el('button', 'toggle', ''); tg.onclick = () => A.toggleAutosell(S(), id, p.id);
    const sellBtn = el('button', 'b1', '즉시판매'); sellBtn.onclick = () => { const r = A.sellStock(S(), id, p.id); if (r) toast('+' + Fmt.money(r)); };
    left.appendChild(tg);
    const rm = el('button', 'b1', '비축−'), ra = el('button', 'b1', '비축+');
    rm.onclick = () => A.setReserve(S(), id, p.id, (S().ind[id].reserve[p.id] || 0) - 25);
    ra.onclick = () => A.setReserve(S(), id, p.id, (S().ind[id].reserve[p.id] || 0) + 25);
    rightSide.appendChild(rm); rightSide.appendChild(ra); rightSide.appendChild(sellBtn);

    const update = () => {
      const st = S(), Sx = st.ind[id]; const prof = st.prof[p.id] || 0;
      const grade = Engine.qualityGrade(prof), q = Engine.CONFIG.quality[grade];
      badge.textContent = q.name; badge.style.background = q.color + '22'; badge.style.color = q.color;
      const th = Engine.CONFIG.qualityThresholds; const next = th[grade];
      const prev = grade > 0 ? th[grade - 1] : 0;
      qf.style.width = next ? Fmt.pct(Fmt.clamp((prof - prev) / (next - prev), 0, 1)) : '100%';
      const price = Engine.sellPrice(st, p.id);
      const dem = st.demand[p.id] || 1;
      sub.innerHTML = `재고 <span class="hl">${Fmt.num(Sx.stock[p.id] || 0)}</span> · 비축 ${Sx.reserve[p.id] || 0} · 숙련 ${Fmt.num(prof)}${next ? '/' + next : ' (장인)'}<br>
        판매가 <span class="hl" style="color:var(--gold)">${Fmt.money(price)}</span> <small style="display:inline">(기본 ${Fmt.money(p.base)} ×${q.mult} ×수요 ${dem.toFixed(2)})</small>`;
      const on = Sx.autosell[p.id]; tg.textContent = on ? '자동판매 ON' : '자동판매 OFF'; tg.className = 'toggle ' + (on ? 'on' : 'off');
    };
    update(); prodRows.push(update);
    return row;
  }

  /* ---- AUTOMATION panel ------------------------------------------------ */
  function buildAutoPanel(ind) {
    const box = $('#panelAuto'); box.innerHTML = '';
    box.appendChild(el('div', 'hint',
      '센서 → 비교기 → 동작. 예) “위험도 > 80 이면 반응로 정지(SCRAM)”, “재고 > 500 이면 라인 정지”. ' +
      '조건이 참인 동안 대상 기계를 켜거나(ON) 끕니다.'));
    const slots = el('div', 'hint'); slots.id = 'autoSlots'; box.appendChild(slots);
    const list = el('div'); list.id = 'ctrlList'; list.style.cssText = 'display:flex;flex-direction:column;gap:6px;margin:8px 0';
    box.appendChild(list);

    // add-controller form (persistent)
    const form = el('div', 'ctrl');
    const producers = ind.machines;
    const sigOpts = `<option value="hazard">위험도</option><option value="stock">재고</option><option value="power">잉여 전력</option><option value="money">자금</option>`;
    form.innerHTML = `<b>+ 제어기 추가</b>
      <div class="af">
        <select id="afTarget">${producers.map(m => `<option value="${m.id}">${m.name}</option>`).join('')}</select>
        <select id="afAction"><option value="disable">정지(OFF)</option><option value="enable">가동(ON)</option></select>
        <select id="afSignal">${sigOpts}</select>
        <select id="afProd" class="hidden">${ind.products.map(p => `<option value="${p.id}">${p.name}</option>`).join('')}</select>
        <select id="afOp"><option value=">">초과 &gt;</option><option value="<">미만 &lt;</option></select>
        <input id="afVal" type="number" value="80" />
        <button id="afAdd" class="full b1">제어기 설치</button>
      </div>`;
    box.appendChild(form);
    const sigSel = form.querySelector('#afSignal'), prodSel = form.querySelector('#afProd');
    sigSel.onchange = () => prodSel.classList.toggle('hidden', sigSel.value !== 'stock');
    form.querySelector('#afAdd').onclick = () => {
      const c = {
        target: form.querySelector('#afTarget').value,
        action: form.querySelector('#afAction').value,
        signal: sigSel.value,
        product: prodSel.value,
        op: form.querySelector('#afOp').value,
        value: +form.querySelector('#afVal').value || 0,
      };
      if (!A.addController(S(), ind.id, c)) toast('자동화 슬롯이 부족합니다 (연구로 확장)');
      renderCtrlList(ind);
    };
    renderCtrlList(ind);
  }
  function renderCtrlList(ind) {
    const st = S(), Sx = st.ind[ind.id];
    const list = $('#ctrlList'); if (!list) return; list.innerHTML = '';
    const max = 2 + (st.upgrades.autoSlots || 0);
    $('#autoSlots').textContent = `자동화 슬롯 ${Sx.controllers.length}/${max}`;
    Sx.controllers.forEach(c => {
      const sig = c.signal === 'stock' ? `재고[${PNAME(c.product)}]` : c.signal === 'hazard' ? '위험도' : c.signal === 'power' ? '잉여전력' : '자금';
      const mn = (ind.machines.find(m => m.id === c.target) || {}).name || c.target;
      const row = el('div', 'ctrl');
      row.innerHTML = `<button class="del">삭제</button>
        <span class="led idle"></span><b>${mn}</b> ${c.action === 'enable' ? '가동' : '정지'}
        <div class="hint" style="margin-top:4px">${sig} ${c.op} ${Fmt.num(c.value)} 이면</div>`;
      row.querySelector('.del').onclick = () => { A.removeController(S(), ind.id, c.id); renderCtrlList(ind); };
      row._led = row.querySelector('.led'); row._target = c.target;
      list.appendChild(row);
    });
  }

  /* ---- RESEARCH panel -------------------------------------------------- */
  const UPGRADES = [
    { key: 'speed', name: '생산 속도', desc: '모든 기계 생산 속도 +5%/레벨' },
    { key: 'gearEff', name: '기어 효율', desc: '기어 전달 효율 +4%/레벨 (토크 손실↓)' },
    { key: 'autoSlots', name: '자동화 슬롯', desc: '제어기 설치 슬롯 +1/레벨' },
    { key: 'market', name: '시장 분석', desc: '연구 포인트 획득 +10%/레벨' },
  ];
  function buildResPanel() {
    const box = $('#panelRes'); box.innerHTML = '';
    box.appendChild(el('div', 'hint', '제품을 생산하면 연구 포인트(RP)가 쌓입니다. 공장 전체에 적용되는 영구 업그레이드.'));
    UPGRADES.forEach(u => {
      const row = el('div', 'row up');
      row.innerHTML = `<div class="top"><div class="nm">${u.name} <span class="lvl"></span></div><div class="buy"></div></div>
        <div class="sub">${u.desc}</div>`;
      const btn = el('button', 'b1', ''); row.querySelector('.buy').appendChild(btn);
      btn.onclick = () => { if (A.buyUpgrade(S(), u.key)) { toast(u.name + ' 강화!'); if (u.key === 'autoSlots') renderCtrlList(curInd()); } else toast('연구 포인트 부족'); };
      const update = () => { const st = S(); const cost = A.upgradeCost(st, u.key);
        row.querySelector('.lvl').textContent = 'Lv.' + (st.upgrades[u.key] || 0);
        btn.textContent = cost + ' RP'; btn.disabled = st.research < cost; };
      update(); row._u = update; box.appendChild(row);
    });
  }

  /* ===================================================================== */
  /*  Per-frame refresh of all dynamic values                              */
  /* ===================================================================== */
  function refresh() {
    const st = S();
    if (st.active !== builtFor) { buildIndustryList(); rebuildPanels(); }
    const ind = curInd(), Sx = st.ind[st.active];

    // top bar
    $('#money').textContent = Fmt.money(st.money);
    $('#research').textContent = Fmt.abbr(st.research) + ' RP';
    $('#lifetime').textContent = Fmt.money(st.lifetimeEarnings);
    $('#stageName').textContent = ind.emoji + ' ' + ind.name;
    // goal / progress
    const nextAvail = Engine.checkUnlock(st);
    if (st.unlockedCount < Engine.INDUSTRIES.length) {
      const goal = Engine.INDUSTRIES[st.unlockedCount - 1].goal;
      const next = Engine.INDUSTRIES[st.unlockedCount];
      $('#goalText').textContent = `다음 산업: ${next.emoji} ${next.name}`;
      const pc = Fmt.clamp(st.lifetimeEarnings / goal, 0, 1);
      $('#goalbar').style.width = Fmt.pct(pc);
      $('#goalPct').textContent = `${Fmt.money(st.lifetimeEarnings)} / ${Fmt.money(goal)}`;
    } else {
      const dy = Engine.INDUSTRIES[6].dyson;
      $('#goalText').textContent = '🌟 다이슨 스피어';
      $('#goalbar').style.width = Fmt.pct(st.dyson / dy.target);
      $('#goalPct').textContent = `${st.dyson} / ${dy.target} 세그먼트`;
    }
    // unlock button
    const ub = $('#btnUnlock');
    if (nextAvail) {
      ub.classList.remove('hidden');
      const can = st.money >= nextAvail.invest;
      ub.textContent = `🔓 ${nextAvail.emoji} ${nextAvail.name} 개설  (설비투자 ${Fmt.money(nextAvail.invest)})`;
      ub.disabled = !can; ub.style.opacity = can ? 1 : .6;
    } else ub.classList.add('hidden');

    // power panel
    const P = Sx._power || { busRPM: 0, busTorque: 0, gridForMachines: 0 };
    if (pwr.rpm) {
      pwr.rpm.textContent = Math.round(P.busRPM);
      const td = Sx._tDemand || 0, wd = Sx._wDemand || 0;
      pwr.tq.textContent = `${Fmt.num(P.busTorque)} / ${Fmt.num(td)}`;
      pwr.tqRow.classList.toggle('warn', td > P.busTorque + 0.01);
      pwr.w.textContent = `${Fmt.num(P.gridForMachines)} / ${Fmt.num(wd)}`;
      pwr.wRow.classList.toggle('warn', wd > P.gridForMachines + 0.01);
      pwr.tqMeter.style.width = Fmt.pct(td > 0 ? Fmt.clamp(P.busTorque / td, 0, 1) : 1);
      pwr.wMeter.style.width = Fmt.pct(wd > 0 ? Fmt.clamp(P.gridForMachines / wd, 0, 1) : 1);
      pwr.gearVal.textContent = (+Sx.gear).toFixed(2) + '×';
      if (document.activeElement !== pwr.slider) pwr.slider.value = Sx.gear;
    }

    // rows
    buildRows.forEach(u => u());
    prodRows.forEach(u => u());
    // research buttons
    document.querySelectorAll('#panelRes .row').forEach(r => r._u && r._u());
    // controller LEDs
    document.querySelectorAll('#ctrlList .ctrl').forEach(r => {
      if (!r._led) return; const en = Sx.enabled[r._target];
      r._led.className = 'led ' + (en ? 'on' : 'off');
    });

    // industry list dots (running state)
    document.querySelectorAll('#industryList .ind').forEach((r, i) => {
      const id = Engine.INDUSTRIES[i].id, si = st.ind[id];
      const dot = r.querySelector('.dot');
      if (i >= st.unlockedCount) return;
      const live = si && ((si._mechEff || 0) > .01 || (si._elecEff || 0) > .01);
      dot.style.background = live ? 'var(--good)' : '#caa83a';
    });

    // log ticker
    const log = $('#log');
    log.innerHTML = st.log.slice(0, 4).map(l => `<span class="ev ${l.type}">• ${l.text}</span>`).join('');

    tutorial(st, ind, Sx, P);
  }

  /* ---- contextual tutorial / hints ------------------------------------ */
  function tutorial(st, ind, Sx, P) {
    const t = $('#tutorial'); let msg = '';
    const anyMachine = ind.machines.some(m => m.output && (Sx.machines[m.id] || 0) > 0);
    const producing = (Sx._mechEff || 0) > .01 || (Sx._elecEff || 0) > .01;
    const underTorque = (Sx._tDemand || 0) > P.busTorque + .01;
    const underWatt = (Sx._wDemand || 0) > P.gridForMachines + .01;
    const haz = ind.hazard && Sx.hazard > ind.hazard.limit * 0.7;

    if (Engine.checkUnlock(st) && st.money >= Engine.checkUnlock(st).invest)
      msg = '<b>목표 달성!</b> 좌측 상단 <b>산업 개설</b> 버튼으로 다음 산업으로 확장하세요.';
    else if (haz) msg = `<b>⚠ 위험!</b> ${ind.hazard.metric}이(가) 한계에 근접했습니다. <b>냉각 장치</b>를 늘리거나 <b>자동화</b> 탭에서 안전 회로(위험도>한계 시 정지)를 구성하세요.`;
    else if (!anyMachine) msg = `<b>1) 기계 설치</b> — <b>건설</b> 탭에서 기계를 구입하세요. ${ind.sources[0].name}이(가) 이미 동력을 공급합니다.`;
    else if (underTorque) msg = '<b>토크 부족!</b> 동력원을 추가하거나 기어비를 <b>낮춰</b> 토크를 키우세요.';
    else if (underWatt) msg = '<b>전력 부족!</b> 발전기를 추가하거나 전기 기계를 잠시 끄세요.';
    else if (!producing) msg = '<b>동력 연결</b> — 동력원을 구입하면 기계가 돌아갑니다.';
    else msg = '<b>자동화</b> 탭으로 라인을 스스로 굴리고, <b>연구</b>로 효율을 높이세요. 오래 한 제품일수록 품질↑.';
    if (t.innerHTML !== msg) t.innerHTML = msg;
  }

  function doUnlock() {
    const st = S(); const next = Engine.checkUnlock(st);
    if (!next) return;
    if (st.money < next.invest) { toast('설비 투자 자금이 부족합니다'); return; }
    if (A.openNextIndustry(st)) { buildIndustryList(); rebuildPanels(); unlockModal(next); }
  }

  /* ===================================================================== */
  /*  Modals & toast                                                       */
  /* ===================================================================== */
  function openModal(html) { $('#modalBody').innerHTML = html; $('#modal').classList.remove('hidden'); }
  function closeModal() { $('#modal').classList.add('hidden'); }
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.add('hidden'), 1800); }

  function helpModal(intro) {
    openModal(`<h2>${intro ? '🏭 톱니바퀴 &amp; 전기 회로 공장에 오신 것을 환영합니다' : '도움말'}</h2>
      <p>손 크랭크 공방에서 시작해 <b>다이슨 스피어</b>를 짓는 7단계 공장 경영 게임.</p>
      <h4>🔧 톱니바퀴 (동력)</h4>
      <p>동력원이 <b>토크</b>를 <b>RPM</b>으로 공급합니다. <b>기어비</b>를 조절해 속도와 토크를 맞추세요.
      기계마다 필요한 RPM·토크가 다릅니다. 토크가 모자라면 라인이 느려집니다.</p>
      <h4>⚡ 전기 회로 (전력·자동화)</h4>
      <p>발전기가 <b>전력(W)</b>을 공급하고 전기 기계가 소비합니다. <b>자동화</b> 탭에서 센서·비교기로
      “조건이 참이면 기계 ON/OFF” 규칙을 만들어 공장을 스스로 굴리세요.</p>
      <h4>⭐ 숙련도 · 품질</h4>
      <p>같은 제품을 계속 만들면 숙련도가 쌓여 품질이 <b>조악함→보통→우수→명품→전설</b>로 오르고 판매가가 뜁니다.
      한 제품에 집중하는 <b>장인의 길</b>과 기계를 늘려 양으로 미는 <b>확장의 길</b> 중 선택하세요.</p>
      <h4>🏭 산업 전환 · 수직 통합</h4>
      <p><b>누적 수익</b>이 목표에 도달하면 다음 산업을 개설할 수 있습니다. 이전 산업을 닫지 않으면
      지속 수익원이자 다음 산업의 <b>원자재 공급처</b>가 됩니다 (생산 탭에서 자동판매를 끄면 비축).</p>
      <div class="btnrow"><button class="big-btn" id="okGo">시작하기 ▶</button></div>`);
    $('#okGo').onclick = closeModal;
  }

  function dataModal() {
    const code = api.doExport();
    openModal(`<h2>📤 저장 데이터</h2>
      <p>아래 코드를 복사해 보관하거나, 다른 코드를 붙여넣어 불러올 수 있습니다.</p>
      <textarea id="saveCode">${code}</textarea>
      <div class="btnrow">
        <button class="big-btn" id="copyCode">복사</button>
        <button class="big-btn" id="loadCode">이 코드로 불러오기</button>
        <button id="hardReset" style="margin-left:auto;background:#33181c;border-color:#5e2630">처음부터 ⟲</button>
      </div>`);
    $('#copyCode').onclick = () => { const ta = $('#saveCode'); ta.select(); document.execCommand && document.execCommand('copy'); toast('복사됨'); };
    $('#loadCode').onclick = () => { if (api.doImport($('#saveCode').value)) { closeModal(); buildIndustryList(); rebuildPanels(); toast('불러왔습니다'); } else toast('잘못된 코드'); };
    $('#hardReset').onclick = () => { if (confirm('모든 진행을 삭제하고 처음부터 시작할까요?')) { api.reset(); closeModal(); buildIndustryList(); rebuildPanels(); } };
  }

  function unlockModal(ind) {
    openModal(`<div class="win"><div class="em">${ind.emoji}</div><h2>${ind.name} 산업 개설!</h2>
      <p>${ind.tagline}</p>
      <h4>새 회로 부품</h4><p>${ind.newCircuits.join(' · ')}</p>
      <h4>새 생산 요소</h4><p>${ind.newElements.join(' · ')}</p>
      ${ind.hazard ? `<p style="color:var(--bad)">⚠ 위험: ${ind.hazard.metric} 관리 실패 시 ${ind.hazard.label}!</p>` : ''}
      <div class="btnrow" style="justify-content:center"><button class="big-btn" id="okU">좋아!</button></div></div>`);
    $('#okU').onclick = closeModal;
  }

  function winModal() {
    openModal(`<div class="win"><div class="em">🌟</div><h2>다이슨 스피어 완성!</h2>
      <p>당신의 문명이 항성을 감쌌습니다. 작은 손 크랭크 공방에서 시작해 별의 에너지를 수확하기까지 —
      톱니바퀴와 회로로 쌓아올린 산업 제국이 완성되었습니다.</p>
      <p class="hint">계속 플레이하며 기록을 늘릴 수 있습니다.</p>
      <div class="btnrow" style="justify-content:center"><button class="big-btn" id="okW">계속하기</button></div></div>`);
    $('#okW').onclick = closeModal;
  }

  const UI = { init, refresh, toast, winModal, rebuildPanels, buildIndustryList };
  root.UI = UI;
})(typeof window !== 'undefined' ? window : globalThis);
