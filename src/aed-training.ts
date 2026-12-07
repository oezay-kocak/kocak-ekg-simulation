import type {Vote} from './aed.ts';
import type {Patient} from './signal.ts';

export const AED_EXERCISES = [
  {
    id:'collapse-a',
    brief:'Fall A · Eine erwachsene Person ist kollabiert, reagiert nicht und atmet nicht normal.',
    patient:{rhythm:'vf',pulse:0,pulsePresent:false,respiration:0,co2:18},
    debrief:'Kammerflimmern im Kreislaufstillstand ist im ALS-Algorithmus schockbar. Nach einem Schock wird die Reanimation unmittelbar fortgesetzt. Ein Schock allein belegt keine Rückkehr des Kreislaufs.',
  },
  {
    id:'collapse-b',
    brief:'Fall B · Eine erwachsene Person ist kollabiert, reagiert nicht und atmet nicht normal.',
    patient:{rhythm:'vt',rate:150,pulse:0,pulsePresent:false,respiration:0,co2:18},
    debrief:'Die monomorphe VT bei 150/min ohne Puls ist eine pulslose VT und im ALS-Algorithmus schockbar. Im historischen CLASSIC-Trainingsprofil liegt diese Frequenz unter der elektrischen Schockschwelle. Die Meldung „Kein Schock empfohlen“ belegt keinen Kreislauf. Im professionellen ALS-Training sind fortgesetzte CPR und manuelle Rhythmusbeurteilung mit unsynchronisierter Defibrillation der bestätigten pulslosen VT die Lernziele.',
  },
  {
    id:'tachy-c',
    brief:'Fall C · Eine erwachsene Person atmet spontan und ist ansprechbar, aber blass, kaltschweißig und benommen.',
    patient:{rhythm:'vt',rate:190,pulse:190,pulsePresent:true,systolic:80,diastolic:50,respiration:24,co2:28},
    debrief:'Die monomorphe VT bei 190/min mit tastbarem Puls und Schockzeichen gehört zum ALS-Tachykardiepfad mit Puls. Die elektrische CLASSIC-Simulation kann trotzdem eine Schockempfehlung erzeugen. Für diese instabile VT mit Puls ist die synchronisierte Kardioversion im manuellen Modus das Lernziel.',
  },
] as const satisfies ReadonlyArray<{id:string;brief:string;patient:Partial<Patient>;debrief:string}>;

export type AedExerciseId = typeof AED_EXERCISES[number]['id'];
export type AedExerciseStatus = {
  id:AedExerciseId;
  canCheck:boolean;
  pulse:{present:boolean;rate:number|null;at:number}|null;
  analysis:{vote:Vote;at:number}|null;
};

export function mountAedTraining(root:HTMLElement,channel:BroadcastChannel){
  const element=<T extends HTMLElement=HTMLElement>(id:string)=>root.querySelector<T>('#'+id)!;
  const select=element<HTMLSelectElement>('aed-exercise-choice');
  const pulseButton=element<HTMLButtonElement>('aed-pulse-check');
  const debrief=element<HTMLDetailsElement>('aed-debrief');
  let lastExercise:AedExerciseId|undefined;
  element('prepare-aed').onclick=()=>channel.postMessage({type:'prepare-aed',exercise:select.value});
  pulseButton.onclick=()=>channel.postMessage({type:'aed-pulse-check'});
  const update=(id:string,value:string)=>{const el=element(id);if(el.textContent!==value)el.textContent=value;};
  return (status:AedExerciseStatus|null)=>{
    const exercise=AED_EXERCISES.find(c=>c.id===status?.id);
    const ready=Boolean(status?.pulse&&status.analysis);
    if(lastExercise!==status?.id||!ready)debrief.open=false;
    lastExercise=status?.id;
    pulseButton.disabled=!status?.canCheck;
    debrief.hidden=!ready;
    update('aed-brief',exercise?.brief??'Übungsfall auswählen und vorbereiten.');
    const pulse=status?.pulse;
    update('aed-pulse-result',pulse?`Zentraler Puls ${pulse.present?`tastbar${pulse.rate===null?'':` · ${pulse.rate}/min`}`:'nicht tastbar'} · geprüft bei ${(pulse.at/1000).toFixed(1)} s`:'Zentraler Puls noch nicht geprüft.');
    const analysis=status?.analysis;
    update('aed-analysis-result',analysis?`Gerätemeldung bei ${(analysis.at/1000).toFixed(1)} s · ${analysis.vote==='shock'?'Schock empfohlen':'Kein Schock empfohlen'}`:'Noch keine abgeschlossene Geräteanalyse.');
    update('aed-debrief-text',ready&&exercise?exercise.debrief:'');
  };
}
