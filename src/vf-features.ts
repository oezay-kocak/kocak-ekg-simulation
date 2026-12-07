/** Additional scale-normalized waveform features. No diagnoses or dataset metadata. */
export const VF_FEATURE_NAMES=['vfSampleEntropy','vfPermutationEntropy','vfCentralMass','vfDerivativeKurtosis','vfLagCorrelation','vfPeakLag','vfQuarterShapeVariation','vfTurnRate','vfSlopeVariation','vfLowAmplitudeRun','vfMobility','vfComplexity'] as const;
const mean=(a:ArrayLike<number>)=>{let s=0;for(let i=0;i<a.length;i++)s+=a[i];return s/Math.max(1,a.length);};
export function vfFeatures(input:ArrayLike<number>,sampleRate:number):number[]{
 // Low-pass before downsampling to62.5Hz; every operation uses only this window.
 const fs=62.5,n=Math.floor(input.length*fs/sampleRate),low=new Float64Array(input.length);
 const alpha=1-Math.exp(-2*Math.PI*20/sampleRate);let l=input[0]??0;
 for(let i=0;i<input.length;i++){l+=alpha*(input[i]-l);low[i]=l;}
 const x=new Float64Array(n);let baseline=low[0]??0;
 for(let i=0;i<n;i++){const at=i*sampleRate/fs,j=Math.floor(at),f=at-j,v=low[j]*(1-f)+low[Math.min(j+1,low.length-1)]*f;baseline+=(1-Math.exp(-2*Math.PI*1/fs))*(v-baseline);x[i]=v-baseline;}
 const avg=mean(x);let variance=0;for(let i=0;i<n;i++){x[i]-=avg;variance+=x[i]**2;}const sd=Math.sqrt(variance/Math.max(n,1))||1;
 for(let i=0;i<n;i++)x[i]/=sd;
 // Sample entropy m=2, tolerance0.2 SD, no self matches, equal template support.
 // Limit to first8s so AF's32s feature call does not add quadratic work.
 const limit=Math.min(n,500)-2;let m2=0,m3=0;
 for(let i=0;i<limit;i++)for(let j=i+1;j<limit;j++)if(Math.abs(x[i]-x[j])<=.2&&Math.abs(x[i+1]-x[j+1])<=.2){m2++;if(Math.abs(x[i+2]-x[j+2])<=.2)m3++;}
 const sampleEntropy=-Math.log((m3+1)/(m2+1));
 const patterns=new Array(6).fill(0),permutations=['012','021','102','120','201','210'];
 const d=new Float64Array(Math.max(0,n-1)),dd=new Float64Array(Math.max(0,n-2));let central=0,run=0,maxRun=0,turns=0;
 for(let i=0;i<n;i++){
  if(Math.abs(x[i])<.25){central++;run++;maxRun=Math.max(maxRun,run);}else run=0;
  if(i){d[i-1]=x[i]-x[i-1];if(i>1){dd[i-2]=d[i-1]-d[i-2];if(d[i-1]*d[i-2]<0)turns++;}}
  if(i+4<n){const values=[x[i],x[i+2],x[i+4]],order=[0,1,2].sort((a,b)=>values[a]-values[b]||a-b).join('');patterns[permutations.indexOf(order)]++;}
 }
 let permutationEntropy=0;const total=patterns.reduce((s,v)=>s+v,0)||1;for(const count of patterns){const p=count/total;if(p)permutationEntropy-=p*Math.log(p)/Math.log(6);}
 const d2=mean(Float64Array.from(d,v=>v*v)),d4=mean(Float64Array.from(d,v=>v**4)),dd2=mean(Float64Array.from(dd,v=>v*v));
 let correlation=-1,peakLag=0;
 for(let lag=8;lag<=Math.min(100,n/2);lag++){let dot=0,a=0,b=0;for(let i=lag;i<n;i++){dot+=x[i]*x[i-lag];a+=x[i]**2;b+=x[i-lag]**2;}const c=dot/Math.sqrt(a*b||1);if(c>correlation){correlation=c;peakLag=lag/fs;}}
 const quarterKurtosis=[0,1,2,3].map(q=>{const a=x.subarray(Math.floor(q*n/4),Math.floor((q+1)*n/4)),v=mean(Float64Array.from(a,v=>v*v));return mean(Float64Array.from(a,v=>v**4))/(v*v||1);});
 const slopeMean=mean(Float64Array.from(d,Math.abs));
 return [sampleEntropy,permutationEntropy,central/Math.max(1,n),d4/(d2*d2||1),correlation,peakLag,Math.max(...quarterKurtosis)-Math.min(...quarterKurtosis),turns/Math.max(1,n),Math.sqrt(Math.max(0,d2-slopeMean*slopeMean))/(slopeMean||1),maxRun/fs,Math.sqrt(d2),d2?Math.sqrt(dd2/d2)/Math.sqrt(d2):0];
}
