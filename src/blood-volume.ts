export const BLOOD_PROFILE='adult-haemorrhage-fluid-balance-v1';
/** Own adult teaching constants. No coagulation, renal clearance, reflex tachycardia or patient prognosis. */
export const BLOOD={mchcGdl:34,stressedFraction:.3,referenceFillingPressure:7,referenceAtrialPressure:2,maxRecruitmentFraction:.15,minimumVolumeMl:1} as const;
export type BloodInputs={enabled:boolean;bleedingRateMlMin:number;vascularFraction:number;redistributionSeconds:number;rightAtrialPressureMmHg:number;venousRecruitment:number};
export const defaultBlood:BloodInputs={enabled:false,bleedingRateMlMin:0,vascularFraction:.25,redistributionSeconds:600,rightAtrialPressureMmHg:2,venousRecruitment:.5};
export type FluidKind='crystalloid'|'red-cells';
export type Infusion={id:number;kind:FluidKind;volumeMl:number;remainingMl:number;deliveredMl:number;rateMlMin:number;haemoglobinGdl:number;state:'running'|'paused'|'complete'|'cancelled'};
export type BloodEntry={at:number;kind:string;value:unknown};
export type BloodCommand={kind:'loss';volumeMl:number}|{kind:'start';fluid:FluidKind;volumeMl:number;rateMlMin:number;haemoglobinGdl?:number}|{kind:'pause'|'resume'|'cancel';fluid:FluidKind};
export type LungExchange={filtrationMlMin:number;lymphMlMin:number};
export type BloodFrame={lungWaterMl?:number;lungNetTransferMl?:number;at:number;active:boolean;volumeMl:number;interstitialMl:number;plasmaMl:number;redCellVolumeMl:number;haemoglobinMassG:number;haemoglobinGdl:number;lostVolumeMl:number;lostHaemoglobinG:number;crystalloidMl:number;redCellProductMl:number;infusedHaemoglobinG:number;netRefillMl:number;stressedVolumeMl:number;recruitedVolumeMl:number;meanSystemicFillingPressureMmHg:number;rightAtrialPressureMmHg:number;preloadFactor:number};
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));

/** Blood/plasma/interstitium mass balance. RBCs carry Hb; only cell-free fluid crosses the modeled capillary boundary. */
export class BloodVolumeModel{
  inputs={...defaultBlood};bags:Infusion[]=[];journal:BloodEntry[]=[];frame!:BloodFrame;
  private last:number|null=null;private initialized=false;
  private baseline={volumeMl:5000,haemoglobinGdl:15,haemoglobinMassG:750,interstitialMl:0};
  private volume=5000;private hbMass=750;private interstitial=0;
  private lungWater=0;private lungNet=0;private lungEngaged=false;
  private lost=0;private lostHb=0;private crystalloid=0;private redCells=0;private infusedHb=0;private refill=0;
  constructor(){this.seed(5000,15);this.initialized=false;this.advance(0);this.last=null;}
  private seed(volume:number,hb:number){const mass=volume*hb/100,plasma=volume-100*mass/BLOOD.mchcGdl;this.volume=volume;this.hbMass=mass;this.interstitial=plasma*(1-this.inputs.vascularFraction)/this.inputs.vascularFraction;this.baseline={volumeMl:volume,haemoglobinGdl:hb,haemoglobinMassG:mass,interstitialMl:this.interstitial};this.last=null;}
  reset(){this.lungWater=0;this.lungNet=0;this.lungEngaged=false;this.inputs={...defaultBlood};this.bags=[];this.journal=[];this.lost=0;this.lostHb=0;this.crystalloid=0;this.redCells=0;this.infusedHb=0;this.refill=0;this.initialized=false;this.seed(5000,15);this.advance(0);this.last=null;}
  setInputs(patch:Partial<BloodInputs>,baseline={volumeMl:5000,haemoglobinGdl:15}){
    if(!patch||typeof patch!=='object'||Array.isArray(patch))return false;
    const ranges:Record<string,[number,number]>={bleedingRateMlMin:[0,2000],vascularFraction:[.15,.4],redistributionSeconds:[60,1800],rightAtrialPressureMmHg:[0,12],venousRecruitment:[0,1]};
    for(const [key,value] of Object.entries(patch)){if(!Object.hasOwn(defaultBlood,key))return false;if(key==='enabled'){if(typeof value!=='boolean')return false;}else{const r=ranges[key];if(typeof value!=='number'||!Number.isFinite(value)||!r||value<r[0]||value>r[1])return false;}}
    const next={...this.inputs,...patch};
    if(next.enabled&&!this.initialized&&(!Number.isFinite(baseline.volumeMl)||baseline.volumeMl<2000||baseline.volumeMl>8000||!Number.isFinite(baseline.haemoglobinGdl)||baseline.haemoglobinGdl<5||baseline.haemoglobinGdl>20))return false;
    this.inputs=next;
    if(next.enabled&&!this.initialized){this.seed(baseline.volumeMl,baseline.haemoglobinGdl);this.initialized=true;}
    if(patch.enabled===false)for(const b of this.bags)if(b.state==='running')b.state='paused';
    return true;
  }
  get referenceVolumeMl(){return this.baseline.volumeMl;}
  private lose(amount:number){const removed=Math.min(amount,Math.max(0,this.volume-BLOOD.minimumVolumeMl));const hb=removed*this.hbMass/this.volume;this.volume-=removed;this.hbMass-=hb;this.lost+=removed;this.lostHb+=hb;return removed;}
  command(c:BloodCommand,at:number){
    if(!this.inputs.enabled||!c||typeof c!=='object'||at!==this.frame.at)return false;
    let value:unknown;
    if(c.kind==='loss'){if(!Number.isFinite(c.volumeMl)||c.volumeMl<=0||c.volumeMl>5000)return false;value={requestedMl:c.volumeMl,removedMl:this.lose(c.volumeMl)};}
    else if(c.kind==='start'){
      if(!['crystalloid','red-cells'].includes(c.fluid)||!Number.isFinite(c.volumeMl)||c.volumeMl<1||c.volumeMl>3000||!Number.isFinite(c.rateMlMin)||c.rateMlMin<1||c.rateMlMin>2000)return false;
      const hb=c.fluid==='red-cells'?(c.haemoglobinGdl??20):0;if(!Number.isFinite(hb)||hb<0||hb>25||c.fluid==='red-cells'&&hb<10)return false;
      if(this.bags.some(b=>b.kind===c.fluid&&['running','paused'].includes(b.state)))return false;
      const b:Infusion={id:this.bags.length+1,kind:c.fluid,volumeMl:c.volumeMl,remainingMl:c.volumeMl,deliveredMl:0,rateMlMin:c.rateMlMin,haemoglobinGdl:hb,state:'running'};this.bags.push(b);value={...b};
    }else if(['pause','resume','cancel'].includes(c.kind)){
      const b=this.bags.slice().reverse().find(b=>b.kind===c.fluid&&['running','paused'].includes(b.state));if(!b||c.kind==='pause'&&b.state!=='running'||c.kind==='resume'&&b.state!=='paused')return false;
      b.state=c.kind==='pause'?'paused':c.kind==='resume'?'running':'cancelled';value={...b};
    }else return false;
    this.journal.push({at,kind:c.kind,value});this.advance(at);return true;
  }
  advance(at:number,venousFraction?:number,lung?:LungExchange){
    if(lung){if(![lung.filtrationMlMin,lung.lymphMlMin].every(v=>Number.isFinite(v)&&v>=0))throw Error('Invalid lung exchange');this.lungEngaged=true;}
    if(venousFraction!==undefined&&(!Number.isFinite(venousFraction)||venousFraction<0||venousFraction>.15))throw Error('Invalid venous regulation');
    if(!Number.isFinite(at)||at<0||this.last!==null&&at<this.last)throw Error('Blood volume time must be monotonic');
    const dt=this.last===null?0:(at-this.last)/1000;
    if(dt>0&&this.frame.active){
      for(const b of this.bags)if(b.state==='running'){
        const given=Math.min(b.remainingMl,b.rateMlMin*dt/60),hb=given*b.haemoglobinGdl/100;
        b.remainingMl-=given;b.deliveredMl+=given;this.volume+=given;this.hbMass+=hb;this.infusedHb+=hb;
        if(b.kind==='crystalloid')this.crystalloid+=given;else this.redCells+=given;
        if(b.remainingMl===0){b.state='complete';this.journal.push({at,kind:'complete',value:{...b}});}
      }
      this.lose(this.inputs.bleedingRateMlMin*dt/60);
      const plasma=Math.max(0,this.volume-this.hbMass*100/BLOOD.mchcGdl),target=(plasma+this.interstitial)*this.inputs.vascularFraction;
      const transfer=clamp((target-plasma)*(-Math.expm1(-dt/this.inputs.redistributionSeconds)),-plasma,this.interstitial);
      this.volume+=transfer;this.interstitial-=transfer;this.refill+=transfer;
      if(lung){const filtered=Math.min(Math.max(0,this.volume-this.hbMass*100/BLOOD.mchcGdl),lung.filtrationMlMin*dt/60),drained=Math.min(this.lungWater,lung.lymphMlMin*dt/60);this.volume+=drained-filtered;this.lungWater+=filtered-drained;this.lungNet+=filtered-drained;}
    }
    const v0=this.baseline.volumeMl,recruited=venousFraction===undefined?clamp((v0-this.volume)*this.inputs.venousRecruitment,0,v0*BLOOD.maxRecruitmentFraction):v0*venousFraction;
    const stressed=Math.max(0,this.volume-v0*(1-BLOOD.stressedFraction)+recruited),pms=BLOOD.referenceFillingPressure*stressed/(v0*BLOOD.stressedFraction);
    const preload=clamp((pms-this.inputs.rightAtrialPressureMmHg)/(BLOOD.referenceFillingPressure-BLOOD.referenceAtrialPressure),0,1.5);
    const red=this.hbMass*100/BLOOD.mchcGdl;
    this.frame={...(this.lungEngaged?{lungWaterMl:this.lungWater,lungNetTransferMl:this.lungNet}:{}),at,active:this.inputs.enabled,volumeMl:this.volume,interstitialMl:this.interstitial,plasmaMl:this.volume-red,redCellVolumeMl:red,haemoglobinMassG:this.hbMass,haemoglobinGdl:100*this.hbMass/this.volume,lostVolumeMl:this.lost,lostHaemoglobinG:this.lostHb,crystalloidMl:this.crystalloid,redCellProductMl:this.redCells,infusedHaemoglobinG:this.infusedHb,netRefillMl:this.refill,stressedVolumeMl:stressed,recruitedVolumeMl:recruited,meanSystemicFillingPressureMmHg:pms,rightAtrialPressureMmHg:this.inputs.rightAtrialPressureMmHg,preloadFactor:preload};
    this.last=at;return this.frame;
  }
  snapshot(){return structuredClone({profile:BLOOD_PROFILE,coefficients:BLOOD,baseline:this.baseline,inputs:this.inputs,frame:this.frame,bags:this.bags,journal:this.journal});}
}
