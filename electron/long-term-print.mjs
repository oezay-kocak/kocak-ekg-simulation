export const LZ_PRINT_PROFILE='classic-2.3.2-long-term-pdf-v1';
const reasons=['boot','no-signal','storage-missing','storage-full','storage-error'];
export function lzChunkDigest(c){let h=2166136261;const b=n=>{h=Math.imul(h^(n&255),16777619)>>>0;};for(const v of c.source+(c.reason??'')+'/'+c.startMs+'/'+c.index)b(v.charCodeAt(0));for(let i=0;i<4;i++)b(c.count>>>(i*8));if(c.uv)for(const v of c.uv)for(let i=0;i<4;i++)b(v>>>(i*8));return h.toString(16).padStart(8,'0');}
export function validateLzPrint(j){
 const r=j?.mission;if(!r||j.schema!==1||j.profile!==LZ_PRINT_PROFILE||j.source!=='synthetic-training'||r.schema!==1||r.profile!=='classic-2.3.2-long-term-training-v1'||r.rate!==500||r.units!=='uV'||typeof r.id!=='string'||r.id.length>180||!Number.isFinite(Date.parse(r.epoch))||!['active','complete'].includes(r.status)||!Number.isInteger(r.startedAt)||r.startedAt<0||!Number.isInteger(r.endMs)||r.endMs<=r.startedAt||r.endMs%2||![6.25,12.5,25,50].includes(j.zoom)||!Number.isInteger(j.startMs)||j.startMs%2||j.startMs<r.startedAt||!Number.isInteger(j.endMs)||j.endMs<=j.startMs||j.endMs!==Math.min(r.endMs,j.startMs+640000/j.zoom)||!Number.isFinite(Date.parse(j.createdIso))||!Array.isArray(j.chunks)||!j.chunks.length||j.chunks.length>51202)return false;
 let end=j.startMs,index=null;for(const c of j.chunks){if(!c||!Number.isInteger(c.index)||c.index<0||index!==null&&c.index!==index+1||!Number.isInteger(c.startMs)||c.startMs<r.startedAt||c.startMs%2||!Number.isInteger(c.count)||c.count<1||c.count>500||c.endMs!==c.startMs+c.count*2||c.endMs>r.endMs||c.startMs>end||c.endMs<=end||index!==null&&c.startMs!==end||!['gap','II','DE'].includes(c.source))return false;
  if(c.source==='gap'){if(c.uv!==null||!reasons.includes(c.reason))return false;}else if(c.reason!==undefined||!Array.isArray(c.uv)||c.uv.length!==c.count||c.uv.some(v=>!Number.isInteger(v)||Math.abs(v)>100000))return false;
  if(c.digest!==lzChunkDigest(c))return false;end=c.endMs;index=c.index;
 }return end>=j.endMs&&j.chunks.at(-1).startMs<j.endMs;
}
export function lzPrintPlan(j){if(!validateLzPrint(j))throw Error('Invalid LZ print data');return {widthMm:188,heightMm:106,rows:4,rowMm:160,millimetersPerMv:10,spanMs:640000/j.zoom};}
export function lzPrintSamples(j){lzPrintPlan(j);const values=Array((j.endMs-j.startMs)/2).fill(null),sources=Array(values.length).fill(0);for(const c of j.chunks){if(c.source==='gap')continue;for(let i=0;i<c.count;i++){const n=(c.startMs+i*2-j.startMs)/2;if(n>=0&&n<values.length){values[n]=c.uv[i];sources[n]=c.source==='II'?1:2;}}}return {values,sources};}
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const n=v=>+v.toFixed(5);
export function lzPrintSvg(j){const p=lzPrintPlan(j),{values,sources}=lzPrintSamples(j),perRow=p.spanMs/8;
 const text=(v,x,y,size=2.2)=>`<text x="${n(x)}" y="${n(y)}" font-size="${size}">${esc(v)}</text>`;
 let out=`<svg xmlns="http://www.w3.org/2000/svg" width="188mm" height="106mm" viewBox="0 0 188 106"><defs><pattern id="lz-grid" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M5 0H0V5" fill="none" stroke="#dba6ac" stroke-width=".12"/></pattern></defs><rect width="188" height="106" fill="white"/><g font-family="Arial, sans-serif" fill="#111">`;
 out+=text('LANGZEIT-EKG / TRAINING / CLASSIC 2.3.2',2,5,3)+text(`${j.zoom} mm/s / 10 mm/mV / 1-mV-Kalibrierung`,115,5,2);
 out+=text(`Beginn UTC: ${new Date(Date.parse(j.mission.epoch)+j.startMs).toISOString()} / IIauto und DEauto / Unterbrechungen bleiben Luecken`,2,9,1.9);
 for(let row=0;row<4;row++){const top=12+22*row,base=top+15,begin=row*perRow,end=Math.min((row+1)*perRow,values.length);let d='',pen=false,previous=0,clipped=false,labelX=-100;
  out+=`<rect x="24" y="${top+3}" width="160" height="18" fill="url(#lz-grid)"/>`+text('II / DE',2,top+3,1.9)+text(((j.startMs+begin*2)/1000).toFixed(1)+' s',2,top+20,1.7);
  out+=`<path d="M12 ${base} L13 ${base} L13 ${base-10} L16 ${base-10} L16 ${base} L17 ${base}" fill="none" stroke="#111" stroke-width=".2"/>`;
  let gapStart=null;const gap=(endIndex)=>{if(gapStart===null)return;const x=24+(gapStart-begin)*j.zoom/500,w=(endIndex-gapStart)*j.zoom/500;out+=`<rect x="${n(x)}" y="${top+3}" width="${n(w)}" height="18" fill="#f5e6e6"/>`;if(w>12)out+=text('Luecke',x+1,top+20,1.8);gapStart=null;};
  for(let i=begin;i<end;i++){const v=values[i],src=sources[i];if(v===null){pen=false;previous=0;if(gapStart===null)gapStart=i;continue;}gap(i);const x=24+(i-begin)*j.zoom/500,y=base-v/1000*10;if(y<top+3||y>top+21){pen=false;previous=0;clipped=true;continue;}if((!pen||src!==previous)&&x-labelX>=18&&x<160){out+=text(src===1?'IIauto':'DEauto',x+1,top+2,1.7);labelX=x;}d+=(pen&&src===previous?'L':'M')+n(x)+' '+n(y)+' ';pen=true;previous=src;}
  gap(end);out+=`<path d="${d}" fill="none" stroke="#111" stroke-width=".2"/>`;if(clipped)out+=text('! Amplitude',166,top+2,1.8);
  if(begin>=values.length)out+=text('Nicht aufgezeichnet',50,top+13);else if(end<(row+1)*perRow){const x=24+(end-begin)*j.zoom/500;out+=`<path d="M${n(x)} ${top+3} V${top+21}" stroke="#777" stroke-width=".15"/>`;if(x<160)out+=text('Datenende',x+1,top+20,1.8);}
 }
 out+=text(`Gespeicherter Abschnitt: ${j.startMs/1000}-${j.endMs/1000} s / synthetische Daten / Druckvorlage ${j.createdIso}`,2,104,1.7);
 return out+'</g></svg>';
}
export function lzPrintHtml(j){lzPrintPlan(j);return `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:188mm 106mm;margin:0}html,body{margin:0}svg{display:block}</style></head><body>${lzPrintSvg(j)}</body></html>`;}
