import type {EcgElectrodeSnapshot} from './ecg-electrodes.ts';
import {DIAGNOSTIC_LEADS,ELECTRODES,diagnosticSample,DiagnosticFilter,type Electrode} from './diagnostic-signal.ts';
import {type Patient,type Lead} from './signal.ts';
import type {DiagnosticReference,referenceRecording} from './reference-ecg.ts';

export const DIAGNOSTIC={id:'classic-2.3.2-rest-ecg-training-v1',rate:500,windowMs:10000,frames:5000} as const;
export type DiagnosticInputs={chestCable:boolean;contacts:Record<Electrode,boolean>;disturbed:boolean};
export type DiagnosticPatch={chestCable?:boolean;contacts?:Partial<Record<Electrode,boolean>>;disturbed?:boolean};
export const defaultDiagnosticInputs=():DiagnosticInputs=>({chestCable:false,contacts:Object.fromEntries(ELECTRODES.map(e=>[e,true])) as Record<Electrode,boolean>,disturbed:false});
export type Demographics={ageYears:number;sex:'male'|'female'};
export type DiagnosticRecord={ecg?:EcgElectrodeSnapshot;schema:1;id:string;profile:string;capturedAt:number;isoTime:string;startMs:number;endMs:number;rate:500;channels:readonly string[];units:'mV';raw:number[][];filtered:number[][];gain:number;filter:{highpassHz:.05;lowpassHz:40|150;implementation:string};patient:Patient;demographics:Demographics;demographicsConfirmed:boolean;inputs:DiagnosticInputs;paced:boolean}&({source:'synthetic-training';reference?:never}|{source:'reference-training';reference:DiagnosticReference});
export type DiagnosticEntry={at:number;kind:string;value?:unknown};
export class DiagnosticController {
  signalQualityOverride:boolean|null=null;signalSnapshot:(()=>EcgElectrodeSnapshot)|null=null;
  reference:ReturnType<typeof referenceRecording>=null;
  retiredReferenceId:number|null=null;
  // Older action logs used a fixed reference for the entire case.
  followRhythm=true;
  private referencePatient:Patient|null=null;
  get disturbed(){return this.inputs.disturbed||this.signalQualityOverride===false;}
  inputs=defaultDiagnosticInputs();records:DiagnosticRecord[]=[];journal:DiagnosticEntry[]=[];
  state={phase:'closed' as 'closed'|'preview'|'patient'|'stored',gain:1,lowpass:150 as 40|150,field:0,editing:false,demographics:{ageYears:35,sex:'male'} as Demographics};
  raw=new Float64Array(DIAGNOSTIC.frames*12);filtered=new Float64Array(DIAGNOSTIC.frames*12);
  count=0;validFrames=0;lastSample=-Infinity;private filters=DIAGNOSTIC_LEADS.map(()=>new DiagnosticFilter(150));
  onRecord:(record:DiagnosticRecord)=>void=()=>{};
  private log(at:number,kind:string,value?:unknown){this.journal.push({at,kind,...(value===undefined?{}:{value:structuredClone(value)})});}
  get active(){return this.state.phase!=='closed';}
  get ready(){return this.state.phase==='preview'&&this.validFrames>=DIAGNOSTIC.frames;}
  get current(){return this.records.at(-1)??null;}
  get displayedReference(){return this.state.phase==='preview'?this.reference?.metadata:this.current?.reference;}
  private clear(){this.count=0;this.validFrames=0;this.lastSample=-Infinity;this.referencePatient=null;this.raw.fill(NaN);this.filtered.fill(NaN);this.filters=DIAGNOSTIC_LEADS.map(()=>new DiagnosticFilter(this.state.lowpass));}
  reset(){this.signalQualityOverride=null;this.reference=null;this.retiredReferenceId=null;this.followRhythm=true;this.inputs=defaultDiagnosticInputs();this.records=[];this.journal=[];Object.assign(this.state,{phase:'closed',gain:1,lowpass:150,field:0,editing:false,demographics:{ageYears:35,sex:'male'}});this.clear();}
  rhythmChanged(){
    if(!this.followRhythm)return;
    if(this.reference){this.retiredReferenceId=this.reference.metadata.ecgId;this.reference=null;}
    if(this.retiredReferenceId!==null&&this.state.phase==='preview'){this.state.gain=1;this.clear();}
  }
  open(at:number){Object.assign(this.state,{phase:'preview',gain:this.reference?.25:1,lowpass:150,field:0,editing:false});this.clear();this.log(at,'open');}
  leave(at:number){if(this.active){this.state.phase='closed';this.log(at,'leave');}}
  setInputs(patch:DiagnosticPatch,at:number){
    if(!patch||typeof patch!=='object'||Object.keys(patch).some(k=>!['chestCable','contacts','disturbed'].includes(k)))return false;
    if(patch.contacts&&(typeof patch.contacts!=='object'||Object.entries(patch.contacts).some(([k,v])=>!ELECTRODES.includes(k as Electrode)||typeof v!=='boolean')))return false;
    const next={...this.inputs,...patch,contacts:{...this.inputs.contacts,...patch.contacts}};
    if(typeof next.chestCable!=='boolean'||typeof next.disturbed!=='boolean')return false;
    this.inputs=next;this.validFrames=0;this.log(at,'inputs',patch);return true;
  }
  validLeads(p:Patient){const c=this.inputs.contacts,all=p.connected&&c.RL;
    const base=all&&c.RA&&c.LA&&c.LL;
    return [all&&c.RA&&c.LA,all&&c.RA&&c.LL,all&&c.LA&&c.LL,base,base,base,...(['V1','V2','V3','V4','V5','V6'] as const).map(e=>base&&this.inputs.chestCable&&c[e])];
  }
  invalidate(){this.validFrames=0;}
  prompt(p:Patient){if(this.state.phase==='patient')return 'Alter und Geschlecht eingeben';if(this.state.phase==='stored')return 'R-EKG gespeichert · Training';
    if(!p.connected)return 'EKG-Monitoringkabel prüfen';if(!this.inputs.chestCable)return 'EKG-Diagnosekabel prüfen';
    const invalid=this.validLeads(p).map((ok,i)=>ok?'':DIAGNOSTIC_LEADS[i]).filter(Boolean);if(invalid.length)return `Elektroden prüfen: ${invalid.join(', ')}`;
    if(this.disturbed)return 'Signalqualität prüfen';return this.ready?'Bereit für R-EKG':`Vorschau… ${Math.min(10,Math.floor(this.validFrames/500))}/10 s`;
  }
  feed(at:number,p:Patient,limbs:Record<Lead,number>,paced:boolean,offsets?:Partial<Record<Electrode,number>>,scenarioPatient=p){if(this.state.phase!=='preview'||at===this.lastSample)return;
    const reference=this.reference,valid=this.validLeads(p),clean=valid.every(Boolean)&&!this.disturbed;
    if(reference&&clean&&this.ready)return;
    if(reference&&clean&&this.validFrames===0&&this.count>0)this.clear();
    this.lastSample=at;
    const values=reference?null:diagnosticSample(at/1000,p,limbs,paced,offsets?false:this.inputs.disturbed,offsets),index=this.count%DIAGNOSTIC.frames;
    for(let c=0;c<12;c++){
      const value=valid[c]?(reference?reference.sample(index,c):values![DIAGNOSTIC_LEADS[c]]):NaN;
      this.raw[index*12+c]=value;this.filtered[index*12+c]=this.filters[c].next(value);
    }
    this.count++;this.validFrames=clean?this.validFrames+1:0;
    if(reference&&this.followRhythm&&this.ready)this.referencePatient={...scenarioPatient};
  }
  sample(frame:number,channel:number,raw=false){const n=Math.min(this.count,DIAGNOSTIC.frames);if(frame<0||frame>=n)return NaN;const i=(Math.max(0,this.count-DIAGNOSTIC.frames)+frame)%DIAGNOSTIC.frames;return (raw?this.raw:this.filtered)[i*12+channel];}
  changeGain(direction:number,at:number){if(this.state.phase!=='preview')return false;const values=[.25,.5,1,2],i=values.indexOf(this.state.gain),next=values[Math.max(0,Math.min(3,i+Math.sign(direction)))];if(!Number.isFinite(next)||next===this.state.gain)return false;this.state.gain=next;this.clear();this.log(at,'gain',next);return true;}
  toggleFilter(at:number){if(this.state.phase!=='preview')return false;this.state.lowpass=this.state.lowpass===150?40:150;this.clear();this.log(at,'filter',this.state.lowpass);return true;}
  capture(at:number,epoch:string,p:Patient,paced:boolean){const reference=this.reference;
    if(!this.ready||!this.validLeads(p).every(Boolean)||this.disturbed||(!reference&&this.lastSample!==at-2))return null;
    const raw:number[][]=[],filtered:number[][]=[];for(let n=0;n<DIAGNOSTIC.frames;n++){raw.push(DIAGNOSTIC_LEADS.map((_,c)=>this.sample(n,c,true)));filtered.push(DIAGNOSTIC_LEADS.map((_,c)=>this.sample(n,c)));}
    const endMs=this.lastSample+2;
    const record:DiagnosticRecord={schema:1,id:`${epoch}-R-EKG-${this.records.length+1}`,profile:DIAGNOSTIC.id,capturedAt:at,isoTime:new Date(Date.parse(epoch)+at).toISOString(),startMs:endMs-DIAGNOSTIC.windowMs,endMs,rate:500,channels:DIAGNOSTIC_LEADS,units:'mV',raw,filtered,gain:this.state.gain,filter:{highpassHz:.05,lowpassHz:this.state.lowpass,implementation:'training-butterworth-hp2-lp2-v1'},patient:{...(reference&&this.referencePatient?this.referencePatient:p)},demographics:{...this.state.demographics},demographicsConfirmed:false,inputs:structuredClone(this.inputs),...(reference?{source:'reference-training',reference:structuredClone(reference.metadata),paced:false}:{source:'synthetic-training',paced})};
    if(this.signalSnapshot)record.ecg=this.signalSnapshot();
    this.records.push(record);this.state.phase='patient';this.state.field=0;this.state.editing=false;this.log(at,'capture',record.id);this.onRecord(structuredClone(record));return record;
  }
  rotate(direction:number,at:number){if(this.state.phase!=='patient'||!Number.isFinite(direction)||!direction)return;const d=Math.sign(direction);if(!this.state.editing)this.state.field=(this.state.field+1)%2;else if(this.state.field===0)this.state.demographics.ageYears=Math.max(0,Math.min(120,this.state.demographics.ageYears+d));else this.state.demographics.sex=this.state.demographics.sex==='male'?'female':'male';this.log(at,'patient-rotate',d);}
  confirmField(at:number){if(this.state.phase==='patient'){this.state.editing=!this.state.editing;this.log(at,'patient-field');}}
  confirmPatient(at:number){if(this.state.phase!=='patient'||!this.current)return false;const next={...this.current,demographics:{...this.state.demographics},demographicsConfirmed:true};this.records[this.records.length-1]=next;this.state.phase='stored';this.state.editing=false;this.log(at,'patient-confirm',next.demographics);this.onRecord(structuredClone(next));return true;}
  continue(at:number){if(this.state.phase!=='stored')return false;this.state.phase='preview';if(this.retiredReferenceId!==null&&this.current?.reference)this.state.gain=1;this.clear();this.log(at,'continue');return true;}
}
