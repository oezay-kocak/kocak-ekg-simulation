import { QrsDetector } from './signal.ts';

export const FEATURE_NAMES = ['rms','range','kurtosis','lineLength','crossings','rate','rrCV','rrRMSSD','beatCount','peakWidth','activity','powerLow','power2to4','power4to8','power8to15','powerHigh','spectralEntropy','dominantHz','periodicity','rrPnn50'] as const;
const mean=(a:number[])=>a.reduce((s,x)=>s+x,0)/Math.max(a.length,1);
const median=(a:number[])=>{const s=[...a].sort((a,b)=>a-b);return s.length?s[Math.floor(s.length/2)]:0;};

/** Identical feature implementation for reference evaluation and desktop inference.
 * Input is a calibrated mV signal, not a rhythm/scenario label.
 * 35 Hz single-pole antialias prefilter + linear 125 Hz resampling; not a diagnostic filter.
 */
export function features(input:ArrayLike<number>,sampleRate:number):number[] {
  const fs=125,n=Math.floor(input.length*fs/sampleRate);
  if(n<fs*8)throw Error('Rhythm analysis requires at least 8 seconds');
  const low=new Float64Array(input.length);const alpha=1-Math.exp(-2*Math.PI*35/sampleRate);
  let l=input[0]??0;
  for(let i=0;i<input.length;i++){l+=alpha*(input[i]-l);low[i]=l;}
  const x=new Float64Array(n);let baseline=low[0],previous=0;
  const hpAlpha=1-Math.exp(-2*Math.PI*.7/fs);
  for(let i=0;i<n;i++) {
    const at=i*sampleRate/fs,j=Math.floor(at),f=at-j;
    const value=low[j]*(1-f)+low[Math.min(j+1,low.length-1)]*f;
    baseline+=hpAlpha*(value-baseline);x[i]=value-baseline;
  }
  let sum2=0,sum4=0,ll=0,cross=0,active=0;const sorted=Array.from(x).sort((a,b)=>a-b);
  for(let i=0;i<n;i++){sum2+=x[i]**2;sum4+=x[i]**4;if(i){ll+=Math.abs(x[i]-previous);if(x[i]*previous<0)cross++;}previous=x[i];}
  const rms=Math.sqrt(sum2/n),range=sorted[Math.floor(n*.99)]-sorted[Math.floor(n*.01)];
  for(const v of x)if(Math.abs(v)>.3*range)active++;
  const detector=new QrsDetector(fs),beats:number[]=[];
  for(let i=0;i<n;i++)if(detector.push(x[i]))beats.push(i/fs);
  const rr=beats.slice(1).map((t,i)=>t-beats[i]);const rrMean=mean(rr),diff=rr.slice(1).map((v,i)=>v-rr[i]);
  const cv=rrMean?Math.sqrt(mean(rr.map(r=>(r-rrMean)**2)))/rrMean:0;
  const widths:number[]=[];
  for(const beat of beats){
    let peak=Math.round(beat*fs),amp=0;
    for(let j=Math.max(0,peak-12);j<Math.min(n,peak+8);j++)if(Math.abs(x[j])>amp){amp=Math.abs(x[j]);peak=j;}
    let left=peak,right=peak;
    while(left>0&&peak-left<fs*.15&&Math.abs(x[left])>.35*amp)left--;
    while(right<n-1&&right-peak<fs*.15&&Math.abs(x[right])>.35*amp)right++;
    widths.push((right-left)/fs);
  }
  // In-place radix-2 FFT, zero-padded, Hann-windowed power spectrum.
  let size=1;while(size<n)size*=2;
  const real=new Float64Array(size),imag=new Float64Array(size);
  for(let i=0;i<n;i++)real[i]=x[i]*(.5-.5*Math.cos(2*Math.PI*i/(n-1)));
  for(let i=1,j=0;i<size;i++){let bit=size>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){const tmp=real[i];real[i]=real[j];real[j]=tmp;}}
  for(let len=2;len<=size;len*=2)for(let start=0;start<size;start+=len)for(let k=0;k<len/2;k++) {
    const a=-2*Math.PI*k/len,co=Math.cos(a),si=Math.sin(a),j=start+k,h=j+len/2;
    const tr=co*real[h]-si*imag[h],ti=si*real[h]+co*imag[h];
    real[h]=real[j]-tr;imag[h]=imag[j]-ti;real[j]+=tr;imag[j]+=ti;
  }
  const bins:{f:number;p:number}[]=[];
  for(let i=1;i<size/2;i++){const f=i*fs/size;if(f>=.5&&f<=35)bins.push({f,p:real[i]**2+imag[i]**2});}
  const power=bins.reduce((s,b)=>s+b.p,0)||1;
  const band=(lo:number,hi:number)=>bins.filter(b=>b.f>=lo&&b.f<hi).reduce((s,b)=>s+b.p,0)/power;
  let entropy=0,dominant=0,maxPower=0;
  for(const b of bins){const p=b.p/power;if(p>0)entropy-=p*Math.log(p);if(b.p>maxPower){maxPower=b.p;dominant=b.f;}}
  let periodicity=0;
  for(let lag=Math.round(fs*.22);lag<=fs*1.7;lag+=2){let dot=0,a=0,b=0;for(let i=lag;i<n;i++){dot+=x[i]*x[i-lag];a+=x[i]**2;b+=x[i-lag]**2;}periodicity=Math.max(periodicity,dot/Math.sqrt(a*b||1));}
  return [rms,range,sum4/n/(rms**4||1),ll/n,cross/(n/fs),rrMean?60/rrMean:0,cv,Math.sqrt(mean(diff.map(d=>d*d))),beats.length,median(widths),active/n,band(.5,2),band(2,4),band(4,8),band(8,15),band(15,35),entropy/Math.log(bins.length),dominant,periodicity,diff.filter(d=>Math.abs(d)>.05).length/Math.max(1,diff.length)];
}
