import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QrsDetector, defaultPatient, limbLeads, sample, SAMPLE_RATE } from '../src/signal.ts';

test('Einthoven and Goldberger identities hold for independent electrode potentials',()=>{
  for(let i=0;i<1000;i++) {
    const ra=Math.sin(i*.127),la=Math.cos(i*.231),ll=Math.sin(i*.391);
    const s=limbLeads(ra,la,ll);
    assert.ok(Math.abs(s.II-s.I-s.III)<1e-12);
    assert.ok(Math.abs(s.aVR+s.aVL+s.aVF)<1e-12);
    assert.ok(Math.abs(s.aVR+(s.I+s.II)/2)<1e-12);
  }
});
for(const rate of [40,60,90,120,150,180]) {
  test(`QRS-derived HR at ${rate} bpm over 20 seconds`,()=>{
    const d=new QrsDetector();const p={...defaultPatient,rate};
    for(let i=0;i<20*SAMPLE_RATE;i++)d.push(sample(i/SAMPLE_RATE,p).leads.II);
    assert.ok(d.rate!==null&&Math.abs(d.rate-rate)<=2,`Measured ${d.rate}, expected ${rate}`);
    assert.ok(Math.abs(d.beats-20*rate/60)<=1,`Detected ${d.beats} beats`);
  });
}
test('Flatline has no heart rate and previous heart rate expires',()=>{
  const d=new QrsDetector();
  for(let i=0;i<5*SAMPLE_RATE;i++)d.push(sample(i/SAMPLE_RATE,defaultPatient).leads.II);
  assert.equal(d.rate,60);
  for(let i=0;i<5*SAMPLE_RATE;i++)d.push(0);
  assert.equal(d.rate,null);
});
