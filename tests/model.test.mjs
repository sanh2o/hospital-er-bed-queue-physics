import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { erlangC, evaluateHospital, occupancyCurve, alcVsBuildComparison } from '../web/js/model.js';

const data = JSON.parse(fs.readFileSync(new URL('../web/data/hospitals.json', import.meta.url), 'utf8'));
const tertiary = data.archetypes.find((a) => a.id === 'urban-tertiary');
const rural = data.archetypes.find((a) => a.id === 'rural-critical');

test('ODHF dataset has >1800 hospitals and 5 archetypes', () => {
  assert.ok(data.meta.total_hospitals >= 1800);
  assert.equal(data.archetypes.length, 5);
  assert.ok(data.wait_benchmarks.length >= 10);
});

test('erlangC is bounded in [0,1] and increases with offered load', () => {
  const low = erlangC(50, 35);
  const high = erlangC(50, 46);
  assert.ok(low.pWait >= 0 && low.pWait < high.pWait && high.pWait <= 1);
});

test('erlangC handles zero load cleanly', () => {
  const z = erlangC(30, 0);
  assert.equal(z.pWait, 0);
  assert.equal(z.rho, 0);
});

test('small bed pool waits longer than large pool at same 85% occupancy', () => {
  const r = erlangC(20, 17);
  const big = erlangC(400, 340);
  assert.ok(r.pWait > big.pWait);
});

test('increasing ALC share strictly raises effective occupancy and boarding hours', () => {
  const a = evaluateHospital(tertiary, { alcShare: 0.05 });
  const b = evaluateHospital(tertiary, { alcShare: 0.18 });
  assert.ok(b.effectiveOccupancy > a.effectiveOccupancy);
  assert.ok(b.erBoardingHours >= a.erBoardingHours);
});

test('saturation guard prevents Infinity or NaN at extreme surge', () => {
  const e = evaluateHospital(tertiary, { surgePct: 45, alcShare: 0.3 });
  assert.ok(Number.isFinite(e.erBoardingHours));
  assert.ok(Number.isFinite(e.offloadMinutes));
  assert.equal(e.saturated, true);
});

test('archetype evaluation uses arch defaults when params empty', () => {
  const e1 = evaluateHospital(tertiary, {});
  const e2 = evaluateHospital(rural, {});
  assert.equal(e1.totalBeds, tertiary.total_beds);
  assert.equal(e2.totalBeds, rural.total_beds);
  assert.notEqual(e1.effectiveBeds, e2.effectiveBeds);
});

test('nurse staffing cut increases boarding wait', () => {
  const ok = evaluateHospital(tertiary, { nurseFactor: 1.0 });
  const low = evaluateHospital(tertiary, { nurseFactor: 0.85 });
  assert.ok(low.erBoardingHours > ok.erBoardingHours);
});

test('occupancy curve is monotonically non-decreasing', () => {
  const pts = occupancyCurve(200, 4.2, 1.05, 1.1);
  assert.ok(pts.length > 10);
  for (let i = 1; i < pts.length; i++) {
    assert.ok(pts[i].boardingHours >= pts[i - 1].boardingHours - 1e-6);
  }
});

test('freeing 5% ALC beds beats adding 5% beds or matches closely', () => {
  const cmp = alcVsBuildComparison(tertiary, { alcShare: 0.14 });
  assert.ok(cmp.hoursSavedAlc >= cmp.hoursSavedBuild);
});

test('mean LOS increase raises offered load linearly', () => {
  const a = evaluateHospital(rural, { meanLosDays: 3.0 });
  const b = evaluateHospital(rural, { meanLosDays: 6.0 });
  assert.ok(Math.abs(b.offeredLoad / a.offeredLoad - 2.0) < 1e-6);
});

test('all 5 archetypes produce finite boarding hours and valid status', () => {
  for (const a of data.archetypes) {
    const e = evaluateHospital(a, {});
    assert.ok(Number.isFinite(e.erBoardingHours) && e.erBoardingHours >= 0);
    assert.ok(['Resilient', 'Strained', 'Severe Boarding', 'Gridlock'].includes(e.status));
  }
});
