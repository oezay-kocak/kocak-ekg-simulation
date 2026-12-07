import {cardiacBeats,cardiacRandom,mechanicalBeats,plethAt,capnogram} from './cardiac-cycle.ts';
/** Independent teaching model, not the corpuls signal chain. All voltages in mV. */
export const SAMPLE_RATE = 500;
export type Lead = 'I' | 'II' | 'III' | 'aVR' | 'aVL' | 'aVF';
export type Rhythm = 'sinus' | 'af' | 'vt' | 'vf' | 'asystole';
export interface Patient { cardiacTimeline?: readonly {at:number;index:number;interval:number}[]; rate: number; pulse: number; spo2: number; respiration: number; co2: number; systolic: number; diastolic: number; connected: boolean; oximeterConnected: boolean; capnoConnected: boolean; rhythm: Rhythm; vfAmplitude: number; pulsePresent: boolean }
export const defaultPatient: Patient = { rate: 60, pulse:60, spo2: 99, respiration: 12, co2: 37, systolic: 122, diastolic: 82, connected: true, oximeterConnected:true, capnoConnected:true, rhythm: 'sinus', vfAmplitude:.65, pulsePresent:true };
export function limbLeads(ra: number, la: number, ll: number): Record<Lead, number> {
  return { I: la - ra, II: ll - ra, III: ll - la, aVR: ra - (la + ll) / 2, aVL: la - (ra + ll) / 2, aVF: ll - (ra + la) / 2 };
}
const g = (x: number, at: number, width: number) => Math.exp(-0.5 * ((x - at) / width) ** 2);
const random = cardiacRandom;
export function sample(t: number, p: Patient, coupled=true) {
  const cycle=60/p.rate;
  const phase=t%cycle;
  // Time-based components: increasing HR must not shrink QRS duration.
  // QT shortening is illustrative, not a physiological patient model.
  let base=0,axis=0;
  if(p.rhythm==='sinus'&&p.cardiacTimeline)for(const b of cardiacBeats(t,p,6)){const u=t-b.at,rr=b.interval;const repolarization=.20*Math.sqrt(rr);base+=.12*g(u,-.16,.026)-.14*g(u,-.024,.009)+1.12*g(u,0,.009)-.25*g(u,.025,.012)+.28*g(u,repolarization,.055*Math.sqrt(rr));axis+=.045*g(u,-.14,.025)-.09*g(u,.02,.015)+.03*g(u,repolarization,.05);}
  if(p.rhythm==='sinus'&&!p.cardiacTimeline)for(let beat=-1;beat<=1;beat++) {
    const u=phase-.3*cycle+beat*cycle;
    const repolarization=.20*Math.sqrt(cycle);
    base+=.12*g(u,-.16,.026)-.14*g(u,-.024,.009)+1.12*g(u,0,.009)-.25*g(u,.025,.012)+.28*g(u,repolarization,.055*Math.sqrt(cycle));
    axis+=.045*g(u,-.14,.025)-.09*g(u,.02,.015)+.03*g(u,repolarization,.05);
  }
  if(p.rhythm==='af') {
    // No organized P waves; irregular RR, varying ventricular amplitude, fibrillatory baseline.
    for(const {at} of cardiacBeats(t,p,1)) {
      const u=t-at;
      const amplitude=.86+.25*random(Math.round(at*997));
      base+=amplitude*(-.14*g(u,-.024,.009)+1.12*g(u,0,.009)-.25*g(u,.025,.012)+.25*g(u,.19*Math.sqrt(cycle),.05));
      axis-=.06*g(u,.02,.015);
    }
    base+=.028*Math.sin(2*Math.PI*6.7*t+.7*Math.sin(2*Math.PI*.9*t))+.014*Math.sin(2*Math.PI*8.9*t);
    axis+=.02*Math.sin(2*Math.PI*5.3*t+.4);
  }
  if(p.rhythm==='vt')for(let beat=-1;beat<=1;beat++) {
    // Monomorphic ventricular complex (~160 ms), AV-dissociated small atrial activity.
    const u=phase-.3*cycle+beat*cycle;
    base+=1.25*g(u,-.025,.031)-.85*g(u,.055,.036)-.16*g(u,.19,.046);
    axis+=.22*g(u,.015,.045);
  }
  if(p.rhythm==='vf') {
    // Aperiodic amplitude/frequency modulation; no P-QRS-T or fictitious numeric HR.
    for(let k=0;k<12;k++) {
      const f=2.8+random(k+40)*6.5;
      base+=Math.sin(2*Math.PI*f*t+2*random(k+90)+.7*Math.sin(t*(.3+k*.043)))/Math.sqrt(12);
      axis+=.3*Math.sin(2*Math.PI*(f+.29)*t+random(k+120)*6)/Math.sqrt(12);
    }
    base*=p.vfAmplitude*(.7+.3*Math.sin(t*.63)**2);
    axis*=p.vfAmplitude;
  }
  if(p.rhythm==='asystole')base=.003*Math.sin(t*2*Math.PI*.27)+.001*Math.sin(t*2*Math.PI*31.7);
  const leads = limbLeads(0, base*.6+axis, base);
  const pulse=((t-.22)*p.pulse/60%1+1)%1;
  const pleth=coupled?plethAt(t,mechanicalBeats(t,p))*(p.rhythm==='vt'?.55:1):p.rhythm==='asystole'||p.rhythm==='vf'||!p.pulsePresent?0:(1.1*g(pulse,.18,.065)+.22*g(pulse,.43,.08))*(p.rhythm==='vt'?.55:1);
  return { leads, pleth, capno:capnogram(t,p.respiration,p.co2) };
}

/** Experimental slope-energy QRS detector. Refractory 250 ms. No arrhythmia classification.
 * A 5–18 Hz cascaded one-pole bandpass feeds an 80 ms energy integrator.
 * Threshold adapts to peak energy; displayed HR uses median of recent RR intervals.
 */
export class QrsDetector {
  private hp = 0; private lp = 0; private previous = 0;
  private energy: number[] = []; private sum = 0; private peak = .00002;
  private lastBeat = -Infinity; private intervals: number[] = [];
  private time = 0; private previousFiltered = 0;
  rate: number | null = null;
  beats = 0;
  readonly sampleRate: number;
  constructor(sampleRate = SAMPLE_RATE) { this.sampleRate=sampleRate; }
  push(mv: number): boolean {
    const dt = 1/this.sampleRate;
    const hpAlpha = 1/(1+2*Math.PI*5*dt);
    this.hp = hpAlpha*(this.hp + mv-this.previous); this.previous = mv;
    const lpAlpha = 2*Math.PI*18*dt/(1+2*Math.PI*18*dt);
    this.lp += lpAlpha*(this.hp-this.lp);
    const slope = this.lp-this.previousFiltered; this.previousFiltered = this.lp;
    const e = slope*slope;
    this.energy.push(e); this.sum += e;
    if(this.energy.length > Math.round(.08*this.sampleRate)) this.sum -= this.energy.shift()!;
    const value = this.sum/Math.max(1,this.energy.length);
    this.peak = Math.max(value, this.peak*Math.exp(-dt/3));
    this.time += dt;
    const found = value > Math.max(.000002, this.peak*.3) && this.time-this.lastBeat > .25;
    if(found) {
      const rr = this.time-this.lastBeat;
      if(Number.isFinite(rr) && rr >= .25 && rr <= 3) {
        this.intervals.push(rr); if(this.intervals.length>6) this.intervals.shift();
        const sorted = [...this.intervals].sort((a,b)=>a-b);
        const mid=Math.floor(sorted.length/2);
        const median=sorted.length%2 ? sorted[mid] : (sorted[mid-1]+sorted[mid])/2;
        this.rate=Math.round(60/median);
      }
      this.lastBeat=this.time; this.beats++;
    }
    if(this.time-this.lastBeat>3) this.rate=null;
    return found;
  }
}
