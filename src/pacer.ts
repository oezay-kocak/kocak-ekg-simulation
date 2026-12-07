import { sample, limbLeads, type Patient } from './signal.ts';
import {cardiacBeats,perfusingBeat} from './cardiac-cycle.ts';
import { scenarioRPhase } from './manual.ts';
import type { TherapyInputs } from './aed.ts';

export const PACER={id:'classic-2.3.2-demand-fix-training-v1',pulseWidthMs:22.5,
  // Explicit teaching assumptions, not manufacturer physiology or measured thresholds.
  refractoryMs:250,electromechanicalDelayMs:150} as const;
export type PacerMode='demand'|'fix';
export type CaptureModel={thresholdMa:number;electricalResponse:boolean;mechanicalResponse:boolean};
export const defaultCapture=():CaptureModel=>({thresholdMa:60,electricalResponse:true,mechanicalResponse:true});
export type PacerPulse={at:number;currentMa:number;widthMs:22.5;mode:PacerMode;electricalCapture:boolean;mechanicalCapture:boolean;reason:'captured'|'below-threshold'|'nonresponsive'|'refractory'|'arrest-rhythm'};
type Ventricular={at:number;paced:boolean;mechanical:boolean};
export type PacerEntry={at:number;kind:string;value?:unknown};
export class PacerController {
  coupled=true;
  state={entered:false,mode:'demand' as PacerMode,frequency:70,currentMa:0,paused:false,editing:null as 'frequency'|'currentMa'|null,notice:''};
  model=defaultCapture();journal:PacerEntry[]=[];pulses:PacerPulse[]=[];ventricular:Ventricular[]=[];
  sensingOverride:boolean|null=null;
  engaged=false;private nextNative=Infinity;private nextStim=Infinity;private signature='';private lastTick=-1;private nativeIndex=0;private timelineCursor:number|null=null;
  private log(at:number,kind:string,value?:unknown){this.journal.push({at,kind,...(value===undefined?{}:{value:structuredClone(value)})});}
  reset(){this.timelineCursor=null;this.sensingOverride=null;Object.assign(this.state,{entered:false,mode:'demand',frequency:70,currentMa:0,paused:false,editing:null,notice:''});this.model=defaultCapture();this.journal=[];this.pulses=[];this.ventricular=[];this.engaged=false;this.nextNative=Infinity;this.nextStim=Infinity;this.signature='';this.lastTick=-1;this.nativeIndex=0;}
  newPowerCycle(at:number){this.timelineCursor=null;this.stop(at,'power-cycle');this.state.entered=false;this.engaged=false;this.ventricular=[];this.nextNative=Infinity;this.signature='';this.lastTick=-1;}
  get active(){return this.state.currentMa>0&&!this.state.paused;}
  get configured(){return this.state.currentMa>0;}
  contact(input:TherapyInputs){return input.padsConnected&&input.moduleAvailable&&input.impedance>15&&input.impedance<=600;}
  enter(at:number){if(!this.state.entered){this.state.entered=true;this.log(at,'enter');}this.state.editing=null;}
  setModel(patch:Partial<CaptureModel>,at:number){const next={...this.model,...patch};if(!Number.isFinite(next.thresholdMa)||next.thresholdMa<1||next.thresholdMa>150||typeof next.electricalResponse!=='boolean'||typeof next.mechanicalResponse!=='boolean')return false;this.model=next;this.log(at,'capture-model',patch);return true;}
  setMode(mode:PacerMode,p:Patient,at:number){if(!['demand','fix'].includes(mode)||mode==='demand'&&(!p.connected||this.sensingOverride===false))return false;this.state.mode=mode;this.state.notice='';this.nextStim=at+60000/this.state.frequency;this.log(at,'mode',mode);return true;}
  setFrequency(value:number,at:number){if(!Number.isInteger(value)||value<30||value>150||value%5)return false;this.state.frequency=value;this.nextStim=at+60000/value;this.log(at,'frequency',value);return true;}
  setCurrent(value:number,p:Patient,input:TherapyInputs,at:number){
    if(!Number.isInteger(value)||value<0||value>150||value>10&&value%5)return false;
    if(value>0&&(!this.contact(input)||this.state.mode==='demand'&&(!p.connected||this.sensingOverride===false))){this.state.notice=!this.contact(input)?'corPatch-Elektroden / Modul prüfen':'DEMAND benötigt EKG-Monitoringkabel';return false;}
    const starting=!this.active;this.state.currentMa=value;this.state.notice='';if(value===0){this.state.paused=false;this.nextStim=Infinity;}
    else if(starting){this.engaged=true;this.nextStim=at+60000/this.state.frequency;}
    this.log(at,'current',value);return true;
  }
  rotate(direction:number,p:Patient,input:TherapyInputs,at:number){const d=Math.sign(direction);if(!d||!Number.isFinite(direction))return;
    if(this.state.editing==='frequency')this.setFrequency(Math.max(30,Math.min(150,this.state.frequency+d*5)),at);
    if(this.state.editing==='currentMa'){const levels=[...Array.from({length:11},(_,i)=>i),...Array.from({length:28},(_,i)=>15+i*5)];const i=levels.indexOf(this.state.currentMa);this.setCurrent(levels[Math.max(0,Math.min(levels.length-1,i+d))],p,input,at);}
  }
  pause(at:number){if(this.configured){this.state.paused=true;this.nextStim=Infinity;this.state.editing=null;this.log(at,'pause');}}
  resume(p:Patient,input:TherapyInputs,at:number){if(!this.configured||!this.state.paused||!this.contact(input))return false;if(this.state.mode==='demand'&&!p.connected){this.state.mode='fix';this.state.notice='Kein EKG-Kabel · Pacer FIX';}this.state.paused=false;this.nextStim=at+60000/this.state.frequency;this.log(at,'resume');return true;}
  stop(at:number,reason='off'){Object.assign(this.state,{mode:'demand',frequency:70,currentMa:0,paused:false,editing:null,notice:''});this.nextStim=Infinity;this.log(at,reason);}
  checkInputs(p:Patient,input:TherapyInputs,at:number){if(!this.configured)return;
    if(!this.contact(input)){this.stop(at,'therapy-loss');this.state.notice='Stimulation beendet · corPatch / Modul prüfen';}
    else if(this.active&&this.state.mode==='demand'&&!p.connected){this.state.mode='fix';this.state.notice='Kein EKG-Kabel · Pacer FIX';this.log(at,'ecg-loss-fix');}
  }
  private interval(p:Patient,at=0){const rr=60000/p.rate;return p.rhythm==='af'?!this.coupled?rr*[.72,1.24,.86,1.41,.77,1.09][this.nativeIndex++%6]:(cardiacBeats((at+1)/1000,p).find(b=>b.at*1000>at)?.at??(at+rr)/1000)*1000-at:rr;}
  tick(at:number,p:Patient,input:TherapyInputs,running:boolean){
    if(!running||!this.state.entered||this.lastTick===at)return;this.lastTick=at;this.checkInputs(p,input,at);
    if(this.active&&this.state.mode==='demand'&&this.sensingOverride===false&&p.connected)this.state.notice='EKG-Elektroden prüfen · DEMAND-Erkennung fehlt';
    else if(this.state.notice==='EKG-Elektroden prüfen · DEMAND-Erkennung fehlt')this.state.notice='';
    if(p.cardiacTimeline){
      const floor=this.timelineCursor??(this.ventricular.at(-1)?.at??at-3000);
      for(const beat of p.cardiacTimeline){const qrs=beat.at*1000;if(qrs<=floor||qrs>at)continue;this.timelineCursor=qrs;
        // Observe fractional intrinsic QRS on the same 2 ms raster as sensing and circulation ticks.
        // A late insertion behind the already integrated pressure time would lose its ejection.
        const observedAt=Math.ceil(qrs/2)*2,last=this.ventricular.at(-1);if(last?.paced&&observedAt-last.at<PACER.refractoryMs)continue;
        this.ventricular.push({at:observedAt,paced:false,mechanical:perfusingBeat(beat,p)});
        if(at-qrs<=2.001&&this.active&&this.state.mode==='demand'&&p.connected&&(this.sensingOverride===null?!input.disturbed:this.sensingOverride))this.nextStim=observedAt+60000/this.state.frequency;
      }
    }else{this.timelineCursor=null;
    const signature=`${p.rhythm}/${p.rate}`;
    if(signature!==this.signature){this.signature=signature;const phase=scenarioRPhase(p);const rr=60000/p.rate;this.nextNative=['vf','asystole'].includes(p.rhythm)?Infinity:this.coupled&&p.rhythm==='af'?at+this.interval(p,at):at+((phase??rr*.3)-at%rr+rr)%rr;}
    // Native QRS is an explicit scenario event, never inferred from a peripheral pulse.
    if(at>=this.nextNative){const beat=cardiacBeats(at/1000,p).filter(b=>b.at<=at/1000).at(-1);this.ventricular.push({at,paced:false,mechanical:this.coupled?!!beat&&perfusingBeat(beat,p):p.pulsePresent});this.nextNative=at+this.interval(p,at);if(this.active&&this.state.mode==='demand'&&p.connected&&(this.sensingOverride===null?!input.disturbed:this.sensingOverride))this.nextStim=at+60000/this.state.frequency;}
    }
    if(!this.active||at<this.nextStim)return;
    const last=this.ventricular.at(-1)?.at??-Infinity;
    const reason:PacerPulse['reason']=['vf','asystole'].includes(p.rhythm)?'arrest-rhythm':!this.model.electricalResponse?'nonresponsive':this.state.currentMa<this.model.thresholdMa?'below-threshold':at-last<PACER.refractoryMs?'refractory':'captured';
    const electricalCapture=reason==='captured',mechanicalCapture=electricalCapture&&this.model.mechanicalResponse;
    this.pulses.push({at,currentMa:this.state.currentMa,widthMs:PACER.pulseWidthMs,mode:this.state.mode,electricalCapture,mechanicalCapture,reason});
    if(electricalCapture){this.ventricular.push({at,paced:true,mechanical:mechanicalCapture});this.nextNative=at+this.interval(p);}
    this.nextStim=at+60000/this.state.frequency;
  }
  private rate(events:number[]){if(events.length<2)return null;const rr=events.slice(1).map((t,i)=>t-events[i]).sort((a,b)=>a-b);return Math.round(60000/rr[Math.floor(rr.length/2)]);}
  physiology(at:number,p:Patient){
    const electrical=this.ventricular.filter(v=>at-v.at<=5000).slice(-5);const mechanical=this.ventricular.filter(v=>v.mechanical&&at>=v.at+PACER.electromechanicalDelayMs&&at-v.at<=5000).slice(-5);
    const maxAge=Math.max(1800,90000/Math.max(18,p.rate,this.active?this.state.frequency:0));
    const pulsePresent=!!mechanical.length&&at-mechanical.at(-1)!.at<=maxAge;
    return {hr:this.rate(electrical.map(v=>v.at)),pulse:pulsePresent?this.rate(mechanical.map(v=>v.at))??0:0,pulsePresent,mechanicalAt:mechanical.at(-1)?.at??null};
  }
  centralPulse(at:number,p:Patient){const v=this.engaged?this.physiology(at,p):{pulsePresent:p.pulsePresent,pulse:p.pulse};return {at,present:v.pulsePresent,rate:v.pulsePresent&&v.pulse>0?v.pulse:null,source:'scenario' as const};}
  waveform(at:number,p:Patient){
    const original=sample(at/1000,p,this.coupled);if(!this.engaged)return {...original,stim:0};
    let ii=0;for(const event of this.ventricular.slice(-8)){const d=(at-event.at)/1000;if(d<0||d>.65)continue;
      if(event.paced){const g=(c:number,w:number)=>Math.exp(-.5*((d-c)/w)**2);ii+=-.45*g(.035,.016)+1.25*g(.095,.031)-.7*g(.155,.03)-.32*g(.36,.08);}
      else if(d<Math.min(.65,39/p.rate)){const center=p.cardiacTimeline?60/p.rate*.3:(scenarioRPhase(p)??60000/p.rate*.3)/1000;ii+=sample(center+d,{...p,cardiacTimeline:undefined,rhythm:p.rhythm==='af'?'sinus':p.rhythm}).leads.II;}
    }
    if(['vf','asystole'].includes(p.rhythm))ii=original.leads.II;
    const recent=this.pulses.at(-1),stim=recent&&at>=recent.at&&at-recent.at<PACER.pulseWidthMs?recent.currentMa:0;
    if(stim)ii+=.9;const leads=limbLeads(0,ii*.58,ii);
    const mech=this.ventricular.slice(-8).filter(v=>v.mechanical&&at>=v.at+PACER.electromechanicalDelayMs).at(-1);let pleth=0;
    if(mech){const d=(at-mech.at-PACER.electromechanicalDelayMs)/1000;if(d<1.2)pleth=Math.exp(-.5*((d-.15)/.07)**2)+.22*Math.exp(-.5*((d-.38)/.1)**2);}
    return {leads,pleth,capno:original.capno,stim};
  }
  snapshot(){return {...this.state,active:this.active,model:{...this.model},engaged:this.engaged};}
}
