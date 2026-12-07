import {ELECTRODES,type Electrode,type TwelveLead} from './diagnostic-signal.ts';
import {limbLeads,type Lead} from './signal.ts';

export const ECG_ELECTRODES_PROFILE='classic-2.3.2-electrode-training-v1';
export const LIMB_ELECTRODES=['RA','LA','LL','RL'] as const;
export const ARTIFACTS=['none','motion','mains','poor-contact'] as const;
export type Artifact=typeof ARTIFACTS[number];
export type ElectrodeContext={chestCable:boolean;contacts:Record<Electrode,boolean>;disturbed:boolean};
const dependencies:Record<TwelveLead,readonly Electrode[]>={
  I:['RA','LA','RL'],II:['RA','LL','RL'],III:['LA','LL','RL'],
  aVR:LIMB_ELECTRODES,aVL:LIMB_ELECTRODES,aVF:LIMB_ELECTRODES,
  V1:[...LIMB_ELECTRODES,'V1'],V2:[...LIMB_ELECTRODES,'V2'],V3:[...LIMB_ELECTRODES,'V3'],
  V4:[...LIMB_ELECTRODES,'V4'],V5:[...LIMB_ELECTRODES,'V5'],V6:[...LIMB_ELECTRODES,'V6']
};

/** Own deterministic electrode-potential artifacts, not the manufacturer's
 * impedance detector, filter, response time or automatic lead-selection order. */
export class EcgElectrodes {
  artifacts=Object.fromEntries(ELECTRODES.map(e=>[e,'none'])) as Record<Electrode,Artifact>;
  recoveryUntil=Object.fromEntries(ELECTRODES.map(e=>[e,0])) as Record<Electrode,number>;
  seen=Object.fromEntries(ELECTRODES.map(e=>[e,false])) as Record<Electrode,boolean>;
  reset(){ELECTRODES.forEach(e=>{this.artifacts[e]='none';this.recoveryUntil[e]=0;this.seen[e]=false;});}
  connectivity(beforeCable:boolean,before:ElectrodeContext,cable:boolean,c:ElectrodeContext,at:number){
    for(const e of ELECTRODES){const connected=cable&&c.contacts[e]&&(!e.startsWith('V')||c.chestCable),was=beforeCable&&before.contacts[e]&&(!e.startsWith('V')||before.chestCable);
      if(connected){if(!was&&this.seen[e])this.recover([e],at);this.seen[e]=true;}}
  }
  recover(electrodes:readonly Electrode[],at:number){electrodes.forEach(e=>this.recoveryUntil[e]=at+1000);}
  setArtifacts(patch:Partial<Record<Electrode,Artifact>>,at:number){
    if(!patch||typeof patch!=='object'||Array.isArray(patch)||Object.entries(patch).some(([e,v])=>!ELECTRODES.includes(e as Electrode)||!ARTIFACTS.includes(v)))return false;
    for(const [key,value] of Object.entries(patch)){const e=key as Electrode;if(this.artifacts[e]!==value){this.artifacts[e]=value;this.recover([e],at);}}
    return true;
  }
  available(lead:TwelveLead,cable:boolean,c:ElectrodeContext){return !!dependencies[lead]&&cable&&(!lead.startsWith('V')||c.chestCable)&&dependencies[lead].every(e=>c.contacts[e]);}
  clean(lead:TwelveLead,cable:boolean,c:ElectrodeContext,at:number){return this.available(lead,cable,c)&&!c.disturbed&&dependencies[lead].every(e=>this.artifacts[e]==='none'&&at>=this.recoveryUntil[e]);}
  monitoringClean(cable:boolean,c:ElectrodeContext,at:number){return LIMB_ELECTRODES.every(e=>cable&&c.contacts[e]&&this.artifacts[e]==='none'&&at>=this.recoveryUntil[e])&&!c.disturbed;}
  noise(e:Electrode,at:number,c:ElectrodeContext){
    const t=at/1000,n=ELECTRODES.indexOf(e),kind=this.artifacts[e];let v=0;
    if(kind==='mains')v+=.16*Math.sin(2*Math.PI*50*t+n*.53);
    if(kind==='motion'||c.disturbed)v+=.24*Math.sin(2*Math.PI*.73*t+n*.61)+.12*Math.sin(2*Math.PI*3.17*t+n*.29);
    if(kind==='poor-contact')v+=.19*Math.sin(2*Math.PI*.31*t+n*.77)+.08*Math.sin(2*Math.PI*37*t+n*.43);
    const remaining=this.recoveryUntil[e]-at;if(remaining>0)v+=.3*remaining/1000*Math.sin(2*Math.PI*4.3*t+n*.41);
    return Math.round(v*1000)/1000;
  }
  offsets(at:number,c:ElectrodeContext){const noise=Object.fromEntries(ELECTRODES.map(e=>[e,this.noise(e,at,c)])) as Record<Electrode,number>;
    // Model imperfect common-mode rejection when the reference is disturbed.
    const reference=noise.RL;ELECTRODES.forEach((e,n)=>{if(e!=='RL')noise[e]+=reference*(.6+n*.07);});return noise;
  }
  limbSignal(limbs:Record<Lead,number>,noise:Record<Electrode,number>){return limbLeads(noise.RA,limbs.I+noise.LA,limbs.II+noise.LL);}
  autoLead(requested:Lead,cable:boolean,c:ElectrodeContext,pads:boolean):Lead|'DE'|null{
    // Preserve a physically available requested curve, including visible noise.
    // Remaining limb-lead priority is a documented choice of this trainer.
    for(const lead of [...new Set<Lead>([requested,'II','I','III'])])if(this.available(lead,cable,c))return lead;
    return pads?'DE':null;
  }
  snapshot(at:number,cable:boolean,c:ElectrodeContext,pads:boolean,padsDisturbed:boolean,requested:Lead){
    const full=this.monitoringClean(cable,c,at),leads=Object.fromEntries(Object.keys(dependencies).map(lead=>[lead,this.available(lead as TwelveLead,cable,c)]));
    return {profile:ECG_ELECTRODES_PROFILE,monitoringCable:cable,chestCable:c.chestCable,contacts:{...c.contacts},globalMotion:c.disturbed,artifacts:{...this.artifacts},recoveryUntil:{...this.recoveryUntil},seen:{...this.seen},available:leads,
      hfSource:full?'II':pads&&!padsDisturbed?'DE':null,pacerSensing:full,displaySource:this.autoLead(requested,cable,c,pads),pacerSource:this.autoLead('II',cable,c,pads),diagnosticClean:Object.keys(dependencies).every(lead=>this.clean(lead as TwelveLead,cable,c,at))};
  }
}
export type EcgElectrodeSnapshot=ReturnType<EcgElectrodes['snapshot']>;
