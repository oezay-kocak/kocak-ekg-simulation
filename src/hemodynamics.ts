import type {HeartMechanics} from './heart-mechanics.ts';
import type {Patient} from './signal.ts';
import {cardiacBeats,perfusingBeat,plethAt,type CardiacBeat} from './cardiac-cycle.ts';
import type {VentricularEvent} from './physiology.ts';

export const HEMODYNAMICS_PROFILE='adult-beat-volume-windkessel-v1';
/** Instructor parameters, not measured patient constants or CLASSIC specifications. */
export type CirculationInputs={strokeVolumeMl:number;preload:number;contractility:number;resistance:number;compliance:number;peripheralTone:number};
export const defaultCirculation=():CirculationInputs=>({strokeVolumeMl:70,preload:1,contractility:1,resistance:1,compliance:1,peripheralTone:1});
export type BloodReturn={preloadFactor:number;meanSystemicFillingPressureMmHg:number;rightAtrialPressureMmHg:number};
export type VascularRegulation={resistanceFactor:number;peripheralToneFactor:number};
export type CirculationFrame={reflexResistanceFactor?:number;reflexPeripheralFactor?:number;bloodPreloadFactor?:number;venousReturnCapacityLMin?:number;meanSystemicFillingPressureMmHg?:number;rightAtrialPressureMmHg?:number;at:number;heartRate:number|null;pulseRate:number|null;mechanicalPresent:boolean;centralPulsePresent:boolean;strokeVolumeMl:number;cardiacOutput:number;assistedOutput:number;totalOutput:number;referenceOutput:number;systemicResistance:number;arterialCompliance:number;venousPressure:number;pressure:number;systolic:number;diastolic:number;meanPressure:number;pressureShape:number;perfusionIndex:number;quality:'good'|'weak'|'absent';pleth:number;electricalAt:number|null;mechanicalAt:number|null;pulseAt:number|null;electricalCount:number;mechanicalCount:number};
type Ejection={at:number;volume:number;duration:number};
type Mechanical={at:number;volume:number};
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
const filling=(period:number)=>1-Math.exp(-Math.max(.03,period-.18)/.55);
const rate=(times:number[])=>times.length>=2?Math.round(60000*(times.length-1)/(times.at(-1)!-times[0])):null;
const initialFrame=():CirculationFrame=>({at:0,heartRate:null,pulseRate:null,mechanicalPresent:false,centralPulsePresent:false,strokeVolumeMl:0,cardiacOutput:0,assistedOutput:0,totalOutput:0,referenceOutput:4.2,systemicResistance:20,arterialCompliance:1.5,venousPressure:5,pressure:5,systolic:5,diastolic:5,meanPressure:5,pressureShape:0,perfusionIndex:0,quality:'absent',pleth:0,electricalAt:null,mechanicalAt:null,pulseAt:null,electricalCount:0,mechanicalCount:0});

/** Two-element arterial reservoir: C dP/dt = Q_ejection - (P-Pv)/R.
 * Each effective ventricular event injects its stroke volume over 120 ms.
 * R/C are calibrated to the instructor's baseline BP; subsequent rate/capture
 * changes act through beat volume, filling and actual mechanical events. */
export class Hemodynamics{
  inputs=defaultCirculation();frame=initialFrame();
  private last:number|null=null;private calibrated=false;
  private baseline={rate:60,sys:122,dia:82,strokeVolumeMl:70};private baseR=20;private baseC=1.5;
  private regulation:VascularRegulation|undefined;
  reference(p?:Patient){if(!this.calibrated&&p)this.calibrate(p);return {strokeVolumeMl:this.baseline.strokeVolumeMl,rate:this.baseline.rate,meanPressure:5+this.baseR*this.baseline.strokeVolumeMl*this.baseline.rate/1000};}
  private pressure=5;private ejections:Ejection[]=[];
  private electrical:number[]=[];private mechanical:Mechanical[]=[];
  private lastElectrical=-Infinity;private lastMechanical=-Infinity;
  private pressureSamples:{at:number;value:number}[]=[];private electricalCount=0;private mechanicalCount=0;
  private external:Mechanical[]=[];private nextCpr:number|null=null;private cprRate=0;private revision=0;private advanceKey='';
  reset(){this.regulation=undefined;this.inputs=defaultCirculation();this.frame=initialFrame();this.last=null;this.calibrated=false;this.ejections=[];this.electrical=[];this.mechanical=[];this.lastElectrical=-Infinity;this.lastMechanical=-Infinity;this.pressureSamples=[];this.electricalCount=0;this.mechanicalCount=0;this.external=[];this.nextCpr=null;this.cprRate=0;this.revision=0;this.advanceKey='';}
  setInputs(patch:Partial<CirculationInputs>){const next={...this.inputs,...patch};for(const [k,lo,hi] of [['strokeVolumeMl',10,150],['preload',.1,1.5],['contractility',0,1.5],['resistance',.2,3],['compliance',.3,3],['peripheralTone',.2,5]] as const)if(!Number.isFinite(next[k])||next[k]<lo||next[k]>hi)return false;this.inputs=next;this.revision++;return true;}
  calibrate(p:Patient){this.revision++;
    this.baseline={rate:Math.max(18,p.pulse||p.rate),sys:p.systolic,dia:p.diastolic,strokeVolumeMl:this.inputs.strokeVolumeMl};
    const pv=5,period=60/this.baseline.rate,duration=Math.min(.12,period*.4),sys=Math.max(.1,p.systolic-pv),dia=Math.max(.05,p.diastolic-pv),tau=(period-duration)/Math.log(sys/dia);
    const rs=sys*duration*(-Math.expm1(-period/tau))/(this.inputs.strokeVolumeMl*(-Math.expm1(-duration/tau)));
    this.baseR=rs/.06;this.baseC=tau/rs;this.calibrated=true;
    // Start an authored baseline in its established phase, rather than injecting a startup shock.
    if(this.last===null){const b=cardiacBeats(0,p,12).filter(b=>b.at<=0).at(-1),phase=b?-b.at:0;
      this.pressure=pv+(phase<duration?sys/(1-Math.exp(-duration/tau))+(dia-sys/(1-Math.exp(-duration/tau)))*Math.exp(-phase/tau):sys*Math.exp(-(phase-duration)/tau));
      if(b&&b.at<0&&phase<duration&&p.pulsePresent&&p.pulse>0&&!['vf','asystole'].includes(p.rhythm))this.ejections.push({at:b.at*1000,volume:this.inputs.strokeVolumeMl,duration:duration*1000});
      if(!p.pulsePresent||p.pulse===0||['vf','asystole'].includes(p.rhythm))this.pressure=pv;
    }
  }
  private advancePressure(until:number){
    if(this.last===null){this.last=until;return;}
    const r=this.baseR*this.inputs.resistance*(this.regulation?.resistanceFactor??1)*.06,c=this.baseC*this.inputs.compliance,tau=r*c;
    while(this.last<until){
      this.ejections=this.ejections.filter(e=>e.at+e.duration>this.last!+1e-7);
      const end=Math.min(until,...this.ejections.map(e=>e.at+e.duration)),dt=(end-this.last)/1000;
      const q=this.ejections.reduce((n,e)=>n+e.volume/(e.duration/1000),0),equilibrium=5+q*r;
      this.pressure=equilibrium+(this.pressure-equilibrium)*Math.exp(-dt/tau);this.last=end;
    }
  }
  advance(at:number,p:Patient,paced?:readonly VentricularEvent[],cprFlow=0,cpr?:{running:boolean;rate:number;depthCm:number},blood?:BloodReturn,regulation?:VascularRegulation,heart?:HeartMechanics){
    this.regulation=regulation;
    if(this.last!==null&&at<this.last)throw Error('Hemodynamics time must be monotonic');
    if(!this.calibrated)this.calibrate(p);
    const heartKey=heart?`/${heart.frame.rightVolumeMl}/${heart.frame.pulmonaryVolumeMl}`:'';
    const key=heartKey+`${p.rate}/${p.pulse}/${p.pulsePresent}/${p.rhythm}/${paced?paced.length+'/'+paced.at(-1)?.at:'native'}/${this.revision}/${cprFlow}/${cpr?.running}/${cpr?.rate}/${cpr?.depthCm}`;if(this.frame.at===at&&this.advanceKey===key+(regulation?`/${regulation.resistanceFactor}/${regulation.peripheralToneFactor}`:'')+(blood?`/${blood.preloadFactor}/${blood.rightAtrialPressureMmHg}/${blood.meanSystemicFillingPressureMmHg}`:''))return this.frame;this.advanceKey=key+(regulation?`/${regulation.resistanceFactor}/${regulation.peripheralToneFactor}`:'')+(blood?`/${blood.preloadFactor}/${blood.rightAtrialPressureMmHg}/${blood.meanSystemicFillingPressureMmHg}`:'');
    const t=at/1000;
    const native=cardiacBeats(t,p,12);
    const es=paced?paced.slice(-16).map(e=>({at:e.at+(e.paced?95:0),mechanical:e.mechanical,mechanicalAt:e.at+(e.paced?150:0)})):native.map(b=>({at:b.at*1000,mechanical:perfusingBeat(b,p),mechanicalAt:b.at*1000}));
    for(const e of es){if(e.at<=at&&e.at-this.lastElectrical>=80){this.electrical.push(e.at);this.lastElectrical=e.at;this.electricalCount++;}}
    for(const e of es){if(!e.mechanical||e.mechanicalAt>at||e.mechanicalAt-this.lastMechanical<80)continue;
      const rr=Number.isFinite(this.lastMechanical)?(e.mechanicalAt-this.lastMechanical)/1000:60/this.baseline.rate;
      const preferred=clamp(this.inputs.strokeVolumeMl*this.inputs.preload*this.inputs.contractility*clamp(filling(rr)/filling(60/this.baseline.rate),.1,1.5),0,200);
      const volume=heart?(e.mechanicalAt<0?this.baseline.strokeVolumeMl:heart.eject(rr)):blood?Math.min(preferred*blood.preloadFactor,this.baseline.strokeVolumeMl*this.baseline.rate*blood.preloadFactor*rr/60):preferred;
      // Near-zero ejection is electrical activity without a useful mechanical pulse.
      if(volume>=2){this.mechanical.push({at:e.mechanicalAt,volume});this.mechanicalCount++;}
      this.lastMechanical=e.mechanicalAt;
      if(e.mechanicalAt>=0&&(this.last===null||e.mechanicalAt>=this.last)){
        this.advancePressure(e.mechanicalAt);this.ejections.push({at:e.mechanicalAt,volume,duration:Math.min(120,rr*1000*.4)});
      }
    }
    const eh=this.electrical.length>1?Math.max(5000,3*(this.electrical.at(-1)!-this.electrical.at(-2)!)):12000,mh=this.mechanical.length>1?Math.max(5000,3*(this.mechanical.at(-1)!.at-this.mechanical.at(-2)!.at)):12000;
    this.electrical=this.electrical.filter(v=>at-v<=eh).slice(-7);this.mechanical=this.mechanical.filter(v=>at-v.at<=mh).slice(-7);
    const rr=this.mechanical.length>=2?(this.mechanical.at(-1)!.at-this.mechanical[0].at)/(this.mechanical.length-1):60000/this.baseline.rate;
    const mechanicalPresent=!!this.mechanical.length&&at-this.mechanical.at(-1)!.at<=Math.max(1800,1.8*rr);
    const recentElectrical=this.electrical.length&&at-this.electrical.at(-1)!<=Math.max(1800,1.8*(this.electrical.length>1?(this.electrical.at(-1)!-this.electrical[0])/(this.electrical.length-1):60000/p.rate));
    const hr=recentElectrical?rate(this.electrical):null,pr=mechanicalPresent?rate(this.mechanical.map(e=>e.at)):null;
    const sv=mechanicalPresent?this.mechanical.reduce((n,e)=>n+e.volume,0)/this.mechanical.length:0,co=pr===null?0:pr*sv/1000;
    if(!mechanicalPresent&&cpr?.running&&cpr.rate>0){
      if(this.nextCpr===null||this.cprRate!==cpr.rate)this.nextCpr=at;this.cprRate=cpr.rate;
      while(this.nextCpr<=at){const compressionAt=this.nextCpr;this.nextCpr+=60000/cpr.rate;if(this.last===null||compressionAt>=this.last){this.advancePressure(compressionAt);const strength=(this.baseline.rate/cpr.rate)*.25*clamp(cpr.depthCm/5,0,1)*clamp(cpr.rate/100,0,1);const volume=heart?heart.eject(60/cpr.rate,strength):this.inputs.strokeVolumeMl*strength*(blood?.preloadFactor??1);this.ejections.push({at:compressionAt,volume,duration:120});this.external.push({at:compressionAt,volume});}}
    }else this.nextCpr=null;
    this.advancePressure(at);
    this.external=this.external.filter(e=>at-e.at<=5000).slice(-7);const er=rate(this.external.map(e=>e.at)),externalRecent=this.external.length>1&&at-this.external.at(-1)!.at<1.8*(this.external.at(-1)!.at-this.external.at(-2)!.at);const assistedOutput=externalRecent&&er?er*this.external.reduce((n,e)=>n+e.volume,0)/this.external.length/1000:0;
    const referenceOutput=this.baseline.strokeVolumeMl*this.baseline.rate/1000;
    let sys=this.frame.systolic,dia=this.frame.diastolic,mean=this.frame.meanPressure;
    if(this.pressureSamples.at(-1)?.at!==at)this.pressureSamples.push({at,value:this.pressure});
    if(at%20===0||this.pressureSamples.length===1){const window=mechanicalPresent?clamp(2*rr,1000,8000):1000;this.pressureSamples=this.pressureSamples.filter(v=>at-v.at<=window);
      const values=this.pressureSamples.map(s=>s.value);sys=Math.max(...values);dia=Math.min(...values);mean=values.reduce((a,b)=>a+b,0)/values.length;
    }
    const pi=mechanicalPresent?3*Math.sqrt(clamp(mean/75,0,1)*clamp((sys-dia)/40,0,1))*clamp(co/4.5,0,1)/(this.inputs.peripheralTone*(regulation?.peripheralToneFactor??1)):0;
    const quality=!mechanicalPresent||pi<.2?'absent':pi>=(this.frame.quality==='good'?1.35:1.5)?'good':'weak';const centralPulsePresent=mechanicalPresent&&sys-dia>=5&&mean>=20;
    const beats:CardiacBeat[]=this.mechanical.map((e,i,a)=>({at:e.at/1000,index:i,interval:i?(e.at-a[i-1].at)/1000:rr/1000}));
    const lastPulse=beats.filter(b=>b.at+.27<=t).at(-1);
    this.frame={...(regulation?{reflexResistanceFactor:regulation.resistanceFactor,reflexPeripheralFactor:regulation.peripheralToneFactor}:{}),...(blood?{bloodPreloadFactor:blood.preloadFactor,venousReturnCapacityLMin:referenceOutput*blood.preloadFactor,meanSystemicFillingPressureMmHg:blood.meanSystemicFillingPressureMmHg,rightAtrialPressureMmHg:blood.rightAtrialPressureMmHg}:{}),at,heartRate:hr,pulseRate:pr,mechanicalPresent,centralPulsePresent,strokeVolumeMl:sv,cardiacOutput:co,assistedOutput,totalOutput:co+assistedOutput,referenceOutput,systemicResistance:this.baseR*this.inputs.resistance*(regulation?.resistanceFactor??1),arterialCompliance:this.baseC*this.inputs.compliance,venousPressure:5,pressure:this.pressure,systolic:sys,diastolic:dia,meanPressure:mean,pressureShape:sys-dia>.001?clamp((this.pressure-dia)/(sys-dia),0,1):0,perfusionIndex:pi,quality,pleth:mechanicalPresent?plethAt(t,beats)*clamp(pi/3,0,1.5):0,electricalAt:recentElectrical?(this.electrical.at(-1)??null):null,mechanicalAt:mechanicalPresent?this.mechanical.at(-1)!.at:null,pulseAt:mechanicalPresent&&lastPulse?(lastPulse.at+.27)*1000:null,electricalCount:this.electricalCount,mechanicalCount:this.mechanicalCount};
    return this.frame;
  }
  bounds(sys:number,dia:number){if(sys===dia)return {sys,dia};return {sys:5+(sys-5)*(this.frame.systolic-5)/(this.baseline.sys-5),dia:5+(dia-5)*(this.frame.diastolic-5)/(this.baseline.dia-5)};}
  patient(p:Patient):Patient{return {...p,pulsePresent:this.frame.centralPulsePresent,pulse:this.frame.pulseRate??0,systolic:Math.round(this.frame.systolic),diastolic:Math.round(this.frame.diastolic)};}
  centralPulse(at:number){return {at,present:this.frame.centralPulsePresent,rate:this.frame.centralPulsePresent?this.frame.pulseRate:null,source:'mechanical-beats' as const};}
  snapshot(){return structuredClone({profile:HEMODYNAMICS_PROFILE,inputs:this.inputs,baseline:this.baseline,beats:{electrical:this.electrical,mechanical:this.mechanical,compressions:this.external},frame:this.frame});}
}
