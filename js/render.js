/* =============================================================================
 *  GEAR & CIRCUIT FACTORY  —  render.js
 *  Canvas "factory floor": rotating gears at bus RPM, an electric bus that
 *  glows with grid load, machines that light up when running, conveyors with
 *  flowing items, money pop-ups and a hazard gauge.
 * ========================================================================== */
(function (root) {
  'use strict';
  const TAU = Math.PI * 2;

  const anim = {
    gearAngle: 0, beltOffset: 0, wirePulse: 0, t: 0,
    popups: [], incomeAcc: 0, incomeTimer: 0, sparks: [],
  };

  function drawGear(ctx, cx, cy, r, teeth, ang, color, hub) {
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(ang);
    ctx.fillStyle = color;
    const inner = r * 0.72, tooth = r * 1.12;
    ctx.beginPath();
    for (let i = 0; i < teeth; i++) {
      const a0 = (i / teeth) * TAU, a1 = ((i + 0.5) / teeth) * TAU, a2 = ((i + 1) / teeth) * TAU;
      ctx.lineTo(Math.cos(a0) * r, Math.sin(a0) * r);
      ctx.lineTo(Math.cos(a0 + 0.12) * tooth, Math.sin(a0 + 0.12) * tooth);
      ctx.lineTo(Math.cos(a1 - 0.12) * tooth, Math.sin(a1 - 0.12) * tooth);
      ctx.lineTo(Math.cos(a1) * r, Math.sin(a1) * r);
      ctx.lineTo(Math.cos(a2) * r, Math.sin(a2) * r);
    }
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, inner, 0, TAU); ctx.fillStyle = '#1b2330'; ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.18, 0, TAU); ctx.fillStyle = hub || '#0d1117'; ctx.fill();
    // spokes
    ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = r * 0.12;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * inner * 0.9, Math.sin(a) * inner * 0.9); ctx.stroke();
    }
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function noteIncome(delta) { anim.incomeAcc += delta; }

  function update(dt, st, Engine) {
    anim.t += dt;
    const ind = Engine.INDUSTRIES.find(i => i.id === st.active);
    const S = st.ind[st.active];
    const P = S && S._power ? S._power : { busRPM: 0, busTorque: 0, gridForMachines: 0 };
    const eff = S ? Math.max(S._mechEff || 0, S._elecEff || 0, P.busRPM > 0 ? 0.3 : 0) : 0;
    anim.gearAngle += (P.busRPM / 60) * dt * TAU * 0.25;
    anim.beltOffset = (anim.beltOffset + dt * 40 * Math.min(1, eff)) % 16;
    anim.wirePulse += dt * 3;

    // income pop-ups
    anim.incomeTimer += dt;
    if (anim.incomeTimer > 0.6) {
      if (anim.incomeAcc > 0) {
        anim.popups.push({ x: 0.86, y: 0.5, vy: -28, life: 1.3, text: '+' + root.Fmt.money(anim.incomeAcc) });
      }
      anim.incomeAcc = 0; anim.incomeTimer = 0;
    }
    for (const p of anim.popups) { p.y -= (p.vy * dt) / 400; p.life -= dt; }
    anim.popups = anim.popups.filter(p => p.life > 0);
  }

  function draw(ctx, st, Engine) {
    const W = ctx.canvas.clientWidth || ctx.canvas.width, H = ctx.canvas.clientHeight || ctx.canvas.height;
    const ind = Engine.INDUSTRIES.find(i => i.id === st.active);
    const S = st.ind[st.active];
    ctx.clearRect(0, 0, W, H);

    // floor
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#11161f'); g.addColorStop(1, '#0b0f16');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,0.03)'; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    if (!S) return;
    const P = S._power || { busRPM: 0, busTorque: 0, gridForMachines: 0 };
    const running = (S._mechEff || 0) > 0.01 || (S._elecEff || 0) > 0.01 || P.busRPM > 0.5;
    const down = (S.downtime || 0) > 0;

    /* ---- POWER ISLAND (left) ---------------------------------------------- */
    const px = 84, py = H * 0.30;
    const srcCount = ind.sources.reduce((a, s) => a + (S.sources[s.id] || 0), 0);
    const meshN = Math.min(3, Math.max(1, srcCount));
    const baseR = 30 + Math.min(22, P.busTorque ? Math.log10(1 + P.busTorque) * 8 : 0);
    for (let i = 0; i < meshN; i++) {
      const dir = i % 2 ? -1 : 1;
      const cx = px + i * (baseR * 1.7), cy = py + (i % 2) * (baseR * 0.6);
      const col = running ? ['#7c8aa0', '#9aa7bd', '#6b7689'][i % 3] : '#3a424f';
      drawGear(ctx, cx, cy, baseR - i * 4, 12, anim.gearAngle * dir * (1 + i * 0.4), col,
        ind.hazard && S.hazard > ind.hazard.limit * 0.7 ? '#ff5a4d' : '#0d1117');
    }
    label(ctx, px - 40, py + baseR + 26, '🔧 기계 동력', '#9aa7bd');
    label(ctx, px - 40, py + baseR + 42, `${Math.round(P.busRPM)} RPM · 토크 ${root.Fmt.num(P.busTorque)}`, '#6f7c90', 11);

    // electric bus bar
    const busY = H * 0.74, gridLoad = S._wDemand ? Math.min(1, P.gridForMachines / Math.max(1, S._wDemand)) : (P.gridForMachines > 0 ? 1 : 0);
    const lit = P.gridForMachines > 0;
    ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.strokeStyle = lit ? `rgba(90,200,255,${0.5 + 0.5 * (0.6 + 0.4 * Math.sin(anim.wirePulse))})` : '#2a3240';
    ctx.beginPath(); ctx.moveTo(30, busY); ctx.lineTo(W - 40, busY); ctx.stroke();
    ctx.lineWidth = 1;
    label(ctx, 30, busY + 22, `⚡ 전력망  공급 ${root.Fmt.num(P.gridForMachines)}W / 수요 ${root.Fmt.num(S._wDemand || 0)}W`,
      lit ? '#5ac8ff' : '#566', 11);

    /* ---- MACHINES (center grid) ------------------------------------------- */
    const machs = ind.machines;
    const cols = Math.min(4, machs.length);
    const cellW = 116, cellH = 92, gapX = 18, gapY = 22;
    const gridW = cols * cellW + (cols - 1) * gapX;
    const startX = 210 + Math.max(0, (W - 260 - gridW) / 2);
    const startY = 40;
    machs.forEach((m, idx) => {
      const c = idx % cols, r = Math.floor(idx / cols);
      const x = startX + c * (cellW + gapX), y = startY + r * (cellH + gapY);
      const n = S.machines[m.id] || 0;
      const enabled = S.enabled[m.id];
      const eff = m.drive === 'mech' ? (S._mechEff || 0) : (S._elecEff || 0);
      const active = n > 0 && enabled && !down && (m.cooler ? lit : eff > 0.01) &&
        (m.drive === 'mech' ? P.busRPM >= m.reqRPM * 0.5 : true);

      // wire/belt from bus to machine
      ctx.strokeStyle = active ? (m.drive === 'mech' ? 'rgba(150,170,200,0.5)' : 'rgba(90,200,255,0.5)') : 'rgba(120,130,150,0.12)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x + cellW / 2, y + cellH); ctx.lineTo(x + cellW / 2, busY); ctx.stroke();

      // body
      roundRect(ctx, x, y, cellW, cellH, 8);
      ctx.fillStyle = n > 0 ? (active ? '#1c2735' : '#171d27') : '#13171f';
      ctx.fill();
      ctx.strokeStyle = active ? (m.cooler ? '#39d0c8' : m.heat ? '#ff8c5a' : '#4f7fff')
        : n > 0 ? '#2a3240' : '#1c222c';
      ctx.lineWidth = active ? 2 : 1; ctx.stroke();
      if (active) {
        ctx.save(); ctx.shadowBlur = 14;
        ctx.shadowColor = m.cooler ? '#39d0c8' : m.heat ? '#ff8c5a' : '#4f7fff';
        roundRect(ctx, x, y, cellW, cellH, 8); ctx.strokeStyle = ctx.shadowColor; ctx.stroke(); ctx.restore();
      }

      // little spinning gear (mech) or pulsing bolt (elec)
      if (m.drive === 'mech') {
        drawGear(ctx, x + 22, y + 22, 12, 9, anim.gearAngle * (active ? 1.6 : 0) + idx, active ? '#9aa7bd' : '#3a424f');
      } else {
        ctx.fillStyle = active ? `rgba(90,200,255,${0.6 + 0.4 * Math.sin(anim.wirePulse + idx)})` : '#3a424f';
        ctx.font = '15px sans-serif'; ctx.fillText('⚡', x + 12, y + 28);
      }
      // status LED
      ctx.beginPath(); ctx.arc(x + cellW - 14, y + 14, 5, 0, TAU);
      ctx.fillStyle = n === 0 ? '#333b46' : active ? '#46e07a' : (enabled ? '#ffb347' : '#e0556a'); ctx.fill();

      ctx.fillStyle = '#dfe6ef'; ctx.font = '12px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(clip(m.name, 9), x + 40, y + 22);
      ctx.fillStyle = '#7b8699'; ctx.font = '11px sans-serif';
      ctx.fillText('×' + n, x + 40, y + 38);
      if (m.output) {
        const grade = Engine.qualityGrade(st.prof[m.output] || 0);
        const q = Engine.CONFIG.quality[grade];
        ctx.fillStyle = q.color; ctx.font = '10px sans-serif';
        ctx.fillText('● ' + q.name, x + 10, y + cellH - 10);
        ctx.fillStyle = '#5f6b7e';
        ctx.fillText(root.Fmt.num(S.stock[m.output] || 0), x + cellW - 38, y + cellH - 10);
      } else if (m.cooler) {
        ctx.fillStyle = '#39d0c8'; ctx.font = '10px sans-serif';
        ctx.fillText('❄ 냉각', x + 10, y + cellH - 10);
      }

      // conveyor of finished items flowing right→shipping when producing
      if (active && m.output) {
        ctx.fillStyle = q_color(Engine, st, m.output);
        for (let k = 0; k < 3; k++) {
          const t = ((anim.beltOffset / 16) + k / 3) % 1;
          const ix = x + cellW + t * 24, iy = y + cellH - 16;
          if (ix < W - 36) { ctx.beginPath(); ctx.arc(ix, iy, 3, 0, TAU); ctx.fill(); }
        }
      }
    });

    /* ---- SHIPPING (right) ------------------------------------------------- */
    ctx.font = '30px sans-serif'; ctx.fillText(running ? '🚚' : '🅿️', W - 52, H * 0.5);
    for (const p of anim.popups) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
      ctx.fillStyle = '#7CFC8A'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'right';
      ctx.fillText(p.text, W * p.x, H * p.y); ctx.globalAlpha = 1;
    }
    ctx.textAlign = 'left';

    /* ---- HAZARD GAUGE ----------------------------------------------------- */
    if (ind.hazard) drawHazard(ctx, W - 150, 16, 132, 14, S.hazard, ind.hazard, ind.hazard.metric);
    if (down) {
      ctx.fillStyle = 'rgba(255,60,60,0.10)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#ff6a6a'; ctx.font = 'bold 22px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('⚠ 사고 복구 중…', W / 2, H / 2); ctx.textAlign = 'left';
    }
  }

  function drawHazard(ctx, x, y, w, h, val, hz, name) {
    const f = Math.min(1, val / hz.limit);
    label(ctx, x, y - 4, `${name} ${Math.round(val)}/${hz.limit}`, f > 0.8 ? '#ff6a6a' : '#c8b86a', 11);
    roundRect(ctx, x, y, w, h, 4); ctx.fillStyle = '#171d27'; ctx.fill();
    ctx.strokeStyle = '#2a3240'; ctx.stroke();
    const col = f > 0.85 ? '#ff4d4d' : f > 0.6 ? '#ffaa3a' : '#46e07a';
    roundRect(ctx, x + 1, y + 1, (w - 2) * f, h - 2, 3); ctx.fillStyle = col; ctx.fill();
  }

  function q_color(Engine, st, pid) {
    return Engine.CONFIG.quality[Engine.qualityGrade(st.prof[pid] || 0)].color;
  }
  function clip(s, n) { return s.length > n ? s.slice(0, n) + '…' : s; }
  function label(ctx, x, y, text, color, size) {
    ctx.fillStyle = color || '#9aa7bd'; ctx.font = (size || 12) + 'px sans-serif';
    ctx.textAlign = 'left'; ctx.fillText(text, x, y);
  }

  const Render = { draw, update, noteIncome, anim };
  if (typeof module !== 'undefined' && module.exports) module.exports = Render;
  else root.Render = Render;
})(typeof window !== 'undefined' ? window : globalThis);
