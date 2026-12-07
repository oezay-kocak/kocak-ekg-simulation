import { MonitorEngine, applyRecordedAction, type Session } from './monitor-engine.ts';
/** Single wall-to-simulation mapping, retaining elapsed time across renderer stalls. */
export class SimulationRunner {
  private engine:MonitorEngine; private anchor=performance.now(); private origin=0;
  private timer:ReturnType<typeof setInterval>|undefined; private playback:Session|null=null; private action=0;
  paused=false;
  private suspended=false;private pausedBeforeSuspend=false;
  constructor(engine:MonitorEngine){this.engine=engine;}
  start(){this.timer=setInterval(()=>this.pump(),20);}
  stop(){clearInterval(this.timer);}
  suspend(){if(this.suspended)return;this.pump();this.suspended=true;this.pausedBeforeSuspend=this.paused;this.paused=true;}
  resume(){if(!this.suspended)return;this.suspended=false;this.origin=this.engine.now;this.anchor=performance.now();this.paused=this.pausedBeforeSuspend;}
  reset(){this.anchor=performance.now();this.origin=this.engine.now;this.playback=null;this.action=0;this.paused=false;}
  play(session:Session){this.engine.reset(session.epoch,false);this.engine.useMonitoringProfile(session.monitoringProfile);this.engine.breathingEnabled=session.schema>=27;this.engine.bloodGasEnabled=session.schema>=26;this.engine.lungEnabled=session.schema>=25;this.engine.heartEnabled=session.schema>=24;this.engine.reflexEnabled=session.schema>=23;this.engine.bloodEnabled=session.schema>=22;this.engine.oxygenEnabled=session.schema>=21;this.engine.respirationEnabled=session.schema>=20;this.engine.circulationEnabled=session.schema>=19;this.engine.physiologyEnabled=session.schema>=18;this.engine.dailyEnabled=session.schema>=17;this.engine.modulesEnabled=session.schema>=16;this.engine.enhancedMonitoring=session.schema>=8;this.engine.specialsEnabled=session.schema>=9;this.engine.trendsEnabled=session.schema>=15;this.engine.ecgEnabled=session.schema>=14;this.engine.configurationEnabled=session.schema>=13;this.engine.cprEnabled=session.schema>=12;this.engine.ibdEnabled=session.schema>=11;this.engine.monitorDisplayEnabled=session.schema>=10;this.reset();this.playback=session;}
  get replaying(){return this.playback!==null;}
  pump(){if(this.paused)return;const desired=this.origin+performance.now()-this.anchor;
    const target=Math.min(desired,this.engine.now+1000,this.playback?.durationMs??Infinity);
    if(this.playback){while(this.action<this.playback.actions.length&&this.playback.actions[this.action].at<=target){const a=this.playback.actions[this.action++];this.engine.advanceTo(a.at);applyRecordedAction(this.engine,a);}}
    this.engine.advanceTo(Math.max(this.engine.now,target));
    if(this.playback&&this.engine.now>=this.playback.durationMs)this.paused=true;
  }
}
