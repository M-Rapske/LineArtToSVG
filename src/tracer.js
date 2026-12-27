/* Mittellinien-Vektorisierer: Graustufenbild -> SVG mit konstanter Strichstärke.
 * Ablauf: Schwellwert -> Skelett -> Graph -> Kreuzungen auflösen -> Ecken finden
 *         -> Abschnitte zwischen Ecken glätten -> Bézierkurven.
 * Alle Längen sind intern relativ zur gemessenen Linienstärke (lw). */
(function (root) {
'use strict';

const DEFAULTS = {
  threshold: null,     // 0..255, null = automatisch (Otsu)
  strokeWidth: null,   // px im Ausgangsbild, null = gemessene mittlere Stärke
  cornerRadius: 0.8,   // Rundungen enger als dieser Radius (in lw) gelten als spitze Ecke
  cornerAngle: 35,     // ab diesem Knick (Grad) bleibt eine Ecke spitz
  smooth: 0.45,        // Glättung in Linienstärken
  speck: 6,            // Flecken unter dieser Fläche (px²) ignorieren
  spur: 1.5,           // Skelett-Stummel unter dieser Länge (in lw) entfernen
  fills: true,         // schwarze Flächen (Augen, Nase) als Fläche ausgeben
  fillFactor: 2.9,     // ab dieser Dicke (in lw) gilt etwas als Fläche
  faint: 35,           // Mindestkontrast sehr feiner, blasser Linien (0 = aus)
  variable: false,     // true = Strichbreite wie im Original (Umrisse statt Mittellinien)
  color: '#000000',
  background: null
};

/* ---------- Raster ---------- */
function otsu(g) {
  const h = new Float64Array(256); for (let i = 0; i < g.length; i++) h[g[i]]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * h[i];
  let wb = 0, sb = 0, best = -1, lo = 127, hi = 127;
  for (let t = 0; t < 256; t++) {
    wb += h[t]; if (!wb) continue; const wf = g.length - wb; if (!wf) break;
    sb += t * h[t]; const d = sb / wb - (sum - sb) / wf, v = wb * wf * d * d;
    if (v > best * (1 + 1e-9)) { best = v; lo = hi = t; } else if (v >= best * (1 - 1e-9)) hi = t;
  }
  return (lo + hi) / 2 + 0.5;
}
function upscale(g, w, h, S) {
  if (S === 1) return g;
  const W = w * S, H = h * S, o = new Uint8Array(W * H);
  const xi = new Int32Array(W), xn = new Int32Array(W), xf = new Float32Array(W);
  for (let x = 0; x < W; x++) { const u = Math.max(0, (x + .5) / S - .5); xi[x] = Math.min(w - 1, u | 0); xn[x] = Math.min(w - 1, xi[x] + 1); xf[x] = u - xi[x]; }
  for (let y = 0; y < H; y++) {
    const v = Math.max(0, (y + .5) / S - .5), y0 = Math.min(h - 1, v | 0), a = y0 * w, b = Math.min(h - 1, y0 + 1) * w, f = v - y0;
    for (let x = 0, k = y * W; x < W; x++, k++) {
      const i = xi[x], j = xn[x], q = xf[x], t = g[a + i] + (g[a + j] - g[a + i]) * q, u = g[b + i] + (g[b + j] - g[b + i]) * q;
      o[k] = t + (u - t) * f + .5;
    }
  }
  return o;
}
/* Abstand jedes Pixels mit m==val zum nächsten Pixel mit m!=val (exakt, euklidisch) */
function distance(m, W, H, val) {
  const INF = 1e9, d = new Float32Array(W * H), n = Math.max(W, H);
  const f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let x = 0; x < W; x++) {
    let c = INF; for (let y = 0, k = x; y < H; y++, k += W) { c = m[k] === val ? c + 1 : 0; d[k] = c; }
    c = INF; for (let y = H - 1, k = x + y * W; y >= 0; y--, k -= W) { c = m[k] === val ? c + 1 : 0; if (c < d[k]) d[k] = c; }
  }
  for (let y = 0; y < H; y++) {
    const o = y * W; let any = false;
    for (let x = 0; x < W; x++) { const q = Math.min(d[o + x], 1e6); f[x] = q * q; if (q) any = true; }
    if (!any) continue;
    let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < W; q++) {
      let s; do { const p = v[k]; s = (f[q] + q * q - f[p] - p * p) / (2 * q - 2 * p); } while (s <= z[k] && --k >= 0);
      k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < W; q++) { while (z[k + 1] < q) k++; const p = v[k]; d[o + q] = Math.sqrt((q - p) * (q - p) + f[p]); }
  }
  return d;
}
/* ruft fn(pixelliste) für jede 8-zusammenhängende Komponente mit m==val auf */
function components(m, W, H, val, fn, conn4) {
  const seen = new Uint8Array(W * H), st = [];
  for (let s = 0; s < m.length; s++) if (m[s] === val && !seen[s]) {
    st.length = 0; st.push(s); seen[s] = 1;
    for (let q = 0; q < st.length; q++) {
      const p = st[q], x = p % W, y = (p / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (conn4 && dx && dy) continue;
        const a = x + dx, b = y + dy; if (a < 0 || b < 0 || a >= W || b >= H) continue;
        const k = b * W + a; if (m[k] === val && !seen[k]) { seen[k] = 1; st.push(k); }
      }
    }
    fn(st);
  }
}
function skeletonize(mask, W, H) {
  const m = mask.slice();
  for (let x = 0; x < W; x++) m[x] = m[(H - 1) * W + x] = 0;
  for (let y = 0; y < H; y++) m[y * W] = m[y * W + W - 1] = 0;
  const N = [-W, -W + 1, 1, W + 1, W, W - 1, -1, -W - 1];
  const zs = [new Uint8Array(256), new Uint8Array(256)], simple = new Uint8Array(256);
  for (let c = 0; c < 256; c++) {
    const b = i => (c >> (i & 7)) & 1; let n = 0, a = 0;
    for (let i = 0; i < 8; i++) { n += b(i); if (!b(i) && b(i + 1)) a++; }
    if (n >= 2 && n <= 6 && a === 1) {
      if (!(b(0) && b(2) && b(4)) && !(b(2) && b(4) && b(6))) zs[0][c] = 1;
      if (!(b(0) && b(2) && b(6)) && !(b(0) && b(4) && b(6))) zs[1][c] = 1;
    }
    let x4 = 0; for (let i = 0; i < 8; i += 2) if (!b(i) && (b(i + 1) || b(i + 2))) x4++; // Yokoi, 8-zusammenhängend
    if (n >= 2 && x4 === 1) simple[c] = 1;
  }
  const code = p => { let c = 0; for (let i = 0; i < 8; i++) if (m[p + N[i]]) c |= 1 << i; return c; };
  let list = []; for (let i = 0; i < m.length; i++) if (m[i]) list.push(i);
  for (let ch = true; ch;) {
    ch = false;
    for (let k = 0; k < 2; k++) {
      const del = []; for (const p of list) if (zs[k][code(p)]) del.push(p);
      if (del.length) { ch = true; for (const p of del) m[p] = 0; list = list.filter(p => m[p]); }
    }
  }
  for (const p of list) if (simple[code(p)]) m[p] = 0;
  return { m, list: list.filter(p => m[p]), N };
}

/* ---------- Polylinien: Arrays von [x,y] ---------- */
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const plen = P => { let s = 0; for (let i = 1; i < P.length; i++) s += dist(P[i - 1], P[i]); return s; };
const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
function resample(P, step, closed) {
  if (closed) P = P.concat([P[0]]);
  const L = plen(P); if (L < 1e-6) return [P[0]];
  const n = Math.max(closed ? 6 : 1, Math.round(L / step)), d = L / n, o = [P[0].slice()];
  let acc = 0, next = d;
  for (let i = 1; i < P.length; i++) {
    const s = dist(P[i - 1], P[i]);
    while (next <= acc + s + 1e-9 && o.length < n) { const t = s ? (next - acc) / s : 0; o.push([P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t]); next += d; }
    acc += s;
  }
  if (!closed) o.push(P[P.length - 1].slice());
  return o;
}
function gauss(P, sig, closed) {
  const n = P.length; if (sig < .2 || n < 3) return P;
  const r = Math.min(Math.ceil(sig * 3), closed ? n >> 1 : n - 1), k = [];
  for (let j = -r; j <= r; j++) k.push(Math.exp(-j * j / (2 * sig * sig)));
  const at = i => {
    if (closed) return P[((i % n) + n) % n];
    if (i < 0) { const q = P[Math.min(-i, n - 1)]; return [2 * P[0][0] - q[0], 2 * P[0][1] - q[1]]; }
    if (i >= n) { const q = P[Math.max(2 * n - 2 - i, 0)], e = P[n - 1]; return [2 * e[0] - q[0], 2 * e[1] - q[1]]; }
    return P[i];
  };
  return P.map((_, i) => { let x = 0, y = 0, s = 0; for (let j = -r; j <= r; j++) { const q = at(i + j), w = k[j + r]; x += q[0] * w; y += q[1] * w; s += w; } return [x / s, y / s]; });
}
/* Ausgleichsgerade/-parabel durch pts (Parameter ts); liefert Punkt und Ableitung bei t=0 */
function polyfit(ts, pts, deg) {
  const n = deg + 1, A = [], M = 5;
  for (let r = 0; r < n; r++) { A.push(new Array(n + 2).fill(0)); }
  ts.forEach((t, i) => { const p = [1, t, t * t]; for (let r = 0; r < n; r++) { for (let c = 0; c < n; c++) A[r][c] += p[r] * p[c]; A[r][n] += p[r] * pts[i][0]; A[r][n + 1] += p[r] * pts[i][1]; } });
  for (let c = 0; c < n; c++) {
    let b = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[b][c])) b = r;
    [A[c], A[b]] = [A[b], A[c]]; const q = A[c][c] || 1e-12;
    for (let k = c; k < n + 2; k++) A[c][k] /= q;
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; for (let k = c; k < n + 2; k++) A[r][k] -= f * A[c][k]; }
  }
  return { p: [A[0][n], A[0][n + 1]], d: unit(A[1][n], A[1][n + 1]) };
}

/* Ecken: Die Richtungsänderung direkt am Punkt (h1) wird mit der Krümmung etwas
 * weiter außen verglichen. Auf Kreisen und Bögen ist beides gleich, der Überschuss
 * also 0; nur wo die Linie wirklich knickt, bleibt ein Überschuss.
 * g = ausgesparte Umgebung (Skelett ist dort verrundet), c = Messlänge, in Punkten. */
function findCorners(P, closed, minAngle, g, c, maxR, forced, reach) {
  const n = P.length, sc = new Float32Array(n), res = [];
  const mark = new Uint8Array(n);
  for (const q of forced || []) { let b = 0, bd = Infinity; P.forEach((p, i) => { const d = dist(p, q); if (d < bd) { bd = d; b = i; } }); if (!closed && (b < 1 || b > n - 2)) continue;
    res.push({ i: b, p: q }); for (let j = -g - 1; j <= g + 1; j++) mark[((b + j) % n + n) % n] = 1; }
  const sorted = () => { res.sort((a, b) => a.i - b.i); return res.filter((q, k) => !k || q.i > res[k - 1].i + 1); };
  if (n < 2 * g + 4) return sorted();
  const idx = i => closed ? ((i % n) + n) % n : i, ok = i => closed || (i >= 0 && i < n), step = dist(P[0], P[1]) || 1;
  const turn = (a, b) => Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]) * 180 / Math.PI;
  const ch = (i, j) => { if (!ok(i) || !ok(j)) return null; const a = P[idx(i)], b = P[idx(j)]; return [b[0] - a[0], b[1] - a[1]]; };
  if (closed && n < 2 * g + 4 * c) return sorted();
  for (let i = 0; i < n; i++) {
    // nahe an Linienenden darf der Messarm kürzer werden
    let ca = c, cb = c; if (!closed) { ca = Math.min(c, i - g); cb = Math.min(c, n - 1 - i - g); } if (ca < 2 || cb < 2) continue;
    const A = ch(i - g - ca, i - g), B = ch(i + g, i + g + cb), h1 = turn(A, B), sg = Math.sign(h1), H = Math.abs(h1);
    if (H < minAngle) continue;
    const ks = []; for (const [near, m] of [[A, ch(i - g - 2 * c, i - g - c)], [B, ch(i + g + c, i + g + 2 * c)]]) if (m) ks.push(sg * (near === A ? turn(m, A) : turn(B, m)) / c);
    let ex; if (ks.length) { const k = Math.max(0, ks.reduce((x, y) => x + y) / ks.length); ex = H - k * (2 * g + (ca + cb) / 2); } else ex = H - 45;
    sc[i] = ex;
  }
  const order = [...sc.keys()].filter(i => sc[i] >= minAngle * .45).sort((a, b) => sc[b] - sc[a]), used = mark;
  for (const i of order) {
    if (used[i]) continue;
    const side = s => { const ts = [], ps = []; for (let j = g; j <= g + c; j++) if (ok(i + s * j)) { ts.push(s * j); ps.push(P[idx(i + s * j)]); } return polyfit(ts, ps, 1); };
    const A = side(-1), B = side(1), u = A.d, v = B.d, cr = u[0] * v[1] - u[1] * v[0]; let p = P[i].slice(), bi = i;
    if (Math.abs(cr) > .15) {
      const dx = B.p[0] - A.p[0], dy = B.p[1] - A.p[1], t = (dx * v[1] - dy * v[0]) / cr, mx = g * 2.5 * step;
      let x = [A.p[0] + u[0] * t, A.p[1] + u[1] * t], D = dist(x, P[i]);
      // Abstand Linie <-> Tangentenschnittpunkt ergibt den Rundungsradius: weite Bögen bleiben rund
      const half = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))) / 2; let nd = Infinity;
      for (let j = -g; j <= g; j++) if (ok(i + j)) nd = Math.min(nd, dist(P[idx(i + j)], x));
      const R = typeof maxR === 'function' ? maxR(P[idx(i - g)] || P[i], P[idx(i + g)] || P[i]) : maxR;
      if (nd > R * (1 / Math.cos(half) - 1) + .07 * R) continue;
      if (reach) { // Gehrungsspitze mit der echten Strichspitze vergleichen
        const b = unit(u[0] - v[0], u[1] - v[1]), q = reach(P[i], b, x, Math.PI / 2 - half, P[idx(i - g)] || P[i], P[idx(i + g)] || P[i]); if (q === null) continue; x = q; D = dist(x, P[i]);
      }
      p = D <= mx ? x : [P[i][0] + (x[0] - P[i][0]) * mx / D, P[i][1] + (x[1] - P[i][1]) * mx / D];
      let bd = Infinity; for (let j = -g; j <= g; j++) if (ok(i + j)) { const q = dist(P[idx(i + j)], p); if (q < bd) { bd = q; bi = idx(i + j); } }
    }
    for (let j = -g - 1; j <= g + 1; j++) if (ok(i + j)) used[idx(i + j)] = 1;
    if (res.some(q => dist(q.p, p) < 1.3 * g * step)) continue; // dieselbe Ecke nicht doppelt
    // Scheinecke: Der Messarm reicht über eine viel schärfere Nachbarecke hinweg
    const gap = j => { const d = Math.abs(j - i); return closed ? Math.min(d, n - d) : d; };
    if (res.some(q => q.sc && sc[i] < .4 * q.sc && gap(q.i) <= g + c && dist(q.p, p) < (g + c) * step)) continue;
    res.push({ i: bi, p, sc: sc[i] });
  }
  return sorted();
}

/* ---------- Bézier-Anpassung (Schneider) ---------- */
function fitBezier(P, t0, t1, err, out) {
  const n = P.length, a = P[0], e = P[n - 1];
  if (n < 3) { const d = dist(a, e) / 3; out.push([a, [a[0] + t0[0] * d, a[1] + t0[1] * d], [e[0] + t1[0] * d, e[1] + t1[1] * d], e]); return; }
  let u = [0]; for (let i = 1; i < n; i++) u.push(u[i - 1] + dist(P[i - 1], P[i])); const L = u[n - 1] || 1; u = u.map(v => v / L);
  const ev = (B, t) => { const s = 1 - t, c = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]; return [0, 1].map(k => c[0] * B[0][k] + c[1] * B[1][k] + c[2] * B[2][k] + c[3] * B[3][k]); };
  let B, worst, wi;
  for (let it = 0; it < 5; it++) {
    let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
    for (let i = 0; i < n; i++) {
      const t = u[i], s = 1 - t, b1 = 3 * s * s * t, b2 = 3 * s * t * t, b0 = s * s * s + b1, b3 = t * t * t + b2;
      const A = [t0[0] * b1, t0[1] * b1], C = [t1[0] * b2, t1[1] * b2], r = [P[i][0] - a[0] * b0 - e[0] * b3, P[i][1] - a[1] * b0 - e[1] * b3];
      c00 += A[0] * A[0] + A[1] * A[1]; c01 += A[0] * C[0] + A[1] * C[1]; c11 += C[0] * C[0] + C[1] * C[1]; x0 += A[0] * r[0] + A[1] * r[1]; x1 += C[0] * r[0] + C[1] * r[1];
    }
    const det = c00 * c11 - c01 * c01, ch = dist(a, e); let l = det ? (x0 * c11 - x1 * c01) / det : 0, r = det ? (c00 * x1 - c01 * x0) / det : 0;
    if (!(l > 1e-3 * L && r > 1e-3 * L && l < L * 1.5 && r < L * 1.5)) l = r = ch / 3;
    B = [a, [a[0] + t0[0] * l, a[1] + t0[1] * l], [e[0] + t1[0] * r, e[1] + t1[1] * r], e];
    worst = 0; wi = n >> 1;
    for (let i = 1; i < n - 1; i++) { const q = ev(B, u[i]), d = dist(q, P[i]); if (d > worst) { worst = d; wi = i; } }
    if (worst < err || worst > err * 4) break;
    const d1 = [0, 1, 2].map(i => [3 * (B[i + 1][0] - B[i][0]), 3 * (B[i + 1][1] - B[i][1])]), d2 = [0, 1].map(i => [2 * (d1[i + 1][0] - d1[i][0]), 2 * (d1[i + 1][1] - d1[i][1])]);
    u = u.map((t, i) => {
      if (!i || i === n - 1) return t; const s = 1 - t, q = ev(B, t), g = [0, 1].map(k => s * s * d1[0][k] + 2 * s * t * d1[1][k] + t * t * d1[2][k]), h = [0, 1].map(k => s * d2[0][k] + t * d2[1][k]);
      const nu = (q[0] - P[i][0]) * g[0] + (q[1] - P[i][1]) * g[1], de = g[0] * g[0] + g[1] * g[1] + (q[0] - P[i][0]) * h[0] + (q[1] - P[i][1]) * h[1];
      return Math.max(0, Math.min(1, Math.abs(de) > 1e-9 ? t - nu / de : t));
    });
  }
  if (worst < err) { out.push(B); return; }
  wi = Math.max(1, Math.min(n - 2, wi));
  const k = Math.min(3, wi, n - 1 - wi), T = unit(P[wi - k][0] - P[wi + k][0], P[wi - k][1] - P[wi + k][1]);
  fitBezier(P.slice(0, wi + 1), t0, T, err, out); fitBezier(P.slice(wi), [-T[0], -T[1]], t1, err, out);
}
function fitSection(P, err, loop) {
  const n = P.length, out = []; if (n < 2) return out;
  const k = Math.min(2, n - 1);
  let t0 = unit(P[k][0] - P[0][0], P[k][1] - P[0][1]), t1 = unit(P[n - 1 - k][0] - P[n - 1][0], P[n - 1 - k][1] - P[n - 1][1]);
  if (loop) { t0 = unit(P[1][0] - P[n - 2][0], P[1][1] - P[n - 2][1]); t1 = [-t0[0], -t0[1]]; }
  fitBezier(P, t0, t1, err, out); return out;
}

/* Geglättete Abschnitte zwischen den Ecken; Ecken selbst bleiben unangetastet */
function toSections(P, closed, corners, sig, gap) {
  const n = P.length;
  if (!corners.length) return [{ pts: gauss(P, sig, closed), loop: closed }];
  const at = i => P[((i % n) + n) % n], secs = [], cs = corners.slice();
  const add = (i0, i1, c0, c1) => {
    const len = i1 - i0, g0 = c0 ? Math.min(gap, Math.floor(len * .35)) : 0, g1 = c1 ? Math.min(gap, Math.floor(len * .35)) : 0, a = [];
    if (c0) a.push(c0.p); for (let i = i0 + g0 + (c0 && !g0 ? 1 : 0); i <= i1 - g1 - (c1 && !g1 ? 1 : 0); i++) a.push(at(i)); if (c1) a.push(c1.p);
    const st = Math.max(.5, dist(P[0], P[1]));
    secs.push({ pts: gauss(resample(a, st), sig), loop: false });
  };
  if (closed) for (let k = 0; k < cs.length; k++) { const c = cs[k], d = cs[(k + 1) % cs.length]; add(c.i, k + 1 < cs.length ? d.i : d.i + n, c, d); }
  else { add(0, cs[0].i, null, cs[0]); for (let k = 0; k + 1 < cs.length; k++) add(cs[k].i, cs[k + 1].i, cs[k], cs[k + 1]); add(cs[cs.length - 1].i, n - 1, cs[cs.length - 1], null); }
  return secs;
}

/* ---------- Hauptfunktion ---------- */
function trace(gray, w, h, options, progress) {
  const o = Object.assign({}, DEFAULTS); for (const k in options || {}) if (options[k] !== undefined) o[k] = options[k];
  const say = progress || (() => {});
  say('Schwarz und Weiß trennen');
  const T = o.threshold == null ? otsu(gray) : o.threshold;
  const widthOf = (d, W, H) => { // mittlere Strichstärke aus den Graten der Distanzkarte
    const v = []; for (let y = 1; y < H - 1; y++) for (let x = 1, k = y * W + 1; x < W - 1; x++, k++) { const q = d[k]; if (q > 0 && ((q >= d[k - 1] && q >= d[k + 1]) || (q >= d[k - W] && q >= d[k + W])) && q >= d[k - W - 1] && q >= d[k + W + 1]) v.push(q); }
    if (!v.length) return 0; v.sort((a, b) => a - b); return 2 * v[v.length >> 1] - 1;
  };
  let m0 = new Uint8Array(gray.length); for (let i = 0; i < gray.length; i++) m0[i] = gray[i] < T ? 1 : 0;
  const lw0 = Math.max(1, widthOf(distance(m0, w, h, 1), w, h)); m0 = null;
  let S = Math.max(1, Math.min(4, Math.round(9 / lw0))); while (S > 1 && w * h * S * S > 26e6) S--;
  const W = w * S, H = h * S, G = upscale(gray, w, h, S), mask = new Uint8Array(W * H);
  for (let i = 0; i < mask.length; i++) mask[i] = G[i] < T ? 1 : 0;
  if (o.faint > 0) { // blasse Haarlinien: heller als der Schwellwert, aber dunkler als beide Seiten
    const e = Math.max(2, Math.round(Math.max(2, .7 * lw0) * S)), dirs = [1, W, W + 1, W - 1].map((d, i) => d * (i > 1 ? Math.round(e * .71) : e));
    for (let y = e; y < H - e; y++) for (let x = e, k = y * W + e; x < W - e; x++, k++) if (!mask[k] && G[k] < 255 - o.faint) { const q = G[k] + o.faint; for (const d of dirs) if (G[k - d] > q && G[k + d] > q && G[k - d] >= T && G[k + d] >= T) { mask[k] = 1; break; } }
  }
  components(mask, W, H, 1, c => { if (c.length < o.speck * S * S) for (const p of c) mask[p] = 0; });
  components(mask, W, H, 0, c => { if (c.length < Math.min(o.speck, 3) * S * S) for (const p of c) mask[p] = 1; }, true);
  const D = distance(mask, W, H, 1);
  let lw = Math.max(1.5, widthOf(D, W, H));

  /* Flächen */
  const region = new Uint8Array(W * H); let hasFill = false;
  if (o.fills) {
    say('Schwarze Flächen suchen');
    const R = .85 * lw, core = new Uint8Array(W * H); let any = false;
    for (let i = 0; i < core.length; i++) if (D[i] > R) { core[i] = 1; any = true; }
    if (any) {
      components(core, W, H, 1, c => { let mx = 0; for (const p of c) mx = Math.max(mx, D[p]); if (mx < o.fillFactor * lw / 2 || c.length < 3.5 * lw * lw) for (const p of c) core[p] = 0; });
      const inv = distance(core, W, H, 0);
      for (let i = 0; i < core.length; i++) if (mask[i] && inv[i] <= R + 1) { region[i] = 1; hasFill = true; }
      const rest = mask.slice(); for (let i = 0; i < rest.length; i++) if (region[i]) rest[i] = 0;
      const box = c => { let a = W, b = H, d = 0, e = 0; for (const p of c) { const x = p % W, y = (p / W) | 0; if (x < a) a = x; if (x > d) d = x; if (y < b) b = y; if (y > e) e = y; } return [a, b, d, e]; }, boxes = [];
      components(region, W, H, 1, c => boxes.push(box(c)));
      components(rest, W, H, 1, c => {
        if (c.length > 2.2 * lw * lw) { // dünner Rand um einen Lichtpunkt gehört zur Fläche
          if (c.length > 12 * lw * lw) return; const b = box(c), t = 1.3 * lw;
          if (!boxes.some(q => b[0] >= q[0] - t && b[1] >= q[1] - t && b[2] <= q[2] + t && b[3] <= q[3] + t)) return;
        }
        for (const p of c) if (region[p - 1] || region[p + 1] || region[p - W] || region[p + W]) { for (const q of c) region[q] = 1; return; }
      });
    }
  }
  const lines = mask.slice(); if (hasFill) for (let i = 0; i < lines.length; i++) if (region[i]) lines[i] = 0;

  say('Mittellinien berechnen');
  const skel = skeletonize(lines, W, H), { m: sk, N } = skel; let list = skel.list;
  /* Punkte (Sommersprossen, kleine Augen) haben keine Mittellinie: Vom Skelett bleibt höchstens ein
   * Rest. Sie werden deshalb in ihrer echten Form als kleine Flächen ausgegeben. */
  const spots = new Uint8Array(W * H); let hasSpot = false;
  components(lines, W, H, 1, c => {
    let a = W, b = H, d = 0, e = 0, mx = 0, n = 0; for (const p of c) { const x = p % W, y = (p / W) | 0; if (x < a) a = x; if (x > d) d = x; if (y < b) b = y; if (y > e) e = y; if (D[p] > mx) mx = D[p]; n += sk[p]; }
    const thickness = 2 * mx - 1, long = Math.max(d - a, e - b) + 1;
    if (thickness > 4.2 * lw || (n > 2 && long > 1.5 * thickness)) return;
    hasSpot = true; for (const p of c) { spots[p] = 1; sk[p] = 0; }
  });
  if (hasSpot) list = list.filter(p => sk[p]);
  if (list.length > 50) { const v = list.map(p => D[p]).sort((a, b) => a - b); lw = Math.max(1.5, 2 * v[v.length >> 1] - 1); }
  const xy = p => [p % W, (p / W) | 0];

  /* Graph */
  say('Linien verfolgen');
  const deg = p => { let c = 0; for (const d of N) c += sk[p + d]; return c; };
  const nodeOf = new Map(), nodes = [], edges = new Set(), dots = [];
  for (const p of list) if (deg(p) !== 2 && !nodeOf.has(p)) {
    const g = deg(p), id = nodes.length, c = [p]; nodeOf.set(p, id);
    if (g >= 3) for (let q = 0; q < c.length; q++) for (const d of N) { const k = c[q] + d; if (sk[k] && !nodeOf.has(k) && deg(k) >= 3) { nodeOf.set(k, id); c.push(k); } }
    let x = 0, y = 0; for (const q of c) { const a = xy(q); x += a[0]; y += a[1]; }
    nodes.push({ p: [x / c.length, y / c.length], px: c, e: new Set() });
    if (!g) dots.push([x, y]);
  }
  const seen = new Uint8Array(W * H);
  const link = (a, b, pts) => { const e = { a, b, pts }; edges.add(e); nodes[a].e.add(e); nodes[b].e.add(e); return e; };
  nodes.forEach((nd, id) => { for (const s of nd.px) for (const d of N) {
    let c = s + d, pr = s; if (!sk[c] || seen[c] || nodeOf.has(c)) continue; const pts = [];
    for (;;) { seen[c] = 1; pts.push(xy(c)); let nx = -1; for (const e of N) { const k = c + e; if (sk[k] && k !== pr) { nx = k; break; } } if (nx < 0) break; pr = c; c = nx; if (nodeOf.has(c) || seen[c]) break; }
    if (nodeOf.has(c)) { const b = nodeOf.get(c); if (b === id && pts.length < lw) continue; link(id, b, [nd.p, ...pts, nodes[b].p]); }
  } });
  const loops = [];
  for (const p of list) if (!seen[p] && !nodeOf.has(p)) { const pts = []; let c = p; while (c >= 0) { seen[c] = 1; pts.push(xy(c)); let nx = -1; for (const e of N) if (sk[c + e] && !seen[c + e] && !nodeOf.has(c + e)) { nx = c + e; break; } c = nx; } if (pts.length > 4) loops.push(pts); }

  const drop = e => { edges.delete(e); nodes[e.a].e.delete(e); nodes[e.b].e.delete(e); };
  const ends = id => { let c = 0; for (const e of nodes[id].e) c += (e.a === id) + (e.b === id); return c; };
  const dissolve = id => { // Knoten mit nur zwei Armen auflösen
    if (ends(id) !== 2) return; const [e, f] = [...nodes[id].e];
    if (!f) { drop(e); loops.push(e.pts.slice(0, -1)); return; }
    const A = e.b === id ? e.pts : e.pts.slice().reverse(), B = f.a === id ? f.pts : f.pts.slice().reverse(), a = e.b === id ? e.a : e.b, b = f.a === id ? f.b : f.a;
    drop(e); drop(f); link(a, b, A.concat(B.slice(1)));
  };
  const contract = () => { for (let go = true; go;) { go = false; for (const e of edges) if (e.a !== e.b && ends(e.a) > 2 && ends(e.b) > 2 && plen(e.pts) < lw * 1.6) {
    const a = nodes[e.a], id = e.a, bi = e.b, b = nodes[bi], c = [(a.p[0] + b.p[0]) / 2, (a.p[1] + b.p[1]) / 2]; drop(e);
    for (const f of [...b.e]) { b.e.delete(f); if (f.a === bi) f.a = id; if (f.b === bi) f.b = id; a.e.add(f); }
    a.p = c; for (const f of a.e) { if (f.a === id) f.pts[0] = c; if (f.b === id) f.pts[f.pts.length - 1] = c; }
    go = true; break;
  } } };
  // Linien, die an einer schwarzen Fläche enden, sind keine Stummel
  const atFill = id => { if (!hasFill) return false; const [x, y] = nodes[id].p.map(Math.round); for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) if (region[(y + b) * W + x + a]) return true; return false; };
  // kurze Stummel (Artefakte des Skeletts an Außenecken) entfernen, kürzeste zuerst
  for (;;) {
    let best = null, bl = o.spur * lw;
    for (const e of edges) { if (e.a === e.b) continue; const la = ends(e.a) === 1, lb = ends(e.b) === 1; if (la === lb) continue; const j = la ? e.b : e.a; if (ends(j) < 3) continue; const l = plen(e.pts); if (l < bl && !atFill(la ? e.a : e.b)) { bl = l; best = [e, j]; } }
    if (!best) break; drop(best[0]); dissolve(best[1]);
  }
  // Lange Stummel in spitzen Zacken: zwei Linien laufen im V zusammen, davor verjüngt sich nur
  // noch die Spitze. Stummel weg, die Eckenerkennung setzt dort eine echte Spitze.
  const thick = p => D[Math.round(p[1]) * W + Math.round(p[0])];
  for (const e of [...edges]) {
    if (!edges.has(e) || e.a === e.b) continue; const la = ends(e.a) === 1, lb = ends(e.b) === 1; if (la === lb) continue;
    const id = la ? e.b : e.a; if (ends(id) !== 3 || plen(e.pts) > 5 * lw || atFill(la ? e.a : e.b)) continue;
    const dir = ([f, s]) => { const P = s ? f.pts.slice().reverse() : f.pts, k = Math.min(P.length - 1, Math.round(2.5 * lw)), j = Math.min(k >> 1, Math.round(.8 * lw)); return unit(P[k][0] - P[j][0], P[k][1] - P[j][1]); };
    const o3 = [...nodes[id].e].filter(f => f !== e).flatMap(f => [f.a === id && [f, 0], f.b === id && [f, 1]].filter(Boolean)).map(dir), q = dir([e, la ? 1 : 0]), dt = (a, b) => a[0] * b[0] + a[1] * b[1];
    const P = la ? e.pts.slice().reverse() : e.pts, mid = thick(P[Math.floor(P.length * .6)]), base = thick(P[Math.floor(P.length * .15)]);
    if (dt(o3[0], o3[1]) > .2 && dt(q, o3[0]) < -.5 && dt(q, o3[1]) < -.5 && mid < .8 * base) { drop(e); dissolve(id); }
  }
  contract();

  /* Kanten entrauschen und auf die exakte Strichmitte ziehen */
  const step = Math.max(1, lw / 4), cg = Math.max(2, Math.round(.65 * lw / step)), cc = Math.max(3, Math.round(.9 * lw / step));
  const val = (x, y) => { x = Math.max(0, Math.min(W - 1.001, x)); y = Math.max(0, Math.min(H - 1.001, y)); const i = x | 0, j = y | 0, k = j * W + i, f = x - i, g = y - j; return (G[k] * (1 - f) + G[k + 1] * f) * (1 - g) + (G[k + W] * (1 - f) + G[k + W + 1] * f) * g; };
  const cast = (p, d, mx) => { let pv = val(p[0], p[1]); if (pv >= T) return -1; for (let s = .5; s <= mx; s += .5) { const v = val(p[0] + d[0] * s, p[1] + d[1] * s); if (v >= T) return s - .5 * (v - T) / (v - pv || 1); pv = v; } return -1; };
  const center = (P, closed) => {
    P = gauss(resample(P, step, closed), 1.5, closed); const n = P.length;
    const Q = P.map((p, i) => {
      const a = closed ? P[(i + n - 1) % n] : P[Math.max(0, i - 1)], b = closed ? P[(i + 1) % n] : P[Math.min(n - 1, i + 1)], t = unit(b[0] - a[0], b[1] - a[1]), nn = [-t[1], t[0]];
      const u = cast(p, nn, lw * 1.3), v = cast(p, [-nn[0], -nn[1]], lw * 1.3); if (u < 0 || v < 0 || u + v > 1.6 * lw) return p;
      const s = (u - v) / 2; return Math.abs(s) > .6 * lw ? p : [p[0] + nn[0] * s, p[1] + nn[1] * s];
    });
    if (!closed) { Q[0] = P[0]; Q[n - 1] = P[n - 1]; }
    return gauss(Q, .8, closed);
  };
  for (const e of edges) e.pts = center(e.pts, false);

  /* An Kreuzungen die am besten fluchtenden Arme zu durchgehenden Linien verbinden */
  say('Kreuzungen auflösen');
  const partner = new Map(), key = (e, s) => { e.id = e.id || (key.n = (key.n || 0) + 1); return e.id * 2 + s; };
  nodes.forEach((nd, id) => {
    const arms = []; for (const e of nd.e) { if (e.a === id) arms.push([e, 0]); if (e.b === id) arms.push([e, 1]); } if (arms.length < 2) return;
    // Kosten einer Verbindung: Knick der verlängerten Tangenten + Sprung in der Krümmung.
    // So bleiben sich berührende Kreise Kreise, statt sich zu einer Wellenlinie zu verflechten.
    const inf = arms.map(([e, s]) => {
      const P = s ? e.pts.slice().reverse() : e.pts, a = Math.min(cg + 1, Math.floor(P.length * .3)), b = Math.min(P.length - 1, a + 2 * cc), c = (a + b) >> 1;
      const d1 = unit(P[c][0] - P[a][0], P[c][1] - P[a][1]), d2 = unit(P[b][0] - P[c][0], P[b][1] - P[c][1]), L = (b - a) / 2 * step;
      const leaf = ends(s ? e.a : e.b) === 1 && P.length < 14;
      let k = !leaf && b - a >= 6 ? Math.atan2(d1[0] * d2[1] - d1[1] * d2[0], d1[0] * d2[0] + d1[1] * d2[1]) / L : 0; k = Math.max(-.6 / lw, Math.min(.6 / lw, k));
      const w = -k * ((a + c) / 2 * step), d = [d1[0] * Math.cos(w) - d1[1] * Math.sin(w), d1[0] * Math.sin(w) + d1[1] * Math.cos(w)];
      return { d, k };
    });
    const cost = (i, j) => { const A = inf[i], B = inf[j], c = Math.max(-1, Math.min(1, -(A.d[0] * B.d[0] + A.d[1] * B.d[1]))); return [Math.acos(c), Math.abs(A.k + B.k) * lw * (arms.length > 3 ? 2.4 : .8)]; };
    const all = arms.map((_, i) => arms.map((_, j) => { const c = cost(i, j); return { t: c[0], c: c[0] + (arms.length > 3 ? 0 : c[0] * c[0] * .6) + c[1] }; }));
    let pick = [];
    if (arms.length === 4) { let b = Infinity; for (const m of [[0, 1, 2, 3], [0, 2, 1, 3], [0, 3, 1, 2]]) { const c = all[m[0]][m[1]].c + all[m[2]][m[3]].c; if (c < b) { b = c; pick = [[m[0], m[1]], [m[2], m[3]]]; } } }
    else {
      const prs = [], u = new Set(); for (let i = 0; i < arms.length; i++) for (let j = i + 1; j < arms.length; j++) prs.push([all[i][j].c, i, j]);
      prs.sort((a, b) => a[0] - b[0]); for (const [, i, j] of prs) if (!u.has(i) && !u.has(j)) { u.add(i); u.add(j); pick.push([i, j]); }
    }
    // Arme, die nur mit starkem Knick zusammenpassen, enden einzeln auf der durchgehenden Linie
    pick.sort((a, b) => all[a[0]][a[1]].c - all[b[0]][b[1]].c);
    pick.forEach(([i, j], n) => { if (n && all[i][j].t > .8) return; partner.set(key(...arms[i]), arms[j]); partner.set(key(...arms[j]), arms[i]); });
  });
  const inkAt = p => { const x = Math.round(p[0]), y = Math.round(p[1]); return x >= 0 && y >= 0 && x < W && y < H ? (region[y * W + x] ? 2 : mask[y * W + x]) : 0; };
  const chains = [], done = new Set();
  /* Lücke an einer Kreuzung schließen: glatt weiterlaufende Linien bekommen einen Bogen,
   * geknickte (z. B. Kanten eines Pakets) eine scharfe Ecke am Schnittpunkt der Tangenten. */
  const bridge = (P, A, B, forced, id) => {
    const m = cc + 1; if (A.length < 3 || B.length < 3) return;
    const a = A[A.length - 1], b = B[0], G = dist(a, b); if (G < step) return;
    const ka = Math.min(m, A.length - 1), kb = Math.min(m, B.length - 1), a1 = A[A.length - 1 - (ka >> 1 || 1)], a2 = A[A.length - 1 - ka], b1 = B[kb >> 1 || 1], b2 = B[kb];
    const ta = unit(a[0] - a1[0], a[1] - a1[1]), ta0 = unit(a1[0] - a2[0], a1[1] - a2[1]), tb = unit(b1[0] - b[0], b1[1] - b[1]), tb0 = unit(b2[0] - b1[0], b2[1] - b1[1]);
    const tn = (p, q) => Math.atan2(p[0] * q[1] - p[1] * q[0], p[0] * q[0] + p[1] * q[1]), full = tn(ta, tb), sg = Math.sign(full);
    const curv = ka >= 4 && kb >= 4 ? Math.max(0, sg * (tn(ta0, ta) / (ka / 2 * step) + tn(tb, tb0) / (kb / 2 * step)) / 2) : 0;
    const la = unit(a[0] - a2[0], a[1] - a2[1]), lb = unit(b2[0] - b[0], b2[1] - b[1]), cr = la[0] * lb[1] - la[1] * lb[0], turn = Math.abs(tn(la, lb)) * 180 / Math.PI;
    const excess = turn - curv * (G + (ka + kb) / 2 * step) * 180 / Math.PI;
    // biegen sich beide Arme schon vor der Kreuzung gleichsinnig, ist es ein Bogen und keine Ecke
    const bend = (Q, o) => { const n = Math.min(Q.length - 1, 2 * cc + 2), at = i => o ? Q[Q.length - 1 - i] : Q[i], h = n >> 1; if (h < 2) return 0; const p = at(0), q = at(h), w = at(n);
      const d = o ? tn([q[0] - w[0], q[1] - w[1]], [p[0] - q[0], p[1] - q[1]]) : tn([q[0] - p[0], q[1] - p[1]], [w[0] - q[0], w[1] - q[1]]); return sg * d / (h * step) * lw; };
    const arc = bend(A, true) > .13 && bend(B, false) > .13;
    if (!arc && excess > 24 && o.cornerRadius > 0 && Math.abs(cr) > .2) {
      const dx = b[0] - a[0], dy = b[1] - a[1], s = (dx * lb[1] - dy * lb[0]) / cr, t = (dx * la[1] - dy * la[0]) / cr; // a+la*s = b+lb*t
      const x = [a[0] + la[0] * s, a[1] + la[1] * s];
      if (s > 0 && t < 0 && s < 2 * G && -t < 2 * G && inkAt(x)) { P.push(x); forced.push(x); return; }
    }
    if (Math.abs(full) < 2) { const k = Math.round(G / step), l = G * (1 + Math.abs(full) * .15); const cu = [];
      for (let i = 1; i < k; i++) { const t = i / k, t2 = t * t, t3 = t2 * t, h = [2 * t3 - 3 * t2 + 1, t3 - 2 * t2 + t, 3 * t2 - 2 * t3, t3 - t2]; cu.push([0, 1].map(j => h[0] * a[j] + h[1] * ta[j] * l + h[2] * b[j] + h[3] * tb[j] * l)); }
      // der Bogen darf nicht über die Kreuzung hinausschießen (sich berührende Kreise)
      const e = unit(b[0] - a[0], b[1] - a[1]), dep = p => (p[0] - a[0]) * -e[1] + (p[1] - a[1]) * e[0]; let dm = 0; for (const p of cu) if (Math.abs(dep(p)) > Math.abs(dm)) dm = dep(p);
      const lim = Math.max(0, dep(nodes[id].p) * Math.sign(dm) - (ends(id) > 3 ? .35 * lw : 0)), sc = Math.abs(dm) > lim + .1 * lw ? lim / Math.abs(dm) : 1;
      for (const p of cu) { const w = dep(p) * (sc - 1); P.push([p[0] - e[1] * w, p[1] + e[0] * w]); } }
  };
  const walk = (e, s) => { // startet am Ende s von e
    const P = [], forced = []; let prev = null, head = null, closed = false, first = e, fs = s, startNode = s ? e.b : e.a, endNode;
    for (;;) {
      done.add(e); let q = s ? e.pts.slice().reverse() : e.pts.slice();
      const na = s ? e.b : e.a, nb = s ? e.a : e.b, ws = q.map(thick).sort((x, y) => x - y), own = ws[ws.length >> 1] * 1.14 + .3;
      // so weit kürzen, wie die Kreuzung den Strich verdickt
      const t = (nd, at) => { if (ends(nd) < 2) return 0; let k = Math.round(.75 * lw / step); while (k < 4.5 * lw / step && k < q.length && thick(at(k)) > own) k++; if (k > Math.round(.75 * lw / step)) k += 2; return Math.min(k, Math.floor(q.length * .3)); };
      const c0 = t(na, k => q[k]), c1 = t(nb, k => q[q.length - 1 - k]); q = q.slice(c0, q.length - c1); if (prev) bridge(P, prev, q, forced, na); else head = q; prev = q; for (const z of q) P.push(z);
      const nx = partner.get(key(e, 1 - s)); endNode = nb;
      if (!nx) break; if (nx[0] === first && nx[1] === fs) { closed = true; bridge(P, q, head, forced, nb); break; }
      if (done.has(nx[0])) break; e = nx[0]; s = nx[1];
    }
    chains.push({ P, closed, startNode, endNode, forced });
  };
  for (const e of edges) for (const s of [0, 1]) if (!done.has(e) && !partner.has(key(e, s))) walk(e, s);
  for (const e of edges) if (!done.has(e)) walk(e, 0);
  for (const l of loops) chains.push({ P: center(l, true), closed: true });

  /* Ecken + Glätten */
  say('Ecken erkennen und Kurven glätten');
  // dünnere Linien haben entsprechend kleinere Eckrundungen
  const wAt = p => 2 * D[Math.max(0, Math.min(H - 1, Math.round(p[1]))) * W + Math.max(0, Math.min(W - 1, Math.round(p[0])))] - 1;
  const localR = (a, b) => o.cornerRadius * Math.max(.45 * lw, Math.min(lw, 1.4 * (wAt(a) + wAt(b)) / 2));
  // Wie weit ragt die Gehrungsspitze einer Ecke x über das Schwarz hinaus? Zu weit: war rund.
  // Etwas zu weit: Ecke zurücknehmen, sodass sie spitz bleibt, aber dort endet, wo das Original endet.
  const reach = (p, b, x, half, l, m) => {
    let e = 0; while (e < 5 * lw && inkAt([p[0] + b[0] * e, p[1] + b[1] * e])) e += .5;
    const miter = Math.max(.4 * lw, Math.min(lw, (wAt(l) + wAt(m)) / 2)) / 2 / Math.max(.26, Math.sin(half)), along = (x[0] - p[0]) * b[0] + (x[1] - p[1]) * b[1], over = along + miter - e;
    if (over > .8 * lw * o.cornerRadius / .8) return null;
    const back = Math.max(0, Math.min(over - .45 * lw, along)); return [x[0] - b[0] * back, x[1] - b[1] * back];
  };
  const sig = o.smooth * lw / step, paths = [];
  for (const c of chains) {
    if (c.P.length < 2) continue;
    if (!c.closed) for (const s of [0, 1]) { // freie Enden bis zur echten Strichspitze führen
      if (s) c.P.reverse(); const id = s ? c.endNode : c.startNode;
      if (ends(id) === 1 && c.P.length > 3) {
        const k = Math.min(4, c.P.length - 2), b = c.P[k], j = Math.min(c.P.length - 1, k + 5), d = unit(b[0] - c.P[j][0], b[1] - c.P[j][1]); let L = 0, hit = 0;
        while (L < 4 * lw) { const v = inkAt([b[0] + d[0] * L, b[1] + d[1] * L]); if (v === 2) { hit = 1; break; } if (!v) break; L += .5; }
        const x = b[0] + d[0] * L, y = b[1] + d[1] * L, edge = x < 2 || y < 2 || x > W - 3 || y > H - 3;
        L += hit || edge ? lw * .6 : -lw * .5;
        if (L > 0 && L < 4 * lw) c.P.splice(0, k, [b[0] + d[0] * L, b[1] + d[1] * L]);
      }
      if (s) c.P.reverse();
    }
    c.P = resample(c.P, step, c.closed);
    const L = plen(c.P); c.corners = findCorners(c.P, c.closed, o.cornerAngle, cg, cc, localR, c.forced, reach);
    c.secs = toSections(c.P, c.closed, c.corners, sig, cg);
    if (L < .3 * lw) c.dot = true;
  }
  // abzweigende Linien exakt auf die durchgehende Linie führen
  const near = new Map(); chains.forEach(c => { if (c.secs) c.secs.forEach(s => s.pts.forEach((p, i) => { const k = ((p[0] / 64) | 0) + ',' + ((p[1] / 64) | 0); if (!near.has(k)) near.set(k, []); near.get(k).push([c, s, i]); })); });
  const around = (p, r) => { const a = []; for (let x = ((p[0] - r) / 64) | 0; x <= (p[0] + r) / 64; x++) for (let y = ((p[1] - r) / 64) | 0; y <= (p[1] + r) / 64; y++) for (const q of near.get(x + ',' + y) || []) if (dist(q[1].pts0 ? q[1].pts0[q[2]] : q[1].pts[q[2]], p) < r) a.push(q); return a; };
  chains.forEach(c => c.secs && c.secs.forEach(s => s.pts0 = s.pts.slice()));
  for (const c of chains) if (c.secs && !c.closed) for (const s of [0, 1]) {
    const id = s ? c.endNode : c.startNode; if (ends(id) < 2) continue;
    const sec = c.secs[s ? c.secs.length - 1 : 0], P = s ? sec.pts.slice().reverse() : sec.pts.slice(), j = Math.min(P.length - 1, 7), d = unit(P[0][0] - P[j][0], P[0][1] - P[j][1]);
    let hit = null, hd = 0, best = 2.5 * lw, nr = null, nd = 2.5 * lw;
    for (const [cc, ss, i] of around(nodes[id].p, 3.5 * lw)) {
      if (cc === c && (ss === sec) && (s ? ss.pts0.length - i : i) < 12) continue;
      const a = ss.pts0[i], b = ss.pts0[i + 1] || (ss.loop ? ss.pts0[0] : null), q = dist(a, nodes[id].p); if (q < nd) { nd = q; nr = a; } if (!b) continue;
      const ex = b[0] - a[0], ey = b[1] - a[1], cr = d[0] * ey - d[1] * ex; if (Math.abs(cr) < 1e-6) continue;
      const wx = a[0] - P[0][0], wy = a[1] - P[0][1], t = (wx * ey - wy * ex) / cr, u = (wx * d[1] - wy * d[0]) / cr;
      if (u >= -.05 && u <= 1.05 && t > -lw && t < 4 * lw) { const x = [P[0][0] + d[0] * t, P[0][1] + d[1] * t], q = dist(x, nodes[id].p); if (q < best) { best = q; hd = t; hit = x; } }
    }
    (c.att = c.att || [0, 0])[s] = 1; const e = hit || nr || nodes[id].p; let cut = 0; while (hit && hd < 0 && cut < P.length - 2 && dist(P[cut], P[0]) <= -hd) cut++;
    const Q = [e, ...P.slice(cut)]; sec.pts = resample(s ? Q.reverse() : Q, step);
  }

  /* Ausgabe */
  say('Kurven schreiben');
  const f = v => String(Math.round(v * 100) / 100), pt = p => f((p[0] + .5) / S) + ' ' + f((p[1] + .5) / S);
  const err = Math.max(.35, .09 * lw); let nodesOut = 0, cornerCount = 0;
  // geo: dieselben Kurven als Zahlen (px im Ausgangsbild), z. B. für die Laser-Ausgabe
  const geo = { lines: [], fills: [] }, gp = p => [(p[0] + .5) / S, (p[1] + .5) / S];
  const toPath = (secs, closed, sink) => {
    let d = ''; const all = [];
    secs.forEach((s, i) => { let P = s.pts; if (s.loop) P = P.concat([P[0]]); const B = fitSection(P, err, s.loop); if (!B.length) return; if (!d) d = 'M' + pt(B[0][0]);
      for (const b of B) { nodesOut++; all.push(b.map(gp)); const L = dist(b[0], b[3]), off = q => Math.abs((q[0] - b[0][0]) * (b[3][1] - b[0][1]) - (q[1] - b[0][1]) * (b[3][0] - b[0][0])) / (L || 1);
        d += L > 0 && off(b[1]) < .12 && off(b[2]) < .12 ? 'L' + pt(b[3]) : 'C' + pt(b[1]) + ' ' + pt(b[2]) + ' ' + pt(b[3]); } });
    if (all.length) sink(all);
    return d && closed ? d + 'Z' : d;
  };
  for (const c of chains) if (c.secs) { cornerCount += c.corners.length; const d = toPath(c.secs, c.closed, b => geo.lines.push({ b, closed: !!c.closed, att: c.att || [0, 0] })); if (d) paths.push(d); }
  for (const p of dots) { paths.push('M' + pt(p) + 'h.01'); }

  const fillPaths = [], outPaths = [];
  const trail = (m, sink, list, soft, R, g, c, gap, sub, fine = 1) => { for (const L of contours(m, W, H, sub && G, T)) {
    const P = gauss(resample(L.map(p => [p[0] - .5, p[1] - .5]), step * fine, true), soft, true); if (P.length < 6) continue;
    const cs = findCorners(P, true, Math.max(40, o.cornerAngle), g, c, o.cornerRadius * lw * R);
    list.push(toPath(toSections(P, true, cs, sig * .7 / fine, gap), true, sink));
  } };
  if (hasFill) trail(region, b => geo.fills.push(b), fillPaths, 1.2, .35, 2, 4, 1);
  if (hasSpot) for (const L of contours(spots, W, H, G, T)) { // fein abtasten, sonst schrumpft die Glättung kleine Punkte
    const Q = L.map(p => [p[0] - .5, p[1] - .5]), len = plen(Q.concat([Q[0]])), P = gauss(resample(Q, Math.min(step, len / 32), true), 1.2, true);
    const cs = findCorners(P, true, Math.max(40, o.cornerAngle), 2, 4, o.cornerRadius * .35 * Math.min(lw, len / (2 * Math.PI)));
    const d = toPath(toSections(P, true, cs, Math.min(1, sig * .7), 1), true, b => geo.fills.push(b)); if (d) fillPaths.push(d);
  }
  if (o.variable) { say('Strichbreiten übernehmen'); geo.outline = []; trail(mask, b => geo.outline.push(b), outPaths, .7, .35, 3, 6, 2, true, .6); }
  const measured = lw / S, sw = o.strokeWidth || Math.round(measured * 100) / 100;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">\n`;
  if (o.background) svg += `<rect width="${w}" height="${h}" fill="${o.background}"/>\n`;
  if (o.variable) svg += `<path id="striche" fill="${o.color}" fill-rule="evenodd" d="${outPaths.join('')}"/>\n</svg>\n`;
  else {
  if (fillPaths.length) svg += `<path id="flaechen" fill="${o.color}" fill-rule="evenodd" d="${fillPaths.join('')}"/>\n`;
  svg += `<g id="linien" fill="none" stroke="${o.color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="miter" stroke-miterlimit="4">\n` + paths.map(d => `<path d="${d}"/>`).join('\n') + '\n</g>\n</svg>\n';
  }
  return { svg, geo, w, h, stats: { paths: paths.length, fills: fillPaths.length, segments: nodesOut, corners: cornerCount, measured, strokeWidth: sw, threshold: T, scale: S } };
}

/* Umrisse einer Maske als geschlossene Polygone (Pixelkanten) */
function contours(m, W, H, G, T) {
  // Mit Graubild: Kantenmitte dorthin schieben, wo die Helligkeit den Schwellwert kreuzt
  const edge = (a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], x = dx ? Math.min(a[0], b[0]) : a[0], y = dy ? Math.min(a[1], b[1]) : a[1];
    // schwarz liegt rechts der Laufrichtung
    const ix = dx ? x : dy > 0 ? x - 1 : x, iy = dy ? y : dx > 0 ? y : y - 1, ox = dx ? x : dy > 0 ? x : x - 1, oy = dy ? y : dx > 0 ? y - 1 : y;
    let t = .5; if (ox >= 0 && oy >= 0 && ox < W && oy < H) { const g = G[iy * W + ix], h = G[oy * W + ox]; if (g < T && h >= T) t = (T - g) / (h - g); }
    return [ix + .5 + (ox - ix) * t, iy + .5 + (oy - iy) * t];
  };
  const nx = new Map(), add = (a, b) => { const l = nx.get(a); if (l) l.push(b); else nx.set(a, [b]); }, V = W + 1;
  for (let y = 0; y < H; y++) for (let x = 0, k = y * W; x < W; x++, k++) if (m[k]) {
    const a = y * V + x;
    if (!y || !m[k - W]) add(a, a + 1); if (x === W - 1 || !m[k + 1]) add(a + 1, a + 1 + V);
    if (y === H - 1 || !m[k + W]) add(a + V + 1, a + V); if (!x || !m[k - 1]) add(a + V, a);
  }
  const out = [];
  for (const [s, l] of nx) while (l.length) { const P = []; let c = s; do { P.push([c % V, (c / V) | 0]); const q = nx.get(c); c = q.pop(); } while (c !== s); out.push(G ? P.map((p, i) => edge(p, P[(i + 1) % P.length])) : P); }
  return out;
}

/* RGBA (z. B. aus Canvas) -> Graustufen, Transparenz auf Weiß */
function toGray(rgba) {
  const g = new Uint8Array(rgba.length / 4);
  for (let i = 0, k = 0; k < g.length; i += 4, k++) { const a = rgba[i + 3] / 255; g[k] = 255 + a * (.299 * rgba[i] + .587 * rgba[i + 1] + .114 * rgba[i + 2] - 255) + .5; }
  return g;
}

root.LineTracer = { trace, toGray, autoThreshold: otsu, DEFAULTS };
if (typeof module !== 'undefined') module.exports = root.LineTracer;
})(typeof self !== 'undefined' ? self : globalThis);
