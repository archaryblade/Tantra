import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, Type } from '@google/genai';
import { Innertube, Log, Parser } from 'youtubei.js';
import 'dotenv/config';
import {
  buildEffectivePlan,
  createBlankPlanConfig,
  createEmptyWorklogDb,
  mergeBundleIntoDb,
  parseDataImportJson,
  parsePlanImportJson,
  parseSyllabusImportJson,
  type RawSyllabus,
} from './src/lib/planImport.ts';
import { sanitizeWorklogDB } from './src/lib/migrate.ts';
import { searchCuratedStudyMusic } from './src/lib/youtube.ts';
import type {
  ExamCampaign,
  PlanConfig,
  PlannerAction,
  RoutineBlueprint,
  UnifiedUnit,
  WorklogDB,
} from './src/types.ts';

if (process.env.LEARNOS_APP_DIR && !process.env.TANTRA_APP_DIR) {
  console.warn('[deprecated] LEARNOS_APP_DIR is deprecated; use TANTRA_APP_DIR instead.');
}
if (process.env.LEARNOS_DATA_DIR && !process.env.TANTRA_DATA_DIR) {
  console.warn('[deprecated] LEARNOS_DATA_DIR is deprecated; use TANTRA_DATA_DIR instead.');
}
if (process.env.LEARNOS_PORT && !process.env.TANTRA_PORT) {
  console.warn('[deprecated] LEARNOS_PORT is deprecated; use TANTRA_PORT instead.');
}

const APP_DIR = process.env.TANTRA_APP_DIR
  ? path.resolve(process.env.TANTRA_APP_DIR)
  : process.env.LEARNOS_APP_DIR
    ? path.resolve(process.env.LEARNOS_APP_DIR)
    : process.cwd();
const DATA_DIR = process.env.TANTRA_DATA_DIR
  ? path.resolve(process.env.TANTRA_DATA_DIR)
  : process.env.LEARNOS_DATA_DIR
    ? path.resolve(process.env.LEARNOS_DATA_DIR)
    : path.join(APP_DIR, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const ARCHIVE_DIR = path.join(DATA_DIR, 'archive');
const PLAN_CUSTOM_FILE = path.join(DATA_DIR, 'plan.json');
const SYLLABUS_CUSTOM_FILE = path.join(DATA_DIR, 'syllabus.json');

const MAX_ROTATING_BACKUPS = 20;

class CorruptDbError extends Error {
  corruptBackupPath: string;
  constructor(corruptBackupPath: string, cause: unknown) {
    super(`Corrupt db.json detected; preserved copy at ${corruptBackupPath} (${String(cause)})`);
    this.name = 'CorruptDbError';
    this.corruptBackupPath = corruptBackupPath;
  }
}

let lastStartupCorruptBackupPath: string | null = null;

function readJsonFileSafe<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
  } catch {
    return null;
  }
}

function getFileMtimeMs(filePath: string): number {
  try {
    return fs.statSync(filePath).mtimeMs;
  } catch {
    return -1;
  }
}

async function writeJsonAtomic(filePath: string, payload: unknown): Promise<void> {
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  const tmpFile = `${filePath}.tmp`;
  await fs.promises.writeFile(tmpFile, JSON.stringify(payload, null, 1), 'utf-8');
  await fs.promises.rename(tmpFile, filePath);
}

function writeJsonAtomicSync(filePath: string, payload: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpFile = `${filePath}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 1), 'utf-8');
  fs.renameSync(tmpFile, filePath);
}

async function rotateDbBackupBeforeOverwrite(): Promise<void> {
  try {
    if (!fs.existsSync(DB_FILE)) return;
    await fs.promises.mkdir(BACKUPS_DIR, { recursive: true });
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const stamp = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}`;
    const backupFile = path.join(BACKUPS_DIR, `db-${stamp}.json`);
    await fs.promises.copyFile(DB_FILE, backupFile);

    const entries = (await fs.promises.readdir(BACKUPS_DIR))
      .filter((name) => name.startsWith('db-') && name.endsWith('.json'))
      .sort()
      .reverse();
    if (entries.length > MAX_ROTATING_BACKUPS) {
      await Promise.all(
        entries.slice(MAX_ROTATING_BACKUPS).map((oldName) =>
          fs.promises.unlink(path.join(BACKUPS_DIR, oldName)).catch(() => undefined)
        )
      );
    }
  } catch (err) {
    console.warn('[backup] failed to rotate db backup:', err);
  }
}

async function archiveAndPruneOldDaysIfEnabled(db: WorklogDB): Promise<void> {
  const rawDays = Number(process.env.TANTRA_PRUNE_DAYS_OLDER_THAN);
  if (!Number.isFinite(rawDays) || rawDays < 30 || !db.days) return;
  const cutoffMs = Date.now() - Math.floor(rawDays) * 86_400_000;
  const cutoffKey = new Date(cutoffMs).toISOString().slice(0, 10);
  const prunedEntries: Record<string, WorklogDB['days'][string]> = {};
  for (const dk of Object.keys(db.days)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(dk) && dk < cutoffKey) {
      prunedEntries[dk] = db.days[dk];
      delete db.days[dk];
    }
  }
  const prunedKeys = Object.keys(prunedEntries);
  if (prunedKeys.length === 0) return;
  await fs.promises.mkdir(ARCHIVE_DIR, { recursive: true });
  const archiveFile = path.join(ARCHIVE_DIR, `days-pruned-${new Date().toISOString().slice(0, 10)}.json`);
  const existingArchive = readJsonFileSafe<Record<string, unknown>>(archiveFile) || {};
  await writeJsonAtomic(archiveFile, { ...existingArchive, ...prunedEntries });
  console.info(`[db/prune] archived ${prunedKeys.length} day(s) older than ${cutoffKey} to ${archiveFile}`);
}

function removeFileIfExists(filePath: string): void {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // Ignore unlink failure
  }
}

interface CachedPlanPayload {
  planMtime: number;
  sylMtime: number;
  value: {
    plan: PlanConfig;
    syllabusRaw: unknown;
    hasCustomPlan: boolean;
    hasCustomSyllabus: boolean;
  };
}

let planCache: CachedPlanPayload | null = null;

function invalidatePlanCache(): void {
  planCache = null;
}

function loadPlanAndSyllabus(): {
  plan: PlanConfig;
  syllabusRaw: unknown;
  hasCustomPlan: boolean;
  hasCustomSyllabus: boolean;
} {
  const planMtime = getFileMtimeMs(PLAN_CUSTOM_FILE);
  const sylMtime = getFileMtimeMs(SYLLABUS_CUSTOM_FILE);
  if (planCache && planCache.planMtime === planMtime && planCache.sylMtime === sylMtime) {
    return planCache.value;
  }

  const planRaw = readJsonFileSafe<Partial<PlanConfig>>(PLAN_CUSTOM_FILE);
  const storedSyllabus = readJsonFileSafe<
    RawSyllabus | { directUnits?: UnifiedUnit[]; syllabusRaw?: RawSyllabus }
  >(SYLLABUS_CUSTOM_FILE);

  let rawSyllabus: RawSyllabus | null = null;
  let directUnits: UnifiedUnit[] | null = null;
  if (storedSyllabus && typeof storedSyllabus === 'object') {
    if ('directUnits' in storedSyllabus && Array.isArray(storedSyllabus.directUnits)) {
      directUnits = storedSyllabus.directUnits;
    } else if ('syllabusRaw' in storedSyllabus && storedSyllabus.syllabusRaw) {
      rawSyllabus = storedSyllabus.syllabusRaw;
    } else {
      rawSyllabus = storedSyllabus as RawSyllabus;
    }
  }

  const hasCustomPlan = Boolean(planRaw);
  const hasCustomSyllabus = Boolean(rawSyllabus || directUnits);
  const plan =
    hasCustomPlan || hasCustomSyllabus
      ? buildEffectivePlan(planRaw, rawSyllabus, directUnits)
      : createBlankPlanConfig();

  const value = {
    plan,
    syllabusRaw: directUnits ? { units: directUnits } : rawSyllabus,
    hasCustomPlan,
    hasCustomSyllabus,
  };
  planCache = { planMtime, sylMtime, value };
  return value;
}

let writeChain: Promise<void> = Promise.resolve();

async function runSerializedWrite<T>(task: () => Promise<T>): Promise<T> {
  const next = writeChain.then(task);
  // Attach self-healing handler so a single failed write never permanently poisons writeChain
  writeChain = next.then(
    () => undefined,
    (err) => {
      console.error('[writeChain] serialized write failed:', err);
    }
  );
  return next;
}

async function writeDbAtomic(db: WorklogDB): Promise<void> {
  await rotateDbBackupBeforeOverwrite();
  await archiveAndPruneOldDaysIfEnabled(db);
  await writeJsonAtomic(DB_FILE, db);
}

function preserveCorruptDbFile(err: unknown): string {
  const isoStamp = new Date().toISOString().replace(/[:.]/g, '-');
  const corruptPath = `${DB_FILE}.corrupt-${isoStamp}`;
  try {
    fs.renameSync(DB_FILE, corruptPath);
  } catch (renameErr) {
    console.error('[CRITICAL] Failed to rename corrupt db.json:', renameErr);
  }
  console.error(`[CRITICAL] Corrupt db.json preserved at ${corruptPath}:`, err);
  return corruptPath;
}

function loadOrBootstrapDb(
  plan: PlanConfig,
  options: { bootstrapIfCorrupt?: boolean } = {}
): WorklogDB {
  if (fs.existsSync(DB_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8')) as Partial<WorklogDB>;
      return sanitizeWorklogDB(parsed, plan, { preserveRunningTimers: true });
    } catch (err) {
      const corruptPath = preserveCorruptDbFile(err);
      if (!options.bootstrapIfCorrupt) {
        throw new CorruptDbError(corruptPath, err);
      }
      lastStartupCorruptBackupPath = corruptPath;
    }
  }
  const sanitized = sanitizeWorklogDB(createEmptyWorklogDb(), plan, {
    preserveRunningTimers: false,
  });
  writeJsonAtomicSync(DB_FILE, sanitized);
  return sanitized;
}

function getGeminiModelList(): string[] {
  return ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
}

function isTransientOrModelError(err: unknown): { code: number; message: string } {
  const anyErr = err as { status?: number; code?: number; message?: string };
  const msg = String(anyErr?.message || err || 'Unknown error');
  const status =
    Number(anyErr?.status) ||
    Number(anyErr?.code) ||
    (/429|RESOURCE_EXHAUSTED/i.test(msg)
      ? 429
      : /503|UNAVAILABLE|overloaded/i.test(msg)
        ? 503
        : /404|NOT_FOUND/i.test(msg)
          ? 404
          : 500);
  return { code: status, message: msg };
}


function createSlidingWindowRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, number[]>();
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const prev = buckets.get(ip) || [];
    const active = prev.filter((ts) => now - ts < windowMs);
    if (active.length >= maxRequests) {
      const retrySec = Math.max(1, Math.ceil((windowMs - (now - active[0])) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({ error: `Rate limit exceeded. Try again in ${retrySec}s.` });
      return;
    }
    active.push(now);
    buckets.set(ip, active);
    if (buckets.size > 500) {
      for (const [k, list] of buckets.entries()) {
        if (list.every((ts) => now - ts >= windowMs)) buckets.delete(k);
      }
    }
    next();
  };
}


async function withTimeoutBudget<T>(promise: Promise<T>, maxMs: number, label: string): Promise<T> {
  if (maxMs <= 0) throw new Error(`${label} budget exhausted`);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, rej) => {
        timer = setTimeout(() => rej(new Error(`${label} timeout`)), maxMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function startServer() {
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';

  const json1Mb = express.json({ limit: '1mb' });
  const json15Mb = express.json({ limit: '15mb' });
  app.use((req, res, next) => {
    if (req.path === '/api/import') {
      json15Mb(req, res, next);
      return;
    }
    json1Mb(req, res, next);
  });

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    const scriptInline = isProd ? '' : "'unsafe-inline' ";
    res.setHeader(
      'Content-Security-Policy',
      `default-src 'self'; script-src 'self' 'wasm-unsafe-eval' ${scriptInline}https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' wss: ws: https://storage.googleapis.com https://cdn.jsdelivr.net; frame-src 'self' blob: https://www.youtube-nocookie.com; worker-src 'self' blob:; object-src 'self' blob:; base-uri 'self';`
    );
    next();
  });

  // Explicitly serve MediaPipe WASM & JS assets with strict MIME types and zero SPA HTML fallback
  const publicWasmDir = path.join(APP_DIR, 'public', 'mediapipe-wasm');
  const nodeModulesWasmDir = path.join(APP_DIR, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
  const setWasmHeaders = (res: express.Response, filePath: string) => {
    if (filePath.endsWith('.wasm')) {
      res.setHeader('Content-Type', 'application/wasm');
    } else if (filePath.endsWith('.js') || filePath.endsWith('.mjs')) {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    }
  };
  if (fs.existsSync(nodeModulesWasmDir)) {
    app.use('/mediapipe-wasm', express.static(nodeModulesWasmDir, { setHeaders: setWasmHeaders }));
  }
  if (fs.existsSync(publicWasmDir)) {
    app.use('/mediapipe-wasm', express.static(publicWasmDir, { setHeaders: setWasmHeaders }));
  }
  app.use('/mediapipe-wasm', (_req, res) => {
    res.status(404).type('text/plain').send('MediaPipe WASM asset not found');
  });

  // Ensure initial blank db.json exists if missing (and preserve corrupt db.json safely on startup)
  loadOrBootstrapDb(loadPlanAndSyllabus().plan, { bootstrapIfCorrupt: true });

  app.get('/api/bootstrap', (_req, res) => {
    try {
      const { plan, syllabusRaw, hasCustomPlan, hasCustomSyllabus } = loadPlanAndSyllabus();
      const db = loadOrBootstrapDb(plan);
      const recoveryPath = lastStartupCorruptBackupPath;
      lastStartupCorruptBackupPath = null;
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        db,
        plan,
        syllabusRaw,
        hasCustomPlan,
        hasCustomSyllabus,
        ...(recoveryPath ? { corruptRecoveryPath: recoveryPath } : {}),
      });
    } catch (err) {
      if (err instanceof CorruptDbError) {
        res.status(500).json({ error: err.message, corruptBackupPath: err.corruptBackupPath });
        return;
      }
      res.status(500).json({ error: String(err) });
    }
  });

  app.get('/db.json', (_req, res) => {
    try {
      const latestPlan = loadPlanAndSyllabus().plan;
      const db = loadOrBootstrapDb(latestPlan);
      res.setHeader('Cache-Control', 'no-store');
      res.json(db);
    } catch (err) {
      if (err instanceof CorruptDbError) {
        res.status(500).json({ error: err.message, corruptBackupPath: err.corruptBackupPath });
        return;
      }
      res.status(500).json({ error: String(err) });
    }
  });

  const handleSaveWorklog = async (req: express.Request, res: express.Response) => {
    try {
      const incoming = req.body as Partial<WorklogDB>;
      if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
        res.status(400).json({ error: 'JSON object required' });
        return;
      }
      await runSerializedWrite(async () => {
        const latestPlan = loadPlanAndSyllabus().plan;
        const current = loadOrBootstrapDb(latestPlan);
        const clientRev = Number(incoming.rev ?? 0);
        const force = req.query.force === '1' || req.query.force === 'true';
        if (clientRev !== current.rev && !force) {
          res.status(409).json({ rev: current.rev, db: current, error: 'stale' });
          return;
        }
        const sanitizedIncoming = sanitizeWorklogDB(incoming, latestPlan, {
          preserveRunningTimers: true,
        });
        const nextDb: WorklogDB = {
          ...sanitizedIncoming,
          rev: current.rev + 1,
          updated: Date.now(),
        };
        await writeDbAtomic(nextDb);
        res.json({ rev: nextDb.rev, updated: nextDb.updated });
      });
    } catch (err) {
      if (err instanceof CorruptDbError) {
        res.status(500).json({ error: err.message, corruptBackupPath: err.corruptBackupPath });
        return;
      }
      res.status(500).json({ error: String(err) });
    }
  };

  app.post('/api/worklog', handleSaveWorklog);
  app.post('/db.json', handleSaveWorklog);

  app.post('/api/import', async (req, res) => {
    try {
      const body = req.body as {
        mode?:
          | 'reset_blank'
          | 'reset_seed'
          | 'upload'
          | 'upload_db'
          | 'upload_plan'
          | 'upload_syllabus'
          | 'import_bundle';
        data?: unknown;
        bundle?: {
          dataRaw?: Partial<WorklogDB>;
          planRaw?: Partial<PlanConfig>;
          syllabusRaw?: RawSyllabus;
          directUnits?: UnifiedUnit[];
          routineBlueprint?: RoutineBlueprint;
          examCampaigns?: ExamCampaign[];
          markSetupCompleted?: boolean;
        };
      };
      const mode = body.mode || 'upload';

      await runSerializedWrite(async () => {
        const existingRev = readJsonFileSafe<Partial<WorklogDB>>(DB_FILE)?.rev;
        const currentRev = Number(existingRev) || 1;

        if (mode === 'reset_blank' || mode === 'reset_seed') {
          removeFileIfExists(PLAN_CUSTOM_FILE);
          removeFileIfExists(SYLLABUS_CUSTOM_FILE);
          invalidatePlanCache();
          const blankPlan = createBlankPlanConfig();
          const blankDb = sanitizeWorklogDB(createEmptyWorklogDb(), blankPlan, {
            preserveRunningTimers: false,
          });
          blankDb.rev = currentRev + 1;
          blankDb.updated = Date.now();
          await writeDbAtomic(blankDb);
          res.json({
            db: blankDb,
            plan: blankPlan,
            syllabusRaw: null,
            hasCustomPlan: false,
            hasCustomSyllabus: false,
          });
          return;
        }

        if (mode === 'upload_plan') {
          const parsed = parsePlanImportJson(body.data);
          if (!parsed.ok) {
            res.status(400).json({ error: parsed.error });
            return;
          }
          await writeJsonAtomic(PLAN_CUSTOM_FILE, parsed.planRaw);
          invalidatePlanCache();
          const { plan: nextPlan, syllabusRaw, hasCustomPlan, hasCustomSyllabus } =
            loadPlanAndSyllabus();
          const curDb = readJsonFileSafe<Partial<WorklogDB>>(DB_FILE) || createEmptyWorklogDb();
          const mergedRaw: Partial<WorklogDB> = {
            ...curDb,
            ...(parsed.routineBlueprint ? { routineBlueprint: parsed.routineBlueprint } : {}),
            ...(parsed.examCampaigns ? { examCampaigns: parsed.examCampaigns } : {}),
          };
          const repaired = sanitizeWorklogDB(mergedRaw, nextPlan, {
            preserveRunningTimers: false,
          });
          repaired.rev = currentRev + 1;
          repaired.updated = Date.now();
          await writeDbAtomic(repaired);
          res.json({
            db: repaired,
            plan: nextPlan,
            syllabusRaw,
            hasCustomPlan,
            hasCustomSyllabus,
          });
          return;
        }

        if (mode === 'upload_syllabus') {
          const parsed = parseSyllabusImportJson(body.data);
          if (!parsed.ok) {
            res.status(400).json({ error: parsed.error });
            return;
          }
          await writeJsonAtomic(
            SYLLABUS_CUSTOM_FILE,
            parsed.directUnits ? { directUnits: parsed.directUnits } : parsed.syllabusRaw || {}
          );
          invalidatePlanCache();
          const { plan: nextPlan, syllabusRaw, hasCustomPlan, hasCustomSyllabus } =
            loadPlanAndSyllabus();
          const curDb = readJsonFileSafe<Partial<WorklogDB>>(DB_FILE) || createEmptyWorklogDb();
          const repaired = sanitizeWorklogDB(curDb, nextPlan, {
            preserveRunningTimers: false,
          });
          repaired.rev = currentRev + 1;
          repaired.updated = Date.now();
          await writeDbAtomic(repaired);
          res.json({
            db: repaired,
            plan: nextPlan,
            syllabusRaw,
            hasCustomPlan,
            hasCustomSyllabus,
          });
          return;
        }

        if (mode === 'import_bundle' && body.bundle) {
          const b = body.bundle;
          if (b.planRaw) {
            await writeJsonAtomic(PLAN_CUSTOM_FILE, b.planRaw);
          }
          if (b.directUnits && b.directUnits.length > 0) {
            await writeJsonAtomic(SYLLABUS_CUSTOM_FILE, { directUnits: b.directUnits });
          } else if (b.syllabusRaw) {
            await writeJsonAtomic(SYLLABUS_CUSTOM_FILE, b.syllabusRaw);
          }
          invalidatePlanCache();
          const { plan: nextPlan, syllabusRaw, hasCustomPlan, hasCustomSyllabus } =
            loadPlanAndSyllabus();
          const existingDb =
            readJsonFileSafe<Partial<WorklogDB>>(DB_FILE) || createEmptyWorklogDb();
          const baseSource = mergeBundleIntoDb(existingDb, b, nextPlan);

          const repaired = sanitizeWorklogDB(baseSource, nextPlan, {
            preserveRunningTimers: false,
          });
          repaired.rev = currentRev + 1;
          repaired.updated = Date.now();
          await writeDbAtomic(repaired);
          res.json({
            db: repaired,
            plan: nextPlan,
            syllabusRaw,
            hasCustomPlan,
            hasCustomSyllabus,
          });
          return;
        }

        // Default: 'upload' | 'upload_db'
        const parsedData = parseDataImportJson(body.data ?? {});
        if (!parsedData.ok) {
          res.status(400).json({ error: parsedData.error });
          return;
        }
        const { plan: latestPlan, syllabusRaw, hasCustomPlan, hasCustomSyllabus } =
          loadPlanAndSyllabus();
        const repaired = sanitizeWorklogDB(parsedData.dbRaw, latestPlan, {
          preserveRunningTimers: false,
        });
        repaired.rev = currentRev + 1;
        repaired.updated = Date.now();
        await writeDbAtomic(repaired);
        res.json({
          db: repaired,
          plan: latestPlan,
          syllabusRaw,
          hasCustomPlan,
          hasCustomSyllabus,
        });
      });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  const aiRateLimit = createSlidingWindowRateLimiter(12, 60_000);
  const ytRateLimit = createSlidingWindowRateLimiter(24, 60_000);

  app.post('/api/ai/plan', aiRateLimit, async (req, res) => {
    const { command, context } = req.body as { command?: string; context?: unknown };
    if (!command || typeof command !== 'string') {
      res.status(400).json({ error: 'Missing command text.' });
      return;
    }

    const systemPrompt = [
      'You are the scheduling assistant for Tantra Nous (an auto-adaptable study, class, hobby, free-time, and training planner for any student or learner — O/L, A/L across any stream, University, PhD, or Custom).',
      'Read context.academicProfile and context.routineBlueprint when present so you tailor subjects, tracks, and training style to this exact user.',
      'Translate the user request into a JSON array of structured planner actions and a concise 1-sentence explanation describing ONLY what your emitted actions actually do.',
      'CRITICAL GROUNDING RULES:',
      '- For "move", "remove", "resize", and "skip", ONLY use exact "id" values from context.blocks (never invent or guess block IDs). Always include "title" from that matching block too.',
      '- Never claim in "explanation" that you moved or modified a block unless a corresponding action is inside "actions". If no matching block exists in context.blocks, return actions: [] and explain what is missing.',
      '- If the user asks to create, fix, or regenerate an exam sprint (for any active subject), emit an "exam_prep" action.',
      'Valid action "do" types:',
      '- "exam_prep": { do: "exam_prep", subject: string ("maths"|"physics"|"chemistry"|"all" or any active subject name), part: "pure"|"applied"|"all", startDate: "YYYY-MM-DD" (optional), targetDate: "YYYY-MM-DD", daysFromNow: number, complexityPct: 10..100, includeTheory: boolean, targetPapers: number }',
      '- "hardcore_hours": { do: "hardcore_hours", hours: number }',
      '- "add": { do: "add", title: string, cat: categoryId ("special_study"|"class_session"|"recall"|"vtaper"|"walk"|"hobby"|"free_time"|maths/physics/chem), customSubject: string (optional), unit: unitId|null, minutes: number, start: "HH:MM AM/PM" (optional), pin: boolean (optional) }',
      '- "move": { do: "move", id: exactBlockIdFromContext, title: string, after: blockIdOrTitle (optional), before: blockIdOrTitle (optional), start: "HH:MM AM/PM" (optional) } (automatically pins the block at that slot and packs unpinned blocks around it)',
      '- "remove": { do: "remove", id: exactBlockIdFromContext, title: string }',
      '- "resize": { do: "resize", id: exactBlockIdFromContext, title: string, minutes: number }',
      '- "skip": { do: "skip", id: exactBlockIdFromContext, title: string }',
      '- "replan" | "rollover"',
      '- "mode": { do: "mode", mode: "light"|"normal"|"hard" }',
      '- "focus": { do: "focus", focus: "balanced"|"theory"|"paper"|"workout" }',
      '- "day_type": { do: "day_type", track: "class"|"home" }',
      '- "breaklen": { do: "breaklen", minutes: number }',
      '- "break": { do: "break", minutes: number }',
      '- "cutoff": { do: "cutoff", cutoff: "11:00 PM" }',
      'Never overlap fixed [SCHOOL], [FIXED CLASS], or [FREE TIME] sessions. Respect sleep cutoff and realistic pacing.',
    ].join('\n');

    const userPrompt = `User request: "${command.slice(0, 1200)}"\nCurrent planner context:\n${JSON.stringify(context)}`;
    const tried: Array<{ model: string; status: number; error: string }> = [];
    const geminiModels = getGeminiModelList();

    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey) {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      for (const modelName of geminiModels) {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const response = await ai.models.generateContent({
              model: modelName,
              contents: userPrompt,
              config: {
                systemInstruction: systemPrompt,
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    explanation: { type: Type.STRING },
                    actions: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          do: { type: Type.STRING },
                          id: { type: Type.STRING },
                          title: { type: Type.STRING },
                          cat: { type: Type.STRING },
                          customSubject: { type: Type.STRING },
                          unit: { type: Type.STRING },
                          minutes: { type: Type.INTEGER },
                          start: { type: Type.STRING },
                          after: { type: Type.STRING },
                          before: { type: Type.STRING },
                          pin: { type: Type.BOOLEAN },
                          mode: { type: Type.STRING },
                          focus: { type: Type.STRING },
                          track: { type: Type.STRING },
                          cutoff: { type: Type.STRING },
                          hours: { type: Type.INTEGER },
                          subject: { type: Type.STRING },
                          part: { type: Type.STRING },
                          startDate: { type: Type.STRING },
                          targetDate: { type: Type.STRING },
                          daysFromNow: { type: Type.INTEGER },
                          complexityPct: { type: Type.INTEGER },
                          includeTheory: { type: Type.BOOLEAN },
                          targetPapers: { type: Type.INTEGER },
                        },
                        required: ['do'],
                      },
                    },
                  },
                  required: ['explanation', 'actions'],
                },
              },
            });

            const parsed = JSON.parse((response.text ?? '{}').trim());
            console.info(`[ai/plan] served via ${modelName}`);
            res.json({
              engineUsed: modelName,
              fallbackUsed: modelName !== geminiModels[0],
              explanation: parsed.explanation || `Applied via ${modelName}`,
              actions: Array.isArray(parsed.actions) ? parsed.actions : [],
            });
            return;
          } catch (err) {
            const info = isTransientOrModelError(err);
            console.warn(`[ai/plan] ${modelName}#${attempt + 1} failed (${info.code}): ${info.message}`);
            tried.push({ model: `${modelName}#${attempt + 1}`, status: info.code, error: info.message });
            if ((info.code === 429 || info.code === 503) && attempt === 0) {
              await new Promise((r) => setTimeout(r, 600));
              continue;
            }
            break;
          }
        }
      }
    } else {
      tried.push({ model: 'gemini', status: 400, error: 'GEMINI_API_KEY not configured on server' });
    }

    const lastStatus = tried[tried.length - 1]?.status || 503;
    res.status(lastStatus === 400 ? 503 : lastStatus).json({
      error: 'AI planner models are currently unavailable.',
      tried,
    });
  });

  let innertubePromise: Promise<Innertube> | null = null;
  const getInnertube = (): Promise<Innertube> => {
    if (!innertubePromise) {
      Log.setLevel(Log.Level.ERROR);
      Parser.setParserErrorHandler((err) => {
        const msg = String((err as { message?: string })?.message || err || '');
        if (/not found!/i.test(msg)) return;
        console.warn('[youtubei/parser]', msg);
      });
      innertubePromise = Innertube.create({ retrieve_player: false }).catch((err) => {
        innertubePromise = null;
        throw err;
      });
    }
    return innertubePromise;
  };

  interface YtTrackItem {
    title: string;
    subtitle: string;
    input: string;
    category: string;
    durationText?: string;
  }

  const YT_CACHE_TTL_MS = 10 * 60_000;
  const ytSearchCache = new Map<string, { ts: number; source: string; tracks: YtTrackItem[] }>();

  app.get('/api/yt/search', ytRateLimit, async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const q = rawQ.slice(0, 120);
    const cacheKey = q.toLowerCase();
    const cached = ytSearchCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < YT_CACHE_TTL_MS) {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ source: cached.source, tracks: cached.tracks, cached: true });
      return;
    }

    const saveCache = (source: string, tracks: YtTrackItem[]) => {
      if (ytSearchCache.size >= 100) {
        const oldestKey = ytSearchCache.keys().next().value;
        if (oldestKey !== undefined) ytSearchCache.delete(oldestKey);
      }
      ytSearchCache.set(cacheKey, { ts: Date.now(), source, tracks });
    };

    const overallDeadlineMs = Date.now() + 8000;
    const remainingMs = () => Math.max(0, overallDeadlineMs - Date.now());

    if (q.length >= 2) {
      // 1. Primary: InnerTube init + search combined under a single 6s budget inside the 8s ceiling
      try {
        const innerTubeBudgetMs = Math.min(6000, remainingMs());
        const tracks = await withTimeoutBudget(
          (async () => {
            const yt = await getInnertube();
            const collected: YtTrackItem[] = [];
            const seenIds = new Set<string>();

            const pushTrack = (
              videoId: unknown,
              title: unknown,
              subtitle: unknown,
              durationText?: unknown,
              category = 'YouTube Music'
            ) => {
              const id = typeof videoId === 'string' ? videoId.trim() : '';
              if (!/^[A-Za-z0-9_-]{11}$/.test(id) || seenIds.has(id)) return;
              seenIds.add(id);
              collected.push({
                title: String(title || 'Study Track').trim().slice(0, 95) || 'Study Track',
                subtitle: String(subtitle || 'YouTube Music').trim().slice(0, 65) || 'YouTube Music',
                input: id,
                category,
                ...(typeof durationText === 'string' && durationText.trim()
                  ? { durationText: durationText.trim().slice(0, 16) }
                  : {}),
              });
            };

            try {
              const musicRes = (await yt.music.search(q, { type: 'song' })) as {
                songs?: { contents?: unknown[] };
                contents?: Array<{ contents?: unknown[] }>;
                results?: Array<{ contents?: unknown[] }>;
              };
              const musicItems: unknown[] = [
                ...(Array.isArray(musicRes?.songs?.contents) ? musicRes.songs.contents : []),
                ...(Array.isArray(musicRes?.contents)
                  ? musicRes.contents.flatMap((shelf) =>
                      Array.isArray(shelf?.contents) ? shelf.contents : []
                    )
                  : []),
                ...(Array.isArray(musicRes?.results)
                  ? musicRes.results.flatMap((shelf) =>
                      Array.isArray(shelf?.contents) ? shelf.contents : []
                    )
                  : []),
              ];
              for (const item of musicItems) {
                const rec = item as {
                  id?: string;
                  video_id?: string;
                  title?: unknown;
                  artists?: Array<{ name?: string }>;
                  author?: { name?: string } | string;
                  duration?: { text?: string };
                  flex_columns?: Array<{ title?: { text?: string } }>;
                };
                const vid = rec?.id || rec?.video_id;
                const titleText =
                  typeof rec?.title === 'string'
                    ? rec.title
                    : (rec?.title as { text?: string })?.text || rec?.flex_columns?.[0]?.title?.text;
                const artistNames = Array.isArray(rec?.artists)
                  ? rec.artists.map((a) => a?.name).filter(Boolean).join(', ')
                  : typeof rec?.author === 'string'
                    ? rec.author
                    : rec?.author?.name || rec?.flex_columns?.[1]?.title?.text || '';
                pushTrack(vid, titleText, artistNames || 'YouTube Music', rec?.duration?.text, 'YouTube Music');
                if (collected.length >= 10) break;
              }
            } catch {
              // Fall through to standard InnerTube search within same 6s budget
            }

            if (collected.length === 0) {
              const stdRes = await yt.search(`${q} music`);
              const videos =
                (stdRes as { videos?: unknown[]; results?: unknown[] })?.videos ||
                (stdRes as { results?: unknown[] })?.results ||
                [];
              for (const v of videos) {
                const rec = v as {
                  id?: string;
                  video_id?: string;
                  title?: { text?: string } | string;
                  author?: { name?: string } | string;
                  duration?: { text?: string };
                };
                const titleText = typeof rec?.title === 'string' ? rec.title : rec?.title?.text;
                const authorText = typeof rec?.author === 'string' ? rec.author : rec?.author?.name;
                pushTrack(
                  rec?.id || rec?.video_id,
                  titleText,
                  authorText || 'YouTube Music',
                  rec?.duration?.text,
                  'YouTube Audio'
                );
                if (collected.length >= 10) break;
              }
            }

            return collected;
          })(),
          innerTubeBudgetMs,
          'InnerTube search'
        );

        if (tracks.length > 0) {
          saveCache('innertube', tracks);
          res.setHeader('Cache-Control', 'no-store');
          res.json({ source: 'innertube', tracks });
          return;
        }
      } catch {
        // Fall through to official Data API / curated fallback within remaining 8s budget
      }
    }

    const curated = searchCuratedStudyMusic(q);
    saveCache('curated', curated);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      source: 'curated',
      tracks: curated,
    });
  });

  // Never let unknown /api/* paths fall through to SPA index.html
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Unknown API route' });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(APP_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const portFlagIdx = process.argv.indexOf('--port');
  const cliPort = portFlagIdx >= 0 ? Number(process.argv[portFlagIdx + 1]) : NaN;
  const PORT =
    Number.isFinite(cliPort) && cliPort > 0
      ? cliPort
      : process.env.TANTRA_PORT
        ? Number(process.env.TANTRA_PORT)
        : process.env.LEARNOS_PORT
          ? Number(process.env.LEARNOS_PORT)
          : process.env.TANTRA_APP_DIR || process.env.LEARNOS_APP_DIR
            ? Number(process.env.PORT || 3000)
            : 3000;
  const hostFlagIdx = process.argv.indexOf('--host');
  const cliHost = hostFlagIdx >= 0 ? process.argv[hostFlagIdx + 1] : '';
  const bindHost = cliHost === '127.0.0.1' || cliHost === 'localhost' ? '127.0.0.1' : '0.0.0.0';
  app.listen(PORT, bindHost, () => {
    console.log(`Tantra Nous listening on http://${bindHost}:${PORT}`);
  });
}

startServer();
