import type {PdfResult} from '../electron/ecg-print.mjs';

// A secure random UUID is also available on a LAN preview without crypto.randomUUID.
if(!crypto.randomUUID)Object.defineProperty(crypto,'randomUUID',{value:()=>{
  const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
  const s=Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');return `${s.slice(0,8)}-${s.slice(8,12)}-${s.slice(12,16)}-${s.slice(16,20)}-${s.slice(20)}`;
}});

export const browserMode=typeof window!=='undefined'&&!window.desktop;
export const pdfSavedMessage=()=>browserMode?'PDF an „Dateien“ / Browser übergeben':'PDF gespeichert';

/** A second modal preserves the print preview while iPadOS receives the file. */
export function deliverFile(blob:Blob,name:string):Promise<boolean>{
  return new Promise(resolve=>{
    const d=document.createElement('dialog');d.className='dialog browser-file-dialog';d.setAttribute('aria-label','Datei ausgeben');
    const h=document.createElement('h2');h.textContent='Datei bereit';const p=document.createElement('p');p.textContent=name;
    const hint=document.createElement('p');hint.textContent='Mit „Teilen“ kannst du die Datei auf dem iPad in „Dateien“ sichern. „Herunterladen“ übergibt sie an den Browser.';
    const status=document.createElement('p');status.setAttribute('role','status');const file=new File([blob],name,{type:blob.type});
    let complete=false;const finish=(ok:boolean)=>{if(complete)return;complete=true;d.close();d.remove();resolve(ok);};
    const cancel=document.createElement('button');cancel.textContent='Abbrechen';cancel.onclick=()=>finish(false);
    const save=document.createElement('button');save.textContent='Herunterladen';save.id='browser-download';save.onclick=()=>{const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);finish(true);};
    d.append(h,p,hint,status);
    if(navigator.canShare?.({files:[file]})){const share=document.createElement('button');share.textContent='Teilen / In Dateien sichern';share.id='browser-share';share.onclick=async()=>{try{await navigator.share({files:[file],title:name});finish(true);}catch(e){if((e as DOMException).name==='AbortError')status.textContent='Teilen abgebrochen. Du kannst es erneut versuchen.';else status.textContent='Teilen nicht verfügbar. Bitte „Herunterladen“ verwenden.';}};d.append(share);}
    d.append(save,cancel);d.addEventListener('cancel',e=>{e.preventDefault();finish(false);});document.body.append(d);d.showModal();
  });
}
export function importBrowserConfiguration():Promise<string|null>{return new Promise((resolve,reject)=>{
  const input=document.createElement('input');input.type='file';input.accept='.json,application/json';input.style.display='none';document.body.append(input);
  const done=(value:string|null)=>{input.remove();resolve(value);};input.addEventListener('cancel',()=>done(null),{once:true});
  input.onchange=async()=>{try{const file=input.files?.[0];if(!file){done(null);return;}if(file.size>1000000)throw Error('Configuration too large');done(await file.text());}catch(e){input.remove();reject(e);}};input.click();
});}
export function browserFullscreen(){
  const showHint=()=>{const d=document.createElement('dialog');d.className='dialog';const p=document.createElement('p');p.textContent='Für die App-Ansicht auf dem iPad: Safari → Teilen → Zum Home-Bildschirm. Danach C3 Training über das neue Symbol öffnen.';const b=document.createElement('button');b.textContent='Schließen';b.onclick=()=>{d.close();d.remove();};d.append(p,b);document.body.append(d);d.showModal();};
  if(document.fullscreenElement){void document.exitFullscreen().catch(showHint);return;}
  if(document.fullscreenEnabled)void document.documentElement.requestFullscreen().catch(showHint);else showHint();
}
const savePdf=(kind:'ecg'|'ibd'|'lz'|'trend'|'protocol',json:string):Promise<PdfResult>=>import('./browser-pdf.ts').then(m=>m.saveBrowserPdf(kind,JSON.parse(json)));
export const platform=(typeof window!=='undefined'?window.desktop:undefined)??{
  fullscreen:browserFullscreen,
  saveExport:(data:string,kind:string)=>deliverFile(new Blob([data],{type:'application/json'}),`C3-${kind}.json`),
  importConfiguration:importBrowserConfiguration,
  saveEcgPdf:(data:string)=>savePdf('ecg',data),saveIbdPdf:(data:string)=>savePdf('ibd',data),saveLzPdf:(data:string)=>savePdf('lz',data),saveTrendPdf:(data:string)=>savePdf('trend',data),saveProtocolPdf:(data:string)=>savePdf('protocol',data),
  onBeforeClose:(_callback:()=>void)=>{},closeReady:()=>{}
};
