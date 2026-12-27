'use strict';
/* Baut app/index.html aus src/. Die Datei läuft im PC-Programm und auch allein im Browser. */
const fs = require('fs'), path = require('path'), pkg = require('./package.json');
const lies = (f, k) => fs.readFileSync(path.join(__dirname, f), k || 'utf8');
/* GitHub-Adresse aus package.json: https://github.com/<Name>/<Projekt> */
const repo = (/github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec((pkg.repository && pkg.repository.url) || pkg.repository || '') || [])[1] || '';
const teile = {
  CLIPPER: lies('node_modules/clipper-lib/clipper.js'), TRACER: lies('src/tracer.js'), LASER: lies('src/laser.js'), VERSIONSCRIPT: lies('src/version.js'),
  APP: lies('src/app.js').replace('/*DEMO*/', () => lies('assets/beispiel.png', 'base64')).replace('/*VERSION*/', pkg.version).replace('/*REPO*/', repo),
  LIZENZEN: ['LICENSE', 'THIRD-PARTY.md', 'assets/fredoka-LICENSE.txt'].map(f => lies(f).trim()).join('\n\n----------\n\n'),
  FONT: lies('assets/fredoka.woff2', 'base64')
};
if (/--!?>/.test(teile.LIZENZEN)) throw new Error('Lizenztext würde den Kommentar beenden');
let html = lies('src/ui.html');
for (const [k, v] of Object.entries(teile)) {
  if (/<\/script/i.test(v)) throw new Error(k + ' enthält </script');
  if (html.split(`/*${k}*/`).length !== 2) throw new Error(`Platzhalter ${k} fehlt oder ist doppelt`);
  html = html.replace(`/*${k}*/`, () => v);
}
fs.writeFileSync(path.join(__dirname, 'app/index.html'), html);
fs.copyFileSync(path.join(__dirname, 'assets/icon.png'), path.join(__dirname, 'app/icon.png'));
console.log(`app/index.html gebaut: Version ${pkg.version}${repo ? ', Updates von github.com/' + repo : ', ohne Versionsprüfung (kein "repository" in package.json)'}`);
