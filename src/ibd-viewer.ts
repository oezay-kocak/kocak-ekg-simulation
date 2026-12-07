import {pdfSavedMessage} from './browser-platform.ts';
import {storedIbdStrips,storeIbdPdf} from './event-store.ts';
import {ibdPrintSvg,ibdPrintPlan} from '../electron/ibd-print.mjs';
import type {PressureStrip} from './ibd.ts';
import type {PdfResult} from '../electron/ecg-print.mjs';
type Dialog=(title:string,text:string)=>HTMLDialogElement;
export function showIbdPreview(source:PressureStrip,dialog:Dialog,save:(r:PressureStrip)=>Promise<PdfResult>){
 const record=structuredClone(source),plan=ibdPrintPlan(record),d=dialog('Druckkurven · Vorschau',`${record.channels.map(c=>c.signal+(c.site?' ('+c.site+')':'')).join(', ')} · ${record.speed} mm/s · ${((record.endedAt-record.startedAt)/1000).toFixed(2)} s · ${plan.pages} Seite(n) · 106-mm-Streifen`);d.classList.add('print-dialog');
 const view=document.createElement('div');view.className='print-viewport fit';view.innerHTML=ibdPrintSvg(record,0);d.insertBefore(view,d.lastChild);
 if(plan.pages>1){const page=document.createElement('select');page.id='ibd-page';for(let n=0;n<plan.pages;n++){const option=document.createElement('option');option.value=String(n);option.textContent='Seite '+(n+1);page.append(option);}page.onchange=()=>view.innerHTML=ibdPrintSvg(record,Number(page.value));d.insertBefore(page,view);}
 const status=document.createElement('p');status.id='ibd-print-status';status.setAttribute('role','status');d.insertBefore(status,d.lastChild);
 const button=document.createElement('button');button.id='ibd-pdf';button.textContent='PDF speichern';button.onclick=async()=>{button.disabled=true;status.textContent='PDF wird erstellt …';try{const result=await save(record);if(result.status==='saved'){await storeIbdPdf(record.id,{...result,at:new Date().toISOString()});status.textContent=pdfSavedMessage();}else status.textContent='PDF-Export abgebrochen';}catch{status.textContent='PDF konnte nicht gespeichert werden';}finally{button.disabled=false;}};d.insertBefore(button,d.lastChild);
}
export async function showIbdArchive(dialog:Dialog,save:(r:PressureStrip)=>Promise<PdfResult>){const rows=await storedIbdStrips(),d=dialog('Druckkurven-Speicher',rows.length?'Gespeicherte Echtzeitausdrucke · synthetisches Training':'Noch kein Echtzeitausdruck gespeichert');d.classList.add('event-dialog');const list=document.createElement('div');list.className='ibd-strip-list event-list';for(const r of rows){const button=document.createElement('button');button.textContent=`${new Date(Date.parse(r.epoch)+r.startedAt).toLocaleString('de-DE')} · ${r.channels.map(c=>c.signal+(c.site?' '+c.site:'')).join(', ')} · ${r.speed} mm/s · ${r.reason} · PDF: ${r.receipts.length}`;button.onclick=()=>{const {receipts,...record}=r;showIbdPreview(record,dialog,save);};list.append(button);}d.insertBefore(list,d.lastChild);}
