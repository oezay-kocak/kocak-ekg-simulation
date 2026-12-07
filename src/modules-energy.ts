/** CLASSIC 2.3.2 external behaviour. Energy rates and RF delays are teaching models. */
export const MODULE_PROFILE='classic-2.3.2-modules-energy-training-v1';
export const MODULE_IDS=['M','PB1','PB2','DF1','DF2'] as const;
export type ModuleId=typeof MODULE_IDS[number];
export type ModuleKind='monitor'|'box'|'defi';
export type Battery={id:string;present:boolean;health:'ok'|'defective';percent:number;temperature:number};
export type ModuleUnit={id:ModuleId;kind:ModuleKind;firmware:'2.3.2'|'2.2.2';radio:1|2;reachable:boolean;on:boolean;supply:'none'|'dc12'|'ac';battery:Battery};
export type ModuleCommand=
 |{kind:'dock';target:'box'|'defi';docked:boolean;id?:ModuleId}
 |{kind:'reach';id:ModuleId;reachable:boolean}
 |{kind:'battery';id:ModuleId;patch:Partial<Omit<Battery,'id'>>}
 |{kind:'supply';id:ModuleId;source:ModuleUnit['supply']}
 |{kind:'hardware';id:ModuleId;firmware:ModuleUnit['firmware'];radio:1|2}
 |{kind:'unit';id:ModuleId;on:boolean;heldMs?:number}
 |{kind:'swap';a:ModuleId;b:ModuleId}
 |{kind:'pair-request'}|{kind:'pair';accept:boolean};
export type ModulePersistent={schema:1;profile:typeof MODULE_PROFILE;units:ModuleUnit[];paired:{box:ModuleId|null;defi:ModuleId|null};docks:{box:boolean;defi:boolean;boxId:ModuleId;defiId:ModuleId}};
export type ModuleLoad={brightness:number;printing:boolean;charging:boolean;pacing:boolean;currentMa:number;frequency:number;defi?:ModuleId|null;pacer?:ModuleId|null};
export type ModuleEntry={at:number;kind:string;detail:string};
const defaultLoad:ModuleLoad={brightness:7,printing:false,charging:false,pacing:false,currentMa:0,frequency:70};
const round=(n:number)=>Math.round(n*1e8)/1e8;
const kind=(id:ModuleId):ModuleKind=>id==='M'?'monitor':id.startsWith('PB')?'box':'defi';
const exact=(v:unknown,keys:string[])=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join()===keys.sort().join();
export function validModulePersistent(v:unknown):v is ModulePersistent{
 try{const p=v as ModulePersistent;return exact(p,['schema','profile','units','paired','docks'])&&p.schema===1&&p.profile===MODULE_PROFILE&&Array.isArray(p.units)&&p.units.length===5&&p.units.every((u,i)=>exact(u,['id','kind','firmware','radio','reachable','on','supply','battery'])&&u.id===MODULE_IDS[i]&&u.kind===kind(u.id)&&['2.3.2','2.2.2'].includes(u.firmware)&&[1,2].includes(u.radio)&&typeof u.reachable==='boolean'&&typeof u.on==='boolean'&&['none','dc12','ac'].includes(u.supply)&&exact(u.battery,['id','present','health','percent','temperature'])&&typeof u.battery.id==='string'&&u.battery.id.length>0&&u.battery.id.length<=40&&typeof u.battery.present==='boolean'&&['ok','defective'].includes(u.battery.health)&&Number.isFinite(u.battery.percent)&&u.battery.percent>=0&&u.battery.percent<=100&&Number.isFinite(u.battery.temperature)&&u.battery.temperature>=-30&&u.battery.temperature<=80)&&new Set(p.units.map(u=>u.battery.id)).size===5&&exact(p.paired,['box','defi'])&&[null,'PB1','PB2'].includes(p.paired.box)&&[null,'DF1','DF2'].includes(p.paired.defi)&&exact(p.docks,['box','defi','boxId','defiId'])&&typeof p.docks.box==='boolean'&&typeof p.docks.defi==='boolean'&&['PB1','PB2'].includes(p.docks.boxId)&&['DF1','DF2'].includes(p.docks.defiId);}catch{return false;}
}
export class ModulesEnergy{
 units:ModuleUnit[]=MODULE_IDS.map(id=>({id,kind:kind(id),firmware:'2.3.2',radio:2,reachable:true,on:false,supply:'none',battery:{id:'AK-'+id,present:true,health:'ok',percent:100,temperature:22}}));
 paired:ModulePersistent['paired']={box:'PB1',defi:'DF1'};
 docks:ModulePersistent['docks']={box:true,defi:true,boxId:'PB1',defiId:'DF1'};
 now=0;notice='';prompt=false;journal:ModuleEntry[]=[];revision=0;persistenceError='';
 onPersist:((p:ModulePersistent)=>void|Promise<void>)|null=null;
 private energyAt=0;private persistedAt=0;private connectAt={box:0,defi:0};private load={...defaultLoad};
 unit(id:ModuleId){return this.units[MODULE_IDS.indexOf(id)];}
 get boxId(){return this.docks.box?this.docks.boxId:this.paired.box;}
 get defiId(){return this.docks.defi?this.docks.defiId:this.paired.defi;}
 get boxOn(){return !!this.boxId&&this.unit(this.boxId).on;}
 get defiOn(){return !!this.defiId&&this.unit(this.defiId).on;}
 private write(kind:string,detail:string){this.journal.push({at:this.now,kind,detail});if(this.journal.length>512)this.journal.shift();this.revision++;}
 component(id:ModuleId){const result=[id];let changed=true;while(changed){changed=false;for(const target of ['box','defi'] as const){const other=this.docks[target+'Id' as 'boxId'|'defiId'];if(this.docks[target]&&(result.includes('M')||result.includes(other)))for(const next of ['M',other] as ModuleId[])if(!result.includes(next)){result.push(next);changed=true;}}}return result.map(id=>this.unit(id));}
 external(id:ModuleId){return this.component(id).some(u=>u.supply!=='none');}
 powered(id:ModuleId){return this.external(id)||this.component(id).some(u=>u.battery.present&&u.battery.health==='ok'&&u.battery.percent>0);}
 get adhoc(){return (['box','defi'] as const).some(t=>this.docks[t]&&(this.docks[t+'Id' as 'boxId'|'defiId']!==this.paired[t]||this.unit(this.docks[t+'Id' as 'boxId'|'defiId']).radio!==this.unit('M').radio)&&this.unit(this.docks[t+'Id' as 'boxId'|'defiId']).firmware===this.unit('M').firmware);}
 link(target:'box'|'defi'):'ir'|'radio'|'searching'|'incompatible'|'off'|'unpaired'{
  const id=target==='box'?this.boxId:this.defiId;if(!id)return 'unpaired';const m=this.unit('M'),u=this.unit(id);if(!m.on||!u.on)return 'off';if(m.firmware!==u.firmware)return 'incompatible';if(this.docks[target])return 'ir';if(this.adhoc||this.paired[target]!==id||m.radio!==u.radio)return 'unpaired';return m.reachable&&u.reachable&&this.now>=this.connectAt[target]?'radio':'searching';
 }
 connected(target:'box'|'defi'){return ['ir','radio'].includes(this.link(target));}
 boxToDefi(defi=this.defiId){const b=this.boxId,d=defi;if(!b||!d||!this.unit(b).on||!this.unit(d).on)return false;if(this.docks.box&&this.docks.defi&&d===this.docks.defiId)return this.unit(b).firmware===this.unit(d).firmware;return !this.adhoc&&this.paired.box===b&&this.paired.defi===d&&this.unit(b).firmware===this.unit(d).firmware&&this.unit(b).radio===this.unit(d).radio&&this.unit(b).reachable&&this.unit(d).reachable;}
 private reconcilePower(){for(const u of this.units)if(u.on&&!this.powered(u.id)){u.on=false;this.write('power-loss',u.id);}}
 private bootComponent(id:ModuleId){for(const u of this.component(id))if(this.powered(u.id)&&!u.on){u.on=true;this.write('power-on',u.id);}}
 private restartLinks(){this.connectAt={box:this.now+2000,defi:this.now+2000};}
 monitorOn(){this.settle(this.now);this.bootComponent('M');if(this.adhoc&&this.unit('M').on){this.prompt=true;this.notice='Pairing durchführen?';}if(!this.unit('M').on)this.notice='Keine Stromversorgung (Monitor)';this.flush();return this.unit('M').on;}
 monitorOff(){this.settle(this.now);const reachable=(['box','defi'] as const).filter(t=>this.connected(t)).map(t=>t==='box'?this.boxId:this.defiId);this.unit('M').on=false;for(const id of reachable)if(id)this.unit(id).on=false;this.notice=this.units.some(u=>u.id!=='M'&&u.on)?'Module überprüfen':'';this.prompt=false;this.write('monitor-off',this.notice||'Verbundene Module aus');this.flush();}
 command(c:ModuleCommand,at=this.now){
  if(!c||typeof c!=='object')return false;this.advanceTo(at,this.load);this.settle(at);const before=this.persistent();let accepted=true;
  try{
   if(c.kind==='dock'){
    if(!['box','defi'].includes(c.target)||typeof c.docked!=='boolean'||c.id!==undefined&&(!MODULE_IDS.includes(c.id)||kind(c.id)!==c.target))return false;
    this.docks[c.target]=c.docked;if(c.id)this.docks[c.target+'Id' as 'boxId'|'defiId']=c.id;
    if(c.docked&&this.component('M').some(u=>u.on))this.bootComponent('M');this.restartLinks();
    this.prompt=this.adhoc&&this.unit('M').on;this.notice=this.adhoc?'Ad-hoc-Verbindung '+(this.docks.boxId!==this.paired.box?'P-Box':'Defi'):'';
   }else if(c.kind==='pair-request'){this.prompt=true;this.notice='Pairing durchführen?';
   }else if(c.kind==='pair'){
    if(typeof c.accept!=='boolean')return false;this.prompt=false;if(!c.accept)this.notice=this.adhoc?'Ad-hoc-Verbindung · nur mechanisch':'Pairing abgebrochen';
    else{const ids:ModuleId[]=['M',this.docks.boxId,...(this.docks.defi?[this.docks.defiId]:[])];const us=ids.map(id=>this.unit(id));
     if(!this.docks.box||!us.every(u=>u.on))this.notice='Pairing: Module mechanisch verbinden und einschalten';
     else if(!us.every(u=>u.firmware===us[0].firmware))this.notice='Pairing abgelehnt · Softwareversion unterschiedlich';
     else if(!us.every(u=>u.radio===us[0].radio))this.notice='Pairing abgelehnt · Funkgeneration unterschiedlich; Ad-hoc möglich';
     else{this.paired={box:this.docks.boxId,defi:this.docks.defi?this.docks.defiId:null};this.notice='Pairing erfolgreich';this.restartLinks();}
    }
   }else if(c.kind==='swap'){
    if(!MODULE_IDS.includes(c.a)||!MODULE_IDS.includes(c.b)||c.a===c.b)return false;const a=this.unit(c.a),b=this.unit(c.b);[a.battery,b.battery]=[b.battery,a.battery];
    this.reconcilePower();for(const u of [a,b])if(u.battery.present&&this.powered(u.id))this.bootComponent(u.id);
   }else if('id' in c&&MODULE_IDS.includes(c.id)){
    const u=this.unit(c.id);
    if(c.kind==='reach'&&typeof c.reachable==='boolean'){u.reachable=c.reachable;this.restartLinks();}
    else if(c.kind==='supply'&&['none','dc12','ac'].includes(c.source))u.supply=c.source;
    else if(c.kind==='hardware'&&['2.3.2','2.2.2'].includes(c.firmware)&&[1,2].includes(c.radio)){u.firmware=c.firmware;u.radio=c.radio;this.restartLinks();}
    else if(c.kind==='battery'){
     const prior=u.battery.present,next={...u.battery,...c.patch};u.battery=next;if(!validModulePersistent(this.persistent())){this.restoreRaw(before);return false;}
     if(!prior&&next.present&&this.powered(u.id))this.bootComponent(u.id);
    }else if(c.kind==='unit'&&typeof c.on==='boolean'){
     if(c.on)this.bootComponent(c.id);else if(Number.isFinite(c.heldMs)&&c.heldMs!>=(c.id==='M'?8000:3000))u.on=false;else accepted=false;
    }else accepted=false;
   }else accepted=false;
  }catch{this.restoreRaw(before);return false;}
  if(!accepted){this.restoreRaw(before);return false;}this.reconcilePower();this.write(c.kind,JSON.stringify(c));this.flush();return true;
 }
 private rates(load:ModuleLoad){return Object.fromEntries(this.units.map(u=>{const coupled=this.component(u.id).length>1;return [u.id,!u.on?0:u.kind==='monitor'?100/(240*60)*(.65+.5*load.brightness/10)*(coupled?.8:1)+(load.printing?.007:0):u.kind==='box'?100/(300*60)*(coupled?.8:1):100/(2400*60)+(load.charging&&u.id===(load.defi??this.defiId)?.3:0)+(load.pacing&&u.id===(load.pacer??this.defiId)?.0006*load.currentMa*load.frequency/70:0)];})) as Record<ModuleId,number>;}
 private consume(units:ModuleUnit[],amount:number){const good=units.filter(u=>u.battery.present&&u.battery.health==='ok'&&u.battery.percent>0);while(amount>1e-12&&good.some(u=>u.battery.percent>0)){const highest=Math.max(...good.map(u=>u.battery.percent)),top=good.filter(u=>Math.abs(u.battery.percent-highest)<1e-10),lower=Math.max(0,...good.filter(u=>!top.includes(u)).map(u=>u.battery.percent)),take=Math.min(amount,(highest-lower)*top.length);if(take<1e-12){for(const u of top)u.battery.percent=0;break;}for(const u of top)u.battery.percent=Math.max(0,u.battery.percent-take/top.length);amount-=take;}}
 private charge(b:Battery,seconds:number){if(!b.present||b.health!=='ok'||b.temperature>50)return;let dt=seconds;for(const [limit,rate] of [[80,80/3600],[90,10/1800],[100,10/1800]]){if(b.percent>=limit)continue;const step=Math.min(dt,(limit-b.percent)/rate);b.percent=Math.min(limit,b.percent+step*rate);dt-=step;if(dt<=0)break;}}
 private settle(at:number){const seconds=(at-this.energyAt)/1000;if(seconds<=0)return;const rates=this.rates(this.load),visited=new Set<ModuleId>();for(const u of this.units){if(visited.has(u.id))continue;const group=this.component(u.id);group.forEach(u=>visited.add(u.id));if(group.some(u=>u.supply!=='none'))group.forEach(u=>this.charge(u.battery,seconds));else this.consume(group,group.reduce((sum,u)=>sum+rates[u.id],0)*seconds);}this.energyAt=at;this.reconcilePower();this.revision++;}
 advanceTo(at:number,load:ModuleLoad=this.load){if(!Number.isFinite(at)||at<this.now)throw Error('Invalid module clock');if(Object.keys(load).some(k=>load[k as keyof ModuleLoad]!==this.load[k as keyof ModuleLoad])){this.settle(at);this.load={...load};}while(this.energyAt+1000<=at){this.now=this.energyAt+1000;this.settle(this.now);}this.now=at;if(at-this.persistedAt>=5000){this.persistedAt=at;this.flush();}}
 runtime(id:ModuleId){const group=this.component(id),rates=this.rates(this.load),use=group.reduce((n,u)=>n+rates[u.id],0);if(this.external(id))return null;return use>0?Math.floor(group.filter(u=>u.battery.present&&u.battery.health==='ok').reduce((n,u)=>n+u.battery.percent,0)/use/60):0;}
 charging(id:ModuleId){const b=this.unit(id).battery;return this.external(id)&&b.present&&b.health==='ok'&&b.percent<100&&b.temperature<=50;}
 led(id:ModuleId){return !this.external(id)?'off':this.charging(id)?'orange':'green';}
 status(){const ids=this.component('M'),level=ids.filter(u=>u.battery.present&&u.battery.health==='ok'),percent=level.length?Math.round(level.reduce((n,u)=>n+u.battery.percent,0)/level.length):0;return {text:this.external('M')?'Netz '+percent+'%':(this.runtime('M')??0)+' min',box:this.link('box'),defi:this.link('defi'),adhoc:this.adhoc,led:this.led('M')};}
 persistent():ModulePersistent{return {schema:1,profile:MODULE_PROFILE,units:this.units.map(u=>({...structuredClone(u),battery:{...u.battery,percent:round(u.battery.percent)}})),paired:{...this.paired},docks:{...this.docks}};}
 private restoreRaw(p:ModulePersistent){this.units=structuredClone(p.units);this.paired={...p.paired};this.docks={...p.docks};}
 restore(p:unknown){if(!validModulePersistent(p))return false;this.restoreRaw(p);this.units.forEach(u=>u.on=false);this.energyAt=this.now;this.restartLinks();this.prompt=false;this.notice='';this.journal=[];this.revision++;return true;}
 flush(){if(!this.onPersist)return;const value=this.onPersist(this.persistent());if(value&&typeof value.then==='function')void value.catch(()=>{this.persistenceError='Modulzustand konnte nicht gespeichert werden';});}
 snapshot(){return {...this.persistent(),now:this.now,notice:this.notice,prompt:this.prompt,connectAt:{...this.connectAt},journal:structuredClone(this.journal)};}
}
