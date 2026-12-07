export const MONITOR_SPECIALS_PROFILE='classic-2.3.2-monitor-specials-training-v1';
export const AUTO_SIGNALS=['II','Pleth','CO2','P1','P2','P3','P4'] as const;
export type AutoSignal=typeof AUTO_SIGNALS[number];
export type SpecialConfig={pulseEnabled:boolean;pulseVolume:number;pulseTone:number;qrsTone:number;autoEcg:boolean;autoPleth:boolean;autoCo2:boolean;autoPressure:[boolean,boolean,boolean,boolean]};
export function defaultSpecialConfig():SpecialConfig{return {pulseEnabled:false,pulseVolume:4,pulseTone:2,qrsTone:2,autoEcg:false,autoPleth:false,autoCo2:false,autoPressure:[false,false,false,false]};}
export type HeartTone={at:number;source:'qrs'|'pulse';frequency:number;duration:number;volume:number;variant:number;revision:number};
/** Four distinguishable synthesized teaching timbres, not recorded manufacturer sounds. */
export function heartTonePattern(variant:number,saturation:number|null){const base=[620,750,880,1000][variant-1]??750;return {frequency:saturation===null?base:base*Math.pow(2,(Math.max(0,Math.min(100,saturation))-100)/100),duration:[.07,.08,.09,.06][variant-1]??.08};}
export class MonitorSpecials{
  config=defaultSpecialConfig();revision=0;pending:AutoSignal[]=[];
  stats={qrs:0,pulse:0};lastTone:HeartTone|null=null;
  journal:{at:number;signal:AutoSignal;action:'added'|'waiting'}[]=[];
  private ready=new Set<AutoSignal>();private next:number|null=null;private source:'qrs'|'pulse'|null=null;private rate=0;private eventAt:number|null=null;
  setConfig(value:SpecialConfig){if(!value||typeof value!=='object')return false;const c=structuredClone(value);if(['pulseEnabled','autoEcg','autoPleth','autoCo2'].some(k=>typeof c[k as keyof SpecialConfig]!=='boolean')||!Number.isInteger(c.pulseVolume)||c.pulseVolume<3||c.pulseVolume>10||![1,2,3,4].includes(c.pulseTone)||![1,2,3,4].includes(c.qrsTone)||!Array.isArray(c.autoPressure)||c.autoPressure.length!==4||c.autoPressure.some(v=>typeof v!=='boolean'))return false;this.config=c;this.revision++;return true;}
  reset(config=defaultSpecialConfig()){this.config=structuredClone(config);this.revision=0;this.pending=[];this.stats={qrs:0,pulse:0};this.lastTone=null;this.ready.clear();this.journal=[];this.silence();}
  silence(){this.source=null;this.next=null;this.rate=0;this.eventAt=null;}
  autoCurves(at:number,available:Record<AutoSignal,boolean>,curves:string[],selectedLead:string,canChange:boolean){
    const c=this.config,enabled:Record<AutoSignal,boolean>={II:c.autoEcg,Pleth:c.autoPleth,CO2:c.autoCo2,P1:c.autoPressure[0],P2:c.autoPressure[1],P3:c.autoPressure[2],P4:c.autoPressure[3]};
    for(const signal of AUTO_SIGNALS){const on=enabled[signal]&&available[signal];if(!on){this.ready.delete(signal);this.pending=this.pending.filter(s=>s!==signal);continue;}if(!this.ready.has(signal)){this.ready.add(signal);if(!this.pending.includes(signal))this.pending.push(signal);}}
    const result=[...curves];if(canChange)for(const signal of [...this.pending]){
      const exists=result.includes(signal)||signal==='II'&&selectedLead==='II'&&result.includes('EKG');
      if(exists){this.pending=this.pending.filter(s=>s!==signal);continue;}
      if(result.length<6){result.push(signal);this.pending=this.pending.filter(s=>s!==signal);this.record(at,signal,'added');}
      else if(!this.journal.some(j=>j.signal===signal&&j.action==='waiting'&&j.at>=at-100)){
        const last=this.journal.filter(j=>j.signal===signal).at(-1);if(last?.action!=='waiting')this.record(at,signal,'waiting');
      }
    }
    return result;
  }
  private record(at:number,signal:AutoSignal,action:'added'|'waiting'){this.journal.push({at,signal,action});if(this.journal.length>256)this.journal.shift();}
  tone(at:number,source:'qrs'|'pulse'|null,rate:number,saturation:number|null,volume:number,beatAt?:number|null):HeartTone|null{
    if(!source||!Number.isFinite(rate)||rate<=0){this.silence();return null;}
    if(beatAt!==undefined){
      if(source!==this.source){this.eventAt=null;this.source=source;}
      if(beatAt===null||beatAt>at||at-beatAt>2.01||beatAt===this.eventAt)return null;
      this.eventAt=beatAt;
      const variant=source==='pulse'?this.config.pulseTone:this.config.qrsTone,tone={at,source,...heartTonePattern(variant,saturation),volume,variant,revision:this.revision};this.stats[source]++;this.lastTone=tone;return tone;
    }
    if(source!==this.source){this.source=source;this.rate=rate;this.next=at;}
    else if(rate!==this.rate){this.rate=rate;this.next=at+60000/rate;}
    if(this.next===null||at+1e-8<this.next)return null;this.next+=60000/rate;
    const variant=source==='pulse'?this.config.pulseTone:this.config.qrsTone,tone={at,source,...heartTonePattern(variant,saturation),volume,variant,revision:this.revision};this.stats[source]++;this.lastTone=tone;return tone;
  }
  snapshot(){return structuredClone({profile:MONITOR_SPECIALS_PROFILE,config:this.config,pending:this.pending,stats:this.stats,lastTone:this.lastTone,journal:this.journal});}
}
