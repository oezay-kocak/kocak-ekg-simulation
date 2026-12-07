import {SpontaneousBreathing,BREATHING_PROFILE,type BreathingInputs} from './spontaneous-breathing.ts';
import {BloodGasModel,BLOOD_GAS_PROFILE,type BloodGasInputs} from './blood-gas.ts';
import {LungMechanics,LUNG_PROFILE,type LungInputs} from './lung-mechanics.ts';
import {HeartMechanics,HEART_PROFILE,type HeartInputs} from './heart-mechanics.ts';
import {AutonomicReflex,REFLEX_PROFILE,type ReflexInputs} from './autonomic-reflex.ts';
import {BloodVolumeModel,BLOOD_PROFILE,type BloodInputs,type BloodCommand} from './blood-volume.ts';
import {OxygenTransportModel,OXYGEN_PROFILE,type OxygenInputs} from './oxygen-transport.ts';
import {RespirationModel,RESPIRATION_PROFILE,oxygenSaturation,type RespirationInputs} from './respiration.ts';
import {Hemodynamics,HEMODYNAMICS_PROFILE,type CirculationInputs} from './hemodynamics.ts';
import {DailyCheck,DAILY_PROFILE,type DailyCommand,type CheckContext} from './daily-check.ts';
import {CardiorespiratoryModel,PHYSIOLOGY_PROFILE} from './physiology.ts';
import {ModulesEnergy,MODULE_PROFILE,type ModuleCommand,type ModulePersistent,type ModuleId} from './modules-energy.ts';
import {TrendController,TREND_PROFILE} from './trends.ts';
import {TREND_KEYS,type TrendConfig,type TrendSample,type TrendRecord} from '../electron/trend-print.mjs';
import {EcgElectrodes,ECG_ELECTRODES_PROFILE,LIMB_ELECTRODES,type Artifact,type EcgElectrodeSnapshot} from './ecg-electrodes.ts';
import {ELECTRODES,type Electrode,type TwelveLead} from './diagnostic-signal.ts';
import type {DeviceBrowser} from './device-browser.ts';
import {DeviceConfiguration,DEVICE_CONFIGURATION_PROFILE} from './device-configuration.ts';
import {CprController,CPR_PROFILE,type CprConfig,type CprInputs,type CprTone,type CprVoice,type MetronomeMode} from './cpr.ts';
import {IbdController,IBD_PROFILE,pressureMean,type IbdConfig,type PrintSignal,type StripChannel} from './ibd.ts';
import { CLASSIC } from './classic-profile.ts';
import { createMonitorState, tick, type MonitorState } from './state.ts';
import { sample, SAMPLE_RATE, type Patient, type Lead } from './signal.ts';
import { AED, AedController, type TherapyInputs, type AedEntry, type ShockRecord } from './aed.ts';
import { MANUAL, ManualController, type SyncMode, type ManualEntry, type ManualShock } from './manual.ts';
import { PACER, PacerController, type CaptureModel, type PacerMode, type PacerEntry, type PacerPulse } from './pacer.ts';
import { DIAGNOSTIC, DiagnosticController, type DiagnosticPatch, type DiagnosticRecord, type DiagnosticEntry } from './diagnostic.ts';
import {referenceEcgCase,referenceRecording} from './reference-ecg.ts';
import {PrintController} from './print-controller.ts';
import {LONG_TERM,LongTermController,type StorageState,type LongTermRecord} from './long-term.ts';
import {MonitorDisplayController,MONITOR_DISPLAY_PROFILE,sphbDisplay,type MonitorDisplayConfig} from './monitor-display.ts';
import {MonitorSpecials,MONITOR_SPECIALS_PROFILE,type SpecialConfig,type HeartTone,type AutoSignal} from './monitor-specials.ts';
import {MonitoringMenu} from './monitor-menu.ts';
import {LEGACY_MONITORING_PROFILE,MONITORING_PROFILES,MonitoringController,LIMIT_KEYS,PARAMETERS,type MonitoringInputs,type MonitoringConfig,type Parameter,type LimitKey} from './monitoring.ts';
import {PRINT_PROFILE,validatePrintSettings,validatePrintTrend,type PrintTrend,type PrintSettings,type PrintReceipt} from '../electron/ecg-print.mjs';

export const CHANNELS = ['I','II','III','aVR','aVL','aVF','Pleth','CO2','DE','Stim_mA'] as const;
export const STRIDE=CHANNELS.length;
export type Alarm = { id:number; code:string; text:string; kind:'technical'|'physiological'; priority:1|2|3; started:number; ended:number|null; acknowledged:boolean };
export type Trace = { rate:500; channels:readonly string[]; startMs:number; samples:number[][] };
export type MonitorEvent = {breathing?:ReturnType<SpontaneousBreathing['snapshot']>;bloodGas?:ReturnType<BloodGasModel['snapshot']>;lung?:ReturnType<LungMechanics['snapshot']>;heart?:ReturnType<HeartMechanics['snapshot']>;reflex?:ReturnType<AutonomicReflex['snapshot']>;blood?:ReturnType<BloodVolumeModel['snapshot']>;oxygen?:ReturnType<OxygenTransportModel['snapshot']>;respiration?:ReturnType<RespirationModel['snapshot']>;circulation?:ReturnType<Hemodynamics['snapshot']>;physiology?:ReturnType<CardiorespiratoryModel['snapshot']>;daily?:ReturnType<DailyCheck['snapshot']>;modules?:ReturnType<ModulesEnergy['snapshot']>;ecg?:EcgElectrodeSnapshot;cpr?:ReturnType<CprController['snapshot']>;ibd?:{profile:string;config:IbdConfig};monitorDisplay?:ReturnType<MonitorDisplayController['snapshot']>;monitorSpecials?:ReturnType<MonitorSpecials['snapshot']>; monitoring?:{config:MonitoringConfig;inputs:MonitoringInputs;readings:MonitoringController['readings'];calibrated:boolean[]}; id:string; timeMs:number; isoTime:string; label:string; profile:string; patient:Patient; hr:number|null; lead:Lead|'DE'; gain:number; gainAuto:boolean; speed:number; alarms:Alarm[]; trace:Trace; complete:boolean; postTruncated:boolean; print?:PrintReceipt; pacer?:{state:ReturnType<PacerController['snapshot']>;physiology:ReturnType<PacerController['physiology']>;centralPulse:ReturnType<PacerController['centralPulse']>;moduleId?:ModuleId|null}; aed?:{state:ReturnType<AedController['snapshot']>;inputs:TherapyInputs}; manual?:{state:ReturnType<ManualController['snapshot']>;inputs:TherapyInputs;shock:ManualShock|null} };
export type Action = { at:number; kind:string; value?:unknown };
export type Session = { schema:3|4|5|6|7|8|9|10|11|12|13|14|15|16|17|18|19|20|21|22|23|24|25|26|27;breathing?:ReturnType<SpontaneousBreathing['snapshot']>;bloodGas?:ReturnType<BloodGasModel['snapshot']>;lung?:ReturnType<LungMechanics['snapshot']>;heart?:ReturnType<HeartMechanics['snapshot']>;reflex?:ReturnType<AutonomicReflex['snapshot']>;blood?:ReturnType<BloodVolumeModel['snapshot']>;oxygen?:ReturnType<OxygenTransportModel['snapshot']>;respiration?:ReturnType<RespirationModel['snapshot']>;circulation?:ReturnType<Hemodynamics['snapshot']>;physiology?:ReturnType<CardiorespiratoryModel['snapshot']>;daily?:ReturnType<DailyCheck['snapshot']>;modules?:ReturnType<ModulesEnergy['snapshot']>;therapyRequested?:TherapyInputs;modulePacerOwner?:ModuleId|null;trends?:ReturnType<TrendController['snapshot']>;ecg?:EcgElectrodeSnapshot;deviceConfiguration?:ReturnType<DeviceConfiguration['snapshot']>;cpr?:ReturnType<CprController['snapshot']>;ibd?:ReturnType<IbdController['snapshot']>;monitorDisplay?:ReturnType<MonitorDisplayController['snapshot']>;monitorSpecials?:ReturnType<MonitorSpecials['snapshot']>; monitoringProfile?:string;monitoring?:ReturnType<MonitoringController['snapshot']>; profile:string;manualProfile:string;aedProfile:string; epoch:string; durationMs:number; actions:Action[]; events:MonitorEvent[]; aedJournal:AedEntry[]; shocks:ShockRecord[]; manualJournal:ManualEntry[];manualShocks:ManualShock[];pacerProfile?:string;pacerJournal?:PacerEntry[];pacerPulses?:PacerPulse[];diagnosticProfile?:string;diagnosticJournal?:DiagnosticEntry[];diagnosticRecords?:DiagnosticRecord[];printProfile?:string;printReceipts?:PrintReceipt[];longTermProfile?:string;longTermRecords?:LongTermRecord[] };

/** Pure virtual-time device model. It does not call or claim to emulate the research classifier. */
export class MonitorEngine {
  breathing=new SpontaneousBreathing();breathingEnabled=true;
  setBreathingInputs(patch:Partial<BreathingInputs>){if(!patch||typeof patch!=='object'||Array.isArray(patch))return false;if(!this.breathingEnabled||!this.lungEnabled||!this.bloodGasEnabled||!this.respirationEnabled||!new SpontaneousBreathing().setInputs({...this.breathing.inputs,...patch}))return false;const enabled=patch.enabled??this.breathing.inputs.enabled;if(enabled){if(!this.lung.inputs.enabled)this.setLungInputs({enabled:true});if(!this.bloodGas.inputs.enabled)this.setBloodGasInputs({enabled:true});}this.breathing.setInputs(patch);this.stepPhysiology();this.log('breathing-inputs',patch);return true;}
  private disableBreathing(){if(this.breathingEnabled&&this.breathing.inputs.enabled){this.breathing.setInputs({enabled:false});this.log('breathing-inputs',{enabled:false});}}
  private get breathingActive(){return this.breathingEnabled&&this.breathing.inputs.enabled&&this.lung.inputs.enabled&&this.bloodGas.inputs.enabled;}
  private breathingContext(){return {paCO2:this.bloodGas.frame.paCO2,paO2:this.respiration.frame.arterialO2,pH:this.bloodGas.frame.pH,controlled:this.respiration.inputs.ventilationOn,neuralAvailable:!['vf','asystole'].includes(this.state.patient.rhythm)&&this.circulation.frame.totalOutput>.2,recoverySupply:this.oxygen.inputs.enabled&&this.oxygen.frame.demandMlMin>0?Math.min(1,this.oxygen.frame.actualUptakeMlMin/this.oxygen.frame.demandMlMin):0,inspiratoryFraction:this.lung.inputs.inspiratoryFraction,flowLsec:this.lung.frame.flowLsec};}
  private get spontaneousRate(){return this.breathingActive?this.breathing.frame.rate:this.state.patient.respiration;}
  private get respiratoryDemand(){return this.respiration.inputs.oxygenConsumptionMlMin+(this.breathingActive?this.breathing.frame.oxygenCostMlMin:0);}
  bloodGas=new BloodGasModel();bloodGasEnabled=true;
  setBloodGasInputs(patch:Partial<BloodGasInputs>){if(!this.bloodGasEnabled||!this.respirationEnabled||!this.bloodGas.setInputs(patch))return false;if(patch.enabled===false)this.disableBreathing();if(this.bloodGas.inputs.enabled&&!this.respiration.inputs.enabled)this.setOxygenInputs({enabled:true});this.stepPhysiology();this.log('blood-gas-inputs',patch);return true;}
  sampleBloodGas(){if(this.state.phase!=='monitor'||!this.bloodGasEnabled)return null;this.stepPhysiology();const r=this.respiration.frame,m=this.monitoring,etCO2=m.legacyMeasurements?m.readings.CO2:this.monitorValue('CO2');const etAt=etCO2===null?null:m.legacyMeasurements?r.lastExpirationAt:m.etco2At;const sample=this.bloodGas.sample(this.now,r.arterialO2,etCO2,etAt);if(sample){this.log('blood-gas-sample');this.markEvent('Blutgasanalyse · simulierte arterielle Probe',false);}return sample;}
  private bloodGasContext(){const r=this.respiration.inputs,m=this.lungEnabled&&this.lung.inputs.enabled&&this.heart.inputs.enabled?this.lung.frame:undefined,rate=r.ventilationOn?r.ventilationRate:this.spontaneousRate,vt=rate>0&&r.airwayOpen?(m&&(m.controlled||m.spontaneous)?m.expiredTidalVolumeMl:(r.ventilationOn?r.ventilationTidalVolumeMl:r.tidalVolumeMl)*(1-r.leakFraction)):0;return {cardiacOutputLMin:this.circulation.frame.totalOutput,alveolarVentilationMlMin:Math.max(0,vt-r.deadSpaceMl-(m&&(m.controlled||m.spontaneous)?m.extraDeadSpaceMl:0))*(m?.spontaneous&&rate>0?(m.spontaneousRate??0):rate),frcMl:r.frcMl,oxygenDemandMlMin:this.respiratoryDemand,shuntFraction:m?.shuntFraction??(this.heart.inputs.enabled?this.heart.frame.shuntFraction:0)};}
  lung=new LungMechanics();lungEnabled=true;
  setLungInputs(patch:Partial<LungInputs>){if(!this.lungEnabled||!this.heartEnabled||!this.respirationEnabled||!this.lung.setInputs(patch))return false;if(patch.enabled===false)this.disableBreathing();if(this.lung.inputs.enabled&&!this.heart.inputs.enabled)this.setHeartInputs({enabled:true});this.stepPhysiology();this.log('lung-inputs',patch);return true;}
  private disableLung(){this.disableBreathing();if(this.lungEnabled&&this.lung.inputs.enabled){this.lung.setInputs({enabled:false});this.log('lung-inputs',{enabled:false});}}
  private lungContext(){const r=this.respiration.inputs;return {ventilationOn:r.ventilationOn,rate:r.ventilationOn?r.ventilationRate:this.spontaneousRate,targetTidalVolumeMl:r.ventilationTidalVolumeMl,airwayOpen:r.airwayOpen,leakFraction:r.leakFraction,edemaShuntFraction:this.heart.inputs.enabled?this.heart.frame.shuntFraction:0,...(this.breathingActive?{spontaneous:{pressureCmH2O:this.breathing.frame.musclePressureCmH2O,breathIndex:this.breathing.frame.breathIndex,inspiration:this.breathing.frame.inspiration}}:{})};}

  heart=new HeartMechanics();heartEnabled=true;
  setHeartInputs(patch:Partial<HeartInputs>){if(!this.heartEnabled||!this.bloodEnabled||!this.circulationEnabled||!this.heart.setInputs(patch))return false;if(patch.enabled===false)this.disableLung();if(this.heart.inputs.enabled&&!this.blood.inputs.enabled)this.setBloodInputs({enabled:true});this.stepPhysiology();this.log('heart-inputs',patch);return true;}
  private disableHeart(){this.disableLung();if(this.heartEnabled&&this.heart.inputs.enabled){this.heart.setInputs({enabled:false});this.log('heart-inputs',{enabled:false});}}
  private heartContext(){const ref=this.circulation.reference(this.state.patient),b=this.blood.frame;return {volumeMl:this.blood.inputs.enabled?b.volumeMl:this.respiration.inputs.bloodVolumeMl,recruitedVolumeMl:b.recruitedVolumeMl,lungWaterMl:b.lungWaterMl??0,referenceVolumeMl:this.blood.referenceVolumeMl,referenceRate:ref.rate,referenceStrokeMl:ref.strokeVolumeMl,referencePressure:ref.meanPressure,meanPressure:this.circulation.frame.meanPressure,...(this.lungEnabled&&this.lung.inputs.enabled&&this.heart.inputs.enabled?{pleuralPressureMmHg:this.lung.frame.pleuralPressureMmHg,alveolarPressureMmHg:this.lung.frame.alveolarPressureMmHg,pulmonaryResistanceFactor:this.lung.frame.pulmonaryResistanceFactor}:{}),contractility:this.circulation.inputs.contractility};}
  private applyHeartFilling(){const f=this.heart.frame,ref=this.circulation.reference(this.state.patient);Object.assign(this.blood.frame,{meanSystemicFillingPressureMmHg:f.meanSystemicFillingPressure,rightAtrialPressureMmHg:f.rightAtrialPressure,preloadFactor:f.venousReturnLMin/(ref.rate*ref.strokeVolumeMl/1000)});}

  reflex=new AutonomicReflex();reflexEnabled=true;
  setReflexInputs(patch:Partial<ReflexInputs>){if(!this.reflexEnabled||!this.bloodEnabled||!this.circulationEnabled||!this.reflex.setInputs(patch))return false;if(this.reflex.inputs.enabled&&!this.blood.inputs.enabled)this.setBloodInputs({enabled:true});this.stepPhysiology();this.log('reflex-inputs',patch);return true;}
  private get intrinsicPatient(){return this.reflexEnabled?this.reflex.patient(this.state.patient):this.state.patient;}
  private reflexContext(){return {meanPressure:this.circulation.frame.meanPressure,referencePressure:this.circulation.reference(this.state.patient).meanPressure,baselineRate:this.state.patient.rate,rhythm:this.state.patient.rhythm};}
  blood=new BloodVolumeModel();bloodEnabled=true;
  setBloodInputs(patch:Partial<BloodInputs>){if(!this.bloodEnabled||!this.circulationEnabled||!this.respirationEnabled||!this.oxygenEnabled||!this.blood.setInputs(patch,{volumeMl:this.respiration.inputs.bloodVolumeMl,haemoglobinGdl:this.respiration.inputs.haemoglobinGdl}))return false;if(this.blood.inputs.enabled&&!this.oxygen.inputs.enabled)this.setOxygenInputs({enabled:true});if(patch.enabled===false)this.disableHeart();if(patch.enabled===false&&this.reflexEnabled&&this.reflex.inputs.enabled){this.reflex.setInputs({enabled:false});this.log('reflex-inputs',{enabled:false});}this.stepPhysiology();this.log('blood-inputs',patch);return true;}
  bloodCommand(command:BloodCommand){if(!this.bloodEnabled)return false;this.stepPhysiology();if(!this.blood.command(command,this.now))return false;this.stepPhysiology();this.log('blood-command',command);return true;}
  oxygen=new OxygenTransportModel();oxygenEnabled=true;
  private oxygenContext(){const r=this.respiration;return {cardiacOutputLMin:this.circulation.frame.totalOutput,arterialO2MmHg:r.frame.arterialO2,arterialSaturation:oxygenSaturation(r.frame.arterialO2),haemoglobinGdl:this.bloodEnabled&&this.blood.inputs.enabled?this.blood.frame.haemoglobinGdl:r.inputs.haemoglobinGdl,demandMlMin:this.respiratoryDemand};}
  setOxygenInputs(patch:Partial<OxygenInputs>){if(!this.oxygenEnabled||!this.circulationEnabled||!this.respirationEnabled||!this.oxygen.setInputs(patch))return false;if(this.oxygen.inputs.enabled&&!this.respiration.inputs.enabled){this.respiration.setInputs({enabled:true});this.log('respiration-inputs',{enabled:true});}if(patch.enabled===false&&this.bloodEnabled&&this.blood.inputs.enabled){this.blood.setInputs({enabled:false});this.log('blood-inputs',{enabled:false});this.disableHeart();if(this.reflexEnabled&&this.reflex.inputs.enabled){this.reflex.setInputs({enabled:false});this.log('reflex-inputs',{enabled:false});}}this.stepPhysiology();this.log('oxygen-inputs',patch);return true;}
  respiration=new RespirationModel();respirationEnabled=true;
  setRespirationInputs(patch:Partial<RespirationInputs>){if(!patch||typeof patch!=='object')return false;if(this.bloodEnabled&&this.blood.inputs.enabled&&(Object.hasOwn(patch,'haemoglobinGdl')||Object.hasOwn(patch,'bloodVolumeMl')))return false;if(!this.respirationEnabled||!this.respiration.setInputs(patch))return false;if(patch.enabled===false)this.disableHeart();if(patch.enabled===false&&this.bloodGas.inputs.enabled){this.bloodGas.setInputs({enabled:false});this.log('blood-gas-inputs',{enabled:false});}if(patch.enabled===false&&this.bloodEnabled&&this.blood.inputs.enabled){this.blood.setInputs({enabled:false});this.log('blood-inputs',{enabled:false});if(this.reflexEnabled&&this.reflex.inputs.enabled){this.reflex.setInputs({enabled:false});this.log('reflex-inputs',{enabled:false});}}if(patch.enabled===false&&this.oxygenEnabled&&this.oxygen.inputs.enabled){this.oxygen.setInputs({enabled:false});this.log('oxygen-inputs',{enabled:false});}this.stepPhysiology();this.log('respiration-inputs',patch);return true;}
  physiology=new CardiorespiratoryModel();physiologyEnabled=true;circulation=new Hemodynamics();circulationEnabled=true;
  setCirculationInputs(patch:Partial<CirculationInputs>){if(this.heartEnabled&&this.heart.inputs.enabled&&Object.hasOwn(patch,'preload'))return false;if(!this.circulation.setInputs(patch))return false;if(this.now===0){const inputs={...this.circulation.inputs};this.circulation.reset();this.circulation.setInputs(inputs);this.physiology.reset();}this.stepPhysiology();this.log('circulation-inputs',patch);return true;}
  private get pacedPatient(){if(!this.pacer.engaged||['aed','manual'].includes(this.state.mode))return this.intrinsicPatient;const v=this.pacer.physiology(this.now,this.intrinsicPatient);return {...this.intrinsicPatient,pulsePresent:v.pulsePresent,pulse:v.pulse};}
  private stepPhysiology(){
    this.manual.coupled=this.physiologyEnabled;this.pacer.coupled=this.physiologyEnabled;
    if(!this.physiologyEnabled){this.circulationEnabled=false;return;}
    const paced=this.pacer.engaged&&!['aed','manual'].includes(this.state.mode)?this.pacer.ventricular:undefined;
    if(this.reflexEnabled&&(this.reflex.inputs.enabled||this.reflex.frame.engaged))this.reflex.advance(this.now,this.reflexContext());
    const regulation=this.reflexEnabled&&this.reflex.frame.engaged?this.reflex.frame:undefined;
    if(this.breathingEnabled&&(this.breathing.inputs.enabled||this.breathing.frame.active))this.breathing.advance(this.now,this.breathingContext());
    if(this.lungEnabled)this.lung.advance(this.now,this.lungContext());const activeLung=this.lungEnabled&&this.lung.inputs.enabled&&this.heart.inputs.enabled?this.lung:undefined;
    const activeHeart=this.heartEnabled&&this.heart.inputs.enabled&&this.blood.inputs.enabled?this.heart:undefined;
    if(this.bloodEnabled)this.blood.advance(this.now,regulation&&this.blood.inputs.enabled?regulation.venousFraction:activeHeart?0:undefined,activeHeart?{filtrationMlMin:activeHeart.frame.filtrationMlMin,lymphMlMin:activeHeart.frame.lymphMlMin}:undefined);
    if(this.heartEnabled)this.heart.advance(this.now,this.heartContext());if(activeHeart)this.applyHeartFilling();
    const blood=this.bloodEnabled&&this.blood.inputs.enabled?this.blood.frame:undefined;
    if(this.circulationEnabled)this.circulation.advance(this.now,this.intrinsicPatient,paced,this.physiology.frame.cprFlow,this.cprEnabled?this.cpr.inputs:undefined,blood,regulation,activeHeart);
    if(activeHeart){this.heart.advance(this.now,this.heartContext());this.applyHeartFilling();}if(activeLung)this.lung.advance(this.now,this.lungContext());
    if(regulation)this.reflex.advance(this.now,this.reflexContext());
    this.physiology.advance(this.now,this.circulationEnabled?this.circulation.patient(this.state.patient):this.pacedPatient,paced,this.cprEnabled&&!this.cpr.inputs.running?this.cpr.bars:[],this.cprEnabled?this.cpr.inputs:undefined,this.circulationEnabled?this.circulation.frame.totalOutput/this.circulation.frame.referenceOutput:undefined);
    if(this.circulationEnabled){const f=this.circulation.frame;Object.assign(this.physiology.frame,{pleth:f.pleth,pressureShape:f.pressureShape,electricalAt:f.electricalAt===null?null:f.electricalAt/1000,mechanicalAt:f.mechanicalAt===null?null:f.mechanicalAt/1000,pulseAt:f.pulseAt===null?null:f.pulseAt/1000});this.monitoring.circulation=this.circulation;}
    if(this.respirationEnabled){
      const metabolic=this.oxygenEnabled&&this.oxygen.inputs.enabled?this.oxygen.frame.actualUptakeMlMin:undefined;
      if(this.oxygenEnabled)this.oxygen.advance(this.now,this.oxygenContext());
      if(this.bloodGasEnabled&&(this.bloodGas.inputs.enabled||this.bloodGas.frame.active))this.bloodGas.advance(this.now,this.bloodGasContext());
      this.respiration.advance(this.now,this.spontaneousRate,this.circulationEnabled?this.circulation.frame.totalOutput/this.circulation.frame.referenceOutput:this.physiology.frame.flow,metabolic,blood?{volumeMl:blood.volumeMl,haemoglobinGdl:blood.haemoglobinGdl}:undefined,activeHeart?{shuntFraction:activeLung?.frame.shuntFraction??activeHeart.frame.shuntFraction,venousContentMlDl:this.oxygen.frame.estimatedVenousContentMlDl??(1.34*(blood?.haemoglobinGdl??15)*.75)}:undefined,activeLung?activeLung.frame:undefined,this.bloodGasEnabled&&this.bloodGas.inputs.enabled?this.bloodGas.frame:undefined);
      if(this.bloodGasEnabled&&(this.bloodGas.inputs.enabled||this.bloodGas.frame.active))this.bloodGas.advance(this.now,this.bloodGasContext());
      if(this.oxygenEnabled)this.oxygen.advance(this.now,this.oxygenContext());
      if(this.respiration.inputs.enabled){const r=this.respiration.frame;Object.assign(this.physiology.frame,{capno:r.capno,co2:r.endTidalCO2,spo2:r.saturation,ventilating:r.respiration>0});}
    }
    if(this.breathingEnabled&&(this.breathing.inputs.enabled||this.breathing.frame.active))this.breathing.advance(this.now,this.breathingContext());
    this.monitoring.breathing=this.breathingActive?this.breathing:null;this.monitoring.bloodGas=this.bloodGasEnabled&&this.bloodGas.inputs.enabled?this.bloodGas:null;this.monitoring.lung=activeLung??null;this.monitoring.heart=activeHeart??null;this.monitoring.reflex=regulation?this.reflex:null;this.monitoring.blood=blood?this.blood:null;this.monitoring.oxygen=this.oxygenEnabled&&this.oxygen.inputs.enabled?this.oxygen:null;
    this.monitoring.respiration=this.respirationEnabled&&this.respiration.inputs.enabled?this.respiration:null;this.monitoring.basicExpiration=this.physiology.lastExpiration;this.monitoring.physiology=this.physiology.frame;this.monitoring.pressureSites=this.ibdEnabled?this.ibd.config.sites:null;
  }
  get startupLight(){return this.state.phase==='boot'&&this.now<this.bootUntil-CLASSIC.bootMs+250&&!(this.dailyEnabled&&this.daily.inputs.selfTestFault);}
  daily=new DailyCheck();dailyEnabled=true;private paddleHeld={left:false,right:false};onPaddleTone:()=>void=()=>{};
  dailyContext(full=false):CheckContext{const m=this.modules,ids=['M',m.boxId,m.defiId].filter((id):id is ModuleId=>id!==null),units=ids.map(id=>m.unit(id)),b=m.boxId;
    return {now:this.now,epoch:this.epoch,phase:this.state.phase,mode:this.state.mode,ir:m.link('box')==='ir'&&m.link('defi')==='ir',radio:m.link('box')==='radio'&&m.link('defi')==='radio',allOn:units.length===3&&units.every(u=>u.on),anyOn:m.units.some(u=>u.on),external:m.external('M'),charging:m.external('M')&&units.every(u=>m.external(u.id)&&u.battery.present&&u.battery.health==='ok'&&u.battery.temperature<=50),batteries:units.map(u=>({...u.battery})),runtime:!m.docks.box&&!m.docks.defi&&b&&m.unit('M').on&&m.unit(b).on&&!m.external('M')&&!m.external(b)?(m.runtime('M')??0)+(m.runtime(b)??0):null,storage:this.longTerm.storage,boxId:m.boxId,defiId:m.defiId,modules:full?m.snapshot():null};
  }
  private tickDaily(){if(!this.dailyEnabled)return;if(this.daily.active||this.daily.printing||this.ibd.active)this.daily.tick(this.dailyContext(),!!this.ibd.active,this.ibd.config.speed);if(this.ibd.active&&this.daily.printerIssue())this.stopIbdPrint('printer-fault');}
  restoreDaily(value:unknown){if(!this.daily.restore(value))return false;this.log('daily-baseline',this.daily.persistent());return true;}
  dailyCommand(c:DailyCommand){if(!this.dailyEnabled||!c||typeof c!=='object')return false;this.tickDaily();this.settleModuleEnergy();let ok=false;const before=JSON.stringify({route:this.daily.inputs.route,valid:this.daily.testContactValid,isolated:this.daily.isolated});
    if(c.kind==='inputs')ok=this.daily.setInputs(c.patch,this.now);
    else if(c.kind==='accessory')ok=this.daily.setAccessory(c.id,c.patch);
    else if(c.kind==='start'&&!this.pacer.configured&&!['charging','ready'].includes(this.manual.state.phase)&&!['charging','ready','analysing'].includes(this.aed.state.phase))ok=this.daily.start(this.dailyContext(),c.meta);
    else if(c.kind==='inspect')ok=this.daily.inspect(c.id,this.dailyContext());
    else if(c.kind==='finish')ok=!!this.daily.finish(this.dailyContext(true),c.abort);
    else if(c.kind==='print'&&!this.ibd.active)ok=this.daily.startPrint(this.dailyContext());
    else if(c.kind==='load-paper'){if(this.daily.inputs.coverOpen)ok=this.daily.setInputs({paperMm:22000,paperReversed:false,endMark:false,paperJam:false},this.now);else this.daily.notice='Druckerklappe zum Rollenwechsel öffnen';}
    else if(c.kind==='paddle'&&['left','right'].includes(c.side)&&typeof c.pressed==='boolean'&&this.daily.active&&this.daily.inputs.therapy==='paddles'){
      const working=this.daily.paddle(c.side,c.pressed);this.paddleHeld[c.side]=c.pressed&&working;if(working&&c.pressed)this.onPaddleTone();if(this.paddleHeld.left&&this.paddleHeld.right&&this.state.mode==='manual'&&this.daily.testContactValid)this.manual.pressShock(this.now);else this.manual.releaseShock();ok=true;
    }
    if(!ok){this.log('daily-command',c);return false;}const after=JSON.stringify({route:this.daily.inputs.route,valid:this.daily.testContactValid,isolated:this.daily.isolated});if(before!==after){if(['charging','ready'].includes(this.manual.state.phase))this.manual.cancel(this.now,'Prüfaufbau geändert · erneut laden');this.paddleHeld={left:false,right:false};this.manual.releaseShock();}this.updateModules();this.tickDaily();this.log('daily-command',c);return true;
  }

  modulesEnabled=true;modules=new ModulesEnergy();modulePacerOwner:ModuleId|null=null;therapyRequested:TherapyInputs={padsConnected:false,impedance:70,moduleAvailable:true,moduleLink:'compact',disturbed:false};
  private moduleBox:ModuleId|null=null;private moduleBoxWasOn=false;private boxBootUntil=0;private moduleLinkSignature='';
  get boxLink(){return !this.modulesEnabled||this.modules.connected('box');}
  get defiLink(){return !this.modulesEnabled||this.modules.connected('defi');}
  get pacerLink(){return this.defiLink&&(!this.pacer.configured||this.modulePacerOwner===null||this.modules.defiId===this.modulePacerOwner);}
  get boxReady(){return !this.modulesEnabled||this.modules.boxOn&&this.now>=this.boxBootUntil;}
  get acquisitionBox(){return this.moduleBox;}
  monitorValue(p:Parameter){return p==='HF'?this.state.hr:!this.boxLink?null:this.monitoring.readings[p]??null;}
  get etco2AgeMs(){const at=this.monitoring.etco2At;return this.monitorValue('CO2')===null||at===null?null:this.now-at;}
  private get localTherapy():TherapyInputs{if(this.dailyEnabled&&this.daily.isolated)return {...this.therapyRequested,padsConnected:false,moduleAvailable:false};return !this.modulesEnabled?this.aed.inputs:{...this.therapyRequested,moduleAvailable:this.therapyRequested.moduleAvailable&&(this.modulePacerOwner&&this.pacer.configured?this.modules.unit(this.modulePacerOwner).on:this.modules.defiOn),moduleLink:this.modules.docks.defi?'compact':'wireless'};}
  private get pacerPatient(){return this.modulesEnabled&&!this.modules.boxToDefi(this.modulePacerOwner??this.modules.defiId)?{...this.intrinsicPatient,connected:false}:this.intrinsicPatient;}
  private boxHr(){const p=this.state.patient,de=!(this.dailyEnabled&&this.daily.isolated)&&this.modules.boxToDefi()&&this.modules.defiOn&&this.therapyRequested.moduleAvailable&&this.therapyRequested.padsConnected&&this.therapyRequested.impedance>15&&this.therapyRequested.impedance<=600&&!this.therapyRequested.disturbed;if(!this.boxReady||this.now<this.boxBootUntil+2000||!(this.ecg.monitoringClean(p.connected,this.diagnostic.inputs,this.now)||de)||p.rhythm==='vf')return null;if(p.rhythm==='asystole')return this.now-this.rhythmSince>=5000?0:null;return this.circulationEnabled?this.circulation.frame.heartRate:this.pacer.engaged?this.pacer.physiology(this.now,p).hr:Math.round(p.rate);}
  boxStatus(){const values={...this.monitoring.readings,HF:this.modulesEnabled?this.boxHr():this.state.hr},alarms:string[]=[];
    if(this.modulesEnabled&&this.boxReady){if(!this.state.patient.connected)alarms.push('EKG-Elektr. lose');for(const k of LIMIT_KEYS){const l=this.monitoring.config.limits[k],v=k==='HF'?values.HF:this.monitoring.value(k,this.state.nibpResult);if(l.enabled&&v!==null&&v!==undefined&&(l.low!==null&&v<l.low||l.high!==null&&v>l.high))alarms.push(k+' Grenzwert');}const id=this.modules.boxId;if(id&&this.modules.unit(id).battery.percent<20)alarms.push('Ladestand niedrig (P-Box)');}
    return {id:this.modules.boxId,on:this.modules.boxOn,ready:this.boxReady,connected:this.boxLink,values:this.boxReady?values:Object.fromEntries(PARAMETERS.map(k=>[k,null])),alarms,audible:this.modulesEnabled&&this.modules.boxOn&&!this.boxLink&&alarms.length>0&&!this.monitoring.config.covert,runtime:this.modules.boxId?this.modules.runtime(this.modules.boxId):0};
  }
  restoreModules(value:unknown){if(!this.modules.restore(value))return false;this.log('module-baseline',this.modules.persistent());return true;}
  moduleCommand(command:ModuleCommand){if(!this.modulesEnabled||!this.modules.command(command,this.now))return false;this.log('module-command',command);this.updateModules();return true;}
  requestPairing(){if(!this.modulesEnabled)return;this.moduleCommand({kind:'pair-request'});this.monitorMenu.close();}
  private moduleResetting=false;
  private moduleLoad(){return {brightness:this.configuration.system.brightness,printing:!!this.ibd.active||this.dailyEnabled&&!!this.daily.printing,charging:this.manual.state.phase==='charging'||this.aed.state.phase==='charging',pacing:this.pacer.active,currentMa:this.pacer.state.currentMa,frequency:this.pacer.state.frequency,defi:this.modules.defiId,pacer:this.modulePacerOwner??this.modules.defiId};}
  private settleModuleEnergy(){if(this.modulesEnabled&&!this.moduleResetting)this.modules.advanceTo(this.now,this.moduleLoad());}
  private updateModules(){if(!this.modulesEnabled)return;const m=this.modules,s=this.state;
    m.advanceTo(this.now,this.moduleLoad());
    const nextBox=m.boxId,on=m.boxOn;
    if(nextBox!==this.moduleBox||on!==this.moduleBoxWasOn){
      if(this.moduleBoxWasOn){this.longTerm.finish(nextBox!==this.moduleBox?'patient-box-change':!m.unit('M').on?'power-off':'patient-box-off');this.trends.finish();}
      const changed=this.moduleBox!==null&&nextBox!==this.moduleBox;this.moduleBox=nextBox;this.moduleBoxWasOn=on;
      if(!on||changed){this.monitoring.stop(this.now);this.state.nibpResult=null;for(const k of PARAMETERS)this.monitoring.readings[k]=null;this.monitoring.calibrated.fill(false);}
      if(on){this.boxBootUntil=this.now+CLASSIC.bootMs;this.monitoring.invalidateCapno(this.boxBootUntil);this.longTerm.start(this.now,this.epoch);if(this.trendsEnabled&&this.longTerm.current){this.lastTrendCuff=-1;this.trends.start(this.longTerm.current,this.trendUnits());}}
    }
    if(m.unit('M').on&&s.phase==='off'){this.power();return;}
    if(!m.unit('M').on&&s.phase!=='off')this.monitorPowerOff('monitor-power-loss');
    const signature=String(this.boxLink)+'/'+String(this.defiLink)+'/'+m.link('defi')+'/'+String(m.boxToDefi());
    if(signature!==this.moduleLinkSignature){this.moduleLinkSignature=signature;this.rateSince=this.now;this.diagnostic.invalidate();this.manual.invalidateQrs(this.now);this.syncEcgQuality();}
    const requested={...this.therapyRequested,...(this.dailyEnabled&&this.daily.isolated?{padsConnected:this.daily.testContactValid,impedance:50,disturbed:false}:{}),moduleAvailable:this.therapyRequested.moduleAvailable&&this.defiLink,moduleLink:(m.link('defi')==='radio'?'wireless':this.therapyRequested.moduleLink) as TherapyInputs['moduleLink']};
    this.manual.testMode=this.dailyEnabled&&this.daily.isolated;
    const aedRequested=this.manual.testMode?{...requested,padsConnected:false}:requested;
    if(Object.keys(aedRequested).some(k=>aedRequested[k as keyof TherapyInputs]!==this.aed.inputs[k as keyof TherapyInputs]))this.aed.setInputs(aedRequested,this.now);
    if(Object.keys(requested).some(k=>requested[k as keyof TherapyInputs]!==this.manual.inputs[k as keyof TherapyInputs]))this.manual.setInputs(requested,this.now);
    this.pacer.tick(this.now,this.pacerPatient,this.localTherapy,this.modulePacerOwner?m.unit(this.modulePacerOwner).on:m.defiOn);
    if(this.pacer.configured&&!(this.modulePacerOwner?m.unit(this.modulePacerOwner).on:m.defiOn))this.pacer.stop(this.now,'defi-power-loss');if(!this.pacer.configured)this.modulePacerOwner=null;
    this.stepPhysiology();if(s.phase!=='monitor'&&this.boxReady){s.nibpResult=this.monitoring.tick(this.now,this.physiologicalPatient,this.boxHr(),s.nibpResult,true);if(this.now%1000===0)this.monitoring.collectTrend(this.now,s.nibpResult,PARAMETERS.filter(k=>this.monitoring.outOfRange(k,s.nibpResult)));}
    if(s.phase==='monitor'&&this.now%100===0){
      this.condition('module-box',!this.boxLink,'Keine Verbindung zur Patientenbox','technical',3,1000);
      this.condition('module-defi',!this.defiLink,'Keine Verbindung zum Defibrillator','technical',3,1000);
      this.condition('module-pacer',this.pacer.active&&(!this.pacerLink||m.defiId!==null&&m.unit(m.defiId).battery.percent<2),'Schrittmacher prüfen','technical',3,0);
      for(const id of ['M',m.boxId,m.defiId].filter((id):id is ModuleId=>id!==null)){const u=m.unit(id),visible=id==='M'||id===m.boxId&&this.boxLink||id===m.defiId&&this.defiLink,label=id==='M'?'Monitor':u.kind==='box'?'P-Box':'Defi';
        this.condition('module-low-'+id,visible&&u.battery.present&&u.battery.health==='ok'&&u.battery.percent<20,'Ladestand niedrig ('+label+')','technical',2,0);
        this.condition('module-battery-'+id,visible&&(!u.battery.present||u.battery.health==='defective'),(!u.battery.present?'Akku fehlt':'Akku defekt')+' ('+label+')','technical',2,0);
        this.condition('module-hot-'+id,visible&&m.external(id)&&u.battery.temperature>50,'Laden unterbrochen ('+label+') · Temperatur','technical',2,0);
      }
    }
  }
  private monitorPowerOff(reason:string){
    if(this.cprEnabled){this.cpr.setMode('AUS',this.now);this.cpr.tick(this.now,{operating:false,mode:this.state.mode,analysis:false,readyAt:null,shocks:this.totalShocks,covert:false});}
    this.specials.silence();if(!this.modulesEnabled||!this.modules.boxOn){this.monitoring.stop(this.now);this.longTerm.finish(reason);if(this.trendsEnabled)this.trends.finish();}
    this.printer.cancel();this.diagnostic.leave(this.now);this.aed.leave(this.now);this.manual.leave(this.now);this.state.powered=false;this.state.phase='off';this.state.hr=null;this.state.mutedUntil=0;this.state.shutdownUntil=0;this.state.menu=null;this.trendView=false;this.pendingPacerAction=null;
    this.stopIbdPrint(reason);for(const a of this.alarms)if(a.ended===null)a.ended=this.now;this.conditionSince.clear();this.finishEvents(true);
  }

  trendsEnabled=true;trends=new TrendController();private lastTrendCuff=-1;
  trendUnits():TrendRecord['units']{return {co2:this.monitoring.config.co2Unit,sphb:this.monitorDisplay.config.sphbUnit};}
  setTrendConfig(c:TrendConfig){if(!this.trendsEnabled||!this.trends.setConfig(c))return false;this.log('trend-config',c);return true;}
  openTrends(){if(this.state.phase!=='monitor'||this.state.mode!=='monitor'||this.state.shutdownUntil||this.pendingPacerAction)return false;this.closeDiagnostic();this.closeLongTerm();this.cuffCommand('close');this.monitorMenu.close();this.trendView=true;this.state.frozen=false;this.state.focus=-1;this.log('trend-open');return true;}
  closeTrends(){this.trendView=false;this.log('trend-close');}
  trendCommand(command:'page'|'scroll'|'table'|'latest',value=1){if(command==='latest'){this.trends.view.from=null;this.trends.view.offset=0;}else if(command==='table')this.trends.view.table=!this.trends.view.table;else if(command==='page')this.trends.page(value);else this.trends.scroll(value);this.log('trend-command',{command,value});}
  onTrendPrint:(kind:'page'|'history')=>void=()=>{};
  private updateTrends(){if(!this.trendsEnabled||!this.trends.due(this.now))return;
    const s=this.state,m=this.monitoring,p=this.physiologicalPatient,ready=this.modulesEnabled?this.boxReady:s.phase==='monitor',storage=this.longTerm.storage==='ready',input=m.inputs;
    const values=TREND_KEYS.map(k=>k==='HF'?(this.modulesEnabled?this.boxHr():s.hr):m.trendValue(k as Parameter,this.now)),quality=values.map(v=>v===null?1:0) as TrendSample['quality'],pressures:TrendSample['pressures']=[null,null,null,null,null];
    const technical=(k:string)=>{if(k==='CPR')return this.cpr.seen&&(!this.cpr.inputs.cable||!this.cpr.inputs.module||this.cpr.inputs.sensor!=='ready');if(k==='HF')return p.connected&&(!this.ecg.monitoringClean(true,this.diagnostic.inputs,this.now))||!p.connected&&Object.values(this.ecg.seen).some(Boolean);if(['SpO2','PP','PI','SpCO','SpHb','SpMet'].includes(k))return input.oximeter!=='valid'||m.seen.ox&&!p.oximeterConnected;if(k==='CO2'||k==='AF')return input.co2!=='valid'||m.seen.co2&&!p.capnoConnected;if(k==='T1'||k==='T2'){const i=Number(k[1])-1;return m.seen.temp[i]&&!input.temperature[i].connected;}if(/^P[1-4]$/.test(k)){const i=Number(k[1])-1;return m.pressureSeen[i]&&(!input.pressure[i].connected||!m.calibrated[i]);}return k==='NIBD'&&!!m.cuff.error;};
    for(let n=0;n<TREND_KEYS.length;n++)if(values[n]===null&&technical(TREND_KEYS[n]))quality[n]=2;
    const cuff=s.nibpResult;if(cuff&&cuff.time>this.lastTrendCuff){this.lastTrendCuff=cuff.time;pressures[0]={sys:cuff.systolic,dia:cuff.diastolic,mean:(cuff.systolic+2*cuff.diastolic)/3,at:cuff.time};values[3]=pressures[0].mean;quality[3]=0;}else{values[3]=null;quality[3]=m.cuff.error?2:1;}
    for(let i=0;i<4;i++){const n=12+i,mean=this.pressureMean(i,true),valid=m.calibrated[i]&&input.pressure[i].connected&&!input.pressure[i].atmosphere&&mean!==null;if(valid){pressures[i+1]={...m.pressureValues(i),mean:mean!,at:this.now};values[n]=mean;quality[n]=0;}else {values[n]=null;quality[n]=technical(TREND_KEYS[n])?2:1;}}
    if(!ready||!storage){values.fill(null);quality.fill(storage?1:2);pressures.fill(null);}
    const alarmed=PARAMETERS.filter(k=>m.outOfRange(k,s.nibpResult)&&values[TREND_KEYS.indexOf(k)]!==null);
    this.trends.feed(this.now,{values,quality,pressures,alarmed},this.trendUnits());
  }

  ecgEnabled=true;ecg=new EcgElectrodes();
  ecgHfSource(){return this.ecg.monitoringClean(this.boxLink&&this.state.patient.connected,this.diagnostic.inputs,this.now)?'II':this.aed.contactValid()&&!this.aed.inputs.disturbed?'DE':null;}
  ecgSnapshot(){return this.ecg.snapshot(this.now,this.boxLink&&this.state.patient.connected,this.diagnostic.inputs,this.aed.contactValid(),this.aed.inputs.disturbed,this.state.lead);}
  private syncEcgQuality(){const p=this.state.patient,c=this.diagnostic.inputs;this.pacer.sensingOverride=this.ecgEnabled?this.ecg.monitoringClean((!this.modulesEnabled||this.modules.boxToDefi(this.modulePacerOwner??this.modules.defiId))&&p.connected,c,this.now):null;this.diagnostic.signalQualityOverride=this.ecgEnabled?this.boxLink&&this.diagnostic.validLeads(p).every(Boolean)&&ELECTRODES.every(e=>this.ecg.artifacts[e]==='none'&&this.now>=this.ecg.recoveryUntil[e])&&!c.disturbed:null;this.diagnostic.signalSnapshot=this.ecgEnabled?()=>this.ecgSnapshot():null;}
  setEcgArtifacts(patch:Partial<Record<Electrode,Artifact>>){if(!this.ecgEnabled||!this.ecg.setArtifacts(patch,this.now))return false;this.diagnostic.invalidate();if(Object.keys(patch).some(e=>LIMB_ELECTRODES.includes(e as typeof LIMB_ELECTRODES[number])))this.rateSince=this.now;this.syncEcgQuality();this.log('ecg-artifacts',patch);return true;}
  autoEcgLead(pacer=false){return this.ecgEnabled?this.ecg.autoLead(pacer?'II':this.state.lead,this.boxLink&&this.state.patient.connected,this.diagnostic.inputs,this.aed.contactValid()):!this.monitorLeadAvailable(this.state.lead)&&this.aed.contactValid()?'DE':this.state.lead;}

  browser:DeviceBrowser|null=null;configuration!:DeviceConfiguration;configurationEnabled=true;recordDeviceAction(kind:string,value:unknown){this.log(kind,value);}
  private manualConfigurationApplied=false;
  private cprTickAt=-Infinity;cpr=new CprController();cprEnabled=true;onCprTone:(t:CprTone)=>void=()=>{};onCprVoice:(v:CprVoice)=>void=()=>{};
  setCprConfig(c:CprConfig){if(!this.cpr.setConfig(c,this.now))return false;this.aed.cprMs=c.interval*1000;this.log('cpr-config',c);return true;}
  setCprInputs(p:Partial<CprInputs>){if(!this.cpr.setInputs(p,this.now))return false;this.log('cpr-inputs',p);return true;}
  setMetronome(mode:MetronomeMode){if(!this.cprEnabled||this.state.phase!=='monitor'||mode!=='AUS'&&!['manual','aed'].includes(this.state.mode))return false;if(!this.cpr.setMode(mode,this.now))return false;this.log('cpr-metronome',mode);return true;}
  compressCpr(){if(!this.cprEnabled||this.state.phase!=='monitor'||this.state.mode==='pacer')return false;const ok=this.cpr.compression(this.now);if(ok)this.log('cpr-compression');return ok;}
  testCprModule(){if(!this.cprEnabled||this.state.phase!=='monitor')return false;this.cpr.moduleTest(this.now);this.log('cpr-test');return true;}
  cprVoiceEligible(){const c=this.cpr,s=this.state,ready=s.mode==='manual'?this.manual.state.readyAt:s.mode==='aed'?this.aed.state.readyAt:null;return this.cprEnabled&&this.boxLink&&this.boxReady&&s.phase==='monitor'&&s.mode!=='pacer'&&!this.monitoring.config.covert&&!(s.mode==='aed'&&this.aed.state.phase==='analysing')&&ready===null&&c.state.phase!=='ventilation'&&c.voiceAllowed;}
  private updateCpr(){if(!this.cprEnabled||!this.enhancedMonitoring||this.cprTickAt===this.now)return;this.cprTickAt=this.now;const s=this.state,c=this.cpr;c.onTone=t=>this.onCprTone(t);c.onVoice=v=>this.onCprVoice(v);const readyAt=s.mode==='manual'?this.manual.state.readyAt:s.mode==='aed'?this.aed.state.readyAt:null;
    c.tick(this.now,{operating:this.modulesEnabled?this.boxReady:s.phase==='monitor',mode:s.mode,analysis:s.mode==='aed'&&this.aed.state.phase==='analysing',readyAt,shocks:this.totalShocks,covert:this.monitoring.config.covert});this.monitoring.readings.CPR=c.state.frequency;
    const operating=s.phase==='monitor',p=c.inputs;this.condition('cpr-cable',operating&&c.seen&&!p.cable,'CPR-Kabel lose','technical',2,1000);this.condition('cpr-sensor',operating&&p.cable&&p.sensor==='missing','CPR-Sensor lose','technical',2,1000);this.condition('cpr-inactive',operating&&p.cable&&p.sensor==='inactive','CPR-Sensor nicht akt.','technical',2,0);this.condition('cpr-expired',operating&&p.cable&&p.sensor==='expired','CPR-Sensor abgel.','technical',2,0);this.condition('cpr-error',operating&&p.cable&&p.sensor==='error','Fehler CPR-Sensor','technical',2,0);this.condition('cpr-module',operating&&c.seen&&!p.module,'Fehler CPR-Sensor/Modul','technical',2,0);
  }
  ibd=new IbdController();ibdEnabled=true;
  setIbdConfig(value:IbdConfig){if(!this.ibd.setConfig(value)){this.state.message='Ausdruck läuft · Druckeinstellungen unverändert';return false;}this.log('ibd-config',this.ibd.config);return true;}
  pressureLabel(index:number){return this.ibdEnabled?`P${index+1} (${this.ibd.config.sites[index]})`:`P${index+1}`;}
  pressureMean(index:number,local=false){return (local||this.boxLink)&&this.monitoring.calibrated[index]&&this.monitoring.inputs.pressure[index].connected&&!this.monitoring.inputs.pressure[index].atmosphere?pressureMean(this.monitoring.pressureBuffer,this.now,index,this.effectivePatient.pulse):null;}
  startIbdPrint(){if(this.dailyEnabled){this.daily.tick(this.dailyContext(),!!this.ibd.active,this.ibd.config.speed);if(this.daily.printerIssue()||this.daily.printing){this.state.message=this.daily.printerIssue()||'Testausdruck läuft';return false;}}if(!this.ibdEnabled||this.state.phase!=='monitor'||this.state.mode!=='monitor'||this.diagnostic.active)return false;
    const selected=this.ibd.config.asScreen?(this.monitoring.config.layout.startsWith('Big')?this.monitoring.config.curves.slice(0,1):this.state.view===1&&this.monitoring.config.layout==='Horizontal'?this.monitoring.config.curves.slice(0,2):this.monitoring.config.curves).map(n=>n==='EKG'?(this.autoEcgLead()??this.state.lead):n):this.ibd.config.signals;
    const signals=[...new Set(selected)] as PrintSignal[];
    const channels:StripChannel[]=signals.map(signal=>{const pressure=/^P[1-4]$/.test(signal),n=Number(signal[1])-1,r=pressure?this.monitorDisplay.ranges[n]:null;return {signal,site:pressure?this.ibd.config.sites[n]:null,units:pressure||signal==='CO2'?'mmHg':signal==='Pleth'?'rel.':signal==='CPR'?'cm':'mV',min:r?.min??(signal==='CO2'||signal==='Pleth'||signal==='CPR'?0:-2),max:r?.max??(signal==='CO2'?60:signal==='Pleth'?2:signal==='CPR'?10:2)};});
    if(!this.ibd.start(this.now,this.epoch,channels))return false;this.log('ibd-print-start');this.state.message='Echtzeitausdruck läuft';return true;
  }
  stopIbdPrint(reason='manual'){if(!this.ibd.active)return null;if(this.dailyEnabled&&!this.moduleResetting)this.daily.tick(this.dailyContext(),true,this.ibd.config.speed);const result=this.ibd.stop(this.now,reason);this.log('ibd-print-stop',reason);this.state.message='Echtzeitausdruck beendet';return result;}
  monitorDisplay=new MonitorDisplayController();monitorDisplayEnabled=true;
  setMonitorDisplay(value:MonitorDisplayConfig){if(!this.monitorDisplay.setConfig(value))return false;this.log('monitor-display-config',this.monitorDisplay.config);return true;}
  private updateMonitorDisplay(){if(!this.monitorDisplayEnabled||!this.boxLink||this.state.phase!=='monitor')return;const m=this.monitoring;this.monitorDisplay.update(this.now,m.inputs.pressure.map((p,i)=>({valid:m.calibrated[i]&&p.connected&&!p.atmosphere,low:m.pressureValues(i).dia,high:m.pressureValues(i).sys})));}
  specials=new MonitorSpecials();specialsEnabled=true;onHeartTone:(tone:HeartTone)=>void=()=>{};
  setSpecialConfig(value:SpecialConfig){if(!this.specials.setConfig(value))return false;this.log('monitor-special-config',this.specials.config);return true;}
  heartSource(): 'qrs'|'pulse'|null {
    const s=this.state,m=this.monitoring,p=this.effectivePatient;
    if(this.cprEnabled&&this.cpr.activeMetronome)return null;
    if(!this.specialsEnabled||!this.enhancedMonitoring||s.phase!=='monitor'||!['monitor','pacer'].includes(s.mode)||m.config.covert||this.activeAlarms()[0]?.priority===3)return null;
    const ecg=this.ecgEnabled?this.ecgHfSource()!==null:['I','II','III'].some(l=>this.monitorLeadAvailable(l))||this.aed.contactValid();
    if(ecg&&s.qrsVolume>0&&s.hr!==null&&s.hr>0)return 'qrs';
    return this.specials.config.pulseEnabled&&p.oximeterConnected&&p.pulsePresent&&p.pulse>0&&!['vf','asystole'].includes(p.rhythm)&&m.inputs.oximeter==='valid'&&m.readings.PP!==null&&Number.isFinite(m.readings.PP)?'pulse':null;
  }
  private updateSpecials(){
    if(!this.specialsEnabled||!this.enhancedMonitoring)return;
    if(this.state.phase!=='monitor'){this.specials.silence();return;}
    const m=this.monitoring,p=this.effectivePatient,source=this.heartSource();const tone=this.specials.tone(this.now,source,source==='qrs'?this.state.hr??0:p.pulse,m.config.dynamicQrs?m.readings.SpO2:null,source==='qrs'?this.state.qrsVolume:this.specials.config.pulseVolume,this.physiologyEnabled?(source==='qrs'?this.physiology.frame.electricalAt===null?null:this.physiology.frame.electricalAt*1000:this.physiology.frame.pulseAt===null?null:this.physiology.frame.pulseAt*1000):undefined);if(tone)this.onHeartTone(tone);
    if(this.now%100)return;
    const available={II:this.monitorLeadAvailable('II'),Pleth:this.boxLink&&m.readings.PP!==null&&m.readings.PP>0,CO2:this.boxLink&&m.readings.CO2!==null} as Record<AutoSignal,boolean>;
    for(let n=0;n<4;n++)available[`P${n+1}` as AutoSignal]=this.boxLink&&m.inputs.pressure[n].connected&&m.calibrated[n]&&m.readings[`P${n+1}` as Parameter]!==null&&m.inputs.pressure[n].dia>=0&&m.inputs.pressure[n].sys>=0;
    const canChange=this.state.mode==='monitor'&&!this.state.frozen&&!this.state.menu&&!this.diagnostic.active&&!this.longTerm.view.open&&!m.cuff.open&&!['Big 6','Big 8'].includes(m.config.layout);
    m.config.curves=this.specials.autoCurves(this.now,available,m.config.curves,this.state.lead,canChange);
  }
  monitorMenu=new MonitoringMenu(this);private legacyTrendView=false;get trendView(){return this.trendsEnabled?this.trends.view.open:this.legacyTrendView;}set trendView(value:boolean){if(this.trendsEnabled)this.trends.view.open=value;else this.legacyTrendView=value;}
  monitoring=new MonitoringController();enhancedMonitoring=true;
  useMonitoringProfile(profile:Session['monitoringProfile']){this.monitoring=new MonitoringController(MONITORING_PROFILES.find(value=>value===profile)??LEGACY_MONITORING_PROFILE);}
  setMonitoringInputs(patch:Partial<MonitoringInputs>){const m=this.monitoring,co2=m.inputs.co2;if(!m.setInputs(patch))return false;if(co2!==m.inputs.co2)m.invalidateCapno(this.now);this.log('monitor-inputs',patch);return true;}
  setMonitoringConfig(config:MonitoringConfig){if(!this.monitoring.setConfig(config))return false;const h=this.monitoring.config.limits.HF;this.state.lower=h.low??0;this.state.upper=h.high??999;this.log('monitor-config',this.monitoring.config);return true;}
  calibratePressure(index:number){if(!this.boxLink)return false;const ok=this.monitoring.calibrate(index,this.now);if(ok)this.log('monitor-calibrate',index);return ok;}
  cuffCommand(command:string,value?:number){if(this.state.phase!=='monitor')return false;if(!this.boxLink&&!['close','view'].includes(command)){this.state.message='Keine Verbindung zur Patientenbox';return false;}const c=this.monitoring.cuff;
    if(command==='open'){this.closeLongTerm();this.closeDiagnostic();c.open=true;this.state.menu=null;}else if(command==='close')c.open=false;
    else if(command==='start'){if(!this.monitoring.startCuff(this.now))return false;}else if(command==='stop')this.monitoring.stopCuff();
    else if(command==='auto'){c.auto=!c.auto;if(!c.auto)c.due=null;}else if(command==='mode')this.monitoring.mode();else if(command==='view')c.trend=!c.trend;
    else if(command==='interval'&&Number.isInteger(value)&&value!>=1&&value!<=60)c.interval=value!;
    else if(command==='initial'&&Number.isInteger(value)){const bounds=[[120,280],[80,170],[60,140]][c.mode];if(c.running||value!<bounds[0]||value!>bounds[1])return false;c.initial=value!;}else return false;
    this.state.nibpUntil=c.running?c.until:0;this.log('monitor-cuff',{command,value});return true;
  }
  longTerm=new LongTermController();
  openLongTerm(){if(this.state.phase!=='monitor'||this.state.mode!=='monitor'||this.pendingPacerAction||this.state.shutdownUntil)return false;if(this.longTerm.storage!=='ready'){this.state.message=this.longTerm.storageMessage;return false;}this.closeDiagnostic();const ok=this.longTerm.open();if(ok){this.state.menu=null;this.state.frozen=false;this.log('lz-open');}return ok;}
  closeLongTerm(){if(this.longTerm.view.open){this.longTerm.close();this.log('lz-close');}}
  rotateLongTerm(direction:number){this.longTerm.rotate(direction);this.log('lz-rotate',direction);}
  zoomLongTerm(direction:number){this.longTerm.zoom(direction);this.log('lz-zoom',direction);}
  toggleLongTermTimeline(){this.longTerm.toggleTimeline();this.log('lz-timeline');}
  setLongTermStorage(value:StorageState){if(!this.longTerm.setStorage(value))return false;this.log('lz-storage',value);return true;}
  checkpointLongTerm(){this.longTerm.flush();this.log('lz-checkpoint');}
  finishLongTerm(reason='window-close'){this.longTerm.finish(reason);if(this.trendsEnabled)this.trends.finish();this.log('lz-finish',reason);}
  printer=new PrintController();printReceipts:PrintReceipt[]=[];
  private trendRows:({at:number}&Pick<PrintTrend,'hr'|'spo2'|'pulse'|'co2'|'respiration'>)[]=[];private lastTrendAt=-Infinity;
  setPrintSettings(settings:unknown){const ok=this.printer.set(settings);if(ok)this.log('print-settings',settings);return ok;}
  openPrintSettings(){if(this.state.mode!=='monitor'||this.diagnostic.state.phase!=='stored'||this.pendingPacerAction||this.state.shutdownUntil)return false;this.printer.open();this.log('print-settings-open');return true;}
  rotatePrintSettings(direction:number){this.printer.rotate(direction);this.log('print-settings-rotate',direction);}
  confirmPrintField(){this.printer.field();this.log('print-settings-field');}
  closePrintSettings(confirm:boolean){if(confirm)this.printer.confirm();else this.printer.cancel();this.log('print-settings-close',confirm);}
  getPrintTrend():PrintTrend{
    const endMs=Math.floor(this.now/1000)*1000,startMs=endMs-60000,rows=this.trendRows.filter(r=>r.at>=startMs&&r.at<endMs);
    const complete=rows.length===60&&rows.every((r,i)=>r.at===startMs+i*1000);
    const mean=(key:'hr'|'spo2'|'pulse'|'co2'|'respiration')=>{const values=rows.map(r=>r[key]).filter((v):v is number=>v!==null);return complete&&values.length?values.reduce((a,b)=>a+b,0)/values.length:null;};
    return {startMs,endMs,count:rows.length,complete,hr:mean('hr'),spo2:mean('spo2'),pulse:mean('pulse'),co2:mean('co2'),respiration:mean('respiration'),nibp:this.state.nibpResult?{...this.state.nibpResult}:null};
  }
  recordDiagnosticPrint(input:Omit<PrintReceipt,'id'|'profile'|'completedAt'>){
    if(!input||typeof input.recordId!=='string'||!input.recordId||!validatePrintSettings(input.settings)||!validatePrintTrend(input.trend)||!Number.isFinite(input.requestedAt)||!Number.isFinite(Date.parse(input.requestedIso))||![input.pdfSha256,input.recordSha256].every(v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v))||!Number.isInteger(input.bytes)||input.bytes<=0)return null;
    const receipt:PrintReceipt={...structuredClone(input),id:`${this.epoch}-print-${this.printReceipts.length+1}`,profile:PRINT_PROFILE,completedAt:this.now};
    this.printReceipts.push(receipt);this.log('diagnostic-print',input);const event=this.markEvent('R-EKG gedruckt · PDF (Training)',false);if(event){event.print=structuredClone(receipt);this.onEvent(event);}return receipt;
  }
  diagnostic=new DiagnosticController();
  setDiagnosticReference(id:number,followRhythm=true){
    if(this.state.phase!=='off')return false;
    const reference=referenceRecording(id);
    if(!reference)return false;
    this.diagnostic.reference=reference;this.diagnostic.retiredReferenceId=null;this.diagnostic.followRhythm=followRhythm;this.log('diagnostic-reference',followRhythm?{id}:id);return true;
  }
  openDiagnostic(){if(this.state.phase!=='monitor'||this.state.mode!=='monitor'||this.pendingPacerAction||this.state.shutdownUntil)return false;this.closeLongTerm();if(this.configurationEnabled){const p=this.configuration.patient;this.diagnostic.state.demographics={ageYears:p.age??35,sex:p.sex==='female'?'female':'male'};}const reference=referenceEcgCase(this.diagnostic.reference?.metadata.ecgId??this.diagnostic.retiredReferenceId);if(reference)this.diagnostic.state.demographics={ageYears:reference.ageYears,sex:reference.sex};this.diagnostic.open(this.now);this.state.menu=null;this.state.frozen=false;this.log('diagnostic-open');return true;}
  closeDiagnostic(){if(!this.diagnostic.active)return;this.printer.cancel();this.diagnostic.leave(this.now);this.log('diagnostic-close');}
  setDiagnosticInputs(patch:DiagnosticPatch){const before=structuredClone(this.diagnostic.inputs);if(!this.diagnostic.setInputs(patch,this.now))return false;if(this.ecgEnabled){this.ecg.connectivity(this.state.patient.connected,before,this.state.patient.connected,this.diagnostic.inputs,this.now);if(before.disturbed&&!this.diagnostic.inputs.disturbed)this.ecg.recover(ELECTRODES,this.now);if(patch.disturbed!==undefined||Object.keys(patch.contacts??{}).some(e=>LIMB_ELECTRODES.includes(e as typeof LIMB_ELECTRODES[number])))this.rateSince=this.now;this.syncEcgQuality();}this.log('diagnostic-inputs',patch);return true;}
  captureDiagnostic(){if(this.longTerm.storage!=='ready')return null;if(this.state.phase!=='monitor'||this.state.mode!=='monitor'||this.pendingPacerAction||this.state.shutdownUntil)return null;if(!this.boxLink)return null;const record=this.diagnostic.capture(this.now,this.epoch,this.state.patient,this.pacer.engaged);if(record)this.log('diagnostic-capture');return record;}
  changeDiagnosticGain(direction:number){const ok=this.diagnostic.changeGain(direction,this.now);if(ok)this.log('diagnostic-gain',direction);return ok;}
  toggleDiagnosticFilter(){const ok=this.diagnostic.toggleFilter(this.now);if(ok)this.log('diagnostic-filter');return ok;}
  rotateDiagnosticPatient(direction:number){this.diagnostic.rotate(direction,this.now);this.log('diagnostic-patient-rotate',direction);}
  confirmDiagnosticField(){this.diagnostic.confirmField(this.now);this.log('diagnostic-patient-field');}
  confirmDiagnosticPatient(){const ok=this.diagnostic.confirmPatient(this.now);if(ok){if(this.configurationEnabled){const d=this.diagnostic.current!.demographics;this.configuration.setPatient({...this.configuration.patient,age:d.ageYears,sex:d.sex});}this.log('diagnostic-patient-confirm');}return ok;}
  continueDiagnostic(){const ok=this.diagnostic.continue(this.now);if(ok)this.log('diagnostic-continue');return ok;}
  pacer=new PacerController();
  legacyTrace=false;
  pendingPacerAction:null|'pause'|'resume'|'off'|'aed'|'manual'|'power'=null;
  private requestPacer(action:NonNullable<MonitorEngine['pendingPacerAction']>){if(!this.pacerLink&&action!=='power'){this.state.message='Keine Verbindung zum Defibrillator';return;}this.pendingPacerAction=action;this.state.menu=action==='pause'?'Stimulation anhalten?':action==='resume'?'Stimulation fortsetzen?':action==='off'?'Schrittmacher ausschalten?':action==='power'?'Pacer beenden und ausschalten?':'Pacer beenden und Defibrillation?';this.log('pacer-request',action);}
  confirmPacer(yes:boolean,executeTarget=true){const action=this.pendingPacerAction;if(!action)return;this.pendingPacerAction=null;this.state.menu=null;this.log('pacer-confirm',yes);if(!yes)return;
    if(!this.pacerLink){if(action==='power')this.shutdown(true);return;}if(action==='pause')this.pacer.pause(this.now);else if(action==='resume')this.pacer.resume(this.state.patient,this.aed.inputs,this.now);else {this.pacer.stop(this.now);if(executeTarget){if(action==='aed')this.enterAed();if(action==='manual')this.enterManual();if(action==='power')this.shutdown(true);}}this.settleModuleEnergy();
  }
  pacerCommand(command:'pause'|'resume'|'off'){if(this.state.phase==='monitor'&&this.state.mode==='pacer')this.requestPacer(command);}
  enterPacer(){if(this.dailyEnabled&&this.daily.isolated){this.state.message='Prüfaufbau entfernen und Check beenden';return false;}if(this.state.phase!=='monitor'||!['manual','pacer','monitor'].includes(this.state.mode)||this.state.mode==='monitor'&&!this.pacer.state.entered){this.state.message='Pacer: zuerst Manuell wählen';return false;}if(this.configurationEnabled&&!this.configuration.access('pacer'))return false;this.browser?.close();this.longTerm.close();this.monitorMenu.close();this.trendView=false;this.monitoring.cuff.open=false;this.printer.cancel();this.diagnostic.leave(this.now);this.aed.leave(this.now);this.manual.leave(this.now);this.pacer.enter(this.now);this.state.mode='pacer';if(this.cprEnabled)this.cpr.setMode('AUS',this.now);this.state.menu=null;this.state.frozen=false;this.pendingPacerAction=null;this.log('mode','pacer');return true;}
  setCaptureModel(patch:Partial<CaptureModel>){if(!this.pacer.setModel(patch,this.now))return false;this.log('pacer-model',patch);return true;}
  setPacerMode(mode:PacerMode){this.syncEcgQuality();if(this.state.mode!=='pacer'||this.pendingPacerAction||!this.pacerLink)return false;const ok=this.pacer.setMode(mode,this.pacerPatient,this.now);if(ok)this.log('pacer-mode',mode);return ok;}
  setPacerFrequency(value:number){if(this.state.mode!=='pacer'||this.pendingPacerAction||!this.pacerLink)return false;const ok=this.pacer.setFrequency(value,this.now);if(ok)this.log('pacer-frequency',value);return ok;}
  setPacerCurrent(value:number){this.syncEcgQuality();if(this.state.mode!=='pacer'||this.pendingPacerAction||!this.pacerLink)return false;const ok=this.pacer.setCurrent(value,this.pacerPatient,this.localTherapy,this.now);if(ok){if(this.modulesEnabled&&value>0&&this.modulePacerOwner===null)this.modulePacerOwner=this.modules.defiId;this.log('pacer-current',value);}return ok;}
  editPacer(field:'frequency'|'currentMa'|null){if(this.pendingPacerAction)return;this.pacer.state.editing=field;this.log('pacer-edit',field);}
  rotatePacer(direction:number){this.syncEcgQuality();if(this.state.mode!=='pacer'||this.pendingPacerAction||!this.pacerLink)return;this.pacer.rotate(direction,this.pacerPatient,this.localTherapy,this.now);if(this.modulesEnabled&&this.pacer.configured&&this.modulePacerOwner===null)this.modulePacerOwner=this.modules.defiId;this.log('pacer-rotate',direction);}
  checkCentralPulse(){const result=this.circulationEnabled?this.circulation.centralPulse(this.now):this.pacer.centralPulse(this.now,this.physiologyEnabled?this.physiologicalPatient:this.state.patient);this.log('central-pulse-check',result);return result;}
  get physiologicalPatient(){const p=this.physiologyEnabled?this.physiology.patient(this.pacedPatient,this.pacer.engaged&&!['aed','manual'].includes(this.state.mode)):this.pacedPatient;const c=this.circulationEnabled?this.circulation.patient(p):p;return this.respirationEnabled?this.respiration.patient(c):c;}
  get effectivePatient(){const p=this.physiologicalPatient;return this.boxLink?p:{...p,connected:false,oximeterConnected:false,capnoConnected:false};}
  aed=new AedController();
  manual=new ManualController();private totalShocks=0;
  state:MonitorState; alarms:Alarm[]=[]; events:MonitorEvent[]=[]; actions:Action[]=[];
  epoch:string; sampleCount=0; private bootUntil=0; private conditionSince=new Map<string,number>();
  private alarmId=0; private rhythmSince=0; private rateSince=0; private lastBeat=-Infinity;
  private blend:{at:number;patient:Patient}|null=null; private timelineStart:number|null=null; private timelineIndex=0;
  readonly capacity=SAMPLE_RATE*32; readonly buffer=new Float32Array(this.capacity*STRIDE);
  onBeat:()=>void=()=>{}; onEvent:(event:MonitorEvent)=>void=()=>{};
  constructor(state=createMonitorState(),epoch=new Date().toISOString()){this.state=state;this.epoch=epoch;this.configuration=new DeviceConfiguration(this);this.aed.onShock=r=>this.registerShock(r);this.manual.onShock=r=>this.registerShock(r);this.manual.onTestDischarge=(at,energy)=>{this.daily.discharge(at,energy,this.modules.defiId);};}
  private registerShock(record:ShockRecord|ManualShock){record.totalIndex=++this.totalShocks;for(const s of [this.aed.state,this.manual.state]){s.shocks=this.totalShocks;s.lastShockAt=this.now;}this.markEvent(`Schock abgegeben · ${record.nominalEnergyJ} J (Training)`,false);}
  get now(){return this.sampleCount*2;}
  private log(kind:string,value?:unknown){this.settleModuleEnergy();this.actions.push({at:this.now,kind,...(value===undefined?{}:{value:structuredClone(value)})});}
  reset(epoch=new Date().toISOString(),persistModules=true) {this.moduleResetting=true;
    const dailyStore=this.daily.onPersist,dailyReport=this.daily.onReport;this.daily=new DailyCheck();this.daily.onPersist=dailyStore;this.daily.onReport=dailyReport;this.dailyEnabled=true;this.paddleHeld={left:false,right:false};if(persistModules)this.daily.flush();
    const moduleStore=this.modules.onPersist;this.modules=new ModulesEnergy();this.modules.onPersist=moduleStore;this.modulesEnabled=true;this.modulePacerOwner=null;this.therapyRequested={padsConnected:false,impedance:70,moduleAvailable:true,moduleLink:'compact',disturbed:false};this.moduleBox=null;this.moduleBoxWasOn=false;this.boxBootUntil=0;this.moduleLinkSignature='';if(persistModules)this.modules.flush();this.trends.reset();this.trendsEnabled=true;this.lastTrendCuff=-1;this.ecgEnabled=true;this.ecg.reset();
    this.browser?.close();this.finishEvents(true);
    this.stopIbdPrint('case-reset');this.cprTickAt=-Infinity;this.cpr.reset();this.cprEnabled=true;this.aed.cprMs=120000;this.ibdEnabled=true;this.enhancedMonitoring=true;this.specialsEnabled=true;this.monitorDisplayEnabled=true;this.ibd.reset();this.longTerm.reset();this.monitorDisplay=new MonitorDisplayController();this.specials.reset();this.monitorMenu.close();this.trendView=false;this.monitoring=new MonitoringController();
    this.breathing.reset();this.breathingEnabled=true;this.bloodGas.reset();this.bloodGasEnabled=true;this.lung.reset();this.lungEnabled=true;this.heart.reset();this.heartEnabled=true;this.reflex.reset();this.reflexEnabled=true;this.blood.reset();this.bloodEnabled=true;this.oxygen.reset();this.oxygenEnabled=true;this.respiration.reset();this.respirationEnabled=true;this.physiology.reset();this.physiologyEnabled=true;this.circulation.reset();this.circulationEnabled=true;this.aed.reset();
    this.manual.reset();this.pacer.reset();this.diagnostic.reset();this.printer.reset();this.printReceipts=[];this.trendRows=[];this.lastTrendAt=-Infinity;this.pendingPacerAction=null;this.totalShocks=0;
    Object.assign(this.state,createMonitorState());this.epoch=epoch;this.sampleCount=0;this.buffer.fill(0);
    this.alarmEventsPending=[];this.alarms=[];this.events=[];this.actions=[];this.conditionSince.clear();this.alarmId=0;this.bootUntil=0;
    this.rhythmSince=0;this.rateSince=0;this.lastBeat=-Infinity;this.blend=null;this.timelineStart=null;this.timelineIndex=0;if(this.configurationEnabled)this.configuration.caseReset();this.moduleResetting=false;
  }
  power(){
    const s=this.state;
    if(s.phase==='monitor'&&this.pacer.configured){this.requestPacer('power');return;}
    if(s.phase==='off'){if(this.modulesEnabled){this.modules.advanceTo(this.now);if(!this.modules.monitorOn())return;}const continuingBox=this.modulesEnabled&&this.moduleBoxWasOn&&this.modules.boxOn;const continuingPacer=this.modulesEnabled&&(this.modulePacerOwner?this.modules.unit(this.modulePacerOwner).on:this.modules.defiOn)&&this.pacer.configured;this.manualConfigurationApplied=false;this.aed.newPowerCycle();this.manual.newPowerCycle();if(!continuingPacer)this.pacer.newPowerCycle(this.now);this.totalShocks=0;s.mode=continuingPacer?'pacer':'monitor';s.powered=true;s.phase='boot';this.bootUntil=this.now+CLASSIC.bootMs;s.menu=null;if(this.enhancedMonitoring&&!continuingBox){const display=this.monitorDisplay.config;this.monitorDisplay=new MonitorDisplayController();this.monitorDisplay.setConfig(display);this.specials.reset(this.specials.config);const old=this.monitoring;this.monitoring=new MonitoringController(old.profile);this.monitoring.inputs=structuredClone(old.inputs);this.monitoring.config=defaultPowerConfig(old.config);this.state.lower=50;this.state.upper=120;this.state.vtVfEnabled=true;this.state.nibpResult=null;}if(this.configurationEnabled)this.configuration.powerOn();if(this.modulesEnabled)this.updateModules();else{this.longTerm.start(this.now,this.epoch);if(this.trendsEnabled&&this.longTerm.current){this.lastTrendCuff=-1;this.trends.start(this.longTerm.current,this.trendUnits());}}this.log('power-on');}
    else if(s.phase==='monitor'){this.aed.releaseShock();this.manual.releaseShock();s.shutdownUntil=this.now+CLASSIC.shutdownConfirmMs;s.menu='Ausschalten?';this.log('shutdown-request');}
  }
  shutdown(confirm:boolean){
    if(this.pacer.configured&&this.defiLink){this.requestPacer('power');return;}
    this.log(confirm?'shutdown-confirm':'shutdown-cancel');this.state.shutdownUntil=0;this.state.menu=null;
    if(confirm&&this.dailyEnabled)this.daily.confirmedShutdown();
    if(confirm&&this.modulesEnabled){this.modules.monitorOff();this.monitorPowerOff('power-off');this.updateModules();return;}
    if(confirm){if(this.cprEnabled){this.cpr.setMode('AUS',this.now);this.cpr.tick(this.now,{operating:false,mode:this.state.mode,analysis:false,readyAt:null,shocks:this.totalShocks,covert:false});}this.specials.silence();this.monitoring.stop(this.now);this.longTerm.finish('power-off');if(this.trendsEnabled)this.trends.finish();this.printer.cancel();this.diagnostic.leave(this.now);this.aed.leave(this.now);this.manual.leave(this.now);this.state.powered=false;this.state.phase='off';this.state.hr=null;this.state.mutedUntil=0;
      this.stopIbdPrint('power-off');for(const a of this.alarms)if(a.ended===null)a.ended=this.now;
      this.conditionSince.clear();this.finishEvents(true);}
  }
  enterAed(){if(this.dailyEnabled&&this.daily.isolated){this.state.message='Prüfaufbau entfernen und Check beenden';return;}if(this.pacer.configured){this.requestPacer('aed');return;}if(this.state.phase==='off')this.power();if(this.state.mode==='aed')return;this.browser?.close();this.longTerm.close();this.monitorMenu.close();this.trendView=false;this.monitoring.cuff.open=false;this.printer.cancel();this.diagnostic.leave(this.now);this.manual.leave(this.now);this.state.mode='aed';this.state.shutdownUntil=0;this.state.menu=null;this.state.frozen=false;this.timelineStart=null;this.aed.enter(this.now);this.log('mode','aed');}
  enterManual(){if(this.state.phase==='off')this.power();if(this.configurationEnabled&&!this.configuration.access('manual'))return;if(this.pacer.configured){this.requestPacer('manual');return;}if(this.state.phase==='off')this.power();if(this.state.mode==='manual'){this.state.menu=null;this.state.shutdownUntil=0;this.manual.enableDial(this.now);this.log('manual-dial-enable');return;}this.browser?.close();this.longTerm.close();this.monitorMenu.close();this.trendView=false;this.monitoring.cuff.open=false;this.printer.cancel();this.diagnostic.leave(this.now);this.aed.leave(this.now);this.state.mode='manual';this.state.shutdownUntil=0;this.state.menu=null;this.state.frozen=false;this.timelineStart=null;if(this.configurationEnabled&&!this.manualConfigurationApplied){this.manual.state.energyJ=this.configuration.system.manualEnergy;this.manual.state.draftEnergyJ=this.configuration.system.manualEnergy;this.manual.state.sync=this.configuration.system.manualSync;this.manualConfigurationApplied=true;}this.manual.enter(this.now);this.log('mode','manual');}
  enterMonitor(){if(this.pendingPacerAction)return;this.closeLongTerm();this.closeDiagnostic();if(this.state.mode!=='monitor'){this.aed.leave(this.now);this.manual.leave(this.now);this.state.mode='monitor';this.log('mode','monitor');}this.state.shutdownUntil=0;this.state.menu=null;this.state.frozen=false;}
  setTherapy(patch:Partial<TherapyInputs>){if(this.modulesEnabled){const trial=new AedController();if(!trial.setInputs({...this.therapyRequested,...patch},this.now))return false;this.therapyRequested={...this.therapyRequested,...patch};this.updateModules();this.pacer.checkInputs(this.pacerPatient,this.localTherapy,this.now);this.log('therapy',patch);return true;}const wasValid=this.aed.contactValid();if(!this.aed.setInputs(patch,this.now))return false;this.manual.setInputs(this.aed.inputs,this.now);this.pacer.checkInputs(this.state.patient,this.aed.inputs,this.now);if(wasValid!==this.aed.contactValid())this.rateSince=this.now;this.log('therapy',patch);return true;}
  analyseAed(){if(this.dailyEnabled&&this.daily.isolated)return false;if(this.state.phase!=='monitor'||this.state.mode!=='aed'||this.state.shutdownUntil>this.now)return false;this.log('aed-analyse');return this.aed.analyse(this.now,this.state.patient);}
  cancelAed(){if(this.state.mode==='aed'){this.aed.cancel(this.now);this.log('aed-cancel');}}
  pressShock(){if(this.dailyEnabled&&this.daily.isolated&&this.state.mode!=='manual')return false;if(this.dailyEnabled&&this.daily.inputs.therapy==='paddles'&&this.daily.isolated)return false;if(this.state.phase!=='monitor'||!['manual','aed'].includes(this.state.mode)||this.pendingPacerAction||this.state.shutdownUntil>this.now)return false;this.log(this.state.mode==='manual'?'manual-shock-press':'aed-shock-press');return (this.state.mode==='manual'?this.manual:this.aed).pressShock(this.now);}
  releaseShock(){this.aed.releaseShock();this.manual.releaseShock();this.log(this.state.mode==='manual'?'manual-shock-release':'aed-shock-release');}
  chooseManualEnergy(energy:number){if(this.state.mode!=='manual')return false;const accepted=this.manual.chooseEnergy(energy,this.now);if(accepted)this.log('manual-energy',energy);return accepted;}
  rotateManualEnergy(direction:number){if(this.state.mode!=='manual')return;this.manual.rotateEnergy(direction,this.now);this.log('manual-energy-rotate',direction);}
  confirmManualEnergy(){if(this.state.mode==='manual'){this.manual.confirmEnergy(this.now);this.log('manual-energy-confirm');}}
  setManualSync(mode:SyncMode){if(this.state.mode!=='manual')return false;const accepted=this.manual.setSync(mode,this.now);if(accepted)this.log('manual-sync',mode);return accepted;}
  chargeManual(){if(this.state.phase!=='monitor'||this.state.mode!=='manual'||this.state.shutdownUntil>this.now)return false;if(this.dailyEnabled&&this.daily.isolated&&!this.daily.testContactValid){this.manual.cancel(this.now,this.daily.testIssue());this.log('manual-charge');return false;}const accepted=this.manual.charge(this.now);this.log('manual-charge');return accepted;}
  cancelManual(){if(this.state.mode==='manual'){this.manual.cancel(this.now);this.log('manual-cancel');}}
  setPatient(patch:Partial<Patient>) {
    const next={...this.state.patient,...patch};
    if(['vf','asystole'].includes(next.rhythm)){next.pulsePresent=false;next.pulse=0;}
    const ranges:Record<string,[number,number]>={rate:[18,300],pulse:[0,300],spo2:[0,100],respiration:[0,60],co2:[0,100],systolic:[30,260],diastolic:[10,180],vfAmplitude:[.01,2]};
    for(const [key,[lo,hi]] of Object.entries(ranges)){const v=next[key as keyof Patient];if(typeof v!=='number'||!Number.isFinite(v)||v<lo||v>hi)return false;}
    if(!['sinus','af','vt','vf','asystole'].includes(next.rhythm)||next.diastolic>=next.systolic)return false;
    for(const key of ['connected','oximeterConnected','capnoConnected','pulsePresent'] as const)if(typeof next[key]!=='boolean')return false;
    const old=this.state.patient;
    if(old.rhythm!==next.rhythm||old.rate!==next.rate||old.vfAmplitude!==next.vfAmplitude){this.blend={at:this.now,patient:{...old}};this.rhythmSince=this.now;this.rateSince=this.now;this.manual.invalidateQrs(this.now);}
    if(old.connected!==next.connected){if(this.ecgEnabled)this.ecg.connectivity(old.connected,this.diagnostic.inputs,next.connected,this.diagnostic.inputs,this.now);this.diagnostic.invalidate();this.rateSince=this.now;this.rhythmSince=this.now;}
    if(old.rhythm!==next.rhythm)this.diagnostic.rhythmChanged();
    this.state.patient=next;if(old.capnoConnected!==next.capnoConnected)this.monitoring.invalidateCapno(this.now);if(this.now===0){this.physiology.reset();const inputs={...this.circulation.inputs};this.circulation.reset();this.circulation.setInputs(inputs);}if(this.circulationEnabled&&(Object.hasOwn(patch,'systolic')||Object.hasOwn(patch,'diastolic')))this.circulation.calibrate(next);if(Object.hasOwn(patch,'co2'))this.physiology.calibrateCO2();this.syncEcgQuality();this.pacer.checkInputs(this.modulesEnabled?this.pacerPatient:next,this.localTherapy,this.now);if(this.circulationEnabled)this.stepPhysiology();this.log('patient',patch);return true;
  }
  togglePause(){if(this.state.phase!=='monitor')return;this.state.mutedUntil=this.state.mutedUntil>this.now?0:this.enhancedMonitoring?(this.monitoring.config.pauseSeconds?this.now+this.monitoring.config.pauseSeconds*1000:Number.MAX_SAFE_INTEGER):this.now+CLASSIC.pauseMs;this.log('alarm-pause',this.state.mutedUntil);}
  visibleAlarms(){return this.alarms.filter(a=>!a.acknowledged&&(['monitor','pacer'].includes(this.state.mode)||a.kind==='technical')).sort((a,b)=>Number(b.ended===null)-Number(a.ended===null)||b.priority-a.priority||b.started-a.started||b.id-a.id);}
  activeAlarms(){return this.visibleAlarms().filter(a=>a.ended===null&&(a.kind==='technical'||['monitor','pacer'].includes(this.state.mode)&&this.state.mutedUntil<=this.now));}
  acknowledge(){const a=this.visibleAlarms().find(a=>a.code!=='covert-mode'||a.ended!==null);if(a){a.acknowledged=true;this.log('alarm-ack',a.id);}}
  alarmButton(){if(this.state.menu==='Alarmhistorie')this.acknowledge();else {this.state.menu='Alarmhistorie';this.state.selection=0;}}
  private condition(code:string,on:boolean,text:string,kind:Alarm['kind'],priority:Alarm['priority'],delay:number){
    const existing=this.alarms.slice().reverse().find(a=>a.code===code&&a.ended===null);
    if(!on){this.conditionSince.delete(code);if(existing)existing.ended=this.now;return;}
    if(!this.conditionSince.has(code))this.conditionSince.set(code,this.now);
    if(existing){if(this.monitorDisplayEnabled&&code.startsWith('monitor-SpHb-'))existing.text=text;return;}if(this.now-this.conditionSince.get(code)!<delay)return;
    this.alarms.push({id:++this.alarmId,code,text,kind,priority,started:this.now,ended:null,acknowledged:false});
    if(this.enhancedMonitoring&&this.monitoring.config.alarmEvents)this.alarmEventsPending.push({id:this.alarmId,text});
    if(this.alarms.length>256)this.alarms.shift();
  }
  private alarmEventsPending:{id:number;text:string}[]=[];
  monitorLeadAvailable(lead:string){if(this.ecgEnabled)return this.ecg.available(lead as TwelveLead,this.boxLink&&this.state.patient.connected,this.diagnostic.inputs);const c=this.diagnostic.inputs.contacts,keys=lead==='I'?['RA','LA']:lead==='II'?['RA','LL']:lead==='III'?['LA','LL']:['RA','LA','LL'];return this.state.patient.connected&&c.RL&&keys.every(k=>c[k as keyof typeof c]);}
  private update(){
    this.updateModules();if(this.now%100===0)this.tickDaily();const s=this.state,p=this.effectivePatient;s.now=this.now;this.monitoring.cprEnabled=this.cprEnabled&&this.enhancedMonitoring;this.aed.cprMs=this.cprEnabled?this.cpr.config.interval*1000:120000;
    if(s.phase==='boot'&&this.now>=this.bootUntil){s.phase='monitor';this.rateSince=this.now;this.rhythmSince=this.now;this.log('boot-ready');}
    if(s.phase!=='monitor')return;
    if(this.dailyEnabled&&this.now%100===0){this.condition('daily-selftest',this.daily.inputs.selfTestFault,'Selbsttest fehlgeschlagen (Training)','technical',3,0);this.condition('daily-printer',!!this.daily.printerIssue(),this.daily.printerIssue(),'technical',1,0);}
    if(s.shutdownUntil&&this.now>=s.shutdownUntil){s.shutdownUntil=0;s.menu=null;}
    this.syncEcgQuality();if(!this.modulesEnabled)this.pacer.tick(this.now,p,this.aed.inputs,true);this.stepPhysiology();
    const ecgAvailable=this.ecgEnabled?(['manual','aed'].includes(s.mode)?this.aed.contactValid()&&!this.aed.inputs.disturbed:this.ecgHfSource()!==null):['manual','aed'].includes(s.mode)?this.aed.contactValid():this.enhancedMonitoring?(['I','II','III'].some(l=>this.monitorLeadAvailable(l))||this.aed.contactValid()):p.connected;
    const monitoring=['monitor','pacer'].includes(s.mode);
    const available=ecgAvailable&&this.now-this.rateSince>=2000;
    // Scenario responses, not measured HR or the proprietary monitor/AED detector.
    s.hr=!available||p.rhythm==='vf'?null:p.rhythm==='asystole'?(this.now-this.rhythmSince>=5000?0:null):Math.round(p.rate);
    if(this.circulationEnabled&&available&&!['vf','asystole'].includes(p.rhythm))s.hr=this.circulation.frame.heartRate;
    if(!this.circulationEnabled&&this.pacer.engaged&&monitoring&&ecgAvailable){const h=this.pacer.physiology(this.now,p).hr;s.hr=p.rhythm==='vf'?null:p.rhythm==='asystole'&&this.now-this.rhythmSince>=5000?0:h;}
    s.analysisLabel=!ecgAvailable?'disconnected':p.rhythm==='sinus'?'organized':p.rhythm;
    this.aed.tick(this.now,p,s.mode==='aed');
    this.manual.tick(this.now,this.dailyEnabled&&this.daily.isolated?{...p,rhythm:'asystole'}:p,s.mode==='manual');this.settleModuleEnergy();
    this.condition('lead-off',monitoring&&this.boxLink&&!p.connected,'EKG-Elektr. lose','technical',2,CLASSIC.leadOffDelayMs);
    for(const value of ['missing','full','error'] as const)this.condition(`cf-${value}`,this.longTerm.storage===value,value==='missing'?'CF-Karte fehlt':value==='full'?'CF-Karte voll':'CF-Kartenfehler','technical',1,0);
    this.condition('pacer-ecg-loss',this.pacer.active&&!p.connected&&this.pacer.state.notice.includes('Pacer FIX'),'Kein EKG-Kabel (Schrittm.)','technical',3,0);
    const rhythm=monitoring&&ecgAvailable&&s.vtVfEnabled&&['vt','vf'].includes(p.rhythm);
    this.condition('vt-vf',rhythm,'VT/VF möglich','physiological',3,CLASSIC.rhythmAlarmDelayMs);
    this.condition('hr-low',monitoring&&(!this.enhancedMonitoring||this.monitoring.config.limits.HF.enabled)&&s.hr!==null&&s.hr<s.lower,`HF < ${s.lower}/min`,'physiological',3,CLASSIC.rateAlarmDelayMs);
    this.condition('hr-high',monitoring&&(!this.enhancedMonitoring||this.monitoring.config.limits.HF.enabled)&&s.hr!==null&&s.hr>s.upper,`HF > ${s.upper}/min`,'physiological',3,CLASSIC.rateAlarmDelayMs);
    if(this.enhancedMonitoring&&this.now%100===0){
      for(const contact of (this.ecgEnabled?ELECTRODES:LIMB_ELECTRODES))this.condition(`monitor-contact-${contact}`,monitoring&&p.connected&&(!contact.startsWith('V')||this.diagnostic.inputs.chestCable)&&!this.diagnostic.inputs.contacts[contact],`EKG-Elektr. (${contact}) lose`,'technical',2,1000);
      if(this.ecgEnabled)this.condition('ecg-disturbed',monitoring&&p.connected&&LIMB_ELECTRODES.every(e=>this.diagnostic.inputs.contacts[e])&&!this.ecg.monitoringClean(true,this.diagnostic.inputs,this.now),'EKG-Signal gestört · Training','technical',2,1000);
      this.condition('covert-mode',this.monitoring.config.covert,'COVERT MODE','technical',3,0);
      const m=this.monitoring;const effective=this.effectivePatient;s.nibpResult=m.tick(this.now,this.modulesEnabled?this.physiologicalPatient:effective,this.modulesEnabled?this.boxHr():s.hr,s.nibpResult,this.boxReady);s.nibpUntil=m.cuff.running?m.cuff.until:0;
      for(const key of LIMIT_KEYS.filter(k=>k!=='HF')){const l=m.config.limits[key],v=m.value(key,s.nibpResult),priority=key==='PP'||key==='AF'?3:2,delay=key.startsWith('T')?30000:5000;
        for(const edge of ['low','high'] as const){const bound=l[edge],on=monitoring&&this.boxLink&&l.enabled&&v!==null&&bound!==null&&(edge==='low'?v<bound:v>bound),text=`${key} ${edge==='low'?'<':'>'} ${key==='SpHb'&&this.monitorDisplayEnabled&&bound!==null?sphbDisplay(bound,this.monitorDisplay.config.sphbUnit)!.toFixed(1):key==='CO2'&&bound!==null&&m.config.co2Unit==='kPa'?(bound/7.50062).toFixed(1):bound} ${key==='SpHb'&&this.monitorDisplayEnabled?this.monitorDisplay.config.sphbUnit:key==='CO2'?m.config.co2Unit:''}`;this.condition(`monitor-${key}-${edge}`,on,text,'physiological',priority,delay);}}
      this.condition('co2-overrange',this.respirationEnabled&&this.respiration.inputs.enabled&&effective.capnoConnected&&m.inputs.co2==='valid'&&this.respiration.frame.co2Overrange,'CO2 außerhalb Messbereich · Training','technical',2,1000);
      this.condition('co2-apnoea',monitoring&&effective.capnoConnected&&m.inputs.co2==='valid'&&effective.respiration===0&&m.config.limits.AF.enabled,'CO2-Apnoe','physiological',3,5000);
      this.condition('spo2-probe',this.boxLink&&m.seen.ox&&(!effective.oximeterConnected||m.inputs.oximeter==='off-patient'),'Oxi-Sensor lose','technical',2,1000);
      this.condition('spo2-perfusion',effective.oximeterConnected&&(m.inputs.oximeter==='low-perfusion'||m.derivedLowPerfusion),'Oxi: niedrige Perfusion','technical',2,1000);
      this.condition('spo2-error',effective.oximeterConnected&&m.inputs.oximeter==='error','Oxi Fehler (1)','technical',2,0);
      this.condition('co2-cable',this.boxLink&&m.seen.co2&&!effective.capnoConnected,'CO2-Kabel lose','technical',2,1000);
      this.condition('co2-error',effective.capnoConnected&&m.inputs.co2!=='valid',m.inputs.co2==='blocked'?'CO2 Okklusion':'CO2-Fehler','technical',2,1000);
      this.condition('nibp-failure',!!m.cuff.error,m.cuff.error,'technical',2,0);
      m.inputs.temperature.forEach((t,i)=>this.condition(`temperature-${i}`,this.boxLink&&m.seen.temp[i]&&!t.connected,`T${i+1}-Sensor lose`,'technical',2,1000));
      m.inputs.pressure.forEach((p,i)=>{this.condition(`pressure-loss-${i}`,this.boxLink&&m.pressureSeen[i]&&!p.connected,`IBD P${i+1}-Sensor lose`,'technical',2,1000);this.condition(`pressure-calibration-${i}`,m.calibrationError[i],`IBD Kalibrierfehler P${i+1}`,'technical',2,0);});
    }else if(!this.enhancedMonitoring){const savedPatient=s.patient;s.patient=this.effectivePatient;tick(this.now,s);s.patient=savedPatient;}
    if(this.enhancedMonitoring&&this.now%1000===0)this.monitoring.collectTrend(this.now,s.nibpResult,PARAMETERS.filter(p=>this.monitoring.outOfRange(p,s.nibpResult)));

  }
  private collectPrintTrend(){
    if(this.now%1000!==0||this.lastTrendAt===this.now)return;
    this.lastTrendAt=this.now;
    if(this.monitoring.legacyMeasurements){
      const p=this.effectivePatient,perfusion=p.pulsePresent&&!['vf','asystole'].includes(p.rhythm);
      this.trendRows.push({at:this.now,hr:this.state.hr,spo2:p.oximeterConnected&&perfusion?p.spo2:null,pulse:p.oximeterConnected&&perfusion?p.pulse:null,co2:p.capnoConnected?p.co2:null,respiration:p.capnoConnected?p.respiration:null});
    }else{
      const respiration=this.monitorValue('AF');
      this.trendRows.push({at:this.now,hr:this.monitorValue('HF'),spo2:this.monitorValue('SpO2'),pulse:this.monitorValue('PP'),co2:this.boxLink?this.monitoring.etco2ForPrint(this.now):null,respiration});
    }
    if(this.trendRows.length>120)this.trendRows.shift();
  }
  startCourse(){this.setPatient({rhythm:'sinus',rate:60,pulse:60,pulsePresent:true,spo2:99,respiration:12,co2:37,systolic:122,diastolic:82});this.timelineStart=this.now;this.timelineIndex=0;this.log('course-start');}
  get course(){return this.timelineStart===null?null:{elapsed:this.now-this.timelineStart,step:this.timelineIndex};}
  private scheduled(){
    if(this.timelineStart===null)return;
    const steps:[number,Partial<Patient>][]=[
      [8000,{rhythm:'vt',rate:180,pulse:180,pulsePresent:true,spo2:95,co2:34}],
      [26000,{rhythm:'vf',pulse:0,pulsePresent:false,spo2:0,co2:18}],
      [44000,{rhythm:'asystole',pulse:0,pulsePresent:false,co2:10}],
      [60000,{rhythm:'sinus',rate:60,pulse:60,pulsePresent:true,spo2:99,co2:37}],
    ];
    while(this.timelineIndex<steps.length&&this.now-this.timelineStart>=steps[this.timelineIndex][0]){this.setPatient(steps[this.timelineIndex][1]);this.timelineIndex++;}
  }
  advanceTo(ms:number){
    if(!Number.isFinite(ms)||ms<this.now)throw new Error('Simulation time must be finite and monotonic');
    const target=Math.floor(ms/2);
    while(this.sampleCount<target){
      if(this.circulationEnabled)this.stepPhysiology();this.scheduled();this.stepPhysiology();this.update();this.updateMonitorDisplay();this.updateCpr();this.updateSpecials();this.updateTrends();const p=this.intrinsicPatient;const t=this.now/1000;const s=this.pacer.engaged&&['monitor','pacer'].includes(this.state.mode)?this.pacer.waveform(this.now,p):{...sample(t,p,this.physiologyEnabled),stim:0};
      if(this.physiologyEnabled){s.pleth=this.physiology.frame.pleth;s.capno=this.physiology.frame.capno;}
      if(this.blend&&!this.pacer.engaged){const w=Math.min(1,(this.now-this.blend.at)/80);const prev=sample(t,this.blend.patient,this.physiologyEnabled);for(const lead of CHANNELS.slice(0,6) as Lead[])s.leads[lead]=prev.leads[lead]*(1-w)+s.leads[lead]*w;if(w===1)this.blend=null;}
      const measuring=this.state.phase==='monitor';
      if(measuring)this.collectPrintTrend();
      while(this.alarmEventsPending.length){const alarm=this.alarmEventsPending.shift()!;this.markEvent(`Alarm: ${alarm.text}`,false);}
      const offsets=this.ecgEnabled?this.ecg.offsets(this.now,this.diagnostic.inputs):undefined;const monitored=offsets?this.ecg.limbSignal(s.leads,offsets):s.leads;
      if(measuring&&this.state.mode==='monitor'&&!(this.diagnostic.retiredReferenceId!==null&&this.blend&&!this.pacer.engaged))this.diagnostic.feed(this.now,this.modulesEnabled?this.effectivePatient:p,s.leads,this.pacer.engaged,offsets,this.state.patient);
      const i=this.sampleCount%this.capacity;const values=[...CHANNELS.slice(0,6).map(l=>measuring&&(this.enhancedMonitoring?this.monitorLeadAvailable(l):p.connected)?monitored[l as Lead]:NaN),measuring&&this.boxLink&&p.oximeterConnected&&(!this.enhancedMonitoring||this.monitoring.inputs.oximeter==='valid')?s.pleth:NaN,measuring&&this.boxLink&&p.capnoConnected&&(!this.enhancedMonitoring||this.monitoring.inputs.co2==='valid')?s.capno:NaN,measuring&&(this.dailyEnabled&&this.daily.isolated?this.daily.testContactValid&&this.defiLink:this.aed.contactValid())?this.dailyEnabled&&this.daily.isolated?0:s.leads.II+(this.ecgEnabled&&this.aed.inputs.disturbed?.24*Math.sin(2*Math.PI*3.17*t):0):NaN,measuring&&this.defiLink?s.stim:NaN];
      const localII=this.modulesEnabled&&this.boxReady&&this.ecg.available('II',p.connected,this.diagnostic.inputs)?monitored.II:NaN,localDE=this.modulesEnabled&&this.boxReady&&this.modules.boxToDefi()&&this.localTherapy.padsConnected&&this.localTherapy.moduleAvailable&&this.localTherapy.impedance>15&&this.localTherapy.impedance<=600?s.leads.II:NaN;this.longTerm.feed(this.now,this.modulesEnabled?this.boxReady:measuring,this.modulesEnabled?localII:values[1],this.modulesEnabled?localDE:values[8]);
      this.monitoring.recordPressure(this.now,this.modulesEnabled?this.boxReady:measuring,this.physiologicalPatient);this.buffer.set(values,i*STRIDE);
      if(this.ibdEnabled&&this.ibd.active){if(this.state.mode!=='monitor'||!measuring)this.stopIbdPrint('mode');else{const signals:Partial<Record<PrintSignal,number>>={};CHANNELS.forEach((name,n)=>{if(name!=='Stim_mA')signals[name as PrintSignal]=values[n];});for(let n=0;n<4;n++)signals[`P${n+1}` as PrintSignal]=this.monitoring.pressureBuffer[i*4+n];if(this.cprEnabled)signals.CPR=this.cpr.valueAt(this.now);this.ibd.feed(this.now,signals);if(!this.ibd.active){this.settleModuleEnergy();this.state.message='Echtzeitausdruck beendet';}}}
      if(this.state.phase==='monitor'&&p.connected&&this.state.hr!==null&&this.state.hr>0&&(this.physiologyEnabled?this.physiology.frame.electricalAt!==null&&this.physiology.frame.electricalAt*1000>this.lastBeat:this.now-this.lastBeat>=60000/p.rate)){this.lastBeat=this.physiologyEnabled?this.physiology.frame.electricalAt!*1000:this.now;this.onBeat();}
      this.sampleCount++;if(this.sampleCount%50===0)this.finishEvents();
    }
    if(this.circulationEnabled)this.stepPhysiology();this.update();this.updateMonitorDisplay();this.updateCpr();this.updateSpecials();this.updateTrends();
  }
  snapshot(){return {buffer:this.buffer.slice(),index:this.sampleCount%this.capacity,total:this.sampleCount,time:this.now/1000};}
  trace(startMs:number,endMs:number):Trace {
    const start=Math.max(0,Math.ceil(startMs/2),this.sampleCount-this.capacity),end=Math.min(this.sampleCount,Math.ceil(endMs/2));
    const samples:number[][]=[];for(let n=start;n<end;n++)samples.push(Array.from(this.buffer.subarray((n%this.capacity)*STRIDE,(n%this.capacity)*STRIDE+STRIDE)));
    return {rate:SAMPLE_RATE,channels:this.legacyTrace?CHANNELS.slice(0,9):CHANNELS,startMs:start*2,samples:this.legacyTrace?samples.map(row=>row.slice(0,9)):samples};
  }
  markEvent(label='Manuell',recordAction=true){
    if(this.state.phase!=='monitor')return;
    // Resolve same-time input changes before a user snapshot, matching replay.
    // Automatic shock callbacks already run inside update and must not re-enter it.
    if(recordAction)this.update();
    const s=this.state;const event:MonitorEvent={id:`${this.epoch}-${this.events.length+1}`,timeMs:this.now,isoTime:new Date(Date.parse(this.epoch)+this.now).toISOString(),label,profile:CLASSIC.id,patient:{...s.patient},hr:s.hr,lead:s.lead,gain:s.gain,gainAuto:s.gainAuto,speed:s.speed,alarms:structuredClone(this.alarms.filter(a=>a.ended===null)),trace:this.trace(this.now-CLASSIC.eventPreMs,this.now),complete:false,postTruncated:false};
    if(this.breathingActive)event.breathing=this.breathing.snapshot();
    if(this.bloodGasEnabled&&this.bloodGas.inputs.enabled)event.bloodGas=this.bloodGas.snapshot();
    if(this.lungEnabled&&this.lung.inputs.enabled)event.lung=this.lung.snapshot();
    if(this.heartEnabled&&this.heart.inputs.enabled)event.heart=this.heart.snapshot();
    if(this.reflexEnabled&&this.reflex.frame.engaged)event.reflex=this.reflex.snapshot();if(this.bloodEnabled&&this.blood.inputs.enabled)event.blood=this.blood.snapshot();if(this.oxygenEnabled&&this.oxygen.inputs.enabled)event.oxygen=this.oxygen.snapshot();if(this.respirationEnabled&&this.respiration.inputs.enabled)event.respiration=this.respiration.snapshot();if(this.circulationEnabled)event.circulation=this.circulation.snapshot();if(this.physiologyEnabled)event.physiology=this.physiology.snapshot();if(this.dailyEnabled&&(this.daily.active||this.daily.reports.length||this.daily.isolated))event.daily=this.daily.snapshot();if(this.modulesEnabled)event.modules=this.modules.snapshot();if(this.ecgEnabled)event.ecg=this.ecgSnapshot();
    if(this.pacer.state.entered)event.pacer={state:this.pacer.snapshot(),physiology:this.pacer.physiology(this.now,s.patient),centralPulse:this.pacer.centralPulse(this.now,s.patient),...(this.modulesEnabled?{moduleId:this.modulePacerOwner}:{})};
    if(s.mode==='pacer'){event.lead=this.ecgEnabled?(this.autoEcgLead(true)??'II'):s.patient.connected?'II':'DE';event.speed=25;}
    if(s.mode==='aed'){event.lead='DE';event.gain=1;event.gainAuto=false;event.speed=25;event.aed={state:this.aed.snapshot(),inputs:{...this.aed.inputs}};}
    if(s.mode==='manual'){event.lead='DE';event.gain=1;event.gainAuto=false;event.speed=25;event.manual={state:this.manual.snapshot(),inputs:{...this.manual.inputs},shock:label.startsWith('Schock abgegeben')?structuredClone(this.manual.shocks.at(-1)??null):null};}
    if(this.cprEnabled&&this.enhancedMonitoring)event.cpr=this.cpr.snapshot();
    if(this.ibdEnabled&&this.enhancedMonitoring)event.ibd=structuredClone({profile:IBD_PROFILE,config:this.ibd.config});
    if(this.monitorDisplayEnabled&&this.enhancedMonitoring)event.monitorDisplay=this.monitorDisplay.snapshot();
    if(this.specialsEnabled&&this.enhancedMonitoring)event.monitorSpecials=this.specials.snapshot();
    if(this.enhancedMonitoring)event.monitoring=structuredClone({config:this.monitoring.config,inputs:this.monitoring.inputs,readings:this.monitoring.readings,calibrated:this.monitoring.calibrated});
    if(this.ecgEnabled&&s.mode==='monitor')event.lead=this.autoEcgLead()??s.lead;else if(this.enhancedMonitoring&&s.mode==='monitor'&&!this.monitorLeadAvailable(s.lead)&&this.aed.contactValid())event.lead='DE';
    this.events.push(event);s.eventCount=this.events.length;s.message='Ereignis aufgezeichnet';if(recordAction)this.log('event',label);this.onEvent(event);return event;
  }
  private finishEvents(force=false){for(const event of this.events.filter(e=>!e.complete)){if(force||this.now>=event.timeMs+CLASSIC.eventPostMs){event.trace=this.trace(event.timeMs-CLASSIC.eventPreMs,Math.min(this.now,event.timeMs+CLASSIC.eventPostMs));event.postTruncated=this.now<event.timeMs+CLASSIC.eventPostMs;event.complete=true;this.onEvent(event);}}}
  logSettings(){const s=this.state;this.log('settings',{lead:s.lead,gain:s.gain,gainAuto:s.gainAuto,speed:s.speed,lower:s.lower,upper:s.upper,vtVfEnabled:s.vtVfEnabled,view:s.view,menu:s.menu,selection:s.selection,focus:s.focus,editing:s.editing,qrsVolume:s.qrsVolume,frozen:s.frozen,message:s.message,nibpUntil:s.nibpUntil});}
  exportSession():Session{return {schema:27,breathing:this.breathing.snapshot(),bloodGas:this.bloodGas.snapshot(),lung:this.lung.snapshot(),heart:this.heart.snapshot(),reflex:this.reflex.snapshot(),blood:this.blood.snapshot(),oxygen:this.oxygen.snapshot(),respiration:this.respiration.snapshot(),...(this.circulationEnabled?{circulation:this.circulation.snapshot()}:{}),physiology:this.physiology.snapshot(),...(this.dailyEnabled?{daily:this.daily.snapshot()}:{}),...(this.modulesEnabled?{modules:this.modules.snapshot(),modulePacerOwner:this.modulePacerOwner,therapyRequested:{...this.therapyRequested}}:{}),...(this.trendsEnabled?{trends:this.trends.snapshot()}:{}),...(this.ecgEnabled?{ecg:this.ecgSnapshot()}:{}),deviceConfiguration:this.configuration.snapshot(),cpr:this.cpr.snapshot(),ibd:this.ibd.snapshot(),monitorDisplay:this.monitorDisplay.snapshot(),monitorSpecials:this.specials.snapshot(),monitoringProfile:this.monitoring.profile,monitoring:this.monitoring.snapshot(),profile:CLASSIC.id,manualProfile:MANUAL.id,aedProfile:AED.id,epoch:this.epoch,durationMs:this.now,actions:structuredClone(this.actions),events:structuredClone(this.events),aedJournal:structuredClone(this.aed.journal),shocks:structuredClone(this.aed.shocks),manualJournal:structuredClone(this.manual.journal),manualShocks:structuredClone(this.manual.shocks),pacerProfile:PACER.id,pacerJournal:structuredClone(this.pacer.journal),pacerPulses:structuredClone(this.pacer.pulses),diagnosticProfile:DIAGNOSTIC.id,diagnosticJournal:structuredClone(this.diagnostic.journal),diagnosticRecords:structuredClone(this.diagnostic.records),printProfile:PRINT_PROFILE,printReceipts:structuredClone(this.printReceipts),longTermProfile:LONG_TERM.id,longTermRecords:this.longTerm.snapshots()};}
}

export function applyRecordedAction(engine:MonitorEngine,a:Action){
  if(a.kind==='breathing-inputs'){engine.setBreathingInputs(a.value as Partial<BreathingInputs>);return;}if(a.kind==='blood-gas-inputs'){engine.setBloodGasInputs(a.value as Partial<BloodGasInputs>);return;}if(a.kind==='blood-gas-sample'){engine.sampleBloodGas();return;}if(a.kind==='lung-inputs'){engine.setLungInputs(a.value as Partial<LungInputs>);return;}if(a.kind==='heart-inputs'){engine.setHeartInputs(a.value as Partial<HeartInputs>);return;}if(a.kind==='reflex-inputs'){engine.setReflexInputs(a.value as Partial<ReflexInputs>);return;}if(a.kind==='blood-inputs'){engine.setBloodInputs(a.value as Partial<BloodInputs>);return;}if(a.kind==='blood-command'){engine.bloodCommand(a.value as BloodCommand);return;}if(a.kind==='oxygen-inputs'){engine.setOxygenInputs(a.value as Partial<OxygenInputs>);return;}if(a.kind==='respiration-inputs'){engine.setRespirationInputs(a.value as Partial<RespirationInputs>);return;}if(a.kind==='circulation-inputs'){engine.setCirculationInputs(a.value as Partial<CirculationInputs>);return;}if(a.kind==='daily-baseline'){engine.restoreDaily(a.value);return;}if(a.kind==='daily-command'){engine.dailyCommand(a.value as DailyCommand);return;}
  if(a.kind==='module-baseline'){engine.restoreModules(a.value);return;}if(a.kind==='module-command'){engine.moduleCommand(a.value as ModuleCommand);return;}if(a.kind==='configuration-state'){engine.configuration.restoreReplay(a.value as ReturnType<DeviceConfiguration['snapshot']>);return;}
  if(a.kind==='diagnostic-reference'){
    if(typeof a.value==='number')engine.setDiagnosticReference(a.value,false);
    else if(a.value&&typeof a.value==='object'&&'id' in a.value&&typeof a.value.id==='number')engine.setDiagnosticReference(a.value.id);
    return;
  }
  if(a.kind==='power-on')engine.power();else if(a.kind==='patient')engine.setPatient(a.value as Partial<Patient>);
  else if(a.kind==='mode'){if(a.value==='aed')engine.enterAed();else if(a.value==='manual')engine.enterManual();else if(a.value==='pacer')engine.enterPacer();else engine.enterMonitor();}
  else if(a.kind==='cpr-config')engine.setCprConfig(a.value as CprConfig);
  else if(a.kind==='cpr-inputs')engine.setCprInputs(a.value as Partial<CprInputs>);
  else if(a.kind==='cpr-metronome')engine.setMetronome(a.value as MetronomeMode);
  else if(a.kind==='cpr-compression')engine.compressCpr();
  else if(a.kind==='cpr-test')engine.testCprModule();
  else if(a.kind==='ibd-config')engine.setIbdConfig(a.value as IbdConfig);
  else if(a.kind==='ibd-print-start')engine.startIbdPrint();
  else if(a.kind==='ibd-print-stop')engine.stopIbdPrint(a.value as string);
  else if(a.kind==='monitor-display-config')engine.setMonitorDisplay(a.value as MonitorDisplayConfig);
  else if(a.kind==='monitor-special-config')engine.setSpecialConfig(a.value as SpecialConfig);
  else if(a.kind==='monitor-inputs')engine.setMonitoringInputs(a.value as Partial<MonitoringInputs>);
  else if(a.kind==='monitor-config')engine.setMonitoringConfig(a.value as MonitoringConfig);
  else if(a.kind==='monitor-calibrate')engine.calibratePressure(a.value as number);
  else if(a.kind==='monitor-cuff'){const v=a.value as {command:string;value?:number};engine.cuffCommand(v.command,v.value);}
  else if(a.kind==='lz-open')engine.openLongTerm();
  else if(a.kind==='lz-close')engine.closeLongTerm();
  else if(a.kind==='lz-rotate')engine.rotateLongTerm(a.value as number);
  else if(a.kind==='lz-zoom')engine.zoomLongTerm(a.value as number);
  else if(a.kind==='lz-timeline')engine.toggleLongTermTimeline();
  else if(a.kind==='lz-storage')engine.setLongTermStorage(a.value as StorageState);
  else if(a.kind==='lz-checkpoint')engine.checkpointLongTerm();
  else if(a.kind==='lz-finish')engine.finishLongTerm(a.value as string);
  else if(a.kind==='print-settings')engine.setPrintSettings(a.value);
  else if(a.kind==='print-settings-open')engine.openPrintSettings();
  else if(a.kind==='print-settings-rotate')engine.rotatePrintSettings(a.value as number);
  else if(a.kind==='print-settings-field')engine.confirmPrintField();
  else if(a.kind==='print-settings-close')engine.closePrintSettings(a.value as boolean);
  else if(a.kind==='diagnostic-print')engine.recordDiagnosticPrint(a.value as Omit<PrintReceipt,'id'|'profile'|'completedAt'>);
  else if(a.kind==='diagnostic-open')engine.openDiagnostic();
  else if(a.kind==='diagnostic-close')engine.closeDiagnostic();
  else if(a.kind==='trend-config')engine.setTrendConfig(a.value as TrendConfig);
  else if(a.kind==='trend-open')engine.openTrends();
  else if(a.kind==='trend-close')engine.closeTrends();
  else if(a.kind==='trend-command'){const v=a.value as {command:'page'|'scroll'|'table'|'latest';value:number};engine.trendCommand(v.command,v.value);}
  else if(a.kind==='ecg-artifacts')engine.setEcgArtifacts(a.value as Partial<Record<Electrode,Artifact>>);
  else if(a.kind==='diagnostic-inputs')engine.setDiagnosticInputs(a.value as DiagnosticPatch);
  else if(a.kind==='diagnostic-capture')engine.captureDiagnostic();
  else if(a.kind==='diagnostic-gain')engine.changeDiagnosticGain(a.value as number);
  else if(a.kind==='diagnostic-filter')engine.toggleDiagnosticFilter();
  else if(a.kind==='diagnostic-patient-rotate')engine.rotateDiagnosticPatient(a.value as number);
  else if(a.kind==='diagnostic-patient-field')engine.confirmDiagnosticField();
  else if(a.kind==='diagnostic-patient-confirm')engine.confirmDiagnosticPatient();
  else if(a.kind==='diagnostic-continue')engine.continueDiagnostic();
  else if(a.kind==='pacer-model')engine.setCaptureModel(a.value as Partial<CaptureModel>);
  else if(a.kind==='pacer-mode')engine.setPacerMode(a.value as PacerMode);
  else if(a.kind==='pacer-frequency')engine.setPacerFrequency(a.value as number);
  else if(a.kind==='pacer-current')engine.setPacerCurrent(a.value as number);
  else if(a.kind==='pacer-edit')engine.editPacer(a.value as 'frequency'|'currentMa'|null);
  else if(a.kind==='pacer-rotate')engine.rotatePacer(a.value as number);
  else if(a.kind==='pacer-request'){const action=a.value as NonNullable<MonitorEngine['pendingPacerAction']>;if(action==='aed')engine.enterAed();else if(action==='manual')engine.enterManual();else if(action==='power')engine.power();else engine.pacerCommand(action);}
  else if(a.kind==='pacer-confirm')engine.confirmPacer(a.value as boolean,false);
  else if(a.kind==='central-pulse-check')engine.checkCentralPulse();
  else if(a.kind==='manual-dial-enable')engine.enterManual();
  else if(a.kind==='manual-energy')engine.chooseManualEnergy(a.value as number);
  else if(a.kind==='manual-energy-rotate')engine.rotateManualEnergy(a.value as number);
  else if(a.kind==='manual-energy-confirm')engine.confirmManualEnergy();
  else if(a.kind==='manual-sync')engine.setManualSync(a.value as SyncMode);
  else if(a.kind==='manual-charge')engine.chargeManual();else if(a.kind==='manual-cancel')engine.cancelManual();
  else if(a.kind==='manual-shock-press')engine.pressShock();else if(a.kind==='manual-shock-release')engine.releaseShock();
  else if(a.kind==='therapy')engine.setTherapy(a.value as Partial<TherapyInputs>);
  else if(a.kind==='aed-analyse')engine.analyseAed();else if(a.kind==='aed-cancel')engine.cancelAed();
  else if(a.kind==='aed-shock-press')engine.pressShock();else if(a.kind==='aed-shock-release')engine.releaseShock();
  else if(a.kind==='alarm-pause')engine.state.mutedUntil=a.value as number;
  else if(a.kind==='alarm-ack'){const found=engine.alarms.find(x=>x.id===a.value);if(found)found.acknowledged=true;}
  else if(a.kind==='settings')Object.assign(engine.state,a.value);
  else if(a.kind==='event')engine.markEvent(a.value as string);
  else if(a.kind==='shutdown-request')engine.power();else if(a.kind==='shutdown-confirm')engine.shutdown(true);else if(a.kind==='shutdown-cancel')engine.shutdown(false);
}

/** Replay records device inputs at their original sample times; never consumes stored diagnoses. */
export function replaySession(session:Session,endMs:number){
  if((session.schema>=4||session.pacerProfile)&&session.pacerProfile!==PACER.id)throw new Error('Unsupported pacer profile');
  if(session.schema>=5&&session.diagnosticProfile!==DIAGNOSTIC.id)throw new Error('Unsupported diagnostic profile');
  if(session.schema>=6&&session.printProfile!==PRINT_PROFILE)throw new Error('Unsupported print profile');
  if(session.schema>=7&&session.longTermProfile!==LONG_TERM.id)throw new Error('Unsupported long-term profile');
  if(session.schema>=8&&!MONITORING_PROFILES.some(profile=>profile===session.monitoringProfile))throw new Error('Unsupported monitoring profile');
  if(session.schema>=9&&session.monitorSpecials?.profile!==MONITOR_SPECIALS_PROFILE)throw new Error('Unsupported monitoring specialties profile');
  if(session.schema>=10&&session.monitorDisplay?.profile!==MONITOR_DISPLAY_PROFILE)throw new Error('Unsupported monitoring display profile');
  if(session.schema>=11&&session.ibd?.profile!==IBD_PROFILE)throw Error('Unsupported IBD profile');
  if(session.schema>=13&&session.deviceConfiguration?.profile!==DEVICE_CONFIGURATION_PROFILE)throw Error('Unsupported device configuration profile');
  if(session.schema>=12&&session.cpr?.profile!==CPR_PROFILE)throw Error('Unsupported CPR profile');
  if(session.schema>=14&&session.ecg?.profile!==ECG_ELECTRODES_PROFILE)throw Error('Unsupported ECG electrode profile');
  if(session.schema>=15&&session.trends?.profile!==TREND_PROFILE)throw Error('Unsupported trend profile');
  if(session.schema>=17&&session.daily?.profile!==DAILY_PROFILE)throw Error('Unsupported daily check profile');
  if(session.schema>=16&&session.modules?.profile!==MODULE_PROFILE)throw Error('Unsupported module profile');
  if(![3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27].includes(session.schema)||session.profile!==CLASSIC.id||session.manualProfile!==MANUAL.id||session.aedProfile!==AED.id)throw new Error('Unsupported training profile');
  const engine=new MonitorEngine(createMonitorState(),session.epoch);engine.useMonitoringProfile(session.monitoringProfile);engine.breathingEnabled=session.schema>=27;if(session.schema>=27&&session.breathing?.profile!==BREATHING_PROFILE)throw Error('Unsupported spontaneous breathing profile');engine.bloodGasEnabled=session.schema>=26;if(session.schema>=26&&session.bloodGas?.profile!==BLOOD_GAS_PROFILE)throw Error('Unsupported blood gas profile');engine.lungEnabled=session.schema>=25;if(session.schema>=25&&session.lung?.profile!==LUNG_PROFILE)throw Error('Unsupported lung mechanics profile');engine.heartEnabled=session.schema>=24;if(session.schema>=24&&session.heart?.profile!==HEART_PROFILE)throw Error('Unsupported heart mechanics profile');engine.reflexEnabled=session.schema>=23;if(session.schema>=23&&session.reflex?.profile!==REFLEX_PROFILE)throw Error('Unsupported autonomic reflex profile');engine.bloodEnabled=session.schema>=22;if(session.schema>=22&&session.blood?.profile!==BLOOD_PROFILE)throw Error('Unsupported blood volume profile');engine.oxygenEnabled=session.schema>=21;if(session.schema>=21&&session.oxygen?.profile!==OXYGEN_PROFILE)throw Error('Unsupported oxygen transport profile');engine.respirationEnabled=session.schema>=20;if(session.schema>=20&&session.respiration?.profile!==RESPIRATION_PROFILE)throw Error('Unsupported respiration profile');engine.circulationEnabled=session.schema>=19;if(session.schema>=19&&session.circulation?.profile!==HEMODYNAMICS_PROFILE)throw Error('Unsupported circulation profile');engine.physiologyEnabled=session.schema>=18;if(session.schema>=18&&session.physiology?.profile!==PHYSIOLOGY_PROFILE)throw Error('Unsupported physiology profile');engine.dailyEnabled=session.schema>=17;engine.modulesEnabled=session.schema>=16;engine.trendsEnabled=session.schema>=15;engine.ecgEnabled=session.schema>=14;engine.configurationEnabled=session.schema>=13;engine.cprEnabled=session.schema>=12;engine.ibdEnabled=session.schema>=11;engine.enhancedMonitoring=session.schema>=8;engine.specialsEnabled=session.schema>=9;engine.monitorDisplayEnabled=session.schema>=10;engine.legacyTrace=session.schema===3&&!session.pacerProfile;
  for(const a of session.actions){if(a.at>endMs)break;engine.advanceTo(a.at);
    applyRecordedAction(engine,a);
    // course-start is represented by its already timestamped patient inputs; do not schedule twice.
  }
  engine.advanceTo(endMs);return engine;
}

function defaultPowerConfig(config:MonitoringConfig){const fresh=new MonitoringController().config;return {...config,limits:fresh.limits};}
