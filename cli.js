#!/usr/bin/env node
/* Linienbilder in SVG umwandeln, einzeln oder ganze Ordner.
 *   node cli.js bild.png                      -> bild.svg daneben
 *   node cli.js ordner/ -o svgs/ --breite 4   -> alle Bilder des Ordners */
const fs = require('fs'), path = require('path'), { trace, toGray, autoThreshold } = require('./src/tracer.js');
const HILFE = `Aufruf: node cli.js <Bild, Ordner oder URL> [weitere …] [Optionen]

  -o, --ziel <Ordner>    Zielordner (Standard: neben dem Bild)
  --breite <px>          Strichstärke, sonst gemessene mittlere Stärke
  --glaettung <0-1.5>    Standard 0.45
  --ecken <0-3>          höher = auch leicht runde Spitzen werden scharf, Standard 0.8
  --schwelle <-90..90>   höher = auch graue Linien, Standard 0
  --flecken <px²>        kleinere Punkte ignorieren, Standard 6
  --farbe <#rrggbb>      Linienfarbe, Standard #000000
  --hintergrund <farbe>  z. B. "#ffffff", Standard durchsichtig
  --ohne-flaechen        schwarze Flächen nicht füllen
  --variabel             Strichbreite wie im Original statt überall gleich

Für den Laser (Maße in mm):
  --laser linie          Mittellinien zum Abfahren, Augen/Nasen als Fläche
  --laser flaeche        Striche als gefüllte Fläche plus Umriss
  --mm <Breite>          Breite des Motivs, Standard 200
  --strich <mm>          Strichbreite bei "flaeche", Standard 0.8
  --mindestbreite <mm>   dünnste Linie bei "flaeche --variabel", Standard 0.3
  --dicker <mm>          Striche bei "flaeche --variabel" dicker (+) oder dünner (-)
  --abstand <mm>         enger laufende Linien nur einmal lasern, Standard 0.25
  --kleinste <mm>        kürzere Striche weglassen, Standard 0.6`;
const NUM = { '--breite': ['strokeWidth', .1, 200], '--glaettung': ['smooth', 0, 5], '--ecken': ['cornerRadius', 0, 5], '--schwelle': ['offset', -200, 200], '--flecken': ['speck', 0, 1e6] };
const MM = { '--mm': ['widthMm', 10, 1000], '--strich': ['strokeMm', .1, 20], '--mindestbreite': ['minStrokeMm', .1, 20], '--dicker': ['growMm', -5, 5], '--abstand': ['minGap', 0, 10], '--kleinste': ['minLen', 0, 50] };
const stop = m => { console.error(m + '\n\n' + HILFE); process.exit(2); };
const opt = {}, las = {}, input = []; let ziel = null;
const a = process.argv.slice(2);
for (let i = 0; i < a.length; i++) {
  const k = a[i], val = () => { if (++i >= a.length) stop(`Zu ${k} fehlt ein Wert.`); return a[i]; };
  if (k === '-h' || k === '--hilfe' || k === '--help') { console.log(HILFE); process.exit(0); }
  else if (k === '-o' || k === '--ziel') ziel = val();
  else if (k === '--laser') { las.mode = val(); if (!['linie', 'flaeche'].includes(las.mode)) stop('--laser braucht "linie" oder "flaeche".'); }
  else if (NUM[k] || MM[k]) { const [n, lo, hi] = NUM[k] || MM[k], t = val(), v = Number(t.replace(',', '.')); if (!(v >= lo && v <= hi)) stop(`${k} braucht eine Zahl von ${lo} bis ${hi}.`); (NUM[k] ? opt : las)[n] = v; }
  else if (k === '--farbe' || k === '--hintergrund') { const v = val(); if (!/^(#[0-9a-f]{3,8}|[a-z]+)$/i.test(v)) stop(`${k}: "${v}" ist keine Farbe.`); opt[k === '--farbe' ? 'color' : 'background'] = v; }
  else if (k === '--ohne-flaechen') opt.fills = false;
  else if (k === '--variabel') opt.variable = true;
  else if (k.startsWith('-')) stop(`Unbekannte Option ${k}`);
  else input.push(k);
}
if (Object.keys(las).length && !las.mode) stop('Die mm-Angaben gelten nur zusammen mit --laser linie oder --laser flaeche.');
if (opt.variable) { if (las.mode === 'linie') stop('--variabel geht nicht mit --laser linie: Dort bestimmt der Laserstrahl die Breite.'); if (opt.strokeWidth) stop('--breite gilt nur für feste Strichbreite.'); las.variable = true; }
if (!input.length) stop('Kein Bild angegeben.');
let sharp; try { sharp = require('sharp'); } catch { console.error('Es fehlt das Paket "sharp". Bitte einmal "npm install" in diesem Ordner ausführen.'); process.exit(1); }
const files = [];
const web = p => /^https?:\/\//i.test(p);
for (const p of input) {
  if (web(p)) { files.push(p); continue; }
  if (!fs.existsSync(p)) stop(`Nicht gefunden: ${p}`);
  if (fs.statSync(p).isDirectory()) files.push(...fs.readdirSync(p).filter(f => /\.(png|jpe?g|webp|gif|tiff?|avif)$/i.test(f)).sort().map(f => path.join(p, f))); else files.push(p);
}
(async () => {
  if (ziel) fs.mkdirSync(ziel, { recursive: true });
  let bad = 0; const used = new Set();
  for (const q of files) try {
    let f = q, src = q;
    if (web(q)) { // Bild aus dem Netz
      const r = await fetch(q, { signal: AbortSignal.timeout(30000) }).catch(e => { throw new Error('nicht erreichbar (' + (e.cause?.code || e.message) + ')'); });
      if (!r.ok) throw new Error(`Webseite meldet Fehler ${r.status}`);
      if (/^text\/html/i.test(r.headers.get('content-type') || '')) throw new Error('das ist eine Webseite, kein Bild');
      src = Buffer.from(await r.arrayBuffer()); let n = new URL(q).pathname.split('/').pop(); try { n = decodeURIComponent(n); } catch {}
      f = n.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+/, '') || 'bild';
    }
    let im = sharp(src).rotate(); const m = await im.metadata(), px = m.width * m.height;
    if (px > 16e6) im = im.resize(Math.round(m.width * Math.sqrt(16e6 / px)) || 1, null);
    if (px > 16e6 && m.orientation >= 5) im = sharp(await sharp(src).rotate().toBuffer()).resize(Math.round(m.height * Math.sqrt(16e6 / px)) || 1, null);
    const { data, info } = await im.toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const g = toGray(data), o = { ...opt }; if (o.offset) o.threshold = Math.max(5, Math.min(250, autoThreshold(g) + o.offset));
    const r = trace(g, info.width, info.height, o), dir = ziel || path.dirname(f); let out = path.join(dir, path.parse(f).name + '.svg');
    if (used.has(out)) out = path.join(dir, path.basename(f) + '.svg'); used.add(out); // a.png und a.jpg im selben Ordner
    const l = las.mode && require('./src/laser.js').build(r.geo, r.w, r.h, las);
    fs.writeFileSync(out, l ? l.svg : r.svg);
    console.log(`${q} -> ${out}  (${l ? `Laser, ${l.stats.widthMm} × ${l.stats.heightMm.toFixed(1)} mm` : `${r.stats.paths} Linien, Strichstärke ${r.stats.strokeWidth} px`})`);
  } catch (e) { bad++; console.error(`${q}: ${e.message}`); }
  console.log(`${files.length - bad} von ${files.length} umgewandelt.`); process.exit(bad ? 1 : 0);
})();
