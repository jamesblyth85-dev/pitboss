// ===================================================================== UI
const Core = window.PitCore;
const STORE_KEY = 'pitboss-v5';

// Typical defaults. Circular chamber wall thickness / overall dia follow the
// IPWEAQ DS-010 table pattern (W = D + 2t); base and roof thicknesses are
// typical values. Everything is editable.
// DS-010 table: wall W and floor t (outlet end); the precast roof slab is to the
// manufacturer's design, so its thickness here is a typical value.
const DIA_TABLE = {
  1050: { t: 150, tb: 150, roofT: 150 }, 1200: { t: 225, tb: 225, roofT: 200 },
  1350: { t: 225, tb: 225, roofT: 200 }, 1500: { t: 225, tb: 225, roofT: 200 },
  1800: { t: 250, tb: 225, roofT: 225 }, 2100: { t: 275, tb: 250, roofT: 250 },
};
const DN_LIST = [100, 150, 225, 300, 375, 450, 525, 600, 675, 750, 825, 900, 1050, 1200];
const TYPES = {
  kerb: { label: 'Kerb inlet gully – lip in line', ref: 'IPWEAQ DS-063 (lintel DS-061, grate DS-062, kerbs RS-080)', short: 'Kerb inlet (lip in line)' },
  kil: { label: 'Kerb inlet gully – kerb in line', ref: 'IPWEAQ DS-060 (lintel DS-061, grate DS-062, kerbs RS-080)', short: 'Kerb inlet (kerb in line)' },
  anti: { label: 'Anti-ponding gully – kerb in line', ref: 'IPWEAQ DS-068 (grate DS-062, kerbs RS-080) – for isolated low points only, its capture is not counted in hydraulic design', short: 'Anti-ponding gully' },
  field: { label: 'Field inlet pit', ref: 'DS-050 style', short: 'Field inlet' },
  mhc: { label: 'Access chamber – circular', ref: 'DS-010 / DS-011 style', short: 'Access chamber' },
  mhr: { label: 'Access chamber – rectangular', ref: 'DS-013 roof slab style', short: 'Access chamber' },
};
const SIDES = [['F', 'Front −Y'], ['Bk', 'Back +Y'], ['L', 'Left −X'], ['R', 'Right +X'], ['A', 'Skewed (angle)']];
const FACETS = { coarse: [32, 16], normal: [64, 32], fine: [96, 48] };
const KERB_CATS = [['barrier', 'Barrier'], ['semi', 'Semi-mountable'], ['mount', 'Mountable']];
const KERB_DEFAULT = { barrier: 'B1', semi: 'SM2', mount: 'M1' };

const pipe = (name, side, angle, dn, inv, outlet) => ({ name, side, angle, dn, od: null, inv, offset: 0, stub: 500, outlet: !!outlet });

function preset(type) {
  const P = Core.defaults();
  P.type = type;
  if (type === 'kil') {
    // IPWEAQ DS-060 kerb in line: same gully box, lintel and tray as DS-063; top of kerb 200 above
    // the inlet invert (150 kerb + 50 drop), lintel bears 155 below it; kerb face in line with the
    // lintel nose, 150 apron out to the pit's road face tapering back to the lip (1000 downstream,
    // to the end of the lintel upstream, 1500 min, so an M lintel); 1000 kerb transitions.
    Object.assign(P, { shape: 'rect', L: 930, W: 835, t: 150, tY: null, depth: 1200, tb: 150, baseOver: 0, top: 'open' });
    Object.assign(P.lintel, { on: true, len: 3600, endOver: 50, top: 200, throatEnd: 155 });
    Object.assign(P.kerb, { on: true, cat: 'barrier', profile: 'B1', depr: 50, transUp: 1000, transDown: 1000, taper: 1000 });
    P.bench.on = false; P.grate.on = true;
    const sd = (name, side) => Object.assign(pipe(name, side, 0, 100, 200, false), { od: 110, offset: -192.5, stub: 300 });
    P.pipes = [pipe('Outlet', 'F', 270, 375, 0, true), sd('Side drain L', 'L'), sd('Side drain R', 'R')];
  } else if (type === 'anti') {
    // IPWEAQ DS-068 anti-ponding: 930 x 610 box, 150 side walls, 210 front/back walls, 150 base,
    // M1 kerb (B1 in a sag) cast over the back wall, DS-062 grate from the kerb toe to the front
    // wall, 45 deg chamfer under the asphalt; lip in line, kerb steps back over 1000 downstream and
    // 1500 upstream (1000 each side in a sag); dia 100 stubs to front and both sides.
    Object.assign(P, { shape: 'rect', L: 930, W: 610, t: 150, tY: 210, depth: 1000, tb: 150, baseOver: 0, top: 'open' });
    P.lintel.on = false;
    Object.assign(P.kerb, { on: true, cat: 'mount', profile: 'M1', depr: 25, transUp: 1500, transDown: 1000 });
    P.bench.on = false; P.grate.on = true;
    const sd = (name, side) => Object.assign(pipe(name, side, 0, 100, 200, false), { od: 110, offset: 0, stub: 300 });
    P.pipes = [pipe('Outlet', 'F', 270, 375, 0, true), sd('Side drain L', 'L'), sd('Side drain R', 'R')];
  } else if (type === 'kerb') {
    // IPWEAQ DS-063 lip-in-line kerb inlet: 930 x 835 gully box, 150 walls and base,
    // 1500 max pavement to floor (floor modelled flat), outlet in the road-side wall,
    // dia 100 side drain stubs both sides 200 above the floor, DS-061 precast lintel over a
    // 225 wide inlet tray (floor 250 below the invert at the pit to 180 at the far end),
    // DS-062 grate and frame.
    Object.assign(P, { shape: 'rect', L: 930, W: 835, t: 150, depth: 1200, tb: 150, baseOver: 0, top: 'open' });
    P.lintel.on = true; P.bench.on = false; P.grate.on = true;
    const sd = (name, side) => Object.assign(pipe(name, side, 0, 100, 200, false), { od: 110, offset: -192.5, stub: 300 });
    P.pipes = [pipe('Outlet', 'F', 270, 375, 0, true), sd('Side drain L', 'L'), sd('Side drain R', 'R')];
  } else if (type === 'field') {
    Object.assign(P, { shape: 'rect', L: 900, W: 600, t: 150, depth: 1000, tb: 150, baseOver: 0, top: 'open' });
    P.lintel.on = false; P.bench.on = false;
    P.pipes = [pipe('Outlet', 'R', 0, 375, 0, true)];
  } else if (type === 'mhc') {
    Object.assign(P, { shape: 'circ', D: 1050, depth: 2000, baseOver: 0, top: 'roof', roofOver: 0 }, DIA_TABLE[1050]);
    P.opening = { shape: 'circ', D: 600, L: 600, W: 600, x: 0, y: 175 };
    P.lintel.on = false; P.bench.on = false;
    P.pipes = [pipe('Outlet', 'R', 0, 450, 0, true), pipe('Inlet', 'L', 180, 450, 30, false)];
  } else {
    Object.assign(P, { shape: 'rect', L: 1200, W: 900, t: 150, depth: 2000, tb: 150, baseOver: 0, top: 'roof', roofT: 200, roofOver: 0 });
    P.opening = { shape: 'circ', D: 600, L: 600, W: 600, x: 0, y: 0 };
    P.lintel.on = false; P.bench.on = false;
    P.pipes = [pipe('Outlet', 'R', 0, 450, 0, true), pipe('Inlet', 'L', 180, 450, 30, false)];
  }
  return P;
}
const defaultExport = () => ({
  units: 'm', x: 0, y: 0, z: 0, rot: 0, placement: 'block', block: '', blockAuto: true,
  layers: { struct: 'SW-PIT', pipes: 'SW-PIPE-STUB', inv: 'SW-PIT-INVERT', lintel: 'SW-PIT-LINTEL', grate: 'SW-PIT-GRATE', kerb: 'SW-KERB',
    hw: 'SW-HEADWALL', hwSnap: 'SW-HEADWALL-SNAP', plan: 'SW-PIT-PLAN', hwPlan: 'SW-HEADWALL-PLAN',
    rcp: 'SW-RCP', rcpJoint: 'SW-RCP-JOINT', rcpSnap: 'SW-RCP-SNAP', rcpPlan: 'SW-RCP-PLAN' },
  stubs: true, invertPoints: true, facets: 'normal', splitHoles: false, planView: false,
});

// headwalls (Civilmart): series, product code, pipe stub, base point
const defaultHeadwall = () => ({ series: 'qseal', code: 'HWQS-7C', stub: true, stubLen: 1000, od: null, datum: 'invert' });
// reinforced concrete pipes (Humes): joint type -> load class -> size -> profile
const defaultPipe = () => ({ type: 'bs', cls: 3, dn: 600, prof: 0, len: null, ring: true, band: true, grade: 0 });
let S = { K: 'pit', P: preset('kerb'), E: defaultExport(), H: defaultHeadwall(), Q: defaultPipe() };
try {
  let saved = JSON.parse(localStorage.getItem(STORE_KEY) || localStorage.getItem('mosh-pit-v5') || localStorage.getItem('pit-solid-builder-v5') || 'null');   // keep settings saved under the old names
  if (!saved) {   // carry v4 settings over with flat floors
    saved = JSON.parse(localStorage.getItem('pit-solid-builder-v4') || 'null');
    if (saved && saved.P) { delete saved.P.floorFall; if (saved.P.bench) saved.P.bench.on = false; }
  }
  if (saved && saved.P && saved.E && TYPES[saved.P.type]) {
    const base = preset(saved.P.type);
    S.P = Object.assign(base, saved.P, { lintel: Object.assign(base.lintel, saved.P.lintel), bench: Object.assign(base.bench, saved.P.bench), opening: Object.assign(base.opening, saved.P.opening),
      grate: Object.assign(base.grate, saved.P.grate), kerb: Object.assign(base.kerb, saved.P.kerb), chamber: Object.assign(base.chamber, saved.P.chamber) });
    S.E = Object.assign(defaultExport(), saved.E, { layers: Object.assign(defaultExport().layers, saved.E.layers) });
    if (saved.K === 'headwall' || saved.K === 'pipe') S.K = saved.K;
    if (saved.Q) { S.Q = Object.assign(defaultPipe(), saved.Q); try { Core.pipeSpec(S.Q); } catch (e) { S.Q = defaultPipe(); } }
    if (saved.H) { S.H = Object.assign(defaultHeadwall(), saved.H); try { Core.headwallSpec(S.H.code); } catch (e) { S.H = defaultHeadwall(); } }
  }
} catch (e) { /* storage unavailable */ }
const persist = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } };

const get = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
const set = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; };

const isKerbFam = (P) => P.type === 'kerb' || P.type === 'kil' || P.type === 'anti';
const hasLintelOpt = (P) => P.type === 'kerb' || P.type === 'kil';
const hasChamberOpt = (P) => (isKerbFam(P) || P.type === 'field') && P.shape !== 'circ';
const chamberOn = (P) => hasChamberOpt(P) && P.chamber.on;
function chamberTag() {
  const P = S.P;
  if (!chamberOn(P)) return '';
  return P.chamber.shape === 'rect' ? `_ON_${P.chamber.L}x${P.chamber.W}` : `_ON_D${P.chamber.D}`;
}
// pipes entering a circular chamber are set by angle; give them one that matches their wall
const SIDE_ANGLE = { R: 0, Bk: 90, L: 180, F: 270 };
function syncPipeAngles() { for (const p of S.P.pipes) if (p.side in SIDE_ANGLE) p.angle = SIDE_ANGLE[p.side]; }
function autoBlockName() {
  if (S.K === 'headwall') { try { const sp = Core.headwallSpec(S.H.code); return sp.code + (sp.indicative ? '_INDICATIVE' : ''); } catch (e) { return 'HEADWALL'; } }
  if (S.K === 'pipe') { try { const q = Core.pipeSpec(S.Q); return `RCP_DN${q.dn}_C${q.cls}_${q.short}` + (q.nprof > 1 ? `_OD${q.od}` : ''); } catch (e) { return 'RCP'; } }
  const P = S.P;
  if (P.type === 'anti') return `AP_${P.L}x${P.W}` + chamberTag() + `_${P.kerb.profile}${P.lintel.pos === 'sag' ? '_SAG' : ''}`;
  if (hasLintelOpt(P)) {
    const lin = P.lintel.on && P.top !== 'roof';
    const typ = { 2400: 'S', 3600: 'M', 4800: 'L' }[+P.lintel.len] || 'L' + P.lintel.len;
    return `${P.type === 'kil' ? 'KK' : 'KI'}_${P.L}x${P.W}` + chamberTag() + (lin ? `_${typ}${P.lintel.pos === 'sag' ? '_SAG' : ''}${P.kerb.on ? '_' + P.kerb.profile : ''}` : '');
  }
  if (P.type === 'field') return `FI_${P.L}x${P.W}` + chamberTag();
  if (P.type === 'mhc') return `AC_D${P.D}`;
  return `AC_${P.L}x${P.W}`;
}

// ------------------------------------------------------------ panel UI
const panel = document.getElementById('panel');
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null) el.append(c.nodeType ? c : document.createTextNode(c));
  return el;
};

const rootObj = (root) => (root === 'E' ? S.E : root === 'H' ? S.H : root === 'Q' ? S.Q : root === 'S' ? S : S.P);
function num(label, root, path, o = {}) {
  const obj = rootObj(root);
  const v = get(obj, path);
  const inp = h('input', { type: 'number', step: o.step || 'any', min: o.min, max: o.max, value: v == null ? '' : v, placeholder: o.placeholder || '', inputmode: 'decimal' });
  inp.addEventListener('input', () => {
    const raw = inp.value.trim();
    if (raw === '' && o.allowEmpty) set(obj, path, null);
    else { const n = parseFloat(raw); if (!isFinite(n)) return; set(obj, path, n); }
    if (o.after) o.after();
    changed(o.rerender);
  });
  return h('div', { class: 'f' + (o.wide ? ' wide' : '') }, h('label', { title: label }, label, o.unit ? h('i', {}, ' ' + o.unit) : null), inp);
}
function txt(label, root, path, o = {}) {
  const obj = rootObj(root);
  const inp = h('input', { type: 'text', value: get(obj, path) || '', placeholder: o.placeholder || '', spellcheck: 'false' });
  inp.addEventListener('input', () => { set(obj, path, inp.value); if (o.after) o.after(); changed(false, !o.geom); });
  return h('div', { class: 'f' + (o.wide ? ' wide' : '') }, h('label', {}, label), inp);
}
function seg(label, root, path, options, o = {}) {
  const obj = rootObj(root);
  const cur = get(obj, path);
  const box = h('div', { class: 'seg' });
  for (const [val, lab] of options) {
    box.append(h('button', { class: val === cur ? 'on' : '', type: 'button', onclick: () => {
      if (val === get(obj, path)) return;
      if (path === 'units' && root === 'E') { const f = val === 'mm' ? 1000 : 0.001; for (const k of ['x', 'y', 'z']) S.E[k] = +(S.E[k] * f).toFixed(6); }
      set(obj, path, val); if (o.after) o.after(val); changed(true, o.noGeom); } }, lab));
  }
  return h('div', { class: 'f' + (o.wide !== false ? ' wide' : '') }, label ? h('label', {}, label) : null, box);
}
function chk(label, root, path, o = {}) {
  const obj = rootObj(root);
  const inp = h('input', { type: 'checkbox' });
  inp.checked = !!get(obj, path);
  inp.addEventListener('change', () => { set(obj, path, inp.checked); changed(true, o.noGeom); });
  return h('label', { class: 'chk' + (o.wide !== false ? ' f wide' : '') , style: o.wide !== false ? 'flex-direction:row' : '' }, inp, label);
}
function sel(label, root, path, options, o = {}) {
  const obj = rootObj(root);
  const s = h('select', {});
  for (const [val, lab] of options) { const op = h('option', { value: val }, lab); if (String(val) === String(get(obj, path))) op.selected = true; s.append(op); }
  s.addEventListener('change', () => { set(obj, path, o.numeric ? +s.value : s.value); if (o.after) o.after(); changed(!!o.rerender, o.noGeom); });
  return h('div', { class: 'f' + (o.wide ? ' wide' : '') }, h('label', {}, label), s);
}
const chips = (items) => h('div', { class: 'chips' }, items.map(([lab, on, fn]) => h('button', { type: 'button', class: on ? 'on' : '', onclick: fn }, lab)));
// ------------------------------------------------------------ workspace (Groundwork-style steps, rail and menus)
const KIND_LABEL = { pit: 'Pits & manholes', headwall: 'Headwalls', pipe: 'Pipes' };
const INTRO = {
  pit: 'Work down these steps to set up the pit or manhole, its pipes and where it sits. Download the DXF from Export at the top whenever it looks right.',
  headwall: 'Pick the Civilmart headwall, then the pipe and where it sits. Download the DXF from Export at the top.',
  pipe: 'Pick the joint type, then the load class and the size, then the length, grade and placement. Download the DXF from Export at the top.',
};
const OPEN = { pit: 'Structure', headwall: 'Headwall', pipe: 'Pipe' };   // the open step of each product, by title ('' = all closed)
let PANE = 'steps', SECS = [];
const LASTSECS = {};   // the steps of each product, for the rail while the About pane is showing
const ic = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.7'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.innerHTML = d; return s; };
const ICONS = {
  Structure: '<path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9"/>',
  Chamber: '<ellipse cx="12" cy="5.5" rx="7.5" ry="2.5"/><path d="M4.5 5.5v13c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5v-13"/>',
  Top: '<path d="M2.5 9.5h19v3h-19z"/><path d="M5 12.5v8M19 12.5v8"/><rect x="9" y="5.5" width="6" height="4"/>',
  'Grate & frame': '<rect x="3.5" y="5" width="17" height="14" rx="1"/><path d="M7.5 5v14M10.5 5v14M13.5 5v14M16.5 5v14"/>',
  'Kerb & channel': '<path d="M2.5 18.5h7.5l3.5-2.5h3.5V9.5h4.5"/><path d="M2.5 21h19"/><path d="M10 18.5V21M17 16v5" stroke-dasharray="1.6 1.4"/>',
  'Kerb inlet': '<path d="M2.5 19.5h19"/><path d="M5 19.5V9h14v10.5"/><path d="M3 9h18M8 13.5h8"/>',
  Pipes: '<ellipse cx="6" cy="12" rx="2.5" ry="5"/><path d="M6 7h12M6 17h12"/><ellipse cx="18" cy="12" rx="2.5" ry="5"/>',
  Pipe: '<ellipse cx="6" cy="12" rx="2.5" ry="5"/><path d="M6 7h12M6 17h12"/><ellipse cx="18" cy="12" rx="2.5" ry="5"/>',
  Headwall: '<path d="M2.5 19.5h19"/><path d="M6 19.5V6h12v13.5"/><circle cx="12" cy="14" r="3"/><path d="M6 6 2.5 9.5v10M18 6l3.5 3.5v10"/>',
  'Joint & length': '<path d="M2.5 8h9v8h-9"/><path d="M21.5 6h-7.5v12h7.5"/><path d="M11.5 10h4M11.5 14h4"/>',
  'Placement & export': '<path d="M4 14v5a1 1 0 001 1h14a1 1 0 001-1v-5"/><path d="M12 14V3M7.5 7.5L12 3l4.5 4.5"/>',
  about: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
};
const SHORT = { 'Placement & export': 'Export', 'Joint & length': 'Joint', 'Kerb inlet': 'Kerb inlet' };
const chev = () => ic('<path d="M6 9l6 6 6-6"/>');
// steps are numbered in the order they appear; each is known by its title
const sec = (title, _n, ...kids) => {
  const i = SECS.length;
  SECS.push({ key: title, title });
  const open = OPEN[S.K] === title || !!window.__pitAll;   // __pitAll: every step open (used by the automated tests)
  const card = h('section', { class: 'stCard' + (open ? ' on' : ''), 'data-i': String(i) },
    h('h2', {}, h('button', { type: 'button', class: 'stHd', 'aria-expanded': open ? 'true' : 'false',
      onclick: () => { OPEN[S.K] = open ? '' : title; render(); if (!open) scrollStep(title); } },
    h('span', { class: 'stN' }, String(i + 1)), h('span', { class: 'stT' }, title), chev())));
  if (open) card.append(h('div', { class: 'stBd' }, ...kids));
  return card;
};
function scrollStep(key) {
  requestAnimationFrame(() => { const i = SECS.findIndex((s) => s.key === key); const c = i >= 0 && panel.querySelector(`.stCard[data-i="${i}"]`); if (c) c.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
}
const phone = () => window.matchMedia('(max-width: 760px)').matches;
function showPanel() { document.body.classList.remove('wsNoPanel', 'wsNoLeft', 'wsClean'); if (phone()) document.body.classList.add('drawer'); syncToggles(); }
function openStep(key) { PANE = 'steps'; OPEN[S.K] = key; showPanel(); render(); scrollStep(key); }
function setKind(k) {
  if (k === S.K) return;
  S.K = k; PANE = 'steps';
  if (S.E.blockAuto) S.E.block = '';
  if (viewer) viewer.fitted = false;
  changed(true);
}
function render() {
  panel.innerHTML = ''; SECS = [];
  document.querySelectorAll('#wsMode .wsModeB').forEach((b) => { const on = b.dataset.k === S.K; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
  document.getElementById('wsPanelT').textContent = PANE === 'about' ? 'About Pitboss' : KIND_LABEL[S.K];
  const us = document.getElementById('unitSel'); if (us) us.value = S.E.units;
  if (PANE === 'about') { renderAbout(); SECS = LASTSECS[S.K] || []; }
  else {
    panel.append(h('p', { class: 'stIntro' }, INTRO[S.K]));
    renderSteps();
    LASTSECS[S.K] = SECS.slice();
    // Back / Next under the open step, like Groundwork's steps
    const i = SECS.findIndex((s) => s.key === OPEN[S.K]);
    const card = i >= 0 ? panel.querySelector(`.stCard[data-i="${i}"] .stBd`) : null;
    if (card) card.append(h('div', { class: 'stNav' },
      h('button', { type: 'button', class: 'btn', disabled: i === 0, onclick: () => openStep(SECS[i - 1].key) }, '‹ Back'),
      i < SECS.length - 1 ? h('button', { type: 'button', class: 'btn primary', onclick: () => openStep(SECS[i + 1].key) }, 'Next ›') : null));
  }
  buildRail();
}
function buildRail() {
  const rail = document.getElementById('wsRail');
  if (!rail) return;
  rail.innerHTML = '';
  const closed = document.body.classList.contains('wsNoPanel');
  const btn = (icon, label, title, on, fn) => h('button', { type: 'button', class: 'ib' + (on ? ' on' : ''), title, 'aria-label': title, onclick: fn }, ic(icon), h('span', { class: 'rl' }, label));
  SECS.forEach((s, i) => rail.append(btn(ICONS[s.title] || ICONS.Structure, SHORT[s.title] || s.title, `${i + 1}. ${s.title}`, !closed && PANE === 'steps' && OPEN[S.K] === s.key, () => openStep(s.key))));
  rail.append(h('span', { class: 'wsRsep' }), h('span', { class: 'wsRsp' }));
  rail.append(btn(ICONS.about, 'About', 'About Pitboss', !closed && PANE === 'about', () => { PANE = 'about'; showPanel(); render(); }));
}
function renderAbout() {
  const P = (t) => h('p', {}, t);
  panel.append(h('div', { class: 'about' },
    h('div', { class: 'abHd' }, document.querySelector('#wsBrand .gwMark').cloneNode(true), h('div', {}, h('b', {}, 'PIT', h('i', {}, 'BOSS')), h('div', { style: 'color:var(--t2);font-size:13px' }, 'Version 1.6 · a companion to Groundwork (formerly Mosh Pit)'))),
    P('Pitboss builds stormwater pits, headwalls and concrete pipes as ACIS 3D solids in a DXF (R2010) for AutoCAD, Civil 3D and BricsCAD. Everything runs in your browser: nothing is uploaded, it works offline once loaded, and your last settings are remembered on this device.'),
    h('h3', {}, 'What it builds'),
    h('ul', {}, h('li', {}, 'Pits & manholes: IPWEA Queensland kerb inlet, field inlet and anti-ponding gullies, access chambers (circular and rectangular), chambers under gullies, kerb & channel transitions, pipe holes and stubs.'),
      h('li', {}, 'Headwalls: Civilmart Q-Seal and pipe headwalls (catalogue pp.30–31), with an optional pipe stub.'),
      h('li', {}, 'Pipes: Humes steel reinforced concrete pipes, flush joint and rubber ring joint (belled socket and in-wall), by load class and size.')),
    h('h3', {}, 'The exported DXF'),
    P('Each product is one or more closed ACIS solids, as a block and insert or as plain solids at your coordinates, with snap points at the inverts. Every 3D layer is set not to plot; an optional 2D plan view block (the edges seen from above) sits at elevation 0 on its own plotting layer. A 3DFACE mesh version is there for software that cannot read ACIS.'),
    h('h3', {}, 'Using the 3D view'),
    P(h('span', {}, 'Drag to orbit, right-drag or ', h('kbd', {}, 'Shift'), '-drag to pan, wheel to zoom; on a touch screen, two fingers pan and pinch. The View tools switch to plan and elevations, cut the model open and show the finished surface.')),
    h('h3', {}, 'What is modelled'),
    P('Pits: walls, flat floor and base, roof slab, access opening, DS-061 lintel and inlet tray, DS-062 grate and frame, RS-080 kerb & channel transitions and apron, pipe penetrations and benching. Not modelled: road grade and crossfall, grate crossfall, hinge pins, step irons, reinforcement.'),
    P('Headwalls are envelope solids: no lifting inserts, ferrules, subsoil outlets, chamfers or reinforcement. Pipe headwalls are indicative (the catalogue gives only the pipe size and cut-out).'),
    P('Pipes: barrel ID and OD and the socket dimensions are Humes table values; the joint profiles are proportioned from the manual’s figures and are indicative. No lifting holes, witness marks or reinforcement.'),
    h('h3', {}, 'Sources'),
    h('ul', {}, h('li', {}, 'IPWEA Queensland standard drawings (DS-010, DS-050, DS-060 to DS-068, RS-080), as interpreted for this tool.'), h('li', {}, 'Civilmart product catalogue, headwalls pp.30–31.'), h('li', {}, 'Humes Concrete Pipe Reference Manual, Tables 3.1, 4.2 and 4.3.')),
    P('Check the output against the current standard drawings, manufacturer data, the project drawings and the local council’s requirements before relying on it. Not affiliated with or endorsed by IPWEA, Civilmart or Humes.'),
    h('h3', {}, 'Credits'),
    P('Pitboss v1.7 · Developed by James Blyth using Claude. Geometry kernel: manifold-3d (Apache License 2.0). DWG writing: acadrust (Mozilla Public License 2.0).'),
    h('div', { class: 'stNav' }, h('button', { type: 'button', class: 'btn', onclick: () => { PANE = 'steps'; render(); } }, '‹ Back to the steps'))));
}

function renderSteps() {
  const P = S.P, E = S.E;
  const circ = P.shape === 'circ';
  const roof = P.top === 'roof';
  if (S.K === 'headwall') { renderHeadwall(); return; }
  if (S.K === 'pipe') { renderPipe(); return; }

  // 1 structure
  const typeSel = h('select', {});
  for (const [k, v] of Object.entries(TYPES)) { const op = h('option', { value: k }, v.label); if (k === P.type) op.selected = true; typeSel.append(op); }
  typeSel.addEventListener('change', () => { const keepStubs = P.stubs; S.P = preset(typeSel.value); S.P.stubs = keepStubs; changed(true); });
  const s1 = [h('div', { class: 'f wide' }, h('label', {}, 'Structure type'), typeSel)];
  if (circ) {
    s1.push(h('div', { class: 'grid', style: 'margin-top:10px' },
      num('Internal diameter', 'P', 'D', { unit: 'mm', min: 300 }),
      num('Wall thickness', 'P', 't', { unit: 'mm', min: 50 })));
    s1.push(chips(Object.keys(DIA_TABLE).map((d) => [d, +d === +P.D, () => { Object.assign(P, { D: +d }, DIA_TABLE[d]); if (P.opening) P.opening.y = Math.max(0, d / 2 - 350); changed(true); }])));
  } else {
    s1.push(h('div', { class: 'grid', style: 'margin-top:10px' },
      num('Internal length (X)', 'P', 'L', { unit: 'mm', min: 200 }),
      num('Internal width (Y)', 'P', 'W', { unit: 'mm', min: 200 }),
      num('Side walls (X)', 'P', 't', { unit: 'mm', min: 50 }),
      num('Front & back walls (Y)', 'P', 'tY', { unit: 'mm', min: 50, allowEmpty: true, placeholder: String(P.t) })));
    const sizes = P.type === 'field' ? [[600, 600], [900, 600], [900, 900]] : P.type === 'anti' ? [[930, 610]] : isKerbFam(P) ? [[930, 835]] : [[900, 900], [1200, 900], [1200, 1200], [1500, 1200]];
    s1.push(chips(sizes.map(([l, w]) => [`${l}×${w}`, +P.L === l && +P.W === w, () => { P.L = l; P.W = w; changed(true); }])));
  }
  s1.push(h('div', { style: 'margin-top:12px' }, seg('Model as', 'P', 'mode', [['hollow', 'Concrete structure'], ['envelope', 'Solid envelope']])));
  s1.push(h('p', { class: 'hint' }, `${TYPES[P.type].ref}. Defaults are typical values – check them against the council-adopted IPWEAQ drawing before relying on them.`));
  panel.append(sec('Structure', '1', ...s1));

  // 2 chamber
  const g2 = h('div', { class: 'grid' },
    num(chamberOn(P) ? 'Depth to chamber floor' : 'Depth, top of pit to floor', 'P', 'depth', { unit: 'mm', min: 300 }),
    num('Base slab thickness', 'P', 'tb', { unit: 'mm', min: 50 }),
    num('Base projection', 'P', 'baseOver', { unit: 'mm', min: 0 }),
  );
  const s2 = [g2];
  if (hasChamberOpt(P)) {
    const mode = P.chamber.on ? P.chamber.shape : 'none';
    const box = h('div', { class: 'seg' });
    for (const [val, lab] of [['none', 'Same as gully box'], ['circ', 'Circular'], ['rect', 'Rectangular']]) {
      box.append(h('button', { type: 'button', class: val === mode ? 'on' : '', onclick: () => {
        if (val === mode) return;
        const C = S.P.chamber;
        if (val === 'none') C.on = false;
        else {
          if (!C.on) {
            C.gd = Math.max(150, +C.gd || 700);
            if (S.P.depth < C.gd + C.slabT + 900) S.P.depth = Math.ceil((C.gd + C.slabT + 1200) / 100) * 100;
            for (const q of S.P.pipes) if (!q.into) q.into = +q.dn <= 150 && isKerbFam(S.P) ? 'gully' : 'chamber';
          }
          C.on = true; C.shape = val;
          if (val === 'circ') syncPipeAngles();
        }
        changed(true);
      } }, lab));
    }
    s2.push(h('div', { class: 'f wide', style: 'margin-top:12px' }, h('label', {}, 'Chamber below the gully box'), box));
    if (P.chamber.on) {
      const C = P.chamber, cg = h('div', { class: 'grid', style: 'margin-top:10px' });
      if (C.shape === 'circ') cg.append(num('Chamber internal dia.', 'P', 'chamber.D', { unit: 'mm', min: 600 }));
      else cg.append(num('Chamber length (X)', 'P', 'chamber.L', { unit: 'mm', min: 600 }), num('Chamber width (Y)', 'P', 'chamber.W', { unit: 'mm', min: 600 }));
      cg.append(num('Chamber wall thickness', 'P', 'chamber.t', { unit: 'mm', min: 50 }),
        num('Gully box depth to slab', 'P', 'chamber.gd', { unit: 'mm', min: 150 }),
        num('Transition slab thickness', 'P', 'chamber.slabT', { unit: 'mm', min: 50 }),
        num('Chamber offset X', 'P', 'chamber.x', { unit: 'mm' }), num('Chamber offset Y', 'P', 'chamber.y', { unit: 'mm' }));
      s2.push(cg);
      if (C.shape === 'circ') s2.push(chips(Object.keys(DIA_TABLE).map((d) => [d, +d === +C.D, () => { C.D = +d; C.t = DIA_TABLE[d].t; changed(true); }])));
      else s2.push(chips([[1200, 900], [1200, 1200], [1500, 1200], [1500, 1500], [1800, 1500]].map(([l, w]) => [`${l}×${w}`, +C.L === l && +C.W === w, () => { C.L = l; C.W = w; changed(true); }])));
      s2.push(h('p', { class: 'hint' }, `The ${isKerbFam(P) ? 'gully' : 'field inlet'} box (section 1 sizes) sits on a transition slab over the chamber; the opening between them is the overlap of the two plans. Depth above is the total, top of pit to chamber floor. Circular wall thicknesses follow DS-010 (chips); slab per DS-011 / DS-013 style – check it. Offsets move the chamber centre relative to the box centre (−Y is the road side). Each pipe below can enter the chamber or the gully box.`));
    }
  }
  if (P.mode !== 'envelope') {
    s2.push(h('div', { style: 'margin-top:10px' }, chk('Benching with channels to the outlet', 'P', 'bench.on')));
    if (P.bench.on) s2.push(h('div', { class: 'grid', style: 'margin-top:8px' }, num('Benching height', 'P', 'bench.frac', { unit: '× outlet DN', min: 0.1, max: 1.5, step: 0.05 })));
  }
  panel.append(sec('Chamber', '2', ...s2));

  // 3 top
  const s3 = [seg('', 'P', 'top', [['open', 'Open top (grate)'], ['roof', 'Roof slab']], { after: () => { if (S.P.top === 'roof') S.P.lintel.on = false; } })];
  if (roof) {
    s3.push(h('div', { class: 'grid', style: 'margin-top:10px' },
      num('Roof slab thickness', 'P', 'roofT', { unit: 'mm', min: 50 }),
      num('Roof projection', 'P', 'roofOver', { unit: 'mm', min: 0 })));
    s3.push(h('div', { style: 'margin-top:10px' }, seg('Access opening', 'P', 'opening.shape', [['circ', 'Circular'], ['rect', 'Rectangular']])));
    const g = h('div', { class: 'grid', style: 'margin-top:8px' });
    if (P.opening.shape === 'circ') g.append(num('Opening diameter', 'P', 'opening.D', { unit: 'mm', min: 300 }));
    else g.append(num('Opening X', 'P', 'opening.L', { unit: 'mm', min: 200 }), num('Opening Y', 'P', 'opening.W', { unit: 'mm', min: 200 }));
    g.append(num('Offset X', 'P', 'opening.x', { unit: 'mm' }), num('Offset Y', 'P', 'opening.y', { unit: 'mm' }));
    s3.push(g);
  } else {
    s3.push(h('p', { class: 'hint' }, isKerbFam(P) ? `Z = 0 is the channel invert at the inlet = top of the pit walls and grate (the grate crossfall is not modelled). ${P.type === 'anti' ? 'The kerb over the back wall rises from its toe at the grate.' : 'The lintel top is top of kerb.'}` : 'Z = 0 is the top of the walls; a grate, if modelled, sits flush in the opening.'));
  }
  panel.append(sec('Top', '3', ...s3));

  // grate & frame
  if (!roof && !circ && P.mode !== 'envelope') {
    const ds062 = (hasLintelOpt(P) && P.lintel.on) || P.type === 'anti';
    const sg = [chk(ds062 ? 'Model the DS-062 grate and frame (steel solids)' : 'Model the grate and frame (separate steel solid)', 'P', 'grate.on')];
    if (P.grate.on && ds062) {
      if (P.type !== 'anti') sg.push(h('div', { class: 'grid', style: 'margin-top:10px' }, num('Frame lap onto road-side wall', 'P', 'grate.lap', { unit: 'mm', min: 0 })));
      sg.push(h('p', { class: 'hint' }, 'DS-062 class D hinged bikesafe grate, 620 \u00d7 924 \u00d7 75: 75 \u00d7 10 edge flats, 13 transverse 75 \u00d7 10 flats @ 65, five 16 \u00d7 16 bars flush on top. Frame: 90 \u00d7 90 \u00d7 10 angles, 930 \u00d7 660 internal, end flanges out over the side walls, 10 flat on the lintel edge. ' + (P.type === 'anti' ? 'The hinge flat sits against the back wall under the kerb toe and the road edge laps onto the front wall (70 for a 610 wide box); the front wall top is chamfered 45\u00b0 from 20 past the frame, under the asphalt (DS-068 Detail A).' : 'The road edge laps 50 onto the wall (DS-063 Detail A, 100 of the wall left).') + ' Frame pockets are cut from the concrete. Hinge pins, lugs and handles are not modelled.'));
    } else if (P.grate.on) {
      sg.push(h('div', { class: 'grid', style: 'margin-top:10px' },
        num('Frame depth', 'P', 'grate.depth', { unit: 'mm', min: 20 }), num('Frame lap onto walls', 'P', 'grate.lap', { unit: 'mm', min: 0 }),
        num('Frame flange thickness', 'P', 'grate.flangeT', { unit: 'mm', min: 3 }), num('Frame leg thickness', 'P', 'grate.legT', { unit: 'mm', min: 3 })));
      sg.push(h('div', { style: 'margin-top:10px' }, seg('Bearing bars run', 'P', 'grate.dir', [['Y', 'Across the channel (Y)'], ['X', 'Along the kerb (X)']])));
      sg.push(h('div', { class: 'grid', style: 'margin-top:8px' },
        num('Bearing bar width', 'P', 'grate.barW', { unit: 'mm', min: 3 }), num('Bearing bar depth', 'P', 'grate.barD', { unit: 'mm', min: 5 }),
        num('Bearing bar spacing', 'P', 'grate.pitch', { unit: 'mm crs', min: 10 }), num('Cross bars', 'P', 'grate.crossN', { unit: 'no.', min: 0, step: 1 }),
        num('Cross bar width', 'P', 'grate.crossW', { unit: 'mm', min: 3 }), num('Cross bar depth', 'P', 'grate.crossD', { unit: 'mm', min: 3 })));
      sg.push(h('p', { class: 'hint' }, 'Fills the pit opening; the frame flange laps onto the wall tops and is rebated into them. Bar tops are flush with Z = 0.'));
    }
    panel.append(sec('Grate & frame', 'G', ...sg));
  }

  // 4 lintel
  if (hasLintelOpt(P) && !roof) {
    const s4 = [chk('DS-061 precast lintel and extended inlet tray', 'P', 'lintel.on')];
    if (P.lintel.on) {
      s4.push(h('div', { style: 'margin-top:10px' }, seg('Location', 'P', 'lintel.pos', [['grade', 'On grade (pit downstream)'], ['sag', 'In sag (pit centred)']],
        { after: (v) => { S.P.kerb.transUp = v === 'sag' ? 1000 : 2000; S.P.kerb.transDown = 1000; } })));
      s4.push(h('div', { class: 'grid', style: 'margin-top:10px' },
        num('Lintel length (A)', 'P', 'lintel.len', { unit: 'mm', min: 800 }),
        P.lintel.pos === 'sag' ? null : num('Overhang past pit end', 'P', 'lintel.endOver', { unit: 'mm', min: 0 })));
      s4.push(chips([['S 2400', 2400], ['M 3600', 3600], ['L 4800', 4800]].map(([lab, l]) => [lab, +P.lintel.len === l, () => { P.lintel.len = l; changed(true); }])));
      s4.push(h('div', { class: 'grid', style: 'margin-top:10px' },
        num('Top of kerb above inlet invert', 'P', 'lintel.top', { unit: 'mm', min: 100, max: 355 }),
        num('Tray floor below invert, at pit', 'P', 'lintel.throatPit', { unit: 'mm', min: 20 }),
        num('Tray floor below invert, far end', 'P', 'lintel.throatEnd', { unit: 'mm', min: 20 }),
        num('Inlet tray width', 'P', 'lintel.trayW', { unit: 'mm', min: 50 }),
        num('Tray front lip', 'P', 'lintel.lipT', { unit: 'mm', min: 50 }),
        num('Tray base', 'P', 'lintel.trayBase', { unit: 'mm', min: 50 }),
        num('Tray end wall', 'P', 'lintel.endL', { unit: 'mm', min: 50 })));
      s4.push(h('p', { class: 'hint' }, P.type === 'kil'
        ? 'DS-061 lintel (355 deep, 380 top, 425 base, 150 web on the back wall, sloped end legs, 305 \u00d7 230 back chamfers). DS-060: top of kerb 200 above the inlet invert (setout), so the lintel bears 155 below it; tray 150 | 225 | 150 on a 150 base, floor 250 below the invert at the pit (450 below top of kerb) rising 95 to the lintel seat at the far end. Upstream the lintel should reach 1500 past the pit. Flow runs toward \u2212X. The lintel exports as its own solid.'
        : 'DS-061 lintel: 355 deep, 380 wide on top, 425 at the base, 150 back web on the back wall, 280 throat at the nose, end legs 180 / 215 / 300 long, back corners chamfered 305 \u00d7 230. Its top is top of kerb, 175 above the inlet invert (150 kerb + 25 depression, DS-063 A-A), so it bears 180 below the invert. Tray per DS-063 C-C: 150 | 225 | 150 on a 150 base, floor 250 below the invert at the pit rising to 180 at the far end. Flow runs toward \u2212X. The lintel exports as its own solid.'));
    }
    panel.append(sec('Kerb inlet', '4', ...s4));
  }
  if (isKerbFam(P) && !roof) {
    // kerb & channel transitions
    if (P.lintel.on || P.type === 'anti') {
      const anti = P.type === 'anti';
      const sk = [];
      if (anti) {
        sk.push(seg('Location', 'P', 'lintel.pos', [['grade', 'On grade'], ['sag', 'In sag']],
          { after: (v) => { Object.assign(S.P.kerb, v === 'sag' ? { transUp: 1000, transDown: 1000, cat: 'barrier', profile: 'B1' } : { transUp: 1500, transDown: 1000, cat: 'mount', profile: 'M1' }); } }));
      }
      sk.push(h('div', { style: anti ? 'margin-top:10px' : '' }, chk(anti ? 'Kerb & channel transitions each side' : 'Kerb & channel transitions', 'P', 'kerb.on')));
      if (P.kerb.on || anti) {
        const K = Core.KERBS;
        sk.push(h('div', { style: 'margin-top:10px' }, seg('Kerb type (RS-080)', 'P', 'kerb.cat', KERB_CATS,
          { after: (v) => { if (!K[S.P.kerb.profile] || K[S.P.kerb.profile].cat !== v) S.P.kerb.profile = KERB_DEFAULT[v]; } })));
        sk.push(h('div', { class: 'grid', style: 'margin-top:8px' },
          sel('Profile', 'P', 'kerb.profile', Object.entries(K).filter(([, d]) => d.cat === P.kerb.cat).map(([k, d]) => [k, d.name]), { wide: true, rerender: true })));
        const sag = P.lintel.pos === 'sag';
        sk.push(h('div', { class: 'grid', style: 'margin-top:10px' },
          num(sag ? 'Transition, \u2212X side' : 'Transition downstream (\u2212X)', 'P', 'kerb.transDown', { unit: 'mm', min: 100 }),
          num(sag ? 'Transition, +X side' : 'Transition upstream (+X)', 'P', 'kerb.transUp', { unit: 'mm', min: 100 }),
          num('Standard kerb run beyond', 'P', 'kerb.run', { unit: 'mm', min: 0 }),
          num('Channel drop at inlet', 'P', 'kerb.depr', { unit: 'mm', min: 0 }),
          num('Apron thickness', 'P', 'kerb.apronT', { unit: 'mm', min: 50 }),
          P.type === 'kil' ? num(sag ? 'Apron taper, each side' : 'Apron taper downstream', 'P', 'kerb.taper', { unit: 'mm', min: 100 }) : null));
        const d = K[P.kerb.profile] || K.B1;
        const kc = d.pts.some((p) => p[0] === 'lt');
        const tail = `${kc ? 'The channel widens into the apron.' : 'Kerb only (asphalt abuts): the apron fills the area between the lip line and the kerb face.'} Kerb and apron export on their own layer.`;
        if (P.type === 'kil') sk.push(h('p', { class: 'hint' }, `DS-060: the kerb face stays in line with the lintel nose. The 150 concrete apron comes out to the pit's road face and tapers back to the normal lip of channel ${sag ? 'over the taper length each side' : 'over the taper length downstream and by the end of the lintel upstream (1500 min)'}. Kerb transitions (1000 min) run from the lintel ends to the standard profile, its top level with the lintel top (200 above the inlet invert with the 50 channel drop). ${tail}`));
        else if (anti) sk.push(h('p', { class: 'hint' }, `DS-068: the kerb (${sag ? 'B1 in a sag' : 'M1 on grade'}) is cast over the back wall with its toe at the grate; its top stays level and the channel drops into the pit. Transitions ${sag ? '1000 each side' : '1000 downstream, 1500 upstream'}, measured from the inside of the pit: the lip of channel stays in line with the grate's road edge and the kerb steps back. ${P.kerb.on ? tail : 'Switch the transitions on to model them; the kerb over the pit is always part of the gully.'}`));
        else sk.push(h('p', { class: 'hint' }, `DS-063: ${sag ? '1000 each side in a sag' : '1000 downstream and 2000 upstream (1500 min) on grade'}. Over the transition the kerb face moves back to the lintel nose and its top rises to the lintel top, the channel invert drops by the depression, and a concrete apron fills from the lip of channel (in line with the road-side wall) to the face, flat at the inlet invert in front of the lintel and tray. ${tail}`));
      }
      panel.append(sec('Kerb & channel', 'K', ...sk));
    }
  }

  // 5 pipes
  const s5 = [];
  P.pipes.forEach((p, i) => {
    const outlet = h('button', { type: 'button', class: 'tag' + (p.outlet ? ' out' : ''), title: 'Benching channels drain to the outlet', onclick: () => { P.pipes.forEach((q, j) => (q.outlet = i === j)); changed(true); } }, p.outlet ? 'OUTLET' : 'inlet');
    const name = h('input', { type: 'text', value: p.name, spellcheck: 'false' });
    name.addEventListener('input', () => { p.name = name.value; changed(false); });
    const del = h('button', { type: 'button', class: 'x', title: 'Remove pipe', onclick: () => { P.pipes.splice(i, 1); if (P.pipes.length && !P.pipes.some((q) => q.outlet)) P.pipes[0].outlet = true; changed(true); } }, '×');
    const g = h('div', { class: 'grid' });
    const chOn = chamberOn(P), inG = chOn && p.into === 'gully';
    const tCirc = chOn && !inG ? P.chamber.shape === 'circ' : circ;
    if (chOn) g.append(sel('Into', 'P', `pipes.${i}.into`, [['chamber', 'Chamber'], ['gully', 'Gully box']], { rerender: true, after: () => { if (!p.into) p.into = 'chamber'; } }));
    if (tCirc) g.append(num('Angle', 'P', `pipes.${i}.angle`, { unit: '°' }));
    else {
      g.append(sel('Wall', 'P', `pipes.${i}.side`, SIDES, { rerender: true, after: () => { if (p.side in SIDE_ANGLE) p.angle = SIDE_ANGLE[p.side]; } }));
      if (p.side === 'A') g.append(num('Angle', 'P', `pipes.${i}.angle`, { unit: '°' }));
    }
    g.append(sel('DN', 'P', `pipes.${i}.dn`, DN_LIST.map((d) => [d, String(d)]), { numeric: true, after: () => { p.od = null; }, rerender: true }));
    g.append(num('Hole / OD', 'P', `pipes.${i}.od`, { unit: 'mm', allowEmpty: true, placeholder: String(Core.RCP_OD[p.dn] || Math.round(p.dn * 1.2)) }));
    g.append(num(inG ? 'Invert above slab' : 'Invert above floor', 'P', `pipes.${i}.inv`, { unit: 'mm' }));
    if (!tCirc || p.side === 'A') g.append(num(p.side === 'A' ? 'Offset (left of axis)' : p.side === 'L' || p.side === 'R' ? 'Offset (Y of centre)' : 'Offset (X of centre)', 'P', `pipes.${i}.offset`, { unit: 'mm' }));
    g.append(num('Stub length', 'P', `pipes.${i}.stub`, { unit: 'mm', min: 0 }));
    s5.push(h('div', { class: 'pipe' }, h('div', { class: 'ph' }, outlet, name, del), g));
  });
  s5.push(h('button', { type: 'button', class: 'btn small', onclick: () => {
    const n = P.pipes.length + 1;
    const usedS = new Set(P.pipes.map((q) => q.side)), usedA = new Set(P.pipes.map((q) => ((+q.angle % 360) + 360) % 360));
    const side = ['L', 'R', 'Bk', 'F'].find((x) => !usedS.has(x)) || 'L';
    const ang = [180, 90, 270, 0, 135, 225, 45, 315].find((x) => !usedA.has(x)) ?? 90;
    P.pipes.push(pipe(n === 1 ? 'Outlet' : 'Inlet ' + (n - 1), side, ang, n === 1 ? 375 : 300, n === 1 ? 0 : 30, n === 1));
    changed(true);
  } }, '+ Add pipe'));
  s5.push(h('div', { style: 'margin-top:10px' }, chk('Include pipe stubs as separate solids', 'P', 'stubs')));
  s5.push(h('p', { class: 'hint' }, 'Hole / OD defaults to the approximate outside diameter (RCP; uPVC for DN100/150). Inverts are measured from the floor, which is flat (from the top of the transition slab for pipes into a gully box over a chamber). DS-063: outlet in the road-side wall, \u00d8100 uPVC side drain stubs in both side walls 200 above the floor. Skewed: the angle is measured counter-clockwise from +X in plan; the pipe goes through whichever wall it meets, the hole is cut obliquely and the invert is set where the pipe axis meets the inside face.'));
  panel.append(sec('Pipes', '5', ...s5));

  // 6 placement & export
  const u = E.units;
  const s6 = [
    seg('Drawing units', 'E', 'units', [['m', 'Metres'], ['mm', 'Millimetres']], { noGeom: true, before: true }),
    h('div', { class: 'grid', style: 'margin-top:10px' },
      num('Easting / X', 'E', 'x', { unit: u }), num('Northing / Y', 'E', 'y', { unit: u }),
      num(isKerbFam(P) && !roof ? 'Inlet invert RL / Z' : 'Surface level / Z', 'E', 'z', { unit: u }), num('Rotation', 'E', 'rot', { unit: '° CCW' })),
    h('div', { style: 'margin-top:10px' }, seg('Placement', 'E', 'placement', [['block', 'Block + insert'], ['plain', 'Plain solids']], { noGeom: true })),
    h('div', { class: 'grid', style: 'margin-top:10px' },
      E.placement === 'block' ? txt('Block name', 'E', 'block', { placeholder: autoBlockName(), after: () => { S.E.blockAuto = !S.E.block; } }) : null,
      sel('Curve facets', 'E', 'facets', [['coarse', 'Coarse (32)'], ['normal', 'Normal (64)'], ['fine', 'Fine (96)']], { rerender: false }),
      txt('Structure layer', 'E', 'layers.struct'), txt('Pipe stub layer', 'E', 'layers.pipes'),
      txt('Invert point layer', 'E', 'layers.inv'),
      hasLintelOpt(P) && P.lintel.on && !roof ? txt('Lintel layer', 'E', 'layers.lintel') : null,
      P.grate.on && !roof && !circ ? txt('Grate layer', 'E', 'layers.grate') : null,
      isKerbFam(P) && (P.lintel.on || P.type === 'anti') && P.kerb.on && !roof ? txt('Kerb layer', 'E', 'layers.kerb') : null,
      E.planView ? txt('Plan view layer', 'E', 'layers.plan') : null),
    h('div', { style: 'margin-top:10px;display:grid;gap:8px' }, chk('2D plan view block (at elevation 0)', 'E', 'planView', { noGeom: true }),
      chk('Invert points + labels', 'E', 'invertPoints', { noGeom: true }),
      chk('Split faces with holes (compatibility mode)', 'E', 'splitHoles', { noGeom: true })),
    h('div', { class: 'dl' },
      h('button', { type: 'button', class: 'btn primary block', id: 'dlSolid', onclick: () => download('solid') }, dlIcon(), 'Download DXF – 3D solids'),
      h('button', { type: 'button', class: 'btn block', id: 'dlFaces', onclick: () => download('faces') }, 'Download DXF – 3DFACE mesh'),
      h('button', { type: 'button', class: 'btn block', id: 'dlSolidDwg', title: 'The same drawing as an AutoCAD DWG (2018 format)', onclick: () => download('solid', true) }, 'Download DWG – 3D solids')),
    h('p', { class: 'hint' }, planHint()),
    h('p', { class: 'hint' }, 'Solids are ACIS 3DSOLIDs in an R2010 DXF (AutoCAD, Civil 3D, BricsCAD). Use the 3DFACE mesh for software that can’t read ACIS, such as 12d. Block insertion point = ' + (isKerbFam(P) && !roof ? 'channel invert at the inlet (top of the pit walls) at the centre of the internal plan; top of kerb is ' + (P.type === 'anti' ? 'the kerb profile height plus the channel drop' : P.lintel.top) + ' above it.' : 'top of structure at the centre of the internal plan.')),
  ];
  panel.append(sec('Placement & export', '6', ...s6));
  panel.append(h('div', { class: 'foot' }, 'Geometry: walls, flat floor and base, roof slab, access opening, DS-061 lintel and inlet tray, DS-062 grate and frame, RS-080 kerb & channel transitions and apron, pipe penetrations and benching. Not modelled: road grade and crossfall (everything is level), the grate crossfall, hinge pins, step irons, reinforcement. Pipe holes are faceted polygons and every solid is built from planar faces (faceting tolerance shown in the summary).'));
}
const planHint = () => (S.E.planView
  ? 'Plan view: the visible edges seen from straight above, as LINEs on their own layer in a <block>_PLAN block, inserted at elevation 0 whatever the Z of the model. All 3D layers are set not to plot, so only the plan view plots.'
  : 'All 3D layers are set not to plot. Tick the plan view to add 2D linework that does.');

// ---------------------------------------------------------- headwall panel
function renderHeadwall() {
  const H = S.H, E = S.E;
  let sp = null;
  try { sp = Core.headwallSpec(H.code); } catch (e) { sp = null; }
  const ser = Core.HW_SERIES;
  // 1 headwall: series, product, catalogue dimensions
  const s1 = [seg('Series', 'H', 'series', Object.entries(ser).map(([k, v]) => [k, k === 'qseal' ? 'Q-Seal' : k === 'hwp1' ? 'Pipe HD (HWP1)' : 'Pipe LD (HWPL1)']),
    { after: (v) => {
      // keep the pipe size when changing series where the new series has it
      const dn = sp ? sp.dn : 0;
      const codes = ser[v].codes;
      S.H.code = codes.find((c) => Core.headwallSpec(c).dn === dn) || codes[0];
    } })];
  s1.push(h('div', { class: 'f wide', style: 'margin-top:10px' }, h('label', {}, 'Product (pipe size)'),
    chips(ser[H.series].codes.map((c) => { const q = Core.headwallSpec(c); return [`${c.replace(/^HW(QS|PL1|P1)-/, '')} · ${q.dn}`, c === H.code, () => { S.H.code = c; changed(true); }]; }))));
  if (sp) {
    const dim = (lab, v, unit = 'mm') => h('div', { class: 'dimv' }, h('span', {}, lab), h('b', {}, v == null ? '–' : String(v)), h('i', {}, v == null ? '' : unit));
    const est = sp.indicative;
    s1.push(h('div', { class: 'dims' + (est ? ' est' : '') },
      dim('Pipe DN', sp.dn, ''), dim('A cut-out', sp.A), dim('B width', sp.B), dim('C length', sp.C),
      dim('D clear width', sp.D), dim('E height', sp.E), dim('F wing', sp.F), dim('G toe height', sp.G),
      dim('Mass', sp.mass, 'kg')));
    s1.push(h('p', { class: 'hint' }, est
      ? `${sp.code}: Civilmart lists only the pipe size and the ${sp.A} cut-out. Everything else (shaded) comes from the ${sp.envelope} envelope with a single back wall, so treat this one as indicative until it’s checked against Civilmart’s drawing.`
      : `${sp.code}: Civilmart catalogue dimensions. Q-Seal: two back-wall leaves with a 250 pour void between them, open top and bottom; premix poured into the void on site seals the pipe in. Leaf and apron thickness (0.92 F), the void and the cut-out invert (20 above the underside) are scaled off the catalogue drawing.`));
  }
  panel.append(sec('Headwall', '1', ...s1));
  // 2 pipe
  const s2 = [chk('Pipe stub through the headwall', 'H', 'stub')];
  if (H.stub) s2.push(h('div', { class: 'grid', style: 'margin-top:8px' },
    num('Stub length upstream', 'H', 'stubLen', { unit: 'mm', min: 50 }),
    num('Pipe OD', 'H', 'od', { unit: 'mm', allowEmpty: true, placeholder: sp ? String(Core.RCP_OD[sp.dn] || '') : '' })));
  s2.push(h('p', { class: 'hint' }, 'The pipe sits on the cut-out invert, so the pipe invert is the cut-out invert plus the pipe wall. OD defaults to the RCP outside diameter.'));
  panel.append(sec('Pipe', '2', ...s2));
  // 3 placement & export
  const u = E.units;
  const s3 = [
    seg('Drawing units', 'E', 'units', [['m', 'Metres'], ['mm', 'Millimetres']], { noGeom: true }),
    h('div', { style: 'margin-top:10px' }, seg('Base point (back face, on the pipe centreline)', 'H', 'datum', [['invert', 'Pipe invert'], ['under', 'Underside']])),
    h('div', { class: 'grid', style: 'margin-top:10px' },
      num('Easting / X', 'E', 'x', { unit: u }), num('Northing / Y', 'E', 'y', { unit: u }),
      num(H.datum === 'under' ? 'Underside RL / Z' : 'Pipe invert RL / Z', 'E', 'z', { unit: u }), num('Rotation', 'E', 'rot', { unit: '° CCW' })),
    h('div', { style: 'margin-top:10px' }, seg('Placement', 'E', 'placement', [['block', 'Block + insert'], ['plain', 'Plain solids']], { noGeom: true })),
    h('div', { class: 'grid', style: 'margin-top:10px' },
      E.placement === 'block' ? txt('Block name', 'E', 'block', { placeholder: autoBlockName(), after: () => { S.E.blockAuto = !S.E.block; } }) : null,
      sel('Curve facets', 'E', 'facets', [['coarse', 'Coarse (32)'], ['normal', 'Normal (64)'], ['fine', 'Fine (96)']], { rerender: false }),
      txt('Headwall layer', 'E', 'layers.hw'), txt('Pipe stub layer', 'E', 'layers.pipes'),
      txt('Snap point layer', 'E', 'layers.hwSnap'),
      E.planView ? txt('Plan view layer', 'E', 'layers.hwPlan') : null),
    h('div', { style: 'margin-top:10px;display:grid;gap:8px' }, chk('2D plan view block (at elevation 0)', 'E', 'planView', { noGeom: true }),
      chk('Snap points + labels', 'E', 'invertPoints', { noGeom: true }),
      chk('Split faces with holes (compatibility mode)', 'E', 'splitHoles', { noGeom: true })),
    h('div', { class: 'dl' },
      h('button', { type: 'button', class: 'btn primary block', id: 'dlSolid', onclick: () => download('solid') }, dlIcon(), 'Download DXF – 3D solids'),
      h('button', { type: 'button', class: 'btn block', id: 'dlFaces', onclick: () => download('faces') }, 'Download DXF – 3DFACE mesh'),
      h('button', { type: 'button', class: 'btn block', id: 'dlSolidDwg', title: 'The same drawing as an AutoCAD DWG (2018 format)', onclick: () => download('solid', true) }, 'Download DWG – 3D solids')),
    h('p', { class: 'hint' }, planHint()),
    h('p', { class: 'hint' }, `+X runs downstream (out of the pipe), +Y to the left looking downstream, +Z up; rotation turns +X. Insertion point = ${H.datum === 'under' ? 'underside' : 'pipe invert'} at the back face on the pipe centreline. Snap points: pipe invert, cut-out invert and apron top at the toe.`),
  ];
  panel.append(sec('Placement & export', '3', ...s3));
  panel.append(h('div', { class: 'foot' }, 'Civilmart headwalls (catalogue pp.30–31) as envelope solids: no lifting inserts, ferrules, subsoil outlets, chamfers or reinforcement. Wings are splayed slabs with square-cut toes, full depth to the underside; the apron runs between the wings. Not affiliated with Civilmart – check against their current drawings.'));
}

function hudHeadwall(hud) {
  const E = S.E;
  let sp = null; try { sp = Core.headwallSpec(S.H.code); } catch (e) { /* ignore */ }
  hud.append(h('div', { class: 't' }, sp ? `${sp.code} – DN${sp.dn}${sp.indicative ? ' (indicative)' : ''}` : 'Headwall'));
  const m = model && model.kind === 'headwall' ? model : null;
  if (!m) { hud.append(h('div', { class: 'warns' }, h('div', { class: 'err' }, modelErr || 'Building…'))); return; }
  const q = m.spec, s = m.structure;
  const k = E.units === 'm' ? 0.001 : 1, dp = E.units === 'm' ? 3 : 0;
  const zRL = (z) => fmtN(+E.z + (z - m.originZ) * k, dp);
  const mass = (s.volume / 1e9) * 2500;
  const rows = [
    ['Concrete volume', fmtN(s.volume / 1e9, 3) + ' m³'],
    ['Mass @ 2.5 t/m³', fmtN(mass, 0) + ' kg' + (q.mass ? ` (catalogue ${q.mass})` : '')],
    ['B × C × E', `${fmtN(q.B)} × ${fmtN(q.C)} × ${fmtN(q.E)}`],
    ['Cut-out', 'Ø' + fmtN(q.A)],
    ['Back wall', q.qseal ? `2 × ${q.tw} + ${q.voidW} void` : `${q.tw}`],
    ['Apron / wing splay', `${q.ta} / ${fmtN((q.th * 180) / Math.PI, 1)}°`],
  ];
  const tb = h('table', {});
  rows.forEach(([a, b], i) => tb.append(h('tr', { class: i === 1 || i >= 4 ? 'hide-m' : '' }, h('td', {}, a), h('td', {}, b))));
  tb.append(h('tr', { class: 'sep' }, h('td', {}, 'Pipe invert RL'), h('td', {}, zRL(q.zPI))));
  tb.append(h('tr', {}, h('td', {}, 'Cut-out invert RL'), h('td', {}, zRL(q.z0))));
  tb.append(h('tr', {}, h('td', {}, 'Underside RL'), h('td', {}, zRL(0))));
  tb.append(h('tr', { class: 'hide-m' }, h('td', {}, 'Apron top RL'), h('td', {}, zRL(q.ta))));
  const nf = (x) => (S.E.splitHoles ? x.polys.length : x.faces.length);
  const all = Core.solidList(m).map(([, x]) => x);
  const [seg] = FACETS[S.E.facets] || FACETS.normal;
  tb.append(h('tr', { class: 'sep hide-m' }, h('td', {}, 'Solids / planar faces'), h('td', {}, `${all.length} / ${fmtN(all.reduce((a, x) => a + nf(x), 0))}`)));
  tb.append(h('tr', { class: 'hide-m' }, h('td', {}, 'Facet chord error'), h('td', {}, `≤ ${fmtN((q.A / 2) * (1 / Math.cos(Math.PI / seg) - 1), 1)} mm`)));
  hud.append(tb);
  const warns = [...m.warnings];
  if (modelErr) warns.unshift('Last change failed: ' + modelErr);
  if (warns.length) hud.append(h('div', { class: 'warns' }, warns.map((w, i) => h('div', { class: i === 0 && modelErr ? 'err' : '' }, w))));
}

// ------------------------------------------------------------- pipe panel
// keep the class / size / profile valid after the joint type or class changes
function fixPipe() {
  const Q = S.Q;
  const cls = Core.pipeClasses(Q.type);
  if (!cls.includes(+Q.cls)) Q.cls = cls.includes(3) ? 3 : cls[0];
  const sizes = Core.pipeSizes(Q.type, Q.cls);
  if (!sizes.includes(+Q.dn)) Q.dn = sizes.reduce((a, d) => (Math.abs(d - Q.dn) < Math.abs(a - Q.dn) ? d : a), sizes[0]);
  const pr = Core.pipeProfiles(Q.type, Q.cls, Q.dn);
  if (!pr.some((p) => p.i === +Q.prof)) Q.prof = pr[0].i;
}
function renderPipe() {
  const Q = S.Q, E = S.E;
  fixPipe();
  let sp = null;
  try { sp = Core.pipeSpec(Q); } catch (e) { sp = null; }
  const T = Core.PIPE_TYPES;
  // 1 pipe: joint type -> load class -> size -> profile
  const s1 = [seg('Joint type', 'Q', 'type', Object.entries(T).map(([k, v]) => [k, k === 'fj' ? 'Flush joint' : k === 'bs' ? 'RRJ belled socket' : 'RRJ in-wall']), { after: () => { fixPipe(); Q.len = null; } })];
  s1.push(h('div', { class: 'f wide', style: 'margin-top:10px' }, h('label', {}, 'Load class'),
    chips(Core.pipeClasses(Q.type).map((c) => [`Class ${c}`, c === +Q.cls, () => { S.Q.cls = c; fixPipe(); changed(true); }]))));
  s1.push(h('div', { class: 'f wide', style: 'margin-top:10px' }, h('label', {}, 'Size (DN)'),
    chips(Core.pipeSizes(Q.type, Q.cls).map((d) => [String(d), d === +Q.dn, () => { S.Q.dn = d; fixPipe(); changed(true); }]))));
  const prs = Core.pipeProfiles(Q.type, Q.cls, Q.dn);
  if (prs.length > 1) s1.push(h('div', { class: 'f wide', style: 'margin-top:10px' }, h('label', {}, Q.type === 'bs' ? 'Profile (pipe OD · socket OD A)' : 'Profile (pipe OD)'),
    chips(prs.map((p) => [Q.type === 'bs' ? `OD ${p.od} · A ${p.A}` : `OD ${p.od}`, p.i === +Q.prof, () => { S.Q.prof = p.i; changed(true); }]))));
  if (sp) {
    const dim = (lab, v, unit = 'mm') => h('div', { class: 'dimv' }, h('span', {}, lab), h('b', {}, v == null ? '–' : String(v)), h('i', {}, v == null ? '' : unit));
    const d = [dim('Internal dia', sp.id), dim('Outside dia', sp.od), dim('Wall', +sp.t.toFixed(1))];
    if (sp.type === 'bs') d.push(dim('A socket OD', sp.A), dim('G bell', sp.G), dim('H taper', sp.H));
    d.push(dim('Mass', sp.kg, 'kg'), dim('Length', sp.len), dim('Test load', sp.test ? `${sp.test[0]}/${sp.test[1]}` : null, 'kN/m'));
    s1.push(h('div', { class: 'dims' }, ...d));
    s1.push(h('p', { class: 'hint' }, `Humes Table ${sp.table}: DN${sp.dn} class ${sp.cls} (${sp.cls <= 4 ? 'standard' : 'super'} strength). Test load is crack / ultimate (Table 2.1). ` +
      (sp.type === 'bs' ? 'Belled socket pipes come in several profiles per size; the manual marks the ones available in most areas in bold, so confirm the profile with your local Humes plant. ' : '') +
      (sp.restricted ? 'Restricted availability – check with Humes. ' : '') + 'IDs are subject to change without notice.'));
  }
  panel.append(sec('Pipe', '1', ...s1));
  // 2 joint & length
  const s2 = [h('div', { class: 'grid' },
    num('Effective length', 'Q', 'len', { unit: 'mm', min: 500, allowEmpty: true, placeholder: sp ? String(sp.len) : '' }),
    num('Grade (falls downstream)', 'Q', 'grade', { unit: '%', step: 0.1 }))];
  if (Q.type === 'fj') s2.push(h('div', { style: 'margin-top:10px' }, chk('External band (EB) over the downstream joint', 'Q', 'band')));
  else s2.push(h('div', { style: 'margin-top:10px' }, chk('Rubber ring on the spigot', 'Q', 'ring')));
  s2.push(h('p', { class: 'hint' }, Q.type === 'fj'
    ? 'Flush joint (Fig 3.0): outer lip with a sloped underside at the upstream end, inner nose at the downstream end, minimum 1/3 interlock. The band is shown in its installed position, centred over the downstream joint.'
    : Q.type === 'bs'
      ? 'Belled socket upstream, spigot downstream (lay spigot into socket). Socket OD A, bell G and taper H are table values; the socket bore, spigot groove and ring are proportioned from the manual’s joint figures (indicative). Effective length excludes the socket.'
      : 'In-wall joint: constant OD, socket recessed into the inside of the wall at the upstream end, spigot stepped down at the downstream end. Socket depth ≈ wall thickness and the joint details are proportioned from the manual’s figures (indicative).'));
  panel.append(sec('Joint & length', '2', ...s2));
  // 3 placement & export
  const u = E.units;
  const s3 = [
    seg('Drawing units', 'E', 'units', [['m', 'Metres'], ['mm', 'Millimetres']], { noGeom: true }),
    h('div', { class: 'grid', style: 'margin-top:10px' },
      num('Easting / X', 'E', 'x', { unit: u }), num('Northing / Y', 'E', 'y', { unit: u }),
      num('Invert RL / Z', 'E', 'z', { unit: u }), num('Rotation', 'E', 'rot', { unit: '° CCW' })),
    h('div', { style: 'margin-top:10px' }, seg('Placement', 'E', 'placement', [['block', 'Block + insert'], ['plain', 'Plain solids']], { noGeom: true })),
    h('div', { class: 'grid', style: 'margin-top:10px' },
      E.placement === 'block' ? txt('Block name', 'E', 'block', { placeholder: autoBlockName(), after: () => { S.E.blockAuto = !S.E.block; } }) : null,
      sel('Curve facets', 'E', 'facets', [['coarse', 'Coarse (32)'], ['normal', 'Normal (64)'], ['fine', 'Fine (96)']], { rerender: false }),
      txt('Pipe layer', 'E', 'layers.rcp'), txt(Q.type === 'fj' ? 'Band layer' : 'Ring layer', 'E', 'layers.rcpJoint'),
      txt('Snap point layer', 'E', 'layers.rcpSnap'),
      E.planView ? txt('Plan view layer', 'E', 'layers.rcpPlan') : null),
    h('div', { style: 'margin-top:10px;display:grid;gap:8px' }, chk('2D plan view block (at elevation 0)', 'E', 'planView', { noGeom: true }),
      chk('Snap points + labels', 'E', 'invertPoints', { noGeom: true }),
      chk('Split faces with holes (compatibility mode)', 'E', 'splitHoles', { noGeom: true })),
    h('div', { class: 'dl' },
      h('button', { type: 'button', class: 'btn primary block', id: 'dlSolid', onclick: () => download('solid') }, dlIcon(), 'Download DXF – 3D solids'),
      h('button', { type: 'button', class: 'btn block', id: 'dlFaces', onclick: () => download('faces') }, 'Download DXF – 3DFACE mesh'),
      h('button', { type: 'button', class: 'btn block', id: 'dlSolidDwg', title: 'The same drawing as an AutoCAD DWG (2018 format)', onclick: () => download('solid', true) }, 'Download DWG – 3D solids')),
    h('p', { class: 'hint' }, planHint()),
    h('p', { class: 'hint' }, `+X runs down the pipe (with the flow), +Y to the left, +Z up; rotation turns +X. Insertion point = internal invert at ${Q.type === 'fj' ? 'the upstream joint line' : 'the socket shoulder'}. Snap points: invert at each end, obvert, and NEXT PIPE (effective length + nominal laying gap downstream), where the next pipe’s insertion point goes.`),
  ];
  panel.append(sec('Placement & export', '3', ...s3));
  panel.append(h('div', { class: 'foot' }, 'Humes steel reinforced concrete pipes (Concrete Pipe Reference Manual, Tables 3.1, 4.2 and 4.3) as solids. Barrel ID and OD and the socket dimensions are table values; joint profiles are indicative. No lifting holes, witness marks or reinforcement. Not affiliated with Humes – check against current Humes data.'));
}

function hudPipe(hud) {
  const E = S.E;
  let sp = null; try { sp = Core.pipeSpec(S.Q); } catch (e) { /* ignore */ }
  hud.append(h('div', { class: 't' }, sp ? `DN${sp.dn} class ${sp.cls} – ${sp.label}` : 'Pipe'));
  const m = model && model.kind === 'pipe' ? model : null;
  if (!m) { hud.append(h('div', { class: 'warns' }, h('div', { class: 'err' }, modelErr || 'Building…'))); return; }
  const q = m.spec, s = m.structure;
  const k = E.units === 'm' ? 0.001 : 1, dp = E.units === 'm' ? 3 : 0;
  const zRL = (z) => fmtN(+E.z + z * k, dp);
  const mass = (s.volume / 1e9) * 2600;
  const rows = [
    ['ID × OD (wall)', `${fmtN(q.id)} × ${fmtN(q.od)} (${fmtN(q.t, q.t % 1 ? 1 : 0)})`],
    ['Effective / overall length', `${fmtN(q.Le)} / ${fmtN(q.overall)}`],
    ['Concrete volume', fmtN(s.volume / 1e9, 3) + ' m³'],
    ['Mass @ 2.6 t/m³', `${fmtN(mass, 0)} kg (table ${fmtN(q.Le === q.len ? q.kg : (q.kg * q.Le) / q.len)}${q.Le === q.len ? '' : ' pro rata'})`],
  ];
  if (q.type === 'bs') rows.push(['Socket A × G × H', `${q.A} × ${q.G} × ${q.H}`]);
  if (q.test) rows.push(['Test load crack / ult.', `${q.test[0]} / ${q.test[1]} kN/m`]);
  if (q.defl) rows.push(['Max joint deflection', `${q.defl[1]}° · ${q.defl[0]} mm/pipe · R ${q.defl[2]} m`]);
  if (q.gap) rows.push(['Laying gap nom. / max', `${q.gap[0]} / ${q.gap[1]} mm`]);
  if (q.jload) rows.push(['Jointing load', `${q.jload} kg`]);
  const tb = h('table', {});
  rows.forEach(([a, b], i) => tb.append(h('tr', { class: i === 2 || i >= 4 ? 'hide-m' : '' }, h('td', {}, a), h('td', {}, b))));
  const iv = m.inverts;
  tb.append(h('tr', { class: 'sep' }, h('td', {}, 'IL upstream end'), h('td', {}, zRL(iv[0].pos[2]))));
  tb.append(h('tr', {}, h('td', {}, 'IL downstream end'), h('td', {}, zRL(iv[1].pos[2]))));
  if (q.grade) tb.append(h('tr', { class: 'hide-m' }, h('td', {}, 'Grade'), h('td', {}, `${fmtN(q.grade * 100, 2)} % (1 in ${fmtN(1 / q.grade, 0)})`)));
  const nf = (x) => (S.E.splitHoles ? x.polys.length : x.faces.length);
  const all = Core.solidList(m).map(([, x]) => x);
  tb.append(h('tr', { class: 'sep hide-m' }, h('td', {}, 'Solids / planar faces'), h('td', {}, `${all.length} / ${fmtN(all.reduce((a, x) => a + nf(x), 0))}`)));
  tb.append(h('tr', { class: 'hide-m' }, h('td', {}, 'Facet chord error'), h('td', {}, `≤ ${fmtN(((q.type === 'bs' ? q.A : q.od) / 2) * (1 / Math.cos(Math.PI / q.N) - 1), 1)} mm`)));
  hud.append(tb);
  const warns = [...m.warnings];
  if (E.placement === 'plain' && Math.max(Math.abs(E.x), Math.abs(E.y)) * (E.units === 'm' ? 1000 : 1) > 1e7) warns.push('Plain solids at large coordinates lose ACIS precision – use Block + insert.');
  if (modelErr) warns.unshift('Last change failed: ' + modelErr);
  if (warns.length) hud.append(h('div', { class: 'warns' }, warns.map((w, i) => h('div', { class: i === 0 && modelErr ? 'err' : '' }, w))));
}

const dlIcon = () => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('width', '16'); s.setAttribute('height', '16'); s.setAttribute('viewBox', '0 0 16 16'); s.innerHTML = '<path d="M8 2v8m0 0 3.2-3.2M8 10 4.8 6.8M2.5 13.5h11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'; return s; };

// ------------------------------------------------------------- rebuild
let wasm = null, model = null, modelErr = null, timer = 0, building = false;
function changed(rerender, noGeom) {
  if (S.E.blockAuto) S.E.block = '';
  persist();
  if (rerender) render();
  if (noGeom) { updateHud(); return; }
  clearTimeout(timer);
  timer = setTimeout(rebuild, 120);
}
function rebuild() {
  if (!wasm) return;
  const P = JSON.parse(JSON.stringify(S.P));
  const [seg, segPipe] = FACETS[S.E.facets] || FACETS.normal;
  P.seg = seg; P.segPipe = segPipe;
  const busy = document.getElementById('busy');
  busy.hidden = false; setStatus('Building…');
  try {
    const t0 = performance.now();
    if (S.K === 'headwall') model = Core.buildHeadwall(Object.assign({}, S.H, { seg, segPipe }), wasm);
    else if (S.K === 'pipe') model = Core.buildPipe(Object.assign({}, S.Q, { seg }), wasm);
    else model = Core.buildModel(P, wasm);
    model.ms = performance.now() - t0;
    model.params = P;
    modelErr = null;
    viewer.setModel(model);
  } catch (e) {
    console.error(e);
    modelErr = e.message || String(e);
  }
  busy.hidden = true;
  updateHud();
  for (const id of ['dlSolid', 'dlFaces', 'dlSolidDwg', 'dlSolidTop', 'dlFacesTop', 'dlSolidDwgTop']) { const b = document.getElementById(id); if (b) b.disabled = !model || !!modelErr; }
  setStatus();
}

function bbox(s) {
  const V = s.V; const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < V.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], V[i + k]); hi[k] = Math.max(hi[k], V[i + k]); }
  return { lo, hi };
}
const fmtN = (v, d = 0) => (Math.abs(v) < 1e-9 ? 0 : v).toLocaleString('en-AU', { minimumFractionDigits: d, maximumFractionDigits: d });

function updateHud() {
  const hud = document.getElementById('hud');
  if (!hud.dataset.wired) { hud.dataset.wired = '1'; hud.addEventListener('click', (e) => { if (window.matchMedia('(max-width: 1100px)').matches && e.target.closest('.t')) document.getElementById('hudBox').classList.toggle('open'); }); }
  const P = S.P, E = S.E;
  if (!wasm) return;
  hud.innerHTML = '';
  const lg = document.querySelector('.legend .lg-grate'); if (lg) lg.hidden = S.K !== 'pit';
  const lp = document.querySelector('.legend .lg-pipe');
  if (lp) { lp.lastChild.textContent = S.K === 'pipe' ? 'Ring / band' : 'Pipe stubs'; lp.firstChild.style.background = S.K === 'pipe' ? '#34363a' : '#7f8a96'; }
  if (S.K === 'headwall') { hudHeadwall(hud); return; }
  if (S.K === 'pipe') { hudPipe(hud); return; }
  if (model && model.kind !== 'pit' && model.kind) model = null;
  const ch = model && model.chamber;
  const title = h('div', { class: 't' }, `${TYPES[P.type].short} – ${P.shape === 'circ' ? 'Ø' + P.D : P.L + '×' + P.W}` + (ch ? ` on ${ch.circ ? 'Ø' + ch.D : ch.L + '×' + ch.W} chamber` : ''));
  hud.append(title);
  if (!model) { hud.append(h('div', { class: 'warns' }, h('div', { class: 'err' }, modelErr || 'No model'))); return; }
  const s = model.structure, bb = bbox(s);
  const env = model.params.mode === 'envelope';
  const k = E.units === 'm' ? 0.001 : 1, dp = E.units === 'm' ? 3 : 0;
  const floorRL = +E.z - model.params.depth * k;
  const rows = [
    [env ? 'Envelope volume' : model.lintel ? 'In-situ concrete' : 'Concrete volume', fmtN(s.volume / 1e9, 3) + ' m³'],
    [env ? 'Displaced mass (water)' : 'Mass @ 2.4 t/m³', fmtN((s.volume / 1e9) * (env ? 1.0 : 2.4), 2) + ' t'],
    ['Outside plan', `${fmtN(bb.hi[0] - bb.lo[0])} × ${fmtN(bb.hi[1] - bb.lo[1])}`],
    ['Overall height', fmtN(bb.hi[2] - bb.lo[2])],
  ];
  const tb = h('table', {});
  rows.forEach(([a, b], i) => tb.append(h('tr', { class: i === 1 || i === 3 ? 'hide-m' : '' }, h('td', {}, a), h('td', {}, b))));
  tb.append(h('tr', { class: 'sep' }, h('td', {}, 'Floor RL'), h('td', {}, fmtN(floorRL, dp))));
  if (ch) tb.append(h('tr', { class: 'hide-m' }, h('td', {}, 'Slab top RL (gully box floor)'), h('td', {}, fmtN(+E.z - ch.gd * k, dp))));
  for (const iv of model.inverts) tb.append(h('tr', {}, h('td', {}, 'IL ' + iv.name), h('td', {}, fmtN(+E.z + iv.pos[2] * k, dp))));
  const chord = model.params.shape === 'circ' ? (P.D / 2 + P.t) * (1 - Math.cos(Math.PI / model.params.seg)) : 0;
  const maxOD = Math.max(0, ...model.params.pipes.map((p) => +p.od || Core.RCP_OD[p.dn] || p.dn * 1.2));
  const chordP = (maxOD / 2) * (1 - Math.cos(Math.PI / model.params.segPipe));
  if (model.lintel) {
    const L = model.lintel;
    tb.append(h('tr', {}, h('td', {}, `Precast lintel${L.type ? ' ' + L.type : ''}`), h('td', {}, `${fmtN(L.volume / 1e9, 3)} m\u00b3 \u00b7 ${fmtN((L.volume / 1e9) * 2500, 0)} kg`)));
    if (L.mass) tb.append(h('tr', { class: 'hide-m' }, h('td', {}, 'DS-061 listed mass'), h('td', {}, L.mass + ' kg')));
  }
  if (model.frame) tb.append(h('tr', {}, h('td', {}, 'Frame (DS-062 39 kg)'), h('td', {}, fmtN((model.frame.volume / 1e9) * 7850, 0) + ' kg')));
  if (model.grate) tb.append(h('tr', {}, h('td', {}, model.grate.mass ? 'Grate (DS-062 85 kg)' : 'Grate + frame @ 7.85 t/m\u00b3'), h('td', {}, fmtN((model.grate.volume / 1e9) * 7850, 0) + ' kg')));
  if (model.kerbs && model.kerbs.length) {
    const kv = model.kerbs.reduce((a, x) => a + x.volume, 0);
    tb.append(h('tr', {}, h('td', {}, `Kerb ${model.kerbs.profile} + apron`), h('td', {}, `${fmtN(kv / 1e9, 3)} m\u00b3`)));
  }
  const nf = (x) => (S.E.splitHoles ? x.polys.length : x.faces.length);
  const all = Core.solidList(model).map(([, x]) => x);
  tb.append(h('tr', { class: 'sep hide-m' }, h('td', {}, 'Solids / planar faces'), h('td', {}, `${all.length} / ${fmtN(all.reduce((a, x) => a + nf(x), 0))}`)));
  tb.append(h('tr', { class: 'hide-m' }, h('td', {}, 'Facet chord error'), h('td', {}, `≤ ${fmtN(Math.max(chord, chordP), 1)} mm`)));
  hud.append(tb);
  const warns = [...model.warnings];
  if (E.placement === 'plain' && Math.max(Math.abs(E.x), Math.abs(E.y)) * (E.units === 'm' ? 1000 : 1) > 1e7) warns.push('Plain solids at large coordinates lose ACIS precision – use Block + insert.');
  if (modelErr) warns.unshift('Last change failed: ' + modelErr);
  if (warns.length) hud.append(h('div', { class: 'warns' }, warns.map((w, i) => h('div', { class: i === 0 && modelErr ? 'err' : '' }, w))));
}

// --------------------------------------------------------------- export
function download(format, asDwg) {   // asDwg: the same DXF, written as a DWG (AutoCAD 2018 format) by the engine in the page
  if (!model) return;
  const E = S.E;
  const block = (E.block || autoBlockName()).trim();
  const layers = model.kind === 'headwall' ? { struct: E.layers.hw, pipes: E.layers.pipes, inv: E.layers.hwSnap, plan: E.layers.hwPlan }
    : model.kind === 'pipe' ? { struct: E.layers.rcp, pipes: E.layers.rcpJoint, inv: E.layers.rcpSnap, plan: E.layers.rcpPlan } : E.layers;
  const dxf = Core.buildDXF(model, {
    template: DXF_TEMPLATE, format, units: E.units, placement: E.placement,
    x: E.x, y: E.y, z: E.z, rot: E.rot, block, layers, invertPoints: E.invertPoints, splitHoles: E.splitHoles, planView: !!E.planView,
  });
  const base = `${block.replace(/[^A-Za-z0-9_\-]+/g, '_')}_${format === 'faces' ? '3DFACE' : '3D-SOLID'}`;
  const save = (blob, name) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  };
  if (asDwg) {
    setStatus('Creating the DWG…');
    window.DwgBridge.dxfToDwg(dxf).then(r => { save(r.blob, base + '.dwg'); setStatus('DWG saved (AutoCAD 2018 format).'); })
      .catch(e => setStatus('The DWG could not be made: ' + (e.message || e)));
    return;
  }
  save(new Blob([dxf], { type: 'application/dxf' }), base + '.dxf');
}

// --------------------------------------------------------------- viewer
const m4 = {
  mul(a, b) { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; },
  persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]); },
  ortho(hw, hh, n, f) { return new Float32Array([1 / hw, 0, 0, 0, 0, 1 / hh, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1]); },
  look(e, c, up) {
    const z = nrm([e[0] - c[0], e[1] - c[1], e[2] - c[2]]), x = nrm(crs(up, z)), y = crs(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dt(x, e), -dt(y, e), -dt(z, e), 1]);
  },
};
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const nrm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

class Viewer {
  constructor(canvas, gizmo) {
    this.c = canvas; this.gz = gizmo.getContext('2d');
    const gl = (this.gl = canvas.getContext('webgl', { antialias: true, alpha: true, preserveDrawingBuffer: true }));
    if (!gl) throw new Error('WebGL is not available in this browser');
    const vs = `attribute vec3 aP;attribute vec3 aN;attribute vec3 aC;uniform mat4 uM;varying vec3 vN;varying vec3 vC;varying vec3 vP;
      void main(){vN=aN;vC=aC;vP=aP;gl_Position=uM*vec4(aP,1.0);}`;
    const fs = `precision highp float;varying vec3 vN;varying vec3 vC;varying vec3 vP;uniform vec4 uClip;uniform float uClipOn;uniform vec3 uL;uniform vec3 uCut;uniform float uLit;uniform float uA;
      void main(){ if(uClipOn>0.5 && dot(vP,uClip.xyz)>uClip.w) discard;
        if(uLit<0.5){gl_FragColor=vec4(vC,uA);return;}
        if(!gl_FrontFacing){gl_FragColor=vec4(uCut,1.0);return;}
        vec3 n=normalize(vN); float d=max(dot(n,uL),0.0); float hemi=0.5+0.5*n.z;
        vec3 c=vC*(0.40+0.50*d+0.18*hemi); gl_FragColor=vec4(min(c,vec3(1.0)),1.0);}`;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const pr = (this.pr = gl.createProgram());
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr);
    this.loc = { aP: gl.getAttribLocation(pr, 'aP'), aN: gl.getAttribLocation(pr, 'aN'), aC: gl.getAttribLocation(pr, 'aC') };
    for (const u of ['uM', 'uClip', 'uClipOn', 'uL', 'uCut', 'uLit', 'uA']) this.loc[u] = gl.getUniformLocation(pr, u);
    this.bufs = null;
    this.cam = { th: (-60 * Math.PI) / 180, ph: (28 * Math.PI) / 180, r: 4000, tgt: [0, 0, -600], ortho: false };
    this.section = false; this.grid = false; this.fitted = false;
    this.bindInput();
    new ResizeObserver(() => this.draw()).observe(canvas);
  }
  buffer(arr) { const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW); return b; }
  setModel(mdl) {
    const gl = this.gl;
    const kindChanged = (mdl.kind || 'pit') !== (this.kind || 'pit');
    this.kind = mdl.kind || 'pit';
    if (this.bufs) for (const b of Object.values(this.bufs)) if (b && b.buf) for (const x of b.buf) gl.deleteBuffer(x);
    const tri = [], nor = [], col = [], lin = [], lcol = [];
    const add = (s, color, edgeColor) => {
      const V = s.V, TV = s.TV;
      for (let t = 0; t < s.nt; t++) {
        const a = TV[t * 3] * 3, b = TV[t * 3 + 1] * 3, c = TV[t * 3 + 2] * 3;
        const n = nrm(crs([V[b] - V[a], V[b + 1] - V[a + 1], V[b + 2] - V[a + 2]], [V[c] - V[a], V[c + 1] - V[a + 1], V[c + 2] - V[a + 2]]));
        for (const i of [a, b, c]) { tri.push(V[i], V[i + 1], V[i + 2]); nor.push(...n); col.push(...color); }
      }
      // crease edges between polygons
      const em = new Map();
      s.polys.forEach((loop, pi) => { for (let k = 0; k < loop.length; k++) { const u = loop[k], w = loop[(k + 1) % loop.length]; const key = u < w ? u + ',' + w : w + ',' + u; const e = em.get(key); if (e) e.push(pi); else em.set(key, [pi, u, w]); } });
      for (const e of em.values()) {
        const [p1, u, w, p2] = e;
        if (p2 === undefined) continue;
        const n1 = s.pnorm[p1], n2 = s.pnorm[p2];
        if (dt(n1, n2) > Math.cos((24 * Math.PI) / 180)) continue;
        lin.push(V[u * 3], V[u * 3 + 1], V[u * 3 + 2], V[w * 3], V[w * 3 + 1], V[w * 3 + 2]);
        lcol.push(...edgeColor, ...edgeColor);
      }
    };
    add(mdl.structure, [0.82, 0.83, 0.84], [0.22, 0.23, 0.24]);
    if (mdl.lintel) add(mdl.lintel, [0.92, 0.92, 0.93], [0.25, 0.26, 0.27]);
    if (mdl.frame) add(mdl.frame, [0.24, 0.25, 0.27], [0.08, 0.08, 0.09]);
    if (mdl.grate) add(mdl.grate, [0.29, 0.30, 0.32], [0.10, 0.10, 0.11]);
    for (const k of mdl.kerbs || []) add(k, k.part === 'apron' ? [0.74, 0.74, 0.73] : [0.88, 0.88, 0.87], [0.27, 0.27, 0.27]);
    for (const s of mdl.stubs) add(s, this.kind === 'pipe' ? [0.20, 0.21, 0.23] : [0.50, 0.54, 0.59], this.kind === 'pipe' ? [0.05, 0.05, 0.06] : [0.16, 0.18, 0.21]);
    // bounds
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < tri.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], tri[i + k]); hi[k] = Math.max(hi[k], tri[i + k]); }
    this.lo = lo; this.hi = hi;
    // surface grid at Z = 0
    const glin = [], gcol = [];
    const ext = Math.ceil((Math.max(Math.abs(lo[0]), Math.abs(hi[0]), Math.abs(lo[1]), Math.abs(hi[1])) + 1200) / 500) * 500;
    for (let x = -ext; x <= ext + 1e-6; x += 250) {
      const major = Math.abs(x % 1000) < 1e-6; const c = major ? [0.62, 0.62, 0.62] : [0.80, 0.80, 0.80];
      glin.push(x, -ext, 0, x, ext, 0, -ext, x, 0, ext, x, 0); gcol.push(...c, ...c, ...c, ...c);
    }
    const NZ = (n) => new Float32Array(n * 3);
    this.bufs = {
      tri: { n: tri.length / 3, buf: [this.buffer(new Float32Array(tri)), this.buffer(new Float32Array(nor)), this.buffer(new Float32Array(col))] },
      lin: { n: lin.length / 3, buf: [this.buffer(new Float32Array(lin)), this.buffer(NZ(lin.length / 3)), this.buffer(new Float32Array(lcol))] },
      grid: { n: glin.length / 3, buf: [this.buffer(new Float32Array(glin)), this.buffer(NZ(glin.length / 3)), this.buffer(new Float32Array(gcol))] },
    };
    // refit when the model grows or shrinks a lot (e.g. kerb transitions switched on)
    const rad = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
    if (kindChanged) { this.setView('iso'); markView('iso'); this.fitted = true; }
    else if (!this.fitted || !(this.fitRad > 0) || rad > this.fitRad * 1.3 || rad < this.fitRad * 0.6) { this.fit(); this.fitted = true; }
    this.draw();
  }
  fit() {
    const lo = this.lo, hi = this.hi; if (!lo) return;
    this.cam.tgt = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    const rad = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
    this.fitRad = rad;
    const asp = this.c.clientWidth / Math.max(1, this.c.clientHeight) || 1;
    const half = Math.min((16 * Math.PI) / 180, Math.atan(Math.tan((16 * Math.PI) / 180) * asp));
    this.cam.r = (rad / Math.sin(half)) * 1.05;
    this.fitR = this.cam.r;
  }
  setView(v) {
    const d = Math.PI / 180;
    // headwalls: look into the outlet (from downstream, slightly left)
    // pipes: from the -Y side so the section cut runs along the pipe and shows the joints
    const V = { iso: this.kind === 'headwall' ? [25, 30] : this.kind === 'pipe' ? [-64, 20] : [-60, 28], plan: [-90, 89.9], front: [-90, 0], side: [0, 0] }[v];
    this.cam.th = V[0] * d; this.cam.ph = V[1] * d; this.cam.ortho = v !== 'iso';
    this.fit();
    this.draw();
  }
  eye() { const c = this.cam; return [c.tgt[0] + c.r * Math.cos(c.ph) * Math.cos(c.th), c.tgt[1] + c.r * Math.cos(c.ph) * Math.sin(c.th), c.tgt[2] + c.r * Math.sin(c.ph)]; }
  draw() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.render(); });
  }
  render() {
    const gl = this.gl, c = this.c, dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(c.clientWidth * dpr)), hh = Math.max(1, Math.round(c.clientHeight * dpr));
    if (c.width !== w || c.height !== hh) { c.width = w; c.height = hh; }
    gl.viewport(0, 0, w, hh);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!this.bufs) return;
    const cam = this.cam, e = this.eye(), asp = w / hh;
    const near = cam.r / 50, far = cam.r * 20;
    const fov = (32 * Math.PI) / 180;
    const P = cam.ortho ? m4.ortho(cam.r * Math.tan(fov / 2) * asp, cam.r * Math.tan(fov / 2), near, far) : m4.persp(fov, asp, near, far);
    const up = Math.abs(Math.sin(cam.ph)) > 0.9999 ? [0, 1, 0] : [0, 0, 1];
    const Vw = m4.look(e, cam.tgt, up);
    const M = m4.mul(P, Vw);
    gl.useProgram(this.pr);
    gl.uniformMatrix4fv(this.loc.uM, false, M);
    const vd = nrm([e[0] - cam.tgt[0], e[1] - cam.tgt[1], e[2] - cam.tgt[2]]);
    const right = nrm(crs([0, 0, 1], vd));
    gl.uniform3fv(this.loc.uL, nrm([vd[0] + 0.45 * right[0], vd[1] + 0.45 * right[1], vd[2] + 0.6]));
    gl.uniform3fv(this.loc.uCut, [0.851, 0.537, 0.31]);   // cut faces in the Groundwork accent (#d9894f)
    // pipes are cut on their axis (Y = 0) so the cutaway shows the joint profiles
    const cn = this.kind === 'pipe' ? [0, Math.sin(cam.th) < 0 ? -1 : 1, 0] : [Math.cos(cam.th), Math.sin(cam.th), 0];
    const cc = [(this.lo[0] + this.hi[0]) / 2, (this.lo[1] + this.hi[1]) / 2, 0];
    gl.uniform4fv(this.loc.uClip, [cn[0], cn[1], 0, dt(cn, cc)]);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    const bind = (b) => {
      const L = this.loc;
      [[b.buf[0], L.aP], [b.buf[1], L.aN], [b.buf[2], L.aC]].forEach(([buf, loc]) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0); });
    };
    gl.uniform1f(this.loc.uClipOn, this.section ? 1 : 0);
    // front faces pushed back a little more than back faces, so where two solids touch the
    // cut (back) faces win in a cutaway instead of z-fighting with the neighbour's faces
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.enable(gl.CULL_FACE);
    gl.uniform1f(this.loc.uLit, 1); bind(this.bufs.tri);
    gl.cullFace(gl.BACK); gl.polygonOffset(this.section ? 2 : 1, this.section ? 4 : 1); gl.drawArrays(gl.TRIANGLES, 0, this.bufs.tri.n);
    if (this.section) { gl.cullFace(gl.FRONT); gl.polygonOffset(1, 1); gl.drawArrays(gl.TRIANGLES, 0, this.bufs.tri.n); }
    gl.disable(gl.CULL_FACE); gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.uniform1f(this.loc.uLit, 0); gl.uniform1f(this.loc.uA, 1); bind(this.bufs.lin); gl.drawArrays(gl.LINES, 0, this.bufs.lin.n);
    if (this.grid) { gl.uniform1f(this.loc.uClipOn, 0); gl.uniform1f(this.loc.uA, 0.45); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); bind(this.bufs.grid); gl.drawArrays(gl.LINES, 0, this.bufs.grid.n); gl.depthMask(true); gl.disable(gl.BLEND); }
    this.drawGizmo(Vw);
    const zp = document.getElementById('zoomPct');
    if (zp && this.fitR) zp.textContent = Math.round((this.fitR / cam.r) * 100) + '%';
  }
  drawGizmo(Vw) {
    const g = this.gz, W = 140; g.clearRect(0, 0, W, W);
    const ax = [[1, 0, 0, '#ff7a6b', 'X'], [0, 1, 0, '#6fd99a', 'Y'], [0, 0, 1, '#7fb0ff', 'Z']];
    const pr = ax.map(([x, y, z, c, l]) => ({ sx: Vw[0] * x + Vw[4] * y + Vw[8] * z, sy: Vw[1] * x + Vw[5] * y + Vw[9] * z, sz: Vw[2] * x + Vw[6] * y + Vw[10] * z, c, l }));
    pr.sort((a, b) => a.sz - b.sz);
    g.lineWidth = 3; g.font = '700 21px "Arial Narrow","Liberation Sans Narrow",Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const p of pr) {
      g.strokeStyle = p.c; g.fillStyle = p.c;
      g.beginPath(); g.moveTo(70, 70); g.lineTo(70 + p.sx * 44, 70 - p.sy * 44); g.stroke();
      g.fillText(p.l, 70 + p.sx * 58, 70 - p.sy * 58);
    }
  }
  bindInput() {
    const c = this.c, pts = new Map();
    let last = null;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button, sh: e.shiftKey }); last = null; });
    const end = (e) => { pts.delete(e.pointerId); last = null; };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
    c.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      const cam = this.cam;
      if (pts.size === 1) {
        if (p.b === 2 || p.b === 1 || p.sh) this.pan(dx, dy);
        else { cam.th -= dx * 0.008; cam.ph = Math.max(-1.55, Math.min(1.5703, cam.ph + dy * 0.008)); cam.ortho = false; markView(null); }
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        if (last) { cam.r *= last.d / Math.max(1, d); this.pan(mx - last.mx, my - last.my); }
        last = { d, mx, my };
      }
      this.draw();
    });
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.cam.r *= Math.exp(e.deltaY * 0.0012); this.draw(); }, { passive: false });
  }
  pan(dx, dy) {
    const cam = this.cam, e = this.eye();
    const vd = nrm([cam.tgt[0] - e[0], cam.tgt[1] - e[1], cam.tgt[2] - e[2]]);
    const up0 = Math.abs(vd[2]) > 0.999 ? [0, 1, 0] : [0, 0, 1];
    const rt = nrm(crs(vd, up0)), up = crs(rt, vd);
    const s = (2 * cam.r * Math.tan((16 * Math.PI) / 180)) / this.c.clientHeight;
    for (let k = 0; k < 3; k++) cam.tgt[k] += (-dx * rt[k] + dy * up[k]) * s;
  }
}

// ------------------------------------------------------------ workspace chrome: status, menus, panel toggles
function setStatus(txt) {
  const st = document.getElementById('status'); if (!st) return;
  st.classList.remove('err');
  if (txt) { st.textContent = txt; return; }
  if (!wasm) { st.textContent = 'Loading the geometry kernel…'; return; }
  if (modelErr) { st.textContent = 'Could not build: ' + modelErr; st.classList.add('err'); return; }
  if (!model) { st.textContent = ''; return; }
  const n = Core.solidList(model).length;
  st.textContent = `${KIND_LABEL[S.K]}: ${n} solid${n === 1 ? '' : 's'} built in ${Math.round(model.ms || 0)} ms – ready to export.`;
}
function syncToggles() {
  const b = document.body, l = document.getElementById('wsTgLeft'), r = document.getElementById('wsTgRight'), c = document.getElementById('wsTgClean');
  if (l) l.classList.toggle('off', b.classList.contains('wsNoLeft') || b.classList.contains('wsNoPanel'));
  if (r) r.classList.toggle('off', b.classList.contains('wsNoRight'));
  if (c) c.classList.toggle('on', b.classList.contains('wsClean'));
}
function togglePanel(which) {
  const b = document.body;
  if (which === 'left') { const hide = !(b.classList.contains('wsNoLeft') || b.classList.contains('wsNoPanel')); b.classList.remove('wsNoPanel'); b.classList.toggle('wsNoLeft', hide); }
  if (which === 'right') b.classList.toggle('wsNoRight');
  if (which === 'clean') { const on = !b.classList.contains('wsClean'); for (const k of ['wsClean', 'wsNoLeft', 'wsNoRight']) b.classList.toggle(k, on); if (!on) b.classList.remove('wsNoPanel'); }
  syncToggles(); buildRail();
}
const setV = (v) => { viewer.setView(v); markView(v); };
const clickTool = (t) => { const b = document.querySelector(`#views [data-t="${t}"]`); if (b) b.click(); };
function resetKind() {
  if (!window.confirm(`Put every ${KIND_LABEL[S.K].toLowerCase()} setting back to its default? Placement and export settings are kept.`)) return;
  if (S.K === 'pit') S.P = preset(S.P.type);
  else if (S.K === 'headwall') S.H = defaultHeadwall();
  else S.Q = defaultPipe();
  if (viewer) viewer.fitted = false;
  changed(true);
}
const MENUS = {
  file: () => [
    ['Download DXF – 3D solids', () => download('solid'), 'ACIS'],
    ['Download DXF – 3DFACE mesh', () => download('faces'), 'mesh'],
    ['Download DWG – 3D solids', () => download('solid', true), 'ACIS'],
    ['Download DWG – 3DFACE mesh', () => download('faces', true), 'mesh'],
    null,
    [`Reset ${KIND_LABEL[S.K].toLowerCase()} to the defaults`, resetKind],
  ],
  view: () => [
    ['Isometric', () => setV('iso')], ['Plan', () => setV('plan')], ['Front', () => setV('front')], ['Side', () => setV('side')],
    null,
    ['Cutaway', () => clickTool('section'), viewer.section ? 'on' : 'off'], ['Finished surface', () => clickTool('grid'), viewer.grid ? 'on' : 'off'], ['Fit the model', () => clickTool('fit')],
    null,
    ['Side panel and rail', () => togglePanel('left')], ['View and summary panel', () => togglePanel('right')], ['Clean screen', () => togglePanel('clean')],
  ],
  help: () => [['About Pitboss', () => { PANE = 'about'; showPanel(); render(); }]],
};
let popFor = null;
function closePop() { const p = document.getElementById('wsPop'); if (p) p.remove(); document.querySelectorAll('#wsMenu .wsMb').forEach((b) => b.classList.remove('open')); popFor = null; }
function openPop(btn) {
  const k = btn.dataset.menu;
  closePop(); popFor = k; btn.classList.add('open');
  const pop = h('div', { id: 'wsPop', role: 'menu' });
  for (const it of MENUS[k]()) pop.append(it ? h('button', { type: 'button', role: 'menuitem', onclick: () => { closePop(); it[1](); } }, it[0], it[2] ? h('small', {}, it[2]) : null) : h('hr', {}));
  const r = btn.getBoundingClientRect(); pop.style.left = r.left + 'px'; pop.style.top = r.bottom + 2 + 'px';
  document.body.append(pop);
}
function wireWorkspace() {
  document.querySelectorAll('#wsMode .wsModeB').forEach((b) => b.addEventListener('click', () => setKind(b.dataset.k)));
  document.getElementById('dlSolidTop').addEventListener('click', () => download('solid'));
  document.getElementById('dlFacesTop').addEventListener('click', () => download('faces'));
  document.getElementById('dlSolidDwgTop').addEventListener('click', () => download('solid', true));
  document.getElementById('unitSel').addEventListener('change', (e) => {
    const val = e.target.value; if (val === S.E.units) return;
    const f = val === 'mm' ? 1000 : 0.001; for (const k of ['x', 'y', 'z']) S.E[k] = +(S.E[k] * f).toFixed(6);
    S.E.units = val; changed(true, true);
  });
  document.getElementById('wsMenuBtn').addEventListener('click', () => { document.body.classList.toggle('drawer'); });
  document.getElementById('wsPanelX').addEventListener('click', () => {
    if (phone()) document.body.classList.remove('drawer'); else document.body.classList.add('wsNoPanel');
    syncToggles(); buildRail();
  });
  document.getElementById('wsTgLeft').addEventListener('click', () => togglePanel('left'));
  document.getElementById('wsTgRight').addEventListener('click', () => togglePanel('right'));
  document.getElementById('wsTgClean').addEventListener('click', () => togglePanel('clean'));
  document.getElementById('wsZoomBox').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !viewer.cam) return;
    if (b.dataset.z === 'in') viewer.cam.r /= 1.25;
    else if (b.dataset.z === 'out') viewer.cam.r *= 1.25;
    else viewer.fit();
    viewer.draw();
  });
  document.querySelectorAll('#wsMenu .wsMb').forEach((b) => {
    b.addEventListener('click', () => (popFor === b.dataset.menu ? closePop() : openPop(b)));
    b.addEventListener('pointerenter', () => { if (popFor && popFor !== b.dataset.menu) openPop(b); });
  });
  document.addEventListener('pointerdown', (e) => { if (popFor && !e.target.closest('#wsPop, #wsMenu .wsMb')) closePop(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closePop(); document.body.classList.remove('drawer'); } });
  syncToggles(); setStatus();
}

let viewer;
try { viewer = new Viewer(document.getElementById('gl'), document.getElementById('gizmo')); }
catch (e) {
  console.error(e);
  viewer = { setModel() {}, setView() {}, draw() {}, section: false, grid: false };
  const msg = document.createElement('div'); msg.className = 'loading';
  msg.textContent = '3D preview unavailable (WebGL is off in this browser). Export still works.';
  document.getElementById('wsCanvas').append(msg);
}
function markView(v) { document.querySelectorAll('#views button[data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === v)); }
document.getElementById('views').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.v) { viewer.setView(b.dataset.v); markView(b.dataset.v); }
  if (b.dataset.t === 'section') { viewer.section = !viewer.section; b.classList.toggle('on', viewer.section); viewer.draw(); }
  if (b.dataset.t === 'grid') { viewer.grid = !viewer.grid; b.classList.toggle('on', viewer.grid); viewer.draw(); }
  if (b.dataset.t === 'fit') { viewer.fit(); viewer.draw(); }
});
wireWorkspace();
document.querySelector('#views button[data-t="grid"]').classList.toggle('on', viewer.grid);

render();
(async () => {
  try {
    const bin = Uint8Array.from(atob(WASM_B64), (ch) => ch.charCodeAt(0));
    wasm = await Module({ wasmBinary: bin });
    wasm.setup();
    rebuild();
  } catch (e) {
    console.error(e);
    document.getElementById('hud').innerHTML = '<div class="t">Could not start the geometry kernel</div><div class="warns"><div class="err"></div></div>';
    document.querySelector('#hud .err').textContent = String(e && e.message || e);
  }
})();
window.__pit = { S, get model() { return model; }, download, rebuild, viewer, Core, openStep, render };
