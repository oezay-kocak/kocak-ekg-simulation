export const LONG_TERM={id:'classic-2.3.2-long-term-training-v1',rate:500,chunkFrames:500,cacheChunks:180,rowMm:160,zooms:[6.25,12.5,25,50]} as const;
export type LongTermSource='II'|'DE'|'gap';
export type LongTermGap='boot'|'no-signal'|'storage-missing'|'storage-full'|'storage-error';
export type StorageState='ready'|'missing'|'full'|'error';
export type ChunkInfo={index:number;startMs:number;endMs:number;count:number;source:LongTermSource;reason?:LongTermGap;digest:string};
export type LongTermChunk=ChunkInfo&{id:string;missionId:string;uv:Int32Array|null};
export type LongTermRecord={schema:1;id:string;profile:string;epoch:string;startedAt:number;endMs:number;status:'active'|'complete';endedBy:string|null;rate:500;units:'uV';storedFrames:number;gapFrames:number;chunks:ChunkInfo[]};
export type LongTermHeader=Omit<LongTermRecord,'chunks'>;
export type LongTermWindow={startMs:number;endMs:number;values:Float64Array;sources:Uint8Array;loaded:boolean};
// FNV-1a over explicit signed microvolt bytes; an integrity check, not a cryptographic signature.
export function longTermDigest(source:LongTermSource,reason:LongTermGap|undefined,uv:Int32Array|null,count:number,startMs=0,index=0){let hash=2166136261;const byte=(n:number)=>{hash=Math.imul(hash^(n&255),16777619)>>>0;};for(const c of source+(reason??'')+'/'+startMs+'/'+index)byte(c.charCodeAt(0));for(let s=0;s<4;s++)byte(count>>>(s*8));if(uv)for(const value of uv)for(let s=0;s<4;s++)byte(value>>>(s*8));return hash.toString(16).padStart(8,'0');}
export function validateLongTermChunk(c:LongTermChunk){return Number.isInteger(c.index)&&c.index>=0&&Number.isInteger(c.startMs)&&c.startMs>=0&&Number.isInteger(c.count)&&c.count>0&&c.count<=500&&c.endMs-c.startMs===c.count*2&&['II','DE','gap'].includes(c.source)&&(c.source==='gap'?c.uv===null:c.uv instanceof Int32Array&&c.uv.length===c.count)&&c.digest===longTermDigest(c.source,c.reason,c.uv,c.count,c.startMs,c.index);}
export function buildLongTermWindow(record:LongTermRecord,chunks:Map<number,LongTermChunk>,startMs:number,endMs:number):LongTermWindow{
  const count=Math.max(0,Math.ceil((endMs-startMs)/2)),values=new Float64Array(count).fill(NaN),sources=new Uint8Array(count);let loaded=true;
  for(const info of record.chunks){if(info.endMs<=startMs||info.startMs>=endMs)continue;if(info.source==='gap')continue;const chunk=chunks.get(info.index);if(!chunk?.uv){loaded=false;continue;}
    const begin=Math.max(0,Math.ceil((startMs-info.startMs)/2)),end=Math.min(info.count,Math.ceil((endMs-info.startMs)/2));for(let n=begin;n<end;n++){const dest=Math.round((info.startMs+n*2-startMs)/2);if(dest>=0&&dest<count){values[dest]=chunk.uv[n]/1000;sources[dest]=info.source==='DE'?2:1;}}
  }
  return {startMs,endMs,values,sources,loaded};
}
export class LongTermController {
  records:LongTermRecord[]=[];storage:StorageState='ready';
  view={open:false,timeline:true,zoom:25 as number,cursorMs:0,follow:true};
  onStore:(chunk:LongTermChunk|null,record:LongTermHeader)=>void=()=>{};
  private header(r:LongTermRecord):LongTermHeader{const {chunks,...header}=r;return header;}
  private pending:number[]=[];private pendingInfo:{startMs:number;source:LongTermSource;reason?:LongTermGap}|null=null;
  private recent=new Map<number,LongTermChunk>();private historical=new Map<number,LongTermChunk>();private revision=0;private windowCache:{key:string;window:LongTermWindow}|null=null;
  get current(){const r=this.records.at(-1);return r?.status==='active'?r:null;}
  get last(){return this.records.at(-1)??null;}
  get storageMessage(){return this.storage==='missing'?'CF-Karte fehlt':this.storage==='full'?'CF-Karte voll':this.storage==='error'?'CF-Kartenfehler':'';}
  start(at:number,epoch:string){if(this.current)this.finish('new-mission');const record:LongTermRecord={schema:1,id:`${epoch}-LZ-${this.records.length+1}`,profile:LONG_TERM.id,epoch,startedAt:at,endMs:at,status:'active',endedBy:null,rate:500,units:'uV',storedFrames:0,gapFrames:0,chunks:[]};this.records.push(record);this.pending=[];this.pendingInfo=null;this.recent.clear();this.historical.clear();this.view.open=false;this.revision++;this.onStore(null,this.header(record));}
  reset(){if(this.current)this.finish('case-reset');this.records=[];this.storage='ready';this.pending=[];this.pendingInfo=null;this.recent.clear();this.historical.clear();this.view={open:false,timeline:true,zoom:25,cursorMs:0,follow:true};this.windowCache=null;this.revision++;}
  setStorage(value:StorageState){if(!['ready','missing','full','error'].includes(value))return false;this.storage=value;return true;}
  feed(at:number,operating:boolean,ii:number,de:number){const record=this.current;if(!record)return;if(at!==record.endMs)throw Error('Non-contiguous LZ-EKG sample clock');
    let source:LongTermSource='gap',reason:LongTermGap|undefined;
    if(this.storage!=='ready')reason=`storage-${this.storage}` as LongTermGap;else if(!operating)reason='boot';else if(Number.isFinite(de))source='DE';else if(Number.isFinite(ii))source='II';else reason='no-signal';
    if(this.pendingInfo&&(source!==this.pendingInfo.source||reason!==this.pendingInfo.reason))this.flush();
    if(!this.pendingInfo)this.pendingInfo={startMs:at,source,...(reason?{reason}:{})};
    this.pending.push(source==='gap'?0:Math.round((source==='DE'?de:ii)*1000)||0);record.endMs=at+2;if(source==='gap')record.gapFrames++;else record.storedFrames++;
    if(this.pending.length>=LONG_TERM.chunkFrames)this.flush();
  }
  private head():LongTermChunk|null{const r=this.current,p=this.pendingInfo;if(!r||!p||!this.pending.length)return null;const uv=p.source==='gap'?null:Int32Array.from(this.pending),count=this.pending.length,index=r.chunks.length;return {id:`${r.id}:${index}`,missionId:r.id,index,startMs:p.startMs,endMs:p.startMs+count*2,count,source:p.source,...(p.reason?{reason:p.reason}:{}),digest:longTermDigest(p.source,p.reason,uv,count,p.startMs,index),uv};}
  flush(){const r=this.current,chunk=this.head();if(!r||!chunk)return;const {uv,id,missionId,...info}=chunk;r.chunks.push(info);this.recent.set(chunk.index,chunk);while(this.recent.size>LONG_TERM.cacheChunks)this.recent.delete(this.recent.keys().next().value!);this.pending=[];this.pendingInfo=null;this.revision++;this.onStore(structuredClone(chunk),this.header(r));}
  finish(reason='power-off'){const r=this.current;if(!r)return;this.flush();r.status='complete';r.endedBy=reason;this.view.open=false;this.revision++;this.onStore(null,this.header(r));}
  snapshot(record=this.last){if(!record)return null;const copy=structuredClone(record);if(record===this.current){const head=this.head();if(head){const {uv,id,missionId,...info}=head;copy.chunks.push(info);}}return copy;}
  snapshots(){return this.records.map(r=>this.snapshot(r)!);}
  open(){if(!this.current||this.storage!=='ready')return false;this.view={open:true,timeline:true,zoom:25,cursorMs:this.current.startedAt,follow:true};return true;}
  close(){this.view.open=false;}
  get spanMs(){return Math.ceil(4*LONG_TERM.rowMm/this.view.zoom*1000/2)*2;}
  get startMs(){const r=this.current??this.last;if(!r)return 0;const max=Math.max(r.startedAt,Math.floor(r.endMs/1000)*1000-this.spanMs);return this.view.follow?max:Math.max(r.startedAt,Math.min(max,this.view.cursorMs));}
  rotate(direction:number){if(!this.view.open||!this.view.timeline||!Number.isFinite(direction)||!direction)return;const r=this.current??this.last;if(!r)return;const max=Math.max(r.startedAt,Math.floor(r.endMs/1000)*1000-this.spanMs);this.view.cursorMs=Math.max(r.startedAt,Math.min(max,this.startMs+Math.sign(direction)*1000));this.view.follow=this.view.cursorMs===max;}
  zoom(direction:number){const i=LONG_TERM.zooms.indexOf(this.view.zoom as typeof LONG_TERM.zooms[number]),n=Math.max(0,Math.min(LONG_TERM.zooms.length-1,i+Math.sign(direction)));if(Number.isFinite(n))this.view.zoom=LONG_TERM.zooms[n];}
  toggleTimeline(){this.view.timeline=!this.view.timeline;}
  hydrate(chunks:LongTermChunk[]){const r=this.current??this.last;if(!r)return;this.historical=new Map(chunks.filter(c=>c.missionId===r.id).map(c=>[c.index,c]));this.revision++;this.windowCache=null;}
  getWindow(){const r=this.last;if(!r)return {startMs:0,endMs:0,values:new Float64Array(),sources:new Uint8Array(),loaded:true};const startMs=this.startMs,endMs=startMs+this.spanMs,key=`${r.id}/${startMs}/${this.view.zoom}/${this.revision}/${Math.floor(r.endMs/200)}`;if(this.windowCache?.key===key)return this.windowCache.window;
    const chunks=new Map([...this.historical,...this.recent]),head=this.head();let info:LongTermRecord=r;if(head){chunks.set(head.index,head);const {uv,id,missionId,...summary}=head;info={...r,chunks:[...r.chunks,summary]};}const window=buildLongTermWindow(info,chunks,startMs,endMs);this.windowCache={key,window};return window;
  }
  get cachedChunks(){return this.recent.size+this.historical.size;}
}
