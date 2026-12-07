import './scenario-workspace.css';
import {PTB_XL_URL,referenceEcgCases} from './reference-ecg.ts';
type Area = { id:string; title:string; description:string };
const areas:Area[] = [
  {id:'cases',title:'Fälle & Einstieg',description:'Einen neuen Fall vorbereiten oder den letzten Verlauf nachbesprechen.'},
  {id:'connections',title:'Anschlüsse & Sensoren',description:'Hier legst du Elektroden an, verbindest Sensoren und stellst Kontaktfehler ein.'},
  {id:'patient',title:'Rhythmus & Vitalwerte',description:'Ausgangslage des Patienten. Aktive Modelle berechnen einen Teil der Werte selbst.'},
  {id:'respiration',title:'Atmung & Beatmung',description:'Sauerstoffgabe, Atemweg, Beatmung, Atemantrieb und Blutgasproben.'},
  {id:'circulation',title:'Kreislauf & Blutung',description:'Blutverlust, Volumen- und Blutgabe sowie die gemeinsame Kreislaufphysiologie.'},
  {id:'therapy',title:'Defibrillation & Pacer',description:'Patientenbedingungen für die Therapie. Analyse, Laden und Abgabe bedienst du am Gerät.'},
  {id:'cpr',title:'Reanimation & CPR',description:'Kompressionen am Patienten, CPR-Sensor und Einstellungen des Taktgebers.'},
  {id:'records',title:'EKG & Aufzeichnungen',description:'Diagnoseaufnahme und Langzeit-EKG. Die Archive erreichst du am Gerät.'},
  {id:'modules',title:'Module & Energie',description:'Andocken, Funk, Pairing, Akkus und externe Stromversorgung.'},
  {id:'check',title:'Täglicher Gerätecheck',description:'Testkontakte, Testbox, Drucker, Zubehör und Prüfbericht.'}
];

/** Rearrange existing controls without recreating inputs, listeners or model state. */
export function mountScenarioWorkspace(root:HTMLElement,channel:BroadcastChannel){
  document.body.classList.add('scenario-document');
  const source=root.querySelector<HTMLElement>('.trainer')!;
  const shell=document.createElement('div');shell.className='scenario-workspace';
  shell.innerHTML=`<header class="scenario-header"><div><span class="scenario-eyebrow">Kocak EKG Simulation · Training mit simulierten Daten</span><h1>Szenario steuern</h1></div><div class="scenario-header-actions"><button id="scenario-fullscreen">Vollbild</button><button id="scenario-help">Anleitung</button><button id="scenario-return" class="scenario-primary">← Zurück zum Gerät</button></div></header>
    <div class="scenario-body"><aside class="scenario-sidebar"><label class="scenario-search-label" for="scenario-search">Funktion finden</label><div class="scenario-search"><input id="scenario-search" type="search" placeholder="z. B. Elektroden, FiO₂, Akku" autocomplete="off"><button id="scenario-search-clear" aria-label="Suche leeren" hidden>×</button></div><nav aria-label="Szenariobereiche">${areas.map((a,i)=>`<button data-scenario-area="${a.id}" aria-controls="scenario-panel-${a.id}"><span class="scenario-nav-number">${String(i+1).padStart(2,'0')}</span>${a.title}</button>`).join('')}</nav><p class="scenario-sidebar-note">Bereich wechseln setzt den Fall nicht zurück. Der Patient läuft weiter.</p></aside>
    <main class="scenario-content"><div class="scenario-page-heading"><div><p class="scenario-eyebrow">SZENARIOSTEUERUNG</p><h2 id="scenario-area-title"></h2><p id="scenario-area-description"></p></div><span id="scenario-live-summary">Verbindung zum Gerät …</span></div><div id="scenario-search-status" role="status" hidden></div>${areas.map(a=>`<section id="scenario-panel-${a.id}" class="scenario-panel" aria-label="${a.title}" hidden><div class="scenario-grid"></div></section>`).join('')}<p id="scenario-no-results" hidden>Keine passende Funktion gefunden. Versuche einen anderen Suchbegriff.</p></main></div>`;
  root.append(shell);
  const grid=(id:string)=>shell.querySelector<HTMLElement>(`#scenario-panel-${id} .scenario-grid`)!;
  const card=(title:string,body?:string)=>{const s=document.createElement('section');s.className='lesson';const h=document.createElement('h2');h.textContent=title;s.append(h);if(body){const p=document.createElement('p');p.textContent=body;s.append(p);}return s;};
  const addSection=(selector:string,area:string)=>{const s=source.querySelector<HTMLElement>(selector)!;s.classList.add('lesson');grid(area).append(s);return s;};
  const containing=(selector:string,area:string)=>{const s=source.querySelector<HTMLElement>(selector)!.closest<HTMLElement>('section')!;s.classList.add('lesson');grid(area).append(s);return s;};
  const moveLabel=(id:string,target:HTMLElement)=>target.append(root.querySelector('#'+id)!.closest('label')!);

  const monitorCase=containing('#prepare','cases');
  monitorCase.querySelector('ol')!.innerHTML='<li>Einmal Fall vorbereiten und am Gerät einschalten.</li><li>Unter Anschlüsse &amp; Sensoren das Monitoringkabel verbinden.</li><li>Zum Gerät zurückkehren und EKG / Vitalwerte beobachten.</li>';
  const resetNotice=document.createElement('p');resetNotice.className='scenario-reset-notice';resetNotice.textContent='„Fall vorbereiten“ beginnt einen neuen Fall und setzt laufende Therapien zurück. Zum Ergänzen eines Sensors nur dessen Anschluss ändern.';monitorCase.prepend(resetNotice);
  const caseGrid=card('Weitere Patientenfälle','Wähle eine Ausgangslage. Anschlüsse und Behandlung passt du anschließend in den jeweiligen Bereichen an.');
  const caseButtons=document.createElement('div');caseButtons.className='scenario-case-grid';
  const presets=[['prepare-aed','AED'],['prepare-manual','Manuell'],['prepare-pacer','Bradykardie / Pacer'],['prepare-diagnostic','12-Kanal-EKG'],['prepare-long-term','Langzeit-EKG'],['prepare-cpr','Reanimation / CPR'],['prepare-respiration','Hypoventilation / Apnoe'],['prepare-breathing','Automatische Eigenatmung'],['prepare-blood','Blutung / Schock'],['prepare-heart','Herzmechanik / Volumen'],['prepare-lung','Herz-Lungen-Kopplung'],['prepare-blood-gas','Blutgase / Säure-Basen'],['prepare-oxygen','Sauerstofftransport']];
  for(const [id,name] of presets){const b=document.createElement('button');b.dataset.prepareTarget=id;b.textContent=name;b.onclick=()=>{root.querySelector<HTMLButtonElement>('#'+id)!.click();const note=shell.querySelector('#scenario-case-feedback')!;note.textContent=name+' vorbereitet. Jetzt Anschlüsse prüfen und Gerät einschalten.';};caseButtons.append(b);}
  const feedback=document.createElement('p');feedback.id='scenario-case-feedback';feedback.setAttribute('role','status');caseGrid.append(caseButtons,feedback);grid('cases').append(caseGrid);
  const referenceCard=card('Herzinfarkt und Vergleichs-EKGs','Vier echte 12-Kanal-Aufnahmen für die Befundübung. Symptome und Vitalwerte sind Trainingsvorgaben. Die Originalkurven erscheinen in der R-EKG-Ansicht.');
  const referenceSelect=document.createElement('select');referenceSelect.id='reference-ecg-case';
  const referenceLabel=document.createElement('label');referenceLabel.textContent='Übungsfall';referenceLabel.append(referenceSelect);
  const referenceContext=document.createElement('p');referenceContext.id='reference-ecg-context';
  const referenceButton=document.createElement('button');referenceButton.id='prepare-reference-ecg';referenceButton.textContent='12-Kanal-Fall vorbereiten';
  const referenceStatus=document.createElement('p');referenceStatus.setAttribute('role','status');
  const solution=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Befund und Quellen anzeigen';
  const explanation=document.createElement('p'),annotations=document.createElement('p'),link=document.createElement('a');
  link.target='_blank';link.rel='noopener';link.textContent='PTB-XL 1.0.3 · Wagner et al. · CC BY 4.0';solution.append(summary,explanation,annotations,link);
  for(const [index,item] of referenceEcgCases.entries())referenceSelect.add(new Option(`Fall ${index+1}`,String(item.ecgId)));
  const updateReference=()=>{
    const item=referenceEcgCases[referenceSelect.selectedIndex];
    referenceContext.textContent=item.vignette;referenceStatus.textContent='';solution.open=false;
    explanation.textContent=`${item.title}. ${item.teaching}`;
    annotations.textContent=`Quellenbefund Nr. ${item.ecgId} · SCP-ECG ${Object.keys(item.codes).join(', ')}${item.stadium?' · '+item.stadium:''}`;
    link.href=PTB_XL_URL+item.path+'.hea';
  };
  referenceSelect.onchange=updateReference;updateReference();
  referenceButton.onclick=()=>{
    channel.postMessage({type:'prepare-reference-ecg',id:Number(referenceSelect.value)});
    solution.open=false;
    referenceStatus.textContent='Fall gewählt. Monitoring- und Diagnosekabel verbinden, am Gerät R-EKG öffnen und zehn saubere Sekunden abwarten.';
  };
  referenceCard.append(referenceLabel,referenceContext,referenceButton,referenceStatus,solution);grid('cases').append(referenceCard);
  const firstSteps=card('Handgriffe am Patienten','Elektroden und Sensoren verbindest du unter Anschlüsse & Sensoren. Am Gerät startest du Messungen und Therapien. Es gibt keine Körpergrafik zum Aufkleben von Elektroden.');
  const goConnections=document.createElement('button');goConnections.textContent='Elektroden & Sensoren verbinden';goConnections.onclick=()=>selectArea('connections',true);firstSteps.append(goConnections);grid('cases').append(firstSteps);

  const cables=card('Kabel und Therapieelektroden','Haken setzen = anschließen / anlegen. Haken entfernen = abziehen. Monitoring-Elektroden und Therapie-Pads sind getrennte Anschlüsse.');
  for(const id of ['connected','oximeterConnected','capnoConnected','padsConnected','diagnosticCable'])moveLabel(id,cables);cables.classList.add('scenario-wide');grid('connections').append(cables);
  const contacts=containing('#prepare-diagnostic','connections');contacts.classList.add('scenario-wide');
  contacts.querySelector('h2')!.textContent='Einzelne EKG-Kontakte';
  const diagnosticSteps=card('Diagnostisches 12-Kanal-EKG');
  for(const selector of ['#prepare-diagnostic','#diagnostic-status','ol'])diagnosticSteps.append(contacts.querySelector(selector)!);
  grid('records').append(diagnosticSteps);
  const sensorStates=containing('#monitor-operator','connections');sensorStates.classList.add('scenario-wide','scenario-sensor-card');
  const patientCard=card('Patient und Referenzwerte');
  for(const node of Array.from(source.children))if(!node.matches('h1,p,section'))patientCard.append(node);
  grid('patient').append(patientCard);
  for(const id of ['respiration-training','breathing-training','lung-training','blood-gas-training'])addSection('#'+id,'respiration');
  for(const id of ['blood-training','heart-training','reflex-training','oxygen-training'])addSection('#'+id,'circulation');
  for(const id of ['prepare-aed','prepare-manual','prepare-pacer'])containing('#'+id,'therapy');
  containing('#prepare-cpr','cpr');
  containing('#prepare-long-term','records');
  grid('records').append(card('12-Kanal-EKG aufnehmen','Unter Anschlüsse & Sensoren Monitoringkabel, Diagnosekabel und alle zehn Kontakte verbinden. Zum Gerät zurückkehren, R-EKG öffnen, zehn saubere Sekunden abwarten und Start wählen. Gespeicherte Aufnahmen und PDF-Export findest du im Ruhe-EKG-Speicher.'));
  addSection('#module-training','modules').classList.add('scenario-wide');
  addSection('#daily-training','check').classList.add('scenario-wide');
  if(source.querySelector('input,select,button'))throw Error('Szenariosteuerung: nicht zugeordnete Bedienelemente');
  source.remove();

  // Keep each fieldset compact and give related input labels a consistent grid.
  for(const section of Array.from(shell.querySelectorAll<HTMLElement>('.lesson'))){
    const labels=Array.from(section.children).filter(el=>el.matches('label'));
    if(labels.length>1){const fields=document.createElement('div');fields.className='scenario-fields';labels[0].before(fields);fields.append(...labels);}
  }
  const sensorGroups=document.createElement('div');sensorGroups.className='scenario-sensor-groups';
  for(const fieldset of Array.from(sensorStates.children).filter(el=>el.tagName==='FIELDSET'))sensorGroups.append(fieldset);
  sensorStates.querySelector('small')!.before(sensorGroups);
  let current='cases';let query='';const scrolls=new Map<string,number>();
  const content=shell.querySelector<HTMLElement>('.scenario-content')!;
  const search=shell.querySelector<HTMLInputElement>('#scenario-search')!;
  const normalise=(value:string)=>value.toLocaleLowerCase('de').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/ß/g,'ss').replace(/₂/g,'2');
  function render(){
    const tokens=normalise(query).split(/\s+/).filter(Boolean);let matches=0;
    for(const a of areas){const panel=shell.querySelector<HTMLElement>('#scenario-panel-'+a.id)!;let count=0;
      for(const item of Array.from(panel.querySelectorAll<HTMLElement>('.scenario-grid > .lesson'))){const text=normalise(item.textContent+' '+a.title);const shown=!tokens.length||tokens.every(t=>text.includes(t));item.hidden=!shown;if(shown)count++;}
      panel.hidden=tokens.length?count===0:a.id!==current;matches+=count;
      const nav=shell.querySelector<HTMLButtonElement>(`[data-scenario-area="${a.id}"]`)!;
      if(!tokens.length&&a.id===current)nav.setAttribute('aria-current','page');else nav.removeAttribute('aria-current');
    }
    const area=areas.find(a=>a.id===current)!;
    shell.querySelector('#scenario-area-title')!.textContent=tokens.length?'Suchergebnisse':area.title;
    shell.querySelector('#scenario-area-description')!.textContent=tokens.length?'Treffer aus allen Bereichen. Du kannst die gefundenen Funktionen direkt bedienen.':area.description;
    const result=shell.querySelector<HTMLElement>('#scenario-search-status')!;result.hidden=!tokens.length;result.textContent=tokens.length?`${matches} Funktionsgruppen für „${query}“`:'';
    shell.querySelector<HTMLElement>('#scenario-no-results')!.hidden=!tokens.length||matches>0;
    shell.querySelector<HTMLElement>('#scenario-search-clear')!.hidden=!query;
  }
  function selectArea(id:string,focus=false){scrolls.set(current,content.scrollTop);current=id;query='';search.value='';render();content.scrollTop=scrolls.get(id)??0;if(focus){const title=shell.querySelector<HTMLElement>('#scenario-area-title')!;title.tabIndex=-1;title.focus({preventScroll:true});}}
  for(const button of Array.from(shell.querySelectorAll<HTMLButtonElement>('[data-scenario-area]')))button.onclick=()=>selectArea(button.dataset.scenarioArea!);
  search.addEventListener('input',()=>{query=search.value.trim();render();content.scrollTop=0;});
  search.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();search.value='';query='';render();}});
  shell.querySelector<HTMLButtonElement>('#scenario-search-clear')!.onclick=()=>{search.value='';query='';render();search.focus();};
  shell.querySelector<HTMLButtonElement>('#scenario-return')!.onclick=()=>channel.postMessage({type:'trainer-close'});
  shell.querySelector<HTMLButtonElement>('#scenario-help')!.onclick=()=>channel.postMessage({type:'trainer-help'});
  shell.querySelector<HTMLButtonElement>('#scenario-fullscreen')!.onclick=()=>channel.postMessage({type:'trainer-fullscreen'});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')&&!(e.target as Element).matches('input,select,textarea')){e.preventDefault();channel.postMessage({type:'trainer-close'});}});
  render();
  return (data:{status?:string;mode?:string;course?:string})=>{shell.querySelector('#scenario-live-summary')!.textContent=data.course?.includes('Wiederholung')?'Wiedergabe läuft':data.status??'Gerät verbunden';};
}

export function mountApplicationViews(root:HTMLElement,onDevice:()=>void,onLeaveDevice:()=>void){
  const device=document.createElement('div');device.id='device-view';device.append(...Array.from(root.childNodes));root.append(device);
  const scenario=document.createElement('section');scenario.id='scenario-view';scenario.className='app-full-view';scenario.hidden=true;
  const frame=document.createElement('iframe');frame.id='scenario-frame';frame.title='Szenariosteuerung';scenario.append(frame);root.append(scenario);
  const guide=document.createElement('section');guide.id='guide-view';guide.className='app-full-view guide-view';guide.hidden=true;
  guide.innerHTML='<header class="scenario-header"><strong>Bedienanleitung · Kocak EKG Simulation</strong><button id="guide-return">← Zurück</button></header><iframe id="guide-frame" title="Bedienanleitung"></iframe>';root.append(guide);
  let active:'device'|'scenario'|'guide'='device',guideReturn:'device'|'scenario'='device';
  function show(next:typeof active){if(active==='device'&&next!=='device')onLeaveDevice();active=next;root.dataset.view=next;device.hidden=next!=='device';scenario.hidden=next!=='scenario';guide.hidden=next!=='guide';
    if(next==='scenario'){if(!frame.hasAttribute('src')){const url=new URL(location.href);url.search='?trainer=1';url.hash='';frame.src=url.href;}frame.focus();}
    if(next==='device'){onDevice();root.querySelector<HTMLButtonElement>('#trainer')!.focus();}
  }
  root.querySelector<HTMLButtonElement>('#guide-return')!.onclick=()=>show(guideReturn);
  root.dataset.view='device';
  return {get active(){return active;},scenario:()=>show('scenario'),device:()=>show('device'),guide:(url:string)=>{guideReturn=active==='scenario'?'scenario':'device';root.querySelector<HTMLIFrameElement>('#guide-frame')!.src=url;show('guide');}};
}
