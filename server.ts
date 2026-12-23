import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isProduction = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT) || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const BRIEF_SCHEMA = {
  type: 'object',
  properties: {
    mechanisticSummary: {
      type: 'string',
      description:
        'Concise 2-3 sentence explanation of why the current neurochemical profile pushes specific nodes past their compensatory tipping point.',
    },
    predictedTrajectory: {
      type: 'string',
      description:
        'Concise 2-3 sentence forecast identifying the next downstream region vulnerable to atrophy or tumor infiltration and the tract/excitatory mechanism driving it.',
    },
    interventionLever: {
      type: 'string',
      description:
        'Concise 2-3 sentence recommendation identifying which neurotransmitter system, node, or white-matter tract, if stabilized, would most effectively slow the cascade, plus the key uncertainty.',
    },
  },
  required: ['mechanisticSummary', 'predictedTrajectory', 'interventionLever'],
};

function sanitizeSnapshot(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const year = typeof obj.year === 'number' && Number.isFinite(obj.year) ? Math.min(10, Math.max(0, obj.year)) : 0;
  const scenario = typeof obj.scenario === 'string' ? obj.scenario.slice(0, 64) : 'Unknown';
  const globalHomeostasis =
    typeof obj.globalHomeostasis === 'number' && Number.isFinite(obj.globalHomeostasis)
      ? Math.min(100, Math.max(0, obj.globalHomeostasis))
      : 0;

  const nodes = Array.isArray(obj.topDestabilizedNodes)
    ? obj.topDestabilizedNodes.slice(0, 6).map((n) => {
        const rec = (n && typeof n === 'object' ? n : {}) as Record<string, unknown>;
        return {
          id: typeof rec.id === 'string' ? rec.id.slice(0, 12) : '',
          name: typeof rec.name === 'string' ? rec.name.slice(0, 48) : '',
          state: typeof rec.state === 'string' ? rec.state.slice(0, 20) : '',
          stress: Number(rec.stress) || 0,
          compensatoryLoad: Number(rec.compensatoryLoad) || 0,
          functionalOutput: Number(rec.functionalOutput) || 0,
          ACh: Number(rec.ACh) || 0,
          DA: Number(rec.DA) || 0,
          NE: Number(rec.NE) || 0,
          HT: Number(rec.HT) || 0,
          EI: Number(rec.EI) || 0,
        };
      })
    : [];

  const susceptibility = Array.isArray(obj.susceptibility)
    ? obj.susceptibility.slice(0, 4).map((d) => {
        const rec = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>;
        return {
          disease: typeof rec.disease === 'string' ? rec.disease.slice(0, 40) : '',
          score: Number(rec.score) || 0,
          onsetRegion: typeof rec.onsetRegion === 'string' ? rec.onsetRegion.slice(0, 24) : '',
        };
      })
    : [];

  const po = (obj.predictedOnset && typeof obj.predictedOnset === 'object'
    ? obj.predictedOnset
    : {}) as Record<string, unknown>;

  let tumor: Record<string, unknown> | null = null;
  if (obj.tumor && typeof obj.tumor === 'object' && !Array.isArray(obj.tumor)) {
    const tr = obj.tumor as Record<string, unknown>;
    if (tr.enabled === true) {
      tumor = {
        seedNode: typeof tr.seedNode === 'string' ? tr.seedNode.slice(0, 12) : '',
        mass: Number(tr.mass) || 0,
        aggressiveness: Number(tr.aggressiveness) || 0,
        effectiveMass: Number(tr.effectiveMass) || 0,
        topVectors: Array.isArray(tr.topVectors)
          ? tr.topVectors.slice(0, 3).map((v) => {
              const vr = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
              return {
                from: typeof vr.from === 'string' ? vr.from.slice(0, 12) : '',
                to: typeof vr.to === 'string' ? vr.to.slice(0, 12) : '',
                probability: Number(vr.probability) || 0,
                eiDrive: Number(vr.eiDrive) || 0,
                driverReason: typeof vr.driverReason === 'string' ? vr.driverReason.slice(0, 80) : '',
              };
            })
          : [],
      };
    }
  }

  return {
    year,
    scenario,
    globalHomeostasis,
    predictedOnset: {
      disease: typeof po.disease === 'string' ? po.disease.slice(0, 40) : '',
      score: Number(po.score) || 0,
      onsetRegion: typeof po.onsetRegion === 'string' ? po.onsetRegion.slice(0, 24) : '',
    },
    susceptibility,
    topDestabilizedNodes: nodes,
    tumor,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '32kb' }));

  app.post('/api/analyze', async (req: Request, res: Response) => {
    const snapshot = sanitizeSnapshot(req.body);
    if (!snapshot) {
      res.status(400).json({ error: 'Invalid simulation snapshot payload.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error:
          'Gemini API key is not configured. Please check your key in the Settings > Secrets panel.',
      });
      return;
    }

    try {
      const prompt = [
        'Analyze this biophysical brain digital twin snapshot from NeuroDrift (14-node connectome, Years 0–10):',
        JSON.stringify(snapshot, null, 2),
        '',
        'Provide a concise, crisp, scientifically grounded 3-part briefing referencing the exact node abbreviations, neurotransmitter values (ACh, DA, NE, 5-HT, E/I), compensatory tipping point (~60% stress), disease onset region, and tumor invasion vector (if tumor is active). Do not include markdown bullets or headers inside the JSON string fields.',
      ].join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction:
          'You are a computational neuroscience analyst interpreting a 14-node brain connectome simulation. Write concisely, precisely, and objectively in plain scientific prose (no hype, no disclaimers about being an AI, no clinical diagnosis claims). Keep each field to 2-3 tight sentences.',
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: BRIEF_SCHEMA,
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({
          error: 'The model returned an empty analysis response. Please try again.',
        });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        mechanisticSummary?: string;
        predictedTrajectory?: string;
        interventionLever?: string;
      };

      res.json({
        mechanisticSummary: parsed.mechanisticSummary ?? '',
        predictedTrajectory: parsed.predictedTrajectory ?? '',
        interventionLever: parsed.interventionLever ?? '',
        generatedAt: new Date().toISOString(),
        model: 'gemini-helium',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(msg)) {
        res.status(403).json({
          error:
            'Unable to authenticate with the Gemini API. Please check your API key in Settings > Secrets.',
        });
        return;
      }
      if (/RESOURCE_EXHAUSTED|429/i.test(msg)) {
        res.status(429).json({
          error: 'Gemini API rate limit or quota reached. Please wait a moment and try again.',
        });
        return;
      }
      res.status(502).json({
        error: `Analysis request failed: ${msg.slice(0, 140)}`,
      });
    }
  });

  if (!isProduction) {
    // Vite 8 still injects /@vite/client and hardcodes port 24678 in middlewareMode
    // even when hmr: false and ws: false. Serve a clean stub implementing the 5
    // client exports (including style injection for dev CSS) with no WebSocket.
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (!url || (!url.startsWith('.') && !url.startsWith('/'))) return url;
  const [pathname, hash] = url.split('#');
  const sep = pathname.includes('?') ? '&' : '?';
  return pathname + sep + queryToInject + (hash ? '#' + hash : '');
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output missing. Run npm run build first.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`NeuroDrift server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NeuroDrift server:', err);
  process.exit(1);
});
