const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const {createHash}=require('node:crypto');
// Isolate automated verification from the user's persistent training events.
if (process.env.C3_TEST_USER_DATA) app.setPath('userData', path.resolve(process.env.C3_TEST_USER_DATA));
let main;
let pdfBusy=false;
let closingAllowed=false,closeTimer;
const windows = new Set();
function createWindow() {
  const win = new BrowserWindow({
    width: 1240, height: 1020,
    show: !process.argv.includes('--portfolio-smoke'),
    minWidth: 720, minHeight: 680,
    title: 'Kocak EKG Simulation · Monitor',
    backgroundColor: '#202427', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), nodeIntegration: false, contextIsolation: true, sandbox: true }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  windows.add(win);
  win.on('closed', () => windows.delete(win));
  win.on('close',event=>{
    if(closingAllowed||win.webContents.isDestroyed())return;
    event.preventDefault();if(closeTimer)return;
    win.webContents.send('training:closing');
    closeTimer=setTimeout(()=>{closingAllowed=true;for(const w of windows)if(!w.isDestroyed())w.destroy();app.quit();},3000);
  });
  win.loadFile(path.join(__dirname, '../dist/index.html'));
  return win;
}
app.whenReady().then(() => {
  main = createWindow();
  ipcMain.on('training:close-ready',event=>{if(event.sender!==main?.webContents)return;closingAllowed=true;clearTimeout(closeTimer);for(const w of windows)if(w!==main)w.close();main.close();});
  ipcMain.handle('training:configuration-import',async e=>{if(e.sender!==main?.webContents)throw Error('Invalid configuration sender');const result=await dialog.showOpenDialog(main,{title:'Trainingskonfiguration importieren',properties:['openFile'],filters:[{name:'Kocak EKG Simulationskonfiguration',extensions:['json']}]});if(result.canceled||!result.filePaths[0])return null;const stat=await fs.stat(result.filePaths[0]);if(stat.size>1000000)throw Error('Configuration file too large');return await fs.readFile(result.filePaths[0],'utf8');});

  ipcMain.handle('training:trend-pdf',async(e,data)=>{if(e.sender!==main?.webContents||typeof data!=='string'||data.length>400000000)throw Error('Invalid trend request');if(pdfBusy)throw Error('PDF export already running');pdfBusy=true;let win;try{const {validTrendJob,trendPrintHtml,trendPrintPlan}=await import('./trend-print.mjs'),job=JSON.parse(data);if(!validTrendJob(job))throw Error('Invalid trend print data');const result=await dialog.showSaveDialog(main,{title:'Trend als PDF speichern',defaultPath:'Kocak-EKG-Trend.pdf',filters:[{name:'PDF',extensions:['pdf']}]});if(result.canceled||!result.filePath)return {status:'cancelled'};const plan=trendPrintPlan(job);win=new BrowserWindow({show:false,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,javascript:false}});win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',event=>event.preventDefault());await win.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(trendPrintHtml(job)));const pdf=await win.webContents.printToPDF({printBackground:true,displayHeaderFooter:false,scale:1,preferCSSPageSize:true,pageSize:{width:plan.widthMm/25.4,height:plan.heightMm/25.4},margins:{top:0,bottom:0,left:0,right:0}});await fs.writeFile(result.filePath,pdf);const hash=x=>createHash('sha256').update(x).digest('hex');return {status:'saved',pdfSha256:hash(pdf),recordSha256:hash(JSON.stringify(job)),bytes:pdf.length};}finally{if(win&&!win.isDestroyed())win.destroy();pdfBusy=false;}});
  ipcMain.handle('training:protocol-pdf',async(e,data)=>{if(e.sender!==main?.webContents||typeof data!=='string'||data.length>40000000)throw Error('Invalid protocol request');if(pdfBusy)throw Error('PDF export already running');pdfBusy=true;let win;try{const {validMissionProtocol,protocolHtml,protocolPlan}=await import('./mission-protocol.mjs'),job=JSON.parse(data);if(!validMissionProtocol(job))throw Error('Invalid mission protocol');const result=await dialog.showSaveDialog(main,{title:'Einsatzprotokoll als PDF speichern',defaultPath:'Kocak-EKG-Protokoll.pdf',filters:[{name:'PDF',extensions:['pdf']}]});if(result.canceled||!result.filePath)return {status:'cancelled'};const plan=protocolPlan(job);win=new BrowserWindow({show:false,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,javascript:false}});win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',event=>event.preventDefault());await win.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(protocolHtml(job)));const pdf=await win.webContents.printToPDF({printBackground:true,displayHeaderFooter:false,scale:1,preferCSSPageSize:true,pageSize:{width:plan.widthMm/25.4,height:plan.heightMm/25.4},margins:{top:0,bottom:0,left:0,right:0}});await fs.writeFile(result.filePath,pdf);const hash=x=>createHash('sha256').update(x).digest('hex');return {status:'saved',pdfSha256:hash(pdf),recordSha256:hash(JSON.stringify(job)),bytes:pdf.length};}finally{if(win&&!win.isDestroyed())win.destroy();pdfBusy=false;}});
  ipcMain.handle('training:ecg-pdf',async(e,data)=>{
    if(e.sender!==main?.webContents||typeof data!=='string'||data.length>20000000)throw new Error('Invalid PDF request');
    if(pdfBusy)throw new Error('PDF export already running');
    pdfBusy=true;let printWindow;
    try{
      const {validatePrintJob,printHtml,printPlan}=await import('./ecg-print.mjs');
      const job=JSON.parse(data);if(!validatePrintJob(job))throw new Error('Invalid ECG print data');
      const result=await dialog.showSaveDialog(main,{title:'12-Kanal-EKG als PDF speichern',defaultPath:`Kocak-EKG-R-EKG-${job.record.isoTime.replace(/[:.]/g,'-')}-${job.settings.format}.pdf`,filters:[{name:'PDF',extensions:['pdf']}]});
      if(result.canceled||!result.filePath)return {status:'cancelled'};
      const plan=printPlan(job);
      printWindow=new BrowserWindow({show:false,width:1200,height:600,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,javascript:false}});
      printWindow.webContents.setWindowOpenHandler(()=>({action:'deny'}));
      printWindow.webContents.on('will-navigate',event=>event.preventDefault());
      await printWindow.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(printHtml(job)));
      const pdf=await printWindow.webContents.printToPDF({printBackground:true,displayHeaderFooter:false,scale:1,preferCSSPageSize:true,pageSize:{width:plan.widthMm/25.4,height:plan.heightMm/25.4},margins:{top:0,bottom:0,left:0,right:0}});
      await fs.writeFile(result.filePath,pdf);
      const hash=value=>createHash('sha256').update(value).digest('hex');
      return {status:'saved',bytes:pdf.length,pdfSha256:hash(pdf),recordSha256:hash(JSON.stringify(job.record))};
    }finally{if(printWindow&&!printWindow.isDestroyed())printWindow.destroy();pdfBusy=false;}
  });
  ipcMain.handle('training:ibd-pdf',async(e,data)=>{
    if(e.sender!==main?.webContents||typeof data!=='string'||data.length>20000000)throw Error('Invalid PDF request');
    if(pdfBusy)throw Error('PDF export already running');pdfBusy=true;let win;
    try{const {validateIbdStrip,ibdPrintHtml,ibdPrintPlan}=await import('./ibd-print.mjs'),record=JSON.parse(data);if(!validateIbdStrip(record))throw Error('Invalid pressure strip');
      const target=await dialog.showSaveDialog(main,{title:'Druckkurven als PDF speichern',defaultPath:'Kocak-EKG-Echtzeitausdruck.pdf',filters:[{name:'PDF',extensions:['pdf']}]});if(target.canceled||!target.filePath)return {status:'cancelled'};
      const plan=ibdPrintPlan(record);win=new BrowserWindow({show:false,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,javascript:false}});win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',event=>event.preventDefault());
      await win.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(ibdPrintHtml(record)));const pdf=await win.webContents.printToPDF({printBackground:true,displayHeaderFooter:false,scale:1,preferCSSPageSize:true,pageSize:{width:plan.widthMm/25.4,height:106/25.4},margins:{top:0,bottom:0,left:0,right:0}});await fs.writeFile(target.filePath,pdf);
      const hash=v=>createHash('sha256').update(v).digest('hex');return {status:'saved',pdfSha256:hash(pdf),recordSha256:hash(JSON.stringify(record)),bytes:pdf.length};
    }finally{if(win&&!win.isDestroyed())win.destroy();pdfBusy=false;}
  });
  ipcMain.handle('training:lz-pdf',async(e,data)=>{
    if(e.sender!==main?.webContents||typeof data!=='string'||data.length>20000000)throw Error('Invalid PDF request');if(pdfBusy)throw Error('PDF export already running');pdfBusy=true;let win;
    try{const {validateLzPrint,lzPrintHtml,lzPrintPlan}=await import('./long-term-print.mjs'),job=JSON.parse(data);if(!validateLzPrint(job))throw Error('Invalid LZ print data');
      const result=await dialog.showSaveDialog(main,{title:'Langzeit-EKG als PDF speichern',defaultPath:'Kocak-EKG-Langzeit-EKG.pdf',filters:[{name:'PDF',extensions:['pdf']}]});if(result.canceled||!result.filePath)return {status:'cancelled'};
      const plan=lzPrintPlan(job);win=new BrowserWindow({show:false,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,javascript:false}});win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',event=>event.preventDefault());await win.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(lzPrintHtml(job)));
      const pdf=await win.webContents.printToPDF({printBackground:true,displayHeaderFooter:false,scale:1,preferCSSPageSize:true,pageSize:{width:plan.widthMm/25.4,height:plan.heightMm/25.4},margins:{top:0,bottom:0,left:0,right:0}});await fs.writeFile(result.filePath,pdf);const hash=v=>createHash('sha256').update(v).digest('hex');return {status:'saved',pdfSha256:hash(pdf),recordSha256:hash(JSON.stringify(job)),bytes:pdf.length};
    }finally{if(win&&!win.isDestroyed())win.destroy();pdfBusy=false;}
  });
  ipcMain.handle('training:export', async (e, data, kind) => {
    if(e.sender!==main?.webContents||typeof data!=='string'||data.length>20000000||!['session','event','long-term','diagnostic','configuration'].includes(kind))throw new Error('Invalid export');
    JSON.parse(data);
    const names={configuration:'Kocak-EKG-CLASSIC-Trainingskonfiguration.json',session:'classic-monitor-verlauf.json',event:'classic-ereignis.json','long-term':'classic-lz-ekg-ausschnitt.json',diagnostic:'classic-ruhe-ekg.json'};
    const result=await dialog.showSaveDialog(main,{title:'Trainingsdaten exportieren',defaultPath:names[kind],filters:[{name:'JSON',extensions:['json']}]});
    if(result.canceled||!result.filePath)return false;
    await fs.writeFile(result.filePath,data,'utf8');return true;
  });
  ipcMain.on('window:fullscreen', e => {
    const win = BrowserWindow.fromWebContents(e.sender);
    win?.setFullScreen(!win.isFullScreen());
  });
});
app.on('window-all-closed', () => app.quit());
