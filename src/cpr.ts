export const CPR_PROFILE='classic-2.3.2-metronome-cpr-training-v1';
export const METRONOME_MODES=['AUS','Erw. 30:2','Erw. kont.','Kind 30:2','Kind 15:2','Kind kont.'] as const;
export type MetronomeMode=typeof METRONOME_MODES[number];
export type CprConfig={adultRate:number;childRate:number;adultBreath:number;childBreath15:number;childBreath30:number;interval:number;unit:'cm'|'in';population:'adult'|'child';releaseReminder:boolean;aamAed:boolean;aamManual:boolean;aamMonitor:boolean;aamVolume:number;compressionVolume:number;breathVolume:number};
export type CprInputs={cable:boolean;sensor:'missing'|'ready'|'inactive'|'expired'|'error';module:boolean;running:boolean;rate:number;depthCm:number;motion:boolean};
export type CprTone={at:number;kind:'compression'|'inspiration'|'expiration';accent:boolean;frequency:number;duration:number;volume:number;revision:number};
export type CprVoice={at:number;text:string;volume:number;revision:number};
export type CprContext={operating:boolean;mode:'monitor'|'aed'|'manual'|'pacer';analysis:boolean;readyAt:number|null;shocks:number;covert:boolean};
export const defaultCprConfig=():CprConfig=>({adultRate:100,childRate:100,adultBreath:4,childBreath15:4,childBreath30:4,interval:120,unit:'cm',population:'adult',releaseReminder:true,aamAed:true,aamManual:true,aamMonitor:true,aamVolume:10,compressionVolume:10,breathVolume:10});
export const defaultCprInputs=():CprInputs=>({cable:false,sensor:'missing',module:true,running:false,rate:100,depthCm:5.5,motion:false});
export function validCprConfig(c:CprConfig){const step=(v:number,lo:number,hi:number)=>Number.isInteger(v)&&v>=lo&&v<=hi&&v%5===0;return !!c&&step(c.adultRate,80,120)&&step(c.childRate,80,140)&&[3,4,5,6].includes(c.adultBreath)&&[3,4,5,6,7,8].includes(c.childBreath15)&&[3,4,5,6,7,8].includes(c.childBreath30)&&[120,180].includes(c.interval)&&['cm','in'].includes(c.unit)&&['adult','child'].includes(c.population)&&['releaseReminder','aamAed','aamManual','aamMonitor'].every(k=>typeof c[k as keyof CprConfig]==='boolean')&&[c.aamVolume,c.compressionVolume].every(v=>Number.isInteger(v)&&v>=3&&v<=10)&&(c.breathVolume===0||Number.isInteger(c.breathVolume)&&c.breathVolume>=3&&c.breathVolume<=10);}
export const cprDepth=(cm:number,unit:'cm'|'in')=>unit==='in'?cm/2.54:cm;
export class CprController{
 config=defaultCprConfig();inputs=defaultCprInputs();mode:MetronomeMode='AUS';revision=0;seen=false;
 state={phase:'off' as 'off'|'compression'|'ventilation'|'paused',pause:'',index:0,frequency:null as number|null,depthCm:null as number|null,prompt:'',valid:false,test:'idle' as 'idle'|'running'|'passed'|'failed'};
 stats={compressions:0,compressionTones:0,accents:0,inspirations:0,expirations:0,voices:0};bars:{at:number;depthCm:number;valid:boolean;green:boolean}[]=[];journal:{at:number;kind:string;detail:string}[]=[];
 onTone:(t:CprTone)=>void=()=>{};onVoice:(v:CprVoice)=>void=()=>{};
 private nextTone:number|null=null;private nextCompression:number|null=null;private beats:number[]=[];private manualUntil=-Infinity;private lastCompression=-Infinity;private nextReminder=Infinity;private nextShallow=-Infinity;private quality='';private promptUntil=0;private shockStamp=0;private testUntil=0;
 private record(at:number,kind:string,detail:string){this.journal.push({at,kind,detail});if(this.journal.length>256)this.journal.shift();}
 reset(){this.config=defaultCprConfig();this.inputs=defaultCprInputs();this.mode='AUS';this.revision=0;this.seen=false;this.state={phase:'off',pause:'',index:0,frequency:null,depthCm:null,prompt:'',valid:false,test:'idle'};this.stats={compressions:0,compressionTones:0,accents:0,inspirations:0,expirations:0,voices:0};this.bars=[];this.journal=[];this.nextTone=null;this.nextCompression=null;this.beats=[];this.manualUntil=-Infinity;this.lastCompression=-Infinity;this.nextReminder=Infinity;this.nextShallow=-Infinity;this.quality='';this.promptUntil=0;this.shockStamp=0;this.testUntil=0;}
 setConfig(c:CprConfig,at:number){if(!validCprConfig(c))return false;if(JSON.stringify(c)===JSON.stringify(this.config))return true;const old=this.config;this.config=structuredClone(c);this.revision++;if(['adultRate','childRate','adultBreath','childBreath15','childBreath30'].some(k=>c[k as keyof CprConfig]!==old[k as keyof CprConfig])){this.nextTone=null;this.state.index=0;}if(old.population!==c.population)this.quality='';this.record(at,'config','CPR-Konfiguration bestätigt');return true;}
 setInputs(patch:Partial<CprInputs>,at:number){if(!patch||typeof patch!=='object'||Object.keys(patch).some(k=>!Object.hasOwn(this.inputs,k)))return false;const c={...this.inputs,...patch};if(['cable','module','running','motion'].some(k=>typeof c[k as keyof CprInputs]!=='boolean')||!['missing','ready','inactive','expired','error'].includes(c.sensor)||!Number.isFinite(c.rate)||c.rate<0||c.rate>200||!Number.isFinite(c.depthCm)||c.depthCm<0||c.depthCm>10)return false;const old=this.inputs;this.inputs=c;if(c.cable)this.seen=true;if(c.cable!==old.cable||c.sensor!==old.sensor||c.module!==old.module||c.rate!==old.rate||c.running!==old.running||c.motion!==old.motion){this.beats=[];this.nextCompression=null;this.state.frequency=null;this.state.valid=false;this.state.depthCm=null;this.quality='';this.revision++;if(!c.running)this.manualUntil=-Infinity;}this.record(at,'inputs','CPR-Szenario geändert');return true;}
 setMode(mode:MetronomeMode,at:number){if(!METRONOME_MODES.includes(mode))return false;if(mode===this.mode)return true;this.mode=mode;this.nextTone=null;this.state.index=0;this.state.phase=mode==='AUS'?'off':'compression';this.state.pause='';this.revision++;this.record(at,'metronome',mode);return true;}
 get sensorReady(){return this.inputs.cable&&this.inputs.module&&this.inputs.sensor==='ready';}
 get target(){return this.config.population==='adult'?{min:5,max:6}:{min:3.5,max:4.5};}
 get targetRate(){return this.mode.startsWith('Kind')?this.config.childRate:this.config.adultRate;}
 get activeMetronome(){return this.mode!=='AUS';}
 get metroAudible(){return this.activeMetronome&&(this.state.phase==='compression'||this.state.phase==='ventilation');}
 get voiceAllowed(){return this.state.valid&&!!this.state.prompt;}
 compression(at:number){if(!this.sensorReady||this.inputs.motion)return false;this.manualUntil=at+3000;this.lastCompression=at;this.beats.push(at);this.beats=this.beats.slice(-5);let frequency:number|null=null;if(this.beats.length>1)frequency=Math.round(60000*(this.beats.length-1)/(at-this.beats[0]));this.state.frequency=frequency!==null&&frequency>=70&&frequency<=150?frequency:null;this.state.valid=this.state.frequency!==null;this.state.depthCm=this.inputs.depthCm;this.bars.push({at,depthCm:this.inputs.depthCm,valid:this.state.valid,green:this.state.valid&&this.inputs.depthCm>=this.target.min});this.bars=this.bars.filter(b=>at-b.at<=10000).slice(-256);this.stats.compressions++;if(!Number.isFinite(this.nextReminder))this.nextReminder=at+30000;return true;}
 moduleTest(at:number){this.state.test='running';this.testUntil=at+2000;this.record(at,'module-test','CPR-Modultest gestartet');}
 private say(at:number,text:string,ctx:CprContext){this.state.prompt=text;this.promptUntil=at+2000;this.record(at,'feedback',text);const enabled=ctx.mode==='aed'?this.config.aamAed:ctx.mode==='manual'?this.config.aamManual:ctx.mode==='monitor'?this.config.aamMonitor:false;if(enabled&&!ctx.covert){this.stats.voices++;this.onVoice({at,text,volume:this.config.aamVolume,revision:this.revision});}}
 private tone(at:number,kind:CprTone['kind'],accent=false){const volume=kind==='compression'?this.config.compressionVolume:this.config.breathVolume;if(!volume)return;const frequency=kind==='compression'?(accent?1020:680):kind==='inspiration'?440:330;this.onTone({at,kind,accent,frequency,duration:kind==='compression'?.07:.22,volume,revision:this.revision});if(kind==='compression'){this.stats.compressionTones++;if(accent)this.stats.accents++;}else if(kind==='inspiration')this.stats.inspirations++;else this.stats.expirations++;}
 tick(at:number,ctx:CprContext){
  if(this.state.test==='running'&&at>=this.testUntil){this.state.test=this.inputs.module?'passed':'failed';this.record(at,'module-test',this.inputs.module?'CPR-Modultest erfolgreich':'Fehler CPR-Modul');}
  if(!ctx.operating||ctx.mode==='pacer'){this.setMode('AUS',at);this.state.frequency=null;this.state.depthCm=null;this.state.valid=false;this.state.prompt='';this.nextCompression=null;this.beats=[];this.nextReminder=Infinity;this.quality='';return;}
  const pause=ctx.analysis?'Analyse':ctx.readyAt!==null&&at-ctx.readyAt<10000?'Schockbereitschaft':'';
  if(this.activeMetronome){if(pause){if(this.state.phase!=='paused'||this.state.pause!==pause){this.state.phase='paused';this.state.pause=pause;this.nextTone=null;this.state.index=0;this.revision++;this.record(at,'pause',pause);}}
   else{if(this.state.phase==='paused'||this.shockStamp!==ctx.shocks){this.nextTone=null;this.state.index=0;this.state.phase='compression';this.revision++;this.record(at,'restart','Erste Kompression');}this.state.pause='';this.nextTone??=at;
    if(at+1e-8>=this.nextTone){const limit=this.mode.includes('kont.')?Infinity:this.mode.includes('15:2')?15:30;
     if(this.state.index<limit){this.state.phase='compression';this.tone(at,'compression',this.state.index>=limit-5);this.state.index++;this.nextTone+=60000/this.targetRate;}
     else{const duration=(this.mode.startsWith('Erw.')?this.config.adultBreath:this.mode.includes('15:2')?this.config.childBreath15:this.config.childBreath30)*1000,part=this.state.index-limit;
      if(part<4){this.state.phase='ventilation';this.tone(at,part%2===0?'inspiration':'expiration');this.state.index++;this.nextTone+=duration/4;}
      else{this.state.index=1;this.state.phase='compression';this.tone(at,'compression');this.nextTone+=60000/this.targetRate;}
     }
    }
   }
  }else{this.state.phase='off';this.state.pause='';this.nextTone=null;}this.shockStamp=ctx.shocks;
  if(this.inputs.running&&this.sensorReady&&this.inputs.rate>0&&!this.inputs.motion){this.nextCompression??=at;if(at+1e-8>=this.nextCompression){this.compression(at);this.nextCompression+=60000/this.inputs.rate;}}
  else this.nextCompression=null;
  const working=this.sensorReady&&!this.inputs.motion&&(this.inputs.running||at<this.manualUntil)&&at-this.lastCompression<3000;
  if(!working){this.state.frequency=null;this.state.valid=false;this.state.depthCm=null;this.state.prompt='';this.quality='';this.nextReminder=Infinity;return;}
  const feedback=this.state.valid&&!ctx.analysis&&ctx.readyAt===null&&this.state.phase!=='ventilation';
  if(!feedback){this.state.prompt='';return;}
  const quality=this.inputs.depthCm<this.target.min?'shallow':'good';
  if(quality!==this.quality){this.quality=quality;if(quality==='shallow'){this.say(at,'Fester drücken',ctx);this.nextShallow=at+7000;}else this.say(at,'Druckmassage gut',ctx);}
  else if(quality==='shallow'&&at>=this.nextShallow){this.say(at,'Fester drücken',ctx);this.nextShallow=at+7000;}
  if(this.config.releaseReminder&&at>=this.nextReminder){this.say(at,'Ganz entlasten',ctx);this.nextReminder=at+30000;}
  else if(at>=this.promptUntil)this.state.prompt=quality==='shallow'?'Fester drücken':'Druckmassage gut';
 }
 valueAt(at:number){if(!this.state.valid)return NaN;const b=this.bars.at(-1);if(!b)return NaN;const age=at-b.at,period=this.state.frequency?60000/this.state.frequency:600;return age>=0&&age<=period?b.depthCm*Math.sin(Math.PI*Math.min(1,age/(period*.7))):0;}
 snapshot(){return structuredClone({profile:CPR_PROFILE,config:this.config,inputs:this.inputs,mode:this.mode,revision:this.revision,seen:this.seen,state:this.state,stats:this.stats,bars:this.bars,journal:this.journal});}
}
