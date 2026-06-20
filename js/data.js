/* =============================================================================
 *  GEAR & CIRCUIT FACTORY  —  data.js
 *  All balancing values, industries, products, recipes and components live here.
 *  This file is pure data (no DOM, no engine logic) so it can be loaded both in
 *  the browser and under Node for headless balance testing.
 * ========================================================================== */
(function (root) {
  'use strict';

  // ---- Global tuning ---------------------------------------------------------
  const CONFIG = {
    startMoney: 1000,
    tickHz: 10,                 // simulation ticks per second
    saveKey: 'gearcircuit_save_v3',
    autosaveEverySec: 15,

    // Quality grades (index 0..4). Sell price scales by `mult`.
    quality: [
      { name: '조악함', mult: 0.8, color: '#8b97a8' },
      { name: '보통',   mult: 1.0, color: '#cfd8e3' },
      { name: '우수',   mult: 1.4, color: '#5fcf6b' },
      { name: '명품',   mult: 2.0, color: '#3aa0ff' },
      { name: '전설',   mult: 3.0, color: '#ffb347' }
    ],
    // Cumulative units produced to reach grade index 1..4 (grade 0 is default).
    qualityThresholds: [10, 50, 200, 1000],
    masteryAt: 5000,            // full speed / material bonus saturates here

    // Skill side-bonuses (diminishing, log based). Caps below.
    skillSpeedCap: 0.40,        // up to +40% production speed
    skillSaveCap: 0.30,         // up to +30% material saving

    // Mechanical drive
    gearEfficiency: 0.92,       // loss per gear stage
    gearMin: 0.20, gearMax: 5.0,// gear-ratio slider bounds

    // Research
    researchPerValue: 1 / 5000, // research points per money of value produced

    // Market demand random walk
    demandMin: 0.7, demandMax: 1.35, demandDrift: 0.04,

    // Events
    eventCheckSec: 35, eventChance: 0.45
  };

  // Helper to keep recipes terse.
  // raw  -> buyable material:  { item, qty, buy:price }
  // link -> upstream product:  { item, qty }            (pulled from any stock)
  const raw  = (item, qty, buy) => ({ item, qty, buy });
  const link = (item, qty) => ({ item, qty });

  /* ---------------------------------------------------------------------------
   *  INDUSTRIES  (7 stages)
   *  goal      = cumulative lifetime earnings that unlocks the NEXT industry
   *  invest    = one-time cash paid to actually open this industry
   * ------------------------------------------------------------------------ */
  const INDUSTRIES = [

    /* ===== 1 · 경공업 ====================================================== */
    {
      id: 'light', name: '경공업', emoji: '🧵',
      tagline: '손 크랭크로 시작하는 작은 공방',
      goal: 100000, invest: 0,
      newCircuits: ['전선', '스위치(ON/OFF)', '작동 표시등', '소형 모터', '소형 배터리'],
      newElements: ['기초 조립기', '컨베이어', '보관 창고'],
      hazard: null,
      sources: [
        { id: 'crank',  name: '손 크랭크', kind: 'mech', torque: 4,  rpm: 30,  cost: 0 },
        { id: 'wheel',  name: '수차',      kind: 'mech', torque: 20, rpm: 60,  cost: 600 },
      ],
      generators: [
        { id: 'l_dynamo', name: '소형 발전기', kind: 'mechgen', wattsPerTorque: 6, torqueDraw: 4, cost: 450 },
        { id: 'l_batt',   name: '소형 배터리', kind: 'standalone', watts: 30, cost: 250 },
      ],
      machines: [
        { id: 'loom',   name: '베틀',     drive: 'mech', reqRPM: 40, reqTorque: 3,  rate: 0.9, cost: 120,
          output: 'cloth',   inputs: [raw('cotton', 1, 3)] },
        { id: 'press',  name: '제지기',   drive: 'mech', reqRPM: 30, reqTorque: 4,  rate: 1.1, cost: 150,
          output: 'paper',   inputs: [raw('wood', 1, 2)] },
        { id: 'kiln',   name: '도자기 가마', drive: 'elec', watts: 14,             rate: 0.45, cost: 400,
          output: 'pottery', inputs: [raw('clay', 1, 6)] },
        { id: 'asm1',   name: '기초 조립기', drive: 'elec', watts: 20,             rate: 0.5,  cost: 700,
          output: 'tools',   inputs: [raw('wood', 1, 2), link('cloth', 1)] },
      ],
      products: [
        { id: 'cloth',   name: '직물',   base: 10 },
        { id: 'paper',   name: '종이',   base: 8 },
        { id: 'pottery', name: '도자기', base: 26 },
        { id: 'tools',   name: '간단한 공구', base: 64 },
      ],
    },

    /* ===== 2 · 중공업 ====================================================== */
    {
      id: 'heavy', name: '중공업', emoji: '⚙️',
      tagline: '증기와 강철, 첫 자동화 라인',
      goal: 1000000, invest: 15000,
      newCircuits: ['릴레이', '논리 게이트(AND/OR/NOT)', '카운터 센서', '타이머', '변압기'],
      newElements: ['용광로', '단조기', '유압 프레스', '자동 분류기'],
      hazard: null,
      sources: [
        { id: 'steam', name: '증기기관', kind: 'mech', torque: 120, rpm: 90, cost: 6000 },
        { id: 'bigsteam', name: '대형 증기기관', kind: 'mech', torque: 360, rpm: 110, cost: 22000 },
      ],
      generators: [
        { id: 'h_dynamo', name: '발전 다이나모', kind: 'mechgen', wattsPerTorque: 9, torqueDraw: 20, cost: 5000 },
      ],
      machines: [
        { id: 'furnace', name: '용광로',   drive: 'mech', reqRPM: 60, reqTorque: 40, rate: 1.0, cost: 3500,
          output: 'steel',  inputs: [raw('iron', 2, 18), raw('coal', 1, 10)] },
        { id: 'forge',   name: '단조기',   drive: 'mech', reqRPM: 80, reqTorque: 60, rate: 0.5, cost: 6000,
          output: 'parts',  inputs: [link('steel', 1)] },
        { id: 'eng',     name: '엔진 조립', drive: 'elec', watts: 60,                rate: 0.22, cost: 18000,
          output: 'engine', inputs: [link('parts', 3), raw('copper', 1, 40)] },
        { id: 'car',     name: '자동차 라인', drive: 'elec', watts: 140,             rate: 0.05, cost: 60000,
          output: 'autocar', inputs: [link('engine', 1), link('steel', 4)] },
      ],
      products: [
        { id: 'steel',   name: '강철',     base: 120 },
        { id: 'parts',   name: '기계 부품', base: 420 },
        { id: 'engine',  name: '엔진',     base: 1600 },
        { id: 'autocar', name: '자동차',   base: 9000 },
      ],
    },

    /* ===== 3 · 화학 공업 =================================================== */
    {
      id: 'chem', name: '화학 공업', emoji: '⚗️',
      tagline: '온도·압력을 회로로 길들이는 공정 제어',
      goal: 20000000, invest: 120000,
      newCircuits: ['비교기', '밸브 제어', '온도/압력 센서', '피드백 루프(PID 기초)'],
      newElements: ['반응로', '증류탑', '혼합 탱크', '파이프라인'],
      hazard: { name: '반응 폭주', metric: '반응열', perRun: 0.9, cool: 'coolerCount',
                coolPower: 7, limit: 100, penalty: 0.18, label: '폭발/오염' },
      sources: [
        { id: 'c_motor', name: '전기 모터 펌프', kind: 'mech', torque: 200, rpm: 140, cost: 30000, drive: 'elec', watts: 80 },
      ],
      generators: [
        { id: 'c_gen', name: '산업용 발전기', kind: 'standalone', watts: 400, cost: 26000 },
      ],
      machines: [
        { id: 'react',  name: '반응로',   drive: 'elec', watts: 90,  rate: 0.6, cost: 60000, heat: 1.0,
          output: 'plastic', inputs: [raw('oil', 2, 260)] },
        { id: 'spin',   name: '방사기',   drive: 'elec', watts: 70,  rate: 0.5, cost: 52000, heat: 0.5,
          output: 'fiber',   inputs: [raw('gas', 2, 320)] },
        { id: 'mix',    name: '혼합 탱크', drive: 'elec', watts: 50,  rate: 0.6, cost: 40000, heat: 0.3,
          output: 'fert',    inputs: [raw('mineral', 2, 110)] },
        { id: 'pharm',  name: '제약 반응로', drive: 'elec', watts: 130, rate: 0.18, cost: 180000, heat: 1.4,
          output: 'med',     inputs: [link('plastic', 1), raw('mineral', 1, 110)] },
        { id: 'cooler', name: '냉각 시스템', drive: 'elec', watts: 40, rate: 0, cost: 22000, cooler: true,
          output: null, inputs: [] },
      ],
      products: [
        { id: 'plastic', name: '플라스틱',   base: 1600 },
        { id: 'fiber',   name: '합성섬유',   base: 2200 },
        { id: 'fert',    name: '비료',       base: 1100 },
        { id: 'med',     name: '의약품',     base: 14000 },
      ],
    },

    /* ===== 4 · 원자력 발전 ================================================ */
    {
      id: 'nuclear', name: '원자력 발전', emoji: '☢️',
      tagline: '전력이 풍부해지는 동력의 분기점 — 그러나 멜트다운 위험',
      goal: 200000000, invest: 2500000,
      newCircuits: ['마이크로컨트롤러', 'PID 제어기', '안전 인터록', '비상 정지(SCRAM)', '모니터링 디스플레이'],
      newElements: ['냉각 시스템', '제어봉', '방사선 관리', '터빈 홀'],
      hazard: { name: '노심 용융', metric: '노심 온도', perRun: 1.1, cool: 'rodCount',
                coolPower: 16, limit: 100, penalty: 0.45, label: '멜트다운', meltdown: true },
      sources: [
        { id: 'turbine', name: '증기 터빈', kind: 'mech', torque: 1200, rpm: 300, cost: 1200000 },
      ],
      generators: [
        { id: 'n_gen', name: '대형 터빈 발전기', kind: 'mechgen', wattsPerTorque: 14, torqueDraw: 200, cost: 900000 },
      ],
      machines: [
        { id: 'reactor', name: '원자로',   drive: 'mech', reqRPM: 120, reqTorque: 200, rate: 0.35, cost: 1500000, heat: 1.0,
          output: 'power',  inputs: [link('fuel', 1)] },
        { id: 'enrich',  name: '농축 시설', drive: 'elec', watts: 300, rate: 0.45, cost: 800000, heat: 0.6,
          output: 'fuel',   inputs: [raw('uranium', 2, 7000), raw('coolant', 1, 2000)] },
        { id: 'iso',     name: '동위원소 분리', drive: 'elec', watts: 220, rate: 0.22, cost: 1400000, heat: 0.8,
          output: 'isotope', inputs: [link('fuel', 1)] },
        { id: 'rodctl',  name: '제어봉 뱅크', drive: 'elec', watts: 120, rate: 0, cost: 600000, cooler: true,
          output: null, inputs: [] },
      ],
      products: [
        { id: 'fuel',    name: '농축 연료', base: 70000 },
        { id: 'power',   name: '전력',      base: 2600 },
        { id: 'isotope', name: '의료 동위원소', base: 95000 },
      ],
    },

    /* ===== 5 · 정밀전자·반도체 ============================================ */
    {
      id: 'semi', name: '반도체', emoji: '🔬',
      tagline: '정밀도의 시대 — 여기서 만든 칩으로 회로를 강화',
      goal: 5000000000, invest: 25000000,
      newCircuits: ['집적회로(IC)', '클린룸 제어', '정밀 센서', 'DSP', '프로그래머블 로직(PLC)'],
      newElements: ['클린룸', '포토리소그래피', '웨이퍼 절단기'],
      hazard: { name: '오염 입자', metric: '파티클', perRun: 0.5, cool: 'cleanCount',
                coolPower: 10, limit: 100, penalty: 0.12, label: '수율 붕괴' },
      sources: [
        { id: 's_robot', name: '초정밀 로봇 암', kind: 'mech', torque: 400, rpm: 600, cost: 9000000, drive: 'elec', watts: 200 },
      ],
      generators: [
        { id: 's_gen', name: '안정화 전원', kind: 'standalone', watts: 3000, cost: 6000000 },
      ],
      machines: [
        { id: 'purify', name: '실리콘 정제', drive: 'elec', watts: 260, rate: 0.6, cost: 4000000, heat: 0.5,
          output: 'wafer',  inputs: [raw('sand', 3, 2000), raw('ultrapure', 1, 6000)] },
        { id: 'litho',  name: '포토리소그래피', drive: 'elec', watts: 500, rate: 0.4, cost: 18000000, heat: 1.0,
          output: 'chip',   inputs: [link('wafer', 1), link('plastic', 1)] },
        { id: 'cpu',    name: '프로세서 가공', drive: 'elec', watts: 800, rate: 0.25, cost: 60000000, heat: 1.4,
          output: 'cpu',    inputs: [link('chip', 1), raw('raremetal', 1, 40000)] },
        { id: 'clean',  name: '클린룸 유닛', drive: 'elec', watts: 200, rate: 0, cost: 9000000, cooler: true,
          output: null, inputs: [] },
      ],
      products: [
        { id: 'wafer', name: '웨이퍼',     base: 60000 },
        { id: 'chip',  name: '마이크로칩', base: 420000 },
        { id: 'cpu',   name: '프로세서',   base: 2500000 },
      ],
    },

    /* ===== 6 · 우주 산업 ================================================== */
    {
      id: 'space', name: '우주 산업', emoji: '🚀',
      tagline: '로켓을 발사하고 위성을 배치해 지속 수익을',
      goal: 100000000000, invest: 600000000,
      newCircuits: ['항공전자 컴퓨터', '자율 제어', '통신 회로', '중복 안전(redundancy)', '궤도 역학 컴퓨터'],
      newElements: ['발사대', '궤도 공장', '무중력 제조'],
      hazard: { name: '발사 실패', metric: '결함률', perRun: 0.35, cool: 'qaCount',
                coolPower: 9, limit: 100, penalty: 0.30, label: '발사 폭발' },
      sources: [
        { id: 'gyro', name: '자이로/반작용 휠', kind: 'mech', torque: 800, rpm: 1200, cost: 600000000, drive: 'elec', watts: 600 },
      ],
      generators: [
        { id: 'sp_gen', name: '우주급 전원 어레이', kind: 'standalone', watts: 12000, cost: 400000000 },
      ],
      machines: [
        { id: 'engine6', name: '로켓 엔진 제조', drive: 'elec', watts: 1200, rate: 0.3, cost: 200000000, heat: 0.6,
          output: 'rocket', inputs: [raw('alloy', 3, 1200000)] },
        { id: 'sat',     name: '위성 조립',   drive: 'elec', watts: 900, rate: 0.25, cost: 260000000, heat: 0.4,
          output: 'sat',    inputs: [link('cpu', 1), link('chip', 2)] },
        { id: 'launch',  name: '발사 서비스', drive: 'elec', watts: 1600, rate: 0.2, cost: 800000000, heat: 0.9,
          output: 'launch', inputs: [link('rocket', 1), link('sat', 1)] },
        { id: 'qa',      name: '품질 보증 랩', drive: 'elec', watts: 400, rate: 0, cost: 120000000, cooler: true,
          output: null, inputs: [] },
      ],
      products: [
        { id: 'rocket', name: '로켓 엔진',   base: 40000000 },
        { id: 'sat',    name: '위성',        base: 18000000 },
        { id: 'launch', name: '발사 서비스', base: 120000000 },
      ],
    },

    /* ===== 7 · 성간 산업 · 다이슨 스피어 ================================= */
    {
      id: 'star', name: '성간 산업', emoji: '🌌',
      tagline: '문명 규모의 자원 지휘 — 다이슨 스피어를 완성하라',
      goal: Infinity, invest: 12000000000,
      newCircuits: ['양자 컴퓨터', 'AI 자율 공장', '거대구조물 제어망', '자기복제 시스템'],
      newElements: ['우주 채굴', '다이슨 스웜', '항성 에너지 수확'],
      hazard: null,
      dyson: { target: 300, label: '다이슨 스피어' },  // segments to complete the game
      sources: [
        { id: 'fusion', name: '핵융합로', kind: 'mech', torque: 6000, rpm: 4000, cost: 8000000000, drive: 'elec', watts: 4000 },
      ],
      generators: [
        { id: 'st_gen', name: '항성 에너지 수확기', kind: 'standalone', watts: 120000, cost: 5000000000 },
      ],
      machines: [
        { id: 'mine',   name: '소행성 채굴', drive: 'elec', watts: 5000, rate: 0.3, cost: 6000000000, heat: 0,
          output: 'panel', inputs: [raw('asteroid', 4, 4000000), raw('helium3', 1, 8000000)] },
        { id: 'seg',    name: '세그먼트 공장', drive: 'elec', watts: 9000, rate: 0.2, cost: 12000000000, heat: 0,
          output: 'segment', inputs: [link('panel', 3), link('launch', 1)] },
        { id: 'probe',  name: '성간 탐사선', drive: 'elec', watts: 7000, rate: 0.12, cost: 18000000000, heat: 0,
          output: 'probe', inputs: [link('cpu', 4), link('segment', 1)] },
      ],
      products: [
        { id: 'panel',   name: '태양광 집열판',   base: 60000000 },
        { id: 'segment', name: '거대구조물 세그먼트', base: 500000000 },
        { id: 'probe',   name: '성간 탐사선',     base: 2100000000 },
      ],
    },
  ];

  // Flatten lookups built once.
  const PRODUCTS = {};
  const MACHINES = {};
  INDUSTRIES.forEach((ind, i) => {
    ind.index = i;
    ind.products.forEach(p => { p.industry = ind.id; PRODUCTS[p.id] = p; });
    ind.machines.forEach(m => { m.industry = ind.id; MACHINES[m.id] = m; });
  });

  const DATA = { CONFIG, INDUSTRIES, PRODUCTS, MACHINES, raw, link };

  if (typeof module !== 'undefined' && module.exports) module.exports = DATA;
  else root.DATA = DATA;
})(typeof window !== 'undefined' ? window : globalThis);
