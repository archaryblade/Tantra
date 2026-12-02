import type {
  BodyTrainingStyle,
  CategoryId,
  DayRecord,
  HobbyWindow,
  PaperClassGroup,
  PlanConfig,
  RoutineBlueprint,
  ScheduleBlock,
  TemplateSlot,
  TermTestRecord,
  TrackType,
  WorklogDB,
} from '../types.ts';
import {
  TRAINING_PRESETS,
  computeAdaptiveInsights,
  getConfiguredPaperYears,
  getSubjectDisplayName,
  getTrainingCategoryForStyle,
  getUpcomingDefaultSitting,
  getWakeMinForTrack,
} from './studyEngine.ts';
import { clamp } from './math.ts';
import { resolveUnitByText } from './planImport.ts';
import { isSafeAvatarDataUrl } from './avatar.ts';
import { isSafeHttpUrl } from './portalProtocol.ts';
import {
  addDays,
  diffDays,
  getTodayKey,
  inferTrackForDate,
  parseDateKey,
  parseTemplateRangeList,
} from './time.ts';
import { getAllBlocks, getBlockEffectiveSec, calcUnitStats } from './xp.ts';

export function createDefaultPaperClasses(): PaperClassGroup[] {
  return [
    { id: 'pc_maths', name: 'Combined Maths Paper Class', subject: 'maths', entries: [] },
    { id: 'pc_physics', name: 'Physics Paper Class', subject: 'physics', entries: [] },
    { id: 'pc_chemistry', name: 'Chemistry Paper Class', subject: 'chemistry', entries: [] },
  ];
}

const TERM_LABELS: Array<[1 | 2 | 3 | 4 | 5 | 6, string]> = [
  [1, 'Grade 12 · Term 1'],
  [2, 'Grade 12 · Term 2'],
  [3, 'Grade 12 · Term 3'],
  [4, 'Grade 13 · Term 1'],
  [5, 'Grade 13 · Term 2'],
  [6, 'Grade 13 · Term 3'],
];

export function createDefaultTermTests(): TermTestRecord[] {
  return TERM_LABELS.map(([term, label]) => ({
    term,
    label,
    customSubjects: [],
  }));
}

function pickDayUnits(
  dayOffset: number,
  tplList: TemplateSlot[],
  plan: PlanConfig,
  db: WorklogDB
) {
  const cursors: Record<'m' | 'p' | 'c', number> = { m: 0, p: 0, c: 0 };
  const pools: Record<'m' | 'p' | 'c', PlanConfig['units']> = {
    m: [],
    p: [],
    c: [],
  };

  const pairs: Array<['m' | 'p' | 'c', 'maths' | 'physics' | 'chemistry']> = [
    ['m', 'maths'],
    ['p', 'physics'],
    ['c', 'chemistry'],
  ];

  for (const [k, subj] of pairs) {
    const all = plan.units.filter((u) => u.subject === subj);
    const pendingTheory = all.filter((u) => !db.theoryUnits?.[u.id]);
    pools[k] = pendingTheory.length ? pendingTheory : all;
  }

  return tplList.map((blk) => {
    if (!blk.unit || !pools[blk.unit].length) return null;
    const pool = pools[blk.unit];
    const idx = (dayOffset + cursors[blk.unit]) % pool.length;
    cursors[blk.unit]++;
    return pool[idx];
  });
}

function buildDayFromBlueprint(
  dayKey: string,
  track: TrackType,
  plan: PlanConfig,
  db: WorklogDB
): ScheduleBlock[] {
  const bp = db.routineBlueprint!;
  const dow = parseDateKey(dayKey).getDay();
  const wakeMin = getWakeMinForTrack(track, db);
  const cutoffMin = Math.max(wakeMin + 180, db.sleepCutoffMin || 1380);
  const brkGap = clamp(db.breakMin ?? 15, 5, 30);
  const dayOff = Math.max(0, diffDays(plan.meta.start || getTodayKey(), dayKey));
  const insights = bp.autoAdaptEnabled ? computeAdaptiveInsights(db, plan) : null;

  const blocks: ScheduleBlock[] = [];
  let seq = 0;
  const makeId = (prefix: string) => `${dayKey}${track[0]}${prefix}${seq++}`;

  // 1. Fixed School / College hours (when active on this weekday and class track)
  if (track === 'class' && bp.hasSchool && bp.schoolDays?.includes(dow)) {
    const s = Math.max(wakeMin, bp.schoolStartMin || 450);
    const e = Math.max(s + 30, bp.schoolEndMin || 810);
    blocks.push({
      id: makeId('sch'),
      start: s,
      end: e,
      orig: [s, e],
      ideal: e - s,
      cat: 'class_session',
      unit: null,
      stage: null,
      pin: true,
      fixed: true,
      status: 'pending',
      elapsedSec: 0,
      title: `[SCHOOL] ${bp.schoolLabel || 'School Classes'}`,
      blueprintId: 'school',
    });
  }

  // 2. Fixed Recurring Weekly Classes / Tuition / Lectures
  for (const cls of bp.recurringClasses || []) {
    if (!cls.days?.includes(dow)) continue;
    const s = Math.max(wakeMin, cls.startMin);
    const dur = clamp(cls.durationMin, 30, 600);
    const e = s + dur;
    blocks.push({
      id: makeId('cls'),
      start: s,
      end: e,
      orig: [s, e],
      ideal: dur,
      cat: 'class_session',
      unit: null,
      stage: null,
      pin: true,
      fixed: true,
      customSubject: cls.subject,
      status: 'pending',
      elapsedSec: 0,
      title: `[FIXED CLASS] ${cls.title}`,
      blueprintId: cls.id,
    });
  }

  // 3. Protected Free-Time Anchors
  for (const ft of bp.freeTimes || []) {
    if (!ft.days?.includes(dow)) continue;
    const s = Math.max(wakeMin, ft.startMin);
    const dur = clamp(ft.durationMin, 15, 360);
    const e = s + dur;
    blocks.push({
      id: makeId('ft'),
      start: s,
      end: e,
      orig: [s, e],
      ideal: dur,
      cat: 'free_time',
      unit: null,
      stage: null,
      pin: true,
      fixed: true,
      status: 'pending',
      elapsedSec: 0,
      title: `[FREE TIME] ${ft.label}`,
      blueprintId: ft.id,
    });
  }

  // 4. Body Training / Fitness
  const bt = bp.bodyTraining;
  if (bt && bt.enabled && bt.style !== 'none' && bt.days?.includes(dow)) {
    const trainCat = getTrainingCategoryForStyle(bt.style);
    const rawDur = clamp(bt.durationMin || 45, 15, 150);
    const mult = insights?.categoryMultipliers[trainCat] ?? 1;
    const dur = bp.autoAdaptEnabled
      ? clamp(Math.round((rawDur * mult) / 5) * 5, 20, 120)
      : rawDur;
    const s = Math.max(wakeMin + 15, bt.preferredStartMin || 1020);
    blocks.push({
      id: makeId('fit'),
      start: s,
      end: s + dur,
      orig: [s, s + dur],
      ideal: dur,
      baseIdeal: rawDur,
      cat: trainCat,
      unit: null,
      stage: bt.style === 'vtaper_calisthenics' ? 1 : null,
      status: 'pending',
      elapsedSec: 0,
      title: bt.title || TRAINING_PRESETS[bt.style]?.defaultTitle || 'Body Training',
      blueprintId: 'body_training',
    });
  }

  // 5. Hobbies
  for (const hb of bp.hobbies || []) {
    if (!hb.days?.includes(dow)) continue;
    const rawDur = clamp(hb.durationMin || 45, 15, 180);
    const mult = insights?.categoryMultipliers.hobby ?? 1;
    const dur = bp.autoAdaptEnabled
      ? clamp(Math.round((rawDur * mult) / 5) * 5, 15, 180)
      : rawDur;
    const prefStart =
      hb.startMin ??
      (hb.preferredWindow === 'morning'
        ? wakeMin + 45
        : hb.preferredWindow === 'afternoon'
          ? 870
          : hb.preferredWindow === 'evening'
            ? 1140
            : wakeMin + 180);
    const s = clamp(prefStart, wakeMin, cutoffMin - dur);
    blocks.push({
      id: makeId('hb'),
      start: s,
      end: s + dur,
      orig: [s, s + dur],
      ideal: dur,
      baseIdeal: rawDur,
      cat: 'hobby',
      unit: null,
      stage: null,
      status: 'pending',
      elapsedSec: 0,
      title: hb.title,
      blueprintId: hb.id,
    });
  }

  // 6. Auto-Balanced Subject Study Blocks inside remaining awake hours
  const activeSubjects =
    db.academicProfile?.subjects && db.academicProfile.subjects.length > 0
      ? db.academicProfile.subjects
      : ['Deep Work'];

  const fixedBusyMin = blocks.reduce((acc, b) => acc + (b.end - b.start), 0);
  const awakeSpanMin = Math.max(120, cutoffMin - wakeMin);
  const availStudyMin = Math.max(90, awakeSpanMin - fixedBusyMin - 60);
  const baseBlockMin = bp.studyBlockMin || 60;
  const maxByWindow = Math.max(1, Math.floor(availStudyMin / (baseBlockMin + brkGap)));
  const targetStudyCount = Math.min(maxByWindow, track === 'class' ? 4 : 6);

  const niePools: Record<'maths' | 'physics' | 'chemistry', PlanConfig['units']> = {
    maths: [],
    physics: [],
    chemistry: [],
  };
  for (const subj of ['maths', 'physics', 'chemistry'] as const) {
    const all = plan.units.filter((u) => {
      if (u.subject !== subj) return false;
      if (subj === 'maths' && db.academicProfile?.mathsPart && db.academicProfile.mathsPart !== 'all') {
        return u.part === db.academicProfile.mathsPart;
      }
      return true;
    });
    const pending = all.filter((u) => !db.theoryUnits?.[u.id]);
    niePools[subj] = pending.length ? pending : all;
  }

  const cursors: Record<string, number> = {};
  let nextStudyStart = wakeMin;
  const cfgYears = getConfiguredPaperYears(db);
  const paperYr = cfgYears[dayOff % cfgYears.length] ?? 2024;

  for (let i = 0; i < targetStudyCount; i++) {
    const rawSubj = activeSubjects[(dayOff + i) % activeSubjects.length];
    const subjKey = rawSubj.toLowerCase();
    const isPractice = i % 2 === 1;
    let cat: CategoryId = 'special_study';
    let title = '';
    let unitId: string | null = null;
    let customSubject: string | undefined;

    if (
      (subjKey === 'maths' || subjKey === 'physics' || subjKey === 'chemistry') &&
      (!db.academicProfile?.educationLevel || db.academicProfile.educationLevel === 'al')
    ) {
      const pool = niePools[subjKey];
      const curIdx = cursors[subjKey] || 0;
      const picked = pool.length ? pool[(dayOff + curIdx) % pool.length] : null;
      cursors[subjKey] = curIdx + 1;

      if (subjKey === 'maths') cat = isPractice ? 'maths_practice' : 'maths_theory';
      else if (subjKey === 'physics') cat = isPractice ? 'physics_practice' : 'physics_theory';
      else cat = isPractice ? 'chem_practice' : 'chem_theory';

      const subjLabel = getSubjectDisplayName(subjKey, db);
      if (isPractice) {
        title = picked
          ? `${subjLabel} Past Paper Drill (${paperYr}) — ${picked.title}`
          : `${subjLabel} Past Paper Drill (${paperYr})`;
      } else {
        unitId = picked ? picked.id : null;
        title = picked ? `${picked.title} (Theory & Notes)` : `${subjLabel} Core Theory`;
      }
    } else {
      const displaySubj = getSubjectDisplayName(rawSubj, db);
      customSubject = displaySubj;
      cat = 'special_study';
      title = isPractice
        ? `${displaySubj} — Practice & Problem Solving`
        : `${displaySubj} — Deep Study & Concepts`;
    }

    const mult = insights?.categoryMultipliers[cat] ?? 1;
    const dur = bp.autoAdaptEnabled
      ? clamp(Math.round((baseBlockMin * mult) / 5) * 5, 30, 120)
      : baseBlockMin;

    // Place initially into first non-overlapping slot from wakeMin
    let st = nextStudyStart;
    let placedSlot = false;
    while (st + dur <= cutoffMin + 60) {
      const en = st + dur;
      const hit = blocks.find((existing) => existing.start < en && existing.end > st);
      if (!hit) {
        placedSlot = true;
        break;
      }
      st = hit.end + brkGap;
    }
    if (!placedSlot) st = Math.min(cutoffMin - dur, wakeMin + i * (dur + brkGap));

    blocks.push({
      id: makeId('st'),
      start: st,
      end: st + dur,
      orig: [st, st + dur],
      ideal: dur,
      baseIdeal: baseBlockMin,
      cat,
      unit: unitId,
      customSubject,
      stage: null,
      status: 'pending',
      elapsedSec: 0,
      title,
    });
    nextStudyStart = st + dur + brkGap;
  }

  return deOverlapBlocks(blocks);
}

export function buildDayTemplate(
  dayKey: string,
  track: TrackType,
  plan: PlanConfig,
  db: WorklogDB
): ScheduleBlock[] {
  if (db.routineBlueprint) {
    return buildDayFromBlueprint(dayKey, track, plan, db);
  }

  const sp = plan.special?.[dayKey];
  const dow = String(parseDateKey(dayKey).getDay());
  const tpl: TemplateSlot[] = sp
    ? sp[track] || sp.class || sp.home || []
    : track === 'home'
      ? plan.week.homeDays?.[dow] || plan.week.home || []
      : plan.week.class?.[dow] || [];

  const dayOff = Math.max(0, diffDays(plan.meta.start || getTodayKey(), dayKey));
  const unitPick = pickDayUnits(dayOff, tpl, plan, db);

  const vtDone = getAllBlocks(db).filter(
    (u) => u.cat === 'vtaper' && u.status === 'completed' && getBlockEffectiveSec(u) >= 900
  ).length;
  const vtStage =
    plan.vtaper[Math.min(plan.vtaper.length - 1, Math.floor(vtDone / 4))] ||
    plan.vtaper[0];
  const cfgYears = getConfiguredPaperYears(db);
  const paperYr = cfgYears[dayOff % cfgYears.length] ?? 2024;
  const times = parseTemplateRangeList(tpl.map((t) => t.time));

  return tpl.map((u, i) => {
    const picked = unitPick[i];
    const title = u.title
      .replace(/\{([mpc])\.(code|title)\}/g, (_, _k, prop: 'code' | 'title') =>
        picked ? String(picked[prop]) : ''
      )
      .replace(/\{paper\}/g, String(paperYr))
      .replace('{vt.stage}', String(vtStage ? vtStage.stage : 1))
      .replace('{vt.short}', vtStage ? vtStage.short : 'Body Training');

    const [st, en] = times[i] || [360 + i * 75, 420 + i * 75];
    return {
      id: `${dayKey}${track[0]}${i}`,
      start: st,
      end: en,
      orig: [st, en],
      ideal: Math.max(15, en - st),
      cat: u.cat,
      unit: picked ? picked.id : null,
      stage: u.cat === 'vtaper' ? (vtStage ? vtStage.stage : 1) : null,
      pin: u.pin ? true : undefined,
      status: 'pending',
      elapsedSec: 0,
      title,
    };
  });
}

export function hasAnyScheduleSource(db: WorklogDB, plan: PlanConfig): boolean {
  if (db.routineBlueprint) return true;
  if ((db.examCampaigns || []).length > 0) return true;
  if ((plan.week?.home || []).length > 0) return true;
  if (Object.values(plan.week?.class || {}).some((l) => Array.isArray(l) && l.length > 0)) return true;
  if (Object.values(plan.week?.homeDays || {}).some((l) => Array.isArray(l) && l.length > 0)) return true;
  if (Object.keys(plan.special || {}).length > 0) return true;
  return false;
}

export function ensureDayRecord(
  db: WorklogDB,
  dayKey: string,
  plan: PlanConfig
): DayRecord {
  const existing = db.days[dayKey];
  const track: TrackType = existing?.track || inferTrackForDate(dayKey, db);
  const day: DayRecord = existing
    ? existing
    : {
        track,
        intensity: db.intensity || 'normal',
        focus: db.focus || 'balanced',
      };
  day.track = track;

  if (!day[track] || day[track]!.length === 0) {
    day[track] = buildDayTemplate(dayKey, track, plan, db);
  }
  db.days[dayKey] = day;
  return day;
}

export function regenerateUpcomingFromBlueprint(
  db: WorklogDB,
  plan: PlanConfig,
  fromDayKey = getTodayKey()
): void {
  if (!db.routineBlueprint) return;
  const candidateKeys = new Set<string>([fromDayKey, addDays(fromDayKey, 1)]);
  for (const dk of Object.keys(db.days || {})) {
    if (dk >= fromDayKey) candidateKeys.add(dk);
  }

  for (const dk of Array.from(candidateKeys).sort()) {
    const existing = db.days[dk];
    const allExistingBlocks = existing ? [...(existing.class || []), ...(existing.home || [])] : [];
    const hasLockedWork = allExistingBlocks.some(
      (b) =>
        b.status === 'completed' ||
        b.status === 'running' ||
        b.status === 'paused' ||
        b.status === 'missed' ||
        b.custom ||
        b.campaignId
    );
    if (hasLockedWork) continue;

    const track = inferTrackForDate(dk, db);
    const otherTrack: TrackType = track === 'class' ? 'home' : 'class';
    const nextDay: DayRecord = existing
      ? {
          ...existing,
          track,
          cutoff: db.sleepCutoffMin,
        }
      : {
          track,
          intensity: db.intensity || 'normal',
          focus: db.focus || 'balanced',
          cutoff: db.sleepCutoffMin,
        };
    delete nextDay[otherTrack];
    nextDay[track] = buildDayFromBlueprint(dk, track, plan, db);
    db.days[dk] = nextDay;
  }
}

/**
 * Resets schedule edits on `fromDayKey` and clears/regenerates future planned
 * edits (`dk > fromDayKey`) while leaving past dates (`dk < fromDayKey`) untouched.
 */
export function resetTimelineFromDate(
  db: WorklogDB,
  plan: PlanConfig,
  fromDayKey: string,
  includeFuture = true
): { futureCleared: number } {
  const existing = ensureDayRecord(db, fromDayKey, plan);
  const activeTrack = existing.track || inferTrackForDate(fromDayKey, db);
  const list = existing[activeTrack] || [];

  const isLockedProgress = (b: ScheduleBlock) =>
    b.status === 'completed' || b.status === 'running' || b.status === 'missed';

  const hasAnyLockedToday = list.some(isLockedProgress);
  if (!hasAnyLockedToday) {
    // Full clean rebuild of `fromDayKey` from blueprint/template
    existing.intensity = db.intensity || 'normal';
    existing.focus = db.focus || 'balanced';
    delete existing.breakMin;
    delete existing.hardcoreHours;
    delete existing.cutoff;
    existing[activeTrack] = buildDayTemplate(fromDayKey, activeTrack, plan, db);
  } else {
    // Keep completed/running/missed work intact; restore pending/unscheduled template slots
    const templateBlocks = buildDayTemplate(fromDayKey, activeTrack, plan, db);
    const tplById = new Map(templateBlocks.map((t) => [t.id, t]));
    const cleaned: ScheduleBlock[] = [];

    for (const b of list) {
      if (isLockedProgress(b)) {
        cleaned.push(b);
        continue;
      }
      if (b.custom || b.id.startsWith('hc_')) {
        continue;
      }
      const tpl = tplById.get(b.id);
      if (tpl) {
        cleaned.push({
          ...tpl,
          elapsedSec: b.elapsedSec || 0,
          status: (b.elapsedSec || 0) > 0 ? 'paused' : 'pending',
        });
      } else {
        if (b.cat !== 'class_session' && b.cat !== 'free_time') {
          delete b.pin;
        }
        delete b.order;
        delete b.floorMin;
        delete b.was;
        delete b.reason;
        if (b.orig) {
          b.start = b.orig[0];
          b.end = b.orig[1];
        }
        b.status = (b.elapsedSec || 0) > 0 ? 'paused' : 'pending';
        cleaned.push(b);
      }
    }
    // Re-add any missing template blocks that were deleted on this day
    const presentIds = new Set(cleaned.map((x) => x.id));
    for (const tpl of templateBlocks) {
      if (!presentIds.has(tpl.id)) {
        cleaned.push(tpl);
      }
    }
    existing[activeTrack] = deOverlapBlocks(cleaned);
    delete existing.breakMin;
    delete existing.hardcoreHours;
    delete existing.cutoff;
    existing.intensity = db.intensity || 'normal';
    existing.focus = db.focus || 'balanced';
  }

  let futureCleared = 0;
  if (includeFuture) {
    for (const dk of Object.keys(db.days || {})) {
      if (dk <= fromDayKey) continue;
      const dayRec = db.days[dk];
      const blocks = [...(dayRec?.class || []), ...(dayRec?.home || [])];
      const hasLockedFuture = blocks.some(isLockedProgress);
      if (!hasLockedFuture) {
        delete db.days[dk];
        futureCleared += 1;
      } else {
        // Only strip custom/override pending edits on future days that happen to have locked work
        const trk = dayRec.track || inferTrackForDate(dk, db);
        const origList = dayRec[trk] || [];
        dayRec[trk] = origList.filter((b) => isLockedProgress(b) || (!b.custom && !b.id.startsWith('hc_')));
        delete dayRec.intensity;
        delete dayRec.focus;
        delete dayRec.breakMin;
        delete dayRec.hardcoreHours;
        delete dayRec.cutoff;
        futureCleared += 1;
      }
    }
    if (db.routineBlueprint) {
      regenerateUpcomingFromBlueprint(db, plan, addDays(fromDayKey, 1));
    }
  }

  return { futureCleared };
}

function isFixedAnchorBlock(b: ScheduleBlock): boolean {
  return (
    (!b.custom && (b.cat === 'class_session' || b.cat === 'free_time')) ||
    Boolean(b.pin) ||
    (!b.custom && /^\[FIXED CLASS\]|^\[SCHOOL\]|^\[FREE TIME\]/i.test(b.title || ''))
  );
}

function deOverlapBlocks(blocks: ScheduleBlock[]): ScheduleBlock[] {
  const sorted = [...blocks].sort((a, b) => a.start - b.start || a.end - b.end);
  const fixedReserved = sorted
    .filter((b) => !(b as { hiddenAnchor?: boolean }).hiddenAnchor && (b.status === 'completed' || isFixedAnchorBlock(b)))
    .map((b) => ({ start: b.start, end: b.end }));

  const placed: ScheduleBlock[] = [];
  let cursor = 0;

  for (const b of sorted) {
    if ((b as { hiddenAnchor?: boolean }).hiddenAnchor) continue;
    const isFixed = isFixedAnchorBlock(b);
    const dur = Math.max(10, b.end - b.start);

    if (b.status === 'completed' || isFixed) {
      placed.push(b);
      cursor = Math.max(cursor, b.end);
      continue;
    }

    if (b.status === 'unscheduled') {
      placed.push(b);
      continue;
    }

    const overlapsPlaced = placed.some(
      (p) =>
        p.status !== 'unscheduled' &&
        p.status !== 'missed' &&
        p.start < b.end &&
        p.end > b.start
    );
    const overlapsFixed = fixedReserved.some(
      (f) => f.start < b.end && f.end > b.start
    );

    if ((overlapsPlaced || overlapsFixed) && b.status !== 'missed') {
      let nextStart = Math.max(b.start, cursor + 5);
      for (let guard = 0; guard < 30; guard++) {
        const hitPlaced = placed.find(
          (p) =>
            p.status !== 'unscheduled' &&
            p.status !== 'missed' &&
            p.start < nextStart + dur &&
            p.end > nextStart
        );
        const hitFixed = fixedReserved.find(
          (f) => f.start < nextStart + dur && f.end > nextStart
        );
        const hit = hitPlaced || hitFixed;
        if (!hit) break;
        nextStart = Math.max(nextStart + 5, hit.end + 5);
      }
      placed.push({
        ...b,
        was: b.was || [b.start, b.end],
        start: nextStart,
        end: nextStart + dur,
      });
      cursor = Math.max(cursor, nextStart + dur);
    } else {
      placed.push(b);
      if (b.status !== 'missed') cursor = Math.max(cursor, b.end);
    }
  }
  return placed.sort((a, b) => a.start - b.start || a.end - b.end);
}

function sanitizeBlock(
  b: ScheduleBlock & { hiddenAnchor?: boolean },
  plan: PlanConfig,
  options: { preserveRunningTimers?: boolean } = {}
): ScheduleBlock | null {
  if (b.hiddenAnchor) return null;

  const copy: ScheduleBlock = { ...b };
  const origSpan = copy.orig
    ? Math.max(10, copy.orig[1] - copy.orig[0])
    : Math.max(10, copy.end - copy.start);
  const ideal = copy.ideal || origSpan;
  copy.ideal = ideal;

  // Fix misclassified blocks (e.g. Calisthenics tagged as maths_practice / cm07)
  if (/calisthenics|v-taper/i.test(copy.title) && copy.cat !== 'vtaper') {
    copy.cat = 'vtaper';
    copy.unit = null;
    copy.stage = copy.stage ?? 1;
  }

  // Clamp runaway timers (e.g. 51016s on 15m block, 44600s on 120m block, 34048s on 195m class)
  const maxReasonableSec = Math.max(ideal * 60 * 2.2, 4 * 3600);
  if ((copy.elapsedSec || 0) > maxReasonableSec) {
    const safeMin =
      copy.loggedMin && copy.loggedMin > 0 && copy.loggedMin <= ideal * 2
        ? copy.loggedMin
        : ideal;
    copy.elapsedSec = safeMin * 60;
    if (copy.status === 'completed') {
      copy.loggedMin = safeMin;
    }
  }

  // Keep valid active timers running across reloads; fold elapsed time safely if pausing stale/imported timers
  const preserveRunning = options.preserveRunningTimers !== false;
  if (copy.status === 'running') {
    const startedAt = copy.lastStartedAt;
    const now = Date.now();
    const validRecentStart =
      typeof startedAt === 'number' &&
      Number.isFinite(startedAt) &&
      now - startedAt >= -60_000 &&
      (copy.elapsedSec || 0) + Math.max(0, Math.floor((now - startedAt) / 1000)) <= maxReasonableSec;

    if (preserveRunning && validRecentStart) {
      // Keep running across reload with exact timestamp intact
      copy.lastStartedAt = Math.min(now, startedAt!);
    } else {
      if (typeof startedAt === 'number' && Number.isFinite(startedAt) && now > startedAt) {
        const deltaSec = Math.floor((now - startedAt) / 1000);
        copy.elapsedSec = Math.min(maxReasonableSec, Math.max(0, (copy.elapsedSec || 0) + deltaSec));
      }
      copy.status = 'paused';
      delete copy.lastStartedAt;
    }
  }

  // Active breaks & protected free time never carry missed XP paywalls or penalties
  if (copy.cat === 'adaptive_buffer' || copy.cat === 'free_time') {
    delete copy.needsTrade;
    delete copy.expired;
    delete copy.skippedAt;
    if (copy.status === 'missed') {
      copy.status = 'completed';
    }
  }

  // Repair corrupted/missing unit references for theory/study blocks
  if (
    copy.cat === 'maths_theory' ||
    copy.cat === 'physics_theory' ||
    copy.cat === 'chem_theory' ||
    (copy.cat === 'chem_practice' && !copy.unit)
  ) {
    const expectedSubj =
      copy.cat.startsWith('maths')
        ? 'maths'
        : copy.cat.startsWith('physics')
          ? 'physics'
          : 'chemistry';
    const currentUnit = plan.units.find((u) => u.id === copy.unit);
    const resolved = resolveUnitByText(plan.units, copy.unit, copy.title);
    if (resolved && resolved.subject === expectedSubj) {
      copy.unit = resolved.id;
    } else if (currentUnit && currentUnit.subject !== expectedSubj) {
      copy.unit = resolved?.subject === expectedSubj ? resolved.id : null;
    }
  }

  // Clean duplicate parenthetical text like "Real Numbers & Inequalities (Real Numbers & Inequalities)"
  copy.title = copy.title.replace(/\(([^()]+)\)\s*$/g, (full, inner: string) => {
    const before = copy.title.slice(0, copy.title.indexOf(full)).trim();
    if (before.toLowerCase().endsWith(inner.trim().toLowerCase())) {
      return '';
    }
    return full;
  }).trim();

  // Ensure valid category fallback
  if (copy.cat !== 'hobby' && copy.cat !== 'free_time' && !plan.categories[copy.cat as CategoryId]) {
    copy.cat = 'special_study';
  }

  return copy;
}

export function sanitizeWorklogDB(
  raw: Partial<WorklogDB>,
  plan: PlanConfig,
  options: { preserveRunningTimers?: boolean } = {}
): WorklogDB {
  const rawClasses = Array.isArray(raw.paperClasses) ? raw.paperClasses : [];
  const mergedClasses: PaperClassGroup[] = rawClasses.filter(
    (c): c is PaperClassGroup => Boolean(c && typeof c.id === 'string' && typeof c.name === 'string')
  );

  const labelByTerm = new Map(TERM_LABELS);
  const existingTerms = new Map<number, TermTestRecord>();
  if (Array.isArray(raw.termTests)) {
    for (const t of raw.termTests) {
      if (t && t.term >= 1 && t.term <= 6) {
        const hasAnyData = Boolean(
          t.date ||
            t.notes ||
            t.maths ||
            t.physics ||
            t.chemistry ||
            (Array.isArray(t.customSubjects) && t.customSubjects.length > 0)
        );
        if (hasAnyData) {
          existingTerms.set(t.term, {
            ...t,
            term: t.term,
            label: t.label || labelByTerm.get(t.term) || `Term ${t.term}`,
          });
        }
      }
    }
  }
  const mergedTerms = Array.from(existingTerms.values()).sort((a, b) => a.term - b.term);

  const db: WorklogDB = {
    language: raw.language === 'si' ? 'si' : 'en',
    days: {},
    theoryUnits: { ...(raw.theoryUnits || {}) },
    lessonChecks: { ...(raw.lessonChecks || {}) },
    unitMarks: { ...(raw.unitMarks || {}) },
    units: { ...(raw.units || {}) },
    intensity: raw.intensity || 'normal',
    focus: raw.focus || 'balanced',
    track: raw.track,
    breakMin: raw.breakMin,
    hardcoreHours: raw.hardcoreHours,
    sleepCutoffMin:
      typeof raw.sleepCutoffMin === 'number'
        ? clamp(Math.round(raw.sleepCutoffMin), 1260, 1680)
        : 1380, // 11:00 PM preferred sleep guardrail (up to 4:00 AM)
    soundMuted: raw.soundMuted,
    appearance: raw.appearance,
    rev: Number(raw.rev) || 1,
    updated: Number(raw.updated) || Date.now(),
    xpSpent: Number(raw.xpSpent) || 0,
    xpPenalty: Number(raw.xpPenalty) || 0,
    antiCheatLog: Array.isArray(raw.antiCheatLog) ? raw.antiCheatLog.slice(-60) : [],
    cutoffSeen: raw.cutoffSeen,
    paperLog: raw.paperLog || {},
    pastPapers: raw.pastPapers || {},
    paperClasses: mergedClasses.map((c) => ({
      ...c,
      entries: Array.isArray(c.entries) ? c.entries : [],
    })),
    termTests: mergedTerms,
    sprint: raw.sprint || { tags: {} },
    examCampaigns: Array.isArray(raw.examCampaigns) ? raw.examCampaigns : [],
    academicProfile: raw.academicProfile
      ? (() => {
          const ap = raw.academicProfile;
          const edu =
            ap.educationLevel === 'ol' ||
            ap.educationLevel === 'al' ||
            ap.educationLevel === 'university' ||
            ap.educationLevel === 'phd' ||
            ap.educationLevel === 'custom'
              ? ap.educationLevel
              : 'al';
          const normalizedSubjects = Array.isArray(ap.subjects)
            ? ap.subjects
                .map((s) => (s === 'combined_maths' ? 'maths' : String(s).trim()))
                .filter((s, i, arr) => Boolean(s) && arr.indexOf(s) === i)
            : [];
          const isLegacySingleMaths =
            !ap.educationLevel &&
            !ap.streamId &&
            (normalizedSubjects.length === 0 ||
              (normalizedSubjects.length === 1 && normalizedSubjects[0] === 'maths'));
          const finalSubjects = isLegacySingleMaths
            ? ['maths', 'physics', 'chemistry']
            : normalizedSubjects.length > 0
              ? normalizedSubjects
              : edu === 'al'
                ? ['maths', 'physics', 'chemistry']
                : ['Deep Work'];
          const streamId =
            ap.streamId === 'physical_science' ||
            ap.streamId === 'bio_science' ||
            ap.streamId === 'commerce' ||
            ap.streamId === 'technology' ||
            ap.streamId === 'arts' ||
            ap.streamId === 'custom'
              ? ap.streamId
              : 'physical_science';
          return {
            setupCompleted: Boolean(ap.setupCompleted),
            educationLevel: edu,
            streamId: edu === 'al' ? streamId : ap.streamId,
            streamOrProgram:
              ap.streamOrProgram ||
              (edu === 'ol'
                ? 'G.C.E. O/L'
                : edu === 'al'
                  ? 'Physical Science · G.C.E. A/L'
                  : edu === 'university'
                    ? 'Undergraduate Degree'
                    : edu === 'phd'
                      ? 'PhD & Research'
                      : 'Custom Learning Plan'),
            mathsPart: ap.mathsPart || 'all',
            subjects: finalSubjects,
            customSubjects: Array.isArray(ap.customSubjects)
              ? ap.customSubjects
                  .filter((c) => c && typeof c.name === 'string' && c.name.trim())
                  .map((c) => ({
                    id: String(c.id || c.name.trim()),
                    name: c.name.trim(),
                    weeklyTargetHours:
                      typeof c.weeklyTargetHours === 'number' ? c.weeklyTargetHours : undefined,
                  }))
              : undefined,
            updatedAt: ap.updatedAt,
          };
        })()
      : undefined,
    routineBlueprint: raw.routineBlueprint
      ? ((): RoutineBlueprint => {
          const bp = raw.routineBlueprint!;
          const btStyle: BodyTrainingStyle =
            bp.bodyTraining?.style && TRAINING_PRESETS[bp.bodyTraining.style]
              ? bp.bodyTraining.style
              : 'vtaper_calisthenics';
          const clampDays = (days?: number[]) =>
            Array.isArray(days)
              ? Array.from(new Set(days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)))
              : [1, 2, 3, 4, 5];
          const winValid = (w?: string): HobbyWindow =>
            w === 'morning' || w === 'afternoon' || w === 'evening' || w === 'any' ? w : 'any';
          const todayKey = getTodayKey();
          const upcoming = getUpcomingDefaultSitting(todayKey);
          const rawTargetDate = String(bp.targetExamDate || '').trim();
          const isStaleFallback =
            !rawTargetDate ||
            (rawTargetDate === '2026-08-03' && todayKey > '2026-08-03' && !bp.examYear);
          const resolvedTargetDate = isStaleFallback ? upcoming.targetExamDate : rawTargetDate;
          const resolvedExamYear =
            Number(bp.examYear) ||
            Number(resolvedTargetDate.slice(0, 4)) ||
            upcoming.examYear;
          const rawPaperStart = clamp(Number(bp.paperYearStart) || 2015, 1970, 2035);
          const rawPaperEnd = clamp(Number(bp.paperYearEnd) || 2026, rawPaperStart, 2035);

          return {
            wakeUpClassMin: clamp(Number(bp.wakeUpClassMin) || 360, 240, 720),
            wakeUpHomeMin: clamp(Number(bp.wakeUpHomeMin) || 420, 240, 720),
            goalTitle: String(bp.goalTitle || 'Personal Study Plan'),
            examYear: resolvedExamYear,
            targetExamDate: resolvedTargetDate,
            paperYearStart: rawPaperStart,
            paperYearEnd: rawPaperEnd,
            paperGoal: clamp(Math.round(Number(bp.paperGoal) || 120), 5, 500),
            studyBlockMin: bp.studyBlockMin === 45 || bp.studyBlockMin === 90 ? bp.studyBlockMin : 60,
            hasSchool: Boolean(bp.hasSchool),
            schoolLabel: String(bp.schoolLabel || 'School'),
            schoolDays: clampDays(bp.schoolDays),
            schoolStartMin: clamp(Number(bp.schoolStartMin) || 450, 300, 900),
            schoolEndMin: clamp(Number(bp.schoolEndMin) || 810, 360, 1140),
            recurringClasses: Array.isArray(bp.recurringClasses)
              ? bp.recurringClasses.map((c, idx) => ({
                  id: String(c.id || `cls_${idx}`),
                  title: String(c.title || 'Class Session'),
                  subject: String(c.subject || 'General'),
                  days: clampDays(c.days),
                  startMin: clamp(Number(c.startMin) || 900, 240, 1440),
                  durationMin: clamp(Number(c.durationMin) || 120, 30, 600),
                }))
              : [],
            freeTimes: Array.isArray(bp.freeTimes)
              ? bp.freeTimes.map((f, idx) => ({
                  id: String(f.id || `ft_${idx}`),
                  label: String(f.label || 'Free Time'),
                  days: clampDays(f.days),
                  startMin: clamp(Number(f.startMin) || 1200, 240, 1620),
                  durationMin: clamp(Number(f.durationMin) || 45, 15, 360),
                }))
              : [],
            hobbies: Array.isArray(bp.hobbies)
              ? bp.hobbies.map((h, idx) => ({
                  id: String(h.id || `hb_${idx}`),
                  title: String(h.title || 'Hobby'),
                  days: clampDays(h.days),
                  durationMin: clamp(Number(h.durationMin) || 45, 15, 240),
                  preferredWindow: winValid(h.preferredWindow),
                  startMin: typeof h.startMin === 'number' ? h.startMin : undefined,
                }))
              : [],
            bodyTraining: {
              enabled: bp.bodyTraining ? Boolean(bp.bodyTraining.enabled) && btStyle !== 'none' : true,
              style: btStyle,
              title: String(bp.bodyTraining?.title || TRAINING_PRESETS[btStyle].defaultTitle),
              days: clampDays(bp.bodyTraining?.days || TRAINING_PRESETS[btStyle].defaultDays),
              durationMin: clamp(Number(bp.bodyTraining?.durationMin ?? TRAINING_PRESETS[btStyle].defaultDurationMin), 0, 180),
              preferredStartMin: clamp(Number(bp.bodyTraining?.preferredStartMin ?? TRAINING_PRESETS[btStyle].defaultStartMin), 240, 1500),
              exercises: Array.isArray(bp.bodyTraining?.exercises)
                ? bp.bodyTraining.exercises.map((ex) => ({
                    name: String(ex.name || ''),
                    prescription: String(ex.prescription || ''),
                    cue: String(ex.cue || ''),
                  }))
                : TRAINING_PRESETS[btStyle].exercises.map((e) => ({ ...e })),
            },
            autoAdaptEnabled: bp.autoAdaptEnabled !== false,
          };
        })()
      : undefined,
    enabledTools: Array.isArray(raw.enabledTools)
      ? Array.from(new Set(raw.enabledTools.map((s) => String(s).trim()).filter(Boolean)))
      : undefined,
    formulaCards: Array.isArray(raw.formulaCards)
      ? raw.formulaCards
          .filter((f) => f && typeof f.title === 'string' && typeof f.formula === 'string')
          .slice(0, 200)
          .map((f, idx) => ({
            id: String(f.id || `fc_${idx}`),
            subject: String(f.subject || 'general').slice(0, 40),
            tags: Array.isArray(f.tags) ? f.tags.slice(0, 8).map((t) => String(t).slice(0, 32)) : undefined,
            educationLevels: Array.isArray(f.educationLevels) ? f.educationLevels : undefined,
            title: String(f.title).slice(0, 120),
            formula: String(f.formula).slice(0, 800),
            latex: typeof f.latex === 'string' ? f.latex.slice(0, 800) : undefined,
            equationKey: typeof f.equationKey === 'string' ? f.equationKey.slice(0, 80) : undefined,
            note: typeof f.note === 'string' ? f.note.slice(0, 400) : undefined,
            pinned: Boolean(f.pinned),
            custom: f.custom !== false,
            updatedAt: Number(f.updatedAt) || Date.now(),
          }))
      : undefined,
    distractions: Array.isArray(raw.distractions)
      ? raw.distractions
          .filter((d) => d && typeof d.text === 'string' && d.text.trim())
          .slice(0, 200)
          .map((d, idx) => ({
            id: String(d.id || `dj_${idx}`),
            text: String(d.text).trim().slice(0, 240),
            createdAt: Number(d.createdAt) || Date.now(),
            resolved: Boolean(d.resolved),
          }))
      : undefined,
    mockExamSets: Array.isArray(raw.mockExamSets)
      ? raw.mockExamSets
          .filter((s) => s && typeof s.title === 'string' && Array.isArray(s.questions) && s.questions.length > 0)
          .slice(0, 50)
          .map((s, idx) => ({
            id: String(s.id || `mes_${idx}`),
            title: String(s.title).slice(0, 140),
            subject: String(s.subject || 'General').slice(0, 60),
            educationLevels: Array.isArray(s.educationLevels) ? s.educationLevels : undefined,
            durationMin: clamp(Math.round(Number(s.durationMin) || 20), 1, 300),
            custom: Boolean(s.custom),
            questions: s.questions
              .filter((q) => q && typeof q.prompt === 'string' && Array.isArray(q.options) && q.options.length >= 2)
              .slice(0, 200)
              .map((q, qIdx) => ({
                id: String(q.id || `meq_${qIdx}`),
                topic: String(q.topic || 'General').slice(0, 80),
                prompt: String(q.prompt).slice(0, 1000),
                options: q.options.slice(0, 8).map((o) => String(o).slice(0, 400)),
                correctIndex: clamp(Math.round(Number(q.correctIndex) || 0), 0, q.options.length - 1),
                explanation: typeof q.explanation === 'string' ? q.explanation.slice(0, 600) : undefined,
              })),
          }))
      : undefined,
    mockExamResults: Array.isArray(raw.mockExamResults)
      ? raw.mockExamResults
          .filter((r) => r && typeof r.title === 'string' && Number.isFinite(Number(r.total)))
          .slice(0, 100)
          .map((r, idx) => ({
            id: String(r.id || `mer_${idx}`),
            setId: String(r.setId || ''),
            title: String(r.title).slice(0, 140),
            subject: String(r.subject || 'General').slice(0, 60),
            score: Math.max(0, Math.round(Number(r.score) || 0)),
            total: Math.max(1, Math.round(Number(r.total) || 1)),
            pct: clamp(Math.round(Number(r.pct) || 0), 0, 100),
            durationSec: Math.max(0, Math.round(Number(r.durationSec) || 0)),
            takenAt: Number(r.takenAt) || Date.now(),
            byTopic: Array.isArray(r.byTopic)
              ? r.byTopic.map((bt) => ({
                  topic: String(bt.topic || 'General'),
                  correct: Math.max(0, Math.round(Number(bt.correct) || 0)),
                  total: Math.max(1, Math.round(Number(bt.total) || 1)),
                }))
              : [],
          }))
      : undefined,
    mistakeNotebook: Array.isArray(raw.mistakeNotebook)
      ? raw.mistakeNotebook
          .filter((m) => m && typeof m.prompt === 'string')
          .slice(0, 200)
          .map((m, idx) => ({
            id: String(m.id || `mk_${idx}`),
            subject: String(m.subject || 'General').slice(0, 40),
            topic: String(m.topic || 'General').slice(0, 60),
            prompt: String(m.prompt).slice(0, 400),
            userAns: String(m.userAns ?? '').slice(0, 80),
            expectedAns: String(m.expectedAns ?? '').slice(0, 80),
            errorType: m.errorType || 'concept_gap',
            reason: String(m.reason || '').slice(0, 240),
            seed: typeof m.seed === 'number' ? m.seed : undefined,
            createdAt: Number(m.createdAt) || Date.now(),
          }))
      : undefined,
    fsrsCards: Array.isArray(raw.fsrsCards)
      ? raw.fsrsCards
          .filter((c) => c && typeof c.front === 'string' && typeof c.back === 'string')
          .slice(0, 400)
          .map((c, idx) => ({
            id: String(c.id || `fsrs_${idx}`),
            subject: String(c.subject || 'General').slice(0, 40),
            tags: Array.isArray(c.tags) ? c.tags.slice(0, 8).map((t) => String(t).slice(0, 32)) : undefined,
            front: String(c.front).slice(0, 500),
            back: String(c.back).slice(0, 500),
            stability: Math.max(0.1, Number(c.stability) || 0.4),
            difficulty: clamp(Number(c.difficulty) || 5, 1, 10),
            elapsedDays: Math.max(0, Number(c.elapsedDays) || 0),
            scheduledDays: Math.max(0, Number(c.scheduledDays) || 0),
            reps: Math.max(0, Math.round(Number(c.reps) || 0)),
            lapses: Math.max(0, Math.round(Number(c.lapses) || 0)),
            state: c.state || 'new',
            dueAt: Number(c.dueAt) || Date.now(),
            lastReviewedAt: typeof c.lastReviewedAt === 'number' ? c.lastReviewedAt : undefined,
          }))
      : undefined,
    mentalMathElo: raw.mentalMathElo
      ? {
          arithmetic: clamp(Math.round(Number(raw.mentalMathElo.arithmetic) || 1200), 600, 2600),
          squares: clamp(Math.round(Number(raw.mentalMathElo.squares) || 1200), 600, 2600),
          logs: clamp(Math.round(Number(raw.mentalMathElo.logs) || 1200), 600, 2600),
          units: clamp(Math.round(Number(raw.mentalMathElo.units) || 1200), 600, 2600),
        }
      : undefined,
    confidenceSamples: Array.isArray(raw.confidenceSamples)
      ? raw.confidenceSamples
          .filter((s) => s && Number.isFinite(Number(s.confidencePct)))
          .slice(-300)
          .map((s, idx) => ({
            id: String(s.id || `cf_${idx}`),
            domain: s.domain || 'practice',
            confidencePct: clamp(Math.round(Number(s.confidencePct)), 0, 100),
            correct: Boolean(s.correct),
            ts: Number(s.ts) || Date.now(),
          }))
      : undefined,
    auditChain: Array.isArray(raw.auditChain)
      ? raw.auditChain
          .filter((a) => a && typeof a.hash === 'string')
          .slice(-500)
      : undefined,
    cognitiveAutoPilot: Boolean(raw.cognitiveAutoPilot),
    autoPilotLog: Array.isArray(raw.autoPilotLog)
      ? raw.autoPilotLog
          .filter((d) => d && typeof d.id === 'string' && typeof d.actionTitle === 'string')
          .slice(-40)
      : undefined,
    nOf1Trials: Array.isArray(raw.nOf1Trials)
      ? raw.nOf1Trials
          .filter((t) => t && (t.arm === 'binaural_40hz' || t.arm === 'control') && Number.isFinite(Number(t.scorePct)))
          .slice(-120)
      : undefined,
    schemaVersion: 2,
    tourCompleted: Boolean(raw.tourCompleted),
    ...(typeof raw.autosaveEnabled === 'boolean' ? { autosaveEnabled: raw.autosaveEnabled } : {}),
    ...(typeof raw.experimentalFeaturesEnabled === 'boolean'
      ? { experimentalFeaturesEnabled: raw.experimentalFeaturesEnabled }
      : {}),
    ...(Array.isArray(raw.portalBookmarks)
      ? {
          portalBookmarks: raw.portalBookmarks
            .filter((b) => b && typeof b.id === 'string' && typeof b.label === 'string' && isSafeHttpUrl(b.url))
            .slice(0, 24)
            .map((b) => ({
              id: b.id.slice(0, 48),
              label: b.label.trim().slice(0, 48) || 'App',
              url: b.url.trim(),
              mode: (b.mode === 'embed' ? 'embed' : 'capture') as 'capture' | 'embed',
            })),
        }
      : {}),
    ...(Array.isArray(raw.dictionarySavedWords)
      ? {
          dictionarySavedWords: Array.from(
            new Set(
              raw.dictionarySavedWords
                .filter((w): w is string => typeof w === 'string')
                .map((w) => w.trim().toLowerCase().slice(0, 64))
                .filter((w) => /^[a-z][a-z\s'-]{0,63}$/.test(w))
            )
          ).slice(0, 200),
        }
      : {}),
    ...(raw.parakeetVoiceConfig && typeof raw.parakeetVoiceConfig === 'object'
      ? {
          parakeetVoiceConfig: {
            variant: (raw.parakeetVoiceConfig.variant === 'webgpu-hybrid'
              ? 'webgpu-hybrid'
              : 'wasm-int8') as 'wasm-int8' | 'webgpu-hybrid',
            inputMode: (raw.parakeetVoiceConfig.inputMode === 'hold' ? 'hold' : 'toggle') as
              | 'toggle'
              | 'hold',
            autoCopy: Boolean(raw.parakeetVoiceConfig.autoCopy),
            ...(typeof raw.parakeetVoiceConfig.deviceId === 'string' &&
            raw.parakeetVoiceConfig.deviceId.trim()
              ? { deviceId: raw.parakeetVoiceConfig.deviceId.trim().slice(0, 128) }
              : {}),
          },
        }
      : {}),
    userProfile: raw.userProfile && typeof raw.userProfile === 'object'
      ? (() => {
          const displayName =
            typeof raw.userProfile!.displayName === 'string'
              ? raw.userProfile!.displayName.trim().slice(0, 40) || undefined
              : undefined;
          const targetTrackNote =
            typeof raw.userProfile!.targetTrackNote === 'string'
              ? raw.userProfile!.targetTrackNote.trim().slice(0, 80) || undefined
              : undefined;
          const bio =
            typeof raw.userProfile!.bio === 'string'
              ? raw.userProfile!.bio.trim().slice(0, 200) || undefined
              : undefined;
          const avatarDataUrl = isSafeAvatarDataUrl(raw.userProfile!.avatarDataUrl)
            ? raw.userProfile!.avatarDataUrl.trim()
            : undefined;
          if (!displayName && !targetTrackNote && !bio && !avatarDataUrl) {
            return undefined;
          }
          return {
            ...(displayName ? { displayName } : {}),
            ...(targetTrackNote ? { targetTrackNote } : {}),
            ...(bio ? { bio } : {}),
            ...(avatarDataUrl ? { avatarDataUrl } : {}),
          };
        })()
      : undefined,
    paperAttempts: Array.isArray(raw.paperAttempts)
      ? raw.paperAttempts
          .filter((p) => p && typeof p.id === 'string' && typeof p.paperTitle === 'string')
          .slice(0, 300)
      : undefined,
    omrAttempts: Array.isArray(raw.omrAttempts)
      ? raw.omrAttempts
          .filter((o) => o && typeof o.id === 'string' && typeof o.title === 'string')
          .slice(0, 300)
      : undefined,
  };

  for (const u of plan.units) {
    if (db.units[u.id] === undefined) db.units[u.id] = false;
  }

  for (const [dayKey, dayVal] of Object.entries(raw.days || {})) {
    if (!dayVal) continue;
    const cleanDay: DayRecord = {
      ...dayVal,
      track: dayVal.track || inferTrackForDate(dayKey, db),
      extraFullPapers:
        dayVal.extraFullPapers !== undefined
          ? Math.max(0, Math.round(Number(dayVal.extraFullPapers) || 0))
          : undefined,
      questionsDone:
        dayVal.questionsDone !== undefined
          ? Math.max(0, Math.round(Number(dayVal.questionsDone) || 0))
          : undefined,
      paperSections: dayVal.paperSections
        ? {
            mcq: {
              ...dayVal.paperSections.mcq,
              papers: Math.max(0, Math.round(Number(dayVal.paperSections.mcq?.papers) || 0)),
            },
            structured: {
              ...dayVal.paperSections.structured,
              papers: Math.max(0, Math.round(Number(dayVal.paperSections.structured?.papers) || 0)),
            },
            essay: {
              ...dayVal.paperSections.essay,
              papers: Math.max(0, Math.round(Number(dayVal.paperSections.essay?.papers) || 0)),
            },
          }
        : undefined,
    };
    if (Array.isArray(dayVal.class)) {
      const cleaned = dayVal.class
        .map((b) => sanitizeBlock(b, plan, options))
        .filter((b): b is ScheduleBlock => Boolean(b));
      cleanDay.class = deOverlapBlocks(cleaned);
    }
    if (Array.isArray(dayVal.home)) {
      const cleaned = dayVal.home
        .map((b) => sanitizeBlock(b, plan, options))
        .filter((b): b is ScheduleBlock => Boolean(b));
      cleanDay.home = deOverlapBlocks(cleaned);
    }
    db.days[dayKey] = cleanDay;
  }

  // Enforce at most one running block across the entire DB (keep the most recently started)
  const runningEntries: Array<{ blk: ScheduleBlock; startedAt: number }> = [];
  for (const d of Object.values(db.days)) {
    for (const b of [...(d.class || []), ...(d.home || [])]) {
      if (b.status === 'running') {
        runningEntries.push({ blk: b, startedAt: Number(b.lastStartedAt) || 0 });
      }
    }
  }
  if (runningEntries.length > 1) {
    runningEntries.sort((a, b) => b.startedAt - a.startedAt);
    for (let i = 1; i < runningEntries.length; i++) {
      const stale = runningEntries[i].blk;
      delete stale.lastStartedAt;
      if (stale.cat === 'adaptive_buffer') {
        stale.status = 'completed';
        stale.completedAt = new Date().toISOString();
        delete stale.brk;
        delete stale.brkStartAt;
        delete stale.brkEndAt;
      } else {
        stale.status = 'paused';
      }
    }
  }

  // Re-sync mastery flags (>90% rule)
  for (const u of plan.units) {
    db.units[u.id] = calcUnitStats(db, u.id).mastered;
  }

  return db;
}

/** Resets all execution logs, XP counters, marks, notes & history while keeping scheduled plans & appearance */
export function resetLogsOnly(db: WorklogDB, plan: PlanConfig): WorklogDB {
  const today = getTodayKey();
  const nextDays: Record<string, DayRecord> = {};

  for (const [dk, dayVal] of Object.entries(db.days || {})) {
    if (dk < today) continue;
    const cleanTrack = (list?: ScheduleBlock[]) =>
      (list || []).map((b) => {
        const clean: ScheduleBlock = {
          ...b,
          status: 'pending',
          elapsedSec: 0,
        };
        delete clean.lastStartedAt;
        delete clean.loggedMin;
        delete clean.completedAt;
        delete clean.skippedAt;
        delete clean.undoneAt;
        delete clean.expired;
        delete clean.needsTrade;
        delete clean.traded;
        delete clean.brk;
        delete clean.brkStartAt;
        delete clean.brkEndAt;
        return clean;
      });

    nextDays[dk] = {
      track: dayVal.track,
      intensity: dayVal.intensity,
      focus: dayVal.focus,
      cutoff: dayVal.cutoff,
      breakMin: dayVal.breakMin,
      hardcoreHours: dayVal.hardcoreHours,
      class: dayVal.class ? cleanTrack(dayVal.class) : undefined,
      home: dayVal.home ? cleanTrack(dayVal.home) : undefined,
    };
  }

  const nextUnits: Record<string, boolean> = {};
  for (const u of plan.units) nextUnits[u.id] = false;

  const clearedClasses = (db.paperClasses || []).map((c) => ({ ...c, entries: [] }));

  const clearedDb: WorklogDB = {
    ...db,
    days: nextDays,
    theoryUnits: {},
    lessonChecks: {},
    unitMarks: {},
    units: nextUnits,
    xpSpent: 0,
    xpPenalty: 0,
    antiCheatLog: [],
    paperLog: {},
    pastPapers: {},
    paperClasses: clearedClasses,
    termTests: [],
    sprint: { tags: {} },
  };
  if (hasAnyScheduleSource(clearedDb, plan)) {
    ensureDayRecord(clearedDb, today, plan);
  }
  return clearedDb;
}

/** Resets all day plans, custom schedules, and exam sprints back to clean defaults while keeping logged marks & history */
export function resetPlansOnly(db: WorklogDB, plan: PlanConfig): WorklogDB {
  const today = getTodayKey();
  const nextDays: Record<string, DayRecord> = {};

  for (const [dk, dayVal] of Object.entries(db.days || {})) {
    if (dk < today) {
      nextDays[dk] = dayVal;
    }
  }

  const resetDb: WorklogDB = {
    ...db,
    days: nextDays,
    intensity: 'normal',
    focus: 'balanced',
    breakMin: undefined,
    hardcoreHours: undefined,
    examCampaigns: [],
  };
  if (hasAnyScheduleSource(resetDb, plan)) {
    ensureDayRecord(resetDb, today, plan);
  }
  return resetDb;
}
