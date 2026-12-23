import test from 'node:test';
import assert from 'node:assert/strict';
import { BRAIN_NODES, DIRECTED_TRACTS, SCENARIO_PRESETS } from './connectome';
import {
  computeCompensationCurve,
  interpolateStep,
  runSimulation,
} from './engine';

const DEFAULT_TUMOR = {
  enabled: false,
  seedNode: 'HPC' as const,
  mass: 4,
  aggressiveness: 0.65,
};

test('connectome defines exactly 14 nodes and valid directed tracts', () => {
  assert.equal(BRAIN_NODES.length, 14);
  const ids = new Set(BRAIN_NODES.map((n) => n.id));
  assert.equal(ids.size, 14);
  for (const t of DIRECTED_TRACTS) {
    assert.ok(ids.has(t.from), `Unknown tract source: ${t.from}`);
    assert.ok(ids.has(t.to), `Unknown tract target: ${t.to}`);
    assert.ok(t.weight > 0 && t.weight <= 1);
  }
});

test('nonlinear compensation curve buffers early stress and collapses past ~60%', () => {
  const healthy = computeCompensationCurve(12);
  assert.equal(healthy.state, 'homeostatic');
  assert.ok(healthy.functionalOutput > 96);

  const comp = computeCompensationCurve(45);
  assert.equal(comp.state, 'compensating');
  assert.ok(comp.compensatoryLoad > 35);
  assert.ok(comp.functionalOutput > 80);

  const degen = computeCompensationCurve(82);
  assert.equal(degen.state, 'degenerating');
  assert.ok(degen.functionalOutput < 40);
});

test('healthy baseline stays stable across 10 years', () => {
  const preset = SCENARIO_PRESETS.find((p) => p.id === 'healthy')!;
  const res = runSimulation('healthy', preset.perturbations, preset.alpha, DEFAULT_TUMOR);
  assert.equal(res.steps.length, 11);
  assert.ok(res.steps[0].globalHomeostasis > 95);
  assert.ok(res.steps[10].globalHomeostasis > 90);
});

test('each disease preset selects the expected primary neurodegenerative onset', () => {
  const cases = [
    { id: 'ad_drift' as const, expected: 'AD' },
    { id: 'pd_drift' as const, expected: 'PD' },
    { id: 'als_excite' as const, expected: 'ALS' },
    { id: 'ftd_drift' as const, expected: 'FTD' },
  ];
  for (const c of cases) {
    const preset = SCENARIO_PRESETS.find((p) => p.id === c.id)!;
    const res = runSimulation(c.id, preset.perturbations, preset.alpha, DEFAULT_TUMOR);
    const y8 = res.steps[8];
    assert.equal(
      y8.predictedOnset.id,
      c.expected,
      `Expected ${c.expected} at Year 8 for preset ${c.id}, got ${y8.predictedOnset.id}`
    );
  }
});

test('Monte Carlo confidence bands widen over the 10-year horizon', () => {
  const preset = SCENARIO_PRESETS.find((p) => p.id === 'ad_drift')!;
  const res = runSimulation('ad_drift', preset.perturbations, preset.alpha, DEFAULT_TUMOR);
  const hpc = res.uncertainty.HPC;
  assert.equal(hpc.mean.length, 11);
  const width0 = hpc.high[0] - hpc.low[0];
  const width10 = hpc.high[10] - hpc.low[10];
  assert.ok(width10 > width0, `Expected band to widen: y0=${width0}, y10=${width10}`);
});

test('tumor mode ranks outgoing vectors and expands mass from Year 0 to Year 10', () => {
  const preset = SCENARIO_PRESETS.find((p) => p.id === 'ad_drift')!;
  const res = runSimulation('ad_drift', preset.perturbations, preset.alpha, {
    enabled: true,
    seedNode: 'HPC',
    mass: 5,
    aggressiveness: 0.75,
  });
  const t0 = res.steps[0].tumor!;
  const t10 = res.steps[10].tumor!;
  assert.ok(t0 && t10);
  assert.ok(t10.effectiveMass > t0.effectiveMass);
  assert.ok(t10.primaryVector !== null);
  assert.equal(t10.primaryVector.from, 'HPC');
  assert.ok(t10.vectors.length >= 2);
  assert.ok(t10.vectors[0].probability >= t10.vectors[1].probability);

  const mid = interpolateStep(res, 5.5);
  assert.ok(mid.tumor!.effectiveMass > t0.effectiveMass);
  assert.ok(mid.tumor!.effectiveMass < t10.effectiveMass);
});
