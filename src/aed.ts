import type { Patient } from './signal.ts';

/** Adult corPatch profile. Electrical decisions are scenario votes, not ECG inference. */
export const AED = {
  id:'classic-2.3.2-adult-corpatch-v1', energyJ:200, blockMs:4000, refractoryMs:8000, readyTimeoutMs:30000,
  // Explicit simulation choices; not measured firmware/hardware timing.
  chargeMs:3000, shockHoldMs:300, cprMs:120000, reassessMs:4000,
} as const;
export interface TherapyInputs {
  padsConnected:boolean; impedance:number; moduleAvailable:boolean; moduleLink:'compact'|'wireless'; disturbed:boolean;
}
export type AedPhase='idle'|'analysing'|'charging'|'ready'|'no-shock'|'post-shock'|'aborted';
export type Vote='shock'|'no-shock';
export interface AedState {
  phase:AedPhase; prompt:string; enteredAt:number|null; analysisStartedAt:number|null;
  votes:Vote[]; decision:Vote|null; chargeStartedAt:number|null; chargeProgress:number;
  readyAt:number|null; refractoryUntil:number; nextAnalysisAt:number|null;
  shocks:number; lastShockAt:number|null; heldSince:number|null;
}
export interface AedEntry { at:number; kind:string; detail:string }
export interface ShockRecord { at:number; nominalEnergyJ:200; impedance:number; index:number; totalIndex?:number; source:'simulated' }
const initial=():AedState=>({phase:'idle',prompt:'Therapieelektroden anschließen',enteredAt:null,analysisStartedAt:null,votes:[],decision:null,chargeStartedAt:null,chargeProgress:0,readyAt:null,refractoryUntil:0,nextAnalysisAt:null,shocks:0,lastShockAt:null,heldSince:null});
export const defaultTherapy=():TherapyInputs=>({padsConnected:false,impedance:70,moduleAvailable:true,moduleLink:'compact',disturbed:false});
export class AedController {
  cprMs:number=AED.cprMs;
  state=initial(); inputs=defaultTherapy(); journal:AedEntry[]=[]; shocks:ShockRecord[]=[];
  onShock:(record:ShockRecord)=>void=()=>{};
  snapshot(){return structuredClone(this.state);}
  private lastTick=0; private previousVote:Vote='no-shock'; private positiveMs=0; private negativeMs=0; private recheckSince:number|null=null;
  private write(at:number,kind:string,detail:string){this.journal.push({at,kind,detail});}
  reset(){this.state=initial();this.inputs=defaultTherapy();this.journal=[];this.shocks=[];this.lastTick=0;this.positiveMs=0;this.negativeMs=0;this.recheckSince=null;}
  newPowerCycle(){this.state=initial();this.recheckSince=null;}
  contactValid(){return this.inputs.moduleAvailable&&this.inputs.padsConnected&&this.inputs.impedance>15&&this.inputs.impedance<=600;}
  contactMessage(){if(!this.inputs.moduleAvailable)return 'Keine Verbindung zum Defibrillator';if(!this.inputs.padsConnected)return 'Therapieelektroden anschließen';if(this.inputs.impedance<=15)return 'Kurzschluss - Elektroden überprüfen';return 'Therapieelektroden überprüfen';}
  static scenarioVote(p:Patient):Vote{return p.rhythm==='vf'||p.rhythm==='vt'&&p.rate>180?'shock':'no-shock';}
  enter(now:number){this.disarm();this.state.enteredAt=now;this.state.phase='idle';this.state.prompt=this.contactValid()?'Analyse starten':this.contactMessage();this.lastTick=now;this.write(now,'aed-enter','Erwachsene · corPatch · 200 J');}
  leave(now:number){if(this.state.enteredAt!==null){this.cancel(now,'Moduswechsel');this.state.enteredAt=null;this.write(now,'aed-leave','Monitor');}}
  setInputs(patch:Partial<TherapyInputs>,now:number){
    if(!patch||typeof patch!=='object'||Object.keys(patch).some(k=>!Object.hasOwn(this.inputs,k)))return false;
    const next={...this.inputs,...patch};
    if(typeof next.padsConnected!=='boolean'||typeof next.moduleAvailable!=='boolean'||typeof next.disturbed!=='boolean'||!['compact','wireless'].includes(next.moduleLink)||!Number.isFinite(next.impedance)||next.impedance<0||next.impedance>1000)return false;
    const linkChanged=next.moduleLink!==this.inputs.moduleLink;this.inputs=next;
    if(this.state.enteredAt!==null){
      if(!this.contactValid()&&['analysing','charging','ready'].includes(this.state.phase))this.cancel(now,this.contactMessage());
      else if(linkChanged&&['analysing','charging','ready'].includes(this.state.phase))this.cancel(now,'Verbindungswechsel - Analyse neu starten');
      else if(next.disturbed&&this.state.phase==='analysing')this.cancel(now,'Analyse gestört - Patient ruhig halten');
      else if(this.state.phase==='idle')this.state.prompt=this.contactValid()?'Analyse starten':this.contactMessage();
    }return true;
  }
  private disarm(){const s=this.state;s.analysisStartedAt=null;s.chargeStartedAt=null;s.chargeProgress=0;s.readyAt=null;s.heldSince=null;s.refractoryUntil=0;s.decision=null;s.nextAnalysisAt=null;this.recheckSince=null;this.positiveMs=0;this.negativeMs=0;}
  cancel(now:number,reason='Abbruch durch Anwender'){
    const hadCharge=this.state.chargeStartedAt!==null;this.disarm();this.state.phase='aborted';this.state.prompt=`${reason} · Analyse starten`;
    this.write(now,'abort',reason);if(hadCharge)this.write(now,'internal-discharge','Gespeicherte Ladung verworfen');
  }
  analyse(now:number,p:Patient){
    if(!this.contactValid()){this.cancel(now,this.contactMessage());return false;}
    if(this.inputs.disturbed){this.cancel(now,'Analyse gestört - Patient ruhig halten');return false;}
    if(this.state.chargeStartedAt!==null)this.write(now,'internal-discharge','Neue Analyse');
    this.disarm();const s=this.state;s.phase='analysing';s.analysisStartedAt=now;s.votes=[];s.prompt='Patienten nicht berühren';this.lastTick=now;this.previousVote=AedController.scenarioVote(p);
    this.write(now,'analysis-start','Szenariobasierte Viersekundenblöcke');return true;
  }
  private startCharge(now:number){if(this.state.chargeStartedAt!==null)return;this.state.chargeStartedAt=now;this.write(now,'charge-start',`${AED.energyJ} J nominal`);}
  private decide(now:number,vote:Vote){
    const s=this.state;s.decision=vote;s.analysisStartedAt=null;this.write(now,'analysis-result',vote);
    if(vote==='shock'){s.phase='charging';s.prompt='Schock empfohlen';s.refractoryUntil=now+AED.refractoryMs;this.startCharge(now);}
    else{const hadCharge=s.chargeStartedAt!==null;s.phase='no-shock';s.prompt='Kein Schock empfohlen';s.chargeStartedAt=null;s.chargeProgress=0;s.readyAt=null;s.heldSince=null;s.nextAnalysisAt=now+this.cprMs;if(hadCharge)this.write(now,'internal-discharge','Kein Schock empfohlen');}
  }
  canShock(now:number){return this.state.phase==='ready'&&this.state.decision==='shock'&&this.contactValid()&&this.state.readyAt!==null&&now<this.state.readyAt+AED.readyTimeoutMs;}
  pressShock(now:number){if(!this.canShock(now))return false;this.state.heldSince=now;return true;}
  releaseShock(){this.state.heldSince=null;}
  private deliver(now:number){
    if(!this.canShock(now))return;const s=this.state;const record:ShockRecord={at:now,nominalEnergyJ:AED.energyJ,impedance:this.inputs.impedance,index:this.shocks.length+1,source:'simulated'};
    this.disarm();s.phase='post-shock';s.prompt='Schock abgegeben';s.shocks++;s.lastShockAt=now;s.nextAnalysisAt=now+this.cprMs;this.shocks.push(record);this.write(now,'shock-delivered',`${AED.energyJ} J nominal`);this.onShock(record);
  }
  tick(now:number,p:Patient,running:boolean){
    const delta=Math.max(0,now-this.lastTick);this.lastTick=now;
    if(!running||this.state.enteredAt===null)return;
    const s=this.state;
    if(['analysing','charging','ready'].includes(s.phase)&&!this.contactValid()){this.cancel(now,this.contactMessage());return;}
    if(s.phase==='analysing'){
      if(this.inputs.disturbed){this.cancel(now,'Analyse gestört - Patient ruhig halten');return;}
      if(this.previousVote==='shock')this.positiveMs+=delta;else this.negativeMs+=delta;
      if(s.analysisStartedAt!==null&&now>=s.analysisStartedAt+(s.votes.length+1)*AED.blockMs){
        if(this.positiveMs===this.negativeMs){this.cancel(now,'Uneindeutige Analyse - neu starten');return;}
        const vote:Vote=this.positiveMs>this.negativeMs?'shock':'no-shock';s.votes.push(vote);this.positiveMs=0;this.negativeMs=0;this.write(now,'analysis-block',vote);
        if(vote==='shock')this.startCharge(now);
        const positive=s.votes.filter(x=>x==='shock').length,negative=s.votes.length-positive;
        if(positive>=2)this.decide(now,'shock');else if(negative>=2)this.decide(now,'no-shock');
      }
    }
    this.previousVote=AedController.scenarioVote(p);
    if(s.chargeStartedAt!==null)s.chargeProgress=Math.min(1,(now-s.chargeStartedAt)/AED.chargeMs);
    if(s.phase==='charging'&&s.decision==='shock'&&s.chargeProgress>=1){s.phase='ready';s.readyAt=now;s.prompt='Schock abgeben';this.write(now,'shock-ready','30 s Bereitschaft');}
    if(s.phase==='ready'&&s.readyAt!==null&&now>=s.readyAt+AED.readyTimeoutMs){this.cancel(now,'Zeit abgelaufen - intern entladen');return;}
    if(['ready','charging'].includes(s.phase)&&now>=s.refractoryUntil){
      // Public documentation does not specify the post-refractory recheck algorithm.
      if(this.inputs.disturbed){this.cancel(now,'Analyse gestört - neu starten');return;}
      if(this.previousVote==='no-shock'){this.recheckSince??=now;if(now-this.recheckSince>=AED.reassessMs){this.write(now,'recommendation-revoked','Neue elektrische Szenariobedingung');this.decide(now,'no-shock');return;}}
      else this.recheckSince=null;
    }
    if(s.heldSince!==null&&now-s.heldSince>=AED.shockHoldMs)this.deliver(now);
    if(s.nextAnalysisAt!==null&&now>=s.nextAnalysisAt){s.nextAnalysisAt=null;s.phase='idle';s.prompt='Analyse starten';this.write(now,'analysis-due','Neuer Analyseaufruf erforderlich');}
  }
}
