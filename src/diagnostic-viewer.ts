import {storedDiagnostics,storedPrintReceipts} from './event-store.ts';
import type {DiagnosticRecord} from './diagnostic.ts';
import {PTB_XL_URL,referenceEcgCase} from './reference-ecg.ts';
type Dialog=(title:string,body:string)=>HTMLDialogElement;
export async function showDiagnosticArchive(dialog:Dialog,save:(record:DiagnosticRecord)=>void,print?:(record:DiagnosticRecord)=>void){
  const records=await storedDiagnostics();const d=dialog('Ruhe-EKG-Speicher',records.length?'Gespeicherte 12-Kanal-Aufnahmen aus Trainingsfällen.':'Noch keine Ruhe-EKG-Aufnahmen gespeichert.');d.classList.add('event-dialog');const list=document.createElement('div');list.className='diagnostic-list event-list';
  for(const record of records){const b=document.createElement('button');b.textContent=`${new Date(record.isoTime).toLocaleString('de-DE')} · R-EKG${record.reference?' · PTB-XL Nr. '+record.reference.ecgId:''} · ${record.demographics.ageYears} J · ${record.demographics.sex==='male'?'m':'w'}${record.demographicsConfirmed?'':' · Patientendaten unbestätigt'}`;b.onclick=()=>showRecord(record,dialog,save,print);list.append(b);}d.insertBefore(list,d.lastChild);
}
function showRecord(record:DiagnosticRecord,dialog:Dialog,save:(record:DiagnosticRecord)=>void,print?:(record:DiagnosticRecord)=>void){
  const reference=record.reference;
  const origin=reference?`PTB-XL ${reference.version} · Nr. ${reference.ecgId} · SCP-ECG ${Object.keys(reference.codes).join(', ')}${reference.stadium?' · '+reference.stadium:''}`:'Synthetischer Trainingsfall';
  const d=dialog('Ruhe-EKG · 12 Ableitungen',`${record.isoTime} · ${record.demographics.ageYears} Jahre · ${record.demographics.sex==='male'?'männlich':'weiblich'}${record.demographicsConfirmed?'':' · Patientendaten unbestätigt'}\n${record.raw.length/record.rate} s simultan · ${record.rate} Hz · mV · Filter ${record.filter.highpassHz}–${record.filter.lowpassHz} Hz\n${origin} · keine Auto-Befund-Vermessung oder automatische Interpretation. Archivansicht x1.`);d.classList.add('event-dialog');
  if(reference){
    const item=referenceEcgCase(reference.ecgId),link=document.createElement('a');
    link.textContent='Quelle bei PhysioNet · CC BY 4.0';link.href=item?PTB_XL_URL+item.path+'.hea':PTB_XL_URL;
    link.target='_blank';link.rel='noopener';d.insertBefore(link,d.lastChild);
  }
  const canvas=document.createElement('canvas');canvas.width=1100;canvas.height=800;canvas.className='diagnostic-trace event-trace';d.insertBefore(canvas,d.lastChild);
  let raw=false;const draw=()=>{
    const c=canvas.getContext('2d')!,data=raw?record.raw:record.filtered;c.fillStyle='#fffdf8';c.fillRect(0,0,1100,800);c.fillStyle='#24342a';c.font='bold 16px Arial';c.fillText(raw?'Rohsignal · mV':'Gefiltertes Signal · mV',14,24);c.font='12px Arial';c.fillText('TRAINING · 10 s je Ableitung · keine diagnostische Originalausgabe',14,44);
    for(let ch=0;ch<12;ch++){
      const x=(ch<6?0:550)+45,y=65+ch%6*118,w=492,h=108,base=y+54;
      for(let k=0;k<=100;k++){c.strokeStyle=k%5===0?'#e8c8ca':'#f3e5e5';c.lineWidth=.6;c.beginPath();c.moveTo(x+k*w/100,y);c.lineTo(x+k*w/100,y+h);c.stroke();}
      for(let k=0;k<=10;k++){c.strokeStyle=k%5===0?'#e8c8ca':'#f3e5e5';c.beginPath();c.moveTo(x,y+k*10);c.lineTo(x+w,y+k*10);c.stroke();}
      c.fillStyle='#14271b';c.font='bold 14px Arial';c.fillText(record.channels[ch],x-38,y+15);c.strokeStyle='#18281e';c.lineWidth=1;c.beginPath();let pen=false;
      for(let px=0;px<w;px++){const from=Math.floor(px/w*data.length),to=Math.max(from+1,Math.floor((px+1)/w*data.length));let lo=Infinity,hi=-Infinity,missing=false;for(let k=from;k<to;k++){const v=data[k]?.[ch];if(!Number.isFinite(v)){missing=true;break;}lo=Math.min(lo,v);hi=Math.max(hi,v);}if(missing){pen=false;continue;}const yy=(v:number)=>Math.max(y+1,Math.min(y+h-1,base-v*36));if(!pen){c.moveTo(x+px,yy(hi));pen=true;}else c.lineTo(x+px,yy(hi));c.lineTo(x+px,yy(lo));}c.stroke();
      c.font='10px Arial';c.fillText('0 s',x,y+h+8);c.fillText('5 s',x+w/2-8,y+h+8);c.fillText('10 s',x+w-20,y+h+8);
    }
  };draw();const toggle=document.createElement('button');toggle.textContent='Rohsignal anzeigen';toggle.onclick=()=>{raw=!raw;toggle.textContent=raw?'Gefiltertes Signal anzeigen':'Rohsignal anzeigen';draw();};const exportButton=document.createElement('button');exportButton.textContent='Ruhe-EKG exportieren';exportButton.onclick=()=>save(record);d.insertBefore(toggle,d.lastChild);d.insertBefore(exportButton,d.lastChild);
  if(print){const b=document.createElement('button');b.textContent='Drucken / PDF';b.onclick=()=>print(record);d.insertBefore(b,d.lastChild);}
  void storedPrintReceipts().then(receipts=>{if(!d.isConnected)return;const entries=receipts.filter(r=>r.recordId===record.id),history=document.createElement('p');history.className='print-history';history.textContent=entries.length?`PDF-Ausgaben: ${entries.length}\n`+entries.map(r=>`${r.requestedIso} · ${r.settings.format} · ${r.settings.speed} mm/s · ${r.settings.order==='classic'?'Klassisch':'Cabrera'} · SHA256 ${r.pdfSha256.slice(0,16)}…`).join('\n'):'Noch keine PDF-Ausgabe protokolliert.';d.insertBefore(history,canvas);}).catch(()=>{});
}
