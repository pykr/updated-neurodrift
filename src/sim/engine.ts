import { BRAIN_NODES, DIRECTED_TRACTS, NODE_MAP, SCENARIO_PRESETS } from './connectome';
import type {
  DiseaseScore,
  NeurotransmitterProfile,
  NodeHealthState,
  NodeId,
  NodeSnapshot,
  NodeUncertaintyBand,
  ScenarioId,
  SimulationResult,
  SimulationStep,
  TumorConfig,
  TumorVector,
  TumorYearState,
} from './types';

export const YEARS = 10;
export const MONTE_CARLO_RUNS = 15;
const SUBSTEPS_PER_YEAR = 4;
const DT = 1 / SUBSTEPS_PER_YEAR;
const COMP_TIPPING_POINT = 60; // ~60% stress triggers steep nonlinear collapse

export function clamp(v: number, min: number, max: number): number {
  if (v < min) return min;
  if (v > max) return max;
  return v;
}

/** Deterministic PRNG (Mulberry32) so Monte Carlo bands are reproducible and flicker-free */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianNoise(rng: () => number): number {
  const u1 = Math.max(1e-6, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/**
 * Layer 2: Nonlinear homeostatic compensation & tipping-point sigmoid.
 * Early stress (<55%) raises hidden compensatory load while functional output
 * stays close to baseline. Crossing ~60% triggers a steep collapse.
 */
export function computeCompensationCurve(stressPercent: number): {
  compensatoryLoad: number;
  functionalOutput: number;
  state: NodeHealthState;
} {
  const s = clamp(stressPercent, 0, 100);

  // Steep logistic collapse centered at stress ~62%
  const sigmoid = 1 / (1 + Math.exp(-(s - 62) / 7.5));
  const linearWear = 0.09 * s;
  const functionalOutput = clamp(100 - linearWear - 84 * sigmoid, 4, 100);

  // Compensatory load peaks sharply between 28% and 62% stress, then exhausts during collapse
  const rampUp = 1 / (1 + Math.exp(-(s - 28) / 8));
  const exhaustion = 1 - 0.55 * (1 / (1 + Math.exp(-(s - 72) / 7)));
  const compensatoryLoad = clamp(s * 1.15 * rampUp * exhaustion, 0, 100);

  let state: NodeHealthState = 'homeostatic';
  if (s >= COMP_TIPPING_POINT || functionalOutput < 68) {
    state = 'degenerating';
  } else if (s >= 25 || compensatoryLoad >= 28) {
    state = 'compensating';
  }

  return { compensatoryLoad, functionalOutput, state };
}

/** Compute biological stress (0-100) from a node's 5 neurotransmitter values vs baseline */
function computeNodeStressFromNT(
  nodeId: NodeId,
  nt: NeurotransmitterProfile
): number {
  const base = NODE_MAP[nodeId].baseline;
  const achDrop = Math.max(0, base.ACh - nt.ACh);
  const daDrop = Math.max(0, base.DA - nt.DA);
  const neDrop = Math.max(0, base.NE - nt.NE);
  const htDrop = Math.max(0, base.HT - nt.HT);
  const eiExcess = Math.max(0, nt.EI - base.EI);
  const eiHypo = Math.max(0, base.EI - nt.EI) * 0.35;

  // Weight each node's dominant receptor/neurotransmitter dependence
  let weightedDrop = (achDrop + daDrop + neDrop + htDrop) * 0.42;
  if (nodeId === 'LC') weightedDrop += neDrop * 0.95;
  if (nodeId === 'BF' || nodeId === 'EC' || nodeId === 'HPC' || nodeId === 'PCC') {
    weightedDrop += achDrop * 0.65 + neDrop * 0.55;
  }
  if (nodeId === 'SNc' || nodeId === 'STR') weightedDrop += daDrop * 0.95;
  if (nodeId === 'RN' || nodeId === 'dlPFC' || nodeId === 'INS') {
    weightedDrop += htDrop * 0.72;
  }
  if (nodeId === 'M1' || nodeId === 'THAL') {
    weightedDrop += eiExcess * 0.6;
  }

  const raw = weightedDrop + eiExcess * 1.28 + eiHypo;
  return clamp(raw * NODE_MAP[nodeId].vulnerability * 0.58, 0, 100);
}

/** Build the weighted directed Laplacian inputs with optional Gaussian weight noise */
function buildAdjacencyWeights(
  noiseStd: number,
  rng?: () => number
): Array<{ from: NodeId; to: NodeId; weight: number }> {
  return DIRECTED_TRACTS.map((t) => {
    const noise = noiseStd > 0 && rng ? gaussianNoise(rng) * noiseStd : 0;
    return {
      from: t.from,
      to: t.to,
      weight: clamp(t.weight * (1 + noise), 0.08, 1.25),
    };
  });
}

function getScenarioFocalStress(
  scenarioId: ScenarioId,
  perturbations: NeurotransmitterProfile
): Partial<Record<NodeId, number>> {
  if (scenarioId !== 'custom') {
    const preset = SCENARIO_PRESETS.find((p) => p.id === scenarioId);
    return preset?.focalStress ?? {};
  }

  // Derive realistic focal stress from the user's custom neurotransmitter sliders
  const focal: Partial<Record<NodeId, number>> = {};
  if (perturbations.NE < -10 || perturbations.ACh < -10) {
    const mag = clamp((-perturbations.NE - perturbations.ACh) / 100, 0, 0.72);
    focal.LC = Math.max(focal.LC ?? 0, mag);
    focal.BF = Math.max(focal.BF ?? 0, mag * 0.9);
  }
  if (perturbations.DA < -10) {
    const mag = clamp(-perturbations.DA / 55, 0, 0.75);
    focal.SNc = Math.max(focal.SNc ?? 0, mag);
    focal.STR = Math.max(focal.STR ?? 0, mag * 0.65);
  }
  if (perturbations.HT < -10) {
    const mag = clamp(-perturbations.HT / 55, 0, 0.72);
    focal.RN = Math.max(focal.RN ?? 0, mag * 0.85);
    focal.INS = Math.max(focal.INS ?? 0, mag);
    focal.dlPFC = Math.max(focal.dlPFC ?? 0, mag * 0.9);
  }
  if (perturbations.EI > 8) {
    const mag = clamp(perturbations.EI / 42, 0, 0.75);
    focal.M1 = Math.max(focal.M1 ?? 0, mag);
    focal.HPC = Math.max(focal.HPC ?? 0, mag * 0.85);
  }
  return focal;
}

/** Score the 14-node state against 4 neurodegenerative disease signatures */
export function scoreDiseases(
  nodes: Record<NodeId, NodeSnapshot>
): { diseases: DiseaseScore[]; predictedOnset: DiseaseScore } {
  const drop = (id: NodeId, key: Exclude<keyof NeurotransmitterProfile, 'EI'>) =>
    clamp(((NODE_MAP[id].baseline[key] - nodes[id].nt[key]) / 45) * 100, 0, 100);
  const eiExc = (id: NodeId) =>
    clamp(((nodes[id].nt.EI - 50) / 30) * 100, 0, 100);

  const adRaw =
    drop('LC', 'NE') * 0.28 +
    drop('BF', 'ACh') * 0.28 +
    (eiExc('EC') * 0.5 + eiExc('HPC') * 0.5) * 0.24 +
    (nodes.EC.stress * 0.5 + nodes.HPC.stress * 0.5) * 0.2;

  const pdRaw =
    drop('SNc', 'DA') * 0.36 +
    drop('STR', 'DA') * 0.28 +
    drop('RN', 'HT') * 0.16 +
    (nodes.SNc.stress * 0.6 + nodes.STR.stress * 0.4) * 0.2;

  const alsRaw =
    eiExc('M1') * 0.42 +
    eiExc('THAL') * 0.18 +
    nodes.M1.stress * 0.28 +
    (nodes.THAL.stress * 0.5 + nodes.CB.stress * 0.5) * 0.12;

  const ftdRaw =
    drop('RN', 'HT') * 0.22 +
    (drop('dlPFC', 'HT') * 0.5 + drop('INS', 'HT') * 0.5) * 0.24 +
    (eiExc('dlPFC') * 0.5 + eiExc('INS') * 0.5) * 0.28 +
    (nodes.dlPFC.stress * 0.5 + nodes.INS.stress * 0.5) * 0.26;

  // Map raw 0..100 to calibrated percentage preserving clean low baseline when healthy
  const calibrate = (raw: number) => clamp(Math.round(raw * 0.94 + 3), 3, 98);

  const diseases: DiseaseScore[] = [
    {
      id: 'AD',
      name: "Alzheimer's (AD)",
      shortName: 'AD',
      score: calibrate(adRaw),
      onsetRegion: 'EC / HPC',
      onsetNodes: ['EC', 'HPC'],
      driverSummary: 'LC (NE) & BF (ACh) depletion with temporal E/I stress',
    },
    {
      id: 'PD',
      name: "Parkinson's (PD)",
      shortName: 'PD',
      score: calibrate(pdRaw),
      onsetRegion: 'SNc / STR',
      onsetNodes: ['SNc', 'STR'],
      driverSummary: 'Nigrostriatal DA depletion with RN (5-HT) dip',
    },
    {
      id: 'ALS',
      name: 'ALS / Motor Atrophy',
      shortName: 'ALS',
      score: calibrate(alsRaw),
      onsetRegion: 'M1',
      onsetNodes: ['M1'],
      driverSummary: 'Glutamate/E/I excitotoxicity across the motor loop',
    },
    {
      id: 'FTD',
      name: 'Frontotemporal (FTD)',
      shortName: 'FTD',
      score: calibrate(ftdRaw),
      onsetRegion: 'dlPFC / INS',
      onsetNodes: ['dlPFC', 'INS'],
      driverSummary: '5-HT & E/I destabilization in executive/salience hubs',
    },
  ];

  const sorted = [...diseases].sort((a, b) => b.score - a.score);
  return { diseases, predictedOnset: sorted[0] };
}

/**
 * Compute activity-driven tumor expansion along connected tracts.
 * Neighbors with high Glutamate/E/I excitatory drive & metabolic activity pull
 * glioma-like invasion faster; GABA-dominant/low-activity neighbors resist.
 */
export function computeTumorState(
  tumorConfig: TumorConfig,
  nodes: Record<NodeId, NodeSnapshot>,
  year: number
): TumorYearState | null {
  if (!tumorConfig.enabled) return null;

  const seed = tumorConfig.seedNode;
  const seedNode = nodes[seed];
  const outgoing = DIRECTED_TRACTS.filter((t) => t.from === seed);
  // Also allow retrograde infiltration along strong incoming tracts at lower weighting
  const incoming = DIRECTED_TRACTS.filter(
    (t) => t.to === seed && !outgoing.some((o) => o.to === t.from)
  ).map((t) => ({ from: seed, to: t.from, weight: t.weight * 0.72, pathway: t.pathway }));

  const candidates = [...outgoing, ...incoming];

  // Aggregate excitatory & metabolic drive at the seed node
  const seedExcitation = clamp((seedNode.nt.EI - 35) / 50, 0.25, 1.5);
  const growthRate =
    (0.08 + tumorConfig.aggressiveness * 0.26) * (0.65 + 0.55 * seedExcitation);
  const effectiveMass = clamp(
    tumorConfig.mass * Math.exp(growthRate * year * 0.34),
    tumorConfig.mass,
    24
  );

  const rawScores = candidates.map((edge) => {
    const target = nodes[edge.to];
    const targetMeta = NODE_MAP[edge.to];
    // Excitatory drive: 50% balanced -> ~0.55, >65% hyperexcitable -> 0.85..1.35, <45% GABA-dominant -> 0.15..0.4
    const eiDrive = clamp((target.nt.EI - 30) / 50, 0.12, 1.4);
    const metabolicDrive = clamp(
      (target.compensatoryLoad * 0.45 + 55) * targetMeta.vulnerability / 100,
      0.28,
      1.5
    );
    const score = edge.weight * eiDrive * metabolicDrive * (0.7 + 0.6 * tumorConfig.aggressiveness);

    let driverReason = 'balanced white-matter conductivity';
    if (target.nt.EI >= 60) {
      driverReason = 'driven by E/I hyperactivity';
    } else if (target.compensatoryLoad >= 38) {
      driverReason = 'pulled by high compensatory metabolic load';
    } else if (target.nt.EI < 48) {
      driverReason = 'dampened by GABA-dominant tone';
    }

    return {
      from: seed,
      to: edge.to,
      rawScore: score,
      eiDrive: Math.round(clamp(eiDrive * 68, 8, 99)),
      metabolicDrive: Math.round(clamp(metabolicDrive * 68, 12, 99)),
      tractWeight: edge.weight,
      driverReason,
    };
  });

  const maxRaw = Math.max(0.001, ...rawScores.map((r) => r.rawScore));
  const timeFactor = clamp(0.45 + (year / YEARS) * 0.55 * (0.6 + tumorConfig.aggressiveness * 0.7), 0.35, 1.15);

  const vectors: TumorVector[] = rawScores
    .map((r) => {
      const normalized = r.rawScore / maxRaw;
      const probability = clamp(
        Math.round((normalized * 68 + (r.eiDrive * 0.22)) * timeFactor * (0.65 + tumorConfig.mass * 0.04)),
        6,
        96
      );
      return {
        from: r.from,
        to: r.to,
        probability,
        eiDrive: r.eiDrive,
        metabolicDrive: r.metabolicDrive,
        tractWeight: r.tractWeight,
        driverReason: r.driverReason,
      };
    })
    .sort((a, b) => b.probability - a.probability);

  return {
    seedNode: seed,
    effectiveMass: Number(effectiveMass.toFixed(1)),
    volumeIndex: Math.round(clamp((effectiveMass / 16) * 100, 8, 100)),
    vectors,
    primaryVector: vectors[0] ?? null,
  };
}

/** Internal single-pass trajectory solver (used for main pass and Monte Carlo runs) */
function runSingleTrajectory(
  scenarioId: ScenarioId,
  perturbations: NeurotransmitterProfile,
  alpha: number,
  tumorConfig: TumorConfig,
  noiseStd: number,
  rng?: () => number
): Array<{ nodes: Record<NodeId, NodeSnapshot> }> {
  const edges = buildAdjacencyWeights(noiseStd, rng);
  const focalStress = getScenarioFocalStress(scenarioId, perturbations);

  // Initialize node neurotransmitter & stress states at Year 0
  const ntState: Record<NodeId, NeurotransmitterProfile> = {} as Record<
    NodeId,
    NeurotransmitterProfile
  >;
  const stressState: Record<NodeId, number> = {} as Record<NodeId, number>;

  for (const def of BRAIN_NODES) {
    const f = focalStress[def.id] ?? 0;
    const isSeed = tumorConfig.enabled && tumorConfig.seedNode === def.id;
    const tumorLocalEI = isSeed ? tumorConfig.mass * 1.4 * tumorConfig.aggressiveness : 0;

    // Slight attenuation of global perturbations scaled by focal weight
    const scale = 0.45 + 0.55 * (f > 0 ? 1.15 : 0.65);

    ntState[def.id] = {
      ACh: clamp(def.baseline.ACh + perturbations.ACh * scale - f * 12, 8, 100),
      DA: clamp(def.baseline.DA + perturbations.DA * scale - f * 10, 8, 100),
      NE: clamp(def.baseline.NE + perturbations.NE * scale - f * 12, 8, 100),
      HT: clamp(def.baseline.HT + perturbations.HT * scale - f * 10, 8, 100),
      EI: clamp(def.baseline.EI + perturbations.EI * scale + f * 7 + tumorLocalEI, 20, 96),
    };

    stressState[def.id] = clamp(
      computeNodeStressFromNT(def.id, ntState[def.id]) + f * 26 + tumorLocalEI * 1.8,
      0,
      100
    );
  }

  const snapshotAtCurrent = (): Record<NodeId, NodeSnapshot> => {
    const nodes = {} as Record<NodeId, NodeSnapshot>;
    for (const def of BRAIN_NODES) {
      const s = stressState[def.id];
      const comp = computeCompensationCurve(s);
      nodes[def.id] = {
        id: def.id,
        nt: {
          ACh: Math.round(ntState[def.id].ACh * 10) / 10,
          DA: Math.round(ntState[def.id].DA * 10) / 10,
          NE: Math.round(ntState[def.id].NE * 10) / 10,
          HT: Math.round(ntState[def.id].HT * 10) / 10,
          EI: Math.round(ntState[def.id].EI * 10) / 10,
        },
        stress: Math.round(s * 10) / 10,
        compensatoryLoad: Math.round(comp.compensatoryLoad * 10) / 10,
        functionalOutput: Math.round(comp.functionalOutput * 10) / 10,
        state: comp.state,
        propagationDrive: clamp(s / 100, 0, 1),
      };
    }
    return nodes;
  };

  const trajectory: Array<{ nodes: Record<NodeId, NodeSnapshot> }> = [];
  trajectory.push({ nodes: snapshotAtCurrent() });

  // Integrate Years 1..10 using sub-stepped directed graph Laplacian diffusion
  for (let year = 1; year <= YEARS; year++) {
    for (let step = 0; step < SUBSTEPS_PER_YEAR; step++) {
      const nextStress: Record<NodeId, number> = { ...stressState };
      const nextNT: Record<NodeId, NeurotransmitterProfile> = {} as Record<
        NodeId,
        NeurotransmitterProfile
      >;

      // Pre-compute directed inflow for each node
      const stressFlow: Record<NodeId, number> = {} as Record<NodeId, number>;
      const ntFlow: Record<NodeId, NeurotransmitterProfile> = {} as Record<
        NodeId,
        NeurotransmitterProfile
      >;

      for (const def of BRAIN_NODES) {
        stressFlow[def.id] = 0;
        ntFlow[def.id] = { ACh: 0, DA: 0, NE: 0, HT: 0, EI: 0 };
      }

      for (const edge of edges) {
        const src = edge.from;
        const dst = edge.to;
        const w = edge.weight;

        // Layer 1: Directed Graph Laplacian diffusion:
        // dP_i/dt = alpha * sum(W_ij * (P_j - P_i)) + LocalStress_i
        const diffStress = stressState[src] - stressState[dst];
        // Pathology propagates preferentially forward when source is more destabilized
        const directionalBias = diffStress > 0 ? 1.15 : 0.25;
        stressFlow[dst] += w * diffStress * directionalBias;

        ntFlow[dst].ACh += w * (ntState[src].ACh - ntState[dst].ACh) * (ntState[src].ACh < ntState[dst].ACh ? 0.42 : 0.14);
        ntFlow[dst].DA += w * (ntState[src].DA - ntState[dst].DA) * (ntState[src].DA < ntState[dst].DA ? 0.44 : 0.14);
        ntFlow[dst].NE += w * (ntState[src].NE - ntState[dst].NE) * (ntState[src].NE < ntState[dst].NE ? 0.42 : 0.14);
        ntFlow[dst].HT += w * (ntState[src].HT - ntState[dst].HT) * (ntState[src].HT < ntState[dst].HT ? 0.4 : 0.14);
        ntFlow[dst].EI += w * (ntState[src].EI - ntState[dst].EI) * (ntState[src].EI > ntState[dst].EI ? 0.48 : 0.15);
      }

      for (const def of BRAIN_NODES) {
        const id = def.id;
        const curNT = ntState[id];
        const base = def.baseline;

        // Layer 3: Cross-system coupling — ACh or NE drops destabilize local E/I balance
        const achDeficit = Math.max(0, base.ACh - curNT.ACh);
        const neDeficit = Math.max(0, base.NE - curNT.NE);
        const htDeficit = Math.max(0, base.HT - curNT.HT);
        const daDeficit = Math.max(0, base.DA - curNT.DA);

        const eiCouplingDrive =
          (achDeficit * 0.048 + neDeficit * 0.052 + htDeficit * 0.025) * def.vulnerability;

        // Slight ongoing local stress driven by persistent perturbations & vulnerability
        const focalBoost = focalStress[id] ?? 0;
        const tumorBoost =
          tumorConfig.enabled && tumorConfig.seedNode === id
            ? tumorConfig.aggressiveness * (0.9 + tumorConfig.mass * 0.18)
            : 0;

        // Homeostatic restorative pull when perturbations are mild
        const recovery = Math.abs(perturbations.ACh) + Math.abs(perturbations.DA) +
          Math.abs(perturbations.NE) + Math.abs(perturbations.HT) +
          Math.abs(perturbations.EI) < 4 && !tumorConfig.enabled
          ? 0.06 * (0 - stressState[id])
          : 0;

        const dStress =
          DT *
          (alpha * 0.36 * stressFlow[id] +
            (focalBoost * 4.2 + eiCouplingDrive * 1.45 + tumorBoost * 3.1) * def.vulnerability +
            (stressState[id] > COMP_TIPPING_POINT ? 1.85 * def.vulnerability : 0.18 * (stressState[id] / 40)) +
            recovery);

        nextStress[id] = clamp(stressState[id] + dStress, 0, 100);

        const ntScale = alpha * 0.22 * DT;
        const localDrain = DT * (focalBoost * 1.35 + (nextStress[id] > COMP_TIPPING_POINT ? 0.95 : 0.12));

        nextNT[id] = {
          ACh: clamp(
            curNT.ACh + ntScale * ntFlow[id].ACh - localDrain * (achDeficit > 6 ? 1.15 : 0.35),
            6,
            100
          ),
          DA: clamp(
            curNT.DA + ntScale * ntFlow[id].DA - localDrain * (daDeficit > 6 ? 1.25 : 0.28),
            6,
            100
          ),
          NE: clamp(
            curNT.NE + ntScale * ntFlow[id].NE - localDrain * (neDeficit > 6 ? 1.2 : 0.35),
            6,
            100
          ),
          HT: clamp(
            curNT.HT + ntScale * ntFlow[id].HT - localDrain * (htDeficit > 6 ? 1.1 : 0.25),
            6,
            100
          ),
          EI: clamp(
            curNT.EI +
              ntScale * ntFlow[id].EI +
              DT * eiCouplingDrive * 0.72 +
              DT * tumorBoost * 1.25 +
              (nextStress[id] > COMP_TIPPING_POINT ? DT * 0.8 : 0),
            22,
            96
          ),
        };
      }

      for (const def of BRAIN_NODES) {
        stressState[def.id] = nextStress[def.id];
        ntState[def.id] = nextNT[def.id];
      }
    }

    trajectory.push({ nodes: snapshotAtCurrent() });
  }

  return trajectory;
}

/**
 * Full 10-year biophysical simulation with a 15-iteration Monte Carlo pass
 * for widening confidence bands on every node.
 */
export function runSimulation(
  scenarioId: ScenarioId,
  perturbations: NeurotransmitterProfile,
  alpha: number,
  tumorConfig: TumorConfig
): SimulationResult {
  const baselinePass = runSingleTrajectory(
    scenarioId,
    perturbations,
    alpha,
    tumorConfig,
    0
  );

  const steps: SimulationStep[] = baselinePass.map((frame, year) => {
    const { diseases, predictedOnset } = scoreDiseases(frame.nodes);
    const avgOutput =
      BRAIN_NODES.reduce((sum, n) => sum + frame.nodes[n.id].functionalOutput, 0) /
      BRAIN_NODES.length;
    const tumor = computeTumorState(tumorConfig, frame.nodes, year);
    return {
      year,
      nodes: frame.nodes,
      diseases,
      predictedOnset,
      globalHomeostasis: Math.round(avgOutput * 10) / 10,
      tumor,
    };
  });

  // 15-iteration Monte Carlo pass with Gaussian noise on white-matter tract weights
  const mcRuns: Array<Array<{ nodes: Record<NodeId, NodeSnapshot> }>> = [];
  for (let r = 0; r < MONTE_CARLO_RUNS; r++) {
    const rng = mulberry32(42071 + r * 7919);
    // Slight perturbation on alpha & tract weights so uncertainty widens over Years 0 -> 10
    const alphaJitter = clamp(alpha + gaussianNoise(rng) * 0.045, 0.08, 0.85);
    mcRuns.push(
      runSingleTrajectory(scenarioId, perturbations, alphaJitter, tumorConfig, 0.16, rng)
    );
  }

  const uncertainty = {} as Record<NodeId, NodeUncertaintyBand>;
  for (const def of BRAIN_NODES) {
    const id = def.id;
    const mean: number[] = [];
    const low: number[] = [];
    const high: number[] = [];
    const meanStress: number[] = [];

    for (let y = 0; y <= YEARS; y++) {
      const vals = mcRuns.map((run) => run[y].nodes[id].functionalOutput);
      const stresses = mcRuns.map((run) => run[y].nodes[id].stress);
      const m = vals.reduce((a, b) => a + b, 0) / vals.length;
      const ms = stresses.reduce((a, b) => a + b, 0) / stresses.length;
      const variance = vals.reduce((sum, v) => sum + (v - m) * (v - m), 0) / vals.length;
      const sd = Math.sqrt(variance);
      // Ensure natural widening floor as time horizon increases
      const horizonSpread = (y / YEARS) * 3.8 + sd * 1.9;
      mean.push(Number(m.toFixed(1)));
      low.push(Number(clamp(m - horizonSpread, 2, 100).toFixed(1)));
      high.push(Number(clamp(m + horizonSpread, 2, 100).toFixed(1)));
      meanStress.push(Number(ms.toFixed(1)));
    }

    uncertainty[id] = { mean, low, high, meanStress };
  }

  return { steps, uncertainty, scenarioId, alpha, tumorConfig };
}

/** Smoothly interpolate a SimulationStep for continuous timeline scrubbing (0.0 - 10.0) */
export function interpolateStep(result: SimulationResult, yearFloat: number): SimulationStep {
  const clamped = clamp(yearFloat, 0, YEARS);
  const loIdx = Math.floor(clamped);
  const hiIdx = Math.min(YEARS, loIdx + 1);
  const t = clamped - loIdx;

  if (t < 0.001 || loIdx === hiIdx) {
    return result.steps[loIdx];
  }

  const a = result.steps[loIdx];
  const b = result.steps[hiIdx];
  const lerp = (x: number, y: number) => x + (y - x) * t;

  const nodes = {} as Record<NodeId, NodeSnapshot>;
  for (const def of BRAIN_NODES) {
    const id = def.id;
    const na = a.nodes[id];
    const nb = b.nodes[id];
    const stress = lerp(na.stress, nb.stress);
    const comp = computeCompensationCurve(stress);
    nodes[id] = {
      id,
      nt: {
        ACh: Number(lerp(na.nt.ACh, nb.nt.ACh).toFixed(1)),
        DA: Number(lerp(na.nt.DA, nb.nt.DA).toFixed(1)),
        NE: Number(lerp(na.nt.NE, nb.nt.NE).toFixed(1)),
        HT: Number(lerp(na.nt.HT, nb.nt.HT).toFixed(1)),
        EI: Number(lerp(na.nt.EI, nb.nt.EI).toFixed(1)),
      },
      stress: Number(stress.toFixed(1)),
      compensatoryLoad: Number(comp.compensatoryLoad.toFixed(1)),
      functionalOutput: Number(comp.functionalOutput.toFixed(1)),
      state: comp.state,
      propagationDrive: clamp(stress / 100, 0, 1),
    };
  }

  const { diseases, predictedOnset } = scoreDiseases(nodes);
  const tumor = computeTumorState(result.tumorConfig, nodes, clamped);

  return {
    year: Number(clamped.toFixed(2)),
    nodes,
    diseases,
    predictedOnset,
    globalHomeostasis: Number(lerp(a.globalHomeostasis, b.globalHomeostasis).toFixed(1)),
    tumor,
  };
}
