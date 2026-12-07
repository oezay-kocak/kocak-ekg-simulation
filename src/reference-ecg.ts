import packed from './assets/ptb-xl-reference.json' with {type:'json'};

export const PTB_XL_URL='https://physionet.org/content/ptb-xl/1.0.3/';
export type DiagnosticReference={dataset:'PTB-XL';version:'1.0.3';ecgId:number;sha256:string;codes:Record<string,number>;stadium:string|null};
type ReferenceCase=Omit<DiagnosticReference,'dataset'|'version'>&{
  path:string;ageYears:number;sex:'male'|'female';rate:number;vignette:string;title:string;teaching:string;waveform:string;
};
const cases:ReferenceCase[]=packed.map(item=>({
  ...item,
  sex:item.sex==='female'?'female':'male',
  codes:Object.fromEntries(Object.entries(item.codes).filter((entry):entry is [string,number]=>typeof entry[1]==='number')),
}));
export const referenceEcgCases=cases.map(({waveform,...info})=>info);
export const referenceEcgCase=(id:unknown)=>referenceEcgCases.find(item=>item.ecgId===id);
const decoded=new Map<number,DataView>();

export function referenceRecording(id:number){
  const item=cases.find(entry=>entry.ecgId===id);
  if(!item)return null;
  let view=decoded.get(id);
  if(!view){
    const bytes=Uint8Array.from(atob(item.waveform),char=>char.charCodeAt(0));
    view=new DataView(bytes.buffer);
    decoded.set(id,view);
  }
  const metadata:DiagnosticReference={dataset:'PTB-XL',version:'1.0.3',ecgId:id,sha256:item.sha256,codes:item.codes,stadium:item.stadium};
  return {metadata,sample:(frame:number,lead:number)=>view.getInt16((frame*12+lead)*2,true)/1000};
}
