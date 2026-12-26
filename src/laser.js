/* Laser-Ausgabe aus den Kurven von tracer.js. Alle Maße in mm.
 *  linie:   Mittellinien zum Abfahren. Abzweige enden kurz vor der Hauptlinie, fast
 *           deckungsgleiche und winzige Linien entfallen, Reihenfolge mit kurzen Leerwegen.
 *  flaeche: Striche werden zu Flächen gleicher Breite verschmolzen, dazu ein Umriss.
 * Jeder Arbeitsgang hat eine eigene Farbe, damit er sich im Laserprogramm auswählen lässt. */
(function (root) {
'use strict';
const CL = typeof module !== 'undefined' && module.exports ? require('clipper-lib') : root.ClipperLib;
const DEFAULTS = { mode: 'linie', widthMm: 200, beam: .14, strokeMm: .8, variable: false, minStrokeMm: .3, growMm: 0, minGap: .25, minLen: .6 };
const COLORS = { linie: '#000000', flaeche: '#0000ff', umriss: '#ff0000' };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const split = (b, t) => { const p = mix(b[0], b[1], t), q = mix(b[1], b[2], t), r = mix(b[2], b[3], t), s = mix(p, q, t), u = mix(q, r, t), m = mix(s, u, t); return [[b[0], p, s, m], [m, u, r, b[3]]]; };
const at = (b, t) => split(b, t)[0][3];
const f = v => String(Math.round(v * 1000) / 1000);
/* Punkte entlang der Kurve; jeder merkt sich Segment und Parameter */
function sample(B, step) {
  const o = []; let len = 0;
  B.forEach((b, i) => { const L = dist(b[0], b[1]) + dist(b[1], b[2]) + dist(b[2], b[3]), n = Math.max(2, Math.ceil(L / step)); for (let k = i ? 1 : 0; k <= n; k++) { const p = at(b, k / n); if (o.length) len += dist(p, o[o.length - 1].p); o.push({ p, i, t: k / n, s: len }); } });
  return o;
}
function sub(B, a, b) { // Teilstück zwischen zwei Abtastpunkten
  const o = []; for (let i = a.i; i <= b.i; i++) { let c = B[i], t0 = i === a.i ? a.t : 0, t1 = i === b.i ? b.t : 1; if (t1 - t0 < 1e-6) continue; if (t1 < 1) c = split(c, t1)[0]; if (t0 > 0) c = split(c, t0 / t1)[1]; o.push(c); } return o;
}
const straight = b => { const L = dist(b[0], b[3]) || 1, h = q => Math.abs((q[0] - b[0][0]) * (b[3][1] - b[0][1]) - (q[1] - b[0][1]) * (b[3][0] - b[0][0])) / L; return h(b[1]) < .004 && h(b[2]) < .004; };
const P = p => f(p[0]) + ' ' + f(p[1]);
const pathD = (B, closed) => 'M' + P(B[0][0]) + B.map(b => straight(b) ? 'L' + P(b[3]) : 'C' + P(b[1]) + ' ' + P(b[2]) + ' ' + P(b[3])).join('') + (closed ? 'Z' : '');
const rev = B => B.slice().reverse().map(b => b.slice().reverse());

function build(geo, w, h, options) {
  const o = Object.assign({}, DEFAULTS); for (const k in options || {}) if (options[k] != null) o[k] = options[k];
  const k = o.widthMm / w, sc = B => B.map(b => b.map(p => [p[0] * k, p[1] * k])), H = h * k, stats = { widthMm: o.widthMm, heightMm: H };
  const lines = geo.lines.map(l => ({ b: sc(l.b), closed: l.closed, att: l.att })), fills = geo.fills.map(sc);
  const out = [];
  const group = (id, c, fill, ds) => { if (ds.length) out.push(`<g id="${id}" ${fill ? `fill="${c}" fill-rule="evenodd" stroke="none"` : `fill="none" stroke="${c}" stroke-width="${o.beam}" stroke-linecap="round" stroke-linejoin="round"`}>\n${ds.map(d => `<path d="${d}"/>`).join('\n')}\n</g>`); };

  /* Clipper: ganzzahlige Polygone in 0,1 µm */
  const Q = 1e4, flat = B => { // Kurven nur so fein teilen, dass sie höchstens 0,008 mm abweichen
    const o = [{ X: Math.round(B[0][0][0] * Q), Y: Math.round(B[0][0][1] * Q) }];
    for (const b of B) { const d = Math.max(Math.hypot(b[0][0] - 2 * b[1][0] + b[2][0], b[0][1] - 2 * b[1][1] + b[2][1]), Math.hypot(b[1][0] - 2 * b[2][0] + b[3][0], b[1][1] - 2 * b[2][1] + b[3][1])), n = Math.max(1, Math.ceil(Math.sqrt(.75 * d / .008)));
      for (let i = 1; i <= n; i++) { const p = at(b, i / n), X = Math.round(p[0] * Q), Y = Math.round(p[1] * Q), l = o[o.length - 1]; if (X !== l.X || Y !== l.Y) o.push({ X, Y }); } }
    return o;
  };
  const offset = (polys, d) => { const c = new CL.ClipperOffset(3, .004 * Q), r = new CL.Paths(); c.AddPaths(polys, CL.JoinType.jtMiter, CL.EndType.etClosedPolygon); c.Execute(r, d * Q); return r; };
  const fillPolys = () => fills.length ? CL.Clipper.SimplifyPolygons(fills.map(flat), CL.PolyFillType.pftEvenOdd) : [];
  const poly = ps => CL.Clipper.CleanPolygons(ps, .01 * Q).filter(p => p.length > 2 && Math.abs(CL.Clipper.Area(p)) > .01 * Q * Q);
  const polyD = p => { let d = '', x = 0, y = 0; p.forEach((q, i) => { const X = Math.round(q.X / 10), Y = Math.round(q.Y / 10); d += i ? (i === 1 ? 'l' : ' ') + f((X - x) / 1000) + ' ' + f((Y - y) / 1000) : 'M' + f(X / 1000) + ' ' + f(Y / 1000); x = X; y = Y; }); return d + 'z'; };

  if (o.mode === 'flaeche') {
    // variabel: Originalumrisse; die Mittellinien mit Mindestbreite halten Haarlinien sichtbar
    const vary = o.variable && geo.outline, sw = vary ? o.minStrokeMm : o.strokeMm;
    // Alles um die halbe Brennbreite schmaler, damit die gebrannte Kante auf dem gewünschten Maß liegt.
    // Dünne Striche behalten dabei einen Kern, sonst würden sie verschwinden.
    const inset = Math.min(o.beam / 2, sw * .4), c = new CL.ClipperOffset(4, .004 * Q), s = new CL.Paths();
    for (const l of lines) { const p = flat(l.b); if (l.closed) p.pop(); c.AddPath(p, CL.JoinType.jtMiter, l.closed ? CL.EndType.etClosedLine : CL.EndType.etOpenRound); }
    c.Execute(s, Math.max(.02, sw / 2 - inset) * Q);
    const u = new CL.Clipper(), all = new CL.Paths(); u.AddPaths(s, CL.PolyType.ptSubject, true);
    const solid = vary ? CL.Clipper.SimplifyPolygons(geo.outline.map(sc).map(flat), CL.PolyFillType.pftEvenOdd) : fillPolys(), d = (vary ? o.growMm / 2 : 0) - o.beam / 2;
    if (solid.length) u.AddPaths(offset(solid, d), CL.PolyType.ptSubject, true);
    u.Execute(CL.ClipType.ctUnion, all, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero);
    const edge = poly(all), body = poly(offset(edge, -Math.min(o.beam * .4, sw * .15)));
    // ein gemeinsamer Pfad, sonst würden Löcher zugefüllt
    group('1-flaeche', COLORS.flaeche, true, body.length ? [body.map(polyD).join('')] : []);
    group('2-umriss', COLORS.umriss, false, edge.map(polyD));
    stats.outlines = edge.length;
  } else {
    const gap = o.beam * .8, info = lines.map(l => { const s = sample(l.b, .08); return { l, s, len: s.length ? s[s.length - 1].s : 0 }; }).sort((a, b) => b.len - a.len);
    const G = new Map(), key = (x, y) => x * 65536 + y, cell = Math.max(o.minGap, .1), dir = (s, i) => { const a = s[Math.max(0, i - 2)].p, b = s[Math.min(s.length - 1, i + 2)].p, L = dist(a, b) || 1; return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; };
    let kept = [], small = 0, doubled = 0;
    for (const { l, s, len } of info) {
      if (len < o.minLen) { small++; continue; }
      // Ende einer Abzweigung zurücknehmen
      const lo = l.att[0] ? gap : 0, hi = len - (l.att[1] ? gap : 0), dup = s.map((q, i) => {
        if (!(o.minGap > 0)) return false; const d = dir(s, i), X = Math.floor(q.p[0] / cell), Y = Math.floor(q.p[1] / cell);
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const e of G.get(key(X + a + 8, Y + b + 8)) || []) if (dist(e.p, q.p) < o.minGap && Math.abs(e.d[0] * d[0] + e.d[1] * d[1]) > .85) return true; return false;
      });
      const parts = []; let st = -1;
      for (let i = 0; i <= s.length; i++) {
        const ok = i < s.length && s[i].s >= lo - 1e-9 && s[i].s <= hi + 1e-9;
        let bad = !ok; if (ok && dup[i]) { let a = i, b = i; while (a > 0 && dup[a - 1]) a--; while (b < s.length - 1 && dup[b + 1]) b++; bad = s[b].s - s[a].s > 2 * o.minGap; }
        if (!bad && st < 0) st = i; if (bad && st >= 0) { parts.push([st, i - 1]); st = -1; }
      }
      const whole = parts.length === 1 && parts[0][0] === 0 && parts[0][1] === s.length - 1;
      if (!whole && dup.some(Boolean)) doubled += +(parts.length !== 1 || s[parts[0][1]].s - s[parts[0][0]].s < hi - lo - .2);
      for (const [a, b] of parts) { if (s[b].s - s[a].s < o.minLen && !whole) { continue; } kept.push({ b: whole ? l.b : sub(l.b, s[a], s[b]), closed: whole && l.closed });
        for (let i = a; i <= b; i++) { const c = key(Math.floor(s[i].p[0] / cell) + 8, Math.floor(s[i].p[1] / cell) + 8); if (!G.has(c)) G.set(c, []); G.get(c).push({ p: s[i].p, d: dir(s, i) }); } }
    }
    kept = kept.filter(q => q.b.length);
    // Reihenfolge: immer zur nächstgelegenen Linie, Linien dürfen umgedreht werden
    const travel = L => { let c = [0, 0], t = 0; for (const q of L) { t += dist(c, q.b[0][0]); c = q.closed ? q.b[0][0] : q.b[q.b.length - 1][3]; } return t; };
    stats.travelBefore = travel(lines); const todo = kept.slice(), done = []; let c = [0, 0];
    while (todo.length) {
      let bi = 0, bd = Infinity, br = false; todo.forEach((q, i) => { const a = dist(c, q.b[0][0]), z = q.closed ? Infinity : dist(c, q.b[q.b.length - 1][3]); if (a < bd) { bd = a; bi = i; br = false; } if (z < bd) { bd = z; bi = i; br = true; } });
      const q = todo.splice(bi, 1)[0]; if (br) q.b = rev(q.b); done.push(q); c = q.closed ? q.b[0][0] : q.b[q.b.length - 1][3];
    }
    stats.travel = travel(done); stats.lines = done.length; stats.removedSmall = small; stats.removedDouble = doubled;
    const fp = fillPolys(), body = poly(offset(fp, -o.beam * .9)), edge = poly(offset(fp, -o.beam / 2));
    group('1-flaeche', COLORS.flaeche, true, body.length ? [body.map(polyD).join('')] : []);
    group('2-umriss', COLORS.umriss, false, edge.map(polyD));
    group('3-linien', COLORS.linie, false, done.map(q => pathD(q.b, q.closed)));
    stats.outlines = edge.length;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${f(o.widthMm)}mm" height="${f(H)}mm" viewBox="0 0 ${f(o.widthMm)} ${f(H)}">\n${out.join('\n')}\n</svg>\n`;
  return { svg, stats };
}
root.LaserSVG = { build, DEFAULTS, COLORS };
if (typeof module !== 'undefined' && module.exports) module.exports = root.LaserSVG;
})(typeof self !== 'undefined' ? self : globalThis);
