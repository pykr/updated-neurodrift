import { useState } from 'react';
import type { NodeId, NodeUncertaintyBand, SimulationStep } from '../sim/types';
import { YEARS } from '../sim/engine';

interface NodeSparklineProps {
  nodeId: NodeId;
  steps: SimulationStep[];
  band: NodeUncertaintyBand;
  currentYear: number;
}

export function NodeSparkline({
  nodeId,
  steps,
  band,
  currentYear,
}: NodeSparklineProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 420;
  const height = 148;
  const padL = 30;
  const padR = 12;
  const padT = 14;
  const padB = 22;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const xAt = (y: number) => padL + (y / YEARS) * plotW;
  const yAt = (val: number) => padT + ((100 - val) / 100) * plotH;

  // Build shaded Monte Carlo confidence band polygon
  const upperPts = band.high.map((v, y) => `${xAt(y).toFixed(1)},${yAt(v).toFixed(1)}`);
  const lowerPts = [...band.low]
    .reverse()
    .map((v, idx) => `${xAt(YEARS - idx).toFixed(1)},${yAt(v).toFixed(1)}`);
  const bandPath = `M ${upperPts.join(' L ')} L ${lowerPts.join(' L ')} Z`;

  // Main functional output polyline
  const outputPath = steps
    .map((s, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)},${yAt(s.nodes[nodeId].functionalOutput).toFixed(1)}`)
    .join(' ');

  // Compensatory metabolic load polyline
  const compPath = steps
    .map((s, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)},${yAt(s.nodes[nodeId].compensatoryLoad).toFixed(1)}`)
    .join(' ');

  const cursorX = xAt(currentYear);
  const activeIdx = hoverIdx ?? Math.round(currentYear);
  const activeStep = steps[Math.min(YEARS, Math.max(0, activeIdx))];
  const activeSnap = activeStep.nodes[nodeId];
  const lowVal = band.low[Math.min(YEARS, Math.max(0, activeIdx))];
  const highVal = band.high[Math.min(YEARS, Math.max(0, activeIdx))];

  const lineColor =
    activeSnap.state === 'degenerating'
      ? '#f43f5e'
      : activeSnap.state === 'compensating'
      ? '#f59e0b'
      : '#22d3ee';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-slate-400">
          10-year projection · 15-run Monte Carlo band
        </span>
        <span className="font-mono text-slate-300 tabular-nums">
          Y{activeIdx}: {activeSnap.functionalOutput.toFixed(0)}%{' '}
          <span className="text-slate-500">
            [{lowVal.toFixed(0)}–{highVal.toFixed(0)}]
          </span>
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label={`10-year functional output and compensatory load projection for ${nodeId} with Monte Carlo confidence band`}
        onMouseLeave={() => setHoverIdx(null)}
      >
        {/* Horizontal grid lines */}
        {[0, 25, 50, 75, 100].map((v) => {
          const gy = yAt(v);
          return (
            <g key={v}>
              <line
                x1={padL}
                y1={gy}
                x2={width - padR}
                y2={gy}
                stroke={v === 60 ? 'rgba(244,63,94,0.28)' : 'rgba(148,163,184,0.12)'}
                strokeWidth="1"
              />
              <text
                x={padL - 6}
                y={gy + 3}
                textAnchor="end"
                className="fill-slate-500 font-mono text-[9px]"
              >
                {v}
              </text>
            </g>
          );
        })}

        {/* Tipping-point reference (~60% stress threshold marker) */}
        <line
          x1={padL}
          y1={yAt(60)}
          x2={width - padR}
          y2={yAt(60)}
          stroke="rgba(244,63,94,0.38)"
          strokeWidth="1"
          strokeDasharray="3 3"
        />

        {/* Widening Monte Carlo confidence band */}
        <path d={bandPath} fill="rgba(34, 211, 238, 0.14)" />

        {/* Compensatory load dashed curve */}
        <path
          d={compPath}
          fill="none"
          stroke="#f59e0b"
          strokeWidth="1.4"
          strokeDasharray="4 3"
          opacity="0.88"
        />

        {/* Functional output solid curve */}
        <path
          d={outputPath}
          fill="none"
          stroke={lineColor}
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Active Year vertical hairline */}
        <line
          x1={cursorX}
          y1={padT}
          x2={cursorX}
          y2={height - padB}
          stroke="rgba(226, 232, 240, 0.55)"
          strokeWidth="1"
        />

        {/* Data point dot on active index */}
        <circle
          cx={xAt(activeIdx)}
          cy={yAt(activeSnap.functionalOutput)}
          r={3.5}
          fill={lineColor}
          stroke="#0b0f17"
          strokeWidth="1.5"
        />

        {/* X axis year ticks */}
        {[0, 2, 4, 6, 8, 10].map((yr) => (
          <text
            key={yr}
            x={xAt(yr)}
            y={height - 6}
            textAnchor="middle"
            className="fill-slate-500 font-mono text-[9px]"
          >
            Y{yr}
          </text>
        ))}

        {/* Invisible interactive hover zones per year */}
        {steps.map((_, yr) => {
          const sliceW = plotW / YEARS;
          return (
            <rect
              key={yr}
              x={xAt(yr) - sliceW / 2}
              y={padT}
              width={sliceW}
              height={plotH}
              fill="transparent"
              onMouseEnter={() => setHoverIdx(yr)}
              style={{ cursor: 'crosshair' }}
            />
          );
        })}
      </svg>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] font-mono text-slate-400">
        <span className="text-slate-300">— Functional output</span>
        <span className="text-[#f59e0b]">-- Compensatory load</span>
        <span className="text-[#22d3ee]">░ 90% CI band</span>
        <span className="text-[#f43f5e]/80">·· 60% tipping mark</span>
      </div>
    </div>
  );
}
