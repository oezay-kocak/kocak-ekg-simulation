import {cardiacBeats,type CardiacBeat} from './cardiac-cycle.ts';
import type {Patient} from './signal.ts';
export const REFLEX_PROFILE='adult-pressure-baroreflex-v1';
export const REFLEX={sensorSeconds:2,heartSeconds:3,arterialSeconds:8,venousSeconds:10,recoveryHeartSeconds:15,recoveryArterialSeconds:25,recoveryVenousSeconds:30,fullDriveError:.45,maxVenousFraction:.15,maxPeripheralFactor:3,planningLeadSeconds:.24} as const;
export type ReflexInputs={enabled:boolean;gain:number;chronotropicReserve:number;vascularReserve:number;maxSinusRate:number;maxResistanceFactor:number};
export const defaultReflex:ReflexInputs={enabled:false,gain:1,chronotropicReserve:1,vascularReserve:1,maxSinusRate:160,maxResistanceFactor:2};
export type ReflexContext={meanPressure:number;referencePressure:number;baselineRate:number;rhythm:Patient['rhythm']};
export type ReflexFrame=ReflexContext&{at:number;engaged:boolean;enabled:boolean;sensedPressure:number;pressureError:number;drive:number;heartDrive:number;arterialDrive:number;venousDrive:number;sinusRate:number;resistanceFactor:number;peripheralToneFactor:number;venousFraction:number;chronotropicEligible:boolean};
const clamp=(n:number,lo=0,hi=1)=>Math.max(lo,Math.min(hi,n));
/** Continuous atrial phase; QRS is planned 240 ms ahead, allowing a causal P wave without moving past QRS events. */
export class SinusClock{
  beats:CardiacBeat[]=[];private phase=0;private last:number|null=null;private sinus=false;private index=0;
  reset(){this.beats=[];this.phase=0;this.last=null;this.sinus=false;this.index=0;}
  advance(at:number,rate:number,rhythm:Patient['rhythm'],baselineRate:number){
    if(this.last!==null&&at<this.last)throw Error('Sinus clock time must be monotonic');
    const t=at/1000;
    if(rhythm!=='sinus'){this.beats=[];this.last=at;this.sinus=false;return;}
    if(this.last===null||!this.sinus){
      this.beats=cardiacBeats(t,{rate:baselineRate,rhythm:'sinus'},20).filter(b=>b.at-REFLEX.planningLeadSeconds<=t);
      const last=this.beats.at(-1)!;this.index=last.index;this.phase=(t-last.at+REFLEX.planningLeadSeconds)*rate/60;this.last=at;this.sinus=true;return;
    }
    const dt=(at-this.last)/1000;this.phase+=dt*rate/60;
    while(this.phase>=1){this.phase-=1;const beatAt=t-this.phase*60/rate+REFLEX.planningLeadSeconds,previous=this.beats.at(-1)!.at;this.beats=[...this.beats,{at:beatAt,index:++this.index,interval:beatAt-previous}].slice(-24);}
    this.last=at;
  }
  snapshot(){return {phase:this.phase,last:this.last,sinus:this.sinus,index:this.index,beats:this.beats.map(b=>({...b}))};}
}

/** Bounded adult teaching response, not a fitted autonomic nervous system or a clinical shock prognosis. */
export class AutonomicReflex{
  inputs={...defaultReflex};clock=new SinusClock();frame!:ReflexFrame;
  private last:number|null=null;private previous:ReflexContext|null=null;private engaged=false;private reference=100;
  private sensed=100;private heart=0;private arterial=0;private venous=0;private rate=72;
  constructor(){this.advance(0,{meanPressure:100,referencePressure:100,baselineRate:72,rhythm:'sinus'});this.last=null;}
  reset(){this.inputs={...defaultReflex};this.last=null;this.previous=null;this.engaged=false;this.reference=100;this.sensed=100;this.heart=0;this.arterial=0;this.venous=0;this.rate=72;this.clock.reset();this.advance(0,{meanPressure:100,referencePressure:100,baselineRate:72,rhythm:'sinus'});this.last=null;}
  setInputs(patch:Partial<ReflexInputs>){
    if(!patch||typeof patch!=='object'||Array.isArray(patch))return false;
    const ranges:Record<string,[number,number]>={gain:[0,2],chronotropicReserve:[0,1],vascularReserve:[0,1],maxSinusRate:[60,200],maxResistanceFactor:[1,3]};
    for(const [k,v] of Object.entries(patch)){if(!Object.hasOwn(defaultReflex,k))return false;if(k==='enabled'){if(typeof v!=='boolean')return false;}else{const r=ranges[k];if(typeof v!=='number'||!Number.isFinite(v)||!r||v<r[0]||v>r[1])return false;}}
    this.inputs={...this.inputs,...patch};return true;
  }
  advance(at:number,c:ReflexContext){
    if(!Number.isFinite(at)||at<0||this.last!==null&&at<this.last)throw Error('Reflex time must be monotonic');
    if(![c.meanPressure,c.referencePressure,c.baselineRate].every(Number.isFinite)||c.meanPressure<0||c.referencePressure<10||c.referencePressure>300||c.baselineRate<18||c.baselineRate>300)throw Error('Invalid reflex context');
    const dt=this.last===null?0:(at-this.last)/1000,i=this.inputs,old=this.previous??c;
    if(i.enabled&&!this.engaged){this.engaged=true;this.reference=c.referencePressure;this.sensed=c.referencePressure;this.rate=c.baselineRate;this.heart=0;this.arterial=0;this.venous=0;this.clock.reset();}
    if(this.engaged&&at===0){this.reference=c.referencePressure;this.sensed=c.referencePressure;this.rate=c.baselineRate;this.clock.reset();}
    if(this.engaged){
      // Integrate the prior interval's finalized inputs. Same-time observations only publish updated context.
      this.clock.advance(at,this.rate,c.rhythm,c.baselineRate);
      if(dt>0){
        this.sensed=old.meanPressure+(this.sensed-old.meanPressure)*Math.exp(-dt/REFLEX.sensorSeconds);
        const drive=i.enabled?clamp((this.reference-this.sensed)/this.reference*i.gain/REFLEX.fullDriveError):0;
        const heartTarget=old.rhythm==='sinus'?drive*i.chronotropicReserve:0,vascularTarget=drive*i.vascularReserve;
        const follow=(v:number,target:number,rise:number,fall:number)=>target+(v-target)*Math.exp(-dt/(target>v?rise:fall));
        this.heart=follow(this.heart,heartTarget,REFLEX.heartSeconds,REFLEX.recoveryHeartSeconds);this.arterial=follow(this.arterial,vascularTarget,REFLEX.arterialSeconds,REFLEX.recoveryArterialSeconds);this.venous=follow(this.venous,vascularTarget,REFLEX.venousSeconds,REFLEX.recoveryVenousSeconds);
        const target=old.baselineRate+Math.max(0,i.maxSinusRate-old.baselineRate)*this.heart;
        this.rate=target+(this.rate-target)*Math.exp(-dt/REFLEX.heartSeconds);
      }
    }
    const eligible=c.rhythm==='sinus',error=clamp((this.reference-this.sensed)/this.reference),drive=i.enabled?clamp(error*i.gain/REFLEX.fullDriveError):0;
    this.frame={...c,at,engaged:this.engaged,enabled:i.enabled,referencePressure:this.reference,sensedPressure:this.sensed,pressureError:error,drive,heartDrive:this.heart,arterialDrive:this.arterial,venousDrive:this.venous,sinusRate:this.engaged&&eligible?this.rate:c.baselineRate,resistanceFactor:1+(i.maxResistanceFactor-1)*this.arterial,peripheralToneFactor:1+(REFLEX.maxPeripheralFactor-1)*this.arterial,venousFraction:REFLEX.maxVenousFraction*this.venous,chronotropicEligible:eligible};
    this.previous={...c};this.last=at;return this.frame;
  }
  patient(p:Patient):Patient{if(!this.engaged||p.rhythm!=='sinus')return p;return {...p,rate:this.frame.sinusRate,pulse:p.pulse*this.frame.sinusRate/p.rate,cardiacTimeline:this.clock.beats};}
  snapshot(){return {profile:REFLEX_PROFILE,coefficients:REFLEX,inputs:{...this.inputs},frame:{...this.frame},clock:this.clock.snapshot()};}
}
