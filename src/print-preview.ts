import {pdfSavedMessage} from './browser-platform.ts';
import {printSvg,printPlan,validatePrintSettings,type PrintSettings,type PrintJob,type PdfResult,type PrintTrend} from '../electron/ecg-print.mjs';
import type {DiagnosticRecord} from './diagnostic.ts';
type Dialog=(title:string,body:string)=>HTMLDialogElement;
type Context={settings:PrintSettings;trend:PrintTrend;requestedAt:number;requestedIso:string};
export function showPrintPreview(record:DiagnosticRecord,context:Context,dialog:Dialog,save:(job:PrintJob)=>Promise<PdfResult>,completed:(job:PrintJob,result:Extract<PdfResult,{status:'saved'}>)=>Promise<void>){
  const source=structuredClone(record),snapshot=structuredClone(context);let job:PrintJob={record:source,...snapshot};
  const d=dialog('12-Kanal-EKG · Druckvorschau','106-mm-Thermostreifen · PDF mit Millimetermaßstab. Bei Papierausgabe 100 % / tatsächliche Größe wählen. Die Optionen gelten für diesen Ausdruck.');d.classList.add('print-dialog');
  const options=document.createElement('div');options.className='print-options';
  function select(label:string,key:'speed'|'format'|'duration'|'order',values:[string,string][]){const host=document.createElement('label');host.textContent=label;const control=document.createElement('select');control.id='print-'+key;for(const [value,text] of values){const option=document.createElement('option');option.value=value;option.textContent=text;control.append(option);}control.value=String(job.settings[key]);control.onchange=()=>{const next={...job.settings,[key]:key==='speed'||key==='duration'?Number(control.value):control.value};if(validatePrintSettings(next)){job={...job,settings:next};draw();}};host.append(control);options.append(host);}
  select('Geschwindigkeit','speed',[['25','25 mm/s'],['50','50 mm/s']]);select('EKG-Format','format',[['2x6','2 × 6'],['4x3','4 × 3']]);select('Dauer je Block','duration',Array.from({length:8},(_,i)=>[String(i+3),`${i+3} s`]));select('Ansicht','order',[['classic','Klassisch'],['cabrera','Cabrera']]);
  const copyLabel=document.createElement('label');copyLabel.textContent='Zweitausdruck';const copy=document.createElement('input');copy.type='checkbox';copy.id='print-copy';copy.checked=job.settings.copy;copy.onchange=()=>{job={...job,settings:{...job.settings,copy:copy.checked}};draw();};copyLabel.append(copy);options.append(copyLabel);d.insertBefore(options,d.lastChild);
  const info=document.createElement('p');info.className='print-dimensions';d.insertBefore(info,d.lastChild);
  const viewport=document.createElement('div');viewport.className='print-viewport';d.insertBefore(viewport,d.lastChild);
  function draw(){const plan=printPlan(job);info.textContent=`${plan.widthMm} × 106 mm · ${plan.copies} PDF-Seite${plan.copies===1?'':'n'} · Aufnahme ${new Date(source.isoTime).toLocaleString('de-DE')} · 10 mm/mV`;viewport.innerHTML=printSvg(job);}
  draw();const status=document.createElement('p');status.id='print-status';status.setAttribute('role','status');d.insertBefore(status,d.lastChild);
  const fit=document.createElement('button');fit.textContent='Gesamtansicht';fit.onclick=()=>{viewport.classList.toggle('fit');fit.textContent=viewport.classList.contains('fit')?'Große Ansicht':'Gesamtansicht';};d.insertBefore(fit,d.lastChild);
  const exportButton=document.createElement('button');exportButton.id='print-pdf';exportButton.textContent='PDF speichern';exportButton.onclick=async()=>{
    exportButton.disabled=true;options.querySelectorAll<HTMLInputElement|HTMLSelectElement>('input,select').forEach(el=>el.disabled=true);const frozen=structuredClone(job);status.textContent='PDF wird erstellt …';
    try{const result=await save(frozen);if(result.status==='saved'){status.textContent=pdfSavedMessage();try{await completed(frozen,result);}catch{status.textContent='PDF gespeichert · Protokollspeicherung fehlgeschlagen';}}else status.textContent='PDF-Export abgebrochen';}
    catch{status.textContent='PDF konnte nicht gespeichert werden';}
    finally{exportButton.disabled=false;options.querySelectorAll<HTMLInputElement|HTMLSelectElement>('input,select').forEach(el=>el.disabled=false);}
  };d.insertBefore(exportButton,d.lastChild);
}
