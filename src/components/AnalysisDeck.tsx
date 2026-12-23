import { Activity, AlertTriangle, Loader2, Sparkles } from 'lucide-react';
import {
  BRAIN_NODES,
  NEUROTRANSMITTER_META,
  NODE_MAP,
  SCENARIO_PRESETS,
} from '../sim/connectome';
import type {
  NeurotransmitterKey,
  NeurotransmitterProfile,
  NodeId,
  ScenarioId,
  SimulationResult,
  SimulationStep,
  TrajectoryBrief,
  TumorConfig,
} from '../sim/types';
import { NodeSparkline } from './NodeSparkline';

interface AnalysisDeckProps {
  scenarioId: ScenarioId;
  perturbations: NeurotransmitterProfile;
  alpha: number;
  onSelectPreset: (id: Exclude<ScenarioId, 'custom'>) => void;
  onPerturbationChange: (key: NeurotransmitterKey, value: number) => void;
  onAlphaChange: (value: number) => void;
  selectedNodeId: NodeId;
  onSelectNode: (id: NodeId) => void;
  simulation: SimulationResult;
  currentStep: SimulationStep;
  tumorConfig: TumorConfig;
  onTumorConfigChange: (next: TumorConfig) => void;
  onAnalyze: () => void;
  isAnalyzing: boolean;
  analysisError: string | null;
  brief: TrajectoryBrief | null;
}

const NT_KEYS: NeurotransmitterKey[] = ['ACh', 'DA', 'NE', 'HT', 'EI'];

export function AnalysisDeck({
  scenarioId,
  perturbations,
  alpha,
  onSelectPreset,
  onPerturbationChange,
  onAlphaChange,
  selectedNodeId,
  onSelectNode,
  simulation,
  currentStep,
  tumorConfig,
  onTumorConfigChange,
  onAnalyze,
  isAnalyzing,
  analysisError,
  brief,
}: AnalysisDeckProps) {
  const nodeMeta = NODE_MAP[selectedNodeId];
  const nodeSnap = currentStep.nodes[selectedNodeId];
  const band = simulation.uncertainty[selectedNodeId];
  const activePreset = SCENARIO_PRESETS.find((p) => p.id === scenarioId);

  const stateGlyph =
    nodeSnap.state === 'degenerating'
      ? '◆'
      : nodeSnap.state === 'compensating'
      ? '▲'
      : '■';
  const stateLabel =
    nodeSnap.state === 'degenerating'
      ? 'Degenerating'
      : nodeSnap.state === 'compensating'
      ? 'Compensating'
      : 'Homeostatic';
  const stateTextColor =
    nodeSnap.state === 'degenerating'
      ? 'text-[#f43f5e]'
      : nodeSnap.state === 'compensating'
      ? 'text-[#f59e0b]'
      : 'text-[#22d3ee]';

  const tumorState = currentStep.tumor;

  return (
    <aside
      aria-label="Unified Control and Analysis Deck"
      className="nd-scroll h-auto lg:h-full w-full lg:w-[38%] lg:max-w-[540px] lg:min-w-[390px] lg:overflow-y-auto border-t lg:border-t-0 lg:border-l border-slate-800/90 bg-[#0d121d]"
    >
      <div className="divide-y divide-slate-800/80">
        {/* 1. Scenario Presets & Perturbations */}
        <section className="px-4 py-3.5 space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-100 whitespace-nowrap">
              Scenario & Perturbation
            </h2>
            <span className="font-mono text-[10px] text-slate-400 truncate">
              {scenarioId === 'custom' ? 'Custom' : activePreset?.name}
            </span>
          </div>

          <div
            role="group"
            aria-label="Scenario presets"
            className="grid grid-cols-2 gap-1.5 sm:grid-cols-3"
          >
            {SCENARIO_PRESETS.map((preset) => {
              const active = scenarioId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectPreset(preset.id)}
                  className={`rounded-md border px-2 py-1.5 text-left text-[11px] font-medium leading-tight transition-colors focus-visible:outline-2 focus-visible:outline-cyan-400 ${
                    active
                      ? 'border-cyan-400/60 bg-cyan-500/12 text-cyan-200'
                      : 'border-slate-800 bg-[#121927] text-slate-300 hover:border-slate-600 hover:text-slate-100'
                  }`}
                >
                  {preset.name}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => onPerturbationChange('EI', perturbations.EI)}
              className={`rounded-md border px-2 py-1.5 text-left text-[11px] font-medium leading-tight transition-colors focus-visible:outline-2 focus-visible:outline-cyan-400 ${
                scenarioId === 'custom'
                  ? 'border-amber-400/60 bg-amber-500/12 text-amber-200'
                  : 'border-slate-800 bg-[#121927] text-slate-400 hover:border-slate-600 hover:text-slate-200'
              }`}
            >
              Custom Perturbation
            </button>
          </div>

          <p className="text-xs leading-relaxed text-slate-400">
            {scenarioId === 'custom'
              ? 'Manual global neurotransmitter offsets applied across the 14-node connectome.'
              : activePreset?.description}
          </p>

          {/* Compact perturbation sliders */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 pt-1">
            {NT_KEYS.map((key) => {
              const meta = NEUROTRANSMITTER_META[key];
              const val = perturbations[key];
              const min = key === 'EI' ? -25 : -45;
              const max = key === 'EI' ? 40 : 15;
              const thumb = key === 'EI' && val > 10 ? '#f43f5e' : meta.color;
              return (
                <div key={key} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <label htmlFor={`slider-${key}`} className="text-slate-300 truncate">
                      {meta.symbol} drift
                    </label>
                    <span className="font-mono text-slate-300 tabular-nums">
                      {val > 0 ? `+${val}` : val}%
                    </span>
                  </div>
                  <input
                    id={`slider-${key}`}
                    type="range"
                    min={min}
                    max={max}
                    step={1}
                    value={val}
                    onChange={(e) => onPerturbationChange(key, Number(e.target.value))}
                    className="nd-slider"
                    style={{ ['--nd-thumb' as string]: thumb }}
                  />
                </div>
              );
            })}

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="slider-alpha" className="text-slate-300 truncate">
                  Tract coupling (α)
                </label>
                <span className="font-mono text-slate-300 tabular-nums">
                  {alpha.toFixed(2)}
                </span>
              </div>
              <input
                id="slider-alpha"
                type="range"
                min={0.1}
                max={0.65}
                step={0.01}
                value={alpha}
                onChange={(e) => onAlphaChange(Number(e.target.value))}
                className="nd-slider"
                style={{ ['--nd-thumb' as string]: '#38bdf8' }}
              />
            </div>
          </div>
        </section>

        {/* 2. Disease Susceptibility & Onset Site Predictor */}
        <section className="px-5 py-4 space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-100">
              Disease Susceptibility & Onset
            </h2>
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              Year {currentStep.year.toFixed(1)}
            </span>
          </div>

          {/* Primary Predicted Onset readout */}
          <div className="flex items-baseline justify-between gap-3 rounded-md bg-[#121a2a] px-3.5 py-2.5 border border-slate-800/80">
            <div>
              <span className="block text-[11px] text-slate-400">
                Predicted primary onset
              </span>
              <span className="mt-0.5 block text-sm font-semibold text-slate-100">
                {currentStep.predictedOnset.onsetRegion}{' '}
                <span className="font-normal text-slate-400">
                  · {currentStep.predictedOnset.name}
                </span>
              </span>
            </div>
            <span
              className={`font-mono text-xl font-semibold tabular-nums ${
                currentStep.predictedOnset.score >= 55
                  ? 'text-[#f43f5e]'
                  : currentStep.predictedOnset.score >= 30
                  ? 'text-[#f59e0b]'
                  : 'text-[#22d3ee]'
              }`}
            >
              {currentStep.predictedOnset.score}%
            </span>
          </div>

          {/* 4-disease live probability bars */}
          <div className="space-y-2.5 pt-0.5">
            {currentStep.diseases.map((d) => {
              const isTop = d.id === currentStep.predictedOnset.id;
              const barColor =
                d.score >= 55
                  ? 'bg-[#f43f5e]'
                  : d.score >= 30
                  ? 'bg-[#f59e0b]'
                  : 'bg-[#22d3ee]';
              return (
                <div key={d.id} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className={isTop ? 'font-medium text-slate-100' : 'text-slate-300'}>
                      {d.name}{' '}
                      <span className="font-mono text-[10px] text-slate-500">
                        ({d.onsetRegion})
                      </span>
                    </span>
                    <span className="font-mono text-xs text-slate-200 tabular-nums">
                      {d.score}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90">
                    <div
                      className={`h-full rounded-full transition-all duration-200 ${barColor}`}
                      style={{ width: `${d.score}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 3. Selected Node Inspector & Monte Carlo Sparkline */}
        <section className="px-4 py-3.5 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-100 whitespace-nowrap">
                Node Telemetry
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                {nodeMeta.group} · Vulnerability {nodeMeta.vulnerability.toFixed(2)}×
              </p>
            </div>
            <label htmlFor="node-select" className="sr-only">
              Select anatomical brain node
            </label>
            <select
              id="node-select"
              value={selectedNodeId}
              onChange={(e) => onSelectNode(e.target.value as NodeId)}
              className="rounded-md border border-slate-700 bg-[#121a2a] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus-visible:outline-2 focus-visible:outline-cyan-400 sm:max-w-[215px]"
            >
              {BRAIN_NODES.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.id} — {n.name}
                </option>
              ))}
            </select>
          </div>

          {/* Core state metrics row */}
          <div className="grid grid-cols-3 gap-2 border-y border-slate-800/80 py-2.5 font-mono tabular-nums">
            <div>
              <span className="block text-[10px] font-sans text-slate-400">
                Functional output
              </span>
              <span className="text-base font-semibold text-slate-100">
                {nodeSnap.functionalOutput.toFixed(1)}%
              </span>
            </div>
            <div>
              <span className="block text-[10px] font-sans text-slate-400">
                Comp. load
              </span>
              <span className="text-base font-semibold text-[#f59e0b]">
                {nodeSnap.compensatoryLoad.toFixed(1)}%
              </span>
            </div>
            <div>
              <span className="block text-[10px] font-sans text-slate-400">
                State
              </span>
              <span className={`text-xs font-medium ${stateTextColor}`}>
                {stateGlyph} {stateLabel}
              </span>
            </div>
          </div>

          {/* 5 Neurotransmitter longitudinal level bars */}
          <div className="space-y-2">
            {NT_KEYS.map((key) => {
              const meta = NEUROTRANSMITTER_META[key];
              const value = nodeSnap.nt[key];
              const isExcitotoxic = key === 'EI' && value >= 65;
              const barColor =
                key === 'EI'
                  ? value >= 65
                    ? 'bg-[#f43f5e]'
                    : value >= 57
                    ? 'bg-[#f59e0b]'
                    : 'bg-[#22d3ee]'
                  : value < 55
                  ? 'bg-[#f43f5e]'
                  : value < 70
                  ? 'bg-[#f59e0b]'
                  : 'bg-[#22d3ee]';
              return (
                <div key={key} className="grid grid-cols-[128px_1fr_44px] items-center gap-2.5 text-[11px]">
                  <span className="text-slate-300 truncate" title={meta.hint}>
                    {meta.label}
                  </span>
                  <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all duration-150 ${barColor}`}
                      style={{ width: `${Math.min(100, Math.max(2, value))}%` }}
                    />
                    {key === 'EI' && (
                      <span
                        title="65% excitotoxic threshold"
                        className="absolute top-0 bottom-0 w-px bg-rose-400/80"
                        style={{ left: '65%' }}
                      />
                    )}
                  </div>
                  <span
                    className={`text-right font-mono tabular-nums ${
                      isExcitotoxic ? 'font-semibold text-[#f43f5e]' : 'text-slate-200'
                    }`}
                  >
                    {value.toFixed(0)}%
                  </span>
                </div>
              );
            })}
          </div>

          {/* 10-year Monte Carlo sparkline */}
          <div className="pt-1">
            <NodeSparkline
              nodeId={selectedNodeId}
              steps={simulation.steps}
              band={band}
              currentYear={currentStep.year}
            />
          </div>
        </section>

        {/* 4. Activity-Driven Tumor Expansion Engine */}
        <section className="px-5 py-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Tumor Expansion Engine
              </h2>
              <p className="text-[11px] text-slate-400">
                Invasion driven by neighbor E/I & metabolic activity
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={tumorConfig.enabled}
              aria-label="Toggle Tumor Mode"
              onClick={() =>
                onTumorConfigChange({
                  ...tumorConfig,
                  enabled: !tumorConfig.enabled,
                })
              }
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-fuchsia-400 ${
                tumorConfig.enabled
                  ? 'border-fuchsia-400/70 bg-fuchsia-600/80'
                  : 'border-slate-700 bg-slate-800'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  tumorConfig.enabled ? 'translate-x-5' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {tumorConfig.enabled && (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <label htmlFor="tumor-seed" className="block text-[11px] text-slate-400">
                    Seed node
                  </label>
                  <select
                    id="tumor-seed"
                    value={tumorConfig.seedNode}
                    onChange={(e) => {
                      const nextSeed = e.target.value as NodeId;
                      onTumorConfigChange({ ...tumorConfig, seedNode: nextSeed });
                      onSelectNode(nextSeed);
                    }}
                    className="w-full rounded-md border border-slate-700 bg-[#121a2a] px-2 py-1.5 font-mono text-xs text-fuchsia-200 focus-visible:outline-2 focus-visible:outline-fuchsia-400"
                  >
                    {BRAIN_NODES.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.id}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <label htmlFor="tumor-mass" className="text-slate-400">
                      Initial mass
                    </label>
                    <span className="font-mono text-fuchsia-300 tabular-nums">
                      {tumorConfig.mass}
                    </span>
                  </div>
                  <input
                    id="tumor-mass"
                    type="range"
                    min={1}
                    max={10}
                    step={0.5}
                    value={tumorConfig.mass}
                    onChange={(e) =>
                      onTumorConfigChange({
                        ...tumorConfig,
                        mass: Number(e.target.value),
                      })
                    }
                    className="nd-slider"
                    style={{ ['--nd-thumb' as string]: '#d946ef' }}
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <label htmlFor="tumor-aggr" className="text-slate-400">
                      Aggressiveness
                    </label>
                    <span className="font-mono text-rose-300 tabular-nums">
                      {tumorConfig.aggressiveness.toFixed(2)}
                    </span>
                  </div>
                  <input
                    id="tumor-aggr"
                    type="range"
                    min={0.2}
                    max={1}
                    step={0.05}
                    value={tumorConfig.aggressiveness}
                    onChange={(e) =>
                      onTumorConfigChange({
                        ...tumorConfig,
                        aggressiveness: Number(e.target.value),
                      })
                    }
                    className="nd-slider"
                    style={{ ['--nd-thumb' as string]: '#e11d48' }}
                  />
                </div>
              </div>

              {tumorState && tumorState.primaryVector && (
                <div className="space-y-2 rounded-md border border-fuchsia-500/30 bg-[#1a1122] px-3.5 py-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[11px] font-medium text-fuchsia-300">
                      Predicted Expansion Direction
                    </span>
                    <span className="font-mono text-[11px] text-slate-300 tabular-nums">
                      Mass {tumorState.effectiveMass}
                    </span>
                  </div>
                  <p className="text-xs leading-snug text-slate-100">
                    Primary Vector:{' '}
                    <span className="font-mono font-semibold text-fuchsia-200">
                      {tumorState.primaryVector.from} → {tumorState.primaryVector.to}
                    </span>{' '}
                    —{' '}
                    <span className="font-mono tabular-nums text-rose-300">
                      {tumorState.primaryVector.probability}%
                    </span>{' '}
                    invasion probability {tumorState.primaryVector.driverReason}.
                  </p>

                  <div className="space-y-1.5 border-t border-fuchsia-500/20 pt-2">
                    {tumorState.vectors.slice(0, 3).map((v) => (
                      <div
                        key={`${v.from}-${v.to}`}
                        className="flex items-center justify-between text-[11px] font-mono tabular-nums"
                      >
                        <span className="text-slate-300">
                          {v.from} → {v.to}
                        </span>
                        <span className="text-slate-400">
                          E/I {v.eiDrive}% · Met {v.metabolicDrive}%
                        </span>
                        <span className="font-medium text-fuchsia-300">
                          {v.probability}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 5. Built-in Gemini API Reasoning Brief */}
        <section className="px-5 py-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Trajectory Briefing
              </h2>
              <p className="text-[11px] text-slate-400">
                Mechanistic reasoning from the live connectome state
              </p>
            </div>
            <button
              type="button"
              onClick={onAnalyze}
              disabled={isAnalyzing}
              className="inline-flex items-center gap-1.5 rounded-md border border-cyan-400/50 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 transition-colors hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-cyan-400 whitespace-nowrap shrink-0"
            >
              {isAnalyzing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isAnalyzing ? 'Analyzing…' : 'Analyze Trajectory'}</span>
            </button>
          </div>

          {analysisError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-rose-500/40 bg-rose-950/35 px-3 py-2.5 text-xs text-rose-200"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{analysisError}</span>
            </div>
          )}

          {!brief && !isAnalyzing && !analysisError && (
            <div className="flex items-center gap-2 rounded-md border border-dashed border-slate-700/80 px-3 py-3 text-xs text-slate-400">
              <Activity className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
              <span>
                Run Analyze Trajectory to generate a 3-part computational neuroscience brief for the current year, onset risk, and tumor state.
              </span>
            </div>
          )}

          {brief && (
            <div className="space-y-3 rounded-md border border-slate-700/80 bg-[#121927] px-3.5 py-3 text-xs leading-relaxed">
              <div>
                <h3 className="font-semibold text-cyan-300">
                  1. Mechanistic Summary
                </h3>
                <p className="mt-1 text-slate-200">{brief.mechanisticSummary}</p>
              </div>
              <div className="border-t border-slate-800 pt-2.5">
                <h3 className="font-semibold text-amber-300">
                  2. Predicted Trajectory / Expansion
                </h3>
                <p className="mt-1 text-slate-200">{brief.predictedTrajectory}</p>
              </div>
              <div className="border-t border-slate-800 pt-2.5">
                <h3 className="font-semibold text-rose-300">
                  3. Key Uncertainty / Intervention Lever
                </h3>
                <p className="mt-1 text-slate-200">{brief.interventionLever}</p>
              </div>
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
