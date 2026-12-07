export const MONITOR_DISPLAY_PROFILE='classic-2.3.2-ibd-sphb-display-v1';
/** Clinical hemoglobin (heme/monomer equivalent) conversion, not a sensor algorithm. */
export const SPHB_MMOL_PER_GDL=.6206;
export type SpHbUnit='g/dl'|'mmol/l';
export const PRESSURE_SCALES=['Auto','0 bis 30','0 bis 60','0 bis 120','0 bis 180','0 bis 300','-10 bis 10','-20 bis 20','-30 bis 30','-40 bis 40','-50 bis 50'] as const;
export type PressureScale=typeof PRESSURE_SCALES[number];
export type PressureRange={min:number;max:number;valid:boolean};
export type MonitorDisplayConfig={pressureSpeed:number;pressureScales:[PressureScale,PressureScale,PressureScale,PressureScale];sphbUnit:SpHbUnit};
export function defaultDisplayConfig():MonitorDisplayConfig{return {pressureSpeed:25,pressureScales:['Auto','Auto','Auto','Auto'],sphbUnit:'g/dl'};}
export function sphbDisplay(value:number|null|undefined,unit:SpHbUnit):number|null{return value===null||value===undefined||!Number.isFinite(value)?null:unit==='mmol/l'?value*SPHB_MMOL_PER_GDL:value;}
export function sphbCanonical(value:number,unit:SpHbUnit){return unit==='mmol/l'?value/SPHB_MMOL_PER_GDL:value;}
export function fixedPressureRange(scale:Exclude<PressureScale,'Auto'>):PressureRange{const [min,max]=scale.split(' bis ').map(Number);return {min,max,valid:true};}
/** Own auto policy: documented presets with headroom, signed fallback across the supported pressure domain. */
export function automaticPressureRange(low:number,high:number):PressureRange{
  if(!Number.isFinite(low)||!Number.isFinite(high)||low>high)return {min:0,max:30,valid:false};
  if(low>=0){const ceiling=high+Math.max(2,(high-low)*.1);return {min:0,max:[30,60,120,180,300].find(n=>n>=ceiling)??300,valid:true};}
  const extent=Math.max(Math.abs(low),Math.abs(high)),padded=extent+Math.max(1,extent*.1),limit=[10,20,30,40,50].find(n=>n>=padded);
  if(limit)return {min:-limit,max:limit,valid:true};
  return extent<=50?{min:-50,max:50,valid:true}:{min:-50,max:300,valid:true};
}
export function pressureProjection(value:number,range:PressureRange){return {fraction:(value-range.min)/(range.max-range.min),clipped:value<range.min||value>range.max,valid:range.valid&&Number.isFinite(value)&&range.max>range.min};}
export class MonitorDisplayController{
  config=defaultDisplayConfig();ranges:PressureRange[]=Array.from({length:4},()=>({min:0,max:30,valid:false}));
  private recent:{at:number;low:number;high:number}[][]=[[],[],[],[]];private candidate:({min:number;max:number;since:number}|null)[]=[null,null,null,null];private lastTick=-Infinity;
  setConfig(value:MonitorDisplayConfig){if(!value||!Number.isFinite(value.pressureSpeed)||![12.5,25,50].includes(value.pressureSpeed)||!['g/dl','mmol/l'].includes(value.sphbUnit)||!Array.isArray(value.pressureScales)||value.pressureScales.length!==4||value.pressureScales.some(v=>!PRESSURE_SCALES.includes(v)))return false;
    const old=this.config;this.config=structuredClone(value);this.config.pressureScales.forEach((s,i)=>{if(old.pressureScales[i]!==s){this.candidate[i]=null;this.ranges[i]={...this.ranges[i],valid:false};}});this.lastTick=-Infinity;return true;
  }
  update(at:number,channels:{valid:boolean;low:number;high:number}[]){if(at-this.lastTick<100)return;this.lastTick=at;
    for(let i=0;i<4;i++){const channel=channels[i];if(!channel?.valid||!Number.isFinite(channel.low)||!Number.isFinite(channel.high)||channel.low>channel.high){this.recent[i]=[];this.candidate[i]=null;this.ranges[i]={...this.ranges[i],valid:false};continue;}
      const recent=this.recent[i];recent.push({at,low:channel.low,high:channel.high});while(recent.length&&recent[0].at<at-2000)recent.shift();const selected=this.config.pressureScales[i];
      if(selected!=='Auto'){this.ranges[i]=fixedPressureRange(selected);this.candidate[i]=null;continue;}
      const target=automaticPressureRange(Math.min(...recent.map(v=>v.low)),Math.max(...recent.map(v=>v.high))),old=this.ranges[i];
      if(!old.valid||target.min<old.min||target.max>old.max){this.ranges[i]=target;this.candidate[i]=null;continue;}
      if(target.min===old.min&&target.max===old.max){this.candidate[i]=null;continue;}
      const candidate=this.candidate[i];if(!candidate||candidate.min!==target.min||candidate.max!==target.max)this.candidate[i]={min:target.min,max:target.max,since:at};
      else if(at-candidate.since>=5000){this.ranges[i]=target;this.candidate[i]=null;}
    }
  }
  snapshot(){return structuredClone({profile:MONITOR_DISPLAY_PROFILE,config:this.config,ranges:this.ranges,canonicalUnits:{SpHb:'g/dl',P1:'mmHg',P2:'mmHg',P3:'mmHg',P4:'mmHg'}});}
}
