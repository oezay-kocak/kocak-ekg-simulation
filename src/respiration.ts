import type {BloodGasFrame} from './blood-gas.ts';
import type {LungFrame} from './lung-mechanics.ts';
import type {Patient} from './signal.ts';

export const RESPIRATION_PROFILE='adult-alveolar-reserve-v1';
/** Adult, sea-level, well-mixed teaching model. These are our coefficients, not CLASSIC algorithms. */
export const RESPIRATION={dryPressure:713,gasConversion:863,rq:.8,p50:26.8,hill:2.7,aaGradient:5,etGradient:3,saturationLagSeconds:4,co2BufferEquivalentMl:30000,co2BloodConductanceMlMinMmHg:21} as const;
export type RespirationInputs={enabled:boolean;fio2:number;tidalVolumeMl:number;deadSpaceMl:number;frcMl:number;oxygenConsumptionMlMin:number;haemoglobinGdl:number;bloodVolumeMl:number;ventilationOn:boolean;ventilationRate:number;ventilationTidalVolumeMl:number;airwayOpen:boolean;leakFraction:number};
export const defaultRespiration:RespirationInputs={enabled:false,fio2:.21,tidalVolumeMl:500,deadSpaceMl:150,frcMl:2500,oxygenConsumptionMlMin:250,haemoglobinGdl:15,bloodVolumeMl:5000,ventilationOn:false,ventilationRate:10,ventilationTidalVolumeMl:600,airwayOpen:true,leakFraction:0};
const ranges:Record<string,[number,number]>={fio2:[.21,1],tidalVolumeMl:[0,1500],deadSpaceMl:[0,1000],frcMl:[500,6000],oxygenConsumptionMlMin:[100,600],haemoglobinGdl:[5,20],bloodVolumeMl:[2000,8000],ventilationRate:[1,40],ventilationTidalVolumeMl:[0,1500],leakFraction:[0,1]};
const clamp=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n));
export function oxygenSaturation(po2:number){return po2<=0?0:1/(1+(RESPIRATION.p50/po2)**RESPIRATION.hill);}
export type PulmonaryGas={shuntFraction:number;venousContentMlDl:number};
export type RespirationFrame={effectiveDeadSpaceMl?:number;shuntFraction?:number;at:number;source:'spontaneous'|'controlled';attemptedRate:number;respiration:number;deliveredTidalVolumeMl:number;alveolarTidalVolumeMl:number;minuteVentilationLMin:number;alveolarVentilationLMin:number;alveolarO2:number;alveolarCO2:number;arterialO2:number;saturation:number;endTidalCO2:number;co2Overrange:boolean;capno:number;reserveAbove90Ml:number;lastExpirationAt:number|null;expirations:number;perfusion:number};

export class RespirationModel{
  inputs={...defaultRespiration};
  private bloodGas:BloodGasFrame|null=null;private mechanics:LungFrame|null=null;private mechanicalExpiration=-1;private pulmonary:PulmonaryGas|null=null;private mixedAt:number|null=null;private mixedPo2=93.36333333333333;
  private externalBlood:{volumeMl:number;haemoglobinGdl:number}|null=null;private externalMetabolism=false;private last:number|null=null;private o2=98.36333333333333;private co2=41.095238095238095;private venousCO2=50.61904761904762;
  private saturation=oxygenSaturation(this.o2-RESPIRATION.aaGradient)*100;
  private expired=this.co2-RESPIRATION.etGradient;private start:number|null=null;private period=0;private breathKey='';private sampled=false;private expirations=0;private lastExpiration:number|null=null;
  frame!:RespirationFrame;
  constructor(){this.advance(0,12,1);this.last=null;}
  reset(){this.bloodGas=null;this.mechanics=null;this.mechanicalExpiration=-1;this.pulmonary=null;this.mixedAt=null;this.mixedPo2=93.36333333333333;this.externalBlood=null;this.externalMetabolism=false;this.inputs={...defaultRespiration};this.last=null;this.o2=98.36333333333333;this.co2=41.095238095238095;this.venousCO2=50.61904761904762;this.saturation=oxygenSaturation(this.o2-RESPIRATION.aaGradient)*100;this.expired=this.co2-RESPIRATION.etGradient;this.start=null;this.period=0;this.breathKey='';this.sampled=false;this.expirations=0;this.lastExpiration=null;this.advance(0,12,1);this.last=null;}
  setInputs(patch:Partial<RespirationInputs>){
    if(!patch||typeof patch!=='object'||Array.isArray(patch))return false;
    for(const [key,value] of Object.entries(patch)){
      if(!Object.hasOwn(defaultRespiration,key))return false;
      if(typeof defaultRespiration[key as keyof RespirationInputs]==='boolean'){if(typeof value!=='boolean')return false;}
      else {const r=ranges[key];if(typeof value!=='number'||!Number.isFinite(value)||!r||value<r[0]||value>r[1])return false;}
    }
    this.inputs={...this.inputs,...patch};return true;
  }
  advance(at:number,spontaneousRate:number,flow:number,oxygenUptakeMlMin?:number,blood?:{volumeMl:number;haemoglobinGdl:number},lung?:PulmonaryGas,mechanics?:LungFrame,bloodGas?:BloodGasFrame){
    this.bloodGas=bloodGas?{...bloodGas}:null;
    this.mechanics=mechanics?{...mechanics}:null;
    if(lung&&(!Number.isFinite(lung.shuntFraction)||lung.shuntFraction<0||lung.shuntFraction>.5||!Number.isFinite(lung.venousContentMlDl)||lung.venousContentMlDl<0))throw Error('Invalid pulmonary gas mix');this.pulmonary=lung?{...lung}:null;
    if(blood&&(!Number.isFinite(blood.volumeMl)||blood.volumeMl<1||!Number.isFinite(blood.haemoglobinGdl)||blood.haemoglobinGdl<0||blood.haemoglobinGdl>40))throw Error('Invalid external blood state');this.externalBlood=blood?{...blood}:null;
    if(oxygenUptakeMlMin!==undefined&&(!Number.isFinite(oxygenUptakeMlMin)||oxygenUptakeMlMin<0))throw Error('Invalid external oxygen uptake');this.externalMetabolism=oxygenUptakeMlMin!==undefined;
    if(this.last!==null&&at<this.last)throw Error('Respiration time must be monotonic');
    const i=this.inputs,hb=blood?.haemoglobinGdl??i.haemoglobinGdl,bv=blood?.volumeMl??i.bloodVolumeMl,dt=this.last===null?0:(at-this.last)/1000;
    const rate=i.ventilationOn?i.ventilationRate:spontaneousRate;
    const controlled=(mechanics?.controlled&&i.ventilationOn)||mechanics?.spontaneous,delivered=rate>0&&i.airwayOpen?(controlled?mechanics.expiredTidalVolumeMl:(i.ventilationOn?i.ventilationTidalVolumeMl:i.tidalVolumeMl)*(1-i.leakFraction)):0;
    const effectiveRate=mechanics?.spontaneous&&rate>0?(mechanics.spontaneousRate??0):rate;
    const deadSpace=i.deadSpaceMl+(controlled?mechanics.extraDeadSpaceMl:0),alveolar=Math.max(0,delivered-deadSpace),va=alveolar*effectiveRate;
    const perfusion=clamp(flow,0,2),uptake=oxygenUptakeMlMin??i.oxygenConsumptionMlMin*perfusion;
    if(i.enabled&&dt>0){
      // VA in ml/min BTPS, metabolic gases in ml/min STPD; 863 is the conversion to mmHg.
      // Blood and FRC form a single accessible O2 store. Optional content-mixing shunt is applied below; no pH/temperature shift.
      const pa=Math.max(0,this.o2-RESPIRATION.aaGradient),sat=oxygenSaturation(pa);
      const slope=pa>0?RESPIRATION.hill*sat*(1-sat)/pa:0;
      const hbCapacity=1.34*hb*bv/100;
      const capacity=i.frcMl/RESPIRATION.gasConversion+hbCapacity*slope+.003*bv/100;
      this.o2=clamp(this.o2+dt*(va*(i.fio2*RESPIRATION.dryPressure-this.o2)/RESPIRATION.gasConversion-uptake)/(60*capacity),0,RESPIRATION.dryPressure);
      if(!bloodGas){const transport=RESPIRATION.co2BloodConductanceMlMinMmHg*perfusion*(this.venousCO2-this.co2);
      this.venousCO2=clamp(this.venousCO2+dt*(uptake*RESPIRATION.rq-transport)/(60*RESPIRATION.co2BufferEquivalentMl/RESPIRATION.gasConversion),0,300);
      this.co2=clamp(this.co2+dt*(RESPIRATION.gasConversion*transport-va*this.co2)/(i.frcMl*60),0,300);
      }
      const target=100*oxygenSaturation(this.arterial(at,hb));
      this.saturation=target+(this.saturation-target)*Math.exp(-dt/RESPIRATION.saturationLagSeconds);
    }
    if(bloodGas){this.co2=bloodGas.alveolarPCO2;this.venousCO2=bloodGas.venousPCO2;}
    let phase=0,shape=0;
    if(controlled&&mechanics){
      this.breathKey='mechanical';this.start=null;
      const alveolarExpiration=i.enabled&&i.airwayOpen&&mechanics.flowLsec<0&&mechanics.currentExpiredVolumeMl>deadSpace;
      if(alveolarExpiration&&this.mechanicalExpiration!==mechanics.breathIndex){this.expired=bloodGas?bloodGas.expiredPlateauCO2:Math.max(0,this.co2-RESPIRATION.etGradient);this.lastExpiration=at;this.expirations++;this.mechanicalExpiration=mechanics.breathIndex;}
      shape=i.enabled&&i.airwayOpen&&mechanics.flowLsec<0?clamp((mechanics.currentExpiredVolumeMl-deadSpace*.7)/Math.max(10,deadSpace*.3),0,1):0;
    }else{
    const effective=i.enabled&&rate>0&&alveolar>0,key=effective?`${rate}/${i.ventilationOn}`:'';
    if(key!==this.breathKey){this.breathKey=key;this.start=effective?at:null;this.period=effective?60000/rate:0;this.sampled=false;}
    if(effective&&this.start!==null){
      while(at>=this.start+this.period){this.start+=this.period;this.sampled=false;}
      if(!this.sampled&&at>=this.start+this.period*.2){this.expired=bloodGas?bloodGas.expiredPlateauCO2:Math.max(0,this.co2-RESPIRATION.etGradient);this.lastExpiration=at;this.expirations++;this.sampled=true;}
    }
    phase=this.start===null?0:(at-this.start)/this.period;
    shape=!effective||phase<.18||phase>.72?0:phase<.24?.96*(phase-.18)/.06:phase<.65?.96+.04*(phase-.24)/.41:(.72-phase)/.07;
    }
    const effective=i.enabled&&rate>0&&alveolar>0;
    const critical=RESPIRATION.p50*(.9/.1)**(1/RESPIRATION.hill),arterial=this.arterial(at,hb);
    const reserve=Math.max(0,(this.o2-critical-RESPIRATION.aaGradient)*i.frcMl/RESPIRATION.gasConversion)+Math.max(0,(oxygenSaturation(arterial)-.9)*1.34*hb*bv/100)+Math.max(0,arterial-critical)*.003*bv/100;
    this.frame={...(mechanics?{effectiveDeadSpaceMl:deadSpace}:{}),...(lung?{shuntFraction:lung.shuntFraction}:{}),at,source:i.ventilationOn?'controlled':'spontaneous',attemptedRate:rate,respiration:effective?effectiveRate:0,deliveredTidalVolumeMl:delivered,alveolarTidalVolumeMl:alveolar,minuteVentilationLMin:delivered*effectiveRate/1000,alveolarVentilationLMin:va/1000,alveolarO2:this.o2,alveolarCO2:this.co2,arterialO2:arterial,saturation:this.saturation,endTidalCO2:this.expired,co2Overrange:this.expired>100,capno:this.expired*shape,reserveAbove90Ml:reserve,lastExpirationAt:this.lastExpiration,expirations:this.expirations,perfusion};
    this.last=at;return this.frame;
  }
  private arterial(at:number,hb:number){
    const ideal=Math.max(0,this.o2-RESPIRATION.aaGradient);if(!this.pulmonary)return ideal;
    if(this.mixedAt!==at){const content=(po2:number)=>1.34*hb*oxygenSaturation(po2)+.003*po2,cc=content(ideal),s=this.pulmonary.shuntFraction,target=(1-s)*cc+s*Math.min(cc,this.pulmonary.venousContentMlDl);let lo=0,hi=ideal;for(let n=0;n<32;n++){const mid=(lo+hi)/2;if(content(mid)<target)lo=mid;else hi=mid;}this.mixedPo2=(lo+hi)/2;this.mixedAt=at;}
    return this.mixedPo2;
  }
  patient(p:Patient):Patient{return this.inputs.enabled?{...p,respiration:this.frame.respiration,co2:+this.frame.endTidalCO2.toFixed(2),spo2:+this.frame.saturation.toFixed(2)}:p;}
  snapshot(){return {profile:RESPIRATION_PROFILE,...(this.bloodGas?{bloodGas:{...this.bloodGas}}:{}),...(this.mechanics?{mechanics:{...this.mechanics},mechanicalExpiration:this.mechanicalExpiration}:{}),...(this.pulmonary?{pulmonary:{...this.pulmonary},mixedAt:this.mixedAt,mixedPo2:this.mixedPo2}:{}),...(this.externalBlood?{blood:{...this.externalBlood}}:{}),...(this.externalMetabolism?{metabolicSource:'systemic-oxygen-balance'}:{}),coefficients:RESPIRATION,inputs:{...this.inputs},venousCO2:this.venousCO2,frame:{...this.frame}};}
}
