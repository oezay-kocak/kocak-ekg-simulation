import {TREND_PROFILE,TREND_KEYS,TREND_SPANS,defaultTrendConfig,validTrendConfig,validTrendRecord,trendDigest,trendWindow,trendRows,type TrendConfig,type TrendRecord,type TrendSample,type TrendKey,type TrendJob} from '../electron/trend-print.mjs';
import type {TrendRow,MonitoringController} from './monitoring.ts';
export {TREND_PROFILE};
export type TrendHeader=Omit<TrendRecord,'samples'>&{sampleCount:number};
export type TrendBlock={id:string;missionId:string;index:number;samples:TrendSample[];digest:string};
const round=(v:number|null)=>v===null?null:Math.round(v*1e6)/1e6;
export class TrendController{
 config=defaultTrendConfig();records:TrendRecord[]=[];view={open:false,table:false,from:null as number|null,offset:0};revision=0;
 onStore:(header:TrendHeader,blocks:TrendBlock[])=>void|Promise<void>=()=>{};
 private lastStored=-1;private cache:{key:string;rows:ReturnType<typeof trendRows>}|null=null;
 get current(){const r=this.records.at(-1);return r?.status==='active'?r:null;}
 get last(){return this.records.at(-1)??null;}
 reset(){this.finish();this.records=[];this.view={open:false,table:false,from:null,offset:0};this.lastStored=-1;this.cache=null;this.revision++;}
 start(mission:{id:string;epoch:string;startedAt:number},units:TrendRecord['units']){this.finish();this.records.push({schema:1,profile:TREND_PROFILE,id:mission.id,number:mission.id.replace(/[^0-9]/g,'').slice(0,14),epoch:mission.epoch,startedAt:mission.startedAt,endMs:mission.startedAt,status:'active',source:'seconds',units:{...units},samples:[]});this.lastStored=-1;this.view={open:false,table:false,from:null,offset:0};this.flush();this.revision++;}
 setConfig(value:TrendConfig){if(!validTrendConfig(value))return false;this.config=structuredClone(value);this.cache=null;this.revision++;return true;}
 due(at:number){const r=this.current;return !!r&&at>=r.endMs+1000;}
 feed(at:number,input:Omit<TrendSample,'at'>,units:TrendRecord['units']){const r=this.current;if(!r||at!==r.endMs+1000)return false;if(r.samples.length>=86400){this.finish();return false;}
  const values=input.values.map(round),pressures=input.pressures.map(p=>p?{...p,sys:round(p.sys)!,dia:round(p.dia)!,mean:round(p.mean)!}:null);
  r.samples.push({at,values,quality:[...input.quality],alarmed:[...input.alarmed],pressures});r.endMs=at;r.units={...units};this.cache=null;this.revision++;
  if(r.samples.length%5===0)this.flush();return true;
 }
 flush(){const r=this.last;if(!r)return;const {samples,...base}=r,header:TrendHeader={...structuredClone(base),sampleCount:samples.length};if(!samples.length){this.onStore(header,[]);return;}
  const blocks:TrendBlock[]=[];const last=Math.floor((samples.length-1)/60),first=Math.max(0,this.lastStored);for(let index=first;index<=last;index++){const part=structuredClone(samples.slice(index*60,(index+1)*60));blocks.push({id:r.id+':'+index,missionId:r.id,index,samples:part,digest:trendDigest(part)});}const stored=this.onStore(header,blocks),ack=()=>{if(this.last===r)this.lastStored=Math.max(this.lastStored,last);};if(stored&&typeof stored.then==='function')void stored.then(ack,()=>{});else ack();
 }
 finish(){const r=this.current;if(r){r.status='complete';this.flush();this.cache=null;this.revision++;}this.view.open=false;}
 page(direction:number){const r=this.last;if(!r)return;const w=trendWindow(r,this.config.span,this.view.from),next=w.startMs+Math.sign(direction)*(w.endMs-w.startMs);this.view.from=next>=r.endMs?null:Math.max(r.startedAt,next);this.view.offset=0;this.cache=null;}
 scroll(direction:number){this.view.offset=Math.max(0,Math.min(Math.max(0,this.rows().length-8),this.view.offset+Math.sign(direction)));}
 rows(){const r=this.last;if(!r)return [];const w=trendWindow(r,this.config.span,this.view.from),key=JSON.stringify([this.revision,r.endMs,this.config.signals,w]);if(this.cache?.key===key)return this.cache.rows;const rows=trendRows(r,this.config.signals,w.startMs,Math.min(w.endMs,r.endMs),1,60);this.cache={key,rows};return rows;}
 snapshot(){return structuredClone({profile:TREND_PROFILE,config:this.config,view:this.view,records:this.records});}
}
export function resolveTrendScreen(config:TrendConfig,fields:readonly TrendKey[]|null){const copy=structuredClone(config);if(copy.asScreen&&fields){copy.asScreen=false;copy.printSignals=[...new Set(fields)];}if(!validTrendConfig(copy))throw Error('Ungueltige Trendparameter');return copy;}
export function createTrendJob(record:TrendRecord,config:TrendConfig,kind:TrendJob['kind'],createdIso:string,zone:TrendJob['zone'],from:number|null=null):TrendJob{
 if(!validTrendRecord(record)||!validTrendConfig(config))throw Error('Trenddaten beschädigt');const copy=structuredClone(record),cfg=structuredClone(config);if(copy.source==='legacy-minutes')cfg.meanSeconds=60;
 const w=trendWindow(copy,cfg.span,from),end=kind==='page'?copy.endMs:w.endMs,start=kind==='page'?Math.max(copy.startedAt,end-60000):w.startMs;
 if(copy.source==='seconds'){const origin=copy.startedAt,first=Math.max(0,Math.floor((start-origin)/1000)),last=Math.min(copy.samples.length,Math.ceil((end-origin)/1000));copy.missionStartedAt=copy.missionStartedAt??origin;copy.samples=copy.samples.slice(first,last);copy.startedAt=origin+first*1000;copy.endMs=copy.startedAt+copy.samples.length*1000;}
 return {schema:1,profile:TREND_PROFILE,source:'synthetic-training',id:copy.id+'-'+kind+'-'+createdIso,kind,createdIso,record:copy,config:cfg,keys:[...(cfg.asScreen?cfg.signals:cfg.printSignals)],startMs:start,endMs:end>start?end:start+1000,zone:{...zone}};
}
/** Actual old minute rows are retained as minute observations, without upsampling. */
export function legacyTrendRecord(mission:{id:string;epoch:string;startedAt:number;endMs:number},monitoring:ReturnType<MonitoringController['snapshot']>&{display?:{config:{sphbUnit:'g/dl'|'mmol/l'}}}):TrendRecord{
 const rows=monitoring.trends,samples:TrendSample[]=rows.filter(r=>r.at>mission.startedAt&&r.at<=mission.endMs).map((r:TrendRow)=>{const pressures:TrendSample['pressures']=[r.nibp&&r.nibp.time>r.at-60000&&r.nibp.time<=r.at?{sys:r.nibp.systolic,dia:r.nibp.diastolic,mean:(r.nibp.systolic+2*r.nibp.diastolic)/3,at:r.nibp.time}:null,null,null,null,null];const values=TREND_KEYS.map(k=>k==='NIBD'?pressures[0]?.mean??null:r.values[k as TrendKey]??null);return {at:r.at,values,quality:values.map(v=>v===null?1:0),alarmed:[...r.alarmed],pressures};});
 return {schema:1,profile:TREND_PROFILE,id:mission.id,number:mission.id.replace(/[^0-9]/g,'').slice(0,14),epoch:mission.epoch,startedAt:mission.startedAt,endMs:mission.endMs,status:'complete',source:'legacy-minutes',units:{co2:monitoring.config.co2Unit,sphb:monitoring.display?.config.sphbUnit??'g/dl'},samples};
}
