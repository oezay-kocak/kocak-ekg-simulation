export function setupOfflineApp(root:HTMLElement){
  const localInstaller=location.hostname==='localhost'||location.hostname==='127.0.0.1'||/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname);
  const button=document.createElement('button');button.id='offline-install';button.textContent='iPad installieren';root.querySelector('.tools')!.prepend(button);
  let ready=false,issue='Programmdateien werden für den Offlinebetrieb gespeichert …';
  const update=(text:string,ok=false)=>{issue=text;ready=ok;button.textContent=ok?'Offline bereit':'iPad installieren';button.dataset.offlineReady=String(ok);};
  button.onclick=()=>{
    const d=document.createElement('dialog');d.className='dialog event-dialog';d.id='offline-help';
    const title=document.createElement('h2');title.textContent='Lokal auf dem iPad';const p=document.createElement('p');p.textContent=issue;
    const steps=document.createElement('ol');for(const text of [localInstaller?'Über die HTTPS-Adresse des lokalen Installationshelfers öffnen. Das Zertifikat dieses PCs muss auf dem iPad installiert und für SSL als vertrauenswürdig aktiviert sein.':'Diesen Installationslink direkt auf dem iPad in Safari öffnen. Nur zum ersten Laden der App wird eine Internetverbindung benötigt.','In Safari „Teilen → Zum Home-Bildschirm“ wählen und als Web-App hinzufügen.','C3 Training über das neue Symbol starten und hier „Offline bereit“ abwarten.',localInstaller?'Danach Flugmodus einschalten und die App erneut über das Symbol öffnen. Der PC kann jetzt ausgeschaltet sein.':'Danach Flugmodus einschalten und die App erneut über das Symbol öffnen. Programm, Fälle und PDF-Erzeugung laufen auf dem iPad ohne Internet.']){const li=document.createElement('li');li.textContent=text;steps.append(li);}
    const info=document.createElement('p');info.textContent='Programm, Anleitung, PDF-Schriften und Patientenspeicher liegen auf diesem iPad. Die Simulation pausiert im Hintergrund. Gespeicherte Daten regelmäßig über Export in „Dateien“ sichern; das Löschen von Website-Daten entfernt auch die lokalen Fälle.';
    const check=document.createElement('button');check.textContent='Speicherstatus prüfen';check.onclick=async()=>{try{const granted=await navigator.storage?.persist();p.textContent=issue+'\n'+(granted?'Dauerhafter Browserspeicher bewilligt.':'Browserspeicher wird von iPadOS verwaltet. Datei-Exporte bleiben als zusätzliche Sicherung wichtig.');}catch{p.textContent=issue;}};
    const close=document.createElement('button');close.textContent='Schließen';close.onclick=()=>{d.close();d.remove();};d.append(title,p,steps,info,check,close);document.body.append(d);d.showModal();
  };
  if(!isSecureContext||!('serviceWorker' in navigator)){update(localInstaller?'Offline-Installation benötigt die vertrauenswürdige lokale HTTPS-Adresse. Bitte den iPad-Installationshelfer auf dem PC verwenden.':'Bitte diesen Link über HTTPS in Safari öffnen. Erst dann kann die App für den Offlinebetrieb gespeichert werden.');return;}
  const appBase=new URL('.',document.baseURI);
  void navigator.serviceWorker.register(new URL('sw.js',appBase).href,{scope:appBase.pathname}).then(async()=>{
    const registration=await navigator.serviceWorker.ready;
    const worker=registration.active;if(!worker)throw Error('No active worker');
    const state=await new Promise<{ready:boolean;files:number}>(resolve=>{const channel=new MessageChannel();channel.port1.onmessage=e=>resolve(e.data);worker.postMessage({type:'OFFLINE_STATUS'},[channel.port2]);});
    if(!state.ready)throw Error('Offline cache incomplete');update(`Offline bereit: ${state.files} Programmdateien sind auf diesem Gerät gespeichert. Nach Hinzufügen zum Home-Bildschirm die App dort einmal öffnen und den Status erneut prüfen.`,true);
  }).catch(()=>update(localInstaller?'Offline-Speicherung noch nicht abgeschlossen. HTTPS-Vertrauen und freien Speicher prüfen; danach die App bei laufendem Installationshelfer neu laden.':'Offline-Speicherung noch nicht abgeschlossen. Internetverbindung und freien Speicher prüfen und die App nochmals laden. Erst nach „Offline bereit“ die Internetverbindung ausschalten.'));
}
