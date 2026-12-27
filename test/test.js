'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..'), { trace, toGray } = require('../src/tracer.js'), { build } = require('../src/laser.js'), { neuer, pruefen } = require('../src/version.js');
/* Quadratrahmen mit 8 px Strich */
const rahmen = () => { const g = new Uint8Array(120 * 100).fill(255); for (let y = 20; y < 80; y++) for (let x = 20; x < 100; x++) if (x < 28 || x >= 92 || y < 28 || y >= 72) g[y * 120 + x] = 0; return g; };

test('Rahmen wird eine geschlossene Linie mit vier spitzen Ecken', () => {
  const r = trace(rahmen(), 120, 100, {});
  assert.equal(r.stats.paths, 1); assert.equal(r.stats.corners, 4); assert.ok(Math.abs(r.stats.measured - 8) <= 1, 'Strichstärke ' + r.stats.measured);
  assert.match(r.svg, /stroke-linejoin="miter"/);
});
test('Sternspitzen bleiben in jeder Lage spitz', async () => {
  const sharp = require('sharp');
  for (const lw of [5, 14]) for (const r of [0, 9, 27, 54]) {
    const P = [...Array(10)].map((_, i) => { const q = i % 2 ? 42 : 110, a = (i * 36 + r - 90) * Math.PI / 180; return [150 + q * Math.cos(a), 150 + q * Math.sin(a)]; });
    const g = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#fff"/><path d="M${P.map(p => p.join(' ')).join('L')}Z" fill="none" stroke="#000" stroke-width="${lw}" stroke-miterlimit="10"/></svg>`)).grayscale().raw().toBuffer();
    const e = trace(new Uint8Array(g), 300, 300, {}).geo.lines.flatMap(l => l.b.flatMap(b => [b[0], b[3]]));
    P.forEach((p, i) => { const d = Math.min(...e.map(q => Math.hypot(q[0] - p[0], q[1] - p[1]))); assert.ok(d < lw * .45, `Strich ${lw}, Drehung ${r}, Ecke ${i}: ${d.toFixed(1)} px daneben`); });
  }
});
test('Punkte bleiben in jeder Größe erhalten, auch für den Laser', () => {
  for (const f of [.7, 1, 1.5, 2, 3, 3.5, 5]) for (const fills of [true, false]) {
    if (!fills && f > 4) continue; // große Flächen sind dann ausdrücklich abgewählt
    const W = 400, H = 300, lw = 8, g = new Uint8Array(W * H).fill(255), P = [], R = f * lw / 2;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) P.push([80 + i * 80 + i * .3, 70 + j * 80 + j * .4]);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const e = Math.min(x, y, W - 1 - x, H - 1 - y); if (e >= 10 && e < 10 + lw) g[y * W + x] = 0;
      for (const p of P) { const c = Math.max(0, Math.min(1, R + .5 - Math.hypot(x + .5 - p[0], y + .5 - p[1]))); if (c) g[y * W + x] = 255 * (1 - c); }
    }
    const r = trace(g, W, H, { fills }), wo = `Größe ${f}, Flächen ${fills}`;
    assert.equal(r.stats.paths, 1, wo); assert.equal(r.geo.fills.length, P.length, wo);
    for (const p of P) assert.ok(r.geo.fills.some(b => b.every(c => Math.abs(Math.hypot(c[0][0] - p[0], c[0][1] - p[1]) - R) < .15 * R + .3)), wo + ': Lage oder Durchmesser falsch');
    const l = build(r.geo, W, H, { mode: 'linie' }); assert.equal(l.stats.outlines, P.length, wo);
  }
});
test('Leeres Bild ergibt keine Linien', () => { const r = trace(new Uint8Array(6400).fill(255), 80, 80, {}); assert.equal(r.stats.paths + r.stats.fills, 0); });
test('Laser-Ausgabe hat Maße und getrennte Farben', () => {
  const r = trace(rahmen(), 120, 100, {}), l = build(r.geo, r.w, r.h, { mode: 'linie', widthMm: 60 }), f = build(r.geo, r.w, r.h, { mode: 'flaeche', widthMm: 60, strokeMm: 4 });
  assert.match(l.svg, /width="60mm" height="50mm"/); assert.match(l.svg, /#000000/);
  assert.match(f.svg, /id="1-flaeche"[^>]*#0000ff/); assert.match(f.svg, /id="2-umriss"[^>]*#ff0000/); assert.equal(f.stats.outlines, 2);
});
test('Beispielbild läuft durch, Kommandozeile schreibt eine SVG', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'linien-'));
  execFileSync(process.execPath, [path.join(root, 'cli.js'), path.join(root, 'assets/beispiel.png'), '-o', d, '--laser', 'linie']);
  assert.match(fs.readFileSync(path.join(d, 'beispiel.svg'), 'utf8'), /^<svg [^]*<\/svg>\s*$/);
});
test('Versionsvergleich', () => {
  assert.ok(neuer('v1.0.1', '1.0.0')); assert.ok(neuer('1.10.0', '1.9.9')); assert.ok(neuer('v2.0', '1.9.9'));
  assert.ok(!neuer('v1.0.0', '1.0.0')); assert.ok(!neuer('0.9.9', '1.0.0')); assert.ok(!neuer('quatsch', '1.0.0'));
});
test('Versionsprüfung wertet die Antwort von GitHub aus', async () => {
  const antwort = (status, d) => async u => { assert.equal(u, 'https://api.github.com/repos/a/b/releases/latest'); return { status, ok: status === 200, json: async () => d }; };
  assert.deepEqual(await pruefen('a/b', '1.0.0', antwort(200, { tag_name: 'v1.2.0' })), { neu: true, version: '1.2.0', url: 'https://github.com/a/b/releases/latest' });
  assert.equal((await pruefen('a/b', '1.2.0', antwort(200, { tag_name: 'v1.2.0' }))).neu, false);
  for (const s of [403, 404, 500]) assert.ok((await pruefen('a/b', '1.0.0', antwort(s))).fehler);
  assert.ok((await pruefen('a/b', '1.0.0', async () => { throw new Error('offline'); })).fehler);
});
test('app/index.html wird vollständig gebaut', () => {
  execFileSync(process.execPath, [path.join(root, 'build.js')]);
  const h = fs.readFileSync(path.join(root, 'app/index.html'), 'utf8');
  assert.doesNotMatch(h, /\/\*(CLIPPER|TRACER|LASER|APP|FONT|DEMO|VERSION|REPO|VERSIONSCRIPT|LIZENZEN)\*\//); assert.doesNotMatch(h, /fonts\.googleapis/);
  for (const f of ['LICENSE', 'THIRD-PARTY.md', 'assets/fredoka-LICENSE.txt']) assert.ok(h.includes(fs.readFileSync(path.join(root, f), 'utf8').trim()), f + ' fehlt');
  assert.ok(h.includes("V='" + require('../package.json').version + "'"));
});
