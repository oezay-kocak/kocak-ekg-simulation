import type {SpontaneousBreathing} from './spontaneous-breathing.ts';
import type {BloodGasModel} from './blood-gas.ts';
import type {LungMechanics} from './lung-mechanics.ts';
import type {HeartMechanics} from './heart-mechanics.ts';
import type {AutonomicReflex} from './autonomic-reflex.ts';
import type {BloodVolumeModel} from './blood-volume.ts';
import type {OxygenTransportModel} from './oxygen-transport.ts';
import type {RespirationModel} from './respiration.ts';
import {SPHB_MMOL_PER_GDL} from './monitor-display.ts';
import type {Patient} from './signal.ts';
import type {PhysiologyFrame} from './physiology.ts';
import type {Hemodynamics} from './hemodynamics.ts';
import {mechanicalBeats,pressurePulse} from './cardiac-cycle.ts';
export const LEGACY_MONITORING_PROFILE='classic-2.3.2-monitoring-training-v2';
const PEAK_PRESSURE_MONITORING_PROFILE='classic-2.3.2-monitoring-training-v4';
const PULSE_COVERAGE_MONITORING_PROFILE='classic-2.3.2-monitoring-training-v5';
export const MONITORING_PROFILE='classic-2.3.2-monitoring-training-v6';
export const MONITORING_PROFILES=[LEGACY_MONITORING_PROFILE,'classic-2.3.2-monitoring-training-v3',PEAK_PRESSURE_MONITORING_PROFILE,PULSE_COVERAGE_MONITORING_PROFILE,MONITORING_PROFILE] as const;
type MonitoringProfile=typeof MONITORING_PROFILES[number];
export const PARAMETERS=['HF','SpO2','PP','NIBD','CO2','AF','PI','SpCO','SpHb','SpMet','T1','T2','P1','P2','P3','P4','CPR'] as const;
export type Parameter=typeof PARAMETERS[number];
export const LIMIT_KEYS=['HF','SpO2','PP','CO2','AF','SpCO','SpHb','SpMet','T1','T2','NIBD sys','NIBD dia','P1 sys','P1 dia','P2 sys','P2 dia','P3 sys','P3 dia','P4 sys','P4 dia'] as const;
export type LimitKey=typeof LIMIT_KEYS[number];
export type Limit={low:number|null;high:number|null;enabled:boolean};
export type Pressure={connected:boolean;atmosphere:boolean;sys:number;dia:number;label:'IBD'|'AP'|'VP'|'ICP'};
export type MonitoringInputs={oximeter:'valid'|'off-patient'|'low-perfusion'|'error';co2:'valid'|'blocked'|'error';cuff:'ready'|'missing'|'leak'|'motion';rainbow:'none'|'SpCO'|'SpHb';pi:number;spco:number;sphb:number;spmet:number;temperature:[{connected:boolean;value:number},{connected:boolean;value:number}];pressure:[Pressure,Pressure,Pressure,Pressure]};
export type MonitoringConfig={fields:Parameter[];curves:string[];plethSpeed:number;co2Speed:number;co2Unit:'mmHg'|'kPa';oxAverage:number;sensitivity:'Normal'|'APOD'|'MAX';fastSat:boolean;limits:Record<LimitKey,Limit>;alarmVolume:number;pauseSeconds:number;alarmEvents:boolean;reminder:boolean;covert:boolean;dynamicQrs:boolean;layout:'Horizontal'|'Vertikal'|'Horizontal + vertikal'|'Keine'|'Big 6'|'Big 8'};
export type CuffReading={systolic:number;diastolic:number;time:number};
const CUFF_INFLATION_MS=4000;
const CUFF_DEFLATION_MS=8000;
const CUFF_MIN_SIGNAL_MS=4000;
export function etco2AgeLabel(ageMs:number){
  const seconds=Math.floor(ageMs/1000);
  return seconds<60?`${seconds} s alt`:`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')} min alt`;
}
export type TrendRow={at:number;values:Partial<Record<Parameter,number|null>>;alarmed:Parameter[];nibp:CuffReading|null};
export const limitSpec=(key:LimitKey):[number,number,number,number,number]=>key==='HF'?[25,100,70,250,5]:key==='PP'?[25,100,70,235,5]:key==='SpO2'?[65,98,90,99,1]:key==='CO2'?[10,50,15,60,1]:key==='AF'?[5,40,15,80,1]:key==='SpCO'?[0,99,1,99,1]:key==='SpHb'?[5,12,10,22,.1]:key==='SpMet'?[.1,99.5,1,99.5,.1]:key.startsWith('T')?[30,40,35,42,.1]:key==='NIBD sys'?[50,150,100,250,5]:key==='NIBD dia'?[10,80,50,120,5]:[-50,200,0,300,5];
export function limitValues(key:LimitKey,edge:'low'|'high',unit='mmHg'):(number|null)[]{if(key==='SpHb'&&unit==='mmol/l'){const lo=edge==='low'?3.1:6.2,hi=edge==='low'?7.4:13.7;return [null,...Array.from({length:Math.round((hi-lo)*10)+1},(_,i)=>+(lo+i/10).toFixed(1))];}if(key==='CO2'&&unit==='kPa'){const lo=edge==='low'?1.3:2,hi=edge==='low'?6.7:8;return [null,...Array.from({length:Math.round((hi-lo)*10)+1},(_,i)=>+(lo+i/10).toFixed(1))];}const [ll,lh,hl,hh,step]=limitSpec(key),lo=edge==='low'?ll:hl,hi=edge==='low'?lh:hh,values:(number|null)[]=[null];for(let v=lo;v<=hi+.001;){values.push(+v.toFixed(1));v+=key==='SpMet'?(v<1.999?.1:.5):key.startsWith('P')&&key.includes(' ')?(v<29.999?1:5):step;}return values;}
export function defaultMonitoringConfig():MonitoringConfig{
  const limits={} as Record<LimitKey,Limit>;
  for(const key of LIMIT_KEYS){const pair=key==='HF'||key==='PP'?[50,120]:key==='SpO2'?[90,null]:key==='CO2'?[30,50]:key==='AF'?[8,18]:key==='SpCO'?[null,10]:key==='SpHb'?[10,17]:key==='SpMet'?[null,3]:key.startsWith('T')?[34,39]:key==='NIBD sys'?[80,200]:key==='NIBD dia'?[40,100]:key.endsWith('sys')?[80,180]:[50,100];limits[key]={low:pair[0],high:pair[1],enabled:true};}
  return {fields:['HF','SpO2','PP','NIBD','CO2'],curves:['EKG','III','Pleth','CO2'],plethSpeed:25,co2Speed:6.25,co2Unit:'mmHg',oxAverage:8,sensitivity:'Normal',fastSat:false,limits,alarmVolume:5,pauseSeconds:60,alarmEvents:false,reminder:true,covert:false,dynamicQrs:false,layout:'Horizontal'};
}
export class MonitoringController{
  readonly profile:MonitoringProfile;
  constructor(profile:MonitoringProfile=MONITORING_PROFILE){this.profile=profile;}
  get legacyMeasurements(){return this.profile===LEGACY_MONITORING_PROFILE;}
  basicExpiration:{at:number;value:number}|null=null;
  private capnoSample:{at:number;value:number}|null=null;
  private capnoValidAfter=-Infinity;
  private capnoUsesRespiration=false;
  private capnoNeedsBreath=true;
  private capnoBreathPeriodMs=Infinity;
  get etco2At(){return this.capnoSample?.at??null;}
  etco2ForPrint(now:number){
    const sample=this.capnoSample;
    if(!sample||this.capnoNeedsBreath)return null;
    // A respiratory-rate setting can remain positive while expirations cease.
    if(this.profile===MONITORING_PROFILE&&now-sample.at>2*this.capnoBreathPeriodMs)return null;
    return sample.value;
  }
  trendValue(parameter:Parameter,now:number){
    if(parameter==='CO2'&&this.profile===MONITORING_PROFILE)return this.etco2ForPrint(now);
    return this.readings[parameter]??null;
  }
  invalidateCapno(now:number){
    if(this.legacyMeasurements)return;
    this.capnoSample=null;
    this.capnoValidAfter=Math.max(now,this.capnoValidAfter);
    this.capnoNeedsBreath=true;
    this.readings.CO2=null;
    this.readings.AF=null;
  }
  breathing:SpontaneousBreathing|null=null;bloodGas:BloodGasModel|null=null;lung:LungMechanics|null=null;heart:HeartMechanics|null=null;reflex:AutonomicReflex|null=null;
  blood:BloodVolumeModel|null=null;
  oxygen:OxygenTransportModel|null=null;
  respiration:RespirationModel|null=null;
  circulation:Hemodynamics|null=null;
  get derivedLowPerfusion(){return !!this.circulation&&this.circulation.frame.mechanicalPresent&&this.circulation.frame.quality!=='good';}
  physiology:PhysiologyFrame|null=null;pressureSites:readonly string[]|null=null;
  pressureValues(index:number){if(this.heart&&((this.pressureSites?.[index]??this.inputs.pressure[index].label)==='VP')){const p=this.heart.frame.rightAtrialPressure;return {sys:p,dia:p};}if(this.circulation&&['IBD','AP'].includes(this.pressureSites?.[index]??this.inputs.pressure[index].label)){const p=this.inputs.pressure[index];return this.circulation.bounds(p.sys,p.dia);}const p=this.inputs.pressure[index],site=this.pressureSites?.[index]??p.label,scale=this.physiology&&['IBD','AP'].includes(site)?this.physiology.pressureScale:1;return {sys:p.sys*scale,dia:p.dia*scale};}
  cprEnabled=false;
  config=defaultMonitoringConfig();inputs:MonitoringInputs={oximeter:'valid',co2:'valid',cuff:'ready',rainbow:'none',pi:3,spco:2,sphb:14,spmet:1,temperature:[{connected:false,value:37},{connected:false,value:36.5}],pressure:Array.from({length:4},()=>({connected:false,atmosphere:false,sys:120,dia:80,label:'IBD' as const})) as MonitoringInputs['pressure']};
  seen={ox:false,co2:false,temp:[false,false]};calibrated=[false,false,false,false];calibrating:(number|null)[]=[null,null,null,null];calibrationError=[false,false,false,false];pressureSeen=[false,false,false,false];
  cuff={open:false,trend:false,mode:0,initial:180,auto:false,interval:5,running:false,due:null as number|null,started:0,until:0,cooldown:0,pressure:0,error:'',readings:[] as CuffReading[]};
  private cuffFault=false;
  private cuffSignalSince:number|null=null;
  private cuffSignalStartPressure=0;
  private cuffPressureTooLow=false;
  private cuffBounds:{minSys:number;maxSys:number;minDia:number;maxDia:number}|null=null;
  readonly pressureBuffer=new Float32Array(16000*4).fill(NaN);
  recordPressure(at:number,operating:boolean,p:Patient){if(!this.calibrated.some(Boolean)){this.pressureBuffer.fill(NaN,((at/2)%16000)*4,((at/2)%16000)*4+4);return;}const t=at/1000;for(let n=0;n<4;n++){const input=this.inputs.pressure[n],valid=operating&&this.calibrated[n]&&input.connected&&!input.atmosphere,bounds=this.pressureValues(n);const beat=((t*p.pulse/60)%1+1)%1;const shape=this.physiology?.pressureShape??(p.pulsePresent?Math.max(0,Math.sin(Math.PI*Math.min(1,beat/.4)))*Math.exp(-beat*2):0);this.pressureBuffer[((at/2)%16000)*4+n]=valid?bounds.dia+(bounds.sys-bounds.dia)*shape:NaN;}}
  readings={} as Record<Parameter,number|null>;trends:TrendRow[]=[];private samples:{at:number;spo2:number;pulse:number}[]=[];private lastTick=-Infinity;private lastMinute=-1;private lastTrendSample=-1;private minuteValues:Record<string,number[]>={};private minuteAlarm=new Set<Parameter>();
  setInputs(patch:Partial<MonitoringInputs>){const next={...this.inputs,...structuredClone(patch)};if(!['valid','off-patient','low-perfusion','error'].includes(next.oximeter)||!['valid','blocked','error'].includes(next.co2)||!['ready','missing','leak','motion'].includes(next.cuff)||!['none','SpCO','SpHb'].includes(next.rainbow))return false;
    for(const [key,lo,hi] of [['pi',.02,20],['spco',0,99],['sphb',0,25],['spmet',0,99.5]] as const)if(!Number.isFinite(next[key])||next[key]<lo||next[key]>hi)return false;
    if(!Array.isArray(next.temperature)||next.temperature.length!==2||next.temperature.some(t=>typeof t.connected!=='boolean'||!Number.isFinite(t.value)||t.value<0||t.value>60))return false;
    if(!Array.isArray(next.pressure)||next.pressure.length!==4||next.pressure.some(p=>typeof p.connected!=='boolean'||typeof p.atmosphere!=='boolean'||!Number.isFinite(p.sys)||!Number.isFinite(p.dia)||p.dia>p.sys||p.dia< -50||p.sys>300||!['IBD','AP','VP','ICP'].includes(p.label)))return false;
    next.pressure.forEach((p,i)=>{if(p.connected!==this.inputs.pressure[i].connected){this.calibrated[i]=false;this.calibrating[i]=null;}});if(this.cuff.running&&next.cuff!=='ready')this.cuffFault=true;this.inputs=next;this.lastTick=-Infinity;return true;
  }
  setConfig(value:MonitoringConfig){const c=structuredClone(value);if(c.fields.length<1||c.fields.length>8||c.fields.some(p=>!PARAMETERS.includes(p))||c.curves.length<1||c.curves.length>6||c.curves.some(p=>!['EKG','I','II','III','aVR','aVL','aVF','DE','Pleth','CO2','P1','P2','P3','P4','CPR'].includes(p)))return false;
    for(const key of LIMIT_KEYS){const l=c.limits[key];if(!l||typeof l.enabled!=='boolean'||l.low!==null&&l.high!==null&&l.low>=l.high)return false;for(const edge of ['low','high'] as const){const v=l[edge];if(limitValues(key,edge).includes(v))continue;if(key==='SpHb'&&limitValues(key,edge,'mmol/l').some(n=>n!==null&&v!==null&&Math.abs(n/SPHB_MMOL_PER_GDL-v)<1e-7))continue;if(key==='CO2'&&limitValues(key,edge,'kPa').some(n=>n!==null&&v!==null&&Math.abs(n*7.50062-v)<1e-7))continue;return false;}}
    if(![12.5,25,50].includes(c.plethSpeed)||![3.13,6.25,12.5,25].includes(c.co2Speed)||!['mmHg','kPa'].includes(c.co2Unit)||![2,4,8,10,12,14,16].includes(c.oxAverage)||!['Normal','APOD','MAX'].includes(c.sensitivity)||!Number.isInteger(c.alarmVolume)||c.alarmVolume<3||c.alarmVolume>10||![0,15,30,45,60,75,90,105,120].includes(c.pauseSeconds)||!['Horizontal','Vertikal','Horizontal + vertikal','Keine','Big 6','Big 8'].includes(c.layout)||['fastSat','alarmEvents','reminder','covert','dynamicQrs'].some(k=>typeof c[k as keyof MonitoringConfig]!=='boolean'))return false;
    // Removing a field restores its parameter alarms, as specified in GER 2.3 p.168.
    for(const old of this.config.fields)if(!c.fields.includes(old))for(const key of LIMIT_KEYS)if(key===old||key.startsWith(old+' '))c.limits[key].enabled=true;
    this.config=c;return true;
  }
  calibrate(index:number,now:number){if(index<0||index>3||!Number.isInteger(index)||!this.inputs.pressure[index].connected)return false;this.calibrated[index]=false;this.calibrationError[index]=false;this.calibrating[index]=now+5000;return true;}
  mode(){if(this.cuff.running)return;this.cuff.mode=(this.cuff.mode+1)%3;this.cuff.initial=[180,120,90][this.cuff.mode];}
  startCuff(now:number){const c=this.cuff;if(c.running||now<c.cooldown)return false;c.running=true;c.started=now;c.until=now+CUFF_INFLATION_MS+CUFF_DEFLATION_MS;c.due=null;c.error='';this.cuffFault=this.inputs.cuff!=='ready';this.cuffSignalSince=null;this.cuffSignalStartPressure=0;this.cuffPressureTooLow=false;this.cuffBounds=null;return true;}
  stopCuff(){this.cuff.running=false;this.cuff.pressure=0;this.cuff.until=0;this.cuff.due=null;this.cuffFault=false;this.cuffSignalSince=null;this.cuffSignalStartPressure=0;this.cuffPressureTooLow=false;this.cuffBounds=null;}
  private measureCuff(now:number,p:Patient,nibp:CuffReading|null){
    const c=this.cuff,elapsed=now-c.started,deflating=elapsed>=CUFF_INFLATION_MS;
    c.pressure=Math.round(c.initial*(deflating?Math.max(0,1-(elapsed-CUFF_INFLATION_MS)/CUFF_DEFLATION_MS):elapsed/CUFF_INFLATION_MS));
    const pulse=p.pulsePresent&&!['vf','asystole'].includes(p.rhythm);
    const signal=deflating&&pulse&&(this.circulation?.frame.centralPulsePresent??true);
    // Count pressure coverage only from the start of the current usable pulse segment.
    // Any pressure reached before the pulse returns cannot contribute to that segment.
    if(signal&&this.cuffSignalSince===null)this.cuffSignalStartPressure=c.pressure;
    this.cuffSignalSince=signal?this.cuffSignalSince??now:null;
    const pulseCoverage=this.profile===MONITORING_PROFILE||this.profile===PULSE_COVERAGE_MONITORING_PROFILE;
    const coverage=pulseCoverage?this.cuffSignalStartPressure:c.initial;
    if(signal&&(pulseCoverage||this.profile===PEAK_PRESSURE_MONITORING_PROFILE)&&coverage<=p.systolic)this.cuffPressureTooLow=true;
    if(signal&&this.profile===MONITORING_PROFILE){
      const {systolic,diastolic}=p;
      const bounds=this.cuffBounds??={minSys:systolic,maxSys:systolic,minDia:diastolic,maxDia:diastolic};
      bounds.minSys=Math.min(bounds.minSys,systolic);
      bounds.maxSys=Math.max(bounds.maxSys,systolic);
      bounds.minDia=Math.min(bounds.minDia,diastolic);
      bounds.maxDia=Math.max(bounds.maxDia,diastolic);
    }
    if(now<c.until)return nibp;
    const signalUsable=this.inputs.cuff==='ready'&&(this.legacyMeasurements?pulse:!this.cuffFault&&this.cuffSignalSince!==null&&now-this.cuffSignalSince>=CUFF_MIN_SIGNAL_MS);
    const pressureTooLow=this.cuffPressureTooLow;
    const bounds=this.cuffBounds;
    // Training tolerance for a single deflation sweep across a changing simulated pressure.
    const unstable=bounds&&(bounds.maxSys-bounds.minSys>15||bounds.maxDia-bounds.minDia>10);
    this.stopCuff();
    c.cooldown=now+5000;
    if(signalUsable&&!pressureTooLow&&!unstable){
      nibp={systolic:p.systolic,diastolic:p.diastolic,time:now};
      c.readings=[{...nibp},...c.readings].slice(0,5);
    }else c.error=signalUsable?'Fehler NIBD-Messung':'NIBD kein Signal';
    if(c.auto)c.due=now+c.interval*60000;
    return nibp;
  }
  private readCapno(now:number,p:Patient){
    const valid=p.capnoConnected&&this.inputs.co2==='valid'&&!this.respiration?.frame.co2Overrange;
    if(this.legacyMeasurements)return valid?p.co2:null;
    if(this.capnoUsesRespiration!==!!this.respiration){this.capnoUsesRespiration=!!this.respiration;this.invalidateCapno(now);}
    if(!valid){this.invalidateCapno(now);return null;}
    const at=this.respiration?this.respiration.frame.lastExpirationAt:this.basicExpiration?.at??null;
    if(at!==null&&at>this.capnoValidAfter&&(this.capnoSample===null||at>this.capnoSample.at)){
      this.capnoSample=this.respiration?{at,value:p.co2}:this.basicExpiration;
      this.capnoNeedsBreath=false;
      this.capnoBreathPeriodMs=p.respiration>0?60000/p.respiration:Infinity;
    }
    if(p.respiration<=0)this.capnoNeedsBreath=true;
    return this.capnoSample?.value??null;
  }
  tick(now:number,p:Patient,hr:number|null,nibp:CuffReading|null,operating:boolean){if(!operating)return nibp;if(now-this.lastTick<100)return nibp;this.lastTick=now;
    const i=this.inputs,c=this.cuff;if(p.oximeterConnected)this.seen.ox=true;else this.samples=[];if(p.capnoConnected)this.seen.co2=true;
    const perf=p.oximeterConnected&&p.pulsePresent&&!['vf','asystole'].includes(p.rhythm)&&i.oximeter==='valid'&&(!this.circulation||this.circulation.frame.quality==='good');
    if(perf)this.samples.push({at:now,spo2:p.spo2,pulse:p.pulse});else this.samples=[];
    const period=(this.config.fastSat?2:this.config.oxAverage)*1000;while(this.samples.length&&this.samples[0].at<now-period)this.samples.shift();const mean=(key:'spo2'|'pulse')=>this.samples.length?this.samples.reduce((n,s)=>n+s[key],0)/this.samples.length:null;
    if(c.auto&&c.due!==null&&now>=c.due)this.startCuff(now);
    if(c.running)nibp=this.measureCuff(now,p,nibp);
    const r={} as Record<Parameter,number|null>;for(const key of PARAMETERS)if(key!=='CPR'||this.cprEnabled)r[key]=null;if(this.cprEnabled)r.CPR=this.readings.CPR??null;r.HF=hr;r.SpO2=mean('spo2');r.PP=mean('pulse');r.PI=perf?(this.circulation?this.circulation.frame.perfusionIndex:i.pi):null;r.CO2=this.readCapno(now,p);r.AF=p.capnoConnected&&i.co2==='valid'?p.respiration:null;r.NIBD=nibp?.systolic??null;
    if(perf&&i.rainbow!=='none'){r.SpMet=i.spmet;if(i.rainbow==='SpCO')r.SpCO=i.spco;else r.SpHb=this.blood?this.blood.frame.haemoglobinGdl:this.respiration?this.respiration.inputs.haemoglobinGdl:i.sphb;}
    i.temperature.forEach((t,n)=>{if(t.connected)this.seen.temp[n]=true;r[n===0?'T1':'T2']=t.connected&&t.value>=12&&t.value<=50?t.value:null;});
    i.pressure.forEach((p,n)=>{if(this.calibrating[n]!==null&&now>=this.calibrating[n]!){this.calibrating[n]=null;this.calibrated[n]=p.connected&&p.atmosphere;this.calibrationError[n]=!this.calibrated[n];if(this.calibrated[n])this.pressureSeen[n]=true;}r[`P${n+1}` as Parameter]=p.connected&&this.calibrated[n]&&!p.atmosphere?Math.round(this.pressureValues(n).sys):null;});this.readings=r;
    return nibp;
  }
  value(key:LimitKey,nibp:CuffReading|null){if(key==='NIBD sys')return nibp?.systolic??null;if(key==='NIBD dia')return nibp?.diastolic??null;if(key.startsWith('P')&&key.includes(' ')){const n=Number(key[1])-1;return this.readings[`P${n+1}` as Parameter]===null?null:Math.round(this.pressureValues(n)[key.endsWith('sys')?'sys':'dia']);}return this.readings[key as Parameter]??null;}
  outOfRange(parameter:Parameter,nibp:CuffReading|null){return LIMIT_KEYS.filter(k=>k===parameter||k.startsWith(parameter+' ')).some(k=>{const l=this.config.limits[k],v=this.value(k,nibp);return l.enabled&&v!==null&&(l.low!==null&&v<l.low||l.high!==null&&v>l.high);});}
  autoLimits(config:MonitoringConfig,keys:readonly LimitKey[],nibp:CuffReading|null){for(const key of keys){const value=this.value(key,nibp);if(value===null)continue;const [ll,lh,hl,hh,step]=limitSpec(key),round=(v:number)=>Math.round(v/step)*step;const delta=key.startsWith('T')?.5:key==='SpO2'?3:Math.max(step,Math.abs(value)*.2);const low=+Math.max(ll,Math.min(lh,round(value-delta))).toFixed(1),high=+Math.max(hl,Math.min(hh,round(value+delta))).toFixed(1);const nearest=(edge:'low'|'high',target:number)=>(limitValues(key,edge).filter((v):v is number=>v!==null)).reduce((best,v)=>Math.abs(v-target)<Math.abs(best-target)?v:best);const legalLow=nearest('low',low),legalHigh=nearest('high',high);if(legalLow<legalHigh)config.limits[key]={...config.limits[key],low:legalLow,high:legalHigh};}return config;}
  collectTrend(now:number,nibp:CuffReading|null,alarmed:Parameter[]){if(now%1000||this.lastTrendSample===now)return;this.lastTrendSample=now;const minute=Math.floor(now/60000);if(this.lastMinute<0)this.lastMinute=minute;if(minute!==this.lastMinute){const values:TrendRow['values']={};for(const key of PARAMETERS.filter(p=>p!=='CPR'||this.cprEnabled)){const v=this.minuteValues[key]??[];values[key]=v.length?v.reduce((a,b)=>a+b,0)/v.length:null;}this.trends.push({at:minute*60000,values,alarmed:[...this.minuteAlarm],nibp:nibp&&nibp.time>=this.lastMinute*60000?{...nibp}:null});this.minuteValues={};this.minuteAlarm.clear();this.lastMinute=minute;}
    for(const key of PARAMETERS.filter(p=>p!=='CPR'||this.cprEnabled)){const value=this.trendValue(key,now);if(value!==null&&Number.isFinite(value))(this.minuteValues[key]??=[]).push(value);}alarmed.forEach(p=>{if(p!=='CO2'||this.profile!==MONITORING_PROFILE||this.trendValue(p,now)!==null)this.minuteAlarm.add(p);});
  }
  stop(now:number){this.stopCuff();this.invalidateCapno(now);this.cuff.auto=false;this.cuff.open=false;this.calibrating.fill(null);this.samples=[];this.lastTick=-Infinity;}
  snapshot(){return structuredClone({config:this.config,inputs:this.inputs,...(this.breathing?{breathing:this.breathing.snapshot()}:{}),...(this.bloodGas?{bloodGas:this.bloodGas.snapshot()}:{}),...(this.lung?{lung:this.lung.snapshot()}:{}),...(this.heart?{heart:this.heart.snapshot()}:{}),...(this.reflex?{reflex:this.reflex.snapshot()}:{}),...(this.blood?{blood:this.blood.snapshot()}:{}),...(this.oxygen?{oxygen:this.oxygen.snapshot()}:{}),...(this.respiration?{respiration:this.respiration.snapshot()}:{}),...(this.circulation?{perfusion:this.circulation.snapshot()}:{}),...(this.physiology?{effectivePressure:this.inputs.pressure.map((_,n)=>this.pressureValues(n))}:{}),calibrated:this.calibrated,calibrationError:this.calibrationError,cuff:this.cuff,readings:this.readings,trends:this.trends});}
}

export function parameterUnit(p:Parameter,unit='mmHg',sphbUnit='g/dl'){return p==='CO2'?unit:p==='T1'||p==='T2'?'°C':p==='SpHb'?sphbUnit:['SpO2','PI','SpCO','SpMet'].includes(p)?'%':['HF','PP','AF','CPR'].includes(p)?'1/min':'mmHg';}
