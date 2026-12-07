// Shared, DOM-free renderer for the desktop preview and Electron PDF export.
export const PRINT_PROFILE='classic-2.3.2-12lead-roll-pdf-v1';
export const PRINT_LEADS=['I','II','III','aVR','aVL','aVF','V1','V2','V3','V4','V5','V6'];
export const defaultPrintSettings=()=>({speed:50,format:'2x6',duration:5,order:'classic',copy:false});
export function validatePrintSettings(s){
  return !!s&&[25,50].includes(s.speed)&&['2x6','4x3'].includes(s.format)&&Number.isInteger(s.duration)&&s.duration>=3&&s.duration<=10&&['classic','cabrera'].includes(s.order)&&typeof s.copy==='boolean'&&Object.keys(s).every(k=>['speed','format','duration','order','copy'].includes(k));
}
export function validatePrintTrend(t){
  if(!t||typeof t.complete!=='boolean'||!Number.isInteger(t.count)||t.count<0||t.count>60||!Number.isFinite(t.startMs)||!Number.isFinite(t.endMs)||t.endMs-t.startMs!==60000)return false;
  for(const key of ['hr','spo2','pulse','co2','respiration'])if(t[key]!==null&&(!Number.isFinite(t[key])||t[key]<0||t[key]>400))return false;
  if(t.complete&&t.count!==60||!t.complete&&['hr','spo2','pulse','co2','respiration'].some(k=>t[k]!==null))return false;
  if(t.nibp!==null&&(!Number.isFinite(t.nibp?.systolic)||!Number.isFinite(t.nibp?.diastolic)||!Number.isFinite(t.nibp?.time)))return false;
  return true;
}
export function validatePrintJob(job){
  const r=job?.record,t=job?.trend;
  if(!validatePrintSettings(job?.settings)||!r||r.schema!==1||r.profile!=='classic-2.3.2-rest-ecg-training-v1'||!['synthetic-training','reference-training'].includes(r.source)||r.rate!==500||r.units!=='mV'||r.channels?.join('|')!==PRINT_LEADS.join('|'))return false;
  const reference=r.source==='reference-training';
  if(reference&&!(r.reference?.dataset==='PTB-XL'&&r.reference.version==='1.0.3'&&Number.isInteger(r.reference.ecgId)&&r.reference.ecgId>0&&r.reference.ecgId<=21837&&typeof r.reference.sha256==='string'&&/^[a-f0-9]{64}$/.test(r.reference.sha256)))return false;
  if(!reference&&r.reference!==undefined)return false;
  if(typeof r.id!=='string'||r.id.length>160||!Number.isFinite(Date.parse(r.isoTime))||!Number.isFinite(Date.parse(job.requestedIso))||!Number.isFinite(job.requestedAt)||job.requestedAt<0)return false;
  if(!Number.isInteger(r.demographics?.ageYears)||r.demographics.ageYears<0||r.demographics.ageYears>120||!['male','female'].includes(r.demographics.sex)||typeof r.demographicsConfirmed!=='boolean')return false;
  if(!Number.isFinite(r.startMs)||r.endMs-r.startMs!==10000||r.startMs<0||!Number.isFinite(r.capturedAt)||(reference?r.capturedAt<r.endMs:r.capturedAt!==r.endMs)||r.filter?.highpassHz!==.05||![40,150].includes(r.filter.lowpassHz))return false;
  if(!Array.isArray(r.filtered)||r.filtered.length!==5000||!r.filtered.every(row=>Array.isArray(row)&&row.length===12&&row.every(v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=100)))return false;
  return validatePrintTrend(t);
}
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=value=>Number(value.toFixed(5));
export function printPlan(job){
  if(!validatePrintJob(job))throw new Error('Invalid ECG print job');
  const {record:r,settings:s}=job,perBlock=s.format==='2x6'?6:3;
  const sequence=s.order==='cabrera'?['aVL','I','-aVR','II','aVF','III',...PRINT_LEADS.slice(6)]:PRINT_LEADS;
  const headerMm=92,leadMarginMm=16,endMarginMm=4,plotMm=s.speed*s.duration,blockMm=leadMarginMm+plotMm+4,blocks=[];
  for(let b=0;b<12/perBlock;b++){
    const leads=sequence.slice(b*perBlock,(b+1)*perBlock).map(label=>({label,channel:r.channels.indexOf(label==='-aVR'?'aVR':label),polarity:label==='-aVR'?-1:1}));
    // All blocks use the same beginning of the frozen simultaneous acquisition.
    blocks.push({index:b,x:headerMm+b*blockMm,plotX:headerMm+b*blockMm+leadMarginMm,plotMm,startFrame:0,endFrame:s.duration*r.rate,leads});
  }
  return {heightMm:106,widthMm:headerMm+blocks.length*blockMm+endMarginMm,millimetersPerMv:10,blocks,perBlock,copies:s.copy?2:1};
}
export function printSvg(job){
  const p=printPlan(job),{record:r,settings:s,trend:t}=job;
  const text=(value,x,y,size=2.65,bold=false)=>`<text x="${number(x)}" y="${number(y)}" font-size="${size}"${bold?' font-weight="bold"':''}>${escape(value)}</text>`;
  const line=(x1,y1,x2,y2,color='#161616',width=.18,extra='')=>`<path d="M${number(x1)} ${number(y1)} L${number(x2)} ${number(y2)}" fill="none" stroke="${color}" stroke-width="${width}" ${extra}/>`;
  let out=`<svg xmlns="http://www.w3.org/2000/svg" width="${p.widthMm}mm" height="106mm" viewBox="0 0 ${p.widthMm} 106" role="img" aria-label="12-Kanal-EKG Trainingsausdruck"><defs><pattern id="fine" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" stroke="#efd9db" stroke-width=".10"/></pattern><pattern id="grid" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="url(#fine)"/><path d="M5 0H0V5" fill="none" stroke="#dba6ac" stroke-width=".17"/></pattern><clipPath id="paper"><rect x="0" y="0" width="${p.widthMm}" height="106"/></clipPath></defs><rect width="100%" height="100%" fill="white"/><g font-family="Arial, sans-serif" fill="#111" clip-path="url(#paper)">`;
  out+=text('Kocak EKG Simulation - R-EKG',4,6,3.4,true)+text('Eigenständige Trainingssimulation',4,11,2.8);
  out+=text(r.reference?'REFERENZ-EKG - NICHT ZUR DIAGNOSTIK':'SYNTHETISCH - NICHT ZUR DIAGNOSTIK',4,16,2.7,true);
  if(r.reference)out+=text(`PTB-XL 1.0.3 / Nr. ${r.reference.ecgId} / CC BY 4.0`,4,19.5,2.35);
  out+=text((r.reference?'Trainingsaufnahme (UTC): ':'Aufnahme (UTC): ')+new Date(r.isoTime).toISOString().replace('T',' ').replace('.000',''),4,23,2.45);
  out+=text('Druckauftrag (UTC): '+new Date(job.requestedIso).toISOString().replace('T',' ').replace('.000',''),4,28,2.45);
  out+=text(`Alter: ${r.demographics.ageYears} J    Geschlecht: ${r.demographics.sex==='male'?'m':'w'}`,4,34);
  out+=text(r.demographicsConfirmed?'Patientendaten bestaetigt':'Patientendaten NICHT bestaetigt',4,39,2.45);
  out+=text(`EKG: ${s.format} / ${s.order==='classic'?'Klassisch':'Cabrera'} / ${s.duration} s je Block`,4,45);
  out+=text(`${s.speed} mm/s / 10 mm/mV / ${r.filter.highpassHz}-${r.filter.lowpassHz} Hz`,4,50);
  if(r.reference){
    out+=text('Referenzaufnahme: 10 s Originalsignal',4,57,2.6,true);
    out+=text('Szenario-Vitalwerte siehe Monitor.',4,62,2.45);
  }else{
    out+=text('Minutentrend vor Druckauftrag (Szenario):',4,57,2.6,true);
    out+=text(t.complete?`${t.startMs/1000}-${t.endMs/1000} s / 60 Zeitpunkte`:`Nicht verfuegbar (${t.count}/60 Zeitpunkte)`,4,62,2.45);
    const value=(n,unit)=>n===null?'---':`${Math.round(n)} ${unit}`;
    out+=text(`HF: ${value(t.hr,'/min')}    PP: ${value(t.pulse,'/min')}`,4,67,2.6);
    out+=text(`SpO2: ${value(t.spo2,'%')}    etCO2: ${value(t.co2,'mmHg')}`,4,72,2.6);
    out+=text(`AF: ${value(t.respiration,'/min')}`,4,77,2.6);
    out+=text(t.nibp?`NIBD: ${t.nibp.systolic}/${t.nibp.diastolic} mmHg @ ${t.nibp.time/1000} s`:'NIBD: ---/--- mmHg',4,82,2.45);
  }
  out+=text('Keine Auto-Befund-Vermessung / Befundung',4,89,2.45,true);
  out+=text(r.reference?'Wagner et al. / doi:10.13026/kfzx-aw45':'ID: '+(r.id.length>68?r.id.slice(0,65)+'...':r.id),4,95,1.9);
  out+=text('Papierausgabe: 100% / tatsaechliche Groesse',4,101,2.35);
  out+=line(90,2,90,104,'#777',.2,'stroke-dasharray="1 1"');
  for(const block of p.blocks){
    out+=`<rect x="${block.x}" y="2" width="${block.plotMm+16}" height="98" fill="url(#grid)"/>`;
    out+=text(`Block ${block.index+1} / ${s.duration} s ab Aufnahmebeginn / !: Kurven koennen ueberlappen`,block.x+2,104,1.9);
    for(let row=0;row<block.leads.length;row++){
      const lead=block.leads[row],top=2+row*98/p.perBlock,h=98/p.perBlock;
      const values=r.filtered.slice(0,block.endFrame).map(v=>v[lead.channel]*lead.polarity);
      let lo=0,hi=0;for(const value of values){lo=Math.min(lo,value);hi=Math.max(hi,value);}
      const baseline=top+h/2+(hi+lo)*5;
      out+=text(lead.label,block.x+1,top+3,2.7,true);
      // Calibration pulse: exactly 1 mV = 10 mm; independent of screen gain.
      const calX=block.x+8,calBase=top+h/2+5;
      out+=`<path data-calibration="1mV" d="M${calX} ${number(calBase)}h1v-10h3v10h1" fill="none" stroke="#111" stroke-width=".18"/>`;
      out+=text('1 mV',block.x+7,top+h-1,1.8);
      let path='';for(let i=0;i<values.length;i++){const x=block.plotX+i/r.rate*s.speed,y=baseline-values[i]*10;path+=`${i?'L':'M'}${number(x)} ${number(y)} `;}
      out+=`<path data-lead="${escape(lead.label)}" d="${path}" fill="none" stroke="#111" stroke-width=".16" stroke-linejoin="round"/>`;
      if((hi-lo)*10>h-1)out+=text('!',block.x+14,top+3,2.7,true);
    }
  }
  return out+'</g></svg>';
}
export function printHtml(job){const p=printPlan(job),svg=printSvg(job);return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Kocak EKG Simulation - Ruhe-EKG</title><style>@page{size:${p.widthMm}mm 106mm;margin:0}*{box-sizing:border-box}html,body{margin:0;padding:0}body{width:${p.widthMm}mm;-webkit-print-color-adjust:exact;print-color-adjust:exact}.strip{width:${p.widthMm}mm;height:106mm;break-after:page;overflow:hidden}.strip:last-child{break-after:auto}svg{display:block}</style></head><body>${Array.from({length:p.copies},()=>`<div class="strip">${svg}</div>`).join('')}</body></html>`;}
