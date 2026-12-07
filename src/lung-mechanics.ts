/** Adult single-compartment pressure/flow model with phenomenological recruitment. Own teaching coefficients. */
export const LUNG_PROFILE='adult-pressure-recruitment-v1';
export const LUNG={cmH2OToMmHg:.735559,recruitSeconds:15,derecruitSeconds:45,openingSpreadCmH2O:2,maxRecruitment:.8,overdistensionStartCmH2O:20,overdistensionSpanCmH2O:15,collapseResistance:2.5,overdistensionResistance:3,overdistensionDeadspaceFraction:.25} as const;
export type LungInputs={enabled:boolean;mode:'volume'|'pressure';peepCmH2O:number;inspiratoryPressureCmH2O:number;pressureLimitCmH2O:number;lungComplianceMlCmH2O:number;chestComplianceMlCmH2O:number;airwayResistanceCmH2OLSec:number;inspiratoryFraction:number;atelectasisFraction:number;fixedShuntFraction:number;openingPressureCmH2O:number};
export const defaultLung:LungInputs={enabled:false,mode:'volume',peepCmH2O:5,inspiratoryPressureCmH2O:15,pressureLimitCmH2O:35,lungComplianceMlCmH2O:60,chestComplianceMlCmH2O:200,airwayResistanceCmH2OLSec:10,inspiratoryFraction:1/3,atelectasisFraction:0,fixedShuntFraction:0,openingPressureCmH2O:8};
export type SpontaneousEffort={pressureCmH2O:number;breathIndex:number;inspiration:boolean};
export type LungContext={spontaneous?:SpontaneousEffort;ventilationOn:boolean;rate:number;targetTidalVolumeMl:number;airwayOpen:boolean;leakFraction:number;edemaShuntFraction:number};
export type LungFrame={spontaneous?:boolean;spontaneousRate?:number;musclePressureCmH2O?:number;at:number;active:boolean;controlled:boolean;phase:'inspiration'|'expiration'|'passive';breathIndex:number;volumeAboveFrcMl:number;endExpiratoryVolumeMl:number;flowLsec:number;airwayPressureCmH2O:number;alveolarPressureCmH2O:number;pleuralPressureCmH2O:number;transpulmonaryPressureCmH2O:number;pleuralPressureMmHg:number;alveolarPressureMmHg:number;effectivePeepCmH2O:number;intrinsicPeepCmH2O:number;peakPressureCmH2O:number;plateauPressureCmH2O:number;lastInspiredTidalVolumeMl:number;expiredTidalVolumeMl:number;currentExpiredVolumeMl:number;recruitedFraction:number;collapsedFraction:number;overdistensionFraction:number;pulmonaryResistanceFactor:number;shuntFraction:number;extraDeadSpaceMl:number;pressureLimited:boolean};
const clamp=(n:number,lo=0,hi=1)=>Math.max(lo,Math.min(hi,n));
export class LungMechanics{
  inputs={...defaultLung};frame!:LungFrame;
  private spontaneousCycle:number|null=null;private spontaneousStartedAt=0;private spontaneousRate=0;private last:number|null=null;private previous:LungContext|null=null;private previousInputs:LungInputs|null=null;private phase=0;private volume=0;private recruited=0;private inspired=0;private expired=0;private lastInspired=0;private lastExpired=0;private endExpVolume=0;private peak=0;private lastPeak=0;private plateau=0;private breaths=0;private flow=0;
  constructor(){this.advance(0,{ventilationOn:false,rate:12,targetTidalVolumeMl:500,airwayOpen:true,leakFraction:0,edemaShuntFraction:0});this.last=null;}
  reset(){Object.assign(this,new LungMechanics());}
  setInputs(p:Partial<LungInputs>){
    if(!p||typeof p!=='object'||Array.isArray(p))return false;
    const ranges:Record<string,[number,number]>={peepCmH2O:[0,25],inspiratoryPressureCmH2O:[0,35],pressureLimitCmH2O:[5,60],lungComplianceMlCmH2O:[15,150],chestComplianceMlCmH2O:[50,300],airwayResistanceCmH2OLSec:[2,50],inspiratoryFraction:[.15,.6],atelectasisFraction:[0,.7],fixedShuntFraction:[0,.4],openingPressureCmH2O:[3,15]};
    for(const [k,v] of Object.entries(p)){if(!Object.hasOwn(defaultLung,k))return false;if(k==='enabled'){if(typeof v!=='boolean')return false;}else if(k==='mode'){if(!['volume','pressure'].includes(v as string))return false;}else{const r=ranges[k];if(!r||typeof v!=='number'||!Number.isFinite(v)||v<r[0]||v>r[1])return false;}}
    const next={...this.inputs,...p};if(next.peepCmH2O>next.pressureLimitCmH2O)return false;
    if(next.enabled&&!this.inputs.enabled)this.last=null;this.inputs=next;return true;
  }
  private state(i:LungInputs,c:LungContext){
    const potential=1-(1-i.atelectasisFraction)*(1-c.edemaShuntFraction),collapsed=potential*(1-LUNG.maxRecruitment*this.recruited);
    const cl=i.lungComplianceMlCmH2O*(1-.7*collapsed),cw=i.chestComplianceMlCmH2O,crs=1/(1/cl+1/cw);
    const controlled=i.enabled&&c.ventilationOn&&c.rate>0,peep=controlled?i.peepCmH2O*(1-c.leakFraction)**2:0;
    return {potential,collapsed,cl,cw,crs,controlled,peep};
  }
  private instantaneousFlow(i:LungInputs,c:LungContext,s:ReturnType<LungMechanics['state']>,inspiration:boolean){
    if(!c.airwayOpen)return 0;
    const elastic=this.volume/s.crs,r=i.airwayResistanceCmH2OLSec;
    if(c.spontaneous&&!s.controlled)return (c.spontaneous.pressureCmH2O-elastic)/r;
    if(!inspiration)return (s.peep-elastic)/r;
    if(i.mode==='pressure')return (Math.min(i.pressureLimitCmH2O,s.peep+i.inspiratoryPressureCmH2O*(1-c.leakFraction))-elastic)/r;
    const desired=c.targetTidalVolumeMl/1000/((60/c.rate)*i.inspiratoryFraction)*(1-c.leakFraction);
    return Math.min(desired,(i.pressureLimitCmH2O-elastic)/r);
  }
  private integrate(dt:number,c:LungContext,i:LungInputs){
    let remaining=dt;
    while(remaining>1e-10){const s=this.state(i,c),spont=!!c.spontaneous&&!s.controlled&&c.rate>0,insp=spont?c.spontaneous!.inspiration:s.controlled&&this.phase<i.inspiratoryFraction;
      const period=s.controlled?60/c.rate:1,boundary=s.controlled?(insp?i.inspiratoryFraction-this.phase:1-this.phase)*period:remaining;
      const step=Math.min(.002,remaining,Math.max(1e-9,boundary)),before=this.volume,r=i.airwayResistanceCmH2OLSec,tau=r*s.crs/1000;
      if(c.airwayOpen){
        if(spont){const target=c.spontaneous!.pressureCmH2O*s.crs;this.volume=target+(this.volume-target)*Math.exp(-step/tau);}
        else if(insp){
          if(i.mode==='pressure'){
            const target=Math.min(i.pressureLimitCmH2O,s.peep+i.inspiratoryPressureCmH2O*(1-c.leakFraction));
            this.volume=target*s.crs+(this.volume-target*s.crs)*Math.exp(-step/tau);
          }else{
            const q=c.targetTidalVolumeMl/1000/(period*i.inspiratoryFraction)*(1-c.leakFraction),threshold=s.crs*(i.pressureLimitCmH2O-q*r),linear=q>0?Math.max(0,(threshold-this.volume)/(q*1000)):step,linearTime=Math.min(step,linear);
            this.volume+=q*1000*linearTime;
            if(linearTime<step){const target=i.pressureLimitCmH2O*s.crs;this.volume=target+(this.volume-target)*Math.exp(-(step-linearTime)/tau);}
          }
        }else{const target=s.peep*s.crs;this.volume=target+(this.volume-target)*Math.exp(-step/tau);}
      }
      this.volume=Math.max(0,this.volume);const moved=this.volume-before;this.flow=moved/(1000*step);
      if(insp)this.inspired+=Math.max(0,moved);this.expired+=Math.max(0,-moved);
      const elastic=this.volume/s.crs,airway=spont?0:insp?(!c.airwayOpen?i.pressureLimitCmH2O:elastic+this.instantaneousFlow(i,c,s,insp)*r):s.peep;this.peak=Math.max(this.peak,airway);
      const endExpTp=this.endExpVolume/s.cl,sigmoid=(p:number)=>1/(1+Math.exp(-(p-i.openingPressureCmH2O)/LUNG.openingSpreadCmH2O)),zero=sigmoid(0),targetRecruit=clamp((sigmoid(endExpTp)-zero)/(1-zero));
      const seconds=targetRecruit>this.recruited?LUNG.recruitSeconds:LUNG.derecruitSeconds;
      this.recruited=targetRecruit+(this.recruited-targetRecruit)*Math.exp(-step/seconds);
      remaining-=step;
      if(s.controlled){this.phase+=step/period;
        if(insp&&this.phase>=i.inspiratoryFraction-1e-10){this.phase=Math.max(this.phase,i.inspiratoryFraction);this.lastInspired=this.inspired;this.plateau=elastic;}
        if(this.phase>=1-1e-10){this.phase=0;this.lastExpired=this.expired;this.endExpVolume=this.volume;this.inspired=0;this.expired=0;this.breaths++;this.lastPeak=this.peak;this.peak=0;}
      }else if(!spont){this.phase=0;this.endExpVolume=this.volume;this.inspired=0;this.expired=0;this.lastExpired=0;this.lastInspired=0;}
    }
  }
  advance(at:number,c:LungContext){
    if(!Number.isFinite(at)||at<0||this.last!==null&&at<this.last)throw Error('Lung mechanics time must be monotonic');
    if(typeof c.ventilationOn!=='boolean'||typeof c.airwayOpen!=='boolean'||![c.rate,c.targetTidalVolumeMl,c.leakFraction,c.edemaShuntFraction].every(Number.isFinite)||c.rate<0||c.rate>60||c.targetTidalVolumeMl<0||c.targetTidalVolumeMl>1500||c.leakFraction<0||c.leakFraction>1||c.edemaShuntFraction<0||c.edemaShuntFraction>.5)throw Error('Invalid lung mechanics context');
    if(c.spontaneous&&(!Number.isFinite(c.spontaneous.pressureCmH2O)||c.spontaneous.pressureCmH2O<0||c.spontaneous.pressureCmH2O>100||!Number.isInteger(c.spontaneous.breathIndex)||c.spontaneous.breathIndex<0||typeof c.spontaneous.inspiration!=='boolean'))throw Error('Invalid spontaneous effort');
    const dt=this.last===null?0:(at-this.last)/1000;
    if(dt>0&&this.inputs.enabled)this.integrate(dt,this.previous??c,this.previousInputs??this.inputs);
    const i=this.inputs,s=this.state(i,c),spont=!!c.spontaneous&&!s.controlled&&i.enabled&&c.rate>0;
    if(spont){if(this.spontaneousCycle!==c.spontaneous!.breathIndex){if(this.spontaneousCycle!==null){this.spontaneousRate=at>this.spontaneousStartedAt?60000/(at-this.spontaneousStartedAt):0;this.lastExpired=this.expired;this.endExpVolume=this.volume;this.lastPeak=this.peak;}else{this.spontaneousRate=0;this.lastExpired=0;this.lastInspired=0;}this.spontaneousStartedAt=at;this.inspired=0;this.expired=0;this.peak=0;this.breaths++;this.spontaneousCycle=c.spontaneous!.breathIndex;}
      if(this.previous?.spontaneous?.inspiration&&!c.spontaneous!.inspiration){this.lastInspired=this.inspired;this.plateau=this.volume/s.crs;}}
    else this.spontaneousCycle=null;
    if(s.controlled&&!(this.previousInputs?.enabled&&this.previous?.ventilationOn&&this.previous.rate>0)){this.phase=0;this.inspired=0;this.expired=0;this.lastExpired=0;this.lastInspired=0;this.breaths++;}
    const inspiration=spont?c.spontaneous!.inspiration:s.controlled&&this.phase<i.inspiratoryFraction,muscle=spont?c.spontaneous!.pressureCmH2O:0,instantFlow=this.instantaneousFlow(i,c,s,inspiration),palv=this.volume/s.crs-muscle,ppl=this.volume/s.cw-muscle,ptp=this.volume/s.cl,over=clamp((ptp-LUNG.overdistensionStartCmH2O)/LUNG.overdistensionSpanCmH2O);
    this.frame={...(c.spontaneous?{spontaneous:spont,spontaneousRate:this.spontaneousRate,musclePressureCmH2O:muscle}:{}),at,active:i.enabled,controlled:s.controlled,phase:s.controlled||spont?(inspiration?'inspiration':'expiration'):'passive',breathIndex:this.breaths,volumeAboveFrcMl:this.volume,endExpiratoryVolumeMl:this.endExpVolume,flowLsec:instantFlow,airwayPressureCmH2O:spont?0:inspiration?(!c.airwayOpen?i.pressureLimitCmH2O:palv+instantFlow*i.airwayResistanceCmH2OLSec):s.peep,alveolarPressureCmH2O:palv,pleuralPressureCmH2O:ppl,transpulmonaryPressureCmH2O:ptp,pleuralPressureMmHg:ppl*LUNG.cmH2OToMmHg,alveolarPressureMmHg:palv*LUNG.cmH2OToMmHg,effectivePeepCmH2O:s.peep,intrinsicPeepCmH2O:Math.max(0,this.endExpVolume/s.crs-s.peep),peakPressureCmH2O:this.lastPeak||this.peak,plateauPressureCmH2O:this.plateau,lastInspiredTidalVolumeMl:this.lastInspired,expiredTidalVolumeMl:this.lastExpired,currentExpiredVolumeMl:this.expired,recruitedFraction:this.recruited,collapsedFraction:s.collapsed,overdistensionFraction:over,pulmonaryResistanceFactor:1+LUNG.collapseResistance*s.collapsed+LUNG.overdistensionResistance*over,shuntFraction:Math.min(.5,i.fixedShuntFraction+(1-i.fixedShuntFraction)*s.collapsed),extraDeadSpaceMl:this.lastExpired*LUNG.overdistensionDeadspaceFraction*over,pressureLimited:s.controlled&&(i.mode==='pressure'?s.peep+i.inspiratoryPressureCmH2O>i.pressureLimitCmH2O:this.peak>=i.pressureLimitCmH2O-.1)};
    this.previous={...c};this.previousInputs={...i};this.last=at;return this.frame;
  }
  snapshot(){return structuredClone({profile:LUNG_PROFILE,coefficients:LUNG,inputs:this.inputs,frame:this.frame,context:this.previous,phase:this.phase,endExpVolumeMl:this.endExpVolume});}
}
