import { sample, type Patient } from './signal.ts';
import {cardiacBeats} from './cardiac-cycle.ts';
import { defaultTherapy, type TherapyInputs } from './aed.ts';

export const MANUAL={id:'classic-2.3.2-adult-corpatch-manual-v1',energies:[2,3,4,5,10,...Array.from({length:38},(_,i)=>15+i*5)] as readonly number[],
  chargeMs:5000,readyTimeoutMs:30000,autoFallbackMs:1000,
  // Simulation choices: 16 ms on the 2 ms sample grid, synthetic fiducials, async hold latency.
  syncDelayMs:16,asyncHoldMs:300,settleMs:80} as const;
export type SyncMode='auto'|'sync'|'async';
export type ManualPhase='idle'|'charging'|'ready'|'post-shock'|'aborted';
export interface ManualState {
  phase:ManualPhase;prompt:string;enteredAt:number|null;energyJ:number;draftEnergyJ:number;dialActive:boolean;
  sync:SyncMode;chargeStartedAt:number|null;chargeProgress:number;readyAt:number|null;heldSince:number|null;
  pendingRAt:number|null;pendingShockAt:number|null;lastRAt:number|null;rAvailable:boolean;
  shocks:number;lastShockAt:number|null;
}
export interface ManualEntry {at:number;kind:string;detail:string}
export interface ManualShock {
  at:number;nominalEnergyJ:number;impedance:number;index:number;totalIndex?:number;source:'simulated';
  selectedSync:SyncMode;appliedSync:'sync'|'async';triggerRAt:number|null;reason:'r-trigger'|'async'|'auto-timeout';
}
const initial=():ManualState=>({phase:'idle',prompt:'Energie wählen',enteredAt:null,energyJ:200,draftEnergyJ:200,dialActive:true,sync:'auto',chargeStartedAt:null,chargeProgress:0,readyAt:null,heldSince:null,pendingRAt:null,pendingShockAt:null,lastRAt:null,rAvailable:false,shocks:0,lastShockAt:null});
const peakCache=new Map<string,number>();
/** Fiducial for the existing regular teaching waveforms. Never applied to real ECG or AF. */
export function scenarioRPhase(p:Patient):number|null {
  if(!['sinus','vt'].includes(p.rhythm))return null;
  const key=`${p.rhythm}:${p.rate}`;const cached=peakCache.get(key);if(cached!==undefined)return cached;
  const period=60000/p.rate,center=period*.3;let best=-Infinity,peak=center;
  for(let t=Math.max(0,center-80);t<Math.min(period,center+80);t+=.5){const v=sample(t/1000,p).leads.II;if(v>best){best=v;peak=t;}}
  peakCache.set(key,peak);return peak;
}

export class ManualController {
  coupled=true;
  testMode=false;onTestDischarge:(at:number,energyJ:number)=>void=()=>{};
  state=initial();inputs=defaultTherapy();journal:ManualEntry[]=[];shocks:ManualShock[]=[];rMarkers:number[]=[];
  onShock:(record:ManualShock)=>void=()=>{};
  private lastTick=0;private qrsAllowedAfter=0;
  snapshot(){return {...structuredClone(this.state),rMarkers:[...this.rMarkers]};}
  private write(at:number,kind:string,detail:string){this.journal.push({at,kind,detail});}
  reset(){this.testMode=false;this.state=initial();this.inputs=defaultTherapy();this.journal=[];this.shocks=[];this.rMarkers=[];this.lastTick=0;this.qrsAllowedAfter=0;}
  newPowerCycle(){this.state=initial();this.rMarkers=[];}
  contactValid(){return this.inputs.moduleAvailable&&this.inputs.padsConnected&&this.inputs.impedance>15&&this.inputs.impedance<=600;}
  contactMessage(){if(!this.inputs.moduleAvailable)return 'Keine Verbindung zum Defibrillator';if(!this.inputs.padsConnected)return 'Therapieelektroden anschließen';return 'Therapieelektroden überprüfen';}
  private disarm(){const s=this.state;s.chargeStartedAt=null;s.chargeProgress=0;s.readyAt=null;s.heldSince=null;s.pendingRAt=null;s.pendingShockAt=null;}
  enter(now:number){this.disarm();const s=this.state;s.phase='idle';s.enteredAt=now;s.draftEnergyJ=s.energyJ;s.dialActive=true;s.prompt=this.contactValid()?'Energie wählen':this.contactMessage();this.lastTick=now;this.invalidateQrs(now);this.write(now,'manual-enter',`${s.energyJ} J · ${s.sync}`);}
  leave(now:number){if(this.state.enteredAt!==null){this.cancel(now,'Moduswechsel');this.state.enteredAt=null;this.write(now,'manual-leave','Modus verlassen');}}
  enableDial(now:number){this.state.dialActive=true;this.state.draftEnergyJ=this.state.energyJ;this.write(now,'energy-dial','Energiewahl freigegeben');}
  private energyChanged(now:number){if(this.state.chargeStartedAt!==null)this.cancel(now,'Energie geändert - erneut laden');}
  chooseEnergy(energy:number,now:number){if(!MANUAL.energies.includes(energy))return false;if(energy!==this.state.energyJ)this.energyChanged(now);this.state.energyJ=energy;this.state.draftEnergyJ=energy;this.write(now,'energy-selected',String(energy));return true;}
  rotateEnergy(direction:number,now:number){if(!this.state.dialActive||!Number.isInteger(direction))return false;const i=MANUAL.energies.indexOf(this.state.draftEnergyJ);const energy=MANUAL.energies[Math.max(0,Math.min(MANUAL.energies.length-1,i+direction))];if(energy!==this.state.draftEnergyJ)this.energyChanged(now);this.state.draftEnergyJ=energy;return true;}
  confirmEnergy(now:number){if(!this.state.dialActive)return;this.chooseEnergy(this.state.draftEnergyJ,now);this.state.dialActive=false;}
  setSync(mode:SyncMode,now:number){if(!['auto','sync','async'].includes(mode))return false;this.releaseShock();this.state.sync=mode;this.write(now,'sync-selected',mode);return true;}
  setInputs(inputs:TherapyInputs,now:number){const linkChanged=inputs.moduleLink!==this.inputs.moduleLink;this.inputs={...inputs};if(!this.contactValid())this.invalidateQrs(now);if(this.state.enteredAt!==null&&['charging','ready'].includes(this.state.phase)&&(!this.contactValid()||linkChanged))this.cancel(now,linkChanged?'Verbindungswechsel - erneut laden':this.contactMessage());else if(this.state.phase==='idle')this.state.prompt=this.contactValid()?'Energie wählen':this.contactMessage();}
  invalidateQrs(now:number){this.qrsAllowedAfter=now+MANUAL.settleMs;this.state.rAvailable=false;this.state.lastRAt=null;this.state.pendingRAt=null;this.state.pendingShockAt=null;}
  charge(now:number){
    if(!this.contactValid()){this.cancel(now,this.contactMessage());return false;}
    if(this.state.draftEnergyJ!==this.state.energyJ){this.state.prompt='Energiewahl bestätigen';return false;}
    if(['charging','ready'].includes(this.state.phase))return false;
    this.disarm();const s=this.state;s.phase='charging';s.chargeStartedAt=now;s.prompt='Defibrillator wird geladen';this.write(now,'charge-start',String(s.energyJ));return true;
  }
  cancel(now:number,reason='Abbruch durch Anwender'){const hadCharge=this.state.chargeStartedAt!==null;this.disarm();this.state.phase='aborted';this.state.prompt=reason;this.write(now,'abort',reason);if(hadCharge)this.write(now,'internal-discharge','Ladung verworfen');}
  canShock(now:number){const s=this.state;return s.phase==='ready'&&this.contactValid()&&s.readyAt!==null&&now<s.readyAt+MANUAL.readyTimeoutMs;}
  pressShock(now:number){if(!this.canShock(now))return false;this.state.heldSince=now;this.state.pendingShockAt=null;this.state.pendingRAt=null;this.state.prompt=this.state.sync==='async'?'Schocktaste halten':'Warten auf R-Zacke';return true;}
  releaseShock(){const s=this.state;s.heldSince=null;s.pendingRAt=null;s.pendingShockAt=null;if(s.phase==='ready')s.prompt='Bereit zum Schock';}
  private deliver(now:number,appliedSync:ManualShock['appliedSync'],reason:ManualShock['reason']){
    if(!this.canShock(now)||this.state.heldSince===null)return;const s=this.state;
    if(this.testMode){const energy=s.energyJ;this.disarm();s.phase='post-shock';s.prompt='Testentladung erfolgt';this.write(now,'test-discharge',`${energy} J · technischer Prüfaufbau`);this.onTestDischarge(now,energy);return;}
    const record:ManualShock={at:now,nominalEnergyJ:s.energyJ,impedance:this.inputs.impedance,index:this.shocks.length+1,source:'simulated',selectedSync:s.sync,appliedSync,triggerRAt:appliedSync==='sync'?s.pendingRAt:null,reason};
    this.disarm();s.phase='post-shock';s.prompt='Schock abgegeben';s.shocks++;s.lastShockAt=now;this.shocks.push(record);this.write(now,'shock-delivered',`${record.nominalEnergyJ} J · ${record.selectedSync} → ${appliedSync} · ${reason}`);this.onShock(record);
  }
  tick(now:number,p:Patient,running:boolean){
    const previousTick=this.lastTick;this.lastTick=now;if(!running||this.state.enteredAt===null)return;const s=this.state;
    if(['charging','ready'].includes(s.phase)&&!this.contactValid()){this.cancel(now,this.contactMessage());return;}
    const clean=this.contactValid()&&!this.inputs.disturbed;
    const phase=clean&&!p.cardiacTimeline?scenarioRPhase(p):null;
    const afBeat=this.coupled&&clean&&(p.rhythm==='af'||p.cardiacTimeline)?cardiacBeats(now/1000,p).filter(b=>b.at<=now/1000).at(-1):null;
    if(phase===null&&!afBeat){s.rAvailable=false;s.lastRAt=null;s.pendingRAt=null;s.pendingShockAt=null;}
    else{
      const period=60000/p.rate,n=Math.floor((now-(phase??0)+1)/period),at=afBeat?Math.ceil(afBeat.at*500)*2:Math.round(((phase??0)+n*period)/2)*2;
      if(at>previousTick&&at<=now&&now-at<=2&&at>=this.qrsAllowedAfter){
        s.lastRAt=at;s.rAvailable=true;this.rMarkers.push(at);this.rMarkers=this.rMarkers.filter(t=>t>=now-32000);
        if(s.phase==='ready'&&s.heldSince!==null&&at>s.heldSince&&s.sync!=='async'&&s.pendingShockAt===null){s.pendingRAt=at;s.pendingShockAt=at+MANUAL.syncDelayMs;}
      }
    }
    if(s.chargeStartedAt!==null)s.chargeProgress=Math.min(1,(now-s.chargeStartedAt)/MANUAL.chargeMs);
    if(s.phase==='charging'&&s.chargeProgress===1){s.phase='ready';s.readyAt=now;s.prompt='Bereit zum Schock';this.write(now,'shock-ready',String(s.energyJ));}
    if(s.phase==='ready'&&s.readyAt!==null&&now>=s.readyAt+MANUAL.readyTimeoutMs){this.cancel(now,'Zeit abgelaufen - intern entladen');return;}
    if(s.heldSince===null)return;
    if(s.pendingShockAt!==null&&now>=s.pendingShockAt&&(s.sync==='sync'||s.pendingShockAt<=s.heldSince+MANUAL.autoFallbackMs))this.deliver(now,'sync','r-trigger');
    else if(s.sync==='auto'&&now>=s.heldSince+MANUAL.autoFallbackMs)this.deliver(now,'async','auto-timeout');
    else if(s.sync==='async'&&now>=s.heldSince+MANUAL.asyncHoldMs)this.deliver(now,'async','async');
  }
}
