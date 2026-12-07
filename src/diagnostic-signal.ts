import {cardiacBeats} from './cardiac-cycle.ts';
import { sample, limbLeads, type Patient, type Lead } from './signal.ts';

export const DIAGNOSTIC_LEADS=['I','II','III','aVR','aVL','aVF','V1','V2','V3','V4','V5','V6'] as const;
export const ELECTRODES=['RA','LA','LL','RL','V1','V2','V3','V4','V5','V6'] as const;
export type Electrode=typeof ELECTRODES[number];
export type TwelveLead=typeof DIAGNOSTIC_LEADS[number];
export type Potentials=Record<Electrode,number>;

/** mV, Wilson central terminal. RL is the reference/drive electrode, not lead II's negative pole. */
export function deriveTwelve(e:Potentials):Record<TwelveLead,number>{
  const w=(e.RA+e.LA+e.LL)/3;
  return {...limbLeads(e.RA,e.LA,e.LL),V1:e.V1-w,V2:e.V2-w,V3:e.V3-w,V4:e.V4-w,V5:e.V5-w,V6:e.V6-w};
}
const g=(x:number,c:number,w:number)=>Math.exp(-.5*((x-c)/w)**2);
/** Own illustrative chest-electrode model, NOT reconstructed or measured patient chest leads.
 * Normal sinus: independently parameterized r/S progression; other rhythms: explicitly simplified.
 * Limb signals are shared with the running monitor, including its pacing output if supplied.
 */
export function diagnosticPotentials(t:number,p:Patient,limbs:Record<Lead,number>=sample(t,p).leads,paced=false):Potentials{
  const e:Potentials={RA:0,LA:limbs.I,LL:limbs.II,RL:0,V1:0,V2:0,V3:0,V4:0,V5:0,V6:0};
  const w=(e.RA+e.LA+e.LL)/3,cycle=60/p.rate;
  const r=[.18,.42,.72,1.05,1,.86],s=[.85,1.05,.75,.27,.13,.08];
  for(let j=0;j<6;j++){
    let v=0;
    if(p.rhythm==='sinus'&&!paced){const beats=p.cardiacTimeline?cardiacBeats(t,p,6).map(b=>({u:t-b.at,rr:b.interval})):[-1,0,1].map(k=>({u:t%cycle-.3*cycle+k*cycle,rr:cycle}));for(const {u,rr} of beats){
      v+=(.065+j*.009)*g(u,-.16,.026)-(j>=3?.05:0)*g(u,-.024,.009)+r[j]*g(u,0,.009)-s[j]*g(u,.025,.012)+[.07,.12,.22,.32,.3,.25][j]*g(u,.20*Math.sqrt(rr),.055*Math.sqrt(rr));
    }}else if(p.rhythm==='asystole')v=limbs.II;
    else if(p.rhythm==='vf')v=limbs.II*(.45+j*.12)+.08*Math.sin(2*Math.PI*(4.1+j*.37)*t);
    else {const lag=sample(Math.max(0,t-.025),p).leads.II;v=(.35+j*.15)*limbs.II-(.6-j*.09)*(paced?limbs.I:lag);}
    e[(`V${j+1}`) as Electrode]=w+v;
  }
  return e;
}

/** 1 µV electrode-potential grid for deterministic cross-runtime training recordings.
 * This is a numerical model choice, not the original ADC's stated resolution.
 * Quantize potentials before deriving leads so Einthoven/Goldberger/Wilson remain consistent.
 */
export function diagnosticSample(t:number,p:Patient,limbs:Record<Lead,number>=sample(t,p).leads,paced=false,disturbed=false,offsets?:Partial<Potentials>){
  const e=diagnosticPotentials(t,p,limbs,paced);
  ELECTRODES.forEach((key,i)=>{const noise=disturbed?.12*Math.sin(2*Math.PI*50*t+i*.3)+.15*Math.sin(t/.73+i*.2):0;e[key]=Math.round((e[key]+noise+(offsets?.[key]??0))*1000)/1000||0;});
  return deriveTwelve(e);
}

/** RBJ bilinear-transform Butterworth section; independently chosen training filter. */
class Biquad {
  private x1=0;private x2=0;private y1=0;private y2=0;
  private b0:number;private b1:number;private b2:number;private a1:number;private a2:number;
  constructor(frequency:number,highpass:boolean){const w=2*Math.PI*frequency/500,c=Math.cos(w),alpha=Math.sin(w)/Math.SQRT2,a0=1+alpha;
    this.b0=(highpass?(1+c):(1-c))/2/a0;this.b1=(highpass?-(1+c):(1-c))/a0;this.b2=this.b0;this.a1=-2*c/a0;this.a2=(1-alpha)/a0;
    // Math transcendental functions may differ slightly between Electron's and Node's V8.
    const grid=(v:number)=>Math.round(v*1e14)/1e14;
    this.b0=grid(this.b0);this.b1=grid(this.b1);this.b2=grid(this.b2);this.a1=grid(this.a1);this.a2=grid(this.a2);
  }
  next(x:number){const y=this.b0*x+this.b1*this.x1+this.b2*this.x2-this.a1*this.y1-this.a2*this.y2;this.x2=this.x1;this.x1=x;this.y2=this.y1;this.y1=y;return y;}
}
export class DiagnosticFilter {
  private hp:Biquad;private lp:Biquad;private cutoff:40|150;
  constructor(cutoff:40|150){this.cutoff=cutoff;this.hp=new Biquad(.05,true);this.lp=new Biquad(cutoff,false);}
  next(value:number){if(!Number.isFinite(value)){this.hp=new Biquad(.05,true);this.lp=new Biquad(this.cutoff,false);return NaN;}return this.lp.next(this.hp.next(value));}
}
