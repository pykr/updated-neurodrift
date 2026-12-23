import type {
  BrainNodeDef,
  NodeId,
  NeurotransmitterProfile,
  ScenarioPreset,
  TractDef,
} from './types';

export const HEALTHY_BASELINE: NeurotransmitterProfile = {
  ACh: 86,
  DA: 84,
  NE: 85,
  HT: 84,
  EI: 50,
};

export const BRAIN_NODES: BrainNodeDef[] = [
  // Neuromodulatory Hubs
  {
    id: 'LC',
    name: 'Locus Coeruleus',
    shortName: 'LC',
    group: 'Neuromodulatory Hubs',
    position: [0.24, -0.96, -0.92],
    vulnerability: 1.28,
    baseline: { ACh: 74, DA: 76, NE: 94, HT: 80, EI: 49 },
    role: 'Primary noradrenergic arousal & neurovascular resilience hub.',
  },
  {
    id: 'BF',
    name: 'Basal Forebrain',
    shortName: 'BF',
    group: 'Neuromodulatory Hubs',
    position: [0.22, -0.24, 0.72],
    vulnerability: 1.24,
    baseline: { ACh: 95, DA: 74, NE: 78, HT: 78, EI: 50 },
    role: 'Major cholinergic projection source supporting attention & memory.',
  },
  {
    id: 'SNc',
    name: 'Substantia Nigra',
    shortName: 'SNc',
    group: 'Neuromodulatory Hubs',
    position: [-0.42, -0.52, -0.24],
    vulnerability: 1.32,
    baseline: { ACh: 72, DA: 96, NE: 76, HT: 74, EI: 51 },
    role: 'Dopaminergic pacemaker driving nigrostriatal motor gating.',
  },
  {
    id: 'RN',
    name: 'Raphe Nuclei',
    shortName: 'RN',
    group: 'Neuromodulatory Hubs',
    position: [-0.18, -0.82, -0.78],
    vulnerability: 1.12,
    baseline: { ACh: 72, DA: 74, NE: 78, HT: 95, EI: 48 },
    role: 'Serotonergic brainstem hub regulating mood & inhibitory tone.',
  },

  // Medial Temporal & DMN
  {
    id: 'EC',
    name: 'Entorhinal Cortex',
    shortName: 'EC',
    group: 'Medial Temporal & DMN',
    position: [0.92, -0.48, 0.08],
    vulnerability: 1.34,
    baseline: { ACh: 84, DA: 76, NE: 80, HT: 78, EI: 51 },
    role: 'Memory gateway vulnerable to early tau and noradrenergic drift.',
  },
  {
    id: 'HPC',
    name: 'Hippocampus',
    shortName: 'HPC',
    group: 'Medial Temporal & DMN',
    position: [1.06, -0.18, -0.48],
    vulnerability: 1.42,
    baseline: { ACh: 88, DA: 75, NE: 80, HT: 80, EI: 52 },
    role: 'High-metabolism episodic consolidation hub susceptible to excitotoxicity.',
  },
  {
    id: 'AMY',
    name: 'Amygdala',
    shortName: 'AMY',
    group: 'Medial Temporal & DMN',
    position: [-0.84, -0.34, 0.24],
    vulnerability: 1.08,
    baseline: { ACh: 78, DA: 80, NE: 84, HT: 82, EI: 52 },
    role: 'Affective salience node tightly coupled with brainstem neuromodulators.',
  },
  {
    id: 'PCC',
    name: 'Posterior Cingulate / Precuneus',
    shortName: 'PCC',
    group: 'Medial Temporal & DMN',
    position: [0.22, 0.82, -1.04],
    vulnerability: 1.38,
    baseline: { ACh: 85, DA: 78, NE: 82, HT: 82, EI: 50 },
    role: 'Core Default Mode Network connector with peak metabolic load.',
  },

  // Basal Ganglia & Sensorimotor
  {
    id: 'STR',
    name: 'Striatum',
    shortName: 'STR',
    group: 'Basal Ganglia & Sensorimotor',
    position: [-0.82, 0.22, 0.46],
    vulnerability: 1.18,
    baseline: { ACh: 82, DA: 90, NE: 74, HT: 76, EI: 49 },
    role: 'Action-selection hub receiving dense nigrostriatal dopamine input.',
  },
  {
    id: 'THAL',
    name: 'Thalamus',
    shortName: 'THAL',
    group: 'Basal Ganglia & Sensorimotor',
    position: [0.38, 0.16, -0.22],
    vulnerability: 1.04,
    baseline: { ACh: 80, DA: 80, NE: 80, HT: 80, EI: 50 },
    role: 'Central sensory-motor relay and cortical synchronization pacemaker.',
  },
  {
    id: 'M1',
    name: 'Primary Motor Cortex',
    shortName: 'M1',
    group: 'Basal Ganglia & Sensorimotor',
    position: [-1.14, 1.24, 0.06],
    vulnerability: 1.36,
    baseline: { ACh: 78, DA: 80, NE: 78, HT: 78, EI: 51 },
    role: 'High-demand corticospinal output strip prone to glutamate overload.',
  },
  {
    id: 'CB',
    name: 'Cerebellum',
    shortName: 'CB',
    group: 'Basal Ganglia & Sensorimotor',
    position: [0.8, -1.02, -1.36],
    vulnerability: 0.86,
    baseline: { ACh: 74, DA: 72, NE: 76, HT: 76, EI: 47 },
    role: 'Predictive motor timing hub with elevated inhibitory GABA buffer.',
  },

  // Executive & Salience
  {
    id: 'dlPFC',
    name: 'Dorsolateral Prefrontal Cortex',
    shortName: 'dlPFC',
    group: 'Executive & Salience',
    position: [1.06, 0.86, 1.46],
    vulnerability: 1.22,
    baseline: { ACh: 84, DA: 86, NE: 86, HT: 84, EI: 50 },
    role: 'Executive control node sensitive to serotonergic & E/I balance.',
  },
  {
    id: 'INS',
    name: 'Anterior Insula / ACC',
    shortName: 'INS',
    group: 'Executive & Salience',
    position: [-0.94, 0.42, 0.96],
    vulnerability: 1.2,
    baseline: { ACh: 80, DA: 80, NE: 84, HT: 86, EI: 51 },
    role: 'Salience network anchor switching between internal and task states.',
  },
];

export const NODE_MAP: Record<NodeId, BrainNodeDef> = BRAIN_NODES.reduce(
  (acc, node) => {
    acc[node.id] = node;
    return acc;
  },
  {} as Record<NodeId, BrainNodeDef>
);

export const DIRECTED_TRACTS: TractDef[] = [
  // LC -> EC -> HPC -> PCC cascade
  { from: 'LC', to: 'EC', weight: 0.86, pathway: 'Noradrenergic LC–EC' },
  { from: 'LC', to: 'HPC', weight: 0.78, pathway: 'Noradrenergic LC–HPC' },
  { from: 'LC', to: 'dlPFC', weight: 0.64, pathway: 'Coeruleo-cortical' },
  { from: 'LC', to: 'PCC', weight: 0.58, pathway: 'Arousal–DMN' },
  { from: 'LC', to: 'AMY', weight: 0.62, pathway: 'LC–Amygdala' },

  // Basal forebrain cholinergic projections
  { from: 'BF', to: 'EC', weight: 0.82, pathway: 'Cholinergic BF–EC' },
  { from: 'BF', to: 'HPC', weight: 0.84, pathway: 'Septo-hippocampal' },
  { from: 'BF', to: 'PCC', weight: 0.62, pathway: 'Cholinergic–DMN' },
  { from: 'BF', to: 'dlPFC', weight: 0.56, pathway: 'Cholinergic–PFC' },

  // Raphe serotonergic projections
  { from: 'RN', to: 'dlPFC', weight: 0.68, pathway: 'Serotonergic RN–PFC' },
  { from: 'RN', to: 'INS', weight: 0.74, pathway: 'Serotonergic RN–Salience' },
  { from: 'RN', to: 'AMY', weight: 0.66, pathway: 'Serotonergic RN–AMY' },
  { from: 'RN', to: 'STR', weight: 0.52, pathway: 'Raphe-striatal' },
  { from: 'RN', to: 'HPC', weight: 0.48, pathway: 'Raphe-hippocampal' },

  // Nigrostriatal dopaminergic loop: SNc -> STR -> THAL -> M1
  { from: 'SNc', to: 'STR', weight: 0.92, pathway: 'Nigrostriatal' },
  { from: 'SNc', to: 'dlPFC', weight: 0.48, pathway: 'Mesocortical' },
  { from: 'SNc', to: 'AMY', weight: 0.44, pathway: 'Mesolimbic' },

  // Medial temporal & DMN
  { from: 'EC', to: 'HPC', weight: 0.91, pathway: 'Perforant path' },
  { from: 'HPC', to: 'PCC', weight: 0.85, pathway: 'Hippocampal–DMN' },
  { from: 'HPC', to: 'AMY', weight: 0.58, pathway: 'Limbic feedback' },
  { from: 'HPC', to: 'dlPFC', weight: 0.52, pathway: 'Hippocampo-prefrontal' },
  { from: 'AMY', to: 'INS', weight: 0.7, pathway: 'Salience–Limbic' },
  { from: 'AMY', to: 'HPC', weight: 0.54, pathway: 'Amygdalo-hippocampal' },
  { from: 'AMY', to: 'EC', weight: 0.48, pathway: 'Limbic relay' },
  { from: 'PCC', to: 'dlPFC', weight: 0.66, pathway: 'Cingulum bundle' },
  { from: 'PCC', to: 'EC', weight: 0.48, pathway: 'DMN return' },
  { from: 'PCC', to: 'THAL', weight: 0.44, pathway: 'Cortico-thalamic' },

  // Basal ganglia & sensorimotor loop
  { from: 'STR', to: 'THAL', weight: 0.86, pathway: 'Striato-thalamic' },
  { from: 'THAL', to: 'M1', weight: 0.88, pathway: 'Thalamo-motor' },
  { from: 'THAL', to: 'dlPFC', weight: 0.6, pathway: 'Thalamo-frontal' },
  { from: 'THAL', to: 'INS', weight: 0.54, pathway: 'Thalamo-insular' },
  { from: 'M1', to: 'CB', weight: 0.72, pathway: 'Cortico-pontocerebellar' },
  { from: 'M1', to: 'STR', weight: 0.5, pathway: 'Cortico-striatal' },
  { from: 'CB', to: 'THAL', weight: 0.74, pathway: 'Cerebello-thalamic' },
  { from: 'CB', to: 'M1', weight: 0.56, pathway: 'Motor timing loop' },

  // Executive & salience reciprocal loop: INS <-> dlPFC
  { from: 'INS', to: 'dlPFC', weight: 0.84, pathway: 'Salience–Executive' },
  { from: 'dlPFC', to: 'INS', weight: 0.8, pathway: 'Executive–Salience' },
  { from: 'dlPFC', to: 'STR', weight: 0.58, pathway: 'Fronto-striatal' },
  { from: 'dlPFC', to: 'PCC', weight: 0.52, pathway: 'Executive–DMN' },
  { from: 'dlPFC', to: 'M1', weight: 0.5, pathway: 'Premotor drive' },
];

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: 'healthy',
    name: 'Healthy Baseline',
    description: 'Balanced neuromodulatory tone and E/I homeostasis across all 14 nodes.',
    perturbations: { ACh: 0, DA: 0, NE: 0, HT: 0, EI: 0 },
    focalStress: {},
    alpha: 0.24,
  },
  {
    id: 'ad_drift',
    name: 'Early Cholinergic / LC Drift',
    description: 'Noradrenergic & cholinergic decline propagating along LC → EC → HPC → PCC.',
    perturbations: { ACh: -14, DA: -2, NE: -16, HT: -3, EI: 5 },
    focalStress: { LC: 0.56, BF: 0.44, EC: 0.34, HPC: 0.2 },
    alpha: 0.34,
  },
  {
    id: 'pd_drift',
    name: 'Dopaminergic Drift',
    description: 'Substantia nigra dopamine depletion with mild raphe serotonergic decline.',
    perturbations: { ACh: -3, DA: -20, NE: -4, HT: -10, EI: 4 },
    focalStress: { SNc: 0.62, STR: 0.32, RN: 0.2 },
    alpha: 0.32,
  },
  {
    id: 'als_excite',
    name: 'Motor Excitotoxicity',
    description: 'Elevated glutamate/GABA E/I drive stressing the thalamo-motor loop.',
    perturbations: { ACh: -3, DA: -2, NE: -2, HT: -2, EI: 16 },
    focalStress: { M1: 0.64, THAL: 0.28, CB: 0.1 },
    alpha: 0.35,
  },
  {
    id: 'ftd_drift',
    name: 'Frontotemporal Drift',
    description: 'Serotonergic drop and E/I instability in the INS ↔ dlPFC salience-executive loop.',
    perturbations: { ACh: -4, DA: -5, NE: -4, HT: -18, EI: 9 },
    focalStress: { dlPFC: 0.52, INS: 0.56, RN: 0.28 },
    alpha: 0.33,
  },
];

export const NEUROTRANSMITTER_META: Record<
  keyof NeurotransmitterProfile,
  { label: string; symbol: string; unit: string; color: string; hint: string }
> = {
  ACh: {
    label: 'Acetylcholine',
    symbol: 'ACh',
    unit: '%',
    color: '#22d3ee',
    hint: 'Memory & cortical attention tone',
  },
  DA: {
    label: 'Dopamine',
    symbol: 'DA',
    unit: '%',
    color: '#38bdf8',
    hint: 'Motor gating & reward salience',
  },
  NE: {
    label: 'Norepinephrine',
    symbol: 'NE',
    unit: '%',
    color: '#67e8f9',
    hint: 'Arousal & neurovascular buffer',
  },
  HT: {
    label: 'Serotonin',
    symbol: '5-HT',
    unit: '%',
    color: '#818cf8',
    hint: 'Executive inhibition & mood balance',
  },
  EI: {
    label: 'Glutamate/GABA E/I',
    symbol: 'E/I',
    unit: '%',
    color: '#f59e0b',
    hint: '50% balanced · >65% excitotoxic',
  },
};
