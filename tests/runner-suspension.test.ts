import test from 'node:test';
import assert from 'node:assert/strict';
import {SimulationRunner} from '../src/simulation-runner.ts';
import type {MonitorEngine} from '../src/monitor-engine.ts';

test('Background suspension excludes elapsed time and resumes from the same patient instant',t=>{
  let wall=0;t.mock.method(performance,'now',()=>wall);
  const engine={now:0,advanceTo(at:number){this.now=at;}} as MonitorEngine;
  const runner=new SimulationRunner(engine);wall=200;runner.pump();assert.equal(engine.now,200);
  runner.suspend();wall=600000;runner.pump();assert.equal(engine.now,200);runner.suspend();runner.resume();wall+=75;runner.pump();assert.equal(engine.now,275);
});
test('A previously paused replay remains paused after background and foreground transitions',t=>{
  let wall=0;t.mock.method(performance,'now',()=>wall);
  const engine={now:120,advanceTo(at:number){this.now=at;}} as MonitorEngine;
  const runner=new SimulationRunner(engine);runner.paused=true;runner.suspend();wall=30000;runner.resume();assert.equal(runner.paused,true);runner.pump();assert.equal(engine.now,120);
});
