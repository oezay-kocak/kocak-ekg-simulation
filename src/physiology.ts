import type {Patient} from './signal.ts';
import {cardiacBeats,mechanicalBeats,plethAt,pressurePulse,capnogram,CAPNO_PLATEAU_END,type CardiacBeat} from './cardiac-cycle.ts';

export const PHYSIOLOGY_PROFILE='coupled-adult-teaching-v1';
/** Explicit teaching coefficients, NOT fitted patient constants or manufacturer algorithms. */
export const PHYSIOLOGY={circulationTau:4,lungTau:8,oxygenTau:45,cprFlow:.25} as const;
export type VentricularEvent={at:number;paced:boolean;mechanical:boolean};
export type PhysiologyFrame={at:number;flow:number;pressureScale:number;pressureShape:number;pleth:number;capno:number;co2:number;spo2:number;ventilating:boolean;electricalAt:number|null;mechanicalAt:number|null;pulseAt:number|null;cprFlow:number};
export type Compression={at:number;depthCm:number};
const clamp=(v:number,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
const initialFrame=():PhysiologyFrame=>({at:0,flow:1,pressureScale:1,pressureShape:0,pleth:0,capno:0,co2:37,spo2:99,ventilating:true,electricalAt:null,mechanicalAt:null,pulseAt:null,cprFlow:0});

/** Lumped circulation/alveolar washout model calibrated to instructor baseline values.
 * No FiO2, tidal volume, drugs, automatic ROSC or patient-specific disease prediction. */
export class CardiorespiratoryModel{
  private previous:Patient|null=null;private last:number|null=null;private referenceBreathing=12;
  private lungCO2=37;private expiredCO2=37;private oxygen=99;private flow=1;
  private calibrate=false;
  private nextCompression:number|null=null;private compressionRate=0;private compressions:Compression[]=[];
  frame=initialFrame();
  lastExpiration:{at:number;value:number}|null=null;
  reset(){this.previous=null;this.last=null;this.lastExpiration=null;this.nextCompression=null;this.compressionRate=0;this.compressions=[];this.lungCO2=37;this.expiredCO2=37;this.oxygen=99;this.flow=1;this.referenceBreathing=12;this.calibrate=false;this.frame=initialFrame();}
  calibrateCO2(){this.calibrate=true;}
  advance(at:number,p:Patient,paced?:readonly VentricularEvent[],compressions:readonly Compression[]=[],cpr?:{running:boolean;rate:number;depthCm:number},flowTarget?:number){
    if(this.last!==null&&at<this.last)throw Error('Physiology time must be monotonic');
    const t=at/1000,dt=this.last===null?0:(at-this.last)/1000,old=this.previous;
    if(cpr?.running&&cpr.rate>0){
      if(this.nextCompression===null||this.compressionRate!==cpr.rate)this.nextCompression=at;
      this.compressionRate=cpr.rate;
      while(this.nextCompression<=at){this.compressions.push({at:this.nextCompression,depthCm:cpr.depthCm});this.nextCompression+=60000/cpr.rate;}
    }else this.nextCompression=null;
    this.compressions=this.compressions.filter(c=>at-c.at<=1600);
    const electrical= paced?paced.filter(e=>at>=e.at).slice(-8).map(e=>({at:e.at/1000,index:0,interval:60/Math.max(p.rate,p.pulse,1)})):cardiacBeats(t,p).filter(b=>b.at<=t);
    const beats:CardiacBeat[]=paced?paced.filter(e=>e.mechanical&&at>=e.at+150).slice(-8).map((e,i,a)=>({at:(e.at+100)/1000,index:i,interval:i?(e.at-a[i-1].at)/1000:60/Math.max(1,p.pulse)})):mechanicalBeats(t,p).filter(b=>b.at<=t);
    const spontaneous=p.pulsePresent&&p.pulse>0&&!['vf','asystole'].includes(p.rhythm);
    const recent=(cpr?.running?this.compressions:compressions.length?compressions:this.compressions).filter(c=>at>=c.at&&at-c.at<=1600),lastCompression=recent.at(-1);
    const compressionRate=recent.length>1?60000*(recent.length-1)/(recent.at(-1)!.at-recent[0].at):0;
    const quality=lastCompression&&compressionRate>=60?clamp(lastCompression.depthCm/5)*clamp(compressionRate/100):0;
    const cprFlow=spontaneous?0:PHYSIOLOGY.cprFlow*quality;
    const targetFlow=flowTarget??(spontaneous?1:cprFlow);
    if(!old){this.referenceBreathing=p.respiration||12;this.lungCO2=p.co2;this.expiredCO2=p.co2;this.oxygen=p.spo2;this.flow=targetFlow;}
    else {
      // An explicit new CO2 baseline recalibrates ventilation; respiration alone changes clearance.
      if(this.calibrate||p.co2!==old.co2){this.referenceBreathing=p.respiration||this.referenceBreathing;if(spontaneous)this.lungCO2=p.co2;}
      if(p.spo2!==old.spo2)this.oxygen=p.spo2;
      this.flow=targetFlow+(this.flow-targetFlow)*Math.exp(-dt/PHYSIOLOGY.circulationTau);
      const ventilation=p.respiration/this.referenceBreathing;
      const delivery=p.co2*this.flow;
      this.lungCO2=ventilation>0?delivery/ventilation+(this.lungCO2-delivery/ventilation)*Math.exp(-dt*ventilation/PHYSIOLOGY.lungTau):this.lungCO2+delivery*dt/PHYSIOLOGY.lungTau;
      this.lungCO2=clamp(this.lungCO2,0,100);
      // Limited oxygen reserve for apnoea; baseline saturation remains instructor calibrated.
      const oxygenTarget=p.respiration>0?p.spo2:Math.max(0,p.spo2-45);
      this.oxygen=oxygenTarget+(this.oxygen-oxygenTarget)*Math.exp(-dt/PHYSIOLOGY.oxygenTau);
    }
    if(p.respiration>0)this.expiredCO2=this.lungCO2;
    if(this.last!==null&&p.respiration>0&&p.respiration===old?.respiration){
      const cycle=Math.floor(at*p.respiration/60000-CAPNO_PLATEAU_END);
      const previousCycle=Math.floor(this.last*p.respiration/60000-CAPNO_PLATEAU_END);
      if(cycle>previousCycle)this.lastExpiration={at,value:+this.expiredCO2.toFixed(2)};
    }
    const compressionBeats=recent.map((c,i)=>({at:c.at/1000,index:i,interval:60/Math.max(1,compressionRate)}));
    const pulse=beats.filter(b=>b.at+.27<=t).at(-1);
    const shape=spontaneous?pressurePulse(t,beats):cprFlow>0?pressurePulse(t,compressionBeats):0;
    this.frame={at,flow:this.flow,pressureScale:this.flow,pressureShape:shape,pleth:spontaneous?plethAt(t,beats):0,capno:capnogram(t,p.respiration,this.lungCO2),co2:this.expiredCO2,spo2:this.oxygen,ventilating:p.respiration>0,electricalAt:electrical.at(-1)?.at??null,mechanicalAt:spontaneous?(beats.at(-1)?.at??null):null,pulseAt:spontaneous&&pulse?pulse.at+.27:null,cprFlow};
    this.calibrate=false;this.last=at;this.previous={...p};return this.frame;
  }
  patient(p:Patient,paced=false):Patient{return {...p,pulsePresent:p.pulsePresent&&p.pulse>0&&!['vf','asystole'].includes(p.rhythm),pulse:paced?p.pulse:Math.min(p.pulse,p.rate),co2:+this.frame.co2.toFixed(2),spo2:+this.frame.spo2.toFixed(2),systolic:Math.round(p.systolic*this.frame.pressureScale),diastolic:Math.round(p.diastolic*this.frame.pressureScale)};}
  snapshot(){return {profile:PHYSIOLOGY_PROFILE,coefficients:PHYSIOLOGY,alveolarCO2:this.lungCO2,frame:{...this.frame},baseline:this.previous?{...this.previous}:null,referenceBreathing:this.referenceBreathing};}
}
