import './touch-device.css';
type Editor={value:string;max:number};
export function mountTouchDevice(root:HTMLElement,actions:{rotate:(n:number)=>void;editor:()=>Editor|null;resize:()=>void;freeze:()=>void}){
  const device=root.querySelector<HTMLElement>('.device')!,tools=root.querySelector<HTMLElement>('.tools')!;
  const toggle=document.createElement('button');toggle.id='touch-view';toggle.textContent='Touchansicht';toggle.setAttribute('aria-pressed','false');tools.prepend(toggle);
  const shell=document.createElement('div');shell.className='touch-layout';shell.hidden=true;
  shell.innerHTML='<section class="touch-screen"><div class="touch-monitor-slot"></div><div class="touch-softkey-slot"></div><label class="touch-editor" hidden>Texteingabe<input id="touch-text-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"></label></section><aside class="touch-controls" aria-label="Gerätebedienung"><div class="touch-top-actions"></div><div class="touch-therapy-slot"></div><div class="touch-shock-slot"></div><div class="touch-rotary"><button id="touch-minus" aria-label="Drehgeber einen Schritt zurück">−</button><div class="touch-dial-slot"></div><button id="touch-plus" aria-label="Drehgeber einen Schritt weiter">+</button></div><p class="touch-hint">− / + wählen · OK bestätigt</p><div class="touch-modes-slot"></div><div class="touch-navigation-slot"></div><p class="touch-hint">Alarm / Einsatz / Ereignis länger halten für Zusatzfunktion.</p></aside>';
  device.append(shell);const moves:{element:Element;marker:Comment}[]=[];
  const more=document.createElement('details');more.className='touch-more';more.innerHTML='<summary>Speicher & Export</summary><div></div>';more.hidden=true;tools.append(more);
  const move=(selector:string,slot:Element)=>{const element=root.querySelector(selector)!;const marker=document.createComment('original '+selector);element.before(marker);moves.push({element,marker});slot.append(element);};
  let active=false;
  function setTouch(value:boolean){if(value===active)return;active=value;document.body.classList.toggle('touch-mode',value);device.classList.toggle('touch-device',value);toggle.setAttribute('aria-pressed',String(value));shell.hidden=!value;more.hidden=!value;
    if(value){
      move('#monitor',shell.querySelector('.touch-monitor-slot')!);move('.physical-softkeys',shell.querySelector('.touch-softkey-slot')!);
      for(const key of ['alarm','event','power'])move(`[data-key=${key}]`,shell.querySelector('.touch-top-actions')!);
      move('.defi-keys',shell.querySelector('.touch-therapy-slot')!);move('[data-key=shock]',shell.querySelector('.touch-shock-slot')!);move('#dial',shell.querySelector('.touch-dial-slot')!);move('.mode-keys',shell.querySelector('.touch-modes-slot')!);
      for(const key of ['back','home','print'])move(`[data-key=${key}]`,shell.querySelector('.touch-navigation-slot')!);
      for(const id of ['daily-checks','events','diagnostics','ibd-strips','long-terms','trend-archive','export','info'])move('#'+id,more.querySelector('div')!);
      device.style.transform='';
    }else{for(const {element,marker} of moves.splice(0)){marker.replaceWith(element);}more.open=false;}
    actions.resize();
  }
  toggle.onclick=()=>setTouch(!active);
  shell.querySelector<HTMLButtonElement>('#touch-minus')!.onclick=()=>actions.rotate(-1);
  shell.querySelector<HTMLButtonElement>('#touch-plus')!.onclick=()=>actions.rotate(1);
  const input=shell.querySelector<HTMLInputElement>('#touch-text-input')!;
  input.addEventListener('input',()=>{const editor=actions.editor();if(editor)editor.value=input.value.slice(0,editor.max);});
  const freeze=document.createElement('button');freeze.id='touch-freeze';freeze.textContent='Kurven einfrieren';freeze.onclick=()=>actions.freeze();shell.querySelector('.touch-navigation-slot')!.append(freeze);
  root.addEventListener('contextmenu',e=>{if(active&&(e.target as Element).closest('.device'))e.preventDefault();});
  more.addEventListener('click',e=>{if((e.target as Element).closest('button'))more.open=false;});
  setInterval(()=>{const editor=actions.editor();input.parentElement!.hidden=!editor||!active;if(editor){input.maxLength=editor.max;if(document.activeElement!==input)input.value=editor.value;}},150);
  if(new URLSearchParams(location.search).has('touch')||!window.desktop&&(matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0))setTouch(true);
}
