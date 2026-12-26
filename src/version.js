/* Vergleicht die eigene Version mit der neuesten Veröffentlichung auf GitHub. */
(function (root) {
'use strict';
const teile = v => { const m = /^v?(\d+)\.(\d+)(?:\.(\d+))?/.exec(String(v).trim()); return m && [+m[1], +m[2], +(m[3] || 0)]; };
/* true, wenn a neuer als b ist */
function neuer(a, b) { const x = teile(a), y = teile(b); if (!x || !y) return false; for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; }
/* liefert {neu, version, url} oder {fehler} */
async function pruefen(repo, version, hole = fetch) {
  let r; try { r = await hole(`https://api.github.com/repos/${repo}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store', signal: AbortSignal.timeout(10000) }); } catch { return { fehler: 'GitHub ist gerade nicht erreichbar.' }; }
  if (r.status === 404) return { fehler: 'Auf GitHub gibt es noch keine Veröffentlichung.' };
  if (r.status === 403 || r.status === 429) return { fehler: 'GitHub nimmt gerade keine weiteren Anfragen an. Versuche es später noch einmal.' };
  if (!r.ok) return { fehler: `GitHub meldet Fehler ${r.status}.` };
  let d; try { d = await r.json(); } catch { d = null; }
  if (!d || !teile(d.tag_name)) return { fehler: 'Die Antwort von GitHub war nicht lesbar.' };
  return { neu: neuer(d.tag_name, version), version: teile(d.tag_name).join('.'), url: `https://github.com/${repo}/releases/latest` };
}
root.Version = { neuer, pruefen };
if (typeof module !== 'undefined' && module.exports) module.exports = root.Version;
})(typeof self !== 'undefined' ? self : globalThis);
