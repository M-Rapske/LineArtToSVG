'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  bild: adresse => ipcRenderer.invoke('bild', adresse),
  speichern: (name, daten) => ipcRenderer.invoke('speichern', name, daten)
});
