import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BRAIN_NODES, NODE_MAP, SCENARIO_PRESETS } from './sim/connectome';
import { interpolateStep, runSimulation, YEARS } from './sim/engine';
import type {
  NeurotransmitterKey,
  NeurotransmitterProfile,
  NodeId,
  ScenarioId,
  TrajectoryAnalysisPayload,
  TrajectoryBrief,
  TumorConfig,
} from './sim/types';
import { BrainViewport } from './components/BrainViewport';
import { AnalysisDeck } from './components/AnalysisDeck';

const INITIAL_PRESET = SCENARIO_PRESETS[1]; // Early Cholinergic / LC Drift — visually compelling on first paint

export default function App() {
  const [scenarioId, setScenarioId] = useState<ScenarioId>(INITIAL_PRESET.id);
  const [perturbations, setPerturbations] = useState<NeurotransmitterProfile>({
    ...INITIAL_PRESET.perturbations,
  });
  const [alpha, setAlpha] = useState<number>(INITIAL_PRESET.alpha);
  const [selectedNodeId, setSelectedNodeId] = useState<NodeId>('HPC');
  const [year, setYear] = useState<number>(2.0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const [tumorConfig, setTumorConfig] = useState<TumorConfig>({
    enabled: false,
    seedNode: 'HPC',
    mass: 4.5,
    aggressiveness: 0.65,
  });

  const [brief, setBrief] = useState<TrajectoryBrief | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const simulation = useMemo(
    () => runSimulation(scenarioId, perturbations, alpha, tumorConfig),
    [scenarioId, perturbations, alpha, tumorConfig]
  );

  const currentStep = useMemo(
    () => interpolateStep(simulation, year),
    [simulation, year]
  );

  // Playback timer driving smooth longitudinal timeline scrubbing from Year 0 -> 10
  const lastTickRef = useRef<number>(0);
  useEffect(() => {
    if (!isPlaying) return;
    lastTickRef.current = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.25, (now - lastTickRef.current) / 1000);
      lastTickRef.current = now;
      setYear((prev) => {
        const next = prev + dt * 0.9;
        if (next >= YEARS) {
          setIsPlaying(false);
          return YEARS;
        }
        return Number(next.toFixed(2));
      });
    }, 90);
    return () => window.clearInterval(timer);
  }, [isPlaying]);

  const handleSelectPreset = useCallback((id: Exclude<ScenarioId, 'custom'>) => {
    const preset = SCENARIO_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setScenarioId(id);
    setPerturbations({ ...preset.perturbations });
    setAlpha(preset.alpha);
    setBrief(null);
    setAnalysisError(null);
  }, []);

  const handlePerturbationChange = useCallback(
    (key: NeurotransmitterKey, value: number) => {
      setScenarioId('custom');
      setPerturbations((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const handleAlphaChange = useCallback((value: number) => {
    setAlpha(value);
  }, []);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      if (!prev && year >= YEARS) {
        setYear(0);
      }
      return !prev;
    });
  }, [year]);

  const handleAnalyze = useCallback(async () => {
    setIsAnalyzing(true);
    setAnalysisError(null);

    const topDestabilized = [...BRAIN_NODES]
      .map((n) => currentStep.nodes[n.id])
      .sort((a, b) => b.stress - a.stress)
      .slice(0, 5)
      .map((s) => ({
        id: s.id,
        name: NODE_MAP[s.id].name,
        state: s.state,
        stress: s.stress,
        compensatoryLoad: s.compensatoryLoad,
        functionalOutput: s.functionalOutput,
        ACh: s.nt.ACh,
        DA: s.nt.DA,
        NE: s.nt.NE,
        HT: s.nt.HT,
        EI: s.nt.EI,
      }));

    const scenarioName =
      scenarioId === 'custom'
        ? 'Custom Perturbation'
        : SCENARIO_PRESETS.find((p) => p.id === scenarioId)?.name ?? scenarioId;

    const payload: TrajectoryAnalysisPayload = {
      year: currentStep.year,
      scenario: scenarioName,
      globalHomeostasis: currentStep.globalHomeostasis,
      predictedOnset: {
        disease: currentStep.predictedOnset.name,
        score: currentStep.predictedOnset.score,
        onsetRegion: currentStep.predictedOnset.onsetRegion,
      },
      susceptibility: currentStep.diseases.map((d) => ({
        disease: d.name,
        score: d.score,
        onsetRegion: d.onsetRegion,
      })),
      topDestabilizedNodes: topDestabilized,
      tumor:
        tumorConfig.enabled && currentStep.tumor
          ? {
              enabled: true,
              seedNode: tumorConfig.seedNode,
              mass: tumorConfig.mass,
              aggressiveness: tumorConfig.aggressiveness,
              effectiveMass: currentStep.tumor.effectiveMass,
              topVectors: currentStep.tumor.vectors.slice(0, 3).map((v) => ({
                from: v.from,
                to: v.to,
                probability: v.probability,
                eiDrive: v.eiDrive,
                driverReason: v.driverReason,
              })),
            }
          : null,
    };

    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setAnalysisError(
          typeof data?.error === 'string'
            ? data.error
            : 'Unable to generate the trajectory briefing right now.'
        );
        return;
      }
      setBrief(data as TrajectoryBrief);
    } catch {
      setAnalysisError('Network error while contacting the analysis service.');
    } finally {
      setIsAnalyzing(false);
    }
  }, [currentStep, scenarioId, tumorConfig]);

  return (
    <main className="flex min-h-screen lg:h-screen w-screen flex-col overflow-x-hidden lg:overflow-hidden bg-[#0b0f17] text-slate-100 lg:flex-row">
      <BrainViewport
        currentStep={currentStep}
        selectedNodeId={selectedNodeId}
        onSelectNode={setSelectedNodeId}
        year={year}
        isPlaying={isPlaying}
        onYearChange={(y) => {
          setIsPlaying(false);
          setYear(y);
        }}
        onTogglePlay={handleTogglePlay}
        tumorEnabled={tumorConfig.enabled}
        tumorSeedNode={tumorConfig.seedNode}
      />

      <AnalysisDeck
        scenarioId={scenarioId}
        perturbations={perturbations}
        alpha={alpha}
        onSelectPreset={handleSelectPreset}
        onPerturbationChange={handlePerturbationChange}
        onAlphaChange={handleAlphaChange}
        selectedNodeId={selectedNodeId}
        onSelectNode={setSelectedNodeId}
        simulation={simulation}
        currentStep={currentStep}
        tumorConfig={tumorConfig}
        onTumorConfigChange={setTumorConfig}
        onAnalyze={handleAnalyze}
        isAnalyzing={isAnalyzing}
        analysisError={analysisError}
        brief={brief}
      />
    </main>
  );
}
