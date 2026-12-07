/** Reduced adult 37 °C teaching model. Fixed effective stores, not a whole-body biochemical model. */
export const BLOOD_GAS_PROFILE='adult-carbon-buffer-v1';
export const BLOOD_GAS={alpha:.0307,pK:6.1,referencePH:7.4,referencePCO2:40,bufferSlope:25,stpdMlMmol:22.414,gasConversion:863,tissueVolumeL:12,arterialVolumeL:1,referenceOutputLMin:5,referenceProductionMlMin:200,referenceAlveolarVentilationMlMin:4200,referenceDeadspaceFraction:.05} as const;
const B=BLOOD_GAS;
export const referenceBicarbonate=B.alpha*B.referencePCO2*10**(B.referencePH-B.pK);
export type Chemistry={pco2:number;pH:number;bicarbonateMmoll:number;totalCO2Mmoll:number};
/** Henderson-Hasselbalch plus a linear non-bicarbonate buffer line. No renal compensation. */
export function chemistryFromPressure(pco2:number,base=0):Chemistry{
  if(!Number.isFinite(pco2)||pco2<0||!Number.isFinite(base)||Math.abs(base)>20)throw Error('Invalid blood gas chemistry');
  let ph:number=B.referencePH,lo=3,hi=10;
  for(let n=0;n<35;n++){const h=B.alpha*pco2*10**(ph-B.pK),f=h+B.bufferSlope*(ph-B.referencePH)-referenceBicarbonate-base;
    if(Math.abs(f)<1e-11)return {pco2,pH:ph,bicarbonateMmoll:h,totalCO2Mmoll:h+B.alpha*pco2};
    if(f>0)hi=ph;else lo=ph;const next=ph-f/(Math.LN10*h+B.bufferSlope);ph=next>lo&&next<hi?next:(lo+hi)/2;
  }
  throw Error('Blood gas pressure solver did not converge');
}
export function chemistryFromContent(totalCO2Mmoll:number,base=0):Chemistry{
  if(!Number.isFinite(totalCO2Mmoll)||totalCO2Mmoll<0||!Number.isFinite(base)||Math.abs(base)>20)throw Error('Invalid blood gas content');
  let lo=3,hi=B.referencePH+(referenceBicarbonate+base)/B.bufferSlope,ph=Math.min(B.referencePH,hi-.01);
  for(let n=0;n<40;n++){const h=referenceBicarbonate+base-B.bufferSlope*(ph-B.referencePH),ratio=10**(B.pK-ph),f=h*(1+ratio)-totalCO2Mmoll;
    if(Math.abs(f)<1e-10)return {pco2:h*ratio/B.alpha,pH:ph,bicarbonateMmoll:Math.max(0,h),totalCO2Mmoll};
    if(f>0)lo=ph;else hi=ph;const next=ph-f/(-B.bufferSlope*(1+ratio)-Math.LN10*h*ratio);ph=next>lo&&next<hi?next:(lo+hi)/2;
  }
  throw Error('Blood gas content solver did not converge');
}
export type BloodGasInputs={enabled:boolean;baseExcessMmoll:number;respiratoryQuotient:number;alveolarDeadspaceFraction:number};
export const defaultBloodGas:BloodGasInputs={enabled:false,baseExcessMmoll:0,respiratoryQuotient:.8,alveolarDeadspaceFraction:.05};
export type BloodGasContext={cardiacOutputLMin:number;alveolarVentilationMlMin:number;frcMl:number;oxygenDemandMlMin:number;shuntFraction:number};
export type BloodGasSample={id:string;at:number;temperatureC:37;paCO2:number;paO2:number;pH:number;bicarbonateMmoll:number;etCO2:number|null;etAt:number|null};
export type BloodGasFrame={at:number;active:boolean;paCO2:number;venousPCO2:number;alveolarPCO2:number;expiredPlateauCO2:number;pH:number;bicarbonateMmoll:number;venousPH:number;venousBicarbonateMmoll:number;arterialTotalCO2Mmoll:number;venousTotalCO2Mmoll:number;effectiveAlveolarDeadspaceFraction:number;productionMlMin:number;excretionMlMin:number;exchangeMlMin:number;storedMmol:number;producedMmol:number;exhaledMmol:number;initialMmol:number;sampleAvailable:boolean};
const baselineContext:BloodGasContext={cardiacOutputLMin:5,alveolarVentilationMlMin:4200,frcMl:2500,oxygenDemandMlMin:250,shuntFraction:0};
export class BloodGasModel{
  inputs={...defaultBloodGas};frame!:BloodGasFrame;samples:BloodGasSample[]=[];
  private last:number|null=null;private context:BloodGasContext|null=null;private previousInputs:BloodGasInputs|null=null;
  private tissue=0;private arterial=0;private alveolar=0;private initial=0;private produced=0;private exhaled=0;private gasVolumeMl=2500;private initialized=false;
  constructor(){this.initialize(baselineContext);this.observe(0,baselineContext);}
  reset(){Object.assign(this,new BloodGasModel());}
  setInputs(patch:Partial<BloodGasInputs>){
    if(!patch||typeof patch!=='object'||Array.isArray(patch))return false;
    const ranges:Record<string,[number,number]>={baseExcessMmoll:[-20,20],respiratoryQuotient:[.6,1.2],alveolarDeadspaceFraction:[0,.7]};
    for(const [key,value] of Object.entries(patch)){if(key==='enabled'){if(typeof value!=='boolean')return false;}else{const r=ranges[key];if(!r||typeof value!=='number'||!Number.isFinite(value)||value<r[0]||value>r[1])return false;}}
    this.inputs={...this.inputs,...patch};return true;
  }
  private initialize(c:BloodGasContext){
    const referenceAlveolar=B.referenceProductionMlMin*B.gasConversion/(B.referenceAlveolarVentilationMlMin*(1-B.referenceDeadspaceFraction));
    const ca=chemistryFromPressure(referenceAlveolar,this.inputs.baseExcessMmoll).totalCO2Mmoll;
    this.arterial=ca*B.arterialVolumeL;this.tissue=(ca+B.referenceProductionMlMin/B.stpdMlMmol/B.referenceOutputLMin)*B.tissueVolumeL;
    this.gasVolumeMl=c.frcMl;this.alveolar=referenceAlveolar*c.frcMl/(B.gasConversion*B.stpdMlMmol);this.initial=this.arterial+this.tissue+this.alveolar;
  }
  private deadspace(i=this.inputs){return i.alveolarDeadspaceFraction;}
  private values(c:BloodGasContext,i=this.inputs){
    const a=chemistryFromContent(this.arterial/B.arterialVolumeL,i.baseExcessMmoll),v=chemistryFromContent(this.tissue/B.tissueVolumeL,i.baseExcessMmoll),pa=this.alveolar*B.gasConversion*B.stpdMlMmol/this.gasVolumeMl;
    const cap=chemistryFromPressure(pa,i.baseExcessMmoll),dead=this.deadspace(i),production=c.oxygenDemandMlMin*i.respiratoryQuotient/B.stpdMlMmol;
    const transport=c.cardiacOutputLMin*(v.totalCO2Mmoll-a.totalCO2Mmoll),exchange=c.cardiacOutputLMin*(1-c.shuntFraction)*(v.totalCO2Mmoll-cap.totalCO2Mmoll);
    const excretion=c.alveolarVentilationMlMin*(1-dead)*pa/(B.gasConversion*B.stpdMlMmol);
    return {a,v,pa,dead,production,transport,exchange,excretion};
  }
  private observe(at:number,c:BloodGasContext){const x=this.values(c);this.frame={at,active:this.inputs.enabled,paCO2:x.a.pco2,venousPCO2:x.v.pco2,alveolarPCO2:x.pa,expiredPlateauCO2:x.pa*(1-x.dead),pH:x.a.pH,bicarbonateMmoll:x.a.bicarbonateMmoll,venousPH:x.v.pH,venousBicarbonateMmoll:x.v.bicarbonateMmoll,arterialTotalCO2Mmoll:x.a.totalCO2Mmoll,venousTotalCO2Mmoll:x.v.totalCO2Mmoll,effectiveAlveolarDeadspaceFraction:x.dead,productionMlMin:x.production*B.stpdMlMmol,excretionMlMin:x.excretion*B.stpdMlMmol,exchangeMlMin:x.exchange*B.stpdMlMmol,storedMmol:this.tissue+this.arterial+this.alveolar,producedMmol:this.produced,exhaledMmol:this.exhaled,initialMmol:this.initial,sampleAvailable:this.inputs.enabled&&c.cardiacOutputLMin>=.2};}
  advance(at:number,c:BloodGasContext){
    if(!Number.isFinite(at)||at<0||this.last!==null&&at<this.last)throw Error('Blood gas time must be monotonic');
    if(!Object.values(c).every(Number.isFinite)||c.cardiacOutputLMin<0||c.cardiacOutputLMin>100||c.alveolarVentilationMlMin<0||c.alveolarVentilationMlMin>90000||c.frcMl<500||c.frcMl>6000||c.oxygenDemandMlMin<0||c.oxygenDemandMlMin>2000||c.shuntFraction<0||c.shuntFraction>.5)throw Error('Invalid blood gas context');
    if(this.inputs.enabled&&!this.initialized){this.initialize(c);this.initialized=true;this.last=at;}
    let dt=this.last===null?0:(at-this.last)/60000;
    if(this.previousInputs?.enabled&&this.context)while(dt>1e-12){const step=Math.min(dt,2/60000),x=this.values(this.context,this.previousInputs);
      const production=x.production*step,exchange=x.exchange*step,transport=x.transport*step,excretion=x.excretion*step;
      this.tissue+=production-transport;this.arterial+=transport-exchange;this.alveolar+=exchange-excretion;
      if(Math.min(this.tissue,this.arterial,this.alveolar)<-1e-9)throw Error('Negative carbon store');
      this.produced+=production;this.exhaled+=excretion;dt-=step;
    }
    // Changing effective FRC changes partial pressure at conserved carbon amount; no instantaneous gas is created.
    this.gasVolumeMl=c.frcMl;this.observe(at,c);this.context={...c};this.previousInputs={...this.inputs};this.last=at;return this.frame;
  }
  sample(at:number,paO2:number,etCO2:number|null,etAt:number|null){
    if(!Number.isFinite(paO2)||paO2<0||paO2>713||etCO2!==null&&(!Number.isFinite(etCO2)||etCO2<0)||etAt!==null&&(!Number.isFinite(etAt)||etAt<0||etAt>at))return null;
    if(!this.frame.sampleAvailable||at!==this.frame.at||!this.context)return null;
    const s:BloodGasSample={id:'bga-'+at+'-'+this.samples.length,at,temperatureC:37,paCO2:this.frame.paCO2,paO2,pH:this.frame.pH,bicarbonateMmoll:this.frame.bicarbonateMmoll,etCO2,etAt};
    this.samples.push(s);return structuredClone(s);
  }
  snapshot(){return structuredClone({profile:BLOOD_GAS_PROFILE,coefficients:BLOOD_GAS,inputs:this.inputs,frame:this.frame,samples:this.samples,stores:{tissueMmol:this.tissue,arterialMmol:this.arterial,alveolarMmol:this.alveolar,gasVolumeMl:this.gasVolumeMl},context:this.context});}
}
