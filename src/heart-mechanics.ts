/** Reduced adult two-pump circulation. Coefficients are explicit teaching assumptions, not fitted patient data. */
export const HEART_PROFILE='adult-two-pump-venous-return-v1';
export const HEART={rightVolumeMl:150,pulmonaryVolumeMl:600,rightReferencePressure:2,leftReferencePressure:6,rightComplianceMl:80,leftComplianceMl:240,venousCollapsePressure:-2,maxReturnLMin:20,rightPressureReserveMmHg:60,leftPressureReserveMmHg:120,filtrationThresholdMmHg:12,filtrationMlMinMmHg:5,lymphSeconds:1200,maxLymphMlMin:15,maxShunt:.5,shuntHalfWaterMl:300} as const;
export type HeartInputs={enabled:boolean;leftContractility:number;rightContractility:number;leftCompliance:number;rightCompliance:number;venousResistance:number;pulmonaryResistance:number};
export const defaultHeart:HeartInputs={enabled:false,leftContractility:1,rightContractility:1,leftCompliance:1,rightCompliance:1,venousResistance:1,pulmonaryResistance:2};
export type HeartContext={pleuralPressureMmHg?:number;alveolarPressureMmHg?:number;pulmonaryResistanceFactor?:number;volumeMl:number;recruitedVolumeMl:number;lungWaterMl:number;referenceVolumeMl:number;referenceRate:number;referenceStrokeMl:number;referencePressure:number;meanPressure:number;contractility:number};
export type HeartFrame={pleuralPressureMmHg?:number;rightTransmuralPressureMmHg?:number;leftTransmuralPressureMmHg?:number;effectivePulmonaryResistance?:number;at:number;active:boolean;systemicVolumeMl:number;rightVolumeMl:number;pulmonaryVolumeMl:number;rightAtrialPressure:number;leftAtrialPressure:number;meanSystemicFillingPressure:number;venousReturnLMin:number;rightStrokeMl:number;leftStrokeMl:number;filtrationMlMin:number;lymphMlMin:number;lungWaterMl:number;shuntFraction:number;nativePumps:number;compressionPumps:number;rightEjectedMl:number;leftEjectedMl:number;returnedMl:number};
const clamp=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n));
export class HeartMechanics{
  inputs={...defaultHeart};frame!:HeartFrame;
  private last:number|null=null;private initialized=false;private right=150;private pulmonary=600;
  private context!:HeartContext;private previousReturn=0;private rightStroke=0;private leftStroke=0;private nativePumps=0;private compressionPumps=0;private rightEjected=0;private leftEjected=0;private returned=0;
  constructor(){this.advance(0,{volumeMl:5000,recruitedVolumeMl:0,lungWaterMl:0,referenceVolumeMl:5000,referenceRate:72,referenceStrokeMl:70,referencePressure:100,meanPressure:100,contractility:1});this.last=null;}
  reset(){const clean=new HeartMechanics();Object.assign(this,clean);}
  setInputs(patch:Partial<HeartInputs>){
    if(!patch||typeof patch!=='object'||Array.isArray(patch))return false;
    const ranges:Record<string,[number,number]>={leftContractility:[0,1.5],rightContractility:[0,1.5],leftCompliance:[.5,2],rightCompliance:[.5,2],venousResistance:[.3,3],pulmonaryResistance:[.5,10]};
    for(const [k,v] of Object.entries(patch)){if(!Object.hasOwn(defaultHeart,k))return false;if(k==='enabled'){if(typeof v!=='boolean')return false;}else{const r=ranges[k];if(typeof v!=='number'||!Number.isFinite(v)||!r||v<r[0]||v>r[1])return false;}}
    if(patch.enabled===true&&!this.inputs.enabled)this.last=null;
    this.inputs={...this.inputs,...patch};return true;
  }
  private pressure(v:number,reference:number,base:number,compliance:number,scale:number){return base*Math.expm1(Math.min(8,v/(scale*compliance)))/Math.expm1(reference/scale);}
  private publish(at:number){
    const c=this.context,i=this.inputs,sys=Math.max(0,c.volumeMl-this.right-this.pulmonary),refSys=c.referenceVolumeMl-(HEART.rightVolumeMl-c.referenceStrokeMl*.5)-HEART.pulmonaryVolumeMl;
    const pms=Math.max(0,7+(sys-refSys+c.recruitedVolumeMl)*7/(.3*c.referenceVolumeMl));
    const rapTm=this.pressure(this.right,150,2,i.rightCompliance,80),lapTm=this.pressure(this.pulmonary,600,6,i.leftCompliance,240),pleural=c.pleuralPressureMmHg??0,rap=rapTm+pleural,lap=lapTm+pleural;
    const qRef=c.referenceRate*c.referenceStrokeMl/1000,meanRap=this.pressure(Math.max(30,150-c.referenceStrokeMl*.5),150,2,1,80),resistance=(7-meanRap)/qRef*i.venousResistance;
    const vr=clamp((pms-Math.max(HEART.venousCollapsePressure,rap))/resistance,0,HEART.maxReturnLMin);
    this.frame={...(c.pleuralPressureMmHg!==undefined?{pleuralPressureMmHg:pleural,rightTransmuralPressureMmHg:rapTm,leftTransmuralPressureMmHg:lapTm,effectivePulmonaryResistance:i.pulmonaryResistance*(c.pulmonaryResistanceFactor??1)}:{}),at,active:i.enabled,systemicVolumeMl:sys,rightVolumeMl:this.right,pulmonaryVolumeMl:this.pulmonary,rightAtrialPressure:rap,leftAtrialPressure:lap,meanSystemicFillingPressure:pms,venousReturnLMin:vr,rightStrokeMl:this.rightStroke,leftStrokeMl:this.leftStroke,filtrationMlMin:Math.min(300,Math.max(0,lapTm-HEART.filtrationThresholdMmHg)*HEART.filtrationMlMinMmHg),lymphMlMin:Math.min(HEART.maxLymphMlMin,c.lungWaterMl*60/HEART.lymphSeconds),lungWaterMl:c.lungWaterMl,shuntFraction:HEART.maxShunt*c.lungWaterMl/(c.lungWaterMl+HEART.shuntHalfWaterMl),nativePumps:this.nativePumps,compressionPumps:this.compressionPumps,rightEjectedMl:this.rightEjected,leftEjectedMl:this.leftEjected,returnedMl:this.returned};
    return this.frame;
  }
  /** Integrate the preceding interval's return. Zero-time re-observation cannot transfer volume. */
  advance(at:number,c:HeartContext){
    if(!Number.isFinite(at)||at<0||this.last!==null&&at<this.last)throw Error('Heart time must be monotonic');
    if(Object.values(c).some(v=>v!==undefined&&!Number.isFinite(v))||c.volumeMl<1||c.referenceVolumeMl<2000||c.referenceRate<18||c.referenceStrokeMl<=0||c.referencePressure<=0||c.meanPressure<0||c.lungWaterMl<0)throw Error('Invalid heart context');
    if(this.inputs.enabled&&!this.initialized){this.right=150;this.pulmonary=600;this.initialized=true;}
    const dt=this.last===null?0:(at-this.last)/60000;
    // Acute loss can exceed the remaining systemic pool; scale central stores only in that extreme.
    if(this.right+this.pulmonary>c.volumeMl){const scale=c.volumeMl/(this.right+this.pulmonary);this.right*=scale;this.pulmonary*=scale;}
    if(this.inputs.enabled&&dt>0){const v=Math.min(Math.max(0,c.volumeMl-this.right-this.pulmonary),this.previousReturn*1000*dt);this.right+=v;this.returned+=v;}
    this.context={...c};this.last=at;this.publish(at);this.previousReturn=this.frame.venousReturnLMin;return this.frame;
  }
  /** One effective ventricular event moves blood RV -> pulmonary/LV pool -> systemic pool. */
  eject(intervalSeconds:number,compressionStrength?:number){
    if(!Number.isFinite(intervalSeconds)||intervalSeconds<=0||compressionStrength!==undefined&&(!Number.isFinite(compressionStrength)||compressionStrength<0||compressionStrength>2))throw Error('Invalid ventricular event');
    if(!this.inputs.enabled)return 0;
    const c=this.context,i=this.inputs,rr=Math.max(.08,intervalSeconds),refRr=60/c.referenceRate;
    const filling=(t:number)=>1-Math.exp(-Math.max(.03,t-.18)/.55),time=clamp(filling(rr)/filling(refRr),.1,1.5);
    const starling=(v:number,minimum:number,reference:number)=>{const x=Math.max(0,v-minimum)/(reference-minimum);return 2*x/(1+x);};
    const strength=compressionStrength??1,contractile=compressionStrength===undefined?c.contractility:1;
    const leftMax=c.referencePressure+HEART.leftPressureReserveMmHg*Math.max(.1,i.leftContractility),leftLoad=clamp((leftMax-(c.pleuralPressureMmHg===undefined?c.meanPressure:Math.max(0,c.meanPressure-c.pleuralPressureMmHg)))/(leftMax-c.referencePressure),0,1.5);
    const qRef=c.referenceRate*c.referenceStrokeMl/1000,rightReference=6+2*qRef,rightMax=Math.max(rightReference+5,HEART.rightPressureReserveMmHg*Math.sqrt(compressionStrength===undefined?i.rightContractility:1));
    const preferredRight=c.referenceStrokeMl*starling(this.right,30,150)*time*strength*(compressionStrength===undefined?i.rightContractility*contractile:1);
    // Solve SV = preferred * (Pmax - LAP - Rpulm * 60*SV/(1000*RR)) / (Pmax - Pref).
    // Pulmonary afterload therefore follows actual RV output, including low-flow failure and CPR.
    const effectiveBackPressure=c.pleuralPressureMmHg===undefined?this.frame.leftAtrialPressure:Math.max(this.frame.leftTransmuralPressureMmHg!,(c.alveolarPressureMmHg??0)-c.pleuralPressureMmHg);
    const rightAgainstLoad=preferredRight*Math.max(0,rightMax-effectiveBackPressure)/(rightMax-rightReference+preferredRight*i.pulmonaryResistance*(c.pulmonaryResistanceFactor??1)*60/(1000*rr));
    const rv=Math.min(Math.max(0,this.right-30),preferredRight*1.5,rightAgainstLoad);
    const lv=Math.min(Math.max(0,this.pulmonary-100),c.referenceStrokeMl*starling(this.pulmonary,300,600)*time*leftLoad*strength*(compressionStrength===undefined?i.leftContractility*contractile:1));
    this.right-=rv;this.pulmonary+=rv-lv;this.rightStroke=rv;this.leftStroke=lv;this.rightEjected+=rv;this.leftEjected+=lv;
    if(compressionStrength===undefined)this.nativePumps++;else this.compressionPumps++;
    this.publish(this.frame.at);this.previousReturn=this.frame.venousReturnLMin;return lv;
  }
  snapshot(){return structuredClone({profile:HEART_PROFILE,coefficients:HEART,inputs:this.inputs,context:this.context,frame:this.frame});}
}
