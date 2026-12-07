import {translateUi} from './english-ui.ts';
import {trendWindow,trendScale,trendDisplay,trendText,trendTime,trendUnit} from '../electron/trend-print.mjs';
import {cprDepth} from './cpr.ts';
import { Application, Graphics, Text, Container, Rectangle } from 'pixi.js';
import 'pixi.js/unsafe-eval';
import { SAMPLE_RATE } from './signal.ts';
import { state, menuItems } from './state.ts';
import { MonitorEngine, CHANNELS, STRIDE } from './monitor-engine.ts';
import { AED } from './aed.ts';
import { MANUAL } from './manual.ts';
import { DIAGNOSTIC_LEADS } from './diagnostic-signal.ts';
import { DIAGNOSTIC } from './diagnostic.ts';
import {LONG_TERM} from './long-term.ts';
import {sphbDisplay,pressureProjection,type PressureRange} from './monitor-display.ts';
import {PARAMETERS,parameterUnit,etco2AgeLabel,type Parameter} from './monitoring.ts';

const C={paper:0xf0f1e8,ink:0x111713,blue:0x0000ad,red:0xd82220,purple:0xa100c4,line:0xb5b8b0};
// 8.4-inch 4:3 logical LCD. OS/window scaling changes physical mm on the desktop.
const PX_PER_MM=800/(8.4*25.4*4/5);
export class Display {
  app=new Application();
  private g=new Graphics(); private labels=new Container();
  private pool:Text[]=[]; private used=0;
  private hits:{x:number;y:number;w:number;h:number;focus:number}[]=[];
  private engine:MonitorEngine;private frozenPressure:Float32Array|null=null;private frozenRanges:PressureRange[]|null=null;private frozenPressureSpeed:number|null=null;
  private frozenCpr:ReturnType<MonitorEngine['cpr']['snapshot']>|null=null;private freezeTime:number|null=null;
  private lastConfigNotice='';private configNoticeAt=0;
  private frozenSnapshot:{buffer:Float32Array;index:number;total:number;time:number}|null=null;
  constructor(engine:MonitorEngine){this.engine=engine;}
  captureScreen(){this.frame();const canvas=this.app.renderer.extract.canvas({target:this.app.stage,frame:new Rectangle(0,0,800,600),resolution:1,clearColor:C.paper}) as HTMLCanvasElement;return canvas.toDataURL('image/png');}
  async init(host:HTMLElement) {
    await this.app.init({width:800,height:600,resolution:window.devicePixelRatio||1,autoDensity:true,background:C.paper,antialias:true,preference:'webgl'});
    host.appendChild(this.app.canvas);
    this.app.canvas.style.width='100%';this.app.canvas.style.height='100%';
    this.app.stage.addChild(this.g,this.labels);
    this.app.ticker.add(()=>this.frame());
    this.app.canvas.addEventListener('click',e=>{if(state.phase!=='monitor'||state.mode==='pacer'||this.engine.longTerm.view.open&&this.engine.longTerm.view.timeline)return;const r=this.app.canvas.getBoundingClientRect();const x=(e.clientX-r.left)/r.width*800,y=(e.clientY-r.top)/r.height*600;if(state.menu)return;const hit=this.hits.find(r=>x>=r.x&&x<r.x+r.w&&y>=r.y&&y<r.y+r.h);if(hit&&(state.mode==='monitor'||hit.focus===100))state.focus=hit.focus;});
  }
  private softLabels=Array<string>(7).fill('');
  private text(value:string,x:number,y:number,size=16,color=C.ink,bold=false) {
    value=translateUi(value);
    if(y>=570&&y<600&&x>=0&&x<800)this.softLabels[Math.floor(x/(800/7))]=value;
    let t=this.pool[this.used];
    if(!t) {t=new Text({text:value,style:{fontFamily:'Arial',fontSize:size,fill:color}});this.pool.push(t);this.labels.addChild(t);}
    t.visible=true;t.text=value;t.position.set(x,y);t.style.fontSize=size;t.style.fill=color;t.style.fontWeight=bold?'bold':'normal';this.used++;
  }
  private rect(x:number,y:number,w:number,h:number,color:number) {this.g.rect(x,y,w,h).fill(color);}
  private line(x:number,y:number,x2:number,y2:number,color=C.line,width=1) {this.g.moveTo(x,y).lineTo(x2,y2).stroke({color,width});}
  private frame(){
    this.softLabels.fill('');this.drawFrame();
    for(let i=0;i<7;i++){const button=document.querySelector<HTMLButtonElement>(`[data-softkey="${i}"]`);if(button&&button.dataset.label!==this.softLabels[i]){button.dataset.label=this.softLabels[i];button.setAttribute('aria-label',`Softkey ${i+1}${this.softLabels[i]?' · '+this.softLabels[i]:''}`);}}
  }
  private drawFrame() {
    if(!state.powered){this.freezeTime=null;this.frozenSnapshot=null;this.frozenPressure=null;this.frozenRanges=null;this.frozenPressureSpeed=null;this.frozenCpr=null;}
    if(state.frozen && this.freezeTime===null) {this.freezeTime=this.engine.now/1000;this.frozenCpr=this.engine.cpr.snapshot();this.frozenSnapshot=this.engine.snapshot();this.frozenPressure=this.engine.monitoring.pressureBuffer.slice();this.frozenRanges=structuredClone(this.engine.monitorDisplay.ranges);this.frozenPressureSpeed=this.engine.monitorDisplay.config.pressureSpeed;}
    if(!state.frozen) {this.freezeTime=null;this.frozenSnapshot=null;this.frozenPressure=null;this.frozenRanges=null;this.frozenPressureSpeed=null;this.frozenCpr=null;}
    this.draw(this.freezeTime??this.engine.now/1000);
  }
  private wave(channel:number,y:number,height:number,color:number,time:number,name?:string,plotWidth=800) {
    const left=43,width=plotWidth-48;
    const pps=(state.mode!=='monitor'?25:channel>=10&&this.engine.monitorDisplayEnabled?(this.frozenPressureSpeed??this.engine.monitorDisplay.config.pressureSpeed):name==='Pleth'?this.engine.monitoring.config.plethSpeed:name==='CO2'?this.engine.monitoring.config.co2Speed:state.speed)*PX_PER_MM;
    const source=this.frozenSnapshot??{buffer:this.engine.buffer,index:this.engine.sampleCount%this.engine.capacity,total:this.engine.sampleCount,time:this.engine.now/1000};
    const cursor=(time*pps)%width;
    const gain=this.effectiveGain();
    const pressureRange=channel>=10&&this.engine.monitorDisplayEnabled?(this.frozenRanges??this.engine.monitorDisplay.ranges)[channel-10]:null;let clipped=false;
    if(pressureRange){const n=channel-10;this.text(String(pressureRange.max),4,y+20,9,color);this.text(String(pressureRange.min),4,y+height-15,9,color);this.text(`${this.engine.monitorDisplay.config.pressureScales[n]} · mmHg`,left+80,y+3,10,color);if(!pressureRange.valid)this.text(this.engine.monitoring.inputs.pressure[n].connected?'NON CAL':'---',plotWidth-180,y+3,12,color);if(pressureRange.min<0&&pressureRange.max>0){const zero=y+height-10-(0-pressureRange.min)/(pressureRange.max-pressureRange.min)*(height-28);this.line(left,zero,plotWidth-5,zero,0xcacbc3);}}
    let drawing=false;
    for(let x=0;x<width;x++) {
      const age=((cursor-x+width)%width)/pps;
      const t=time-age;
      const behind=Math.round((source.time-t)*SAMPLE_RATE);
      const connected=(channel===4||this.engine.boxLink)&&(channel>=10?(pressureRange?pressureRange.valid:this.engine.monitoring.inputs.pressure[channel-10].connected):channel===4||channel===0&&state.mode==='pacer'&&!state.patient.connected?this.engine.aed.contactValid():channel<2?state.patient.connected:channel===2?state.patient.oximeterConnected:state.patient.capnoConnected);
      if(t<0||behind>=source.total||behind>=source.buffer.length/STRIDE||Math.abs(x-cursor)<12||!connected) {drawing=false;continue;}
      const i=((source.index-1-behind)%(source.buffer.length/STRIDE)+source.buffer.length/STRIDE)%(source.buffer.length/STRIDE);
      const rawChannel=channel===4?8:channel===0&&this.engine.ecgEnabled?CHANNELS.indexOf((name&&name!=='EKG'?name:state.lead) as typeof state.lead):channel===0?state.mode==='pacer'?(state.patient.connected?1:8):CHANNELS.indexOf((name&&name!=='EKG'?name:state.lead) as typeof state.lead):channel===1?2:channel+4;
      const v=channel>=10?(this.frozenPressure??this.engine.monitoring.pressureBuffer)[i*4+channel-10]:source.buffer[i*STRIDE+rawChannel];if(!Number.isFinite(v)){drawing=false;continue;}
      const scale=channel>=10?height*.65/Math.max(30,this.engine.monitoring.inputs.pressure[channel-10].sys):channel===4?10*PX_PER_MM:channel<2?10*PX_PER_MM*gain:channel===2?height*.6:height*.7/50;
      const projection=pressureRange?pressureProjection(v,pressureRange):null;if(projection?.clipped){clipped=true;drawing=false;continue;}
      const yy=projection?y+height-10-projection.fraction*(height-28):Math.max(y+10,Math.min(y+height-7,y+height*.76-v*scale));
      if(!drawing) {this.g.moveTo(left+x,yy);drawing=true;} else this.g.lineTo(left+x,yy);
    }
    this.g.stroke({color,width:1.25});if(clipped)this.text('! Skala',plotWidth-62,y+3,11,color,true);
  }
  private drawCpr(y:number,height:number,time:number,plotWidth=800){if(!this.engine.boxLink){this.text('Keine Verbindung zur Patientenbox',45,y+35,15);return;}const c=this.frozenCpr??this.engine.cpr.snapshot(),unit=c.config.unit,target=c.config.population==='adult'?{min:5,max:6}:{min:3.5,max:4.5},left=43,top=y+24,h=height-32,width=plotWidth-left-6;const project=(cm:number)=>top+cm/10*h;
    this.rect(left,project(target.min),width,(target.max-target.min)/10*h,0xd6e9d1);this.line(left,top,plotWidth-6,top,C.ink);for(const cm of [0,10])this.text(cprDepth(cm,unit).toFixed(unit==='in'?1:0),4,project(cm)-6,10);this.text(cprDepth(target.min,unit).toFixed(unit==='in'?1:target.min%1?1:0)+'–'+cprDepth(target.max,unit).toFixed(unit==='in'?1:target.max%1?1:0),2,project((target.min+target.max)/2)-5,9);this.text(unit,plotWidth-32,y+3,12);this.text(c.config.population==='adult'?'Erw.':'Kind',left+16,y+3,12);
    const end=time*1000;for(const b of c.bars){const age=end-b.at;if(age<0||age>10000)continue;const x=left+width*(1-age/10000);if(b.valid)this.line(x,top,x,project(b.depthCm),b.green?0x128525:C.red,5);else {for(let z=0;z<b.depthCm;z+=.7)this.line(x,project(z),x,project(Math.min(z+.35,b.depthCm)),C.ink,3);}}
    if(c.state.frequency===null)this.text('--',plotWidth-70,y+3,16);this.line(0,y+height,plotWidth,y+height);
  }
  private effectiveGain(){
    if(!state.gainAuto)return state.gain;
    let max=.01;const n=Math.min(this.engine.sampleCount,5000);const channel=CHANNELS.indexOf(state.lead);
    for(let k=0;k<n;k+=5){const i=(this.engine.sampleCount-1-k+this.engine.capacity)%this.engine.capacity;const v=this.engine.buffer[i*STRIDE+channel];if(Number.isFinite(v))max=Math.max(max,Math.abs(v));}
    return [2,1,.5,.25].find(g=>max*10*PX_PER_MM*g<65)??.25;
  }
  private parameters(y:number,h:number,fields=this.engine.monitoring.config.fields,x0=0,totalWidth=800,startIndex=0) {
    const m=this.engine.monitoring,width=totalWidth/fields.length;
    fields.forEach((p,i)=>{const x=x0+i*width,index=startIndex+i;this.hits.push({x,y,w:width,h,focus:index});const raw=this.engine.monitorValue(p),pressure=/^P[1-4]$/.test(p)?Number(p[1])-1:-1;
      const hbUnit=this.engine.monitorDisplayEnabled?this.engine.monitorDisplay.config.sphbUnit:'g/dl';const value=p==='SpHb'?sphbDisplay(raw,hbUnit):p==='CO2'&&raw!==null&&m.config.co2Unit==='kPa'?raw/7.50062:raw;
      let text=value===null||value===undefined?(p==='CPR'?'--':'---'):p==='SpHb'?value.toFixed(1):Number.isInteger(value)?String(value):value.toFixed(p==='PI'?2:1);
      if(p==='NIBD')text=state.nibpUntil?'…':state.nibpResult?`${state.nibpResult.systolic}/${state.nibpResult.diastolic}`:'---/---';
      if(pressure>=0)text=m.calibrating[pressure]!==null?'Kalibr.':!m.calibrated[pressure]&&m.inputs.pressure[pressure].connected?'NON CAL':value===null?'---':`${Math.round(m.pressureValues(pressure).sys)}/${Math.round(m.pressureValues(pressure).dia)}`;
      if(pressure>=0&&this.engine.ibdEnabled&&value!==null&&m.calibrated[pressure]&&m.calibrating[pressure]===null){const site=this.engine.ibd.config.sites[pressure],mean=this.engine.pressureMean(pressure);if(site==='VP'||site==='ICP')text=mean===null?'---':mean.toFixed(0);else if(site==='AP')text=String(Math.round(m.pressureValues(pressure).sys));}
      if(p!=='HF'&&!this.engine.boxLink)text=p==='NIBD'?'---/---':'---';
      const alarm=(p==='HF'||this.engine.boxLink)&&['monitor','pacer'].includes(state.mode)&&state.mutedUntil<=this.engine.now&&m.outOfRange(p,state.nibpResult),color=alarm?0xffffff:['SpO2','PP','PI','SpCO','SpHb','SpMet'].includes(p)?C.blue:p==='CO2'||p==='AF'?C.purple:p==='NIBD'||pressure>=0?C.red:C.ink;
      this.rect(x,y,width,h,alarm?C.ink:C.paper);if(state.focus===index&&!state.menu)this.rect(x+1,y,width-2,3,C.blue);
      this.text(p==='SpO2'?'SpO₂':p==='HF'&&this.engine.ecgEnabled?'HF '+(this.engine.ecgHfSource()??'---'):pressure>=0?this.engine.pressureLabel(pressure):p,x+4,y+3,14,color,true);const unit=parameterUnit(p,m.config.co2Unit,hbUnit),age=p==='CO2'?this.engine.etco2AgeMs:null;
      this.text(age===null?unit:`${unit} · ${etco2AgeLabel(age)}`,x+4,y+h-16,10,color);
      this.text(text,x+(width>150?40:6),y+(h>90?33:20),Math.min(h>90?42:30,width/Math.max(3,text.length)*1.35),color,true);
      if(pressure>=0&&this.engine.ibdEnabled&&this.engine.ibd.config.sites[pressure]==='IBD'&&value!==null){const mean=this.engine.pressureMean(pressure);this.text(mean===null?'(---)':'('+mean.toFixed(0)+')',x+width/2,y+h-3,10,color);}
      const keys=Object.keys(m.config.limits).filter(k=>k===p||k===p+' sys'),l=keys.length?m.config.limits[keys[0] as keyof typeof m.config.limits]:null;
      if(l){const show=(v:number|null)=>v===null?'--':p==='SpHb'?sphbDisplay(v,hbUnit)!.toFixed(1):p==='CO2'&&m.config.co2Unit==='kPa'?(v/7.50062).toFixed(1):String(v);this.text(l.enabled?'♧':'Alarm AUS',x+width-55,y+3,9,color);this.text(show(l.high),x+width-25,y+18,9,color);this.text(show(l.low),x+width-25,y+32,9,color);}
      if(p==='NIBD'&&this.engine.boxLink&&state.nibpResult){this.text(`(${Math.round((state.nibpResult.systolic+2*state.nibpResult.diastolic)/3)})`,x+width*.43,y+h-16,11,color);if(m.cuff.auto)this.text(m.cuff.due===null?'Auto --':`Auto ${Math.max(0,Math.ceil((m.cuff.due-this.engine.now)/1000))}s`,x+4,y+h-30,10,color);}
      this.line(x,y,x,y+h);this.line(x,y+h,x+width,y+h);
    });
  }
  private draw(time:number) {
    this.g.clear();this.used=0;this.hits=[];this.rect(0,0,800,600,C.paper);
    if(!state.powered) {
      this.rect(0,0,800,600,0x222a26);this.text('Ausgeschaltet',287,275,30,0xa6afa7);
    } else if(state.phase==='boot'){
      this.text('Kocak EKG Simulation',290,210,46,C.ink,true);this.text('Gerät startet …',285,290,23);this.text('Training · Training mit simulierten Daten',250,345,20);
    } else {
      this.rect(0,0,800,25,0xd5d7d0);
      const alarm=this.engine.activeAlarms()[0];
      if(!alarm){const cfg=this.engine.configuration,id=cfg.patient;this.text(cfg.role==='BETREIBER'?'BETREIBER · Training':!cfg.system.hideName&&(id.name||id.firstName)?(id.name+' '+id.firstName).slice(0,25):'Training',5,3,17);}
      const clock=(this.engine.configurationEnabled?this.engine.configuration.displayDate(Date.parse(this.engine.epoch)+this.engine.now):new Date(Date.parse(this.engine.epoch)+this.engine.now)).toLocaleTimeString('de-DE',this.engine.configurationEnabled?{timeZone:'UTC'}:{});if(!alarm)this.text(clock,290,3,17);
      if(!alarm)this.text(state.mutedUntil>this.engine.now?`Alarm AUS ${Math.ceil((state.mutedUntil-this.engine.now)/1000)} s`:'',420,3,13,C.red);
      if(this.engine.modulesEnabled){const status=this.engine.modules.status();this.text((status.led==='off'?'▥ ':'↯ ')+status.text,570,3,14);this.text('M',710,4,14);for(const [target,x,label] of [['box',743,'P'],['defi',779,'D']] as const){const link=status[target],ok=link==='ir'||link==='radio',color=ok?C.ink:alarm?0xffffff:C.red;this.text(link==='ir'?'━':link==='radio'?'≈':link==='searching'&&Math.floor(this.engine.now/500)%2?'?':'×',x-18,3,14,color);this.text(label,x,4,14,color);}}else{this.text('▥  475 min',573,3,16);this.text('●—●—●',709,2,19);}
      if(alarm){const color=alarm.priority===3?C.red:alarm.priority===2?0xe2bd29:C.blue;this.rect(0,0,800,25,color);this.text(`${'!'.repeat(alarm.priority)} (${this.engine.activeAlarms().length}) ${alarm.text.slice(0,64)}`,8,3,alarm.text.length>48?13:17,alarm.priority===2?C.ink:0xffffff,true);}
      if(this.engine.browser?.open)this.drawBrowser();else if(this.engine.trendView&&state.mode==='monitor')this.drawTrends();else if(this.engine.monitoring.cuff.open&&state.mode==='monitor')this.drawCuff();else if(this.engine.longTerm.view.open&&state.mode==='monitor')this.drawLongTerm(time);else if(this.engine.diagnostic.active&&state.mode==='monitor')this.drawDiagnostic();else if(state.mode==='pacer')this.drawPacer(time);else if(state.mode!=='monitor')this.drawTherapy(time);else {
      const m=this.engine.monitoring,layout=m.config.layout,isBottom=state.view===1&&layout==='Horizontal';
      let top=89,bottom=534,plotWidth=800,curves=m.config.curves;
      if(layout==='Keine'){top=26;}
      else if(layout==='Big 6'||layout==='Big 8'){top=26;bottom=174;const cols=layout==='Big 6'?3:4,fields=m.config.fields;this.parameters(175,178,fields.slice(0,cols));this.parameters(353,181,fields.slice(cols,cols*2),0,800,cols);curves=curves.slice(0,1);}
      else if(layout==='Vertikal'){top=26;plotWidth=610;m.config.fields.forEach((p,i)=>this.parameters(26+i*508/m.config.fields.length,508/m.config.fields.length,[p],610,190,i));}
      else if(layout==='Horizontal + vertikal'){this.parameters(26,62,m.config.fields.slice(0,5));plotWidth=610;m.config.fields.slice(5).forEach((p,i)=>this.parameters(89+i*445/Math.max(1,m.config.fields.length-5),445/Math.max(1,m.config.fields.length-5),[p],610,190,i+5));}
      else if(isBottom){top=27;bottom=377;curves=curves.slice(0,2);this.parameters(377,157);}
      else this.parameters(26,62);
      const height=(bottom-top)/curves.length;
      curves.forEach((name,row)=>{const y=top+row*height,source=name==='EKG'?this.engine.autoEcgLead():null,autoDE=source==='DE',channel=autoDE?4:name==='Pleth'?2:name==='CO2'?3:name==='DE'?4:name.startsWith('P')?10+Number(name[1])-1:0,color=channel===2?C.blue:channel===3?C.purple:channel>=10?C.red:C.ink;
        this.hits.push({x:0,y,w:plotWidth,h:height,focus:Math.max(5,m.config.fields.length)+row});this.text(name==='EKG'?(source?source+(source!==state.lead?'auto':''):'---'):/^P[1-4]$/.test(name)?this.engine.pressureLabel(Number(name[1])-1):name,4,y+3,14,color,true);if(state.focus===5+row&&!state.menu)this.rect(0,y,plotWidth,3,C.blue);
        if(name==='CPR')this.drawCpr(y,height,time,plotWidth);else this.wave(channel,y,height,color,time,name==='EKG'?(source??state.lead):name,plotWidth);this.line(0,y+height,plotWidth,y+height);
      });this.pacingMarkers(time,top,height);
      const cfg=this.engine.configuration,configStatus=cfg.pending?'Import gespeichert · Neustart erforderlich':cfg.busy?'Konfiguration wird gespeichert':cfg.notice?cfg.notice+(cfg.dirty?' · ungespeicherte Änderungen':''):'';if(configStatus!==this.lastConfigNotice){this.lastConfigNotice=configStatus;this.configNoticeAt=this.engine.now;}const activeConfigStatus=cfg.pending||cfg.busy||this.engine.now-this.configNoticeAt<7000?configStatus:'';const msg=state.frozen?'Kurven eingefroren':(this.engine.ibd.active?'Echtzeitausdruck läuft':this.engine.cprVoiceEligible()?this.engine.cpr.state.prompt:activeConfigStatus||state.message)||(!state.patient.connected?'EKG · Elektroden prüfen':'');
      if(msg){this.text(msg.slice(0,88),10,541,16,C.ink,true);}else if(this.engine.cprVoiceEligible())this.text(this.engine.cpr.state.prompt,10,541,18,C.ink,true);
      this.rect(0,570,800,30,C.blue);
      const soft=state.menu==='Ausschalten?'?['','','','','','Abbr.','OK']:[this.engine.cpr.activeMetronome?'Metr. Aus':'QRS','Ansichten','Trend','LZ-EKG','R-EKG',state.nibpUntil?'NIBD Stop':'NIBD',''];
      soft.forEach((s,i)=>{this.text(s,i*800/7+10,576,15,0xffffff);if(i)this.line(i*800/7,571,i*800/7,599,0x7979d3);});
      }
      if(state.menu==='Ausschalten?'&&(this.engine.diagnostic.active||this.engine.longTerm.view.open)){this.rect(0,570,800,30,C.blue);this.text('Abbr.',5*800/7+10,576,15,0xffffff);this.text('OK',6*800/7+10,576,15,0xffffff);}
      if(this.engine.pendingPacerAction)this.confirmationFooter();
      if(this.engine.configuration.pin)this.drawPin();else if(this.engine.monitorMenu.active)this.drawMonitoringMenu();else if(state.menu)this.drawMenu();
    }
    for(let i=this.used;i<this.pool.length;i++)this.pool[i].visible=false;
    const top=this.engine.activeAlarms()[0];const dial=document.getElementById('dial');
    dial?.classList.toggle('selftest-light',this.engine.startupLight);dial?.classList.toggle('alarming',state.phase==='monitor'&&!!top&&!this.engine.monitoring.config.covert);dial?.setAttribute('data-priority',String(top?.priority??0));dial?.style.setProperty('--alarm-color',top?.priority===3?'#ee2035':top?.priority===2?'#e2bd29':'#00bad0');
    if(this.engine.modulesEnabled&&this.engine.modules.prompt&&state.phase==='monitor'){this.rect(80,190,640,210,C.paper);this.rect(80,190,640,32,C.blue);this.text('Pairing durchführen?',100,196,23,0xffffff,true);this.text('Mechanisch verbundene Module dauerhaft zuordnen',100,255,19);this.text('Vorherige Funkgenehmigungen werden ersetzt.',100,292,19);this.rect(0,570,800,30,C.blue);this.text('Abbr.',585,576,17,0xffffff);this.text('Start',700,576,17,0xffffff);}
    const shock=document.querySelector<HTMLButtonElement>('[data-key=shock]');const controller=state.mode==='manual'?this.engine.manual:this.engine.aed;const armed=state.phase==='monitor'&&['manual','aed'].includes(state.mode)&&!this.engine.pendingPacerAction&&!state.shutdownUntil&&controller.canShock(this.engine.now)&&!(this.engine.dailyEnabled&&this.engine.daily.isolated&&this.engine.daily.inputs.therapy==='paddles');if(shock){shock.disabled=!armed;shock.classList.toggle('ready',armed);shock.setAttribute('aria-label',armed?'Schock – gedrückt halten':'Schock – gesperrt');shock.title=armed?'Bis zur simulierten Schockabgabe gedrückt halten':'Keine Schockbereitschaft';}
    const monitorHost=document.getElementById('monitor');if(monitorHost&&this.engine.dailyEnabled)monitorHost.dataset.daily=JSON.stringify(this.engine.daily.snapshot());if(monitorHost&&this.engine.monitorDisplayEnabled){monitorHost.dataset.pressureSites=JSON.stringify(this.engine.ibd.config.sites);monitorHost.dataset.ibdPrinting=String(!!this.engine.ibd.active);monitorHost.dataset.pressureRanges=JSON.stringify(this.frozenRanges??this.engine.monitorDisplay.ranges);monitorHost.dataset.pressureScales=JSON.stringify(this.engine.monitorDisplay.config.pressureScales);monitorHost.dataset.sphbUnit=this.engine.monitorDisplay.config.sphbUnit;monitorHost.dataset.sphbValue=String(sphbDisplay(this.engine.monitoring.readings.SpHb,this.engine.monitorDisplay.config.sphbUnit));}
    if(monitorHost&&this.engine.modulesEnabled){monitorHost.dataset.modules=JSON.stringify({...this.engine.modules.snapshot(),status:this.engine.modules.status(),box:this.engine.boxStatus(),pacerActive:this.engine.pacer.active});const led=document.querySelector('#supply-led');led?.setAttribute('fill',this.engine.modules.led('M')==='orange'?'#e8a827':this.engine.modules.led('M')==='green'?'#50bb42':'#555d55');document.querySelector('#operating-led')?.setAttribute('fill',this.engine.modules.unit('M').on?'#50bb42':'#555d55');}
    if(monitorHost&&this.engine.cprEnabled){monitorHost.dataset.cpr=JSON.stringify(this.engine.cpr.snapshot());}
    if(monitorHost&&this.engine.trendsEnabled)monitorHost.dataset.trends=JSON.stringify({config:this.engine.trends.config,view:this.engine.trends.view,samples:this.engine.trends.last?.samples.length??0,mission:this.engine.trends.last?.id??null,endMs:this.engine.trends.last?.endMs??0,rows:this.engine.trends.rows().length});
    if(monitorHost&&this.engine.ecgEnabled)monitorHost.dataset.ecg=JSON.stringify(this.engine.ecgSnapshot());
    if(monitorHost&&this.engine.configurationEnabled){const cfg=this.engine.configuration;monitorHost.dataset.configuration=JSON.stringify({...cfg.snapshot(),notice:cfg.notice,dirty:cfg.dirty});monitorHost.dataset.configurationBusy=String(cfg.busy);monitorHost.dataset.navigation=JSON.stringify({title:this.engine.monitorMenu.title,active:this.engine.monitorMenu.active,path:this.engine.monitorMenu.path,selection:this.engine.monitorMenu.selection,items:this.engine.monitorMenu.items,keyboardIndex:this.engine.monitorMenu.keyboard?.index,alphabet:this.engine.monitorMenu.alphabet,keyboard:!!this.engine.monitorMenu.keyboard});monitorHost.dataset.browser=JSON.stringify(this.engine.browser?.status()??null);const dim=state.mode==='monitor'&&cfg.system.colors!=='Nacht'&&!this.engine.activeAlarms().length&&cfg.system.dimAfter>0&&this.engine.now-cfg.lastInteraction>=cfg.system.dimAfter*60000;const brightness=(dim?cfg.system.dimBrightness:cfg.system.brightness)/7;this.app.canvas.style.filter=`brightness(${brightness}) ${cfg.system.colors==='Invertiert'?'invert(1)':cfg.system.colors==='Nacht'?'brightness(.45)':''}`;}
    const m=this.engine.manual.state;
    const ps=this.engine.pacer.state;
    document.getElementById('monitor')?.setAttribute('aria-label',!state.powered?'Monitor ausgeschaltet':state.phase==='boot'?'Gerät startet':this.engine.configuration.pin?`Zugangscode · ${this.engine.configuration.pin.target} · ${this.engine.configuration.pin.digits.length} Stellen · ${this.engine.configuration.pin.error}`:this.engine.browser?.open&&!this.engine.monitorMenu.active?`Browser · ${this.engine.browser.view} · ${this.engine.browser.rows.length} Einsätze · ${this.engine.browser.selected?.number??'--'} · ${this.engine.browser.error}`:this.engine.monitorMenu.active?`${this.engine.monitorMenu.title} · ${this.engine.monitorMenu.items.join(' · ')} · ${this.engine.monitorMenu.editing?'Bearbeiten':'Auswahl'}`:this.engine.trendView?`Trends · ${this.engine.monitoring.trends.length} Minutenwerte`:this.engine.monitoring.cuff.open?`NIBD · ${['Erw.','Kind','Neonat'][this.engine.monitoring.cuff.mode]} · ${this.engine.monitoring.cuff.running?'Messung läuft · Manschettendruck '+this.engine.monitoring.cuff.pressure+' mmHg':'Bereit'} · ${this.engine.monitoring.cuff.auto?'Auto EIN':'Auto AUS'} · ${this.engine.monitoring.cuff.interval} min · ${this.engine.monitoring.cuff.error} · ${state.menu??'Grundansicht'}`:this.engine.longTerm.view.open?`Langzeit-EKG · ${this.engine.longTerm.view.zoom} mm/s · ${this.engine.longTerm.startMs} ms · ${this.engine.longTerm.view.timeline?'Zeitachse aktiv':'Feldwahl aktiv'} · ${this.engine.longTerm.view.follow?'Livefolge':'Historie'} · ${this.engine.longTerm.storageMessage} · ${state.menu??'Grundansicht'}`:this.engine.printer.state.open?`Drucker - R-EKG · Feld ${this.engine.printer.state.field} · ${JSON.stringify(this.engine.printer.state.draft)} · ${state.menu??'Grundansicht'}`:this.engine.diagnostic.active?`Ruhe-EKG · 12 Ableitungen · ${this.engine.diagnostic.state.phase} · ${this.engine.diagnostic.prompt(state.patient)} · x${this.engine.diagnostic.state.gain} · 0,05–${this.engine.diagnostic.state.lowpass} Hz · ${this.engine.diagnostic.records.length} Aufnahmen · ${this.engine.diagnostic.displayedReference?'PTB-XL Nr. '+this.engine.diagnostic.displayedReference.ecgId+' · ':this.engine.diagnostic.retiredReferenceId!==null?'Live-EKG · ':''}${state.menu??'Grundansicht'}`:state.mode==='pacer'?`Schrittmacher · ${ps.mode.toUpperCase()} · ${ps.frequency}/min · ${ps.currentMa} mA · ${ps.paused?'pausiert':this.engine.pacer.active?'eingeschaltet':'aus'} · HF ${state.hr??'---'} · ${ps.notice} · ${this.engine.activeAlarms().map(a=>a.text).join(' · ')} · ${state.menu??'Grundansicht'}`:state.mode==='manual'?`Manuell · ${m.prompt} · ${m.phase} · ${m.sync} · Energie ${m.dialActive?m.draftEnergyJ:m.energyJ} J · ${m.shocks} Schocks · ${state.menu??'Grundansicht'}`:state.mode==='aed'?`AED · ${this.engine.aed.state.prompt} · ${this.engine.aed.state.phase} · ${this.engine.aed.state.shocks} Schocks · ${this.engine.aed.inputs.padsConnected?'Therapieelektroden verbunden':'Therapieelektroden fehlen'} · ${state.menu??'Grundansicht'}`:`Patientenmonitor · HF ${state.hr??'nicht verfügbar'} · ${top?.text??'Monitoring'} · ${state.patient.connected?'Elektroden verbunden':'Elektroden prüfen'} · ${state.menu??'Grundansicht'} · Ableitung ${state.lead} · Kurven ${this.engine.monitoring.config.curves.join(',')} · Pulston ${this.engine.specials.config.pulseEnabled?'EIN':'AUS'} · Auto wartet ${this.engine.specials.pending.join(',')} · ${this.engine.monitoring.config.fields.map(p=>{const age=p==='CO2'?this.engine.etco2AgeMs:null;return `${p} ${this.engine.monitorValue(p)??'---'}${age===null?'':' · EtCO₂ '+etco2AgeLabel(age)}`;}).join(' · ')}`);
  }
  private drawLongTerm(time:number){
    const lz=this.engine.longTerm,v=lz.view,r=lz.last,w=lz.getWindow();this.parameters(26,62);const de=!state.patient.connected&&this.engine.aed.contactValid();this.text(de?'DEauto':state.lead,4,92,15,C.ink,true);this.wave(de?4:0,89,104,C.ink,time);this.pacingMarkers(time,89,104);
    this.rect(0,195,800,25,0x050805);this.text('Zeit',10,200,16,0xffffff,true);this.text('Zoom',149,200,16,0xffffff,true);this.text('Zeitachse',448,200,16,0xffffff,true);
    const clock=new Date(Date.parse(this.engine.epoch)+w.startMs).toLocaleTimeString('de-DE');this.text(clock,5,226,17);this.text(`${v.zoom.toLocaleString('de-DE')} mm/s`,138,226,15);
    this.line(250,233,790,233,0x777777,2);const position=r?Math.max(0,Math.min(1,(w.startMs-r.startedAt)/Math.max(1,r.endMs-r.startedAt))):0;this.rect(250+position*536,221,4,25,0xf0d400);
    this.rect(0,248,800,322,0x050805);const perRow=w.values.length/4,height=80.5,left=43,width=752;
    for(let row=0;row<4;row++){const y=248+row*height,base=y+height*.66;this.text(row===0?'IIauto / DEauto':`${((w.startMs+row*perRow*2)/1000).toFixed(1)} s`,5,y+3,row===0?12:9,0xffffff);let pen=false,previous=0;
      for(let x=0;x<width;x++){const begin=Math.floor(row*perRow+x/width*perRow),end=Math.floor(row*perRow+(x+1)/width*perRow);let lo=Infinity,hi=-Infinity,source=0,invalid=false;for(let i=begin;i<Math.max(begin+1,end);i++){const value=w.values[i],src=w.sources[i];if(!Number.isFinite(value)||!src||source&&source!==src){invalid=true;break;}source=src;lo=Math.min(lo,value);hi=Math.max(hi,value);}if(invalid||!Number.isFinite(lo)){pen=false;previous=0;continue;}const yy=(value:number)=>Math.max(y+18,Math.min(y+height-4,base-value*10*PX_PER_MM));if(!pen||source!==previous)this.g.moveTo(left+x,yy(hi));else this.g.lineTo(left+x,yy(hi));this.g.lineTo(left+x,yy(lo));pen=true;previous=source;}this.g.stroke({color:0xffffff,width:1});
    }
    if(!w.loaded)this.text('Historie wird geladen …',280,252,16,0xf4dc5c);if(lz.storageMessage)this.text(lz.storageMessage,535,226,15,C.red,true);
    this.rect(0,570,800,30,C.blue);const soft=['Zoom+','Zoom−','','Drucken','','LZ-EKG','Schließen'];soft.forEach((label,i)=>{if(i===5&&v.timeline)this.rect(i*800/7,570,800/7,30,0xffffff);this.text(label,i*800/7+8,576,15,i===5&&v.timeline?C.blue:0xffffff);});
  }
  private drawDiagnostic(){
    if(this.engine.printer.state.open){this.drawPrintSettings();return;}
    const d=this.engine.diagnostic,s=d.state;this.parameters(26,62);
    const n=Math.min(d.count,DIAGNOSTIC.frames),width=350,h=73.5;
    for(let c=0;c<12;c++){
      const col=c<6?0:1,row=c%6,left=col*400+43,y=89+row*h;
      // Text lives above the graphics layer; suppress curve labels covered by the dialog.
      if(!(s.phase==='patient'&&col===1&&row>=2&&row<=4))this.text(DIAGNOSTIC_LEADS[c],col*400+4,y+2,14,C.ink,true);
      const fraction=d.displayedReference?.5:c===3||c===6||c===7?.29:c===8?.5:.76,baseline=y+h*fraction,scale=10*PX_PER_MM*s.gain;
      let pen=false;
      for(let x=0;x<width;x++){
        const from=Math.floor(x/width*DIAGNOSTIC.frames),to=Math.max(from+1,Math.floor((x+1)/width*DIAGNOSTIC.frames));
        if(from>=n){pen=false;continue;}let lo=Infinity,hi=-Infinity,missing=false;
        for(let k=from;k<Math.min(n,to);k++){const v=d.sample(k,c);if(!Number.isFinite(v)){missing=true;break;}lo=Math.min(lo,v);hi=Math.max(hi,v);}
        if(missing||!Number.isFinite(lo)){pen=false;continue;}
        const yy=(v:number)=>Math.max(y+6,Math.min(y+h-4,baseline-v*scale));
        if(!pen){this.g.moveTo(left+x,yy(hi));pen=true;}else this.g.lineTo(left+x,yy(hi));this.g.lineTo(left+x,yy(lo));
      }
      this.g.stroke({color:C.ink,width:1});this.line(col*400,y+h,col*400+400,y+h);
      if(c===0){this.g.moveTo(10,y+h-10).lineTo(10,y+h-10-scale).lineTo(18,y+h-10-scale).lineTo(18,y+h-10).stroke({color:C.ink,width:1});this.text('1 mV',3,y+h-10,9);}
    }
    this.line(400,89,400,530);this.rect(0,534,800,66,C.blue);
    const prompt=this.engine.longTerm.storageMessage&&s.phase==='preview'?this.engine.longTerm.storageMessage:d.prompt(state.patient);this.text(prompt.length>64?prompt.slice(0,61)+'…':prompt,12,541,prompt.length>44?17:21,0xffffff,true);
    this.text(`0,05–${s.lowpass} Hz`,635,541,15,0xffffff);this.text(`x${s.gain}`,569,541,15,0xffffff);
    if(d.displayedReference)this.text(`PTB-XL Nr. ${d.displayedReference.ecgId} · 10 s Referenz`,12,562,11,0xffffff);
    else if(d.retiredReferenceId!==null)this.text('Live-EKG · Rhythmuswechsel',12,562,11,0xffffff);
    const soft=s.phase==='patient'?['','','','','','','OK']:s.phase==='stored'?['Einst.','','Forts.','Senden','Drucken','','Abbr.']:['Ampl+','Ampl-',d.ready&&this.engine.longTerm.storage==='ready'?'Start':'','','Filter','','Abbr.'];
    soft.forEach((label,i)=>this.text(label,i*800/7+9,576,15,s.phase==='stored'&&i===3?0xaaaad8:0xffffff));
    if(s.phase==='patient'){
      this.rect(155,183,490,213,C.paper);this.rect(155,183,490,34,C.blue);this.text('Patientendaten',170,189,21,0xffffff,true);
      const labels=[`Alter: ${s.demographics.ageYears} Jahre`,`Geschlecht: ${s.demographics.sex==='male'?'männlich':'weiblich'}`];
      labels.forEach((label,i)=>{if(s.field===i)this.rect(165,233+i*48,470,41,C.blue);this.text(label+(s.field===i&&s.editing?' ◀ drehen ▶':''),177,241+i*48,21,s.field===i?0xffffff:C.ink);});
      this.text('Rad: Feld wählen / bearbeiten · Softkey OK',174,358,17);
    }
  }
  private drawPrintSettings(){
    const s=this.engine.printer.state,p=s.draft;this.rect(0,26,800,544,0xdedede);this.rect(0,26,800,35,C.blue);this.text('Drucker - R-EKG',12,33,22,0xffffff,true);
    this.rect(18,79,437,31,0x111111);this.text('Format',27,83,19,0xffffff);this.rect(476,79,306,31,0x111111);this.text('Auto-Befund',485,83,19,0xffffff);
    this.text('12-Kanal-EKG                  ☑',28,121,19);this.text('Rep.-Schlag                     ☐',28,156,19,0x777777);this.text('Allgemeine Info                ☐',28,191,19,0x777777);
    this.text('Messtabelle                 ☐',486,121,18,0x777777);this.text('Vorschlag                   ☐',486,156,18,0x777777);
    const labels=[['Geschw.',`${p.speed} mm/s`],['EKG-Format',p.format],['Dauer',`${p.duration} s`],['Ansicht',p.order==='classic'?'klassisch':'Cabrera'],['Zweitausdruck',p.copy?'☑':'☐']];
    labels.forEach(([key,value],i)=>{const y=231+i*43;if(s.field===i)this.rect(22,y-5,425,38,0xf2a000);this.text(key,29,y,21);this.text(value+(s.field===i&&s.editing?' ◀':''),282,y,21);});
    this.text('Rad: Feld wählen / bearbeiten',24,486,18);this.text('25/50 mm/s · 3–10 s pro Block',24,520,18);this.rect(0,570,800,30,C.blue);this.text('R-EKG',2*800/7+10,576,15,0xffffff);this.text('Abbr.',5*800/7+10,576,15,0xffffff);this.text('OK',6*800/7+10,576,15,0xffffff);
  }
  private pacingMarkers(time:number,y:number,h:number){if(this.engine.modulesEnabled&&!this.engine.defiLink)return;
    const pps=(state.mode==='monitor'?state.speed:25)*PX_PER_MM,cursor=(time*pps)%752;
    for(const pulse of this.engine.pacer.pulses.slice(-40)){const age=time-pulse.at/1000;if(age<0||age>752/pps)continue;const local=((cursor-age*pps)%752+752)%752;if(Math.abs(local-cursor)<12)continue;const x=43+local;this.line(x,y+22,x,y+h-17,0x00ad00,1);this.g.moveTo(x,y+h-12).lineTo(x+3,y+h-8).lineTo(x,y+h-4).lineTo(x-3,y+h-8).closePath().fill(C.ink);}
    if(this.engine.pacer.active){const last=this.engine.pacer.pulses.at(-1),age=last?time*1000-last.at:Infinity;const recent=age>=0&&age<60000/this.engine.pacer.state.frequency*1.2;if(!recent||age<220)this.text(`${recent?'◆ ':''}STIM`,65,y+3,15,C.ink,true);}
  }
  private confirmationFooter(){const isSwitch=['power','aed','manual'].includes(this.engine.pendingPacerAction!);this.rect(0,570,800,30,0x00a000);this.text(isSwitch?'Abbr.':'Nein',5*800/7+10,576,15,0xffffff);this.text(isSwitch?'OK':'Ja',6*800/7+10,576,15,0xffffff);}
  private drawPacer(time:number){
    const p=this.engine.pacer.state,green=0x00a000;this.parameters(26,62);
    const source=this.engine.autoEcgLead(true);this.text(source?source+'auto':'---',4,92,15,C.ink,true);this.text('25 mm/s',674,92,12);this.text('1 mV',4,181,10);this.wave(source==='DE'?4:0,89,107,C.ink,time,source??'II');this.pacingMarkers(time,89,107);this.line(0,196,800,196);
    this.text('Pleth',4,200,15,C.blue,true);this.wave(2,196,107,C.blue,time);
    this.rect(0,303,800,297,green);this.text('Schrittmacher',14,317,23,0xffffff,true);this.text(p.mode.toUpperCase(),14,350,23,0xffffff,true);
    this.text('Intensität',253,317,21,0xffffff,true);this.text('Frequenz',556,317,21,0xffffff,true);
    const field=(x:number,value:number,unit:string,selected:boolean)=>{this.rect(x,352,220,110,0xffffff);this.rect(x+1,353,218,108,selected?0xffffff:green);this.text(String(value),x+25,355,70,selected?green:0xffffff,true);this.text(unit,x+137,400,27,selected?green:0xffffff,true);};
    field(253,p.currentMa,'mA',p.editing==='currentMa');field(556,p.frequency,'/min',p.editing==='frequency');
    this.line(0,480,800,480,0x87d787);const prompt=p.notice|| (p.paused?'Stimulation angehalten':p.editing==='currentMa'?'Intensität wählen':p.editing==='frequency'?'Frequenz wählen':'Intensität/Frequenz wählen');this.text(prompt,15,507,prompt.length>44?18:24,0xffffff,true);
    const soft=['','','Intens.','Modus','Freq.',p.paused?'Fortsetzen':'Pause',p.editing?'OK':'Aus'];soft.forEach((s,i)=>this.text(s,i*800/7+8,576,15,0xffffff));
  }
  private drawTherapy(time:number){
    const a=this.engine.aed.state,input=this.engine.aed.inputs,now=this.engine.now,m=this.engine.manual.state,isManual=state.mode==='manual';const current=isManual?m:a;
    const duration=(ms:number)=>`${Math.floor(ms/60000)}:${String(Math.floor(ms/1000)%60).padStart(2,'0')}`;
    this.parameters(26,62);
    for(let row=0;row<2;row++){const y=89+row*107;const cpr=row===1&&this.engine.monitoring.config.curves.includes('CPR');this.text(row===0?'DEauto':cpr?'CPR':'III',4,y+3,15,C.ink,true);if(row===0){this.text('25 mm/s',674,y+3,12);this.g.moveTo(14,y+91).lineTo(14,y+91-10*PX_PER_MM).lineTo(25,y+91-10*PX_PER_MM).lineTo(25,y+91).stroke({width:1,color:C.ink});this.text('1 mV',4,y+92,10);}if(cpr){this.hits.push({x:0,y,w:800,h:107,focus:100});if(state.focus===100)this.rect(0,y,800,3,C.blue);this.drawCpr(y,107,time);}else this.wave(row===0?4:1,y,107,C.ink,time);this.line(0,y+107,800,y+107);}
    if(isManual){const pps=25*PX_PER_MM,cursor=(time*pps)%752;for(const at of this.engine.manual.rMarkers){const age=time-at/1000;if(age<0||age>752/pps)continue;const local=((cursor-age*pps)%752+752)%752;if(Math.abs(local-cursor)<12)continue;const x=43+local;this.g.moveTo(x-4,112).lineTo(x+4,112).lineTo(x,118).closePath().fill(C.ink);}}
    this.rect(0,303,800,267,0xc60000);this.text('Defibrillator',14,317,24,0xffffff,true);this.text(isManual?'Manuell':'AED',14,350,25,0xffffff,true);this.text('Metronom: '+this.engine.cpr.mode,14,393,13,0xffffff);
    this.rect(278,318,215,88,0xffffff);this.text(String(isManual?(m.dialActive?m.draftEnergyJ:m.energyJ):AED.energyJ),305,319,64,0xb80000,true);this.text('J',454,357,25,0xb80000);
    this.rect(505,318,18,88,0x7f0000);this.rect(507,404-current.chargeProgress*84,14,current.chargeProgress*84,0xffe69b);
    this.text(`${duration(current.enteredAt===null?0:now-current.enteredAt)}   Timer`,563,321,22,0xffffff,true);
    this.text(`${current.shocks}   Schocks`,563,356,22,0xffffff,true);
    this.text(`${current.lastShockAt===null?'--:--':duration(now-current.lastShockAt)}   letzter`,563,391,20,0xffffff);
    this.text(`Impedanz: ${input.padsConnected?input.impedance+' Ω':'---'}`,280,425,16,0xffffff);
    if(isManual){this.text(m.sync==='auto'?'Auto Sync':m.sync==='sync'?'Sync':'Async',14,424,18,0xffffff,true);this.text(m.sync==='async'?'ASYNC':m.rAvailable?'SYNC · QRS':'QRS fehlen',14,450,17,0xffffff);this.text(m.dialActive?'Rad: Energie wählen':'Rad: bestätigt',280,450,16,0xffffff);}
    else if(a.phase==='analysing'){this.text(`Analyse · Block ${a.votes.length+1}/3`,14,433,18,0xffffff);if(a.chargeStartedAt!==null)this.text('Defibrillator wird geladen',280,452,16,0xffffff);}
    else if(a.phase==='charging')this.text('Defibrillator wird geladen',280,452,16,0xffffff);
    else if(a.decision==='shock')this.text('Schock empfohlen',280,452,18,0xffffff,true);
    if(!isManual&&a.nextAnalysisAt!==null)this.text(`HLW durchführen · ${duration(Math.max(0,a.nextAnalysisAt-now))}`,14,468,18,0xffffff);
    this.line(0,497,800,497,0xff8888);const prompt=current.prompt.length>58?current.prompt.slice(0,55)+'…':current.prompt;
    this.text(prompt,16,505,current.prompt.length>40?19:25,0xffffff,true);if(this.engine.cprVoiceEligible())this.text(this.engine.cpr.state.prompt,16,542,19,0xffffff,true);
    this.rect(0,570,800,30,0xc60000);const soft=state.menu==='Ausschalten?'?['','','','','','Abbr.','OK']:isManual?['Metronom','Sync','50','100','150','200','Abbr.']:[ 'Metronom','','','','','','Abbr.'];
    soft.forEach((s,i)=>{this.text(s,i*800/7+10,576,15,0xffffff);if(i)this.line(i*800/7,571,i*800/7,599,0xff8888);});
  }
  private drawMonitoringMenu(){const ui=this.engine.monitorMenu;
    if(ui.keyboard){const k=ui.keyboard;this.rect(45,103,710,414,C.paper);this.rect(45,103,710,32,C.blue);this.text(ui.title,57,109,21,0xffffff,true);this.text(k.value+'▏',65,153,25);const chars=ui.alphabet;chars.forEach((char,i)=>{const x=65+i%12*55,y=205+Math.floor(i/12)*47,selected=i===k.index;if(selected)this.rect(x-5,y-5,45,38,0xffad00);this.text(char,x,y,23);});this.rect(0,570,800,30,C.blue);['A/a','⌫','','','','Abbr.','Eingabe'].forEach((s,i)=>this.text(s,i*800/7+8,576,15,0xffffff));return;}
    const main=ui.title==='Hauptmenü',items=main?ui.items:ui.items.slice(ui.offset,ui.offset+8),x=main?590:50,y=main?95:100,w=main?210:700,row=main?32:36,height=main?items.length*row+5:370;
    this.rect(x+3,y+3,w,height,0x72766d);this.rect(x,y,w,height,main?0xdddddf:C.paper);if(!main){this.rect(x,y,w,30,C.blue);this.text(ui.title,x+10,y+4,20,0xffffff,true);}
    items.forEach((item,i)=>{const selected=(main?i:i+ui.offset)===ui.selection,yy=y+(main?0:35)+i*row;if(selected)this.rect(x+2,yy,w-4,row-2,main?0xffad00:C.blue);this.text((main?'◀ ':'')+item+(selected&&ui.editing?' ◀ ▶':''),x+8,yy+6,main?18:16,selected&&!main?0xffffff:C.ink);});
    if(!main&&ui.stack.length)this.text(ui.stack.map(f=>f.title).join(' › ').slice(-78),55,83,12);
    const notice=this.engine.configuration.notice;if(notice)this.text(notice.slice(0,90),10,546,15,C.ink,true);
    this.rect(0,570,800,30,C.blue);if(ui.title==='System-Einstellungen'||ui.title==='Stammdaten'&&ui.systemDataTab){this.text('Einst.',10,576,15,0xffffff);this.text('Stammd.',125,576,15,0xffffff);}if(ui.question){this.text('Nein',580,576,15,0xffffff);this.text('Ja',700,576,15,0xffffff);}else if(ui.draft){this.text('Abbr.',580,576,15,0xffffff);this.text('OK',700,576,15,0xffffff);}else{if(ui.title==='Metronom')this.text('Metronom',10,576,15,0xffffff);this.text('Schließen',690,576,15,0xffffff);}}
  private drawPin(){const pin=this.engine.configuration.pin!;this.rect(110,150,580,285,C.paper);this.rect(110,150,580,35,C.blue);this.text('Zugangscode · '+(pin.target==='role'?'Anmelden':pin.target),125,157,23,0xffffff,true);this.text('●'.repeat(pin.digits.length)+'_'.repeat(4-pin.digits.length),290,215,42);this.text(pin.error||'Vier Ziffern über Softkeys eingeben',140,304,19);this.rect(0,570,800,30,C.blue);[0,1,2,3,4].forEach((n,i)=>this.text(String(n+(pin.upper?5:0)),i*800/7+45,575,20,0xffffff));this.text('→',5*800/7+40,575,20,0xffffff);this.text('Abbr.',6*800/7+15,576,16,0xffffff);}
  private drawBrowser(){const b=this.engine.browser!,selected=b.selected,header=b.view==='missions'?'Einsatzübersicht':b.view==='ecgs'||b.view==='ecg'?'R-EKG-Übersicht':b.view==='long-term'?'Langzeit-EKG-Übersicht':'Protokoll';this.rect(0,26,800,544,C.paper);this.rect(0,26,800,28,C.blue);this.text(header,8,31,18,0xffffff,true);this.text('Anzahl: '+(b.view==='missions'?b.rows.length:b.view==='ecgs'||b.view==='ecg'?selected?.diagnostics.length??0:b.view==='protocol'?selected?.events.length??0:selected?1:0),350,32,15,0xffffff);this.text(b.busy?'Laden…':'Bereit…',680,32,15,0xffffff);
    if(b.view==='missions'){const columns=[0,180,332,530,585,640,703,755];['Einsatz','Zeit/Datum','Pat.-ID','m/w','Alter','Gew.','Größe','R-EKG'].forEach((v,i)=>this.text(v,columns[i]+3,63,13,C.ink,true));b.rows.slice(b.offset,b.offset+13).forEach((r,n)=>{const yy=87+n*32,yes=r.record.id===b.selectedId;if(yes)this.rect(0,yy,800,30,0xffad00);const p=r.identity,name=this.engine.configuration.system.hideName?'ausgeblendet':([p.name,p.firstName].filter(Boolean).join(', ')||p.patientId||'--'),at=this.engine.configuration.displayDate(Date.parse(r.record.epoch)+r.record.startedAt),values=[(r.current?'● ':'')+r.number,at.toLocaleString('de-DE',{timeZone:'UTC'}).slice(0,17),name.slice(0,22),p.sex==='male'?'m':p.sex==='female'?'w':'--',p.age??'--',p.weight??'--',p.height??'--',r.diagnostics.length];values.forEach((v,i)=>this.text(String(v),columns[i]+3,yy+7,12));});if(!b.rows.length)this.text('Keine gespeicherten Einsätze',20,100,23);}
    else if(b.view==='ecgs'){this.text('Einsatz: '+(selected?.number??'--'),10,65,17,C.ink,true);['Zeit/Datum','R-EKG Nr.','Ableitungen','Auto-Befund'].forEach((v,i)=>this.text(v,[10,300,510,675][i],100,15,C.ink,true));selected?.diagnostics.slice(b.offset,b.offset+12).forEach((r,n)=>{const yy=128+n*32;if(r.id===b.ecgId)this.rect(0,yy,800,30,0xffad00);this.text(this.engine.configuration.displayDate(Date.parse(r.isoTime)).toLocaleString('de-DE',{timeZone:'UTC'}),10,yy+6,15);this.text(r.id.split('-').slice(-2).join('-'),300,yy+6,14);this.text(String(r.channels.length),525,yy+6,15);this.text('Nein',680,yy+6,15);});}
    else if(b.view==='ecg'&&b.ecg){const r=b.ecg;this.text(r.id,8,61,13);for(let n=0;n<12;n++){const col=n%3,row=Math.floor(n/3),x=col*266,y=88+row*107;this.text(r.channels[n],x+5,y+3,13,C.ink,true);let pen=false;for(let px=0;px<252;px++){const v=r.filtered[Math.floor(px/252*r.filtered.length)]?.[n];if(!Number.isFinite(v)){pen=false;continue;}const yy=y+70-v*25;if(!pen)this.g.moveTo(x+px+7,yy);else this.g.lineTo(x+px+7,yy);pen=true;}this.g.stroke({color:C.ink,width:1});}}
    else if(b.view==='long-term'&&b.window){const win=b.window,perRow=Math.round(160/b.zoom*500);this.text(`${b.zoom} mm/s · Rad: Zeit wählen`,10,62,16);for(let row=0;row<4;row++){const y=90+row*106;this.text(((win.startMs+row*perRow*2)/1000).toFixed(1)+' s',8,y+3,13);let pen=false,previous=0;for(let px=0;px<740;px++){const at=row*perRow+Math.floor(px/740*perRow),v=win.values[at],source=win.sources[at];if(!Number.isFinite(v)||!source){pen=false;continue;}const yy=Math.max(y+17,Math.min(y+102,y+76-v*37));if(!pen||previous!==source)this.g.moveTo(px+54,yy);else this.g.lineTo(px+54,yy);pen=true;previous=source;}this.g.stroke({color:C.ink,width:1.15});this.line(0,y+105,800,y+105);}}
    else if(b.view==='protocol'){this.text('Einsatz: '+(selected?.number??'--'),10,66,19,C.ink,true);this.text('Chronologisches Trainingsprotokoll',10,94,16);selected?.events.slice(Math.max(0,b.selection-10),Math.max(0,b.selection-10)+12).forEach((e,n)=>{this.text(this.engine.configuration.displayDate(Date.parse(e.isoTime)).toLocaleTimeString('de-DE',{timeZone:'UTC'})+' · '+e.label,12,130+n*31,16);});if(!selected?.events.length)this.text('Keine protokollierten Ereignisse',12,140,19);}
    if(b.error)this.text(b.error,10,534,17,C.red,true);this.rect(0,570,800,30,C.blue);const labels=b.view==='missions'?['Protokoll','','Trends','LZ-EKG','R-EKG','','Schließen']:b.view==='ecgs'||b.view==='ecg'?['Einst.','Drucken','Senden','','','','Schließen']:b.view==='long-term'?['Zoom+','Zoom−','','Drucken','','','Schließen']:['','Drucken','','','','','Schließen'];labels.forEach((v,i)=>this.text(v,i*800/7+6,576,14,i===2&&v==='Senden'||b.view==='missions'&&((i===4&&!selected?.diagnostics.length)||(i===0&&!selected?.compatible)||(i===3&&!selected?.compatible))?0x9999c9:0xffffff));}
  private drawCuff(){const c=this.engine.monitoring.cuff;this.parameters(26,62);['EKG','III','Pleth'].forEach((name,i)=>{const y=89+i*90;this.text(name==='EKG'?state.lead:name,5,y+3,14,i===2?C.blue:C.ink,true);this.wave(i===2?2:0,y,90,i===2?C.blue:C.ink,this.engine.now/1000,name);this.line(0,y+90,800,y+90);});this.rect(0,360,800,210,C.blue);this.text('NIBD',16,376,30,0xffffff,true);this.text('mmHg',16,418,18,0xffffff);const x=140,y=378,h=140;this.line(x,y,x,y+h,0xffffff);[0,100,200,300].forEach(v=>{const yy=y+h-v/300*h;this.line(x-6,yy,x+35,yy,0xffffff);this.text(String(v),x+40,yy-7,11,0xffffff);});this.rect(x+1,y+h-Math.min(300,c.pressure)/300*h,33,Math.min(300,c.pressure)/300*h,0xffffff);this.text('▶',x-30,y+h-c.initial/300*h-10,19,0xffffff);
    if(c.trend){const r=state.nibpResult;this.text(r?`${r.systolic}/${r.diastolic}`:'---/---',285,385,65,0xffffff,true);if(r)this.text(`(${Math.round((r.systolic+2*r.diastolic)/3)}) · ${new Date(Date.parse(this.engine.epoch)+r.time).toLocaleTimeString('de-DE')}`,340,460,22,0xffffff);}else c.readings.forEach((r,i)=>this.text(`${r.systolic}/${r.diastolic} (${Math.round((r.systolic+2*r.diastolic)/3)})   ${new Date(Date.parse(this.engine.epoch)+r.time).toLocaleTimeString('de-DE')}`,275,372+i*29,i===0?25:19,0xffffff,i===0));
    this.text(`${['Erw.','Kind','Neonat'][c.mode]}       ${c.initial}       ${c.interval} min`,25,541,18,0xffffff);if(c.auto)this.text(c.due===null?'Auto ----':`Auto ${Math.max(0,Math.ceil((c.due-this.engine.now)/1000))}s`,470,541,16,0xffffff);if(c.error)this.text(c.error,270,520,17,0xffffff,true);this.rect(0,570,800,30,C.blue);['Modus','Initial','Interv.','Auto','Ansicht',c.running?'Stop':'Start','Schließen'].forEach((s,i)=>{if(i===3&&c.auto)this.rect(i*800/7,570,800/7,30,0xffffff);this.text(s,i*800/7+8,576,14,i===3&&c.auto?C.blue:i===5&&this.engine.now<c.cooldown?0xaaaad8:0xffffff);});}
  private drawTrends(){
    if(!this.engine.trendsEnabled){const rows=this.engine.monitoring.trends.slice(-9);this.text('Trends',20,45,25);this.text(rows.length+' Minutenwerte',20,100,18);this.rect(0,570,800,30,C.blue);this.text('Schliessen',690,576,15,0xffffff);return;}
    const t=this.engine.trends,r=t.last,c=t.config,fields=this.engine.monitoring.config.fields.slice(0,5);this.parameters(26,62,fields);const zone={offset:this.engine.configuration.system.utcOffset,daylight:this.engine.configuration.system.daylight};this.rect(0,570,800,30,C.blue);
    const soft=[this.engine.cpr.activeMetronome?'Metr. Aus':'QRS','Ansichten','Kurven','LZ-EKG','R-EKG','NIBD',t.view.table?'Grafik':'Tabelle'];soft.forEach((v,i)=>this.text(v,i*800/7+5,576,14,0xffffff));
    if(!r){this.text('Noch keine Trendaufzeichnung',20,160,22);return;}const w=trendWindow(r,c.span,t.view.from),rows=t.rows(),units=this.engine.trendUnits();
    this.text(`Trends / ${t.view.table?'Tabelle':'Kurven'} / ${c.span==='Auto'?'Auto: ':''}${w.minutes} min`,8,92,13,C.ink,true);
    if(t.view.table){this.text('Zeit',8,119,13);c.signals.forEach((k,i)=>this.text(k,110+i*680/c.signals.length,119,13));rows.slice(t.view.offset,t.view.offset+8).forEach((row,n)=>{const y=152+n*43;this.text(trendTime(r,row.endMs,zone),8,y,12);c.signals.forEach((k,i)=>this.text(trendText(k,row.cells[k],units),110+i*680/c.signals.length,y,c.signals.length>4?11:14));});this.text(`Zeilen ${Math.min(rows.length,t.view.offset+1)}-${Math.min(rows.length,t.view.offset+8)} / ${rows.length} / Rad: scrollen`,8,541,12);return;}
    const height=425/c.signals.length;
    c.signals.forEach((key,n)=>{const y0=112+n*height,top=y0+16,bottom=y0+height-18,left=54,right=791,range=trendScale(key,rows,units),xx=(at:number)=>left+(at-w.startMs)/(w.endMs-w.startMs)*(right-left),yy=(v:number)=>bottom-(v-range.min)/(range.max-range.min)*(bottom-top),color=['SpO2','PP','PI','SpCO','SpHb','SpMet'].includes(key)?C.blue:key==='CO2'||key==='AF'?C.purple:/^P[1-4]$/.test(key)||key==='NIBD'?C.red:C.ink;
      this.hits.push({x:0,y:y0,w:800,h:height,focus:5+n});if(state.focus===5+n&&!state.menu)this.rect(0,y0,800,2,C.blue);this.text(key,3,y0,12,color,true);this.text(trendUnit(key,units),3,y0+14,9,color);this.text(String(range.max),3,top+16,9,color);this.text(String(range.min),3,bottom-8,9,color);this.line(left,bottom,right,bottom,0xaaaaaa);
      for(let tick=0;tick<3;tick++){const at=w.startMs+(w.endMs-w.startMs)*tick/2;this.text(trendTime(r,at,zone).slice(0,5),xx(at)-(tick===2?35:tick===1?18:0),bottom+2,9,color);}
      let previous:{at:number;x:number;y:number}|null=null;for(const row of rows){const cell=row.cells[key];if(cell.value===null){previous=null;continue;}const x=xx(row.endMs),v=trendDisplay(key,cell.value,units)!,y=yy(v);if(key==='NIBD'&&cell.pressure){this.line(x-2,yy(cell.pressure.sys)-2,x,yy(cell.pressure.sys)+1,color);this.line(x,yy(cell.pressure.sys)+1,x+2,yy(cell.pressure.sys)-2,color);this.line(x-2,yy(cell.pressure.dia)+2,x,yy(cell.pressure.dia)-1,color);this.line(x,yy(cell.pressure.dia)-1,x+2,yy(cell.pressure.dia)+2,color);}else {if(previous&&row.startMs<=previous.at)this.line(previous.x,previous.y,x,y,color);previous={at:row.endMs,x,y};if(cell.pressure)this.line(x,yy(cell.pressure.sys),x,yy(cell.pressure.dia),color,.6);}this.g.circle(x,y,1.4).fill(color);if(cell.alarmed)this.text('!',x+1,y-12,10,C.red,true);}
    });this.text(rows.length?'Drucktaste: Verlauf / Rad: Parameter und Zeitraum':'Noch keine abgeschlossene Minute',8,544,11);
  }
  private drawMenu() {
    const history=this.engine.visibleAlarms();
    const items=this.engine.pendingPacerAction?['Schrittmacher aktiv',state.menu!,'Mit rechter Softkey-Taste bestätigen']:state.menu==='Ereignis wählen'?this.engine.configuration.system.events:state.menu==='Alarmhistorie'?history.slice(state.selection,state.selection+8).map(a=>`${(a.started/1000).toFixed(1)}s ${a.ended===null?'●':'○'} ${'!'.repeat(a.priority)} ${a.text}`):state.menu==='Ausschalten?'?['Gerät ausschalten?','[Abbr.]                    [OK]']:menuItems();
    const x=state.menu==='Alarmhistorie'?65:185,y=122,w=state.menu==='Alarmhistorie'?670:425,h=60+Math.max(items.length,2)*36;
    this.rect(x+5,y+5,w,h,0x6a6d68);this.rect(x,y,w,h,C.paper);this.rect(x,y,w,31,C.blue);
    this.text(state.menu!,x+10,y+5,20,0xffffff,true);
    if(items.length) items.forEach((item,i)=>{
      const selected=state.menu==='Alarmhistorie'?i===0:i===state.selection;
      if(selected)this.rect(x+3,y+36+i*36,w-6,34,C.blue);
      this.text(item+(state.editing&&selected?' ◀ drehen ▶':''),x+13,y+43+i*36,18,selected?0xffffff:C.ink);
    });
    else {this.text(state.menu==='Alarmhistorie'?'Keine unbestätigten Alarme':'Noch nicht implementiert',x+15,y+47,19);this.text('Zurück / Home zum Schließen',x+15,y+80,16);}
  }
}
