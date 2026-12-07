import {features as legacyFeatures, FEATURE_NAMES as LEGACY_NAMES} from './features-v2.ts';

export const FEATURE_NAMES=[...LEGACY_NAMES,'robustRate','robustRrCV','robustRrMad','robustRmssd','robustPnn50','rrEntropy','rrLagCorrelation','rrTurning','qrsCount','templateCorrelation','interbeatBaseline','phaseOccupancy','spectralConcentration','spectralCentroid','spectralFlatness','vfActivity','amplitudeStationarity','normalizedSlope','robustWidth'] as const;
const mean=(a:number[])=>a.reduce((s,v)=>s+v,0)/Math.max(1,a.length);
const median=(a:number[])=>{const s=[...a].sort((a,b)=>a-b);return s.length?s[Math.floor(s.length/2)]:0;};
function biquad(input:Float64Array,fs:number,cutoff:number,high=false) {
  const w=2*Math.PI*cutoff/fs,co=Math.cos(w),alpha=Math.sin(w)/Math.SQRT2,a0=1+alpha;
  const b0=(1+(high?co:-co))/2/a0,b1=(high?-(1+co):1-co)/a0,b2=b0,a1=-2*co/a0,a2=(1-alpha)/a0;
  let x1=0,x2=0,y1=0,y2=0;const out=new Float64Array(input.length);
  for(let i=0;i<input.length;i++){const x=input[i],y=b0*x+b1*x1+b2*x2-a1*y1-a2*y2;out[i]=y;x2=x1;x1=x;y2=y1;y1=y;}
  return out;
}
// No samples later than the current window end are used, including in this reverse pass.
function bandpass(x:Float64Array,fs:number) {
  let y=biquad(biquad(x,fs,5,true),fs,20);y.reverse();y=biquad(biquad(y,fs,5,true),fs,20);y.reverse();return y;
}
export function features(input:ArrayLike<number>,sampleRate:number):number[] {
  const old=legacyFeatures(input,sampleRate),fs=125,n=Math.floor(input.length*fs/sampleRate);
  const x=new Float64Array(n);let baseline=input[0]||0;
  for(let i=0;i<n;i++){const at=i*sampleRate/fs,j=Math.floor(at),f=at-j,v=input[j]*(1-f)+input[Math.min(j+1,input.length-1)]*f;baseline+=(1-Math.exp(-2*Math.PI*.7/fs))*(v-baseline);x[i]=v-baseline;}
  const filtered=bandpass(x,fs),energy=new Float64Array(n),span=10;
  const e=Float64Array.from(filtered,(v,i)=>i?(v-filtered[i-1])**2:0);let sum=0;
  for(let i=0;i<n;i++){sum+=e[i];if(i>=span)sum-=e[i-span];energy[i]=sum/span;}
  const sorted=Array.from(energy).sort((a,b)=>a-b),threshold=sorted[Math.floor(n*.5)]+.18*(sorted[Math.floor(n*.98)]-sorted[Math.floor(n*.5)]);
  const candidates:number[]=[];
  for(let i=15;i<n-15;i++)if(energy[i]>threshold&&energy[i]>=energy[i-1]&&energy[i]>energy[i+1])candidates.push(i);
  const selected:number[]=[];
  for(const at of candidates){const previous=selected[selected.length-1];if(previous===undefined||at-previous>.25*fs)selected.push(at);else if(energy[at]>energy[previous])selected[selected.length-1]=at;}
  const peaks=selected.map(at=>{let best=at,amp=0;for(let i=Math.max(0,at-15);i<Math.min(n,at+4);i++)if(Math.abs(filtered[i])>amp){best=i;amp=Math.abs(filtered[i]);}return best;});
  const rr=peaks.slice(1).map((p,i)=>(p-peaks[i])/fs).filter(v=>v>.2&&v<3),avg=mean(rr),med=median(rr),diff=rr.slice(1).map((v,i)=>v-rr[i]);
  const rrCV=avg?Math.sqrt(mean(rr.map(v=>(v-avg)**2)))/avg:0;
  const histogram=new Array(10).fill(0);for(const v of diff){const bin=Math.max(0,Math.min(9,Math.floor((v/Math.max(med,.2)+.5)*10)));histogram[bin]++;}
  let entropy=0;for(const count of histogram){const p=count/Math.max(1,diff.length);if(p)entropy-=p*Math.log(p)/Math.log(10);}
  const centered=rr.map(v=>v-avg);let lag=0,den=0;for(let i=1;i<centered.length;i++){lag+=centered[i]*centered[i-1];den+=centered[i-1]**2;}
  const turning=diff.slice(1).filter((v,i)=>v*diff[i]<0).length/Math.max(1,diff.length-1);
  const templates:number[][]=[],widths:number[]=[];
  for(const peak of peaks){
    if(peak<12||peak+25>=n)continue;
    const t=Array.from(filtered.slice(peak-12,peak+26));const norm=Math.sqrt(t.reduce((s,v)=>s+v*v,0))||1;templates.push(t.map(v=>v/norm));
    const amp=Math.abs(filtered[peak]);let left=peak,right=peak;while(left>0&&peak-left<20&&Math.abs(filtered[left])>.3*amp)left--;while(right<n-1&&right-peak<20&&Math.abs(filtered[right])>.3*amp)right++;widths.push((right-left)/fs);
  }
  const correlations:number[]=[];
  for(let i=1;i<templates.length;i++)correlations.push(Math.abs(templates[i].reduce((s,v,j)=>s+v*templates[i-1][j],0)));
  const rms=Math.sqrt(mean(Array.from(x,v=>v*v)))||1e-9;
  let quiet=0,slope=0;for(let i=1;i<n;i++){if(Math.abs(x[i])<.2*rms)quiet++;slope+=Math.abs(x[i]-x[i-1]);}
  const occupancy=new Set<number>();const max=Math.max(...Array.from(x,Math.abs))||1;
  for(let i=5;i<n;i++){const a=Math.max(0,Math.min(31,Math.floor((x[i]/max+1)*15.5))),b=Math.max(0,Math.min(31,Math.floor((x[i-5]/max+1)*15.5)));occupancy.add(a*32+b);}
  const power:number[]=[];const frequencies:number[]=[];
  for(let f=1;f<=30;f+=.5){let re=0,im=0;for(let i=0;i<n;i++){const value=x[i]*(.5-.5*Math.cos(2*Math.PI*i/(n-1))),a=2*Math.PI*f*i/fs;re+=value*Math.cos(a);im+=value*Math.sin(a);}power.push(re*re+im*im);frequencies.push(f);}
  const total=power.reduce((a,b)=>a+b,0)||1,peakIndex=power.indexOf(Math.max(...power));
  const concentration=power.reduce((s,p,i)=>s+(Math.abs(frequencies[i]-frequencies[peakIndex])<=1?p:0),0)/total;
  const centroid=power.reduce((s,p,i)=>s+p*frequencies[i],0)/total;
  const flatness=Math.exp(mean(power.map(p=>Math.log(p+1e-15))))/(mean(power)||1);
  const quarters=[0,1,2,3].map(q=>Math.sqrt(mean(Array.from(x.slice(q*n/4,(q+1)*n/4),v=>v*v))));
  const stationarity=Math.min(...quarters)/Math.max(...quarters,1e-9);
  return [...old,med?60/med:0,rrCV,med?median(rr.map(v=>Math.abs(v-med)))/med:0,med?Math.sqrt(mean(diff.map(v=>v*v)))/med:0,diff.filter(v=>Math.abs(v)>.05).length/Math.max(1,diff.length),entropy,den?lag/den:0,turning,peaks.length,mean(correlations),quiet/n,occupancy.size/1024,concentration,centroid,flatness,Array.from(x).filter(v=>Math.abs(v)>.4*rms).length/n,stationarity,slope/n/rms,median(widths)];
}
