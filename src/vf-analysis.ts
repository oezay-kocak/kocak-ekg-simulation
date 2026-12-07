import {vfKind,vfThreshold,vfFusion,vfBase,vfForest} from './model/vf-model.ts';
export {vfThreshold,vfFusion};
export function vfProbability(f:number[]):number {
  const input=vfKind==='forest'?f.map(Math.fround):f;
  let value=vfKind==='gradient'?vfBase:0;
  for(const nodes of vfForest){let node=nodes[0];while(node[0]>=0)node=nodes[input[node[0]]<=node[1]?node[2]:node[3]];value+=vfKind==='gradient'?node[1]:node[2]/vfForest.length;}
  return vfKind==='gradient'?1/(1+Math.exp(-value)):value;
}
