import {features,FEATURE_NAMES} from './features.ts';
import {forest,modelClasses} from './model/fallback-model.ts';
import {analyzeAf,afThreshold} from './af-analysis.ts';
import {vfProbability,vfThreshold,vfFusion} from './vf-analysis.ts';
import {temporalVfEvidence} from './vf-temporal.ts';
import {vfSvmScore} from './vf-svm.ts';
import {vfTemporalOffsets,vfTemporalThreshold,vfTemporalSvmThreshold,vfTemporalPeriodicityMax} from './model/vf-temporal-config.ts';
import {vfAgreementRules} from './model/vf-agreement-config.ts';
import {vfAgreementCurrentRfMin} from './model/vf-agreement-safety.ts';

export type AnalysisLabel='organized'|'af'|'vt'|'vf'|'asystole'|'noise'|'flutter'|'unknown'|'collecting'|'disconnected';
export interface AnalysisResult {label:AnalysisLabel; score:number; scores:Record<string,number>; explanation:string; windowSeconds:number}
export const analysisNames:Record<AnalysisLabel,string>={
  organized:'Organisiertes EKG',af:'Hinweis auf Vorhofflimmern',vt:'Hinweis auf VT',vf:'Hinweis auf Kammerflimmern',asystole:'Hinweis auf Asystolie',noise:'Signal gestört',flutter:'Kammerflattern / unklar',unknown:'Rhythmus unklar',collecting:'EKG-Analyse · Signal sammeln',disconnected:'EKG · Elektroden prüfen'
};
export function classifyFeatures(f:number[]):AnalysisResult {
  if(f.length!==FEATURE_NAMES.length||f.some(v=>!Number.isFinite(v)))throw new Error('Rhythm feature schema mismatch or non-finite feature');
  const values=modelClasses.map(()=>0);
  for(let index=0;index<forest.length;index++){
    const nodes=forest[index];
    let node=nodes[0];while(node[0]>=0)node=nodes[f[node[0]]<=node[1]?node[2]:node[3]];
    for(let c=0;c<values.length;c++)values[c]+=node[c+1]/forest.length;
  }
  const best=values.indexOf(Math.max(...values)),score=values[best];
  const legacy=(score>=.42?modelClasses[best]:'unknown') as AnalysisLabel;
  const vf=vfProbability(f),legacyVf=['vf','flutter'].includes(legacy);
  const positive=vf>=vfThreshold||legacyVf&&(vfFusion==='union'||vfFusion==='veto'&&vf>=.1);
  const label:AnalysisLabel=positive?'vf':legacyVf?'unknown':legacy;
  return {label,score:positive?Math.max(vf,score):score,scores:{...Object.fromEntries(modelClasses.map((c,i)=>[c,values[i]])),vfBinary:vf},explanation:'Experimenteller Einkanal-Rhythmushinweis; keine gesicherte Diagnose. Modellscores sind nicht klinisch kalibriert.',windowSeconds:8};
}
function analyzeBaselineWindow(input:ArrayLike<number>,sampleRate:number):AnalysisResult {
  if(input.length<sampleRate*8)return {label:'collecting',score:0,scores:{},explanation:'Mindestens 8 Sekunden EKG erforderlich.',windowSeconds:input.length/sampleRate};
  for(let i=0;i<input.length;i++)if(!Number.isFinite(input[i])||Math.abs(input[i])>20)return {label:'noise',score:0,scores:{},explanation:'Ungültiges oder außerhalb des Modellbereichs liegendes Signal.',windowSeconds:8};
  const short=input.length>sampleRate*8?Array.from(input).slice(-sampleRate*8):input;
  const result=classifyFeatures(features(short,sampleRate));
  const af=analyzeAf(input,sampleRate);
  // The long-context AF decision cannot override a strong ventricular/technical result.
  const protectedResult=['vf','vt','asystole','noise'].includes(result.label);
  if(!protectedResult&&af!==null&&af>=afThreshold)return {...result,label:'af',score:af,scores:{...result.scores,afLong:af},windowSeconds:32,explanation:'Experimenteller AF-Hinweis aus 32 Sekunden Signalhistorie; keine gesicherte Diagnose.'};
  if(result.label==='af')return {...result,label:af===null?'collecting':'unknown',explanation:af===null?'AF-Auswertung sammelt 32 Sekunden Kontext.':'Kurz- und Langkontext widersprechen sich; Rhythmus unklar.'};
  return {...result,scores:af===null?result.scores:{...result.scores,afLong:af}};
}
export function analyzeWindow(input:ArrayLike<number>,sampleRate:number):AnalysisResult {
  const baseline=analyzeBaselineWindow(input,sampleRate);
  // Additive decision: every existing VF/AF result and every technical result survives.
  const offsets=[...new Set([...vfTemporalOffsets,...vfAgreementRules.flatMap(r=>r.offsets)])].sort((a,b)=>a-b);
  const minimumHistory=8+Math.min(Math.max(...vfTemporalOffsets),...vfAgreementRules.map(r=>Math.max(...r.offsets)));
  if(!['vt','unknown'].includes(baseline.label)||input.length<sampleRate*minimumHistory)return baseline;
  const evidence=temporalVfEvidence(input,sampleRate,offsets);
  const passes=(which:readonly number[],rf:number,regularity:number)=>which.every(offset=>{const j=offsets.indexOf(offset);return evidence.available[j]&&evidence.usable[j]&&evidence.scores[j]>=rf&&evidence.periodicity[j]<=regularity;});
  const svmCache=new Map<number,number>(),coreCache=new Map<number,number>();
  const svmAt=(offset:number)=>{if(!svmCache.has(offset))svmCache.set(offset,vfSvmScore(evidence.featureVectors[offsets.indexOf(offset)]));return svmCache.get(offset)!;};
  const coreAt=(offset:number)=>{if(!coreCache.has(offset))coreCache.set(offset,vfProbability(evidence.featureVectors[offsets.indexOf(offset)]));return coreCache.get(offset)!;};
  const agreement=evidence.scores[offsets.indexOf(0)]>=vfAgreementCurrentRfMin&&vfAgreementRules.find(rule=>passes(rule.offsets,rule.threshold,rule.periodicityMax)&&rule.offsets.every(offset=>coreAt(offset)>=rule.coreSupport&&svmAt(offset)>=0));
  const margin=passes(vfTemporalOffsets,vfTemporalThreshold,vfTemporalPeriodicityMax)?Math.min(...vfTemporalOffsets.map(svmAt)):-Infinity;
  if(!agreement&&margin<vfTemporalSvmThreshold)return baseline;
  const winningOffsets=agreement?agreement.offsets:vfTemporalOffsets;
  const scores={...baseline.scores,...(agreement?{vfAgreement:Math.min(...agreement.offsets.map(coreAt))}:{}),...(Number.isFinite(margin)?{vfTemporal:margin}:{})};
  return {...baseline,label:'vf',score:Math.min(...winningOffsets.map(offset=>evidence.scores[offsets.indexOf(offset)])),scores,windowSeconds:8+Math.max(...winningOffsets),
    explanation:'Zusätzlicher experimenteller VF/VFL-Hinweis aus zeitlich bestätigter Modellübereinstimmung. Keine gesicherte Diagnose; Scores sind nicht klinisch kalibriert.'};
}
/** 8 s ventricular + 32 s AF causal history, updated every 2 s; signal only. */
export class RhythmAnalyzer {
  private buffer:Float32Array;
  private index=0;private count=0;private since=0;
  result:AnalysisResult={label:'collecting',score:0,scores:{},explanation:'Signal sammeln',windowSeconds:0};
  readonly sampleRate:number;
  constructor(sampleRate=500){this.sampleRate=sampleRate;this.buffer=new Float32Array(sampleRate*32);}
  push(mv:number):AnalysisResult {
    this.buffer[this.index]=mv;this.index=(this.index+1)%this.buffer.length;this.count++;this.since++;
    if(this.count>=this.sampleRate*8&&(this.since>=this.sampleRate*2||this.count===this.sampleRate*8)) {
      const length=Math.min(this.count,this.buffer.length),ordered=new Float32Array(length);
      const start=(this.index-length+this.buffer.length)%this.buffer.length;
      for(let i=0;i<ordered.length;i++)ordered[i]=this.buffer[(start+i)%this.buffer.length];
      this.result=analyzeWindow(ordered,this.sampleRate);this.since=0;
    }
    return this.result;
  }
}
