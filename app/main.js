'use strict';
const { app, BrowserWindow, Menu, dialog, ipcMain, net, session, shell } = require('electron');
const fs = require('fs/promises'), path = require('path');
const MAX = 60e6;
let win = null;

/* Links nur im normalen Browser öffnen, und nur zu GitHub */
const extern = u => { try { const x = new URL(u); if (x.protocol === 'https:' && x.hostname === 'github.com') shell.openExternal(x.href); } catch {} };

function open() {
  win = new BrowserWindow({ width: 1280, height: 860, minWidth: 420, minHeight: 500, show: false, title: 'Linienbild zu SVG', icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } });
  win.webContents.setWindowOpenHandler(({ url }) => { extern(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { win = null; });
  win.loadFile(path.join(__dirname, 'index.html'));
}

/* Bild aus dem Netz: hier gilt die Browser-Sperre für fremde Seiten nicht */
ipcMain.handle('bild', async (_, adresse) => {
  try {
    const u = new URL(String(adresse)); if (!/^https?:$/.test(u.protocol)) return { fehler: 'adresse' };
    const r = await net.fetch(u.href, { credentials: 'omit', signal: AbortSignal.timeout(30000) });
    if (!r.ok) { r.body?.cancel(); return { status: r.status }; }
    const teile = []; let n = 0;
    for await (const t of r.body) { n += t.length; if (n > MAX) return { fehler: 'groesse' }; teile.push(t); }
    return { status: r.status, typ: r.headers.get('content-type') || '', daten: Buffer.concat(teile) };
  } catch (e) { return { fehler: e.name === 'TimeoutError' ? 'zeit' : 'netz' }; }
});

ipcMain.handle('speichern', async (_, name, daten) => {
  const n = path.basename(String(name)), ext = path.extname(n).slice(1) || 'svg';
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), n), filters: [{ name: ext.toUpperCase() + '-Datei', extensions: [ext] }] });
  if (r.canceled || !r.filePath) return { abgebrochen: true };
  try { await fs.writeFile(r.filePath, Buffer.from(daten)); return { name: path.basename(r.filePath) }; } catch (e) { return { fehler: e.code || e.message }; }
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    session.defaultSession.setPermissionRequestHandler((_, was, ok) => ok(was === 'clipboard-sanitized-write'));
    open();
  });
  app.on('window-all-closed', () => app.quit());
}
