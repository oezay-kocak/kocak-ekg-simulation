const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  fullscreen: () => ipcRenderer.send('window:fullscreen'),
  saveExport: (data,kind) => ipcRenderer.invoke('training:export',data,kind),
  importConfiguration:()=>ipcRenderer.invoke('training:configuration-import'),
  saveTrendPdf:data=>ipcRenderer.invoke('training:trend-pdf',data),
  saveProtocolPdf:data=>ipcRenderer.invoke('training:protocol-pdf',data),
  saveEcgPdf:data=>ipcRenderer.invoke('training:ecg-pdf',data),
  saveIbdPdf:data=>ipcRenderer.invoke('training:ibd-pdf',data),
  saveLzPdf:data=>ipcRenderer.invoke('training:lz-pdf',data),
  onBeforeClose:callback=>ipcRenderer.on('training:closing',()=>callback()),
  closeReady:()=>ipcRenderer.send('training:close-ready')
});
