/** Reduced adult feedback and muscle-reserve model. All gains/time constants are own teaching assumptions. */
export const BREATHING_PROFILE='adult-chemoreflex-muscle-v1';
export const BREATHING={centralSeconds:30,peripheralSeconds:3,motorSeconds:3,loadSeconds:5,powerSeconds:10,referencePressure:12,maxCommandPressure:30,maxPressure:60,duty:1/3,sustainableLoad:.15,cmH2OLToJ:.0980665,mechanicalEfficiency:.15,oxygenJPerMl:20,isometricOxygenMlMinPerCmH2O:1.2} as const;
const B=BREATHING,clamp=(x:number,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x));
export type BreathingInputs={enabled:boolean;driveFraction:number;co2Sensitivity:number;hypoxicSensitivity:number;acidSensitivity:number;muscleStrength:number;enduranceSeconds:number;recoverySeconds:number};
export const defaultBreathing:BreathingInputs={enabled:false,driveFraction:1,co2Sensitivity:1,hypoxicSensitivity:1,acidSensitivity:1,muscleStrength:1,enduranceSeconds:300,recoverySeconds:180};
export type BreathingContext={paCO2:number;paO2:number;pH:number;controlled:boolean;neuralAvailable:boolean;recoverySupply:number;inspiratoryFraction:number;flowLsec:number};
export type BreathingFrame={at:number;active:boolean;controlled:boolean;neuralAvailable:boolean;centralCO2:number;peripheralCO2:number;peripheralO2:number;peripheralPH:number;neuralDrive:number;rate:number;phase:number;breathIndex:number;inspiration:boolean;musclePressureCmH2O:number;availablePressureCmH2O:number;reserve:number;tensionIndex:number;workJ:number;workRateJMin:number;pressureTimeProductCmH2OS:number;oxygenCostMlMin:number};
export class SpontaneousBreathing{
  inputs={...defaultBreathing};frame!:BreathingFrame;
  private last:number|null=null;private previous:BreathingContext|null=null;private previousInputs:BreathingInputs|null=null;
  private central=40;private co2=40;private o2=95;private ph=7.4;private motor=1;private reserve=1;private load=0;private power=0;private meanPressure=0;private work=0;private ptp=0;private phase=0;private breaths=0;private running=false;
  constructor(){this.observe(0,{paCO2:40,paO2:95,pH:7.4,controlled:false,neuralAvailable:true,recoverySupply:1,inspiratoryFraction:1/3,flowLsec:0});}
  reset(){Object.assign(this,new SpontaneousBreathing());}
  setInputs(p:Partial<BreathingInputs>){if(!p||typeof p!=='object'||Array.isArray(p))return false;const ranges:Record<string,[number,number]>={driveFraction:[0,1.5],co2Sensitivity:[0,2],hypoxicSensitivity:[0,2],acidSensitivity:[0,2],muscleStrength:[0,1.5],enduranceSeconds:[30,1800],recoverySeconds:[30,1800]};for(const [k,v] of Object.entries(p)){if(k==='enabled'){if(typeof v!=='boolean')return false;}else{const r=ranges[k];if(!r||typeof v!=='number'||!Number.isFinite(v)||v<r[0]||v>r[1])return false;}}this.inputs={...this.inputs,...p};return true;}
  private drive(i=this.inputs){return clamp(i.driveFraction*(1+i.co2Sensitivity*((this.central-40)/10+.5*(this.co2-40)/10)+i.acidSensitivity*(7.4-this.ph)/.15+i.hypoxicSensitivity*Math.max(0,(80-this.o2)/30)),0,4.5);}
  private observe(at:number,c:BreathingContext){const i=this.inputs,active=i.enabled,available=B.maxPressure*i.muscleStrength*this.reserve,rate=active&&c.neuralAvailable&&this.motor>.08?clamp(8+4*this.motor,0,40):0,canBreathe=rate>0&&!c.controlled;
    if(canBreathe&&!this.running){this.phase=0;this.breaths++;}if(!canBreathe)this.phase=0;this.running=canBreathe;
    const inspiration=canBreathe&&this.phase<c.inspiratoryFraction,wave=inspiration?.5*(1-Math.cos(Math.PI*Math.min(1,2*this.phase/c.inspiratoryFraction))):0,pressure=inspiration?Math.min(B.referencePressure*this.motor*wave,available,B.maxCommandPressure):0;
    this.frame={at,active,controlled:c.controlled,neuralAvailable:c.neuralAvailable,centralCO2:this.central,peripheralCO2:this.co2,peripheralO2:this.o2,peripheralPH:this.ph,neuralDrive:this.motor,rate,phase:this.phase,breathIndex:this.breaths,inspiration,musclePressureCmH2O:pressure,availablePressureCmH2O:available,reserve:this.reserve,tensionIndex:this.load,workJ:this.work,workRateJMin:this.power*60,pressureTimeProductCmH2OS:this.ptp,oxygenCostMlMin:active?this.power*60/(B.mechanicalEfficiency*B.oxygenJPerMl)+this.meanPressure*B.isometricOxygenMlMinPerCmH2O:0};
  }
  advance(at:number,c:BreathingContext){if(!Number.isFinite(at)||at<0||this.last!==null&&at<this.last)throw Error('Breathing time must be monotonic');if(![c.paCO2,c.paO2,c.pH,c.recoverySupply,c.inspiratoryFraction,c.flowLsec].every(Number.isFinite)||c.paCO2<0||c.paCO2>2000||c.paO2<0||c.paO2>713||c.recoverySupply<0||c.recoverySupply>1||c.pH<3||c.pH>10||c.inspiratoryFraction<.15||c.inspiratoryFraction>.6||Math.abs(c.flowLsec)>100||typeof c.controlled!=='boolean'||typeof c.neuralAvailable!=='boolean')throw Error('Invalid breathing context');
    const dt=this.last===null?0:(at-this.last)/1000,p=this.previous,i=this.previousInputs;
    if(dt>0&&p&&i?.enabled){const smooth=(x:number,target:number,tau:number)=>target+(x-target)*Math.exp(-dt/tau);
      this.central=smooth(this.central,p.paCO2,B.centralSeconds);this.co2=smooth(this.co2,p.paCO2,B.peripheralSeconds);this.o2=smooth(this.o2,p.paO2,B.peripheralSeconds);this.ph=smooth(this.ph,p.pH,B.peripheralSeconds);this.motor=smooth(this.motor,this.drive(i),B.motorSeconds);
      const pressure=this.frame.musclePressureCmH2O,relative=this.frame.availablePressureCmH2O>1e-9?pressure/this.frame.availablePressureCmH2O:0;
      this.load=smooth(this.load,relative,B.loadSeconds);const fatigue=Math.max(0,this.load/B.sustainableLoad-1)/i.enduranceSeconds,recovery=p.recoverySupply*Math.max(0,1-this.load/B.sustainableLoad)/i.recoverySeconds,k=fatigue+recovery;
      if(k>0){const equilibrium=recovery/k;this.reserve=clamp(equilibrium+(this.reserve-equilibrium)*Math.exp(-dt*k));}
      const power=pressure*Math.max(0,p.flowLsec)*B.cmH2OLToJ;this.work+=power*dt;this.ptp+=pressure*dt;this.power=smooth(this.power,power,B.powerSeconds);this.meanPressure=smooth(this.meanPressure,pressure,B.powerSeconds);
      if(this.running){this.phase+=this.frame.rate*dt/60;while(this.phase>=1){this.phase-=1;this.breaths++;}}
    }
    this.observe(at,c);this.last=at;this.previous={...c};this.previousInputs={...this.inputs};return this.frame;
  }
  snapshot(){const frame={...this.frame,workRateJMin:Number(this.frame.workRateJMin.toFixed(9)),oxygenCostMlMin:Number(this.frame.oxygenCostMlMin.toFixed(9))};return structuredClone({profile:BREATHING_PROFILE,coefficients:BREATHING,inputs:this.inputs,frame,context:this.inputs.enabled?this.previous:null});}
}
