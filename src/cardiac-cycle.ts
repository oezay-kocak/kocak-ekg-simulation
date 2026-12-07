import type {Patient} from './signal.ts';

/** Shared synthetic ventricular clock. Seconds, independent of display/sample rate.
 * These fiducials describe generated beats, never QRS detection in patient data. */
export type CardiacBeat={at:number;index:number;interval:number};
export const cardiacRandom=(n:number)=>{let x=(n+1)*374761393|0;x=(x^(x>>>13))*1274126177|0;return ((x^(x>>>16))>>>0)/4294967296;};
const schedules=new Map<number,number[]>();
export function cardiacBeats(t:number,p:Pick<Patient,'rate'|'rhythm'|'cardiacTimeline'>,lookback=3):CardiacBeat[]{
  if(['vf','asystole'].includes(p.rhythm))return [];
  if(p.cardiacTimeline){let index=0;while(index+1<p.cardiacTimeline.length&&p.cardiacTimeline[index+1].at<=t)index++;return p.cardiacTimeline.slice(Math.max(0,index-lookback),index+4).map(b=>({...b}));}
  const period=60/p.rate;
  if(p.rhythm!=='af'){
    const n=Math.floor((t-.3*period)/period);
    return Array.from({length:lookback+3},(_,i)=>i-lookback).map(k=>({at:(n+k+.3)*period,index:n+k,interval:period}));
  }
  let times=schedules.get(p.rate);
  if(!times){times=[-.8,0];if(schedules.size>=16)schedules.delete(schedules.keys().next().value!);schedules.set(p.rate,times);}
  while(times.at(-1)!<t+2)times.push(times.at(-1)!+period*(.55+.9*cardiacRandom(times.length)));
  let lo=0,hi=times.length-1;
  while(lo<hi){const mid=(lo+hi+1)>>1;if(times[mid]<=t)lo=mid;else hi=mid-1;}
  return times.slice(Math.max(0,lo-lookback),lo+3).map((at,k)=>{const index=Math.max(0,lo-lookback)+k;return {at,index,interval:index?at-times![index-1]:period};});
}
/** A declared pulse deficit removes beats, rather than creating another oscillator. */
export function perfusingBeat(beat:CardiacBeat,p:Pick<Patient,'pulsePresent'|'pulse'|'rate'>){
  const fraction=Math.min(1,Math.max(0,p.pulse/p.rate));
  return p.pulsePresent&&fraction>0&&Math.floor((beat.index+1)*fraction+1e-8)>Math.floor(beat.index*fraction+1e-8);
}
export function mechanicalBeats(t:number,p:Patient){return cardiacBeats(t,p).filter(b=>perfusingBeat(b,p));}
export function plethAt(t:number,beats:CardiacBeat[]){
  let value=0;
  for(const b of beats){const d=t-b.at-.15;if(d<0||d>.8)continue;value+=Math.exp(-.5*((d-.12)/.045)**2)+.22*Math.exp(-.5*((d-.32)/.055)**2);}
  return value;
}
/** Compact normalized pulse: exact zero and unit extrema; causal to a ventricular beat. */
export function pressurePulse(t:number,beats:CardiacBeat[]){
  const beat=beats.filter(b=>b.at<=t).at(-1);if(!beat)return 0;
  const d=t-beat.at-.05,width=Math.min(.5,beat.interval*.85),peak=Math.min(.09,width*.28);
  if(d<0||d>=width)return 0;
  return d<peak?Math.sin(Math.PI*d/(2*peak))**2:Math.cos(Math.PI*(d-peak)/(2*(width-peak)))**2;
}
export const CAPNO_PLATEAU_END=.64;
export function capnogram(t:number,rate:number,co2:number){
  if(rate<=0)return 0;
  const breath=((t*rate/60)%1+1)%1;
  const shape=breath<.17?0:breath<.23?(breath-.17)/.06:breath<CAPNO_PLATEAU_END?.9+(breath-.23)*.24:breath<.7?(.7-breath)/.06:0;
  return shape*co2;
}
