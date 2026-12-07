import { defaultPatient, type Patient, type Lead } from './signal.ts';
import type { AnalysisLabel } from './analysis.ts';
export interface MonitorState {
  mode:'monitor'|'aed'|'manual'|'pacer';
  powered: boolean; frozen: boolean; lead: Lead; gain: number; speed: number;
  view: number; menu: string | null; selection: number; mutedUntil: number;
  patient: Patient; nibpUntil: number; nibpResult: { systolic: number; diastolic: number; time: number } | null;
  hr: number | null; eventCount: number; message: string; lower: number; upper: number;
  analysisLabel: AnalysisLabel;
  phase: 'off' | 'boot' | 'monitor'; now: number; focus: number; vtVfEnabled: boolean;
  gainAuto: boolean; editing: string | null; qrsVolume: number; shutdownUntil: number;
}
export function createMonitorState(): MonitorState { return {
  mode:'monitor',
  powered:false,phase:'off',now:0,focus:-1,vtVfEnabled:true,gainAuto:false,editing:null,qrsVolume:0,shutdownUntil:0,
  frozen:false,lead:'II',gain:1,speed:25,view:0,menu:null,selection:0,mutedUntil:0,
  patient:{...defaultPatient,connected:false,oximeterConnected:false,capnoConnected:false},nibpUntil:0,nibpResult:null,hr:null,eventCount:0,message:'',lower:50,upper:120,analysisLabel:'collecting'
}; }
export const state: MonitorState = createMonitorState();
export const leads: Lead[] = ['I','II','III','aVR','aVL','aVF'];
export const mainItems = ['EKG','SpO₂','CO₂','NIBD','Alarme','Ansichten'];
export function menuItems(): string[] {
  switch(state.menu) {
    case 'Hauptmenü':return mainItems;
    case 'EKG': return ['Ableitung: '+state.lead,'Verstärkung: '+(state.gainAuto?'Auto':'×'+state.gain),'Geschwindigkeit: '+state.speed+' mm/s','Einstellungen'];
    case 'Ableitung':return leads;
    case 'Verstärkung':return ['Auto','×0,25','×0,5','×1','×2'];
    case 'Geschwindigkeit':return ['12,5 mm/s','25 mm/s','50 mm/s'];
    case 'Ereignis wählen':return ['Manuell','Rhythmuswechsel','Maßnahme'];
    case 'Pacer-Modus':return ['DEMAND','FIX'];
    case 'Sync-Auswahl':return ['Auto Sync','Sync','Async'];
    case 'HF':return ['Untergrenze: '+state.lower,'Obergrenze: '+state.upper,'VT/VF-Alarm '+(state.vtVfEnabled?'EIN':'AUS')];
    case 'Ansichten':return ['4 Kurven · Parameter oben','2 Kurven · Parameter unten'];
    case 'Alarme':return ['HF Untergrenze: '+state.lower,'HF Obergrenze: '+state.upper];
    default:return [];
  }
}
export function openMenu(name: string) { state.menu=name; state.selection=0; state.editing=null; }
export function rotate(direction: number) {
  if(!state.powered) return;
  if(state.editing){if(state.editing==='lower')state.lower=Math.max(18,Math.min(state.upper-1,state.lower+direction));else state.upper=Math.max(state.lower+1,Math.min(300,state.upper+direction));return;}
  if(!state.menu){state.focus=(state.focus+direction+9)%9;return;}
  const count=menuItems().length;
  if(count) state.selection=(state.selection+direction+count)%count;
}
export function confirm() {
  if(!state.powered) return;
  if(!state.menu) return openMenu(state.focus===0?'HF':state.focus===5||state.focus===6?'EKG':'Hauptmenü');
  if(state.editing){state.editing=null;return;}
  if(state.menu==='Hauptmenü') return openMenu(mainItems[state.selection]);
  if(state.menu==='EKG') {
    return openMenu(['Ableitung','Verstärkung','Geschwindigkeit','EKG-Einstellungen'][state.selection]);
  } else if(state.menu==='Ableitung'){state.lead=leads[state.selection];state.menu=null;}
  else if(state.menu==='Verstärkung'){state.gainAuto=state.selection===0;if(!state.gainAuto)state.gain=[.25,.5,1,2][state.selection-1];state.menu=null;}
  else if(state.menu==='Geschwindigkeit'){state.speed=[12.5,25,50][state.selection];state.menu=null;}
  else if(state.menu==='HF') {
    if(state.selection===2)state.vtVfEnabled=!state.vtVfEnabled;
    else state.editing=state.selection===0?'lower':'upper';
  } else if(state.menu==='Ansichten') {state.view=state.selection;state.menu=null;}
  else if(state.menu==='Alarme') {
    if(state.selection===0) state.lower=state.lower===60?40:state.lower+5;
    else state.upper=state.upper===160?100:state.upper+10;
  }
}
export function startNibp(now: number) {
  // Simulated cuff delay only: no oscillometric signal or blood-pressure algorithm yet.
  if(state.nibpUntil) {state.nibpUntil=0;state.message='NIBD abgebrochen';}
  else {state.nibpUntil=now+12000;state.message='NIBD · simulierte Messung';}
}
export function tick(now: number, target:MonitorState=state) {
  if(target.powered && target.nibpUntil && now>=target.nibpUntil) {
    target.nibpUntil=0;
    if(target.patient.pulsePresent&&!['vf','asystole'].includes(target.patient.rhythm)) {
      target.nibpResult={systolic:target.patient.systolic,diastolic:target.patient.diastolic,time:now};target.message='NIBD · Szenariowert übernommen';
    }else target.message='NIBD · keine auswertbare Pulsation';
  }
}
