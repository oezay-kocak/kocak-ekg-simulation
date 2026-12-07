import {features} from './features-v3.ts';
import {vfForest} from './model/vf-temporal-model.ts';

/** Frozen source-balanced RF used only as additional temporal evidence. */
export function temporalVfProbability(f:number[]):number {
  const x=f.map(Math.fround);let p=0;
  for(const tree of vfForest){let node=tree[0];while(node[0]>=0)node=tree[x[node[0]]<=node[1]?node[2]:node[3]];p+=node[2]/vfForest.length;}
  return p;
}
/** Generic signal guard, independent of the source's ADC range or annotations. */
export function vfWaveformUsable(input:ArrayLike<number>,rate:number):boolean {
  if(!Number.isFinite(rate)||rate<=0||input.length<8*rate)return false;
  let min=Infinity,max=-Infinity,sum=0,sum2=0;
  for(let i=0;i<input.length;i++){const v=input[i];if(!Number.isFinite(v)||Math.abs(v)>20)return false;min=Math.min(min,v);max=Math.max(max,v);sum+=v;sum2+=v*v;}
  if(Math.sqrt(Math.max(0,sum2/input.length-(sum/input.length)**2))<.02)return false;
  const epsilon=Math.max(1e-8,(max-min)*1e-6);let run=0,plateau=0;
  for(let i=1;i<input.length;i++){
    const atEdge=Math.abs(input[i]-max)<=epsilon||Math.abs(input[i]-min)<=epsilon;
    if(atEdge&&Math.abs(input[i]-input[i-1])<=epsilon){run++;if(run>=Math.ceil(.08*rate))plateau++;}else run=0;
  }
  return plateau<input.length*.01;
}
export interface TemporalEvidence {scores:number[];periodicity:number[];usable:boolean[];available:boolean[];featureVectors:number[][]}
export function temporalVfEvidence(input:ArrayLike<number>,rate:number,offsets:readonly number[]):TemporalEvidence {
  const scores:number[]=[],periodicity:number[]=[],usable:boolean[]=[],available:boolean[]=[],featureVectors:number[][]=[];
  for(const offset of offsets){
    const end=Math.round(input.length-offset*rate),start=end-Math.round(8*rate),present=start>=0;
    available.push(present);
    if(!present){scores.push(0);periodicity.push(1);usable.push(false);featureVectors.push([]);continue;}
    const segment=Float32Array.from({length:end-start},(_,i)=>input[start+i]);
    const good=vfWaveformUsable(segment,rate);usable.push(good);
    const f=good?features(segment,rate):null;
    scores.push(f?temporalVfProbability(f):0);periodicity.push(f?f[18]:1);featureVectors.push(f??[]);
  }
  return {scores,periodicity,usable,available,featureVectors};
}
