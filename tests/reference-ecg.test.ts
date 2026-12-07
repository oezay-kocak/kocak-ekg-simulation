import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {MonitorEngine,replaySession} from '../src/monitor-engine.ts';
import {referenceEcgCases} from '../src/reference-ecg.ts';
import {defaultPrintSettings,printPlan,printSvg,validatePrintJob,type PrintTrend} from '../electron/ecg-print.mjs';

const epoch='2026-11-19T12:00:00.000Z';
function prepare(id:number,followRhythm=true){
  const engine=new MonitorEngine(undefined,epoch);
  assert.ok(engine.setDiagnosticReference(id,followRhythm));
  engine.power();engine.advanceTo(3000);
  engine.setPatient({connected:true});
  engine.setDiagnosticInputs({chestCable:true});
  assert.ok(engine.openDiagnostic());
  return engine;
}

for(const entry of referenceEcgCases)test(`PTB-XL ${entry.ecgId} remains a complete original strip in the CLASSIC capture and print`,()=>{
  const engine=prepare(entry.ecgId);
  engine.advanceTo(12998);
  assert.equal(engine.captureDiagnostic(),null);
  engine.advanceTo(17324);
  assert.ok(engine.diagnostic.ready);
  assert.equal(engine.diagnostic.count,5000);
  const record=engine.captureDiagnostic()!;
  assert.equal(record.source,'reference-training');
  assert.deepEqual(record.reference.codes,entry.codes);
  assert.equal(record.reference.stadium,entry.stadium);
  assert.equal(record.startMs,3000);
  assert.equal(record.endMs,13000);
  assert.equal(record.capturedAt,17324);
  assert.equal(record.demographics.ageYears,entry.ageYears);
  const original=Buffer.alloc(5000*12*2);
  record.raw.forEach((frame,n)=>frame.forEach((mv,lead)=>original.writeInt16LE(Math.round(mv*1000),(n*12+lead)*2)));
  assert.equal(createHash('sha256').update(original).digest('hex'),entry.sha256);
  const job={record,settings:{...defaultPrintSettings(),duration:10},trend:engine.getPrintTrend(),requestedAt:engine.now,requestedIso:record.isoTime};
  assert.ok(validatePrintJob(job));
  const svg=printSvg(job);
  assert.match(svg,new RegExp(`PTB-XL 1.0.3 / Nr. ${entry.ecgId} / CC BY 4.0`));
  assert.equal((svg.match(/data-calibration="1mV"/g)??[]).length,12);
  assert.equal(printPlan(job).blocks[1].endFrame,5000);
  assert.equal(validatePrintJob({...job,record:{...record,capturedAt:12998}}),false);
});

test('Switching the unsaved infarct preview to VF requires an entirely new live ECG before capture',()=>{
  const engine=prepare(13913);
  engine.advanceTo(18000);
  assert.ok(engine.diagnostic.ready);
  assert.ok(engine.setPatient({rhythm:'vf',rate:180}));
  assert.equal(engine.diagnostic.displayedReference,undefined);
  assert.equal(engine.diagnostic.count,0);
  assert.equal(engine.captureDiagnostic(),null);
  engine.advanceTo(28078);
  assert.equal(engine.captureDiagnostic(),null);
  engine.advanceTo(28080);
  const vf=engine.captureDiagnostic()!;
  assert.equal(vf.source,'synthetic-training');
  assert.equal(vf.reference,undefined);
  assert.equal(vf.patient.rhythm,'vf');
  assert.equal(vf.patient.pulsePresent,false);
  assert.equal(vf.startMs,18080);
  assert.ok(vf.raw.some(frame=>Math.abs(frame[1])>.1));
  assert.doesNotMatch(printSvg({record:vf,settings:defaultPrintSettings(),trend:engine.getPrintTrend(),requestedAt:engine.now,requestedIso:vf.isoTime}),/PTB-XL/);
  const saved=engine.exportSession();
  assert.deepEqual(replaySession(saved,saved.durationMs).diagnostic.records,[vf]);
});

test('The saved reference retains its own patient snapshot, source and print after deterioration',()=>{
  const engine=prepare(13913);
  engine.advanceTo(14000);
  const before=engine.state.patient.systolic;
  assert.ok(engine.setPatient({systolic:80,diastolic:50}));
  const record=engine.captureDiagnostic()!;
  assert.equal(record.patient.systolic,before);
  assert.ok(engine.confirmDiagnosticPatient());
  const stored=structuredClone(engine.diagnostic.current!);
  assert.ok(engine.setPatient({rhythm:'vf'}));
  assert.equal(engine.diagnostic.displayedReference?.ecgId,13913);
  engine.advanceTo(90000);
  assert.deepEqual(engine.diagnostic.current,stored);
  const trend:PrintTrend={startMs:30000,endMs:90000,count:60,complete:true,hr:null,spo2:null,pulse:null,co2:8,respiration:12,nibp:null};
  const svg=printSvg({record:stored,settings:defaultPrintSettings(),trend,requestedAt:engine.now,requestedIso:stored.isoTime});
  assert.match(svg,/PTB-XL 1.0.3 \/ Nr. 13913/);
  assert.doesNotMatch(svg,/Minutentrend|etCO2:/);
  assert.ok(engine.continueDiagnostic());
  assert.equal(engine.diagnostic.displayedReference,undefined);
  assert.equal(engine.diagnostic.count,0);
});

test('Older fixed-reference sessions still reproduce their saved acquisitions',()=>{
  const engine=prepare(13913,false);
  engine.advanceTo(15000);
  assert.ok(engine.setPatient({rhythm:'vf'}));
  const record=engine.captureDiagnostic()!;
  assert.equal(record.source,'reference-training');
  const saved=engine.exportSession();
  assert.ok(saved.actions.some(a=>a.kind==='diagnostic-reference'&&a.value===13913));
  assert.deepEqual(replaySession(saved,saved.durationMs).diagnostic.records,[record]);
});

test('Reference acquisition restarts at source sample zero after a chest-contact fault and replays exactly',()=>{
  const engine=prepare(13913);
  engine.advanceTo(15000);
  assert.ok(engine.setDiagnosticInputs({contacts:{V4:false}}));
  assert.equal(engine.captureDiagnostic(),null);
  engine.advanceTo(16000);
  assert.ok(Number.isNaN(engine.diagnostic.sample(4999,9,true)));
  assert.ok(engine.setDiagnosticInputs({contacts:{V4:true}}));
  engine.advanceTo(26998);
  assert.equal(engine.captureDiagnostic(),null);
  engine.advanceTo(27000);
  const record=engine.captureDiagnostic()!;
  assert.deepEqual(record.raw[0],[-.02,-.11,-.09,.065,.035,-.1,-.19,-.37,-.435,-.11,.015,-.055]);
  const saved=engine.exportSession();
  assert.deepEqual(replaySession(saved,saved.durationMs).diagnostic.records,[record]);
  engine.reset();
  assert.equal(engine.diagnostic.reference,null);
  assert.equal(engine.setDiagnosticReference(99999),false);
});
