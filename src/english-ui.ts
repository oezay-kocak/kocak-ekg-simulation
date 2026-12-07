
import labels from './english-labels.json' with {type:'json'};

// Localize only presentation strings. Saved sessions, enum values, events,
// keyboard bindings and internal German labels used by the engine stay unchanged.
const terms: Record<string,string> = labels;
const escape = (s:string) => Array.from(s, c => '.*+?^${}()|[]\\'.includes(c) ? '\\'+c : c).join('');
const sentenceLookup = new Set(['Ein','Aus','Ja','Nein','Name','Neu','Voll','Fall','Analyse','Alarm','Weiter','Starten','Normal','Fehler']);
const parts=Object.keys(terms).filter(x=>terms[x]!==x&&!sentenceLookup.has(x)).sort((a,b)=>b.length-a.length);
const phrases=new RegExp('(?<![\\p{L}\\p{N}_])(?:'+parts.map(escape).join('|')+')(?![\\p{L}_])','gu');
const cache=new Map<string,string>();
export function translateUi(text:string):string {
  const prior=cache.get(text);if(prior!==undefined)return prior;
  const core=text.trim();
  if(!core)return text;
  const hit=Object.hasOwn(terms,core)?terms[core]:undefined;
  const out=hit!==undefined?text.slice(0,text.indexOf(core))+hit+text.slice(text.indexOf(core)+core.length):text.replace(phrases,s=>terms[s]??s).replace(/\bFall (?=\d)/g,'Case ');
  if(cache.size>=2048)cache.clear();cache.set(text,out);return out;
}
const attributes=['title','aria-label','placeholder','alt'] as const;
export function installEnglishUi(doc:Document) {
  doc.documentElement.lang='en';
  const skip=(n:Node)=>!!(n.parentElement?.closest('style,script,textarea,pre,[contenteditable]'));
  function update(n:Node) {
    if(n.nodeType===Node.TEXT_NODE){if(skip(n))return;const previous=n.nodeValue??'', english=translateUi(previous);if(english!==previous)n.nodeValue=english;return;}
    if(!(n instanceof Element))return;
    if(n.matches('script,style,textarea,pre,[contenteditable]'))return;
    for(const a of attributes){const previous=n.getAttribute(a);if(previous===null)continue;const english=translateUi(previous);if(english!==previous)n.setAttribute(a,english);}
    for(const child of Array.from(n.childNodes))update(child);
  }
  update(doc.documentElement);
  new MutationObserver(records=>{for(const r of records){if(r.type==='childList') for(const n of Array.from(r.addedNodes))update(n);else if(r.type==='characterData')update(r.target);else if(r.target instanceof Element){const a=r.attributeName!;const previous=r.target.getAttribute(a);if(previous!==null){const english=translateUi(previous);if(english!==previous)r.target.setAttribute(a,english);}}}}).observe(doc.documentElement,{subtree:true,characterData:true,childList:true,attributes:true,attributeFilter:[...attributes]});
}
