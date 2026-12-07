import {oxygenSaturation} from './respiration.ts';
export const OXYGEN_PROFILE='adult-systemic-oxygen-balance-v1';
export const OXYGEN={haemoglobinCapacity:1.34,dissolvedCoefficient:.003} as const;
export type OxygenInputs={enabled:boolean;maxExtraction:number;maxRepaymentFraction:number;recoveryTimeSeconds:number};
export const defaultOxygen:OxygenInputs={enabled:false,maxExtraction:.7,maxRepaymentFraction:.2,recoveryTimeSeconds:90};
export type OxygenContext={cardiacOutputLMin:number;arterialO2MmHg:number;arterialSaturation:number;haemoglobinGdl:number;demandMlMin:number};
export type OxygenFrame=OxygenContext&{at:number;active:boolean;arterialContentMlDl:number;deliveryMlMin:number;extractionCapacityMlMin:number;basalUptakeMlMin:number;actualUptakeMlMin:number;extractionRatio:number|null;requiredExtractionRatio:number|null;deficitRateMlMin:number;repaymentRateMlMin:number;remainingDebtMl:number;cumulativeDeficitMl:number;cumulativeRepaidMl:number;cumulativeDemandMl:number;cumulativeUptakeMl:number;estimatedVenousContentMlDl:number|null;estimatedVenousSaturation:number|null;state:'inactive'|'adequate'|'supply-limited'|'no-flow'};
const baseline:OxygenContext={cardiacOutputLMin:4.2,arterialO2MmHg:93.36,arterialSaturation:.9667,haemoglobinGdl:15,demandMlMin:250};
/** Content in ml O2/dl, saturation as a fraction. No pulse-ox averaging or sensor errors enter this equation. */
export function arterialOxygenContent(hb:number,saturation:number,po2:number){
  if(![hb,saturation,po2].every(Number.isFinite)||hb<0||hb>40||saturation<0||saturation>1||po2<0||po2>713)throw Error('Invalid oxygen content inputs');
  return OXYGEN.haemoglobinCapacity*hb*saturation+OXYGEN.dissolvedCoefficient*po2;
}
const saturation=oxygenSaturation;

/** Whole-body teaching balance, not organ perfusion, lactate, tissue PO2, prognosis or a CLASSIC measurement. */
export class OxygenTransportModel{
  inputs={...defaultOxygen};
  private last:number|null=null;private debt=0;private deficit=0;private repaid=0;private demand=0;private uptake=0;
  frame!:OxygenFrame;
  constructor(){this.advance(0,baseline);this.last=null;}
  reset(){this.inputs={...defaultOxygen};this.last=null;this.debt=0;this.deficit=0;this.repaid=0;this.demand=0;this.uptake=0;this.advance(0,baseline);this.last=null;}
  setInputs(patch:Partial<OxygenInputs>){
    if(!patch||typeof patch!=='object'||Array.isArray(patch))return false;
    const ranges:Record<string,[number,number]>={maxExtraction:[.3,.9],maxRepaymentFraction:[0,.5],recoveryTimeSeconds:[30,600]};
    for(const [key,value] of Object.entries(patch)){
      if(!Object.hasOwn(defaultOxygen,key))return false;
      if(key==='enabled'){if(typeof value!=='boolean')return false;}
      else {const range=ranges[key];if(typeof value!=='number'||!Number.isFinite(value)||!range||value<range[0]||value>range[1])return false;}
    }
    this.inputs={...this.inputs,...patch};return true;
  }
  advance(at:number,c:OxygenContext){
    if(!Number.isFinite(at)||at<0||this.last!==null&&at<this.last)throw Error('Oxygen balance time must be monotonic');
    if(!Number.isFinite(c.cardiacOutputLMin)||c.cardiacOutputLMin<0||c.cardiacOutputLMin>100||!Number.isFinite(c.demandMlMin)||c.demandMlMin<0||c.demandMlMin>2000)throw Error('Invalid oxygen transport inputs');
    const content=arterialOxygenContent(c.haemoglobinGdl,c.arterialSaturation,c.arterialO2MmHg),dt=this.last===null?0:(at-this.last)/60000;
    // Left-hand fluxes are held over the engine's 2-ms interval. Repeated same-time evaluations only refresh observations.
    if(dt>0&&this.frame.active){
      const added=this.frame.deficitRateMlMin*dt,paid=Math.min(this.debt,this.frame.repaymentRateMlMin*dt);
      this.deficit+=added;this.repaid+=paid;this.debt=Math.max(0,this.debt+added-paid);
      this.demand+=this.frame.demandMlMin*dt;this.uptake+=this.frame.basalUptakeMlMin*dt+paid;
    }
    const i=this.inputs,delivery=c.cardiacOutputLMin*10*content,capacity=delivery*i.maxExtraction;
    const basal=i.enabled?Math.min(c.demandMlMin,capacity):0;
    const shortfall=i.enabled?Math.max(0,c.demandMlMin-basal):0;
    const repayment=i.enabled&&shortfall===0?Math.min(Math.max(0,capacity-basal),c.demandMlMin*i.maxRepaymentFraction,this.debt*60/i.recoveryTimeSeconds):0;
    const actual=basal+repayment,venous=i.enabled&&c.cardiacOutputLMin>0?Math.max(0,content-actual/(10*c.cardiacOutputLMin)):null;
    let venousSaturation:number|null=null;
    if(venous!==null){let lo=0,hi=c.arterialO2MmHg;for(let n=0;n<36;n++){const mid=(lo+hi)/2;if(OXYGEN.haemoglobinCapacity*c.haemoglobinGdl*saturation(mid)+OXYGEN.dissolvedCoefficient*mid<venous)lo=mid;else hi=mid;}venousSaturation=saturation((lo+hi)/2);}
    this.frame={...c,at,active:i.enabled,arterialContentMlDl:content,deliveryMlMin:delivery,extractionCapacityMlMin:capacity,basalUptakeMlMin:basal,actualUptakeMlMin:actual,extractionRatio:i.enabled&&delivery>0?actual/delivery:null,requiredExtractionRatio:delivery>0?c.demandMlMin/delivery:null,deficitRateMlMin:shortfall,repaymentRateMlMin:repayment,remainingDebtMl:this.debt,cumulativeDeficitMl:this.deficit,cumulativeRepaidMl:this.repaid,cumulativeDemandMl:this.demand,cumulativeUptakeMl:this.uptake,estimatedVenousContentMlDl:venous,estimatedVenousSaturation:venousSaturation,state:!i.enabled?'inactive':c.cardiacOutputLMin===0?'no-flow':shortfall>0?'supply-limited':'adequate'};
    this.last=at;return this.frame;
  }
  snapshot(){return {profile:OXYGEN_PROFILE,coefficients:OXYGEN,inputs:{...this.inputs},frame:{...this.frame}};}
}
