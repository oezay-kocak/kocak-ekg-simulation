import {afForest,afKind,afBaseScores,afThreshold} from './model/af-model.ts';
import {features,FEATURE_NAMES} from './features.ts';
export {afThreshold};
export function afProbability(f:number[]):number {
  if(f.length!==FEATURE_NAMES.length||f.some(v=>!Number.isFinite(v)))throw Error('AF feature schema mismatch');
  let value=afKind==='gradient'?afBaseScores[1]:0;
  const input=afKind==='forest'?f.map(Math.fround):f;
  for(const nodes of afForest){let node=nodes[0];while(node[0]>=0)node=nodes[input[node[0]]<=node[1]?node[2]:node[3]];value+=afKind==='gradient'?node[1]:node[2]/afForest.length;}
  return afKind==='gradient'?1/(1+Math.exp(-value)):value;
}
export function analyzeAf(input:ArrayLike<number>,rate:number):number|null {
  return input.length<rate*32?null:afProbability(features(input.length>rate*32?Array.from(input).slice(-rate*32):input,rate));
}
