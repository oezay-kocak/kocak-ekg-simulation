export const IBD_PROFILE='classic-2.3.2-sites-live-print-v1';
export const PRESSURE_SITES=['IBD','AP','VP','ICP'] as const;
export type PressureSite=typeof PRESSURE_SITES[number];
export const PRINT_SIGNALS=['I','II','III','aVR','aVL','aVF','DE','Pleth','CO2','P1','P2','P3','P4','CPR'] as const;
export type PrintSignal=typeof PRINT_SIGNALS[number];
export type IbdConfig={sites:[PressureSite,PressureSite,PressureSite,PressureSite];asScreen:boolean;signals:PrintSignal[];speed:number;autoStop:number};
export type StripChannel={signal:PrintSignal;site:PressureSite|null;units:string;min:number;max:number};
export type PressureStrip={schema:1;profile:string;id:string;epoch:string;startedAt:number;endedAt:number;reason:string;rate:100;speed:number;channels:StripChannel[];samples:(number|null)[][];source:'synthetic-training'};
export const defaultIbdConfig=():IbdConfig=>({sites:['IBD','IBD','IBD','IBD'],asScreen:true,signals:['P1'],speed:25,autoStop:0});
export function validIbdConfig(c:IbdConfig){return !!c&&Array.isArray(c.sites)&&c.sites.length===4&&c.sites.every(s=>PRESSURE_SITES.includes(s))&&typeof c.asScreen==='boolean'&&Array.isArray(c.signals)&&c.signals.length>0&&c.signals.length<=6&&new Set(c.signals).size===c.signals.length&&c.signals.every(s=>PRINT_SIGNALS.includes(s))&&[6.25,12.5,25,50].includes(c.speed)&&Number.isInteger(c.autoStop)&&(c.autoStop===0||c.autoStop>=10&&c.autoStop<=300&&c.autoStop%10===0);}
export class IbdController{
  config=defaultIbdConfig();records:PressureStrip[]=[];active:PressureStrip|null=null;private stopAt=Infinity;onRecord:(r:PressureStrip)=>void=()=>{};
  reset(){this.stop(this.active?.endedAt??0,'case-reset');this.config=defaultIbdConfig();this.records=[];this.active=null;this.stopAt=Infinity;}
  setConfig(c:IbdConfig){if(!validIbdConfig(c)||this.active&&JSON.stringify(c)!==JSON.stringify(this.config))return false;this.config=structuredClone(c);return true;}
  start(now:number,epoch:string,channels:StripChannel[]){if(this.active||!channels.length||channels.length>6||new Set(channels.map(c=>c.signal)).size!==channels.length)return false;this.active={schema:1,profile:IBD_PROFILE,id:`${epoch}-ibd-${this.records.length+1}`,epoch,startedAt:now,endedAt:now,reason:'running',rate:100,speed:this.config.speed,channels:structuredClone(channels),samples:[],source:'synthetic-training'};this.stopAt=now+(this.config.autoStop||600)*1000;return true;}
  feed(now:number,values:Partial<Record<PrintSignal,number>>){const r=this.active;if(!r)return;if(now>=this.stopAt){this.stop(now,this.config.autoStop?'auto':'buffer-limit');return;}if((now-r.startedAt)%10)return;r.samples.push(r.channels.map(c=>Number.isFinite(values[c.signal])?values[c.signal]!:null));r.endedAt=now+10;}
  stop(now:number,reason='manual'){const r=this.active;if(!r)return null;while(r.samples.length&&r.startedAt+r.samples.length*10>now)r.samples.pop();r.endedAt=r.startedAt+r.samples.length*10;r.reason=reason;this.active=null;this.stopAt=Infinity;if(!r.samples.length)return null;this.records.push(r);this.onRecord(structuredClone(r));return r;}
  snapshot(){return structuredClone({profile:IBD_PROFILE,config:this.config,active:this.active,records:this.records});}
}
/** Mean of the generated waveform over one observed pulse period; never a proprietary MAP algorithm. */
export function pressureMean(buffer:Float32Array,now:number,index:number,pulse:number){const count=Math.min(16000,Math.max(1,Math.round(pulse>0?30000/pulse:500))),end=Math.floor(now/2);let total=0;for(let n=1;n<=count;n++){const v=buffer[((end-n+16000)%16000)*4+index];if(!Number.isFinite(v))return null;total+=v;}return total/count;}
