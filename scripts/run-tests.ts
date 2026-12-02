import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  SYMBOLIC_EQUATIONS,
  checkDimensionalConsistency,
  formatSigFigs,
  packCheatSheet2D,
} from '../src/lib/mathEngine.ts';
import { ensureDayRecord, hasAnyScheduleSource, resetTimelineFromDate, sanitizeWorklogDB } from '../src/lib/migrate.ts';
import {
  CURRENT_SCHEMA_VERSION,
  FutureSchemaVersionError,
  migrateToCurrent,
} from '../src/lib/schemaMigrations.ts';
import {
  applyPortablePlanDataToDb,
  buildEffectivePlan,
  createBlankPlanConfig,
  createEmptyWorklogDb,
  mergeBundleIntoDb,
  parseDataImportJson,
  parsePlanImportJson,
  parseSyllabusImportJson,
  unifySyllabusUnits,
} from '../src/lib/planImport.ts';
import { isSafeAvatarDataUrl } from '../src/lib/avatar.ts';
import {
  computeVideoContentRect,
  isAllowedPortalKey,
  isSafeHttpUrl,
  mapClientPointToVideoNorm,
  sanitizePortalInputEvent,
} from '../src/lib/portalProtocol.ts';
import { isAutosaveActive, mergeWorklogConflict } from '../src/lib/storageApi.ts';
import {
  cleanDictionaryQuery,
  isValidDictionaryQuery,
} from '../src/lib/dictionaryEngine.ts';
import {
  PARAKEET_ENGLISH_MODEL_ID,
  formatBytesCompact,
  mergePcmChunks,
  resampleTo16kMono,
} from '../src/lib/parakeetVoiceEngine.ts';
import {
  getDefaultEnabledToolIds,
  getExperimentalToolPlugins,
  getVisibleToolPlugins,
  isExperimentalEnabled,
} from '../src/tools/index.ts';
import {
  computeDaySubjectBreakdown,
  computeStats,
  getBlockXpDelta,
  isPaperBlock,
} from '../src/lib/xp.ts';
import {
  BUILTIN_MOCK_EXAM_SETS,
  buildWeakTopicMockExam,
  parseMockExamImport,
  scoreMockExam,
} from '../src/lib/mockExamBank.ts';
import {
  computeBjorkInterleavingBonus,
  computeCircadianUltradianFactor,
  computeZpdPriorityBoost,
  estimateCognitiveState,
  getConfiguredPaperYears,
} from '../src/lib/studyEngine.ts';
import {
  computeWeakTopicRanks,
  inferPaperMetaFromFilename,
  normalizePaperKind,
  validatePapersIndexSchema,
} from '../src/lib/paperHub.ts';
import {
  BUILTIN_FSRS_CARDS,
  balanceChemicalEquation,
  computeCalibrationStats,
  computeMolarMass,
  countSignificantFigures,
  detectMistakePattern,
  evaluateNumericAnswer,
  fsrsRetrievability,
  generateChainedProblem,
  generateChemistryRuleProblem,
  generateFormulaSolverProblem,
  generateGraphProblem,
  generateMathsBackwardsProblem,
  generateMistakeTwinProblem,
  generateScalingProblem,
  generateWrongStepProblem,
  parseChemicalFormula,
  scheduleFsrsCard,
  updateMentalElo,
} from '../src/lib/practiceEngine.ts';
import { adjustScheduleForHardcoreHours, getDayCapacityInfo, packDaySchedule } from '../src/lib/scheduler.ts';
import { formatDurationSec, formatHms, getTodayKey, setNowProvider } from '../src/lib/time.ts';
import { fmtDuration, fmtMinSec } from '../src/lib/format.ts';
import { clamp } from '../src/lib/math.ts';
import { readJSON, writeJSON } from '../src/lib/safeStorage.ts';
import {
  appendSignedAuditEntry,
  buildIcsCalendar,
  buildSignedAuditProof,
  verifyAuditChainFull,
  verifySignedAuditProof,
} from '../src/lib/trustAndGraph.ts';
import { INTERFACE_STYLES, parseW3cTokensJson, resolveAppearance } from '../src/lib/themes.ts';
import { MOODIST_CATEGORIES, MOODIST_SOUNDS } from '../src/hooks/useStudyAudioTools.ts';
import { resolveEnabledToolIds } from '../src/tools/index.ts';
import { parseOmrAnswerKey, scoreOmrQuestions } from '../src/lib/omr.ts';
import type { OmrQuestionRecord, PaperAttemptRecord, PlanConfig, ScheduleBlock } from '../src/types.ts';

function loadReadOnlyPlan(): PlanConfig {
  const planPath = path.resolve(process.cwd(), 'scripts/fixtures/plan.json');
  const sylPath = path.resolve(process.cwd(), 'scripts/fixtures/syllabus.json');
  const planRaw = JSON.parse(fs.readFileSync(planPath, 'utf-8'));
  const sylRaw = JSON.parse(fs.readFileSync(sylPath, 'utf-8'));
  return {
    ...planRaw,
    units: unifySyllabusUnits(planRaw.units || [], sylRaw),
  };
}

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`PASS: ${name}`);
}

async function main() {
  const plan = loadReadOnlyPlan();

  await test('1. FSRS intervals, lapses, and Brier calibration stats', () => {
    const base = { ...BUILTIN_FSRS_CARDS[0] };
    const t0 = 1_700_000_000_000;
    const good1 = scheduleFsrsCard(base, 3, t0);
    assert.equal(good1.reps, 1);
    assert.equal(good1.state, 'review');
    assert.ok(good1.scheduledDays >= 1);

    const easy1 = scheduleFsrsCard(base, 4, t0);
    assert.ok(easy1.scheduledDays > good1.scheduledDays);

    const againAfter = scheduleFsrsCard(good1, 1, t0 + good1.scheduledDays * 86_400_000);
    assert.equal(againAfter.lapses, 1);
    assert.equal(againAfter.state, 'relearning');
    assert.equal(againAfter.scheduledDays, 0);

    const rNow = fsrsRetrievability(0, 5);
    assert.equal(rNow, 1);
    assert.ok(fsrsRetrievability(10, 5) < 1);

    const cal = computeCalibrationStats([
      { id: 'c1', domain: 'practice', confidencePct: 90, correct: true, ts: t0 },
      { id: 'c2', domain: 'practice', confidencePct: 90, correct: false, ts: t0 + 1 },
      { id: 'c3', domain: 'mock_exam', confidencePct: 50, correct: true, ts: t0 + 2 },
    ]);
    assert.ok(cal.brierScore !== null && cal.brierScore >= 0 && cal.brierScore <= 1);
    assert.equal(cal.bins.length, 3);
  });

  await test('2. Practice numeric/sig-fig evaluation, mistake patterns & Mental Math Elo', () => {
    assert.equal(countSignificantFigures('0.0340'), 3);
    assert.equal(countSignificantFigures('12.50'), 4);

    const ok = evaluateNumericAnswer('12.0', 12.04, 3);
    assert.equal(ok.validNumber, true);
    assert.equal(ok.isCorrect, true);

    const signFlip = evaluateNumericAnswer('-9.8', 9.8, 3);
    assert.equal(signFlip.isCorrect, false);
    assert.equal(detectMistakePattern(-9.8, 9.8).errorType, 'sign_error');
    assert.equal(detectMistakePattern(100, 1).errorType, 'unit_slip');

    const eloUp = updateMentalElo(1200, true, 2000);
    const eloDown = updateMentalElo(1200, false, 6000);
    assert.ok(eloUp > 1200);
    assert.ok(eloDown < 1200);
  });

  await test('3. Paper Hub inference, schema validation (with tmpdir papers.json), & Weak-Topic Ranking', () => {
    const inferred = inferPaperMetaFromFilename('1975_AL_Physics_P1_MCQ_English.pdf');
    assert.equal(inferred.year, 1975);
    assert.equal(inferred.kind, 'full-paper');
    assert.equal(inferred.examType, 'al');
    assert.equal(inferred.medium, 'English');
    assert.equal(inferred.subject, 'Physics');

    const provincial = inferPaperMetaFromFilename('2023_Western_Provincial_Term_2_Physics_Paper_And_MS.pdf');
    assert.equal(provincial.examType, 'provincial');
    assert.equal(provincial.term, 2);
    assert.equal(provincial.kind, 'paper-and-ms');

    const ms = inferPaperMetaFromFilename('2022 Chemistry P2 Marking Scheme Sinhala.pdf');
    assert.equal(ms.kind, 'marking-scheme');
    assert.equal(ms.medium, 'Sinhala');
    assert.equal(ms.year, 2022);

    assert.equal(normalizePaperKind('mcq'), 'full-paper');
    assert.equal(normalizePaperKind('paper-and-ms'), 'paper-and-ms');

    const sha = 'a'.repeat(64);
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tantra-paperhub-'));
    try {
      const indexFile = path.join(tmpDir, 'papers.json');
      const payload = [
        {
          id: 'p_1975_phy_full',
          subject: 'physics',
          year: 1975,
          paper: 'Full Paper',
          medium: 'English',
          kind: 'full-paper',
          examType: 'provincial',
          term: 2,
          file: '1975_Physics_Provincial_T2.pdf',
          sha256: sha,
        },
        {
          id: 'p_2023_chem_legacy_mcq',
          subject: 'chemistry',
          year: 2023,
          paper: 'Paper I',
          medium: 'English',
          kind: 'mcq',
          file: '2023_Chemistry_P1.pdf',
          sha256: 'b'.repeat(64),
        },
      ];
      fs.writeFileSync(indexFile, JSON.stringify(payload, null, 2), 'utf-8');
      const loaded = JSON.parse(fs.readFileSync(indexFile, 'utf-8'));
      const resValid = validatePapersIndexSchema(loaded);
      assert.equal(resValid.valid, true);
      assert.equal(resValid.entries.length, 2);
      assert.equal(resValid.entries[0].examType, 'provincial');
      assert.equal(resValid.entries[0].term, 2);
      assert.equal(resValid.entries[1].kind, 'full-paper');

      const resInvalid = validatePapersIndexSchema([
        ...payload,
        { id: 'p_1975_phy_full', subject: 'physics', year: 1800, paper: '', medium: '', kind: 'bad', file: '', sha256: 'short' },
      ]);
      assert.equal(resInvalid.valid, false);
      assert.ok(resInvalid.errors.length >= 1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }

    const attempts: PaperAttemptRecord[] = [
      {
        id: 'pa_1',
        paperId: 'p1',
        paperTitle: '2023 Physics P2',
        subject: 'physics',
        year: 2023,
        kind: 'full-paper',
        durationSec: 1800,
        totalGot: 15,
        totalMax: 25,
        takenAt: 1000,
        questions: [
          { qNum: 1, got: 6, max: 10, topic: 'Electrostatics' },
          { qNum: 2, got: 4, max: 10, topic: 'Electrostatics' },
          { qNum: 3, got: 5, max: 5, topic: 'Mechanics' },
        ],
      },
    ];
    const ranks = computeWeakTopicRanks(attempts, []);
    assert.equal(ranks.length, 1);
    assert.equal(ranks[0].topic, 'Electrostatics');
    assert.equal(ranks[0].topicFrequency, 2);
    assert.equal(ranks[0].marksLost, 10);
    assert.equal(ranks[0].rankScore, 20);
    assert.equal(ranks[0].working, '2 × 10 = 20');
  });

  await test('4. OMR sequential-digit key parser, scoring (+1, -0.25, blank=0), & 1970–2025 paper years', () => {
    const parsed = parseOmrAnswerKey('135246', 10, 5);
    assert.equal(parsed.get(1), 1);
    assert.equal(parsed.get(2), 3);
    assert.equal(parsed.get(3), 5);
    assert.equal(parsed.get(4), 2);
    assert.equal(parsed.get(5), 4);
    assert.equal(parsed.get(6), undefined);

    const dbRange = sanitizeWorklogDB(
      { routineBlueprint: { paperYearStart: 1970, paperYearEnd: 2025 } as never },
      plan
    );
    const years = getConfiguredPaperYears(dbRange);
    assert.equal(years[0], 2025);
    assert.equal(years[years.length - 1], 1970);
    assert.equal(years.length, 56);

    const qs: OmrQuestionRecord[] = [
      { qNum: 1, selected: 1, correctOption: 1, eliminated: [], flagged: false, confidencePct: null, timeSpentSec: 20, topic: 'Kinematics' },
      { qNum: 2, selected: 3, correctOption: 2, eliminated: [], flagged: false, confidencePct: 70, timeSpentSec: 35, topic: 'Waves' },
      { qNum: 3, selected: null, correctOption: 3, eliminated: [], flagged: false, confidencePct: null, timeSpentSec: 10, topic: 'Optics' },
    ];
    const scored = scoreOmrQuestions(qs, { correctMarks: 1, wrongMarks: -0.25, blankMarks: 0, choiceCount: 5 });
    assert.equal(scored.correctCount, 1);
    assert.equal(scored.wrongCount, 1);
    assert.equal(scored.blankCount, 1);
    assert.equal(scored.score, 0.75);
    assert.equal(scored.maxScore, 3);
  });

  await test('5. Formula symbolic consistency, dimensional checker & 2D cheat sheet packer', () => {
    for (const eq of SYMBOLIC_EQUATIONS) {
      const sample: Record<string, number> = {};
      for (const v of eq.variables) {
        sample[v.symbol] = v.domainMin ?? 2;
      }
      // Compute LHS variable from RHS variables first, then verify solving for each variable is finite
      const lhsVar = eq.variables[0];
      const lhsVal = eq.evaluateFor(lhsVar.symbol, sample);
      assert.ok(lhsVal !== null && Number.isFinite(lhsVal), `LHS eval failed for ${eq.key}`);
      sample[lhsVar.symbol] = lhsVal;
      for (const v of eq.variables) {
        const solved = eq.evaluateFor(v.symbol, sample);
        if (eq.key === 'gp_sum_n' && v.symbol === 'r') {
          assert.equal(solved, null);
          continue;
        }
        assert.ok(solved !== null && Number.isFinite(solved), `Solve failed for ${eq.key} -> ${v.symbol}`);
        assert.ok(Math.abs(solved - sample[v.symbol]) < 1e-4, `Roundtrip mismatch on ${eq.key} -> ${v.symbol}: got ${solved}, expected ${sample[v.symbol]}`);
      }
    }

    const dimOk = checkDimensionalConsistency('v^2 = u^2 + 2*a*s');
    assert.equal(dimOk.valid, true);
    const dimBad = checkDimensionalConsistency('v = u + a*s');
    assert.equal(dimBad.valid, false);

    assert.equal(formatSigFigs(0.004567, 3), '0.00457');
    assert.equal(formatSigFigs(0.0004567, 3), '4.57e-4');

    const packed = packCheatSheet2D(
      [
        { id: '1', title: 'SUVAT', subject: 'Physics', formula: 'v^2 = u^2 + 2as' },
        { id: '2', title: 'SHM', subject: 'Physics', formula: 'T = 2*pi*sqrt(L/g)' },
        { id: '3', title: 'Ideal Gas', subject: 'Chemistry', formula: 'PV = nRT' },
      ],
      100,
      140
    );
    assert.equal(packed.overflowCount, 0);
    assert.equal(packed.packed.length, 3);
  });

  await test('6. Gaussian elimination stoichiometry balancer & algorithmic problem generators', () => {
    const c1 = balanceChemicalEquation(['Fe', 'O2'], ['Fe2O3']);
    assert.deepEqual(c1, [4, 3, 2]);

    const c2 = balanceChemicalEquation(['Ca(OH)2', 'H3PO4'], ['Ca3(PO4)2', 'H2O']);
    assert.deepEqual(c2, [3, 2, 1, 6]);
    // Verify atom balance directly for Ca(OH)2 + H3PO4 -> Ca3(PO4)2 + H2O
    const species = ['Ca(OH)2', 'H3PO4', 'Ca3(PO4)2', 'H2O'].map(parseChemicalFormula);
    for (const el of ['Ca', 'O', 'H', 'P']) {
      const lhsAtoms: number = c2![0] * (species[0][el] || 0) + c2![1] * (species[1][el] || 0);
      const rhsAtoms: number = c2![2] * (species[2][el] || 0) + c2![3] * (species[3][el] || 0);
      assert.equal(lhsAtoms, rhsAtoms, `Atom imbalance for ${el}`);
    }

    const h2so4 = computeMolarMass('H2SO4');
    assert.ok(Math.abs(h2so4 - 98.08) < 0.2);

    const pSolver = generateFormulaSolverProblem(42, 'Physics');
    assert.equal(pSolver.mode, 'formula');
    assert.ok(Number.isFinite(pSolver.expected));

    const pScale = generateScalingProblem(77, 'Physics');
    assert.equal(pScale.mode, 'scaling');
    assert.ok(Array.isArray(pScale.options) && pScale.options.length === 4);

    const pChain = generateChainedProblem(13, 'All');
    assert.equal(pChain.mode, 'chained');
    assert.ok(Number.isFinite(pChain.expected));

    const pWrong = generateWrongStepProblem(9, 'All');
    assert.equal(pWrong.mode, 'wrong_step');
    assert.ok(Array.isArray(pWrong.options) && pWrong.options.length === 4);

    const graphTypes = new Set(Array.from({ length: 12 }, (_, i) => generateGraphProblem(i + 1).graphSpec?.type));
    assert.ok(graphTypes.has('vt_area'));
    assert.ok(graphTypes.has('regression_slope'));

    const pChem = generateChemistryRuleProblem(5);
    assert.equal(pChem.mode, 'chemistry');
    const pMath = generateMathsBackwardsProblem(5);
    assert.equal(pMath.mode, 'maths');
    const pTwin = generateMistakeTwinProblem(99, [
      {
        id: 'mk1',
        subject: 'Physics',
        topic: 'Electrostatics',
        prompt: 'test',
        userAns: '1',
        expectedAns: '2',
        errorType: 'sign_error',
        reason: 'Missed negative sign',
        seed: 42,
        createdAt: 1000,
      },
    ]);
    assert.equal(pTwin.mode, 'mistake_twin');
  });

  await test('7. A/L Mock Exam banks, Smart Weak-Topic assembler & CSV/JSON import scoring', () => {
    assert.ok(BUILTIN_MOCK_EXAM_SETS.length >= 6);
    const db = sanitizeWorklogDB({}, plan);
    db.paperAttempts = [
      {
        id: 'pa_mock',
        paperId: 'p_mock',
        paperTitle: '2024 Physics P1',
        subject: 'physics',
        year: 2024,
        kind: 'full-paper',
        durationSec: 600,
        totalGot: 0,
        totalMax: 5,
        takenAt: 100,
        questions: [{ qNum: 1, got: 0, max: 5, topic: 'Fields' }],
      },
    ];
    const weakSet = buildWeakTopicMockExam(db, 10, 1234);
    assert.equal(weakSet.questions.length, 10);
    assert.ok(weakSet.questions.some((q) => /Fields|Physics/i.test(q.topic)));

    const imported = parseMockExamImport('Topic,Prompt,A,B,C,D,Correct,Explanation\nWaves,Unit of frequency?,m,Hz,J,N,B,Hertz', 'Quiz');
    assert.ok(imported.set && imported.set.questions.length === 1);
    const qId = imported.set!.questions[0].id;
    const scored = scoreMockExam(imported.set!, { [qId]: 1 });
    assert.equal(scored.score, 1);
    assert.equal(scored.pct, 100);
  });

  await test('8. Scheduler capacity & Hardcore mode day packing', () => {
    const db = sanitizeWorklogDB(
      {
        intensity: 'hard',
        hardcoreHours: 6,
        sleepCutoffMin: 1380,
      },
      plan
    );
    const futureDayKey = '2099-05-15';
    ensureDayRecord(db, futureDayKey, plan);
    const cap = getDayCapacityInfo(futureDayKey, db.days[futureDayKey], db, plan);
    assert.equal(cap.cutoffPassed, false);
    assert.ok(cap.maxFreeHours >= 1);
    assert.ok(cap.hardcoreHours !== null && cap.hardcoreHours <= cap.maxFreeHours);

    const packed = packDaySchedule(futureDayKey, db, plan);
    assert.equal(typeof packed.placed, 'number');
    assert.equal(typeof packed.dropped, 'number');
    const dayRec = db.days[futureDayKey];
    const blocks = dayRec[dayRec.track] || [];
    assert.ok(blocks.length >= 1);

    const todayKey = getTodayKey();
    db.sleepCutoffMin = 1260;
    ensureDayRecord(db, todayKey, plan);
    const todayCap = getDayCapacityInfo(todayKey, db.days[todayKey], db, plan);
    assert.equal(typeof todayCap.cutoffPassed, 'boolean');
  });

  await test('9. WebCrypto signed audit chain verification & tamper rejection', async () => {
    let chain = await appendSignedAuditEntry(undefined, 'block_done', 'Completed Physics Paper I');
    chain = await appendSignedAuditEntry(chain, 'mock_exam', 'Scored 82% on Mock Exam');

    const full = await verifyAuditChainFull(chain);
    assert.equal(full.hashValid, true);
    assert.equal(full.length, 2);
    assert.equal(full.signedCount, 2);
    assert.equal(full.verifiedSigCount, 2);
    assert.equal(full.invalidSigAtIdx, null);

    const proofJson = buildSignedAuditProof(chain, 'Alex');
    const proofRes = await verifySignedAuditProof(proofJson);
    assert.equal(proofRes.ok, true);
    assert.equal(proofRes.verifiedSigCount, 2);

    // Tamper summary on second entry without recomputing hash/sig
    const tampered = JSON.parse(proofJson);
    tampered.entries[1].summary = 'Scored 100% on Mock Exam';
    const tamperedRes = await verifySignedAuditProof(JSON.stringify(tampered));
    assert.equal(tamperedRes.ok, false);
  });

  await test('10. Blank defaults & separate Data / Plan / Syllabus file parsers', () => {
    const blankPlan = createBlankPlanConfig();
    assert.equal(blankPlan.units.length, 0);
    assert.equal(blankPlan.vtaper.length, 0);
    assert.equal(blankPlan.week.home.length, 0);
    assert.equal(blankPlan.meta.paperGoal, 0);
    assert.deepEqual(blankPlan.meta.base, { term: 0, vtaper: 0, al: 0 });

    const blankDb = sanitizeWorklogDB(createEmptyWorklogDb(), blankPlan);
    assert.deepEqual(blankDb.days, {});
    assert.deepEqual(blankDb.paperClasses, []);
    assert.deepEqual(blankDb.termTests, []);
    assert.deepEqual(blankDb.examCampaigns, []);
    assert.equal(hasAnyScheduleSource(blankDb, blankPlan), false);

    const stats = computeStats(blankDb, blankPlan);
    assert.equal(stats.xp, 0);
    assert.equal(stats.theoryCount, 0);
    assert.equal(stats.totalUnits, 0);
    assert.equal(stats.eqPapers, 0);
    assert.equal(stats.paperPct, 0);
    assert.equal(stats.al, 0);
    assert.ok(Object.values(stats).every((v) => typeof v !== 'number' || Number.isFinite(v)));

    const planPath = path.resolve(process.cwd(), 'scripts/fixtures/plan.json');
    const sylPath = path.resolve(process.cwd(), 'scripts/fixtures/syllabus.json');
    const dbPath = path.resolve(process.cwd(), 'scripts/fixtures/seed-db.json');
    const planRaw = JSON.parse(fs.readFileSync(planPath, 'utf-8'));
    const sylRaw = JSON.parse(fs.readFileSync(sylPath, 'utf-8'));
    const seedDbRaw = JSON.parse(fs.readFileSync(dbPath, 'utf-8'));

    // Cross-file validation & rejection
    const okData = parseDataImportJson(seedDbRaw);
    assert.equal(okData.ok, true);
    assert.equal(parseDataImportJson(planRaw).ok, false);
    assert.equal(parseDataImportJson(sylRaw).ok, false);

    const okPlan = parsePlanImportJson(planRaw);
    assert.equal(okPlan.ok, true);
    assert.equal(parsePlanImportJson(seedDbRaw).ok, false);
    assert.equal(parsePlanImportJson(sylRaw).ok, false);

    const okSyl = parseSyllabusImportJson(sylRaw);
    assert.equal(okSyl.ok, true);
    assert.equal(parseSyllabusImportJson(seedDbRaw).ok, false);

    if (okSyl.ok && okPlan.ok) {
      const sylOnlyPlan = buildEffectivePlan(null, okSyl.syllabusRaw);
      assert.ok(sylOnlyPlan.units.length > 0);
      const mergedPlan = buildEffectivePlan(okPlan.planRaw, okSyl.syllabusRaw);
      assert.ok(mergedPlan.units.length > 0);
      assert.ok(mergedPlan.vtaper.length > 0);
    }
  });

  await test('11. Regression fixes: FSRS-4.5 R(S,S)=0.9, running XP 2x cap, class breakdown, isPaper flag, UTC ICS & conflict/bundle merge', () => {
    // Issue 11: canonical FSRS-4.5 curve satisfies R(S, S) = 0.9
    const rAtStability = fsrsRetrievability(5, 5);
    assert.ok(Math.abs(rAtStability - 0.9) < 1e-9, `Expected 0.9, got ${rAtStability}`);
    const g1 = scheduleFsrsCard({ ...BUILTIN_FSRS_CARDS[0] }, 3, 1_700_000_000_000);
    assert.ok(g1.scheduledDays >= 2 && g1.scheduledDays <= 3, `Expected ~2-3 days, got ${g1.scheduledDays}`);

    // Issue 8: running/paused XP capped at 2x ideal duration
    const runawayBlock: ScheduleBlock = {
      id: 'run1',
      start: 480,
      end: 525,
      orig: [480, 525],
      ideal: 45,
      cat: 'physics_practice',
      unit: null,
      stage: null,
      status: 'running',
      elapsedSec: 8 * 3600,
      title: 'Runaway timer test',
    };
    assert.equal(getBlockXpDelta(runawayBlock), 900); // 90m * 10 XP/m, not 480m * 10
    const hobbyRunaway: ScheduleBlock = { ...runawayBlock, id: 'hob1', cat: 'hobby' };
    assert.equal(getBlockXpDelta(hobbyRunaway), 450); // 90m * 5 XP/m

    // Issue 14: computeDaySubjectBreakdown includes class_session minutes
    const bd = computeDaySubjectBreakdown(
      {
        track: 'class',
        class: [
          {
            id: 'c1',
            start: 480,
            end: 570,
            orig: [480, 570],
            ideal: 90,
            cat: 'class_session',
            unit: null,
            stage: null,
            status: 'completed',
            elapsedSec: 5400,
            title: 'Physics Class',
          },
          {
            id: 'm1',
            start: 600,
            end: 660,
            orig: [600, 660],
            ideal: 60,
            cat: 'maths_theory',
            unit: null,
            stage: null,
            status: 'completed',
            elapsedSec: 3600,
            title: 'Pure Maths',
          },
        ],
      },
      plan
    );
    assert.ok(bd.totalMin >= 150, `Expected totalMin >= 150, got ${bd.totalMin}`);
    assert.equal(bd.classM, 90);
    assert.equal(bd.otherM, 0);
    assert.equal(bd.mT, 60);

    // Issue 25: explicit isPaper flag works even for Sinhala titles
    const sinhalaPaper: ScheduleBlock = {
      id: 'si1',
      start: 600,
      end: 720,
      orig: [600, 720],
      ideal: 120,
      cat: 'special_study',
      unit: null,
      stage: null,
      status: 'pending',
      elapsedSec: 0,
      title: 'භෞතික විද්‍යාව පසුගිය ප්‍රශ්න පත්‍රය',
      isPaper: true,
    };
    assert.equal(isPaperBlock(sinhalaPaper, plan), true);

    // Issue 12: ICS export emits UTC Z timestamps
    const dbForIcs = sanitizeWorklogDB({}, plan);
    dbForIcs.days['2026-11-30'] = {
      track: 'home',
      home: [sinhalaPaper],
    };
    const ics = buildIcsCalendar(dbForIcs, plan, '2026-11-30', 1);
    assert.match(ics, /DTSTART:\d{8}T\d{6}Z/);
    assert.match(ics, /DTEND:\d{8}T\d{6}Z/);

    // Issue 4 & 22: shared bundle merge and 409 conflict merge preserve completed blocks from both sides
    const serverDb = createEmptyWorklogDb();
    serverDb.rev = 5;
    serverDb.days['2026-11-30'] = {
      track: 'home',
      home: [{ ...sinhalaPaper, id: 'server_done', status: 'completed', elapsedSec: 3600 }],
    };
    const localDb = createEmptyWorklogDb();
    localDb.rev = 4;
    localDb.days['2026-11-30'] = {
      track: 'home',
      home: [{ ...sinhalaPaper, id: 'local_done', status: 'completed', elapsedSec: 1800 }],
    };
    const conflictMerged = mergeWorklogConflict(serverDb, localDb);
    const mergedIds = (conflictMerged.days['2026-11-30'].home || []).map((b) => b.id);
    assert.ok(mergedIds.includes('server_done') && mergedIds.includes('local_done'));
    assert.equal(conflictMerged.rev, 5);

    const bundled = mergeBundleIntoDb(createEmptyWorklogDb(), { markSetupCompleted: true }, plan);
    assert.equal(bundled.academicProfile?.setupCompleted, true);
  });

  await test('12. Timeline scope isolation, future-plan reset, & research-based procedural algorithms', () => {
    const pastKey = '2020-01-10';
    const selectedKey = '2099-12-01';
    const futureEditedKey = '2099-12-05';
    const futureStartedKey = '2099-12-06';

    const db = sanitizeWorklogDB(
      {
        intensity: 'normal',
        hardcoreHours: undefined,
        days: {
          [pastKey]: {
            track: 'home',
            home: [
              {
                id: 'past_done',
                start: 540,
                end: 600,
                orig: [540, 600],
                ideal: 60,
                cat: 'physics_theory',
                unit: null,
                stage: null,
                status: 'completed',
                elapsedSec: 3600,
                title: 'Past completed session',
              },
            ],
          },
          [selectedKey]: {
            track: 'home',
            home: [
              {
                id: 'sel_edit',
                start: 600,
                end: 660,
                orig: [600, 660],
                ideal: 60,
                cat: 'chem_theory',
                unit: null,
                stage: null,
                status: 'pending',
                elapsedSec: 0,
                title: 'Custom selected edit',
              },
            ],
          },
          [futureEditedKey]: {
            track: 'home',
            home: [
              {
                id: 'fut_edit',
                start: 600,
                end: 660,
                orig: [600, 660],
                ideal: 60,
                cat: 'maths_theory',
                unit: null,
                stage: null,
                status: 'pending',
                elapsedSec: 0,
                title: 'Future unstarted edit',
              },
            ],
          },
          [futureStartedKey]: {
            track: 'home',
            home: [
              {
                id: 'fut_done',
                start: 600,
                end: 660,
                orig: [600, 660],
                ideal: 60,
                cat: 'physics_practice',
                unit: null,
                stage: null,
                status: 'completed',
                elapsedSec: 1800,
                title: 'Future already completed',
              },
            ],
          },
        },
      },
      plan
    );

    // Adjusting hardcore hours on a non-today date must NOT mutate global db.intensity/hardcoreHours
    adjustScheduleForHardcoreHours(futureEditedKey, 5, db, plan);
    assert.equal(db.intensity, 'normal');
    assert.equal(db.hardcoreHours, undefined);

    // Resetting timeline from selectedKey preserves past history + started future days, resets unstarted selected/future edits
    const resetRes = resetTimelineFromDate(db, plan, selectedKey, true);
    assert.ok(resetRes.futureCleared >= 1);
    assert.equal(db.days[pastKey].home?.[0].id, 'past_done');
    assert.equal(db.days[futureStartedKey].home?.[0].id, 'fut_done');
    assert.ok(!db.days[selectedKey].home?.some((b) => b.id === 'sel_edit'));
    assert.equal(db.days[futureEditedKey], undefined);

    // Circadian + ultradian rhythm, Bjork interleaving bonus, Vygotsky ZPD boost, & camera-off estimator
    const morningCircadian = computeCircadianUltradianFactor(540);
    const lateNightCircadian = computeCircadianUltradianFactor(120);
    assert.ok(morningCircadian >= 0.7 && morningCircadian <= 1.25);
    assert.ok(lateNightCircadian >= 0.7 && lateNightCircadian < morningCircadian);

    const sameSubjectBonus = computeBjorkInterleavingBonus('physics_theory', ['physics_practice']);
    const crossSubjectBonus = computeBjorkInterleavingBonus('chem_theory', ['physics_theory']);
    assert.ok(crossSubjectBonus > sameSubjectBonus);

    const zpdUnit = plan.units[0];
    if (zpdUnit) {
      db.unitMarks = {
        ...db.unitMarks,
        [zpdUnit.id]: { '2024': { mg: 6, mt: 10, sg: 6, st: 10, eg: 0, et: 0 } },
      };
      const zpdBoost = computeZpdPriorityBoost(zpdUnit.id, db, zpdUnit.subject, selectedKey);
      assert.ok(zpdBoost >= 12);
    }

    const fakeWakeful = {
      watching: false,
      alerting: false,
      loadingModel: false,
      metrics: { moving: false, perclos: 0, closedSecs: 0, lostSecs: 0 },
    } as never;

    const noCamCog = estimateCognitiveState({
      wakeful: fakeWakeful,
      lastInputAtMs: Date.now() - 5000,
      keystrokesLastMin: 18,
      minsSinceLastBreak: 15,
      recentAccuracyPct: 82,
      now: new Date(2026, 11, 1, 9, 30),
    });
    assert.ok(noCamCog.alertnessPct >= 70 && noCamCog.alertnessPct <= 100);
    assert.ok(noCamCog.focusPct >= 65 && noCamCog.focusPct <= 100);
    assert.notEqual(noCamCog.confidenceLevel, 'Low');
  });

  await test('13. Empty enabledTools support, soundscape catalog, visual styles & W3C tokens', () => {
    const emptyDb = { ...createEmptyWorklogDb(), enabledTools: [] };
    assert.deepEqual(resolveEnabledToolIds(emptyDb), []);

    const defApp = resolveAppearance({});
    assert.equal(defApp.interfaceStyle, 'default');
    assert.equal(defApp.dock?.scope, 'enabled');
    assert.equal(defApp.menuBar?.showClock, true);
    assert.equal(defApp.menuBar?.showNavTabs, true);

    assert.equal(INTERFACE_STYLES.length, 11);
    assert.ok(!INTERFACE_STYLES.some((s) => s.id === ('aurora_glow' as never)));
    assert.ok(INTERFACE_STYLES.some((s) => s.id === 'glitch_hairline'));
    assert.ok(INTERFACE_STYLES.some((s) => s.id === 'liquid_crystal'));
    assert.ok(INTERFACE_STYLES.some((s) => s.id === 'blueprint'));
    assert.ok(INTERFACE_STYLES.some((s) => s.id === 'custom'));
    assert.equal(resolveAppearance({ interfaceStyle: 'swiss_editorial' as never }).interfaceStyle, 'swiss_grid');
    assert.equal(resolveAppearance({ interfaceStyle: 'aurora_glow' as never }).interfaceStyle, 'default');

    const withGlows = resolveAppearance({
      customGlows: [
        { id: 'g1', color: '#3b82f6', opacity: 150, size: 10, x: -5, y: 120 },
        { id: 'g2', color: 'not-hex', opacity: 40, size: 50, x: 50, y: 50 },
      ],
    });
    assert.equal(withGlows.customGlows?.length, 2);
    assert.equal(withGlows.customGlows?.[0].opacity, 80);
    assert.equal(withGlows.customGlows?.[0].size, 25);
    assert.equal(withGlows.customGlows?.[0].x, 0);
    assert.equal(withGlows.customGlows?.[0].y, 100);
    assert.equal(withGlows.customGlows?.[1].color, '#3b82f6');

    const tokenRes = parseW3cTokensJson({
      color: {
        canvas: { $type: 'color', $value: '#0a1020' },
        surface: { $type: 'color', $value: '#141c30' },
        accent: { $type: 'color', $value: '#10b981' },
        primary: { $type: 'color', $value: '{color.accent}' },
      },
      dimension: {
        radius: { $type: 'dimension', $value: '20px' },
        blur: { $type: 'dimension', $value: '18px' },
      },
    }, 'demo.tokens.json');
    assert.equal(tokenRes.ok, true);
    if (tokenRes.ok) {
      assert.equal(tokenRes.tokens.bgCanvas, '#0a1020');
      assert.equal(tokenRes.tokens.accentPrimary, '#10b981');
      assert.equal(tokenRes.tokens.glassRadius, '20px');
      assert.equal(tokenRes.tokens.isDark, true);
    }

    assert.ok(MOODIST_SOUNDS.length >= 24);
    assert.equal(MOODIST_CATEGORIES.length, 6);
  });

  await test('14. Blank startup, avatar sanitization & full portable plan.json personal round-trip', () => {
    const blankPlan = createBlankPlanConfig();
    const blankDb = sanitizeWorklogDB(createEmptyWorklogDb(), blankPlan, {
      preserveRunningTimers: false,
    });
    assert.deepEqual(Object.keys(blankDb.days), []);
    assert.equal(blankDb.userProfile, undefined);
    assert.equal(blankDb.academicProfile, undefined);

    const sampleAvatar = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    assert.equal(isSafeAvatarDataUrl(sampleAvatar), true);
    assert.equal(isSafeAvatarDataUrl('javascript:alert(1)'), false);
    assert.equal(isSafeAvatarDataUrl('https://example.com/avatar.png'), false);

    const sanitizedBadAvatar = sanitizeWorklogDB(
      {
        ...createEmptyWorklogDb(),
        userProfile: {
          displayName: '  Amaya  ',
          avatarDataUrl: 'javascript:alert(1)',
        },
      },
      blankPlan
    );
    assert.equal(sanitizedBadAvatar.userProfile?.displayName, 'Amaya');
    assert.equal(sanitizedBadAvatar.userProfile?.avatarDataUrl, undefined);

    const portableExportPayload = {
      schemaVersion: 2,
      exportedAt: '2026-12-01T00:00:00.000Z',
      plan: createBlankPlanConfig(),
      userProfile: {
        displayName: 'Kavindu',
        targetTrackNote: '2027 Physical Science',
        bio: 'Morning mechanics & calisthenics',
        avatarDataUrl: sampleAvatar,
      },
      academicProfile: {
        setupCompleted: true,
        educationLevel: 'al',
        streamId: 'physical_science',
        streamOrProgram: 'Physical Science · G.C.E. A/L',
        subjects: ['maths', 'physics', 'chemistry'],
        mathsPart: 'all',
      },
      routineBlueprint: {
        wakeUpClassMin: 345,
        wakeUpHomeMin: 405,
        goalTitle: '2027 Island Rank & Sketching',
        examYear: 2027,
        targetExamDate: '2027-08-03',
        paperYearStart: 2016,
        paperYearEnd: 2026,
        paperGoal: 150,
        studyBlockMin: 60,
        hasSchool: false,
        schoolLabel: 'School',
        schoolDays: [1, 2, 3, 4, 5],
        schoolStartMin: 450,
        schoolEndMin: 810,
        recurringClasses: [],
        freeTimes: [{ id: 'ft1', label: 'Evening Walk', days: [0, 3, 6], startMin: 1050, durationMin: 45 }],
        hobbies: [{ id: 'hb1', title: 'Chess Tactics', days: [2, 5], durationMin: 40, preferredWindow: 'evening' }],
        bodyTraining: {
          enabled: true,
          style: 'vtaper_calisthenics',
          title: 'V-Taper Calisthenics',
          days: [1, 3, 5],
          durationMin: 45,
          preferredStartMin: 1020,
          exercises: [],
        },
        autoAdaptEnabled: true,
      },
      appearance: {
        themeId: 'nord',
        accentId: 'emerald',
        dock: { enabled: true, autoHide: false, showViews: true, scope: 'enabled', pinnedToolIds: [], iconSize: 36, magnification: 64 },
      },
      language: 'si',
      enabledTools: ['paper_hub', 'omr_sheet'],
      intensity: 'hard',
      focus: 'paper',
      track: 'home',
      breakMin: 10,
      sleepCutoffMin: 1410,
      soundMuted: true,
      autosaveEnabled: false,
    };

    assert.equal(isAutosaveActive(undefined), true);
    assert.equal(isAutosaveActive({ autosaveEnabled: true }), true);
    assert.equal(isAutosaveActive({ autosaveEnabled: false }), false);

    const parsedPlan = parsePlanImportJson(portableExportPayload);
    assert.equal(parsedPlan.ok, true);
    if (parsedPlan.ok) {
      const merged = applyPortablePlanDataToDb(createEmptyWorklogDb(), parsedPlan);
      const restored = sanitizeWorklogDB(merged, parsedPlan.planRaw, {
        preserveRunningTimers: false,
      });
      assert.equal(restored.userProfile?.displayName, 'Kavindu');
      assert.equal(restored.userProfile?.bio, 'Morning mechanics & calisthenics');
      assert.equal(restored.userProfile?.avatarDataUrl, sampleAvatar);
      assert.equal(restored.academicProfile?.setupCompleted, true);
      assert.equal(restored.routineBlueprint?.goalTitle, '2027 Island Rank & Sketching');
      assert.equal(restored.routineBlueprint?.hobbies[0]?.title, 'Chess Tactics');
      assert.equal(restored.routineBlueprint?.freeTimes[0]?.label, 'Evening Walk');
      assert.equal(restored.language, 'si');
      assert.deepEqual(restored.enabledTools, ['paper_hub', 'omr_sheet']);
      assert.equal(restored.intensity, 'hard');
      assert.equal(restored.focus, 'paper');
      assert.equal(restored.track, 'home');
      assert.equal(restored.breakMin, 10);
      assert.equal(restored.sleepCutoffMin, 1410);
      assert.equal(restored.soundMuted, true);
      assert.equal(restored.autosaveEnabled, false);
      assert.equal(restored.appearance?.themeId, 'nord');

      const bundleRestored = sanitizeWorklogDB(
        mergeBundleIntoDb(createEmptyWorklogDb(), {
          userProfile: parsedPlan.userProfile,
          academicProfile: parsedPlan.academicProfile,
          routineBlueprint: parsedPlan.routineBlueprint,
          appearance: parsedPlan.appearance,
          language: parsedPlan.language,
          enabledTools: parsedPlan.enabledTools,
          intensity: parsedPlan.intensity,
          focus: parsedPlan.focus,
          track: parsedPlan.track,
          breakMin: parsedPlan.breakMin,
          sleepCutoffMin: parsedPlan.sleepCutoffMin,
          soundMuted: parsedPlan.soundMuted,
          autosaveEnabled: parsedPlan.autosaveEnabled,
        }, parsedPlan.planRaw),
        parsedPlan.planRaw
      );
      assert.equal(bundleRestored.userProfile?.avatarDataUrl, sampleAvatar);
      assert.equal(bundleRestored.routineBlueprint?.hobbies[0]?.title, 'Chess Tactics');
      assert.equal(bundleRestored.autosaveEnabled, false);
    }
  });

  await test('15. Experimental features gating & ScreenCapture portal coordinate/input sanitizer', () => {
    const expIds = getExperimentalToolPlugins().map((p) => p.id);
    assert.ok(expIds.includes('whiteboard'));
    assert.ok(expIds.includes('extra_tools'));
    assert.ok(expIds.includes('screen_portal'));

    const offDb = {
      ...createEmptyWorklogDb(),
      experimentalFeaturesEnabled: false,
      enabledTools: ['sleep_detector', 'whiteboard', 'extra_tools', 'screen_portal'],
    };
    assert.equal(isExperimentalEnabled(offDb), false);
    const visibleOff = getVisibleToolPlugins(offDb).map((p) => p.id);
    assert.equal(visibleOff.includes('whiteboard'), false);
    assert.equal(visibleOff.includes('extra_tools'), false);
    assert.equal(visibleOff.includes('screen_portal'), false);
    assert.deepEqual(resolveEnabledToolIds(offDb), ['sleep_detector']);

    const onDb = { ...offDb, experimentalFeaturesEnabled: true };
    assert.equal(isExperimentalEnabled(onDb), true);
    const resolvedOn = resolveEnabledToolIds(onDb);
    assert.ok(resolvedOn.includes('whiteboard'));
    assert.ok(resolvedOn.includes('extra_tools'));
    assert.ok(resolvedOn.includes('screen_portal'));

    // Pillarboxed 16:9 box showing 4:3 video (800x600 inside 1600x600 -> width 800 centered at left=400)
    const rect = computeVideoContentRect(800, 600, 1600, 600);
    assert.equal(rect.width, 800);
    assert.equal(rect.height, 600);
    assert.equal(rect.left, 400);

    const centerPt = mapClientPointToVideoNorm(800, 300, 0, 0, 1600, 600, 800, 600);
    assert.equal(centerPt.inside, true);
    assert.equal(centerPt.nx, 0.5);
    assert.equal(centerPt.ny, 0.5);

    const blackBarPt = mapClientPointToVideoNorm(100, 300, 0, 0, 1600, 600, 800, 600);
    assert.equal(blackBarPt.inside, false);
    assert.equal(blackBarPt.nx, 0);

    assert.equal(isSafeHttpUrl('https://chatgpt.com'), true);
    assert.equal(isSafeHttpUrl('http://localhost:8080'), true);
    assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);

    assert.equal(isAllowedPortalKey('Enter'), true);
    assert.equal(isAllowedPortalKey('a'), true);
    assert.equal(isAllowedPortalKey('\u0007'), false);

    const clampedClick = sanitizePortalInputEvent({ type: 'click', nx: 1.4, ny: -0.2, button: 'left' });
    assert.equal(clampedClick?.nx, 1);
    assert.equal(clampedClick?.ny, 0);
    assert.equal(sanitizePortalInputEvent({ type: 'bad_event' }), null);

    const roundTripExp = sanitizeWorklogDB(
      applyPortablePlanDataToDb(
        createEmptyWorklogDb(),
        { experimentalFeaturesEnabled: true }
      ),
      createBlankPlanConfig()
    );
    assert.equal(roundTripExp.experimentalFeaturesEnabled, true);
  });

  await test('16. Parakeet Voice Input (EN), Dictionary helpers & Menu Bar applet config', () => {
    const defaults = getDefaultEnabledToolIds();
    assert.ok(defaults.includes('voice_input'));
    assert.ok(defaults.includes('dictionary'));
    assert.equal(PARAKEET_ENGLISH_MODEL_ID, 'parakeet-tdt-0.6b-v2');

    // Dictionary query sanitizer
    assert.equal(cleanDictionaryQuery('  Entropy!!  '), 'Entropy');
    assert.equal(isValidDictionaryQuery('entropy'), true);
    assert.equal(isValidDictionaryQuery('well-known'), true);
    assert.equal(isValidDictionaryQuery(''), false);
    assert.equal(isValidDictionaryQuery('12345'), false);

    // Parakeet PCM resample & chunk merge
    const tone48k = new Float32Array(480);
    for (let i = 0; i < tone48k.length; i++) tone48k[i] = Math.sin(i * 0.05);
    const down16k = resampleTo16kMono(tone48k, 48000);
    assert.equal(down16k.length, 160);
    const merged = mergePcmChunks([new Float32Array([0.1, 0.2]), new Float32Array([0.3])]);
    assert.equal(merged.length, 3);
    assert.equal(formatBytesCompact(650 * 1024 * 1024), '650 MB');
    assert.equal(formatBytesCompact(2.5 * 1024 * 1024 * 1024), '2.50 GB');

    // Sanitizer preserves valid dictionarySavedWords & parakeetVoiceConfig while rejecting junk
    const sanitized = sanitizeWorklogDB(
      {
        ...createEmptyWorklogDb(),
        dictionarySavedWords: ['  Entropy ', 'Synthesis', '123-bad', 'entropy'],
        parakeetVoiceConfig: {
          variant: 'webgpu-hybrid',
          inputMode: 'hold',
          autoCopy: false,
          deviceId: 'mic-abc',
        },
        appearance: resolveAppearance({
          menuBar: {
            autoHide: false,
            compact: false,
            showBrandLogo: true,
            showBrandText: true,
            showNavTabs: true,
            showClock: true,
            showEndDay: true,
            showSearch: true,
            showVoiceInput: false,
            showDictionary: true,
            showSound: true,
            showThemeToggle: true,
            showLanguage: true,
            showAccount: true,
          },
        }),
      },
      createBlankPlanConfig()
    );
    assert.deepEqual(sanitized.dictionarySavedWords, ['entropy', 'synthesis']);
    assert.equal(sanitized.parakeetVoiceConfig?.variant, 'webgpu-hybrid');
    assert.equal(sanitized.parakeetVoiceConfig?.inputMode, 'hold');
    assert.equal(sanitized.parakeetVoiceConfig?.autoCopy, false);
    assert.equal(sanitized.parakeetVoiceConfig?.deviceId, 'mic-abc');
    assert.equal(sanitized.appearance?.menuBar?.showVoiceInput, false);
    assert.equal(sanitized.appearance?.menuBar?.showDictionary, true);
  });

  await test('17. Shared format, clamp, and safeStorage helpers', () => {
    // fmtMinSec & fmtDuration edge cases: negative, fractional, non-finite, >= 1h
    assert.equal(fmtMinSec(-5), '00:00');
    assert.equal(fmtMinSec(0), '00:00');
    assert.equal(fmtMinSec(125.9), '02:05');
    assert.equal(fmtMinSec(Number.NaN), '00:00');
    assert.equal(fmtMinSec(Number.POSITIVE_INFINITY), '00:00');
    assert.equal(fmtDuration(-10), '00:00');
    assert.equal(fmtDuration(59.8), '00:59');
    assert.equal(fmtDuration(3661.4), '1:01:01');
    assert.equal(formatHms(-5), '00:00:00');
    assert.equal(formatHms(Number.NaN), '00:00:00');
    assert.equal(formatHms(3661.9), '01:01:01');
    assert.equal(formatDurationSec(-120), '0h 00m');
    assert.equal(formatDurationSec(Number.NaN), '0h 00m');
    assert.equal(formatDurationSec(Number.POSITIVE_INFINITY, 'si'), '0පැ 00මි');

    // clamp bounds
    assert.equal(clamp(5, 0, 10), 5);
    assert.equal(clamp(-3, 0, 10), 0);
    assert.equal(clamp(42, 0, 10), 10);

    // safeStorage: SSR / no window fallback
    assert.deepEqual(readJSON('any_key', { ok: true }), { ok: true });
    assert.equal(writeJSON('any_key', { a: 1 }), false);

    // safeStorage: mocked window.localStorage round-trip, malformed JSON, and quota errors
    const store = new Map<string, string>();
    const prevWindow = (globalThis as Record<string, unknown>).window;
    try {
      (globalThis as Record<string, unknown>).window = {
        localStorage: {
          getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
          setItem: (k: string, v: string) => {
            if (k === 'quota_fail') throw new Error('QuotaExceededError');
            store.set(k, v);
          },
        },
      };
      assert.equal(writeJSON('k1', { count: 7, tag: 'test' }), true);
      assert.deepEqual(readJSON('k1', { count: 0, tag: '' }), { count: 7, tag: 'test' });
      assert.deepEqual(readJSON('missing_key', [1, 2]), [1, 2]);
      store.set('bad_json', '{not valid json');
      assert.deepEqual(readJSON('bad_json', { fallback: true }), { fallback: true });
      assert.equal(writeJSON('quota_fail', { x: 1 }), false);
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWindow;
      }
    }
  });

  await test('18. Characterization tests: sanitizeWorklogDB, packDaySchedule, adjustScheduleForHardcoreHours & computeStats', () => {
    const goldenPath = path.resolve(process.cwd(), 'scripts', 'golden', 'characterization.json');
    const golden = JSON.parse(fs.readFileSync(goldenPath, 'utf8')) as {
      fixedMs: number;
      dayKey: string;
      sanitized: unknown;
      stats: unknown;
      packResult: unknown;
      packedDay: unknown;
      hardcoreResult: unknown;
      hardcoreDay: unknown;
    };

    setNowProvider(() => golden.fixedMs);
    try {
      const seed = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'scripts', 'fixtures', 'seed-db.json'), 'utf8'));
      const planRaw = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'scripts', 'fixtures', 'plan.json'), 'utf8'));
      const sylRaw = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'scripts', 'fixtures', 'syllabus.json'), 'utf8'));
      const plan = buildEffectivePlan(planRaw, sylRaw);

      const norm = <T>(v: T): T => JSON.parse(JSON.stringify(v));

      const sanitized = sanitizeWorklogDB(seed, plan, { preserveRunningTimers: false });
      assert.deepEqual(norm(sanitized), golden.sanitized);

      const stats = computeStats(sanitized, plan);
      assert.deepEqual(norm(stats), golden.stats);

      const dbPack = structuredClone(sanitized);
      const packResult = packDaySchedule(golden.dayKey, dbPack, plan, { pullFromNow: true });
      assert.deepEqual(norm(packResult), golden.packResult);
      assert.deepEqual(norm(dbPack.days[golden.dayKey]), golden.packedDay);

      const dbHardcore = structuredClone(sanitized);
      const hardcoreResult = adjustScheduleForHardcoreHours(golden.dayKey, 8, dbHardcore, plan);
      assert.deepEqual(norm(hardcoreResult), golden.hardcoreResult);
      assert.deepEqual(norm(dbHardcore.days[golden.dayKey]), golden.hardcoreDay);
    } finally {
      setNowProvider(null);
    }
  });

  await test('19. Schema versioning: seed unchanged, v1->v2 sanitize match, migration step, and v99 rejection', () => {
    const seed = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'scripts', 'fixtures', 'seed-db.json'), 'utf8'));
    const planRaw = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'scripts', 'fixtures', 'plan.json'), 'utf8'));
    const sylRaw = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'scripts', 'fixtures', 'syllabus.json'), 'utf8'));
    const plan = buildEffectivePlan(planRaw, sylRaw);

    const migSeed = migrateToCurrent(seed);
    assert.equal(migSeed.migratedFrom, null);
    assert.deepEqual(migSeed.raw, seed);

    const v1Copy = structuredClone(seed);
    delete v1Copy.schemaVersion;
    const migV1 = migrateToCurrent(v1Copy);
    assert.equal(migV1.migratedFrom, null);
    const sanDirect = sanitizeWorklogDB(seed, plan, { preserveRunningTimers: false });
    const sanFromV1 = sanitizeWorklogDB(migV1.raw, plan, { preserveRunningTimers: false });
    assert.equal(sanFromV1.schemaVersion, CURRENT_SCHEMA_VERSION);
    assert.deepEqual(
      JSON.parse(JSON.stringify({ ...sanFromV1, updated: 0 })),
      JSON.parse(JSON.stringify({ ...sanDirect, updated: 0 }))
    );

    const customMig = migrateToCurrent(
      { ...v1Copy, schemaVersion: 1 },
      [
        {
          from: 1,
          to: 2,
          run: (raw) => ({ ...raw, migratedTag: 'ok' }),
        },
      ]
    );
    assert.equal(customMig.migratedFrom, 1);
    assert.equal(customMig.raw.schemaVersion, 2);
    assert.equal((customMig.raw as Record<string, unknown>).migratedTag, 'ok');

    const v99 = { ...seed, schemaVersion: 99, futureField: { nested: 1 } };
    const snapshot = JSON.stringify(v99);
    assert.throws(
      () => migrateToCurrent(v99),
      (err: unknown) => err instanceof FutureSchemaVersionError && err.foundVersion === 99
    );
    assert.equal(JSON.stringify(v99), snapshot);
  });

  console.log(`\nALL ${passed} TEST SUITES PASSED`);
}

main().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
