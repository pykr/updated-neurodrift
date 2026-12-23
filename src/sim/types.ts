export type NodeId =
  | 'LC'
  | 'BF'
  | 'SNc'
  | 'RN'
  | 'EC'
  | 'HPC'
  | 'AMY'
  | 'PCC'
  | 'STR'
  | 'THAL'
  | 'M1'
  | 'CB'
  | 'dlPFC'
  | 'INS';

export type NodeGroup =
  | 'Neuromodulatory Hubs'
  | 'Medial Temporal & DMN'
  | 'Basal Ganglia & Sensorimotor'
  | 'Executive & Salience';

export type NeurotransmitterKey = 'ACh' | 'DA' | 'NE' | 'HT' | 'EI';

export interface NeurotransmitterProfile {
  /** Acetylcholine (0-100%, healthy ~85) */
  ACh: number;
  /** Dopamine (0-100%, healthy ~85) */
  DA: number;
  /** Norepinephrine (0-100%, healthy ~85) */
  NE: number;
  /** Serotonin / 5-HT (0-100%, healthy ~85) */
  HT: number;
  /** Glutamate/GABA E/I Ratio (0-100%, 50% = balanced, >65% = excitotoxic) */
  EI: number;
}

export interface BrainNodeDef {
  id: NodeId;
  name: string;
  shortName: string;
  group: NodeGroup;
  position: [number, number, number];
  /** Relative metabolic demand / hub vulnerability multiplier (0.7 - 1.45) */
  vulnerability: number;
  /** Baseline healthy neurochemical levels */
  baseline: NeurotransmitterProfile;
  /** Brief anatomical role shown on hover / inspection */
  role: string;
}

export interface TractDef {
  from: NodeId;
  to: NodeId;
  weight: number;
  /** Primary neurochemical pathway label */
  pathway: string;
}

export type ScenarioId =
  | 'healthy'
  | 'ad_drift'
  | 'pd_drift'
  | 'als_excite'
  | 'ftd_drift'
  | 'custom';

export interface ScenarioPreset {
  id: Exclude<ScenarioId, 'custom'>;
  name: string;
  description: string;
  /** Global perturbation sliders (-50 to +50 relative shift; EI positive = excitotoxic) */
  perturbations: NeurotransmitterProfile;
  /** Direct local node stress injectors (0-1) at year 0 */
  focalStress: Partial<Record<NodeId, number>>;
  /** Global diffusion coupling alpha */
  alpha: number;
}

export type NodeHealthState = 'homeostatic' | 'compensating' | 'degenerating';

export interface NodeSnapshot {
  id: NodeId;
  nt: NeurotransmitterProfile;
  /** Underlying biological pathology pressure (0-100) */
  stress: number;
  /** Hidden compensatory metabolic load buffering output (0-100) */
  compensatoryLoad: number;
  /** Visible functional output (0-100, nonlinear sigmoid collapse past ~60% stress) */
  functionalOutput: number;
  /** Categorical state for non-hue-only signaling */
  state: NodeHealthState;
  /** Normalized propagation intensity radiating from this node (0-1) */
  propagationDrive: number;
}

export interface NodeUncertaintyBand {
  /** Mean functional output across 15 Monte Carlo passes (Year 0..10) */
  mean: number[];
  /** Lower bound (~10th percentile / mean - 1.65*sd) */
  low: number[];
  /** Upper bound (~90th percentile / mean + 1.65*sd) */
  high: number[];
  /** Mean stress across Monte Carlo passes */
  meanStress: number[];
}

export interface DiseaseScore {
  id: 'AD' | 'PD' | 'ALS' | 'FTD';
  name: string;
  shortName: string;
  score: number;
  onsetRegion: string;
  onsetNodes: NodeId[];
  driverSummary: string;
}

export interface TumorConfig {
  enabled: boolean;
  seedNode: NodeId;
  /** Initial mass on 1-10 scale */
  mass: number;
  /** Aggressiveness multiplier (0.2 - 1.0) */
  aggressiveness: number;
}

export interface TumorVector {
  from: NodeId;
  to: NodeId;
  probability: number;
  eiDrive: number;
  metabolicDrive: number;
  tractWeight: number;
  driverReason: string;
}

export interface TumorYearState {
  seedNode: NodeId;
  effectiveMass: number;
  volumeIndex: number;
  vectors: TumorVector[];
  primaryVector: TumorVector | null;
}

export interface SimulationStep {
  year: number;
  nodes: Record<NodeId, NodeSnapshot>;
  diseases: DiseaseScore[];
  predictedOnset: DiseaseScore;
  globalHomeostasis: number;
  tumor: TumorYearState | null;
}

export interface SimulationResult {
  steps: SimulationStep[];
  /** Per-node 15-iteration Monte Carlo confidence bands for Years 0..10 */
  uncertainty: Record<NodeId, NodeUncertaintyBand>;
  scenarioId: ScenarioId;
  alpha: number;
  tumorConfig: TumorConfig;
}

export interface TrajectoryAnalysisPayload {
  year: number;
  scenario: string;
  globalHomeostasis: number;
  predictedOnset: {
    disease: string;
    score: number;
    onsetRegion: string;
  };
  susceptibility: Array<{
    disease: string;
    score: number;
    onsetRegion: string;
  }>;
  topDestabilizedNodes: Array<{
    id: string;
    name: string;
    state: string;
    stress: number;
    compensatoryLoad: number;
    functionalOutput: number;
    ACh: number;
    DA: number;
    NE: number;
    HT: number;
    EI: number;
  }>;
  tumor: {
    enabled: boolean;
    seedNode: string;
    mass: number;
    aggressiveness: number;
    effectiveMass: number;
    topVectors: Array<{
      from: string;
      to: string;
      probability: number;
      eiDrive: number;
      driverReason: string;
    }>;
  } | null;
}

export interface TrajectoryBrief {
  mechanisticSummary: string;
  predictedTrajectory: string;
  interventionLever: string;
  generatedAt: string;
  model: string;
}
