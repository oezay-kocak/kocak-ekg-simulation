import {vfSvm} from './model/vf-svm-model.ts';
/** Exact RBF SVC decision function; a margin, not a calibrated probability. */
export function vfSvmScore(features:number[]):number {
  if(features.length!==39||features.some(v=>!Number.isFinite(v)))throw Error('VF SVM feature schema mismatch');
  const x=vfSvm.indices.map((index,i)=>Math.max(-8,Math.min(8,(features[index]-vfSvm.center[i])/vfSvm.scale[i])));
  let score=vfSvm.intercept;
  for(let i=0;i<vfSvm.support.length;i++){
    const support=vfSvm.support[i];let squared=0;
    for(let j=0;j<x.length;j++)squared+=(x[j]-support[j])**2;
    score+=vfSvm.dual[i]*Math.exp(-vfSvm.gamma*squared);
  }
  return score;
}
