/* Pitboss (formerly Mosh Pit): pit / access chamber solid builder + ACIS (SAT 7.0) DXF writer.
 * Geometry built in millimetres, Z up, Z = 0 at surface (top of walls / roof),
 * XY origin at the centre of the internal plan.
 * Works in the browser and in Node (UMD). Needs the manifold-3d wasm module.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PitCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------- vectors
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const scl = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  const norm = (a) => { const l = len(a); return [a[0] / l, a[1] / l, a[2] / l]; };

  // ------------------------------------------------------- RCP outside dia
  // Approximate outside diameters of Australian reinforced concrete pipes
  // (AS/NZS 4058, typical Class 2-4). Editable in the UI.
  const RCP_OD = { 100: 110, 150: 160, 225: 284, 300: 362, 375: 445, 450: 534, 525: 616, 600: 698, 675: 781,
    750: 864, 825: 946, 900: 1029, 1050: 1194, 1200: 1359, 1350: 1524, 1500: 1689, 1800: 2026 };

  // ------------------------------------------------------ primitive builder
  // Every planar face of every primitive gets a global faceID; its exact
  // plane (double precision) is kept here. Manifold only works in float32 on
  // the JS side, so final vertex positions are rebuilt from these planes.
  class Builder {
    constructor() { this.planes = []; }

    poly(verts, faces) {
      const tri = [], fid = [];
      for (const f of faces) {
        const m = f.length;
        let n = [0, 0, 0], c = [0, 0, 0];
        for (let i = 0; i < m; i++) {
          const p = verts[f[i]], q = verts[f[(i + 1) % m]];
          n[0] += (p[1] - q[1]) * (p[2] + q[2]);
          n[1] += (p[2] - q[2]) * (p[0] + q[0]);
          n[2] += (p[0] - q[0]) * (p[1] + q[1]);
          c = add(c, p);
        }
        n = norm(n); c = scl(c, 1 / m);
        // snap axis-aligned normals exactly
        for (let k = 0; k < 3; k++) if (Math.abs(Math.abs(n[k]) - 1) < 1e-12) { const s = Math.sign(n[k]); n = [0, 0, 0]; n[k] = s; }
        const id = this.planes.length;
        this.planes.push([n[0], n[1], n[2], dot(n, c)]);
        for (const [a, b, cc] of triangulate(verts, f, n)) { tri.push(a, b, cc); fid.push(id); }
      }
      return { verts, tri, fid };
    }

    // Convex hexahedron bounded by six planes [a,b,c,d] (a*x+b*y+c*z = d):
    // pairs (x0,x1), (y0,y1), (z0,z1) play the roles of the faces of box().
    hexaPlanes(px0, px1, py0, py1, pz0, pz1) {
      const X = [px0, px1, px1, px0], Y = [py0, py0, py1, py1];
      const v = [];
      for (const pz of [pz0, pz1]) for (let i = 0; i < 4; i++) v.push(solve3(X[i], Y[i], pz));
      return this.poly(v, [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]);
    }

    // Loft through cross-sections in the YZ plane. stations: [{x, pts:[[y,z],..]}]
    // with x increasing, the same vertex count and CCW (y right, z up) polygons.
    // Side quads that are not planar are split into two triangles.
    loft(stations) {
      const n = stations[0].pts.length, S = stations.length;
      const verts = [];
      for (const st of stations) for (const [y, z] of st.pts) verts.push([st.x, y, z]);
      const id = (i, k) => i * n + (k % n);
      const faces = [];
      const first = []; for (let k = n - 1; k >= 0; k--) first.push(id(0, k));
      const last = []; for (let k = 0; k < n; k++) last.push(id(S - 1, k));
      faces.push(first, last);
      for (let i = 0; i + 1 < S; i++) for (let k = 0; k < n; k++) {
        const q = [id(i, k), id(i, k + 1), id(i + 1, k + 1), id(i + 1, k)];
        const P = q.map((j) => verts[j]);
        const nn = cross(sub(P[1], P[0]), sub(P[3], P[0]));
        const ln = len(nn);
        const off = ln > 0 ? Math.abs(dot(sub(P[2], P[0]), nn)) / ln : Infinity;
        if (off < 1e-9) faces.push(q);
        else if (len(sub(P[2], P[0])) <= len(sub(P[3], P[1]))) faces.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]);
        else faces.push([q[0], q[1], q[3]], [q[1], q[2], q[3]]);
      }
      return this.poly(verts, faces);
    }

    box(x0, x1, y0, y1, z0, z1) {
      if (x1 < x0) [x0, x1] = [x1, x0];
      if (y1 < y0) [y0, y1] = [y1, y0];
      if (z1 < z0) [z0, z1] = [z1, z0];
      const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
        [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
      return this.poly(v, [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]);
    }

    hexa(x0, x1, y0, y1, zb, zt) {
      const xy = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
      const v = xy.map(([x, y], i) => [x, y, zb[i]]).concat(xy.map(([x, y], i) => [x, y, zt[i]]));
      return this.poly(v, [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]);
    }

    // Prism: polygon ring around c0 in the plane of (u, v) (u x v = axis dir),
    // extruded by axisVec. pts2: [[a,b],...] CCW, point = c0 + a*u + b*v.
    prism(c0, axisVec, u, v, pts2) {
      const n = pts2.length, verts = [];
      for (const [a, b] of pts2) verts.push(add(c0, add(scl(u, a), scl(v, b))));
      for (let k = 0; k < n; k++) verts.push(add(verts[k], axisVec));
      const faces = [];
      const bot = []; for (let k = n - 1; k >= 0; k--) bot.push(k);
      const top = []; for (let k = 0; k < n; k++) top.push(n + k);
      faces.push(bot, top);
      for (let k = 0; k < n; k++) { const k1 = (k + 1) % n; faces.push([k, k1, n + k1, n + k]); }
      return this.poly(verts, faces);
    }

    // Cylinder (inscribed N-gon) along an arbitrary axis from p0 to p1.
    // A flat facet sits at the "bottom" (most negative world Z side).
    cyl(p0, p1, r, N) {
      const ax = sub(p1, p0), d = norm(ax);
      let up = [0, 0, 1];
      if (Math.abs(dot(up, d)) > 0.999) up = [0, 1, 0];
      const v = norm(sub(up, scl(d, dot(up, d))));
      const u = cross(v, d);
      return this.prism(p0, ax, u, v, ngon(r, N, -Math.PI / 2 + Math.PI / N));
    }

    // Vertical prism of a 2D polygon (CCW in XY) from z0 to z1.
    vprism(pts2, z0, z1) {
      return this.prism([0, 0, z0], [0, 0, z1 - z0], [1, 0, 0], [0, 1, 0], pts2);
    }
  }

  function ngon(r, N, phase = 0) {
    const pts = [];
    for (let k = 0; k < N; k++) { const a = phase + (2 * Math.PI * k) / N; pts.push([r * Math.cos(a), r * Math.sin(a)]); }
    return pts;
  }
  function rect2(hx, hy, cx = 0, cy = 0) {
    return [[cx - hx, cy - hy], [cx + hx, cy - hy], [cx + hx, cy + hy], [cx - hx, cy + hy]];
  }

  // Triangulate planar polygon f (vertex indices) with normal n: a fan when it
  // is convex, otherwise ear clipping in the dominant projection plane.
  function triangulate(verts, f, n) {
    const m = f.length;
    if (m === 3) return [[f[0], f[1], f[2]]];
    const ax = Math.abs(n[0]) >= Math.abs(n[1]) && Math.abs(n[0]) >= Math.abs(n[2]) ? 0 : Math.abs(n[1]) >= Math.abs(n[2]) ? 1 : 2;
    const [i0, i1] = ax === 0 ? [1, 2] : ax === 1 ? [2, 0] : [0, 1];
    const sg = Math.sign(n[ax]) || 1;
    const p2 = f.map((v) => [verts[v][i0], verts[v][i1]]);
    const cr = (a, b, c) => sg * ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
    let scale = 0;
    for (const p of p2) scale = Math.max(scale, Math.abs(p[0]), Math.abs(p[1]));
    const eps = 1e-12 * Math.max(1, scale * scale);
    let convex = true;
    for (let i = 0; i < m && convex; i++) if (cr(p2[i], p2[(i + 1) % m], p2[(i + 2) % m]) <= eps) convex = false;
    if (convex) { const out = []; for (let k = 1; k < m - 1; k++) out.push([f[0], f[k], f[k + 1]]); return out; }
    const idx = f.map((_, i) => i), out = [];
    const inside = (p, a, b, c) => cr(a, b, p) >= -eps && cr(b, c, p) >= -eps && cr(c, a, p) >= -eps;
    let guard = 0;
    while (idx.length > 3 && guard++ < 10000) {
      let cut = -1;
      for (let j = 0; j < idx.length && cut < 0; j++) {
        const a = p2[idx[(j - 1 + idx.length) % idx.length]], b = p2[idx[j]], c = p2[idx[(j + 1) % idx.length]];
        if (cr(a, b, c) <= eps) continue;
        let ok = true;
        for (let q = 0; q < idx.length && ok; q++) {
          const w = idx[q];
          if (w === idx[j] || w === idx[(j - 1 + idx.length) % idx.length] || w === idx[(j + 1) % idx.length]) continue;
          const pw = p2[w];
          if ((pw[0] === a[0] && pw[1] === a[1]) || (pw[0] === c[0] && pw[1] === c[1])) continue;
          if (inside(pw, a, b, c)) ok = false;
        }
        if (ok) cut = j;
      }
      if (cut < 0) throw new Error('Could not triangulate a face – nudge a dimension slightly');
      const L = idx.length;
      out.push([f[idx[(cut - 1 + L) % L]], f[idx[cut]], f[idx[(cut + 1) % L]]]);
      idx.splice(cut, 1);
    }
    out.push([f[idx[0]], f[idx[1]], f[idx[2]]]);
    return out;
  }

  // ------------------------------------------------- manifold conversions
  function toManifold(wasm, prim) {
    const mesh = new wasm.Mesh({
      numProp: 3,
      vertProperties: Float32Array.from(prim.verts.flat()),
      triVerts: Uint32Array.from(prim.tri),
      faceID: Uint32Array.from(prim.fid),
    });
    const m = new wasm.Manifold(mesh);
    if (typeof mesh.delete === 'function') mesh.delete();
    return m;
  }

  // ------------------------------------------------------------- the model
  function defaults() {
    return {
      type: 'kerb', shape: 'rect', mode: 'hollow',
      L: 930, W: 835, D: 1050, t: 150, tY: null, depth: 1200, tb: 150, baseOver: 0,
      top: 'open', roofT: 150, roofOver: 0,
      opening: { shape: 'circ', D: 600, L: 600, W: 600, x: 0, y: 0 },
      // DS-063 lip-in-line kerb inlet: DS-061 precast lintel over a cast-in-situ inlet tray.
      // Z = 0 is the channel invert at the inlet (= grate top). top = top of kerb / lintel top
      // above it; throatPit / throatEnd = tray floor below the invert at the pit / far end.
      lintel: { on: true, len: 2400, pos: 'grade', endOver: 100, top: 175, throatPit: 250, throatEnd: 180,
        trayW: 225, lipT: 150, trayBase: 150, endL: 180 },
      // RS-080 kerb (and channel) with DS-063 transitions to the lintel
      // taper: kerb-in-line apron taper from the pit back to the normal lip of channel
      kerb: { on: false, cat: 'barrier', profile: 'B1', transUp: 2000, transDown: 1000, run: 1000, depr: 25, apronT: 150, taper: 1000 },
      // chamber under a gully box (kerb / field inlets): the rectangular gully box sits on a
      // transition slab over a circular or rectangular chamber. gd = top of pit to top of slab.
      chamber: { on: false, shape: 'circ', D: 1200, L: 1500, W: 1200, t: 150, slabT: 200, gd: 700, x: 0, y: 0 },
      bench: { on: false, frac: 0.5 },
      seg: 64, segPipe: 32,
      pipes: [],
      stubs: true,
      // grate and frame. Kerb inlets with a lintel use the DS-062 grate and angle frame
      // (lap = frame road edge onto the road-side wall). Other pits: generic angle frame
      // (flange laps onto the walls, leg lines the opening), bearing bars plus cross bars.
      grate: { on: false, depth: 100, flangeT: 10, lap: 50, legT: 10, barW: 10, barD: 75, pitch: 40, dir: 'Y', crossN: 5, crossW: 16, crossD: 16 },
    };
  }

  // RS-080 kerb profiles. Points [role, s, z]: s = offset from the kerb face toe
  // (+ toward the back of kerb), z = height above the channel invert / road at the
  // face. Roles: lb/lt channel lip bottom/top, fb front bottom (kerb only), bb/bt back
  // bottom/top, f face points from the top down. Small corner radii are chamfered.
  const KERBS = {
    B1: { cat: 'barrier', name: 'B1 kerb & channel, 450 channel', pts: [['lb', -450, -125], ['bb', 150, -125], ['bt', 150, 150], ['f', 50, 150], ['f', 37, 138], ['f', 0, 0], ['lt', -450, 40]] },
    B1S: { cat: 'barrier', name: 'B1 kerb & channel, 300 channel', pts: [['lb', -300, -140], ['bb', 150, -140], ['bt', 150, 135], ['f', 50, 135], ['f', 36, 123], ['f', 0, 0], ['lt', -300, 25]] },
    B2: { cat: 'barrier', name: 'B2 barrier kerb', pts: [['fb', 0, -150], ['bb', 150, -150], ['bt', 150, 150], ['f', 50, 150], ['f', 37, 138], ['f', 0, 0]] },
    SM2: { cat: 'semi', name: 'SM2 semi-mountable kerb', pts: [['fb', 0, -150], ['bb', 150, -150], ['bt', 150, 150], ['f', 75, 150], ['f', 0, 75]] },
    SM3: { cat: 'semi', name: 'SM3 semi-mountable kerb', pts: [['fb', 0, -125], ['bb', 225, -125], ['bt', 225, 150], ['f', 160, 150], ['f', 0, 50]] },
    M1: { cat: 'mount', name: 'M1 mountable kerb & channel', pts: [['lb', -275, -125], ['bb', 325, -125], ['bt', 325, 140], ['f', 285, 140], ['f', 270, 137.45], ['f', 0, 0], ['lt', -275, 30]] },
    M4: { cat: 'mount', name: 'M4 mountable kerb', pts: [['fb', 0, -125], ['bb', 325, -125], ['bt', 325, 140], ['f', 285, 140], ['f', 270, 137.45], ['f', 0, 0]] },
  };
  // DS-061 precast lintel section (mm)
  const LINTEL = { H: 355, topW: 380, baseW: 425, web: 150, nose: 75, soffitBack: 125, legBase: 180, legTop: 215, legBack: 300, chamX: 305, chamU: 230,
    mass: { 2400: 445, 3600: 550, 4800: 725 } };
  // DS-062 grate and frame (mm)
  const DS062 = { frameH: 90, angle: 90, thk: 10, internal: 660, flangeOut: 89, grateD: 75, grateW: 620, flat: 10, flatPitch: 65, flatEnd: 62, bars: 5, bar: 16,
    mass: { grate: 85, frame: 39 } };

  // Returns {structure, lintel, grate, stubs:[...], inverts:[...], warnings:[...]}
  function buildModel(P, wasm) {
    const B = new Builder();
    const live = [];
    const M = (prim) => { const m = toManifold(wasm, prim); live.push(m); return m; };
    const T = (m) => { live.push(m); return m; };
    const warnings = [];
    try {
      const circ = P.shape === 'circ';
      const N = Math.max(8, P.seg | 0), Np = Math.max(8, P.segPipe | 0);
      const t = +P.t, depth = +P.depth, tb = +P.tb;
      const zFloor = -depth, zBot = -depth - tb;
      const hasRoof = P.top === 'roof';
      const roofT = hasRoof ? +P.roofT : 0;
      const hollow = P.mode !== 'envelope';
      const ov = 5; // overlap used for unions so parts never just touch

      const hxI = +P.L / 2, hyI = +P.W / 2, RI = +P.D / 2;
      // rectangular pits: t = side walls (X), tY = front/back walls (Y)
      const tY = circ || P.tY == null || P.tY === '' || !(+P.tY > 0) ? t : +P.tY;
      // circles are inscribed N-gons (vertices on the circle)
      const footC = (off, offY = off) => circ ? ngon(RI + off, N, Math.PI / N) : rect2(hxI + off, hyI + offY);
      const outerHalf = circ ? RI + t : Math.max(hxI + t, hyI + tY);
      // kerb inlet family: lip in line (DS-063), kerb in line (DS-060), anti-ponding (DS-068)
      const kerbFam = P.type === 'kerb' || P.type === 'kil' || P.type === 'anti';
      const style = P.type === 'kil' ? 'kil' : P.type === 'anti' ? 'anti' : 'lip';

      if (!(t > 0)) throw new Error('Wall thickness must be > 0');
      if (depth <= roofT + 50) throw new Error('Depth must exceed roof thickness');

      // ---------- chamber under the gully box
      const CHp = P.chamber || {};
      let CH = null;
      if (CHp.on && (kerbFam || P.type === 'field') && !circ) {
        const cc = CHp.shape === 'rect' ? false : true;
        const tc = +CHp.t, gd = +CHp.gd, slabT = +CHp.slabT, cx = +CHp.x || 0, cy = +CHp.y || 0;
        const Rc = +CHp.D / 2, hxC = +CHp.L / 2, hyC = +CHp.W / 2;
        const zS = -gd, zC = zS - slabT;
        if (!(tc > 0)) throw new Error('Chamber: wall thickness must be > 0.');
        if (cc ? !(Rc >= 300) : !(hxC >= 300 && hyC >= 300)) throw new Error('Chamber: internal size must be at least 600.');
        if (!(slabT >= 50)) throw new Error('Chamber: slab must be at least 50 thick.');
        if (!(gd >= 150)) throw new Error('Chamber: gully box depth must be at least 150.');
        if (hasRoof && gd < roofT + 150) throw new Error('Chamber: gully box is too shallow for the roof slab.');
        if (!(zC - zFloor >= 300)) throw new Error(`Chamber: total depth must be at least ${Math.round(gd + slabT + 300)} (gully box + slab + 300 of chamber).`);
        const footCh = (off) => (cc ? ngon(Rc + off, N, Math.PI / N).map(([a, b]) => [a + cx, b + cy]) : rect2(hxC + off, hyC + off, cx, cy));
        CH = { circ: cc, tc, gd, slabT, cx, cy, Rc, hxC, hyC, zS, zC, footCh, D: +CHp.D, L: +CHp.L, W: +CHp.W };
      }
      // floor footprint (chamber if there is one) and its centre
      const footF = (off) => (CH ? CH.footCh(off) : footC(off));
      const fcx = CH ? CH.cx : 0, fcy = CH ? CH.cy : 0;

      // ---------- DS-063 kerb inlet: lintel + extended inlet tray
      const lin = P.lintel || {};
      let K = null;
      if (kerbFam && style !== 'anti' && !hasRoof && !circ && lin.on) {
        const LS = LINTEL;
        const Ll = +lin.len, trayW = +lin.trayW, lipT = +lin.lipT, endL = Math.max(50, +lin.endL || 180);
        const zTop = +lin.top;                                           // top of kerb = lintel top
        const zLB = zTop - LS.H;                                         // lintel base (seat level)
        const yB = hyI + tY;                                             // lintel back = outer face of the back wall
        let zPit = -(+lin.throatPit), zFar = -(+lin.throatEnd);          // inlet tray floor at the pit / far end
        if (zFar > zLB - 1) {
          if (zFar > zLB + 1) warnings.push(`Tray floor at the far end held at the lintel seat (${Math.round(-zLB)} below the invert) so the lintel legs bear on the tray end wall.`);
          zFar = zLB;
        }
        if (zPit > zFar) warnings.push('Inlet tray floor rises toward the pit.');
        const zTrayBot = Math.min(zPit, zFar) - +lin.trayBase;
        const yN = hyI - trayW;                                          // back edge of the grate opening
        const yLip = yN - lipT;                                          // front face of the tray lip
        const yNb = yB - LS.baseW;                                       // lintel nose at its base
        const hxO = hxI + t;
        if (!(zTop >= 100 && zLB <= 0)) throw new Error(`Lintel: top of kerb must be between 100 and ${LS.H} above the channel invert (DS-061 lintel is ${LS.H} deep).`);
        if (!(trayW > 20 && yN > -hyI + 100)) throw new Error('Lintel: the inlet tray is too wide for this pit.');
        if (!(+lin.throatPit > 0 && +lin.throatEnd > 0)) throw new Error('Lintel: tray floor depths must be > 0.');
        if (!(Ll >= 2 * LS.legBack + 200)) throw new Error('Lintel: length is too short for the DS-061 end legs.');
        let xa, xb;
        if (lin.pos === 'sag') { xa = -Ll / 2; xb = Ll / 2; } else { xa = -(hxO + (+lin.endOver || 0)); xb = xa + Ll; }
        if (xa > -hxI || xb < hxI) throw new Error('Lintel must span the full pit – increase the length.');
        const trays = [], supports = [];
        for (const s of [1, -1]) {
          const xe = s > 0 ? xb : xa;
          if (s * xe - hxO >= endL + 100) trays.push({ s, xe });
          else if (s * xe > hxO + 0.5) supports.push({ s, xe });
        }
        if (!trays.length) warnings.push('Lintel is too short for an extended inlet tray beyond the pit.');
        if (zTrayBot < zFloor + 100) warnings.push('Inlet tray is nearly as deep as the pit floor.');
        if (Math.abs(yB - LS.topW - yN) > 40) warnings.push(`Lintel nose (380 wide at the top, DS-061) sits ${Math.round(Math.abs(yB - LS.topW - yN))} from the back of the grate opening – check the wall thickness and tray width.`);
        const mass = LS.mass[Ll];
        K = { Ll, trayW, lipT, endL, zTop, zLB, zPit, zFar, zTrayBot, yB, yN, yLip, yNb, hxO, xa, xb, trays, supports, mass };
      }

      // ---------- anti-ponding (DS-068): kerb over the back wall, grate in front of it
      const KB = P.kerb || {};
      let AP = null;
      if (style === 'anti' && !circ && !hasRoof) {
        const def = KERBS[KB.profile] || KERBS.M1;
        const zInv = Math.max(0, +KB.depr || 0);
        const kH = Math.max(...def.pts.map((p) => p[2]));
        const stretch = (kH + zInv) / kH;          // face grows by the channel drop so the kerb top stays level
        const at = ([, s_, z]) => [hyI + s_, z > 0 ? z * stretch : z];
        const hasLip = def.pts.some((p) => p[0] === 'lt');
        let sec = def.pts.filter((p) => p[0] !== 'lb' && p[0] !== 'lt').map(at);
        if (hasLip) sec = [[hyI, def.pts.find((p) => p[0] === 'bb')[2]], ...sec];
        // DS-062 frame (660 internal + angle + flat) spans from the front wall to the kerb toe
        const lap = DS062.internal + 2 * DS062.thk - 2 * hyI;
        if (lap < 0) warnings.push('Pit is wider than the DS-062 frame (660 internal) – check the width.');
        const yR = -hyI - Math.max(0, Math.min(lap, tY - DS062.thk));
        AP = { def, zInv, at, sec, lap, yR, hasLip, tk: kH + zInv, kH };
      }

      // ---------- outer shape
      const parts = [];
      const wallTop = hasRoof ? -roofT + ov : 0;
      if (CH) {
        parts.push(M(B.vprism(footC(t, tY), CH.zC, wallTop)));              // gully box walls, down through the slab
        parts.push(M(B.vprism(CH.footCh(CH.tc), zBot, CH.zS)));             // chamber walls + transition slab
        if (+P.baseOver > 0) parts.push(M(B.vprism(CH.footCh(CH.tc + +P.baseOver), zBot, zFloor)));
      } else {
        parts.push(M(B.vprism(footC(t, tY), zBot, wallTop)));
        if (+P.baseOver > 0) parts.push(M(B.vprism(footC(t + +P.baseOver, tY + +P.baseOver), zBot, zFloor)));
      }
      if (hasRoof) parts.push(M(B.vprism(footC(t + Math.max(0, +P.roofOver), tY + Math.max(0, +P.roofOver)), -roofT, 0)));
      let extX = outerHalf + Math.max(+P.baseOver || 0, hasRoof ? +P.roofOver || 0 : 0);
      if (CH) extX = Math.max(extX, Math.abs(CH.cx) + (CH.circ ? CH.Rc : Math.max(CH.hxC, CH.hyC)) + CH.tc + (+P.baseOver || 0), Math.abs(CH.cy) + (CH.circ ? CH.Rc : CH.hyC) + CH.tc);
      if (K) {
        // inlet tray body; a plain seat block carries a lintel end that overhangs the pit
        for (const tr of [...K.trays, ...K.supports]) parts.push(M(B.box(tr.s * hxI, tr.xe, K.yLip, K.yB, K.zTrayBot, 0)));
        extX = Math.max(extX, Math.abs(K.xa), Math.abs(K.xb));
      }
      // anti-ponding: kerb profile cast on the back wall over the length of the pit
      if (AP) parts.push(M(B.prism([-(hxI + t), 0, 0], [2 * (hxI + t), 0, 0], [0, 1, 0], [0, 0, 1], AP.sec)));
      const far = extX + 2000;
      let solid = T(wasm.Manifold.union(parts));
      // anti-ponding: 45 deg chamfer on the road-side top edge, 20 clear of the frame (DS-068 Detail A)
      if (AP) {
        const yOut = -(hyI + tY), yC = AP.yR - 20;
        if (yC - yOut > 5) {
          const P1 = [yC + 5, 5], P2 = [yOut - 50, yOut - 50 - yC];
          solid = T(solid.subtract(M(B.prism([-(hxI + t) - 10, 0, 0], [2 * (hxI + t) + 20, 0, 0], [0, 1, 0], [0, 0, 1], [P2, P1, [yC + 5, 60], [yOut - 50, 60]]))));
        }
      }

      // ---------- pipes
      // Each pipe enters the chamber (if there is one) or the gully box / pit walls. Chamber
      // and pit inverts are measured from the floor; gully box inverts from the slab top.
      const pipes = (P.pipes || []).map((p, i) => {
        const dn = +p.dn, od = +p.od || RCP_OD[dn] || dn * 1.2;
        const inv = +p.inv || 0;
        const inGully = !!CH && p.into === 'gully';
        const W = CH && !inGully
          ? { circ: CH.circ, R: CH.Rc, hx: CH.hxC, hy: CH.hyC, t: CH.tc, ty: CH.tc, cx: CH.cx, cy: CH.cy, top: CH.zC, bot: zFloor }
          : { circ, R: RI, hx: hxI, hy: hyI, t, ty: tY, cx: 0, cy: 0, top: hasRoof ? -roofT : 0, bot: CH ? CH.zS : zFloor };
        let dir, base, skew = false, lat = 0;
        if (W.circ || p.side === 'A') {
          // set by angle. side 'A' = free angle (skewed in a rectangular pit) with the axis
          // offset sideways from the centre (offset = left of the pipe direction, looking out)
          const a = ((+p.angle || 0) * Math.PI) / 180;
          dir = [Math.cos(a), Math.sin(a), 0];
          lat = p.side === 'A' ? +p.offset || 0 : 0;
          base = [W.cx - lat * dir[1], W.cy + lat * dir[0], 0];
          skew = !W.circ;
        } else {
          const sd = p.side || 'R';
          dir = { R: [1, 0, 0], L: [-1, 0, 0], F: [0, -1, 0], Bk: [0, 1, 0] }[sd] || [1, 0, 0];
          // offset = Y of the pipe centre on the left/right walls, X on the front/back walls
          base = Math.abs(dir[0]) > 0.5 ? [W.cx, W.cy + (+p.offset || 0), 0] : [W.cx + (+p.offset || 0), W.cy, 0];
        }
        // distance along dir from base to a box face (half sizes hx, hy about the pit centre)
        const rayBox = (hx, hy) => {
          let best = Infinity, ax = 0;
          for (const [k, h, c] of [[0, hx, W.cx], [1, hy, W.cy]]) {
            if (Math.abs(dir[k]) < 1e-9) continue;
            const s_ = (Math.sign(dir[k]) * h + c - base[k]) / dir[k];
            if (s_ < best) { best = s_; ax = k; }
          }
          return [best, ax];
        };
        let wallIn, wallOut, cosW = 1, ax = 0;
        if (W.circ) {
          if (!(Math.abs(lat) < W.R - 1)) throw new Error(`${p.name || 'Pipe ' + (i + 1)}: the offset puts the pipe outside the chamber.`);
          wallIn = Math.sqrt(W.R * W.R - lat * lat); wallOut = Math.sqrt((W.R + W.t) ** 2 - lat * lat);
        }
        else if (skew) {
          [wallIn, ax] = rayBox(W.hx, W.hy);
          wallOut = rayBox(W.hx + W.t, W.hy + W.ty)[0];
          if (!(wallIn > 0)) throw new Error(`${p.name || 'Pipe ' + (i + 1)}: the offset puts the pipe outside the pit.`);
          cosW = Math.abs(dir[ax]);
        } else {
          wallIn = Math.abs(dir[0]) > 0.5 ? W.hx : W.hy;
          wallOut = wallIn + (Math.abs(dir[0]) > 0.5 ? W.t : W.ty);
        }
        const zInv0 = inGully ? CH.zS : zFloor;
        const zc = zInv0 + inv + dn / 2;
        const inner = add(base, add(scl(dir, wallIn), [0, 0, zc]));     // axis point on inner face
        const outer = add(inner, scl(dir, wallOut - wallIn));            // axis point on outer face
        let lateral = W.circ ? Math.abs(lat) : Math.abs(+p.offset || 0), along = null;
        if (skew) {
          // where the axis meets the inner face, measured along that wall, and the half width of
          // the (oblique) hole along the wall
          const cAx = 1 - ax, hitC = inner[cAx] - (cAx === 0 ? W.cx : W.cy);
          lateral = Math.abs(hitC) + (od / 2) / Math.max(0.05, cosW);
          along = cAx === 0 ? W.hx : W.hy;
        }
        return { i, name: p.name || ('Pipe ' + (i + 1)), dn, od, inv, dir, base, inner, outer, zc, wallIn, lateral, W, inGully, zInv0,
          outlet: !!p.outlet, stub: +p.stub || 0, skew, cosW, along };
      });
      for (const p of pipes) {
        const where = p.inGully ? 'gully box' : CH ? 'chamber' : 'pit';
        if (p.zc + p.od / 2 > p.W.top) warnings.push(`${p.name}: pipe is higher than the ${where}${CH && !p.inGully ? ' (runs into the slab)' : ''}.`);
        if (p.inGully && p.zc - p.od / 2 < CH.zS) warnings.push(`${p.name}: pipe runs into the slab under the gully box.`);
        if (p.skew) {
          if (p.lateral > p.along) warnings.push(`${p.name}: skewed hole runs into the corner of the ${where}.`);
          if (p.cosW < 0.5) warnings.push(`${p.name}: pipe meets the wall at more than 60° from square.`);
        } else if (!p.W.circ) {
          const along = Math.abs(p.dir[0]) > 0.5 ? p.W.hy : p.W.hx;
          if (p.lateral + p.od / 2 > along) warnings.push(`${p.name}: hole runs into the corner of the ${where}.`);
        } else if (p.od / 2 > p.W.R * 0.7) warnings.push(`${p.name}: pipe is large for this chamber.`);
        else if (p.lateral + p.od / 2 > p.W.R * 0.97) warnings.push(`${p.name}: offset hole runs past the side of the chamber.`);
        if (p.zc - p.od / 2 < zBot + 20) warnings.push(`${p.name}: hole breaks through the base slab.`);
      }
      const floorPipes = pipes.filter((p) => !p.inGully);
      const outlet = floorPipes.find((p) => p.outlet) || floorPipes[0];
      if (CH && pipes.length && !floorPipes.length) warnings.push('No pipe enters the chamber.');
      if (CH && K && CH.zS > K.zTrayBot) warnings.push(`Gully box (${Math.round(CH.gd)} deep) is shallower than the inlet tray base (${Math.round(-K.zTrayBot)}) – deepen it.`);
      if (kerbFam && style !== 'anti') {
        const gdep = CH ? CH.gd : depth;
        if (gdep > 1500) warnings.push(`DS-063 limits the ${CH ? 'gully box' : 'pit'} to 1500 deep (pavement to ${CH ? 'slab' : 'floor'}).`);
        if (outlet && -(outlet.zc + outlet.dn / 2) < 450) warnings.push('DS-063 needs at least 450 from the pavement to the outlet obvert.');
      }

      // ---------- grate opening and frame footprint (open-top rectangular pits)
      const G = P.grate || {};
      let GR = null;
      if (G.on && hollow && !hasRoof && !circ && (K || style === 'anti')) {
        // DS-062 hinged bikesafe grate in a 90x90x10 angle frame; the road edge laps onto the
        // road-side wall (DS-063 Detail A: 100 of a 150 wall left), lintel edge is a 10 flat.
        // Anti-ponding (DS-068): the frame spans from the kerb toe (back wall) to the front wall.
        const D = DS062;
        const want = style === 'anti' ? AP.lap : (G.lap == null ? 50 : +G.lap);
        const lap = Math.max(0, Math.min(want, tY - D.thk));
        if (want > tY - D.thk || want < 0) warnings.push('Grate frame lap reduced to fit the wall thickness.');
        const yR = -hyI - lap, yFi = yR + D.thk + D.internal;
        const hxE = hxI + D.flangeOut;
        if (hxE > hxI + t) warnings.push('Grate frame end flanges are wider than the side walls.');
        GR = { ds062: true, yR, yFi, yFo: yFi + D.flat, hxE };
        if (K && yFi < K.yN - 60) warnings.push('DS-062 frame stops short of the lintel – check the pit width and tray width.');
      } else if (G.on && hollow && !hasRoof && !circ) {
        const lap = Math.min(+G.lap || 0, Math.min(t, tY) - 10), legT = +G.legT, flT = +G.flangeT, gd = +G.depth;
        if (+G.lap > Math.min(t, tY) - 10) warnings.push('Grate frame lap reduced to fit the wall thickness.');
        const ox0 = -hxI, ox1 = hxI, oy0 = -hyI, oy1 = K ? K.yN : hyI;
        GR = {
          ox0, ox1, oy0, oy1, legT, flT, gd,
          fx0: ox0 - lap, fx1: ox1 + lap, fy0: oy0 - lap, fy1: K ? oy1 : oy1 + lap,
          cx0: ox0 + legT, cx1: ox1 - legT, cy0: oy0 + legT, cy1: oy1 - legT,
        };
        if (!(legT > 0 && flT > 0 && gd > flT && GR.cx1 - GR.cx0 > 50 && GR.cy1 - GR.cy0 > 50)) throw new Error('Grate: check the frame sizes.');
      }

      if (hollow) {
        if (CH) {
          // gully box cavity, chamber cavity, and the opening between them = overlap of the two
          const cav = [M(B.vprism(footC(0), CH.zS, hasRoof ? -roofT : 100)), M(B.vprism(CH.footCh(0), zFloor, CH.zC))];
          let open;
          if (CH.circ) open = T(M(B.vprism(CH.footCh(0), CH.zC - ov, CH.zS + ov)).intersect(M(B.vprism(footC(0), CH.zC - 2 * ov, CH.zS + 2 * ov))));
          else {
            const x0 = Math.max(-hxI, CH.cx - CH.hxC), x1 = Math.min(hxI, CH.cx + CH.hxC);
            const y0 = Math.max(-hyI, CH.cy - CH.hyC), y1 = Math.min(hyI, CH.cy + CH.hyC);
            open = x1 - x0 > 1 && y1 - y0 > 1 ? M(B.box(x0, x1, y0, y1, CH.zC - ov, CH.zS + ov)) : null;
          }
          if (!open || open.isEmpty()) throw new Error('Chamber: the gully box does not sit over the chamber – check the offsets.');
          const ob = open.boundingBox();
          const ow = Math.min(ob.max[0] - ob.min[0], ob.max[1] - ob.min[1]);
          if (ow < 450) warnings.push(`Opening from the gully box into the chamber is only ${Math.round(ow)} wide.`);
          cav.push(open);
          solid = T(solid.subtract(T(wasm.Manifold.union(cav))));
          CH.openW = ow;
        } else solid = T(solid.subtract(M(B.vprism(footC(0), zFloor, hasRoof ? -roofT : 100))));
        // floors are flat (no fall to the outlet)
        const cuts = [];
        // access opening through roof
        if (hasRoof && P.opening) {
          const o = P.opening;
          const pts = o.shape === 'rect' ? rect2(+o.L / 2, +o.W / 2, +o.x || 0, +o.y || 0)
            : ngon(+o.D / 2, N, Math.PI / N).map(([a, b]) => [a + (+o.x || 0), b + (+o.y || 0)]);
          cuts.push(M(B.vprism(pts, -roofT - 20, 20)));
          let clear = Infinity;
          for (const [a, b] of pts) clear = Math.min(clear, circ ? RI - Math.hypot(a, b) : Math.min(hxI - Math.abs(a), hyI - Math.abs(b)));
          if (clear < 10) warnings.push('Access opening is within 10 mm of (or past) the inside wall face.');
        }
        // pipe holes (start inside the cavity, run out past everything)
        for (const p of pipes) {
          const r = p.od / 2;
          let back = 20;
          if (p.W.circ) back = p.wallIn - Math.sqrt(Math.max(0, p.W.R * p.W.R - (p.lateral + r) ** 2)) + 20;
          else if (p.skew) back = (r * Math.sqrt(Math.max(0, 1 - p.cosW * p.cosW))) / Math.max(0.05, p.cosW) + 20;
          cuts.push(M(B.cyl(sub(p.inner, scl(p.dir, back)), add(p.inner, scl(p.dir, far)), r, Np)));
        }
        if (K) {
          // The lintel seat (back wall under the web, leg pockets) is cut by subtracting
          // the lintel itself further down.
          for (const tr of K.trays) {
            // inlet tray (throat) void: floor falls from the far end (zFar) to the pit (zPit)
            const xi = tr.s * (hxI - 10), xp = tr.s * hxI, xf = tr.xe - tr.s * K.endL;
            const zAt = (x) => K.zPit + ((K.zFar - K.zPit) * (x - xp)) / (xf - xp);
            const xl = Math.min(xi, xf), xh = Math.max(xi, xf);
            cuts.push(M(B.hexa(xl, xh, K.yN, hyI, [zAt(xl), zAt(xh), zAt(xh), zAt(xl)], [200, 200, 200, 200])));
            // tray end wall lowered to the lintel seat
            cuts.push(M(B.box(xf, tr.xe + tr.s * ov, K.yN, hyI, K.zLB, 200)));
          }
        }
        // rebate for the generic grate frame flange (frame cast into the wall tops)
        if (GR && !GR.ds062) cuts.push(M(B.box(GR.fx0, GR.fx1, GR.fy0, GR.fy1, -GR.flT, 200)));
        if (cuts.length) solid = T(solid.subtract(T(wasm.Manifold.union(cuts))));

        // benching + channels
        if (P.bench && P.bench.on && outlet) {
          const hb = Math.max(20, (+P.bench.frac || 0.5) * outlet.dn);
          const zTop = zFloor + outlet.inv + hb;
          if (zTop > zFloor + 10) {
            solid = T(solid.add(M(B.vprism(footF(ov), zFloor - ov, zTop))));
            const ch = [];
            const jz = zFloor + outlet.inv;            // junction invert
            for (const p of floorPipes) {
              const r = p.dn / 2, c = Math.cos(Math.PI / Np);
              const pin = add(add(p.base, scl(p.dir, p.wallIn + 20)), [0, 0, zFloor + p.inv + r * c]);
              const pj = [fcx, fcy, jz + r * c];
              if (len(sub(pin, pj)) > 1) ch.push(M(B.cyl(pj, pin, r, Np)));
            }
            const rmax = Math.max(...floorPipes.map((p) => p.dn / 2));
            ch.push(M(B.vprism(ngon(rmax * 1.04, Np, Math.PI / Np).map(([a, b]) => [a + fcx, b + fcy]), jz, zTop + 50)));
            solid = T(solid.subtract(T(wasm.Manifold.union(ch))));
          }
        }
      }

      // ---------- precast lintel (separate solid; merged into an envelope)
      let lintelM = null;
      if (K) {
        // DS-061: section 355 high, 380 wide at the top, 425 at the base, nose face straight
        // between them; 150 back web; throat soffit 75 below the top at the nose and 125 at
        // the web; end legs 180 (base) / 215 (throat top) long at the nose and 300 at the web;
        // back corners chamfered 305 along x by 230 across in plan.
        const LS = LINTEL, yB = K.yB, zLB = K.zLB;
        const Y = (u) => yB - u, Z = (v) => zLB + v;
        const uNose = (v) => LS.baseW - ((LS.baseW - LS.topW) * v) / LS.H;
        const main = M(B.prism([K.xa, 0, 0], [K.Ll, 0, 0], [0, 1, 0], [0, 0, 1],
          [[Y(0), Z(0)], [Y(0), Z(LS.H)], [Y(LS.topW), Z(LS.H)], [Y(LS.baseW), Z(0)]]));
        const cutsL = [];
        const plane3 = (a, b, c) => { const n = norm(cross(sub(b, a), sub(c, a))); return [n[0], n[1], n[2], dot(n, a)]; };
        const vT = LS.H - LS.nose, vB = LS.H - LS.soffitBack;           // soffit height at the nose / web
        const uT = uNose(vT);
        const soffit = plane3([0, Y(LS.web), Z(vB)], [1, Y(LS.web), Z(vB)], [0, Y(uT), Z(vT)]);
        const legPlane = (s) => {
          const xe = s > 0 ? K.xb : K.xa;
          return plane3([xe - s * LS.legBase, Y(LS.baseW), Z(0)], [xe - s * LS.legBack, Y(LS.web), Z(0)], [xe - s * LS.legTop, Y(uT), Z(vT)]);
        };
        cutsL.push(M(B.hexaPlanes(legPlane(-1), legPlane(1), [0, 1, 0, Y(LS.baseW + 20)], [0, 1, 0, Y(LS.web)], [0, 0, 1, Z(-20)], soffit)));
        for (const s of [-1, 1]) {
          const xe = s > 0 ? K.xb : K.xa;
          const A = [xe, Y(LS.chamU)], Bp = [xe - s * LS.chamX, Y(0)];
          const A2 = [A[0] + (A[0] - Bp[0]) * 0.15, A[1] + (A[1] - Bp[1]) * 0.15];
          const B2 = [Bp[0] + (Bp[0] - A[0]) * 0.15, Bp[1] + (Bp[1] - A[1]) * 0.15];
          let pts = [A2, B2, [B2[0], yB + 60], [xe + s * 60, yB + 60], [xe + s * 60, A2[1]]];
          let ar = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; ar += p[0] * q[1] - q[0] * p[1]; }
          if (ar < 0) pts = pts.reverse();
          cutsL.push(M(B.vprism(pts, Z(-20), Z(LS.H + 20))));
        }
        lintelM = T(main.subtract(T(wasm.Manifold.union(cutsL))));
        if (!hollow) { solid = T(solid.add(lintelM)); lintelM = null; }
        else solid = T(solid.subtract(lintelM));                        // seat and leg pockets
      }

      // ---------- DS-062 frame: cast into the wall tops (pockets cut from the structure)
      let frameM = null;
      if (GR && GR.ds062) {
        const D = DS062, H = D.frameH, th = D.thk, { yR, yFi, yFo, hxE } = GR;
        const fp = [];
        fp.push(M(B.box(-hxE, hxE, yR, yR + th, -H, 0)));                         // road edge: vertical leg
        fp.push(M(B.box(-hxI - ov, hxI + ov, yR + ov, yR + D.angle, -H, -H + th)));  // road edge: seat leg (inward)
        for (const s of [-1, 1]) {
          fp.push(M(B.box(s * hxI, s * (hxI + th), yR + ov, yFi + ov, -H, 0)));     // end angles: vertical leg
          fp.push(M(B.box(s * (hxI + ov), s * hxE, yR + ov, yFi + ov, -th, 0)));    // end angles: flange out over the wall
        }
        fp.push(M(B.box(-hxE, hxE, yFi, yFo, -H, 0)));                            // lintel edge flat
        frameM = T(wasm.Manifold.union(fp));
        solid = T(solid.subtract(frameM));
        if (lintelM) frameM = T(frameM.subtract(lintelM));                         // clear the lintel legs
      }

      if (solid.status && solid.status() !== 'NoError' && solid.status() !== 0) throw new Error('Geometry kernel error: ' + solid.status());
      if (solid.isEmpty()) throw new Error('The solid came out empty – check the dimensions.');
      const structure = processManifold(solid, B.planes);
      structure.genus = solid.genus();
      const lintel = lintelM ? processManifold(lintelM, B.planes) : null;
      if (lintel) { lintel.mass = K.mass; lintel.type = { 2400: 'S', 3600: 'M', 4800: 'L' }[K.Ll] || null; }

      // ---------- grate and frame (separate steel solids)
      let grate = null, frame = null;
      if (GR && GR.ds062) {
        const D = DS062, { yR, yFi } = GR;
        frame = processManifold(frameM, B.planes);
        frame.mass = D.mass.frame;
        // grate 620 x 924 (for the 930 frame), 75 deep: 75x10 edge and end flats,
        // 75x10 transverse flats @ 65 crs, 5 - 16x16 longitudinal bars flush on top
        const gx = hxI - 3, gw = Math.min(D.grateW, yFi - yR - D.thk - 10);
        const gy0 = yR + D.thk + (yFi - yR - D.thk - gw) / 2, gy1 = gy0 + gw, gd = D.grateD, f = D.flat;
        const g = [];
        g.push(M(B.box(-gx, gx, gy0, gy0 + f, -gd, 0)), M(B.box(-gx, gx, gy1 - f, gy1, -gd, 0)));
        for (const s of [-1, 1]) g.push(M(B.box(s * gx, s * (gx - f), gy0 + ov, gy1 - ov, -gd, 0)));
        const inner = 2 * gx - 2 * f;
        const nF = Math.max(1, Math.floor((inner - 2 * 40) / D.flatPitch) + 1);
        for (let k = 0; k < nF; k++) {
          const xc = (k - (nF - 1) / 2) * D.flatPitch;
          g.push(M(B.box(xc - f / 2, xc + f / 2, gy0 + ov, gy1 - ov, -gd, 0)));
        }
        const sp = (gw - 2 * f) / (D.bars + 1);
        for (let j = 1; j <= D.bars; j++) {
          const yc = gy0 + f + j * sp;
          g.push(M(B.box(-gx + ov, gx - ov, yc - D.bar / 2, yc + D.bar / 2, -D.bar, 0)));
        }
        grate = processManifold(T(wasm.Manifold.union(g)), B.planes);
        grate.bars = nF; grate.mass = D.mass.grate;
      } else if (GR) {
        const g = [];
        g.push(T(M(B.box(GR.fx0, GR.fx1, GR.fy0, GR.fy1, -GR.flT, 0)).subtract(M(B.box(GR.cx0, GR.cx1, GR.cy0, GR.cy1, -GR.flT - 5, 5)))));
        g.push(T(M(B.box(GR.ox0, GR.ox1, GR.oy0, GR.oy1, -GR.gd, -GR.flT + ov)).subtract(M(B.box(GR.cx0, GR.cx1, GR.cy0, GR.cy1, -GR.gd - 5, 5)))));
        const alongY = (G.dir || 'Y') === 'Y';
        const bw = +G.barW, bd = +G.barD, pitch = Math.max(bw + 5, +G.pitch);
        const [a0, a1, b0, b1] = alongY ? [GR.cx0, GR.cx1, GR.cy0, GR.cy1] : [GR.cy0, GR.cy1, GR.cx0, GR.cx1]; // a = spacing axis
        const box2 = (a0_, a1_, b0_, b1_, z0, z1) => (alongY ? B.box(a0_, a1_, b0_, b1_, z0, z1) : B.box(b0_, b1_, a0_, a1_, z0, z1));
        const nb = Math.max(1, Math.round((a1 - a0) / pitch) - 1), am = (a0 + a1) / 2;
        if (bw > 0 && bd > 0) for (let k = 0; k < nb; k++) {
          const ac = am + (k - (nb - 1) / 2) * pitch;
          g.push(M(box2(ac - bw / 2, ac + bw / 2, b0 - 2, b1 + 2, -bd, 0)));
        }
        const nc = Math.max(0, +G.crossN | 0), cw = +G.crossW, cd = +G.crossD;
        if (cw > 0 && cd > 0) for (let k = 1; k <= nc; k++) {
          const bc = b0 + (k * (b1 - b0)) / (nc + 1);
          g.push(M(box2(a0 - 2, a1 + 2, bc - cw / 2, bc + cw / 2, -cd, 0)));
        }
        grate = processManifold(T(wasm.Manifold.union(g)), B.planes);
        grate.bars = nb;
      }

      // ---------- kerb & channel transitions (RS-080 profile; DS-063 / DS-060 / DS-068 layouts)
      // lip in line: lip of channel straight, kerb face steps back to the lintel nose.
      // kerb in line: kerb face straight (lintel nose), the apron bulges out to the pit's
      //   road face and tapers back to the normal lip of channel.
      // anti-ponding: lip straight at the grate's road edge, kerb steps back to the grate.
      const kerbs = [];
      if (KB.on && kerbFam && !circ && !hasRoof && (K || AP)) {
        const def = AP ? AP.def : (KERBS[KB.profile] || KERBS.B1);
        const LS = LINTEL;
        const hasLip = def.pts.some((p) => p[0] === 'lt');
        const sLB = hasLip ? def.pts.find((p) => p[0] === 'lb')[1] : 0;   // minus the channel width
        const zInv = AP ? AP.zInv : (+KB.depr || 0);                      // standard invert above the inlet invert
        const apT = Math.max(50, +KB.apronT || 150);
        const yPF = -(hyI + tY);                                          // road-side face of the pit
        const hxO = hxI + t;
        const run = Math.max(0, +KB.run || 0);
        const sag = lin.pos === 'sag';
        let yToeI, yLipLine, yFaceStd, inPts, TK;
        if (AP) {
          yLipLine = AP.yR; yToeI = hyI; TK = AP.tk;
          inPts = def.pts.map((p) => (p[0] === 'lb' ? [yLipLine, -apT] : p[0] === 'lt' ? [yLipLine, 0] : AP.at(p)));
          yFaceStd = yLipLine - sLB;
        } else {
          const zLB = K.zLB, yB = K.yB;
          TK = K.zTop;
          const yNose = (z) => yB - (LS.baseW - ((LS.baseW - LS.topW) * (z - zLB)) / LS.H);
          const yBackI = yB - LS.chamU;
          yToeI = yNose(0);
          yLipLine = yPF;
          yFaceStd = style === 'kil' ? yToeI : yLipLine - sLB;
          const kf = def.pts.filter((p) => p[0] === 'f').length;
          let fi = 0;
          inPts = def.pts.map(([r]) => {
            if (r === 'lb') return [yLipLine, -apT];
            if (r === 'lt') return [yLipLine, 0];
            if (r === 'fb') return [yToeI, -apT];
            if (r === 'bb') return [yBackI, -apT];
            if (r === 'bt') return [yBackI, TK];
            const j = fi++;
            if (j === kf - 1) return [yToeI, 0];
            if (kf === 2) return [yNose(TK), TK];
            return j === 0 ? [yNose(TK) + 12, TK] : [yNose(TK - 12), TK - 12];
          });
        }
        const yLipStd = yFaceStd + sLB;
        const stdPts = def.pts.map(([, s_, z]) => [yFaceStd + s_, zInv + z]);
        const tkStd = zInv + Math.max(...def.pts.map((p) => p[2]));
        if (!AP && tkStd > TK + 0.5) warnings.push(`Kerb top (${Math.round(tkStd)}) is above the lintel top – reduce the channel drop.`);
        const sides = [-1, 1].map((s_) => {
          const xe = AP ? s_ * hxO : (s_ > 0 ? K.xb : K.xa);
          let Tl = Math.max(100, s_ > 0 ? +KB.transUp || 2000 : +KB.transDown || 1000);
          if (AP) Tl = Math.max(100, Tl - t);          // DS-068 transitions are measured from the inside of the pit
          return { s: s_, xe, T: Tl, name: sag ? (s_ < 0 ? '−X' : '+X') : (s_ < 0 ? '−X (downstream)' : '+X (upstream)') };
        });
        for (const sd of sides) {
          const { s: sg, xe, T: Tl } = sd;
          const xFar = xe + sg * Tl, xEnd = xFar + sg * run;
          // lip of channel along this side
          let lipY = () => yLipLine, xTap = null;
          if (style === 'kil') {
            let Lt = sg > 0 && !sag ? sg * xe - hxO : Math.max(100, +KB.taper || 1000);
            if (!hasLip) Lt = Math.min(Lt, sg * xFar - hxO);              // apex within the kerb transition
            Lt = Math.max(1, Lt);
            lipY = (x) => { const d = sg * x - hxO; return d <= 0 ? yPF : d >= Lt ? yLipStd : yPF + ((yLipStd - yPF) * d) / Lt; };
            xTap = sg * (hxO + Lt);
          }
          const prof = (x) => {
            const tt = Math.min(1, Math.max(0, (sg * (x - xe)) / Tl));
            return def.pts.map(([r], i) => {
              const a = inPts[i], b = stdPts[i];
              const y = r === 'lb' || r === 'lt' ? lipY(x) : a[0] + (b[0] - a[0]) * tt;
              return [y, a[1] + (b[1] - a[1]) * tt];
            });
          };
          const xs = [xe, xFar];
          if (run > 0) xs.push(xEnd);
          const xLast = run > 0 ? xEnd : xFar;
          if (hasLip && xTap != null && sg * (xTap - xe) > 1 && sg * (xLast - xTap) > 1 && xs.every((x) => Math.abs(x - xTap) > 1)) xs.push(xTap);
          xs.sort((a, b) => sg * (a - b));
          const st = xs.map((x) => ({ x, pts: prof(x) }));
          if (sg < 0) st.reverse();
          const prim = B.loft(st);
          const km = processManifold(M(prim), B.planes, prim.verts);
          km.name = 'Kerb ' + sd.name; km.part = 'kerb';
          kerbs.push(km);

          // concrete apron
          const ap = [];
          if (!AP && sg * xe > K.hxO + 0.5) {
            // in front of the lintel / inlet tray, from the lip line back to the tray lip
            if (style === 'lip') ap.push(M(B.box(sg * hxO, xe + (hasLip ? 0 : sg * ov), yLipLine, K.yLip, -apT, 0)));
            else {
              const De = sg * xe - hxO, ext = hasLip ? 0 : ov;
              const ds = [0, De + ext];
              const dk = sg * (xTap ?? 0) - hxO;
              if (dk > 0 && dk < De + ext) ds.splice(1, 0, dk);
              let lp = ds.map((d) => [sg * (hxO + d), lipY(sg * (hxO + d))]);
              // keep only the part in front of the tray lip
              const yMax = K.yLip - 1, out = [];
              for (let i = 0; i < lp.length; i++) {
                const p = lp[i];
                if (p[1] <= yMax) out.push(p);
                if (i + 1 < lp.length) {
                  const q = lp[i + 1];
                  if ((p[1] - yMax) * (q[1] - yMax) < 0) { const u = (yMax - p[1]) / (q[1] - p[1]); out.push([p[0] + u * (q[0] - p[0]), yMax]); }
                }
              }
              if (out.length >= 2 && Math.abs(out[out.length - 1][0] - out[0][0]) > 1) {
                let poly = [...out, [out[out.length - 1][0], K.yLip], [out[0][0], K.yLip]];
                poly = poly.filter((p, i) => i === 0 || Math.hypot(p[0] - poly[i - 1][0], p[1] - poly[i - 1][1]) > 1e-6);
                let ar = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; ar += p[0] * q[1] - q[0] * p[1]; }
                if (ar < 0) poly.reverse();
                ap.push(M(B.vprism(poly, -apT, 0)));
              }
            }
          }
          // kerb only: the triangle between the lip line and the kerb face beyond xe
          if (!hasLip) {
            let T0 = null, T1, T2;
            if (style === 'kil') {
              const yl = lipY(xe);
              if (yToeI - yl > 1 && sg * (xTap - xe) > 1) {
                T0 = [xTap, yToeI, zInv * Math.min(1, (sg * (xTap - xe)) / Tl)]; T1 = [xe, yl, 0]; T2 = [xe, yToeI, 0];
              }
            } else if (yToeI - yLipLine > 1) { T0 = [xFar, yLipLine, zInv]; T1 = [xe, yLipLine, 0]; T2 = [xe, yToeI, 0]; }
            if (T0) {
              const v = [T0, T1, T2, sub(T0, [0, 0, apT]), sub(T1, [0, 0, apT]), sub(T2, [0, 0, apT])];
              const up = cross(sub(T1, T0), sub(T2, T0))[2] > 0;   // top normal must point up
              const fcs = up ? [[0, 1, 2], [3, 5, 4], [0, 3, 4, 1], [1, 4, 5, 2], [2, 5, 3, 0]]
                : [[0, 2, 1], [3, 4, 5], [0, 1, 4, 3], [1, 2, 5, 4], [2, 0, 3, 5]];
              ap.push(M(B.poly(v, fcs)));
            }
          }
          if (ap.length) {
            const am = processManifold(ap.length > 1 ? T(wasm.Manifold.union(ap)) : ap[0], B.planes);
            am.name = 'Apron ' + sd.name; am.part = 'apron';
            kerbs.push(am);
          }
        }
        kerbs.profile = def === KERBS[KB.profile] ? KB.profile : Object.keys(KERBS).find((k) => KERBS[k] === def);
      }
      const anti = AP ? { profile: Object.keys(KERBS).find((k) => KERBS[k] === AP.def), tk: AP.tk } : null;

      // ---------- pipe stubs (separate solids)
      const stubs = [];
      if (P.stubs) {
        for (const p of pipes) {
          if (p.stub <= 0) continue;
          const p0 = p.inner, p1 = add(p.outer, scl(p.dir, p.stub));
          const o = M(B.cyl(p0, p1, p.od / 2, Np));
          const i = M(B.cyl(sub(p0, scl(p.dir, 10)), add(p1, scl(p.dir, 10)), p.dn / 2, Np));
          const s = processManifold(T(o.subtract(i)), B.planes);
          s.name = p.name;
          stubs.push(s);
        }
      }
      const inverts = pipes.map((p) => ({ name: p.name, pos: add(p.base, add(scl(p.dir, p.wallIn), [0, 0, p.zInv0 + p.inv])), inv: p.inv, gully: p.inGully }));
      const chamber = CH ? { circ: CH.circ, D: CH.D, L: CH.L, W: CH.W, gd: CH.gd, slabT: CH.slabT, openW: CH.openW } : null;
      return { structure, lintel, frame, grate, kerbs, stubs, inverts, warnings, chamber, anti, style: kerbFam ? style : null };
    } finally {
      for (const m of live) { try { m.delete(); } catch (e) { /* ignore */ } }
    }
  }

  // ------------------------------------------------------- Civilmart headwalls
  // Q-Seal table (Civilmart catalogue pp.30-31). [DN, A cut-out dia, B width over the wing
  // toes, C overall length, D clear width between the wings at the back wall, E height,
  // F wing thickness, G wing height at the toe, catalogue mass kg]
  const HW_QSEAL = {
    'HWQS-37C': [375, 500, 1490, 1000, 790, 840, 110, 420, 800],
    'HWQS-4C': [450, 580, 1490, 1000, 790, 840, 110, 420, 780],
    'HWQS-5C': [525, 660, 2120, 1460, 1100, 1130, 130, 960, 1810],
    'HWQS-6C': [600, 752, 2120, 1460, 1100, 1130, 130, 960, 1810],
    'HWQS-67C': [675, 850, 2120, 1460, 1100, 1330, 130, 960, 1700],
    'HWQS-7C': [750, 930, 2120, 1460, 1100, 1330, 130, 960, 1930],
    'HWQS-8C': [825, 1100, 2670, 1790, 1400, 1570, 130, 850, 1940],
    'HWQS-9C': [900, 1100, 2670, 1790, 1400, 1570, 130, 850, 1940],
    'HWQS-10C': [1050, 1240, 2670, 1790, 1400, 1570, 150, 850, 3120],
    'HWP1-12C-TMR': [1200, 1500, 3690, 1800, 1800, 1900, 150, 1063, 2660],
  };
  // pipe headwalls: the catalogue lists only the pipe size and cut-out [DN, cut-out]
  const HW_PIPE = {
    HWP1: {
      'HWP1-2C': [225, 290], 'HWP1-3C': [300, 450], 'HWP1-37C': [375, 530], 'HWP1-4C': [450, 600],
      'HWP1-5C': [525, 720], 'HWP1-6C': [600, 770], 'HWP1-67C': [675, 900], 'HWP1-7C': [750, 920],
      'HWP1-8C': [825, 1100], 'HWP1-9C': [900, 1100], 'HWP1-10C': [1050, 1330], 'HWP1-12C': [1200, 1500],
      'HWP1-13C': [1350, 1650],
    },
    HWPL1: { 'HWPL1-3C': [300, 450], 'HWPL1-37C': [375, 530], 'HWPL1-4C': [450, 600] },
  };
  // same-DN Q-Seal envelope used for the pipe headwalls (DN1350: the TMR unit x 1.10)
  const HW_ENV = { 225: 'HWQS-37C', 300: 'HWQS-37C', 375: 'HWQS-37C', 450: 'HWQS-4C', 525: 'HWQS-5C', 600: 'HWQS-6C',
    675: 'HWQS-67C', 750: 'HWQS-7C', 825: 'HWQS-8C', 900: 'HWQS-9C', 1050: 'HWQS-10C', 1200: 'HWP1-12C-TMR', 1350: 'HWP1-12C-TMR' };
  const HW_SERIES = {
    qseal: { label: 'Q-Seal', codes: Object.keys(HW_QSEAL) },
    hwp1: { label: 'Pipe headwall, heavy duty (HWP1)', codes: Object.keys(HW_PIPE.HWP1) },
    hwpl1: { label: 'Pipe headwall, light duty (HWPL1)', codes: Object.keys(HW_PIPE.HWPL1) },
  };
  function headwallSpec(code) {
    const r5 = (x) => Math.round(x / 5) * 5;
    if (HW_QSEAL[code]) {
      const [dn, A, B, C, D, E, F, G, mass] = HW_QSEAL[code];
      return { code, series: 'qseal', qseal: true, dn, A, B, C, D, E, F, G, mass, indicative: false, envelope: null };
    }
    for (const [ser, tab] of Object.entries(HW_PIPE)) {
      if (!tab[code]) continue;
      const [dn, A] = tab[code], env = HW_ENV[dn], e = HW_QSEAL[env], s = dn === 1350 ? 1.1 : 1;
      const sc = (v) => (s === 1 ? v : r5(v * s));
      return { code, series: ser.toLowerCase(), qseal: false, dn, A, B: sc(e[2]), C: sc(e[3]), D: sc(e[4]), E: sc(e[5]), F: e[6], G: sc(e[7]),
        mass: null, indicative: true, envelope: env + (s === 1 ? '' : ' × 1.10') };
    }
    throw new Error('Unknown headwall code ' + code);
  }
  // wing splay: slab thickness F, square-cut toe, B measured over the outer toe corners
  function solveSplay(B, D, F, Lw) {
    let lo = 0, hi = Math.PI / 3;
    for (let i = 0; i < 100; i++) { const mid = (lo + hi) / 2; if (Lw * Math.tan(mid) + F * Math.cos(mid) < (B - D) / 2) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }

  // H: {code, seg, segPipe, stub (bool), stubLen, od, datum: 'invert'|'under'}
  // Origin: underside, back (pipe) face, pipe centreline. +X downstream, +Y left, +Z up.
  function buildHeadwall(H, wasm) {
    const B = new Builder();
    const live = [];
    const M = (prim) => { const m = toManifold(wasm, prim); live.push(m); return m; };
    const T = (m) => { live.push(m); return m; };
    const warnings = [];
    try {
      const sp = headwallSpec(H.code);
      const N = Math.max(16, (H.seg | 0) || 64);
      const r5 = (x) => Math.round(x / 5) * 5;
      const { A, C, D, E, F, G } = sp, Bw = sp.B;
      // scaled off the catalogue drawing (drawn to scale for HWQS-7C): back-wall leaves and
      // apron 0.92 F, 250 pour void, 90 of level wing top in front of the back wall
      const tw = r5(0.92 * F), ta = tw, voidW = 250, flat = 90;
      const Lb = sp.qseal ? 2 * tw + voidW : tw;
      const Lw = C - Lb;
      if (!(Lw > 200)) throw new Error('Headwall: back wall is deeper than the unit.');
      const th = solveSplay(Bw, D, F, Lw), s = Math.sin(th), c = Math.cos(th);
      const Wb = D + (2 * F) / c, Yti = D / 2 + Lw * Math.tan(th);
      // cut-out invert: 20 above the underside (Q-Seal drawing); 10 below the apron top (pipe headwalls)
      const z0 = sp.qseal ? 20 : ta - 10;
      if (z0 + A > E - 50) throw new Error('Headwall: cut-out does not fit under the top of the back wall.');
      const foot = [[0, -Wb / 2], [Lb, -Wb / 2], [C - F * s, -Bw / 2], [C, -Yti], [C, Yti], [C - F * s, Bw / 2], [Lb, Wb / 2], [0, Wb / 2]];
      const body = M(B.vprism(foot, 0, E));
      const xs = Lb + flat, k = (E - G) / (C - xs);
      const prof = [[-10, -10], [C + 50, -10], [C + 50, G - k * 50], [xs, E], [-10, E]];
      const top = M(B.prism([0, Bw, 0], [0, -2 * Bw, 0], [1, 0, 0], [0, 0, 1], prof));
      let solid = T(body.intersect(top));
      const cuts = [M(B.vprism([[Lb, -D / 2], [C, -Yti], [C + 100, -Yti], [C + 100, Yti], [C, Yti], [Lb, D / 2]], ta, E + 10))];
      // cut-out: facets circumscribe the catalogue diameter, flat on the invert
      const kf = 1 / Math.cos(Math.PI / N), rc = A / 2;
      cuts.push(M(B.cyl([-10, 0, z0 + rc], [Lb, 0, z0 + rc], rc * kf, N)));
      if (sp.qseal) cuts.push(M(B.box(tw, tw + voidW, -D / 2, D / 2, -10, E + 10)));
      solid = T(solid.subtract(T(wasm.Manifold.union(cuts))));
      if (solid.isEmpty()) throw new Error('The headwall solid came out empty.');
      const structure = processManifold(solid, B.planes);
      structure.genus = solid.genus();
      // pipe stub through the back wall, sitting on the cut-out invert
      const od = +H.od || RCP_OD[sp.dn] || sp.dn * 1.2;
      if (od > A) warnings.push(`Pipe OD ${Math.round(od)} is larger than the ${A} cut-out.`);
      if (od <= sp.dn) warnings.push('Pipe OD must be larger than the pipe size.');
      const zPI = z0 + (od - sp.dn) / 2;          // pipe internal invert
      const stubs = [];
      if (H.stub && +H.stubLen > 0 && od > sp.dn) {
        // same facet count as the cut-out, so the pipe sits inside it touching only the invert flat
        const kp = 1 / Math.cos(Math.PI / N), zc = z0 + od / 2;
        const x1 = -Math.max(50, +H.stubLen);
        const o = M(B.cyl([x1, 0, zc], [Lb, 0, zc], (od / 2) * kp, N));
        const i = M(B.cyl([x1 - 10, 0, zc], [Lb + 10, 0, zc], (sp.dn / 2) * kp, N));
        const st = processManifold(T(o.subtract(i)), B.planes);
        st.name = `DN${sp.dn} pipe`;
        stubs.push(st);
      }
      if (sp.indicative) warnings.push(`Indicative: Civilmart lists only the pipe size and cut-out for ${sp.code}. The body is the ${sp.envelope} envelope with a single back wall.`);
      if (sp.mass) {
        const calc = (structure.volume / 1e9) * 2500;
        if (Math.abs(calc - sp.mass) / sp.mass > 0.2) warnings.push(`Catalogue mass ${sp.mass} kg does not match these dimensions (${Math.round(calc)} kg at 2.5 t/m³) – check with Civilmart.`);
      }
      const inverts = [
        { name: 'Pipe invert', label: 'PIPE INVERT', pos: [0, 0, zPI] },
        { name: 'Cut-out invert', label: 'CUT-OUT INVERT', pos: [0, 0, z0] },
        { name: 'Apron top at toe', label: 'APRON TOP', pos: [C, 0, ta] },
      ];
      const originZ = H.datum === 'under' ? 0 : zPI;
      return { kind: 'headwall', structure, lintel: null, frame: null, grate: null, kerbs: [], stubs, inverts, warnings, originZ,
        spec: Object.assign({}, sp, { tw, ta, Lb, Lw, th, Wb, Yti, z0, zPI, od, voidW }) };
    } finally {
      for (const m of live) { try { m.delete(); } catch (e) { /* ignore */ } }
    }
  }


  // ------------------------------------------------ reinforced concrete pipes (Humes)
  // Humes Concrete Pipe Reference Manual: Table 3.1 (FJ), 4.2 (RRJ belled socket), 4.3 (RRJ in-wall).
  // DN: [[OD, [ID,kg] x classes 2,3,4,6,8,10 (0 = not supplied), A, G, H (belled socket)], ...] one entry per profile
  const RCP = {
    fj: { 300:[[362,[300,205,300,205,300,210,290,235,280,260,268,295]]], 375:[[445,[375,280,375,285,375,290,363,330,355,360,343,395]]], 450:[[534,[450,400,450,405,450,415,444,445,438,465,418,545]]], 525:[[616,[534,465,518,545,502,625,502,625,502,630,486,705]]], 600:[[698,[610,565,600,625,586,705,586,710,570,800,554,885]]], 675:[[781,[685,690,679,735,661,850,661,860,637,1005,615,1135]]], 750:[[864,[762,815,756,865,730,1045,730,1055,714,1170,682,1385]]], 825:[[946,[838,945,832,1000,806,1205,806,1215,782,1400,754,1605]]], 900:[[1029,[915,1090,903,1200,883,1370,883,1390,851,1655,795,2085]]], 1050:[[1194,[1066,1420,1054,1550,1026,1830,1026,1855,966,2430,926,2775]]], 1200:[[1359,[1219,1775,1207,1925,1179,2245,1171,2355,1109,3045,1059,3580]]], 1350:[[1524,[1372,2165,1360,2340,1332,2700,1292,3230,1242,3830,1202,4335]]], 1500:[[1676,[1524,2405,1504,2710,1468,3245,1424,3860,1374,4590,1324,5230]]], 1650:[[1842,[1676,2885,1656,3220,1620,3820,1576,4495,1516,5450,1476,6065]]], 1800:[[2006,[1828,3375,1808,3745,1772,4400,1718,5295,1668,6200,1628,6855]]], 1950:[[2198,[1994,4200,1982,4515,1944,5225,1904,5980,1834,7340,1794,8040]]], 2100:[[2388,[2160,5215,2136,5655,2110,6205,2050,7535,1990,8715,1960,9335]]], 2250:[[2530,[2250,8140,0,0,0,0,0,0,0,0,0,0]],[2550,[0,0,2250,8775,2250,9165,0,0,0,0,0,0]],[2718,[0,0,0,0,0,0,2250,14195,0,0,0,0]],[2742,[0,0,0,0,0,0,0,0,2250,15050,0,0]],[2850,[0,0,0,0,0,0,0,0,0,0,2250,18640]]], 2400:[[2718,[2438,8795,0,0,0,0,0,0,0,0,0,0]],[2742,[0,0,2438,9640,0,0,0,0,0,0,0,0]],[2768,[0,0,0,0,2438,10850,0,0,0,0,0,0]],[3060,[0,0,0,0,0,0,2438,20620,2438,20715,2438,20855]]], 2700:[[3030,[2700,11460,2700,11585,0,0,0,0,0,0,0,0]],[3060,[0,0,0,0,2700,13115,0,0,0,0,0,0]],[3410,[0,0,0,0,0,0,2700,21250,2700,21340,2700,21490]]], 3000:[[3410,[3060,13750,0,0,0,0,0,0,0,0,0,0]],[3460,[0,0,3060,15835,3060,16510,0,0,0,0,0,0]],[4010,[0,0,0,0,0,0,3060,32700,3060,32800,3060,32950]]], 3300:[[3900,[3300,21110,3300,21240,3300,21350,0,0,0,0,0,0]]], 3600:[[4240,[3600,24535,3600,24700,3600,24820,0,0,0,0,0,0]]] },
    bs: { 300:[[362,[300,220,300,220,300,240,288,250,280,280,268,310],451,76,89],[381,[304,280,304,280,304,280,304,285,298,305,284,340],470,114,114],[400,[300,370,300,375,300,375,300,375,300,380,300,380],508,114,114]], 375:[[445,[375,305,375,310,375,315,355,345,351,395,343,420],540,80,95],[457,[381,340,381,345,381,345,375,370,361,425,357,430],546,114,114],[496,[380,545,380,545,380,545,380,545,380,545,380,550],622,121,133]], 450:[[534,[450,435,450,440,450,450,438,480,438,500,418,580],622,114,114],[560,[450,605,450,610,450,615,450,615,450,615,444,640],694,147,116],[597,[457,800,457,805,457,805,457,805,457,810,457,810],749,133,190]], 525:[[616,[534,515,518,595,518,675,502,680,502,685,486,755],711,133,133],[636,[534,650,534,650,534,655,534,655,524,715,510,785],762,133,133],[666,[530,880,530,880,530,880,530,890,530,895,530,895],822,140,133]], 600:[[698,[610,625,598,685,598,765,586,770,570,860,554,945],797,133,133],[724,[610,815,610,820,610,820,610,830,600,895,578,1015],851,133,133],[762,[610,1130,610,1135,610,1135,610,1140,610,1145,610,1150],932,143,152]], 675:[[781,[685,760,673,805,673,920,653,930,645,1030,615,1205],886,133,133],[784,[680,845,680,855,680,860,670,930,648,1070,616,1255],915,176,133],[820,[680,1175,680,1180,680,1185,680,1190,680,1200,656,1350],988,196,146]], 750:[[864,[760,940,744,985,744,1170,728,1125,712,1290,680,1500],997,143,152],[860,[750,955,750,1000,750,1010,734,1125,710,1295,680,1485],996,196,118],[890,[762,1145,762,1150,762,1160,762,1170,738,1340,706,1560],1033,143,152],[914,[762,1380,762,1385,762,1390,762,1395,762,1405,762,1630],1084,143,152]], 825:[[946,[838,1050,818,1105,818,1305,798,1320,782,1500,748,1745],1064,146,146],[950,[830,1200,830,1210,830,1215,814,1350,782,1590,750,1825],1098,196,128],[978,[838,1410,838,1420,838,1425,838,1445,814,1635,785,1875],1149,171,149]], 900:[[1042,[910,1415,910,1425,910,1535,878,1555,862,1850,800,2335],1197,152,152],[1040,[900,1425,900,1435,900,1445,884,1595,852,1855,790,2335],1190,215,138],[1093,[915,2030,915,2035,915,2040,915,2055,915,2075,851,2600],1302,178,259]], 1050:[[1220,[1070,1895,1070,1910,1058,2115,1022,2250,990,2725,950,3075],1391,171,149],[1190,[1050,1790,1050,1800,1050,1820,1018,2140,960,2695,920,3035],1364,215,151],[1244,[1066,2335,1066,2345,1066,2355,1066,2380,1010,2930,966,3340],1454,178,259]], 1200:[[1372,[1220,2175,1220,2195,1200,2555,1156,2695,1120,3360,1070,3905],1543,171,149],[1350,[1200,2190,1200,2210,1194,2300,1160,2685,1090,3435,1040,3970],1540,215,165],[1420,[1200,3275,1200,3290,1200,3300,1200,3325,1160,3775,1110,4345],1670,210,215]], 1350:[[1524,[1370,2460,1370,2610,1330,2995,1294,3400,1240,4115,1200,4630],1695,171,149],[1514,[1350,2690,1350,2715,1344,2810,1268,3555,1230,4210,1190,4720],1710,230,170]], 1500:[[1714,[1524,3550,1524,3575,1504,3905,1460,4515,1404,5335,1354,5990],1937,194,292]], 1650:[[1866,[1676,3890,1676,3925,1636,4470,1596,5065,1546,6045,1486,6915],2089,194,292]], 1800:[[2032,[1828,4450,1828,4495,1788,5085,1744,5900,1668,7285,1608,8220],2267,194,203]] },
    iw: { 1200:[[1500,[1280,2985,1280,3005,1280,3025,1260,3285,1240,3545,1200,4015]]], 1950:[[2220,[1950,5515,1950,5540,1950,5580,1894,6715,1830,7850,1780,8760]]], 2100:[[2388,[2100,6340,2100,6370,2100,6415,2068,7265,2000,8585,1920,10055]]], 2250:[[2550,[2250,8795,2250,8880,0,0,2250,12120,0,0,0,0]],[2650,[0,0,0,0,2250,11925,0,0,0,0,0,0]],[2742,[0,0,0,0,0,0,0,0,2250,15050,0,0]],[2850,[0,0,0,0,0,0,0,0,0,0,2250,18640]]], 2400:[[2742,[2438,9575,2438,9660,0,0,0,0,0,0,0,0]],[2768,[0,0,0,0,2438,10895,0,0,0,0,0,0]],[3060,[0,0,0,0,0,0,2438,20620,2438,20715,2438,20855]]], 2700:[[3030,[2700,11505,2700,11590,0,0,0,0,0,0,0,0]],[3060,[0,0,0,0,2700,13175,0,0,0,0,0,0]],[3410,[0,0,0,0,0,0,2700,21250,2700,21340,2700,21490]]], 3000:[[3410,[3060,13795,3060,15875,0,0,0,0,0,0,0,0]],[3460,[0,0,0,0,3060,16585,0,0,0,0,0,0]],[4010,[0,0,0,0,0,0,3060,32700,3060,32800,3060,32950]]], 3300:[[3900,[3300,21110,3300,21240,3300,21350,0,0,0,0,0,0]]], 3600:[[4130,[3600,20165,3600,20220,3600,20320,0,0,0,0,0,0]]] },
  };
  const RCP_CLASSES = [2, 3, 4, 6, 8, 10];
  const RCP_RESTRICTED = { fj: [2250, 2400, 2700, 3000], bs: [], iw: [] };
  const RCP_IW_244 = [1200, 1950, 2100, 3300, 3600];
  // Table 2.1 test loads kN/m: crack, ultimate for classes 2,3,4,6,8,10 (0 = n/a)
  const RCP_TEST = { 300:[15,23,23,34,30,45,45,56,60,75,75,94], 375:[17,26,26,39,34,51,51,64,68,85,85,106], 450:[20,30,30,45,40,60,60,75,80,100,100,125], 525:[23,35,35,52,46,69,69,86,92,115,115,144], 600:[26,39,39,59,52,78,78,98,104,130,130,163], 675:[29,44,44,66,58,87,87,109,116,145,145,182], 750:[32,48,48,72,64,96,96,120,128,160,160,200], 825:[35,52,52,78,69,104,104,130,138,173,173,217], 900:[37,56,56,84,74,111,111,139,148,185,185,231], 1050:[42,63,63,95,84,126,126,158,168,210,210,263], 1200:[46,69,69,104,92,138,138,173,184,230,230,288], 1350:[50,75,75,113,100,150,150,188,200,250,250,313], 1500:[54,81,81,122,108,162,162,203,216,270,270,338], 1650:[58,87,87,131,116,174,174,218,232,290,290,363], 1800:[62,93,93,139,124,186,186,233,248,310,310,388], 1950:[66,99,99,149,132,198,198,248,264,330,330,413], 2100:[70,105,105,158,140,210,210,263,280,350,350,438], 2250:[74,111,111,167,148,222,222,278,296,370,370,463], 2400:[78,117,117,176,156,234,234,293,312,390,390,488], 2700:[86,129,129,194,172,258,258,323,344,430,430,538], 3000:[94,141,141,212,188,282,282,353,376,470,470,588], 3300:[102,153,153,230,204,306,0,0,0,0,0,0], 3600:[110,165,165,248,220,330,0,0,0,0,0,0] };
  // Table 4.1 RRJ drainage max joint deflection: [CL deviation per pipe mm, angle deg, min CL radius m]
  const RCP_DEFL = { 300:[81,1.9,70], 375:[81,1.9,70], 450:[55,1.3,105], 525:[43,1.0,135], 600:[38,0.9,155], 675:[34,0.8,170], 750:[26,0.6,230], 825:[21,0.5,275], 900:[34,0.8,170], 1050:[26,0.6,230], 1200:[21,0.5,275], 1350:[21,0.5,275], 1500:[26,0.6,230], 1650:[21,0.5,275], 1800:[68,1.6,85], 1950:[26,0.6,230], 2100:[34,0.8,170] };
  // Table 9.2a laying gaps [nominal, max] mm; Table 9.3 indicative jointing load kg
  const RCP_GAP = { 300:[3,10], 375:[5,12], 450:[5,12], 525:[5,12], 600:[5,12], 675:[5,12], 750:[8,12], 825:[8,10], 900:[8,15], 1050:[10,15], 1200:[10,20], 1350:[10,15], 1500:[10,18], 1650:[10,18], 1800:[10,55], 1950:[10,25], 2100:[10,33], 2250:[10,36], 2400:[10,37], 2700:[15,44], 3000:[15,48] };
  const RCP_JLOAD = { 300: '110-140', 375: '150-170', 450: '180-250', 525: '250-290', 600: '300-380', 675: '320-400', 750: '420-470', 825: '500-590', 900: '570-660', 1050: '700-770', 1200: '810-850', 1350: '900-980', 1500: '1000-1200', 1650: '1200-1350', 1800: '1600-1700', 1950: '1600-1800', 2100: '1700-1850' };
  const PIPE_TYPES = {
    fj: { label: 'Flush joint (FJ)', short: 'FJ', table: '3.1', len: 2440 },
    bs: { label: 'RRJ belled socket', short: 'RRJ', table: '4.2', len: 2440 },
    iw: { label: 'RRJ in-wall (skid)', short: 'RRJ-IW', table: '4.3', len: 3000 },
  };
  const ci = (cls) => RCP_CLASSES.indexOf(+cls);
  const hasCls = (p, cls) => ci(cls) >= 0 && p[1][2 * ci(cls)] > 0;
  function pipeClasses(type) {
    const T = RCP[type] || {};
    return RCP_CLASSES.filter((c) => Object.values(T).some((ps) => ps.some((p) => hasCls(p, c))));
  }
  function pipeSizes(type, cls) {
    const T = RCP[type] || {};
    return Object.keys(T).map(Number).filter((dn) => T[dn].some((p) => hasCls(p, cls))).sort((a, b) => a - b);
  }
  // profiles of one DN that are made in this class: [{i (index in the table row), od, A, G, H}]
  function pipeProfiles(type, cls, dn) {
    const ps = (RCP[type] || {})[dn] || [];
    return ps.map((p, i) => ({ i, od: p[0], A: p[2], G: p[3], H: p[4] })).filter((q) => hasCls(ps[q.i], cls));
  }
  // Q: {type, cls, dn, prof}. Falls back to the first profile made in that class.
  function pipeSpec(Q) {
    const type = PIPE_TYPES[Q.type] ? Q.type : 'bs';
    const cls = +Q.cls, dn = +Q.dn;
    const profs = pipeProfiles(type, cls, dn);
    if (!profs.length) throw new Error(`DN${dn} class ${cls} is not in Humes Table ${PIPE_TYPES[type].table}.`);
    const pr = profs.find((q) => q.i === +Q.prof) || profs[0];
    const row = RCP[type][dn][pr.i], k = ci(cls);
    const id = row[1][2 * k], kg = row[1][2 * k + 1], od = row[0];
    const tl = RCP_TEST[dn] || null;
    const len = type === 'iw' && !RCP_IW_244.includes(dn) ? 3000 : 2440;
    const notes = [];
    if (RCP_RESTRICTED[type].includes(dn)) notes.push(`DN${dn}: restricted availability – check with Humes (Table ${PIPE_TYPES[type].table}).`);
    if (type === 'bs' && dn === 375 && pr.i === 2 && cls === 6) notes.push('Table 4.2 prints ID 308 for this pipe – read as 380 (same mass as the other classes).');
    if (type === 'bs' && dn === 675 && pr.i === 2 && cls === 4) notes.push('Table 4.2 prints ID 6,800 for this pipe – read as 680.');
    if (type === 'iw' && dn >= 2400 && dn <= 3000 && cls >= 6) notes.push('These class 6–10 masses equal the 2.44 m flush joint pipes – confirm the length with Humes.');
    if (type === 'iw' && dn >= 2250 && dn <= 3000) notes.push('DN2250 and over: OD varies with class (one table row per OD).');
    return {
      type, cls, dn, prof: pr.i, nprof: profs.length, profIndex: profs.indexOf(pr), id, od, kg, t: (od - id) / 2,
      A: pr.A || null, G: pr.G || null, H: pr.H || null, len, table: PIPE_TYPES[type].table, label: PIPE_TYPES[type].label, short: PIPE_TYPES[type].short,
      test: tl ? [tl[2 * k], tl[2 * k + 1]] : null, defl: type !== 'fj' ? RCP_DEFL[dn] || null : null,
      gap: type !== 'fj' ? RCP_GAP[dn] || null : null, jload: type !== 'fj' ? RCP_JLOAD[dn] || null : null,
      restricted: RCP_RESTRICTED[type].includes(dn), notes,
    };
  }

  // Half-section profiles [x, r] (closed, r > 0) in pipe coordinates: x along the axis (downstream),
  // x = 0 at the socket shoulder (RRJ) or the upstream joint line (FJ), r from the axis.
  // Socket upstream, spigot downstream. Barrel ID / OD and A, G, H are table values; the joint details
  // are proportioned on the wall thickness t from the manual's profile figures (indicative).
  function pipeSections(sp, Le) {
    const ri = sp.id / 2, ro = sp.od / 2, t = sp.t;
    const out = { body: null, ring: null, band: null, x0: 0, x1: 0, joint: 0 };
    const ringSec = (xa, xb, rb, rt) => ({ x: (xa + xb) / 2, r: (rb + rt) / 2, w: xb - xa, d: rt - rb });
    if (sp.type === 'fj') {
      // Fig 3.0: upstream end – outer lip with a sloped underside; downstream end – inner nose
      const nose = 0.47 * t;
      out.body = [[0, ro], [0, ri + 0.60 * t], [0.69 * t, ri + 0.26 * t], [0.58 * t, ri], [Le + nose, ri], [Le + nose, ri + 0.32 * t],
        [Le, ri + 0.56 * t], [Le, ro]];
      out.x0 = 0; out.x1 = Le + nose; out.joint = Le;
      // external band, shown in its installed position centred over the downstream joint
      const w = Math.max(150, Math.round((1.9 * t) / 10) * 10), bt = Math.max(5, Math.round(0.03 * t));
      out.bandSec = { x0: Le - w / 2, x1: Le + w / 2, r0: ro, r1: ro + bt, w, bt };
    } else if (sp.type === 'bs') {
      // Fig 4.1 / 4.4: bell OD A over the straight length G (= socket depth to the shoulder), taper H to the barrel
      const G = sp.G, H = sp.H, A2 = sp.A / 2;
      const c = 0.04 * t + 1, Rb = ro + c, Rs2 = ro - 0.15 * t, Rr = ro - 0.18 * t, Rn = ro - 0.25 * t, ch = 0.12 * t;
      if (!(A2 - Rb > 5)) throw new Error('Socket OD A is too small for this pipe OD.');
      out.body = [[-G, A2], [0, A2], [H, ro], [Le - 0.62 * G, ro], [Le - 0.62 * G, Rr], [Le - 0.35 * G, Rr], [Le - 0.30 * G, Rn], [Le, Rn], [Le, ri],
        [0, ri], [0, Rs2], [-0.25 * G, Rs2], [-0.45 * G, Rb], [-G + ch, Rb], [-G, Rb + ch]];
      out.x0 = -G; out.x1 = Le; out.joint = Le;
      const d = Rb - Rr;     // ring fills the gap between the spigot seat and the socket bore, against the spigot step
      out.ringSec = ringSec(Le - 0.62 * G, Le - 0.62 * G + Math.min(d, 0.15 * G), Rr, Rr + d);
      out.socket = { depth: G, bore: 2 * Rb };
    } else {
      // Fig 4.2 / 4.5: constant OD; socket recessed into the inside of the wall, spigot stepped down on the outside
      const Ds = Math.max(100, Math.round(t)), h = (f) => ri + f * t;
      out.body = [[-Ds, ro], [Le - Ds, ro], [Le - Ds, h(0.52)], [Le - 0.88 * Ds, h(0.46)], [Le - 0.55 * Ds, h(0.46)], [Le - 0.55 * Ds, h(0.36)],
        [Le - 0.04 * Ds, h(0.36)], [Le, h(0.32)], [Le, ri], [0, ri], [0, h(0.40)], [-0.08 * Ds, h(0.40)], [-0.15 * Ds, h(0.50)], [-0.85 * Ds, h(0.50)], [-Ds, h(0.56)]];
      out.x0 = -Ds; out.x1 = Le; out.joint = Le;
      const d = 0.14 * t;
      out.ringSec = ringSec(Le - 0.55 * Ds, Le - 0.55 * Ds + d, h(0.36), h(0.50));
      out.socket = { depth: Ds, bore: 2 * h(0.50) };
    }
    return out;
  }

  // Revolve a closed [x, r] polygon about the X axis (axis at height zAxis) into planar facets: N-gon
  // sections circumscribing each radius with a flat at the bottom, so inverts and undersides are exact.
  // Then tilt the whole thing about Y through the origin by the grade (falling towards +X).
  function revolve(B, prof, N, zAxis, ca, sa) {
    const kf = 1 / Math.cos(Math.PI / N), n = prof.length;
    const verts = [];
    for (const [x, r] of prof) for (let k = 0; k < N; k++) {
      const a = -Math.PI / 2 + Math.PI / N + (2 * Math.PI * k) / N;
      const y = kf * r * Math.cos(a), z = zAxis + kf * r * Math.sin(a);
      verts.push([x * ca + z * sa, y, -x * sa + z * ca]);
    }
    const id = (i, k) => i * N + (k % N);
    let faces = [];
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; for (let k = 0; k < N; k++) faces.push([id(i, k), id(j, k), id(j, k + 1), id(i, k + 1)]); }
    // orient outward (signed volume)
    let vol = 0;
    for (const f of faces) for (let q = 1; q + 1 < f.length; q++) vol += dot(verts[f[0]], cross(verts[f[q]], verts[f[q + 1]]));
    if (vol < 0) faces = faces.map((f) => f.slice().reverse());
    return { prim: B.poly(verts, faces), verts };
  }
  // closed polygon for a ring of rectangular-ish section with rounded ends (12-gon, flats top and bottom)
  function ringPoly(s) {
    const M = 12, R = (s.d / 2) / Math.cos(Math.PI / M), out = [];
    for (let k = 0; k < M; k++) { const a = -Math.PI / 2 + Math.PI / M + (2 * Math.PI * k) / M; out.push([s.x + (s.w / s.d) * R * Math.cos(a), s.r + R * Math.sin(a)]); }
    return out;
  }

  // Q: {type, cls, dn, prof, len (effective length, null = table), ring, band, grade (%), seg}
  // Origin: internal invert at the socket shoulder (RRJ) or the upstream joint line (FJ).
  // +X downstream along the pipe, +Y left, +Z up.
  function buildPipe(Q, wasm) {
    const B = new Builder();
    const live = [];
    const T = (m) => { live.push(m); return m; };
    try {
      const sp = pipeSpec(Q);
      const N = Math.max(16, (Q.seg | 0) || 64);
      const Le = +Q.len > 0 ? +Q.len : sp.len;
      if (Le < 4 * sp.t + 200) throw new Error('Pipe length is too short for the joint.');
      const g = (+Q.grade || 0) / 100, al = Math.atan(g), ca = Math.cos(al), sa = Math.sin(al);
      const S = pipeSections(sp, Le);
      const zA = sp.id / 2;
      const solid = (prof) => {
        const { prim, verts } = revolve(B, prof, N, zA, ca, sa);
        const m = T(toManifold(wasm, prim));
        if (m.isEmpty() || (m.status && m.status() !== 'NoError' && m.status() !== 0)) throw new Error('The pipe solid could not be built – nudge a dimension.');
        return processManifold(m, B.planes, verts);
      };
      const structure = solid(S.body);
      structure.genus = 1;
      const stubs = [];
      const warnings = [...sp.notes];
      if (Q.ring && S.ringSec) { const r = solid(ringPoly(S.ringSec)); r.name = 'Rubber ring'; stubs.push(r); }
      if (Q.band && S.bandSec) {
        const b = S.bandSec;
        const e = solid([[b.x0, b.r0], [b.x1, b.r0], [b.x1, b.r1], [b.x0, b.r1]]); e.name = 'External band'; stubs.push(e);
      }
      // table mass is per nominal length: compare pro rata
      const calc = (structure.volume / 1e9) * 2600, kgL = sp.kg * (Le / sp.len);
      if (sp.kg && Math.abs(calc - kgL) / kgL > 0.2) warnings.push(`Table mass ${sp.kg} kg${Le !== sp.len ? ` (${Math.round(kgL)} kg pro rata)` : ''} differs from the modelled ${Math.round(calc)} kg at 2.6 t/m³ – the table length or ID may differ.`);
      const P = (x, z) => [x * ca + z * sa, 0, -x * sa + z * ca];
      const gap = sp.gap ? sp.gap[0] : 0;
      const inverts = [
        { name: sp.type === 'fj' ? 'Invert, upstream joint' : 'Invert at socket', label: 'INVERT US', pos: P(0, 0) },
        { name: sp.type === 'fj' ? 'Invert, downstream joint' : 'Invert at spigot end', label: 'INVERT DS', pos: P(Le, 0) },
        { name: 'Obvert at socket', label: 'OBVERT US', pos: P(0, sp.id) },
        { name: 'Next pipe insertion', label: 'NEXT PIPE', pos: P(Le + gap, 0) },
      ];
      return { kind: 'pipe', structure, lintel: null, frame: null, grate: null, kerbs: [], stubs, inverts, warnings, originZ: 0,
        spec: Object.assign({}, sp, { Le, overall: S.x1 - S.x0, x0: S.x0, x1: S.x1, grade: g, socket: S.socket || null, band: S.bandSec || null, ring: S.ringSec || null, gapNom: gap, N }) };
    } finally {
      for (const m of live) { try { m.delete(); } catch (e) { /* ignore */ } }
    }
  }

  // --------------------------------------- mesh -> exact planar polygons
  // exact: optional double-precision vertex list of a mesh that went into manifold
  // without booleans; float32 positions are mapped back onto it.
  function processManifold(man, planes, exact) {
    const mesh = man.getMesh();
    const np = mesh.numProp;
    const nv = mesh.vertProperties.length / np;
    const V = new Float64Array(nv * 3);
    for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) V[i * 3 + k] = mesh.vertProperties[i * np + k];
    if (exact) {
      const F = Math.fround, map = new Map();
      for (const p of exact) map.set(F(p[0]) + ',' + F(p[1]) + ',' + F(p[2]), p);
      for (let i = 0; i < nv; i++) {
        const p = map.get(V[i * 3] + ',' + V[i * 3 + 1] + ',' + V[i * 3 + 2]);
        if (p) { V[i * 3] = p[0]; V[i * 3 + 1] = p[1]; V[i * 3 + 2] = p[2]; }
      }
    }
    let TV = Uint32Array.from(mesh.triVerts);
    const FID = Uint32Array.from(mesh.faceID);
    let nt = TV.length / 3;
    if (typeof mesh.delete === 'function') mesh.delete();

    // canonical geometric planes (orientation-free)
    const canonMap = new Map(), canon = [];
    const cidOfFace = new Map();
    const getCid = (fid) => {
      if (cidOfFace.has(fid)) return cidOfFace.get(fid);
      let [a, b, c, d] = planes[fid];
      // canonical sign
      const s = Math.abs(a) > 1e-9 ? Math.sign(a) : Math.abs(b) > 1e-9 ? Math.sign(b) : Math.sign(c);
      a *= s; b *= s; c *= s; d *= s;
      const key = `${Math.round(a * 1e8)},${Math.round(b * 1e8)},${Math.round(c * 1e8)},${Math.round(d * 1e4)}`;
      let cid = canonMap.get(key);
      if (cid === undefined) { cid = canon.length; canon.push([a, b, c, d]); canonMap.set(key, cid); }
      cidOfFace.set(fid, cid);
      return cid;
    };
    let triC = new Int32Array(nt);
    for (let t = 0; t < nt; t++) triC[t] = getCid(FID[t]);

    // incident planes per vertex
    const vplanes = Array.from({ length: nv }, () => []);
    for (let t = 0; t < nt; t++) {
      const c = triC[t];
      for (let k = 0; k < 3; k++) { const vp = vplanes[TV[t * 3 + k]]; if (!vp.includes(c)) vp.push(c); }
    }
    // snap every vertex onto its planes (double precision)
    let maxMove = 0;
    for (let i = 0; i < nv; i++) {
      const p = [V[i * 3], V[i * 3 + 1], V[i * 3 + 2]];
      const q = snapPoint(p, vplanes[i].map((c) => canon[c]));
      const mv = len(sub(p, q));
      if (mv > maxMove) maxMove = mv;
      if (mv < 0.05) { V[i * 3] = q[0]; V[i * 3 + 1] = q[1]; V[i * 3 + 2] = q[2]; }
    }

    // weld vertices that snapped onto the same point (edge collapse) and
    // drop the triangles that became degenerate
    const par = new Int32Array(nv); for (let i = 0; i < nv; i++) par[i] = i;
    const find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    let welded = 0;
    for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
      const a = TV[t * 3 + k], b = TV[t * 3 + (k + 1) % 3];
      const d = Math.hypot(V[a * 3] - V[b * 3], V[a * 3 + 1] - V[b * 3 + 1], V[a * 3 + 2] - V[b * 3 + 2]);
      // 2e-4 mm: far below any real feature, and above float32 noise on long oblique edges
      // (ACIS resabs is 1e-6 drawing units, i.e. 1e-3 mm in a metre drawing)
      if (d < 2e-4) { const ra = find(a), rb = find(b); if (ra !== rb) { par[rb] = ra; welded++; } }
    }
    if (welded) {
      // merged vertices sit on the planes of all their members
      const grp = new Map();
      for (let i = 0; i < nv; i++) { const r = find(i); if (r !== i) { if (!grp.has(r)) grp.set(r, new Set(vplanes[r])); for (const c of vplanes[i]) grp.get(r).add(c); } }
      for (const [r, cs] of grp) {
        const q = snapPoint([V[r * 3], V[r * 3 + 1], V[r * 3 + 2]], [...cs].map((c) => canon[c]));
        if (len(sub(q, [V[r * 3], V[r * 3 + 1], V[r * 3 + 2]])) < 1e-3) { V[r * 3] = q[0]; V[r * 3 + 1] = q[1]; V[r * 3 + 2] = q[2]; }
        vplanes[r] = [...cs];
      }
      const keepT = [], keepC = [];
      for (let t = 0; t < nt; t++) {
        const a = find(TV[t * 3]), b = find(TV[t * 3 + 1]), c = find(TV[t * 3 + 2]);
        if (a === b || b === c || c === a) continue;
        keepT.push(a, b, c); keepC.push(triC[t]);
      }
      TV = Uint32Array.from(keepT); triC = Int32Array.from(keepC); nt = keepC.length;
    }

    // orientation-aware region keys (degenerate slivers inherit from neighbours)
    const regKey = new Int32Array(nt).fill(-1);
    for (let t = 0; t < nt; t++) {
      const a = TV[t * 3], b = TV[t * 3 + 1], c = TV[t * 3 + 2];
      const pa = [V[a * 3], V[a * 3 + 1], V[a * 3 + 2]], pb = [V[b * 3], V[b * 3 + 1], V[b * 3 + 2]], pc = [V[c * 3], V[c * 3 + 1], V[c * 3 + 2]];
      const n = cross(sub(pb, pa), sub(pc, pa));
      const cn = canon[triC[t]];
      const s = dot(n, cn);
      if (Math.abs(s) > 1e-6) regKey[t] = triC[t] * 2 + (s > 0 ? 0 : 1);
    }

    // directed edge -> triangle
    const ekey = (a, b) => a * nv + b;
    const edgeTri = new Map();
    for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) edgeTri.set(ekey(TV[t * 3 + k], TV[t * 3 + (k + 1) % 3]), t);
    for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
      const key = ekey(TV[t * 3 + k], TV[t * 3 + (k + 1) % 3]);
      if (edgeTri.get(key) !== t) throw new Error('Degenerate geometry (non-manifold edge) \u2013 nudge a dimension slightly');
    }
    const opp = (a, b) => { const o = edgeTri.get(ekey(b, a)); if (o === undefined) throw new Error('Degenerate geometry (open edge) \u2013 nudge a dimension slightly'); return o; };
    for (let pass = 0, todo = 1; todo && pass < 20; pass++) {
      todo = 0;
      for (let t = 0; t < nt; t++) {
        if (regKey[t] >= 0) continue;
        for (let k = 0; k < 3; k++) {
          const o = opp(TV[t * 3 + k], TV[t * 3 + (k + 1) % 3]);
          if (regKey[o] >= 0 && (regKey[o] >> 1) === triC[t]) { regKey[t] = regKey[o]; break; }
        }
        if (regKey[t] < 0) todo++;
      }
    }
    for (let t = 0; t < nt; t++) if (regKey[t] < 0) regKey[t] = triC[t] * 2;

    // connected coplanar components (for faces that may contain holes)
    const comp = new Int32Array(nt).fill(-1);
    const comps = [];
    for (let s = 0; s < nt; s++) {
      if (comp[s] >= 0) continue;
      const id = comps.length, mem = [s], q = [s];
      comp[s] = id;
      while (q.length) {
        const t = q.pop();
        for (let k = 0; k < 3; k++) {
          const o = opp(TV[t * 3 + k], TV[t * 3 + (k + 1) % 3]);
          if (comp[o] < 0 && regKey[o] === regKey[s]) { comp[o] = id; mem.push(o); q.push(o); }
        }
      }
      comps.push(mem);
    }
    const P3 = (i) => [V[i * 3], V[i * 3 + 1], V[i * 3 + 2]];
    const mlFaces = new Array(comps.length).fill(null);
    comps.forEach((mem, id) => {
      const nxt = new Map();
      for (const t of mem) for (let k = 0; k < 3; k++) {
        const u = TV[t * 3 + k], w = TV[t * 3 + (k + 1) % 3];
        if (comp[opp(u, w)] !== id) { if (nxt.has(u)) return; nxt.set(u, w); }
      }
      const seen = new Set(), loops = [];
      for (const st of nxt.keys()) {
        if (seen.has(st)) continue;
        const loop = [st]; seen.add(st);
        let v = nxt.get(st), g = 0;
        while (v !== st) { if (seen.has(v) || ++g > 1e6) return; loop.push(v); seen.add(v); v = nxt.get(v); }
        loops.push(loop);
      }
      const cn = canon[triC[mem[0]]], sg = regKey[mem[0]] % 2 === 0 ? 1 : -1;
      const n = [cn[0] * sg, cn[1] * sg, cn[2] * sg];
      const area = (lp) => { let a = [0, 0, 0]; for (let k = 0; k < lp.length; k++) a = add(a, cross(P3(lp[k]), P3(lp[(k + 1) % lp.length]))); return dot(a, n) / 2; };
      const ar = loops.map(area);
      const outer = ar.map((a, i) => (a > 0 ? i : -1)).filter((i) => i >= 0);
      if (outer.length !== 1 || loops.some((l) => l.length < 3)) return;
      const o = outer[0];
      mlFaces[id] = { loops: [loops[o], ...loops.filter((_, i) => i !== o)], n: [n[0], n[1], n[2], cn[3] * sg] };
    });

    // grow disk-shaped coplanar regions
    const reg = new Int32Array(nt).fill(-1);
    const regComp = [];
    const polys = [], pnorm = [];
    for (let s = 0; s < nt; s++) {
      if (reg[s] >= 0) continue;
      const rid = polys.length;
      reg[s] = rid; regComp.push(comp[s]);
      const members = [s];
      const vset = new Set([TV[s * 3], TV[s * 3 + 1], TV[s * 3 + 2]]);
      const queue = [s];
      while (queue.length) {
        const t = queue.shift();
        for (let k = 0; k < 3; k++) {
          const u = TV[t * 3 + k], w = TV[t * 3 + (k + 1) % 3];
          const o = opp(u, w);
          if (reg[o] >= 0 || regKey[o] !== regKey[s]) continue;
          // how many of o's edges touch the region, and its free vertex
          let shared = 0, free = -1;
          for (let j = 0; j < 3; j++) {
            const x = TV[o * 3 + j], y = TV[o * 3 + (j + 1) % 3];
            if (reg[opp(x, y)] === rid) shared++;
          }
          if (shared === 1) {
            for (let j = 0; j < 3; j++) {
              const x = TV[o * 3 + j], y = TV[o * 3 + (j + 1) % 3];
              if (reg[opp(x, y)] === rid) { free = TV[o * 3 + (j + 2) % 3]; break; }
            }
            if (vset.has(free)) continue; // would pinch / make a hole
          }
          reg[o] = rid; members.push(o); queue.push(o);
          for (let j = 0; j < 3; j++) vset.add(TV[o * 3 + j]);
        }
      }
      // boundary loop
      const nxt = new Map();
      for (const t of members) for (let k = 0; k < 3; k++) {
        const u = TV[t * 3 + k], w = TV[t * 3 + (k + 1) % 3];
        if (reg[opp(u, w)] !== rid) {
          if (nxt.has(u)) throw new Error('Region boundary is not simple');
          nxt.set(u, w);
        }
      }
      const start = nxt.keys().next().value;
      const loop = [start];
      let v = nxt.get(start), guard = 0;
      while (v !== start) { loop.push(v); v = nxt.get(v); if (++guard > 1e6) throw new Error('Loop walk failed'); }
      if (loop.length !== nxt.size) throw new Error('Region has more than one boundary');
      polys.push(loop);
      const cn = canon[triC[s]];
      const sgn = regKey[s] % 2 === 0 ? 1 : -1;
      pnorm.push([cn[0] * sgn, cn[1] * sgn, cn[2] * sgn, cn[3] * sgn]);
    }
    // faces: one per coplanar component (holes as inner loops) where possible
    const faces = [];
    mlFaces.forEach((f) => { if (f) faces.push(f); });
    polys.forEach((loop, rid) => { if (!mlFaces[regComp[rid]]) faces.push({ loops: [loop], n: pnorm[rid] }); });
    let vol = 0;
    for (let t = 0; t < nt; t++) vol += dot(P3(TV[t * 3]), cross(P3(TV[t * 3 + 1]), P3(TV[t * 3 + 2]))) / 6;
    return { V, TV, triC, nt, nv, polys, pnorm, faces, maxMove, volume: vol };
  }

  // Nearest point to p lying on all given planes (planes meet consistently).
  function snapPoint(p, pls) {
    const k = pls.length;
    if (k === 0) return p;
    if (k === 1) { const [a, b, c, d] = pls[0]; const s = d - (a * p[0] + b * p[1] + c * p[2]); return [p[0] + a * s, p[1] + b * s, p[2] + c * s]; }
    // pick the most independent pair
    let bi = 0, bj = 1, best = -1;
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) {
      const cr = len(cross(pls[i], pls[j]));
      if (cr > best) { best = cr; bi = i; bj = j; }
    }
    if (best < 1e-9) return snapPoint(p, [pls[0]]);
    let bl = -1, bd = 0;
    const nij = cross(pls[bi], pls[bj]);
    for (let l = 0; l < k; l++) { if (l === bi || l === bj) continue; const d = Math.abs(dot(nij, pls[l])); if (d > bd) { bd = d; bl = l; } }
    if (bl >= 0 && bd > 1e-4) {
      return solve3(pls[bi], pls[bj], pls[bl]);
    }
    // two planes: closest point on their intersection line
    const n1 = pls[bi], n2 = pls[bj];
    const c = dot(n1, n2);
    const r1 = n1[3] - dot(n1, p), r2 = n2[3] - dot(n2, p);
    const det = 1 - c * c;
    const a = (r1 - c * r2) / det, b = (r2 - c * r1) / det;
    return [p[0] + a * n1[0] + b * n2[0], p[1] + a * n1[1] + b * n2[1], p[2] + a * n1[2] + b * n2[2]];
  }
  function solve3(p1, p2, p3) {
    const n23 = cross(p2, p3), n31 = cross(p3, p1), n12 = cross(p1, p2);
    const det = dot(p1, n23);
    return scl(add(add(scl(n23, p1[3]), scl(n31, p2[3])), scl(n12, p3[3])), 1 / det);
  }

  // ------------------------------------------------------ ACIS SAT writer
  function fmt(v) {
    if (!isFinite(v)) throw new Error('Non-finite number in SAT');
    if (v === 0) return '0.0';
    if (Number.isInteger(v) && Math.abs(v) < 1e15) return v.toFixed(1);
    return String(v);
  }
  function satDate(d) {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const mons = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const p2 = (n) => String(n).padStart(2, '0');
    return `${days[d.getDay()]} ${mons[d.getMonth()]} ${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())} ${d.getFullYear()}`;
  }

  // solid: processed solid; xf(p) maps a model point (mm) to output coords.
  // multiLoop: write faces with holes as one face with inner loops; otherwise
  // every face is a single loop (holes split into several coplanar faces).
  function toSAT(solid, xf, xfn, multiLoop = true) {
    const { V } = solid;
    const src = multiLoop ? solid.faces : solid.polys.map((loop, i) => ({ loops: [loop], n: solid.pnorm[i] }));
    const P = (i) => xf([V[i * 3], V[i * 3 + 1], V[i * 3 + 2]]);
    const nf = src.length;
    let idx = 3;
    const faces = src.map((sf, fi) => {
      const f = { fi, sf, face: idx++, surf: idx++, loops: [] };
      for (const loop of sf.loops) {
        const L = { loop, lp: idx++, co: [] };
        for (let k = 0; k < loop.length; k++) L.co.push(idx++);
        f.loops.push(L);
      }
      return f;
    });
    // edges
    const edges = new Map();
    const coInfo = [];
    for (const f of faces) for (const L of f.loops) {
      const m = L.loop.length;
      for (let k = 0; k < m; k++) {
        const a = L.loop[k], b = L.loop[(k + 1) % m];
        const lo = Math.min(a, b), hi = Math.max(a, b);
        const key = lo + ',' + hi;
        let e = edges.get(key);
        if (!e) { e = { lo, hi, co: [] }; edges.set(key, e); }
        e.co.push(L.co[k]);
        coInfo[L.co[k]] = { next: L.co[(k + 1) % m], prev: L.co[(k - 1 + m) % m], e, sense: a === lo ? 'forward' : 'reversed', loop: L.lp };
      }
    }
    for (const e of edges.values()) {
      if (e.co.length !== 2) throw new Error('Edge used by ' + e.co.length + ' faces');
      e.idx = idx++; e.curve = idx++;
    }
    const verts = new Map();
    for (const e of edges.values()) for (const vi of [e.lo, e.hi]) {
      if (!verts.has(vi)) verts.set(vi, { idx: 0, pt: 0, edge: e.idx });
    }
    for (const v of verts.values()) { v.idx = idx++; v.pt = idx++; }
    const total = idx;
    const rec = new Array(total);
    rec[0] = 'body $-1 -1 $-1 $1 $-1 $-1 #';
    rec[1] = 'lump $-1 -1 $-1 $-1 $2 $0 #';
    rec[2] = `shell $-1 -1 $-1 $-1 $-1 $${faces.length ? faces[0].face : -1} $-1 $1 #`;
    for (let i = 0; i < nf; i++) {
      const f = faces[i];
      const nextFace = i + 1 < nf ? faces[i + 1].face : -1;
      rec[f.face] = `face $-1 -1 $-1 $${nextFace} $${f.loops[0].lp} $2 $-1 $${f.surf} forward single #`;
      f.loops.forEach((L, li) => {
        const nextLoop = li + 1 < f.loops.length ? f.loops[li + 1].lp : -1;
        rec[L.lp] = `loop $-1 -1 $-1 $${nextLoop} $${L.co[0]} $${f.face} #`;
        for (const c of L.co) {
          const ci = coInfo[c];
          const partner = ci.e.co[0] === c ? ci.e.co[1] : ci.e.co[0];
          rec[c] = `coedge $-1 -1 $-1 $${ci.next} $${ci.prev} $${partner} $${ci.e.idx} ${ci.sense} $${ci.loop} $-1 #`;
        }
      });
      const ol = f.loops[0].loop;
      const o = P(ol[0]), o1 = P(ol[1]);
      const n = xfn(f.sf.n);
      let u = sub(o1, o);
      u = norm(sub(u, scl(n, dot(u, n))));
      rec[f.surf] = `plane-surface $-1 -1 $-1 ${fmt(o[0])} ${fmt(o[1])} ${fmt(o[2])} ${fmt(n[0])} ${fmt(n[1])} ${fmt(n[2])} ${fmt(u[0])} ${fmt(u[1])} ${fmt(u[2])} forward_v I I I I #`;
    }
    for (const e of edges.values()) {
      const a = P(e.lo), b = P(e.hi);
      const L = len(sub(b, a));
      if (!(L > 1e-9)) throw new Error('Zero-length edge');
      const d = scl(sub(b, a), 1 / L);
      rec[e.idx] = `edge $-1 -1 $-1 $${verts.get(e.lo).idx} 0.0 $${verts.get(e.hi).idx} ${fmt(L)} $${e.co[0]} $${e.curve} forward @7 unknown #`;
      rec[e.curve] = `straight-curve $-1 -1 $-1 ${fmt(a[0])} ${fmt(a[1])} ${fmt(a[2])} ${fmt(d[0])} ${fmt(d[1])} ${fmt(d[2])} I I #`;
    }
    for (const [vi, v] of verts) {
      const p = P(vi);
      rec[v.idx] = `vertex $-1 -1 $-1 $${v.edge} $${v.pt} #`;
      rec[v.pt] = `point $-1 -1 $-1 ${fmt(p[0])} ${fmt(p[1])} ${fmt(p[2])} #`;
    }
    const prod = 'Pitboss v1.5 ACIS Builder';
    const lines = ['700 0 1 0', `@${prod.length} ${prod} @12 ACIS 32.0 NT @24 ${satDate(new Date())}`, '1 9.9999999999999995e-007 1e-010'];
    for (const r of rec) lines.push(r);
    lines.push('End-of-ACIS-data');
    return lines;
  }

  // --------------------------------------------- 2D plan view (top-down snapshot)
  // Visible feature edges of every solid seen from straight above, projected onto Z = 0.
  // Feature edge = crease (faces meet at more than 20 deg) or silhouette (one face looks up,
  // the other does not). Each edge is clipped against every non-vertical triangle that lies
  // above it; collinear overlapping pieces are merged. Returns [[x0, y0, x1, y1], ...] (model mm).
  function planLines(model) {
    const sols = solidList(model).map(([, s]) => s);
    const tris = [];
    let gx0 = Infinity, gy0 = Infinity, gx1 = -Infinity, gy1 = -Infinity;
    for (const s of sols) {
      const V = s.V, TV = s.TV;
      for (let t = 0; t < s.nt; t++) {
        let a = TV[t * 3], b = TV[t * 3 + 1], c = TV[t * 3 + 2];
        const ax = V[a * 3], ay = V[a * 3 + 1], az = V[a * 3 + 2];
        const ux = V[b * 3] - ax, uy = V[b * 3 + 1] - ay, uz = V[b * 3 + 2] - az;
        const vx = V[c * 3] - ax, vy = V[c * 3 + 1] - ay, vz = V[c * 3 + 2] - az;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const nl = Math.hypot(nx, ny, nz);
        if (!(nl > 0) || Math.abs(nz) / nl < 1e-6) continue;   // vertical faces have no area in plan
        if (nz < 0) { const q = b; b = c; c = q; }                  // counter-clockwise in plan
        const X = [V[a * 3], V[b * 3], V[c * 3]], Y = [V[a * 3 + 1], V[b * 3 + 1], V[c * 3 + 1]];
        // inward edge normals (unit) and offsets
        const E = [];
        for (let i = 0; i < 3; i++) {
          const j = (i + 1) % 3, ex = X[j] - X[i], ey = Y[j] - Y[i], el = Math.hypot(ex, ey);
          E.push([-ey / el, ex / el, (-ey / el) * X[i] + (ex / el) * Y[i]]);
        }
        const tr = { E, ax, ay, az, gx: -nx / nz, gy: -ny / nz,
          x0: Math.min(...X), x1: Math.max(...X), y0: Math.min(...Y), y1: Math.max(...Y), zmax: Math.max(V[a * 3 + 2], V[b * 3 + 2], V[c * 3 + 2]), stamp: -1 };
        tris.push(tr);
        gx0 = Math.min(gx0, tr.x0); gy0 = Math.min(gy0, tr.y0); gx1 = Math.max(gx1, tr.x1); gy1 = Math.max(gy1, tr.y1);
      }
    }
    // uniform grid over the triangles' plan extents
    const NG = 96, cw = Math.max(1, (gx1 - gx0) / NG), chh = Math.max(1, (gy1 - gy0) / NG);
    const cell = (x, y) => [Math.max(0, Math.min(NG - 1, Math.floor((x - gx0) / cw))), Math.max(0, Math.min(NG - 1, Math.floor((y - gy0) / chh)))];
    const grid = Array.from({ length: NG * NG }, () => []);
    tris.forEach((tr) => {
      const [i0, j0] = cell(tr.x0, tr.y0), [i1, j1] = cell(tr.x1, tr.y1);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) grid[j * NG + i].push(tr);
    });
    const EPS2 = 1e-3, EPSZ = 0.01, cosCrease = Math.cos((20 * Math.PI) / 180);
    const out = [];
    let stamp = 0;
    for (const s of sols) {
      const V = s.V, nv = V.length / 3, em = new Map();
      for (const f of s.faces) for (const loop of f.loops) for (let k = 0; k < loop.length; k++) {
        const a = loop[k], b = loop[(k + 1) % loop.length], key = a < b ? a * nv + b : b * nv + a;
        const e = em.get(key); if (e) e.n.push(f.n); else em.set(key, { a: Math.min(a, b), b: Math.max(a, b), n: [f.n] });
      }
      for (const e of em.values()) {
        if (e.n.length === 2) {
          const [n1, n2] = e.n;
          const crease = n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2] < cosCrease;
          const sil = (n1[2] > 1e-6) !== (n2[2] > 1e-6);
          if (!crease && !sil) continue;
        }
        const x0 = V[e.a * 3], y0 = V[e.a * 3 + 1], z0 = V[e.a * 3 + 2];
        const dx = V[e.b * 3] - x0, dy = V[e.b * 3 + 1] - y0, dz = V[e.b * 3 + 2] - z0;
        if (Math.hypot(dx, dy) < 0.01) continue;                 // vertical edge: a point in plan
        const zTop = Math.max(z0, z0 + dz);
        const [i0, j0] = cell(Math.min(x0, x0 + dx), Math.min(y0, y0 + dy)), [i1, j1] = cell(Math.max(x0, x0 + dx), Math.max(y0, y0 + dy));
        stamp++;
        const occ = [];
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const tr of grid[j * NG + i]) {
          if (tr.stamp === stamp) continue;
          tr.stamp = stamp;
          if (tr.zmax < Math.min(z0, z0 + dz) - EPSZ && tr.zmax < zTop - EPSZ) continue;
          let t0 = 0, t1 = 1, ok = true;
          for (const [ex, ey, ec] of tr.E) {
            const A = ex * x0 + ey * y0 - ec - EPS2, B = ex * dx + ey * dy;
            if (Math.abs(B) < 1e-15) { if (A < 0) { ok = false; break; } continue; }
            const tt = -A / B;
            if (B > 0) t0 = Math.max(t0, tt); else t1 = Math.min(t1, tt);
            if (t0 >= t1) { ok = false; break; }
          }
          if (!ok) continue;
          // height of the triangle over the edge minus the edge height: F0 + F1 t
          const F0 = tr.az + tr.gx * (x0 - tr.ax) + tr.gy * (y0 - tr.ay) - z0 - EPSZ;
          const F1 = tr.gx * dx + tr.gy * dy - dz;
          let a = t0, b = t1;
          if (Math.abs(F1) < 1e-12) { if (F0 <= 0) continue; }
          else { const tt = -F0 / F1; if (F1 > 0) a = Math.max(a, tt); else b = Math.min(b, tt); }
          if (b - a > 1e-9) occ.push([a, b]);
        }
        occ.sort((p, q) => p[0] - q[0]);
        let cur = 0;
        const L = Math.hypot(dx, dy);
        const emit = (ta, tb) => { if ((tb - ta) * L > 0.05) out.push([x0 + dx * ta, y0 + dy * ta, x0 + dx * tb, y0 + dy * tb]); };
        for (const [a, b] of occ) { if (a > cur) emit(cur, a); cur = Math.max(cur, b); if (cur >= 1) break; }
        if (cur < 1) emit(cur, 1);
      }
    }
    // merge collinear overlapping pieces
    const recs = out.map(([x0, y0, x1, y1]) => {
      let ux = x1 - x0, uy = y1 - y0;
      const l = Math.hypot(ux, uy); ux /= l; uy /= l;
      if (uy < -1e-12 || (Math.abs(uy) <= 1e-12 && ux < 0)) { ux = -ux; uy = -uy; }
      // direction quantised so lines that differ only by rounding sort together
      const th = Math.round(Math.atan2(uy, ux) * 1e6) % Math.round(Math.PI * 1e6), c = -uy * x0 + ux * y0;
      const s0 = ux * x0 + uy * y0, s1 = ux * x1 + uy * y1;
      return { th, c, ux, uy, s0: Math.min(s0, s1), s1: Math.max(s0, s1) };
    });
    recs.sort((p, q) => p.th - q.th || p.c - q.c);
    const lines = [];
    for (let i = 0; i < recs.length;) {
      const g = [recs[i]];
      let j = i + 1;
      while (j < recs.length && recs[j].th === recs[i].th && Math.abs(recs[j].c - recs[j - 1].c) < 1e-3) g.push(recs[j++]);
      i = j;
      g.sort((p, q) => p.s0 - q.s0);
      const r = g[0];
      let a = r.s0, b = r.s1;
      const put = () => lines.push([r.ux * a - r.uy * r.c, r.uy * a + r.ux * r.c, r.ux * b - r.uy * r.c, r.uy * b + r.ux * r.c]);
      for (const q of g.slice(1)) { if (q.s0 <= b + 1e-3) b = Math.max(b, q.s1); else { put(); a = q.s0; b = q.s1; } }
      put();
    }
    return lines;
  }

  // AutoCAD's SAT "encryption" for DXF R2000-R2010
  function encodeSATLine(s) {
    let o = '';
    for (const ch of s) {
      const c = ch.charCodeAt(0);
      if (ch === ' ') o += ' ';
      else if (ch === '_') o += '@';
      else if (ch === '@') o += '_';
      else if (c >= 0x41 && c <= 0x5e) { o += String.fromCharCode(0x5e - (c - 0x41)); if (ch === 'A') o += ' '; }
      else o += String.fromCharCode(c ^ 0x5f);
    }
    return o;
  }

  // ------------------------------------------------------------ DXF writer
  function dxfWriter() {
    let h = 0x100;
    const out = [];
    return {
      handle() { return (h++).toString(16).toUpperCase(); },
      next() { return h.toString(16).toUpperCase(); },
      push(s) { out.push(s); },
      text() { return out.join(''); },
    };
  }
  const tag = (c, v) => `${String(c).padStart(3, ' ')}\n${v}\n`;

  function solidEntity(w, owner, layer, satLines) {
    let s = tag(0, '3DSOLID') + tag(5, w.handle()) + tag(330, owner) + tag(100, 'AcDbEntity') + tag(8, layer) +
      tag(100, 'AcDbModelerGeometry') + tag(70, 1);
    const parts = [];
    for (const raw of satLines) {
      const line = encodeSATLine(raw.trimEnd());
      parts.push(tag(1, line.slice(0, 255)));
      let tail = line.slice(255);
      while (tail.length) { parts.push(tag(3, tail.slice(0, 255))); tail = tail.slice(255); }
    }
    s += parts.join('') + tag(100, 'AcDb3dSolid') + tag(350, 0);
    return s;
  }
  function faceEntities(w, owner, layer, solid, xf) {
    const { V, TV, nt } = solid;
    const P = (i) => xf([V[i * 3], V[i * 3 + 1], V[i * 3 + 2]]);
    const parts = [];
    for (let t = 0; t < nt; t++) {
      const a = P(TV[t * 3]), b = P(TV[t * 3 + 1]), c = P(TV[t * 3 + 2]);
      let s = tag(0, '3DFACE') + tag(5, w.handle()) + tag(330, owner) + tag(100, 'AcDbEntity') + tag(8, layer) + tag(100, 'AcDbFace');
      const pts = [a, b, c, c];
      for (let k = 0; k < 4; k++) s += tag(10 + k, fmt(pts[k][0])) + tag(20 + k, fmt(pts[k][1])) + tag(30 + k, fmt(pts[k][2]));
      parts.push(s);
    }
    return parts.join('');
  }
  function lineEntity(w, owner, layer, a, b) {
    return tag(0, 'LINE') + tag(5, w.handle()) + tag(330, owner) + tag(100, 'AcDbEntity') + tag(8, layer) +
      tag(100, 'AcDbLine') + tag(10, fmt(a[0])) + tag(20, fmt(a[1])) + tag(30, '0.0') + tag(11, fmt(b[0])) + tag(21, fmt(b[1])) + tag(31, '0.0');
  }
  function pointEntity(w, owner, layer, p) {
    return tag(0, 'POINT') + tag(5, w.handle()) + tag(330, owner) + tag(100, 'AcDbEntity') + tag(8, layer) +
      tag(100, 'AcDbPoint') + tag(10, fmt(p[0])) + tag(20, fmt(p[1])) + tag(30, fmt(p[2]));
  }
  function textEntity(w, owner, layer, p, h, txt) {
    return tag(0, 'TEXT') + tag(5, w.handle()) + tag(330, owner) + tag(100, 'AcDbEntity') + tag(8, layer) +
      tag(100, 'AcDbText') + tag(10, fmt(p[0])) + tag(20, fmt(p[1])) + tag(30, fmt(p[2])) + tag(40, fmt(h)) +
      tag(1, txt) + tag(100, 'AcDbText');
  }
  // every exported solid in DXF order, with its layer key
  function solidList(model) {
    const L = [['struct', model.structure]];
    if (model.lintel) L.push(['lintel', model.lintel]);
    if (model.frame) L.push(['grate', model.frame]);
    if (model.grate) L.push(['grate', model.grate]);
    for (const k of model.kerbs || []) L.push(['kerb', k]);
    for (const s of model.stubs) L.push(['pipes', s]);
    return L;
  }
  const cleanName = (s, def) => (String(s || '').replace(/[<>\/\\":;?*|=,`%]/g, '_').trim() || def).slice(0, 200);

  /* opts: {template, format:'solid'|'faces', units:'m'|'mm', placement:'block'|'plain',
           x,y,z (insertion, in drawing units), rot (deg), block, layers:{struct,pipes,inv}, invertPoints} */
  function buildDXF(model, opts) {
    const k = opts.units === 'm' ? 0.001 : 1;
    const rot = ((+opts.rot || 0) * Math.PI) / 180, cr = Math.cos(rot), sr = Math.sin(rot);
    const plain = opts.placement === 'plain';
    const X = +opts.x || 0, Y = +opts.y || 0, Z = +opts.z || 0;
    const oz = +model.originZ || 0;     // model Z of the base point (headwalls)
    const xf = plain
      ? (p) => [X + k * (p[0] * cr - p[1] * sr), Y + k * (p[0] * sr + p[1] * cr), Z + k * (p[2] - oz)]
      : (p) => [k * p[0], k * p[1], k * (p[2] - oz)];
    const xfn = plain ? (n) => [n[0] * cr - n[1] * sr, n[0] * sr + n[1] * cr, n[2]] : (n) => [n[0], n[1], n[2]];
    const LO = opts.layers || {};
    const L = {
      struct: cleanName(LO.struct, 'PIT'),
      pipes: cleanName(LO.pipes, 'PIT-PIPES'),
      inv: cleanName(LO.inv, 'PIT-INVERTS'),
      lintel: cleanName(LO.lintel, 'PIT-LINTEL'),
      grate: cleanName(LO.grate, 'PIT-GRATE'),
      kerb: cleanName(LO.kerb, 'KERB'),
      plan: cleanName(LO.plan, 'PIT-PLAN'),
    };
    const COL = { struct: 8, lintel: 9, grate: 3, pipes: 5, inv: 1, kerb: 253, plan: 7 };
    const used = new Map();
    const useLayer = (key) => { if (!used.has(L[key])) used.set(L[key], COL[key]); return L[key]; };
    useLayer('struct');
    const blockName = cleanName(opts.block, 'PIT');
    const w = dxfWriter();
    const MS = '17', BR = '32';
    const owner = plain ? MS : BR;
    const ml = !opts.splitHoles;
    const solids = [];
    for (const [key, s] of solidList(model)) solids.push([key, s]);
    let ents = '';
    for (const [key, s] of solids) {
      const layer = useLayer(key);
      ents += opts.format === 'faces' ? faceEntities(w, owner, layer, s, xf) : solidEntity(w, owner, layer, toSAT(s, xf, xfn, ml));
    }
    if (opts.invertPoints !== false && model.inverts.length) {
      const layer = useLayer('inv');
      for (const iv of model.inverts) {
        const p = xf(iv.pos);
        ents += pointEntity(w, owner, layer, p);
        const th = 60 * k;
        ents += textEntity(w, owner, layer, [p[0] + th, p[1] + th, p[2]], th, (iv.label || 'IL ' + iv.name).replace(/[\r\n%]/g, ' '));
      }
    }
    let blockEnts = '', msEnts = '';
    if (plain) msEnts = ents;
    else {
      blockEnts = ents;
      msEnts = tag(0, 'INSERT') + tag(5, w.handle()) + tag(330, MS) + tag(100, 'AcDbEntity') + tag(8, L.struct) +
        tag(100, 'AcDbBlockReference') + tag(2, blockName) + tag(10, fmt(X)) + tag(20, fmt(Y)) + tag(30, fmt(Z)) +
        (rot ? tag(50, fmt(+opts.rot)) : '');
    }
    // 2D plan view: its own block of LINEs on its own layer, inserted at elevation 0 (inside the
    // pit block, with an insert offset that cancels the pit block's Z)
    let extraBR = '', extraBlocks = '', nBR = 3;
    const plan = opts.planView ? planLines(model) : null;
    if (plan) {
      const pName = cleanName(blockName + '_PLAN', 'PLAN');
      const layer = useLayer('plan');
      const brH = w.handle(), bH = w.handle(), eH = w.handle();
      let pe = '';
      for (const [x0, y0, x1, y1] of plan) pe += lineEntity(w, brH, layer, [k * x0, k * y0], [k * x1, k * y1]);
      extraBR = tag(0, 'BLOCK_RECORD') + tag(5, brH) + tag(330, '9') + tag(100, 'AcDbSymbolTableRecord') + tag(100, 'AcDbBlockTableRecord') +
        tag(2, pName) + tag(340, '0') + tag(70, 0) + tag(280, 1) + tag(281, 0);
      extraBlocks = tag(0, 'BLOCK') + tag(5, bH) + tag(330, brH) + tag(100, 'AcDbEntity') + tag(8, '0') + tag(100, 'AcDbBlockBegin') +
        tag(2, pName) + tag(70, 0) + tag(10, '0.0') + tag(20, '0.0') + tag(30, '0.0') + tag(3, pName) + tag(1, '') + pe +
        tag(0, 'ENDBLK') + tag(5, eH) + tag(330, brH) + tag(100, 'AcDbEntity') + tag(8, '0') + tag(100, 'AcDbBlockEnd');
      nBR = 4;
      const ins = (owner, x, y, z, r) => tag(0, 'INSERT') + tag(5, w.handle()) + tag(330, owner) + tag(100, 'AcDbEntity') + tag(8, layer) +
        tag(100, 'AcDbBlockReference') + tag(2, pName) + tag(10, fmt(x)) + tag(20, fmt(y)) + tag(30, fmt(z)) + (r ? tag(50, fmt(r)) : '');
      if (plain) msEnts += ins(MS, X, Y, 0, +opts.rot || 0);
      else blockEnts += ins(BR, 0, 0, -Z, 0);
    }
    // every 3D / reference layer is set not to plot; only the 2D plan view layer plots
    const plotLayers = new Set([L.plan]);
    let lt = '';
    for (const [name, color] of used) {
      lt += tag(0, 'LAYER') + tag(5, w.handle()) + tag(330, '1') + tag(100, 'AcDbSymbolTableRecord') + tag(100, 'AcDbLayerTableRecord') +
        tag(2, name) + tag(70, 0) + tag(62, color) + tag(6, 'Continuous') + tag(290, plotLayers.has(name) ? 1 : 0) + tag(370, -3) + tag(390, '13') + tag(347, '21');
    }
    let t = opts.template;
    const rep = (ph, v) => { t = t.split(ph).join(v); };
    rep('%%INSUNITS%%', opts.units === 'm' ? '6' : '4');
    rep('%%PDSIZE%%', fmt(50 * k));
    rep('%%NLAYERS%%', String(2 + used.size));
    rep('%%BLOCK%%', blockName);
    rep('%%HANDSEED%%', w.next());
    rep('%%LAYERS%%\n', lt);
    rep('%%NBLOCKREC%%', String(nBR));
    rep('%%EXTRA_BLOCK_RECORDS%%\n', extraBR);
    rep('%%EXTRA_BLOCKS%%\n', extraBlocks);
    // entity placeholders sit on their own line; insert them last
    rep('%%BLOCK_ENTS%%\n', blockEnts);
    rep('%%MS_ENTS%%\n', msEnts);
    return t.replace(/\r?\n/g, '\r\n');
  }

  return { defaults, buildModel, buildHeadwall, buildPipe, pipeSpec, pipeClasses, pipeSizes, pipeProfiles, pipeSections, PIPE_TYPES, RCP, planLines, headwallSpec, HW_SERIES, buildDXF, toSAT, encodeSATLine, RCP_OD, KERBS, LINTEL, DS062, solidList, processManifold, Builder, toManifold, ngon };
});
