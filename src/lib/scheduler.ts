import type {
  AdaptiveInsights,
  CategoryId,
  DayRecord,
  FocusMode,
  IntensityMode,
  PlanConfig,
  ScheduleBlock,
  ScheduleWarning,
  TrackType,
  WorklogDB,
} from '../types.ts';
import {
  computeAdaptiveInsights,
  computeBjorkInterleavingBonus,
  computeCircadianUltradianFactor,
  computeZpdPriorityBoost,
  getWakeMinForTrack,
} from './studyEngine.ts';
import { ensureDayRecord } from './migrate.ts';
import { addDays, diffDays, formatMin12, getNowMinutes, getTodayKey, inferTrackForDate } from './time.ts';
import { getBlockLiveSec, getMinCompleteSec, isPaperBlock } from './xp.ts';

const CAT_BASE_PRIORITY: Record<string, number> = {
  maths_practice: 102,
  physics_practice: 100,
  chem_practice: 98,
  class_session: 96,
  special_study: 94,
  maths_theory: 95,
  physics_theory: 93,
  chem_theory: 91,
  recall: 76,
  vtaper: 74,
  english: 45,
  hobby: 38,
  walk: 35,
  adaptive_buffer: 20,
  free_time: 10,
};

export function isImmutableClass(b: ScheduleBlock): boolean {
  if (b.custom) return false;
  return (
    b.cat === 'class_session' ||
    b.cat === 'free_time' ||
    /^\[FIXED CLASS\]|^\[SCHOOL\]|^\[FREE TIME\]/i.test(b.title || '')
  );
}

export function isFixedAnchor(b: ScheduleBlock): boolean {
  return isImmutableClass(b) || Boolean(b.pin);
}

export function getEffectiveIntensity(day: DayRecord | undefined, db: WorklogDB): IntensityMode {
  return day?.intensity || db.intensity || 'normal';
}

export function getEffectiveFocus(day: DayRecord | undefined, db: WorklogDB): FocusMode {
  return day?.focus || db.focus || 'balanced';
}

export function getEffectiveBreakMin(
  day: DayRecord | undefined,
  db: WorklogDB,
  plan: PlanConfig
): number {
  const custom = day?.breakMin ?? db.breakMin;
  if (custom !== undefined && custom !== null && Number.isFinite(custom)) {
    return Math.max(3, Math.min(60, Math.round(custom)));
  }
  const mode = getEffectiveIntensity(day, db);
  return plan.scheduler.modeBreaks[mode] ?? (mode === 'light' ? 25 : mode === 'hard' ? 5 : 15);
}

export function getPreferredSleepCutoff(day: DayRecord | undefined, db: WorklogDB): number {
  return day?.cutoff ?? db.sleepCutoffMin ?? 1380; // 11:00 PM default
}

export interface DayCapacityInfo {
  wakeMin: number;
  fixedClassMin: number;
  maxFreeHours: number;
  scheduledFlexMin: number;
  recommendedCapMin: number;
  hardcoreHours: number | null;
  effectiveCutoff: number;
  remainingWallMin: number;
  cutoffPassed: boolean;
}

function sumFreeMinutesInRange(
  rangeStart: number,
  rangeEnd: number,
  occupied: Array<[number, number]>
): number {
  if (rangeEnd <= rangeStart) return 0;
  const clamped = occupied
    .map(([s, e]): [number, number] => [Math.max(rangeStart, s), Math.min(rangeEnd, e)])
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0]);

  const merged: Array<[number, number]> = [];
  for (const [s, e] of clamped) {
    if (merged.length === 0 || s > merged[merged.length - 1][1]) {
      merged.push([s, e]);
    } else {
      merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], e);
    }
  }

  let free = rangeEnd - rangeStart;
  for (const [s, e] of merged) {
    free -= e - s;
  }
  return Math.max(0, free);
}

export function getDayCapacityInfo(
  dayKey: string,
  day: DayRecord | undefined,
  db: WorklogDB,
  plan: PlanConfig
): DayCapacityInfo {
  const track: TrackType = day?.track || inferTrackForDate(dayKey, db);
  const blocks = day?.[track] || [];
  const intensity = getEffectiveIntensity(day, db);

  const isToday = dayKey === getTodayKey();
  const nowMin = isToday ? getNowMinutes(dayKey) : 0;
  const wakeMin = getWakeMinForTrack(track, db);
  const effectiveStartMin = isToday ? Math.max(wakeMin, nowMin) : wakeMin;

  const fixedClassMin = blocks
    .filter((b) => isImmutableClass(b) && b.status !== 'missed')
    .reduce((acc, b) => acc + Math.max(0, b.end - b.start), 0);

  const prefCutoff = getPreferredSleepCutoff(day, db);
  const hardCeiling = Math.min(Math.max(plan.scheduler.cutoff || 1680, 1680), prefCutoff);
  const cutoffPassed = isToday && hardCeiling <= effectiveStartMin;

  // Compute exact non-overlapping free intervals from effectiveStartMin to hardCeiling.
  // Note: already-completed blocks do NOT block remaining free time even if their planned
  // slot ended later in the day, because completed tasks free up remaining time when packed.
  const occupiedIntervals: Array<[number, number]> = [];
  for (const b of blocks) {
    if (b.status === 'missed') continue;
    if (isImmutableClass(b)) {
      occupiedIntervals.push([b.start, b.end]);
    } else if (b.status === 'running') {
      const remStart = Math.max(effectiveStartMin, b.start);
      const remEnd = Math.max(remStart, b.end);
      occupiedIntervals.push([remStart, remEnd]);
    }
  }

  const remainingWallMin = sumFreeMinutesInRange(
    effectiveStartMin,
    hardCeiling,
    occupiedIntervals
  );

  const doneOrRunningFlexMin = blocks
    .filter(
      (b) =>
        !isImmutableClass(b) &&
        b.cat !== 'free_time' &&
        b.cat !== 'hobby' &&
        (b.status === 'completed' || b.status === 'running')
    )
    .reduce((acc, b) => acc + Math.max(0, b.end - b.start), 0);

  // Reserve ~10% for breaks between blocks
  const remainingStudyRoomMin = Math.floor(remainingWallMin * 0.9);
  const maxFreeHours = Math.max(
    1,
    Math.min(20, Math.floor((doneOrRunningFlexMin + remainingStudyRoomMin) / 60))
  );

  const scheduledFlexMin = blocks
    .filter(
      (b) =>
        !isImmutableClass(b) &&
        b.cat !== 'free_time' &&
        b.cat !== 'hobby' &&
        b.status !== 'missed' &&
        b.status !== 'unscheduled'
    )
    .reduce((acc, b) => acc + Math.max(0, b.end - b.start), 0);

  const recommendedCapMin = track === 'class' ? 360 : 540; // 6h school day / 9h home day
  const rawHc = day?.hardcoreHours ?? db.hardcoreHours ?? null;
  const hardcoreHours =
    intensity === 'hard' && rawHc !== null
      ? Math.max(1, Math.min(maxFreeHours, Math.round(rawHc)))
      : intensity === 'hard'
        ? Math.min(maxFreeHours, track === 'class' ? 5 : 9)
        : null;

  const effectiveCutoff = hardCeiling;

  return {
    wakeMin,
    fixedClassMin,
    maxFreeHours,
    scheduledFlexMin,
    recommendedCapMin,
    hardcoreHours,
    effectiveCutoff,
    remainingWallMin,
    cutoffPassed,
  };
}

function scoreBlockPriority(
  b: ScheduleBlock,
  intensity: IntensityMode,
  focus: FocusMode,
  dayKey: string,
  nowMin: number,
  plan: PlanConfig,
  insights?: AdaptiveInsights | null,
  autoAdaptEnabled = false,
  db?: WorklogDB,
  recentPlacedCats: Array<CategoryId | string> = []
): number {
  let s = CAT_BASE_PRIORITY[b.cat] ?? 50;
  const cf = plan.scheduler.cats[b.cat];
  const isPap = isPaperBlock(b, plan);
  const isTh = /_theory$/.test(b.cat) || (b.cat === 'special_study' && /theory|deep study/i.test(b.title));

  if (isPap) s += 14;
  if (b.status === 'paused') s += 15;
  if (b.custom) s += 10;
  if (b.campaignId) s += isPap ? 45 : 26;
  if (dayKey <= plan.meta.theoryDeadline && isTh) s += 18;

  if (autoAdaptEnabled && insights) {
    s += insights.focusBoosts[b.cat] ?? 0;
    const nowWin = nowMin < 720 ? 'morning' : nowMin < 1080 ? 'afternoon' : 'evening';
    if (insights.bestWindow === nowWin && (isTh || isPap || b.cat === 'special_study')) {
      s += 8;
    }
  }

  // Research-based procedural adjustments:
  // 1) Borbely Circadian + Kleitman 90-min BRAC ultradian efficiency modulates cognitively demanding study blocks
  if (isTh || isPap || b.cat === 'special_study') {
    const peakHr =
      insights?.bestWindow === 'evening' ? 19 : insights?.bestWindow === 'afternoon' ? 15.5 : 9.5;
    const bio = computeCircadianUltradianFactor(b.start || nowMin, 0, peakHr);
    s += Math.round((bio - 0.95) * 32);
  }
  // 2) Bjork desirable-difficulty cross-subject interleaving
  s += computeBjorkInterleavingBonus(b.cat, recentPlacedCats);
  // 3) Vygotsky ZPD mastery band (45-88%) + overdue FSRS cards + exam proximity
  if (db) {
    const subj = b.customSubject || plan.categories[b.cat]?.subj;
    s += computeZpdPriorityBoost(b.unit, db, subj, dayKey);
  }

  if (intensity === 'hard') {
    if (isTh || isPap || b.cat === 'special_study') s += 15;
    if (b.cat === 'walk' || b.cat === 'english' || b.cat === 'hobby') s -= 20;
  } else if (intensity === 'light') {
    if (b.cat === 'walk' || b.cat === 'english') s -= 40;
    if (b.cat === 'vtaper') s -= 10;
  }

  if (focus === 'theory') {
    if (isTh) s += 45;
    if (b.cat === 'recall') s += 15;
    if (isPap) s -= 35;
  } else if (focus === 'paper') {
    if (isPap) s += 42;
    if (isTh) s -= 25;
  } else if (focus === 'workout') {
    if (b.cat === 'vtaper' || b.cat === 'walk') s += 55;
  } else if (focus === 'balanced' && dayKey <= plan.meta.theoryDeadline && isTh) {
    s += 16;
  }

  if (cf?.softWindow && cf.window && nowMin > cf.window[1] && focus !== 'workout') {
    s = Math.round(s * (cf.latePenalty ?? 0.4));
  }
  return s;
}

export function packDaySchedule(
  dayKey: string,
  db: WorklogDB,
  plan: PlanConfig,
  options: { pullFromNow?: boolean } = {}
): { placed: number; dropped: number } {
  const day = ensureDayRecord(db, dayKey, plan);
  const track = day.track;
  const list = day[track] || [];
  const isToday = dayKey === getTodayKey();
  const capInfo = getDayCapacityInfo(dayKey, day, db, plan);
  const nowMin = isToday ? getNowMinutes(dayKey) : capInfo.wakeMin;
  const pullNow = Boolean(options.pullFromNow);

  const intensity = getEffectiveIntensity(day, db);
  const focus = getEffectiveFocus(day, db);
  const buf = getEffectiveBreakMin(day, db, plan);
  const autoAdapt = db.routineBlueprint ? db.routineBlueprint.autoAdaptEnabled !== false : false;
  const insights = autoAdapt ? computeAdaptiveInsights(db, plan) : null;
  const packCeiling =
    intensity === 'hard' ? capInfo.effectiveCutoff : Math.max(capInfo.effectiveCutoff, 1440);

  // Locked intervals: completed blocks in active range, running block, fixed anchors (class/free_time/pin)
  const lockedIntervals: Array<[number, number]> = [];
  for (const b of list) {
    if (b.status === 'running') {
      lockedIntervals.push([Math.min(b.start, nowMin), Math.max(b.end, nowMin)]);
    } else if (b.status === 'completed') {
      const recoveryEnd = b.brk && b.brk[1] > nowMin ? b.brk[1] : b.end;
      lockedIntervals.push([b.start, Math.max(b.end, recoveryEnd)]);
    } else if (isFixedAnchor(b) && b.status !== 'missed') {
      // Give 15m recovery/commute gap after long >= 180m school/class blocks; don't steal pre-class wake slots
      const preBuffer = isImmutableClass(b) ? 0 : buf;
      const postRecovery =
        b.cat === 'free_time'
          ? 5
          : isImmutableClass(b) && b.end - b.start >= 180
            ? 15
            : buf;
      lockedIntervals.push([Math.max(0, b.start - preBuffer), b.end + postRecovery]);
    }
  }

  // Merge locked intervals and build free gaps starting from nowMin
  const sortedLocked = lockedIntervals.sort((a, b) => a[0] - b[0]);
  const gaps: Array<[number, number]> = [];
  let cursor = nowMin;
  for (const [l0, l1] of sortedLocked) {
    if (l1 <= cursor) continue;
    if (l0 > cursor) {
      gaps.push([cursor, Math.min(l0, packCeiling)]);
    }
    cursor = Math.max(cursor, l1);
    if (cursor >= packCeiling) break;
  }
  if (cursor < packCeiling) {
    gaps.push([cursor, packCeiling]);
  }

  const recentCompletedCats = list
    .filter((b) => b.status === 'completed' || b.status === 'running')
    .map((b) => b.cat)
    .slice(-2);

  // Gather movable candidate blocks
  const candidates = list
    .filter(
      (b) =>
        ['pending', 'paused', 'unscheduled'].includes(b.status) && !isFixedAnchor(b)
    )
    .map((b) => {
      let ideal =
        b.ideal ||
        (b.orig ? Math.max(15, b.orig[1] - b.orig[0]) : Math.max(15, b.end - b.start));
      if (
        autoAdapt &&
        insights &&
        insights.categoryMultipliers[b.cat] &&
        !b.custom &&
        (b.elapsedSec || 0) === 0 &&
        b.loggedMin === undefined &&
        b.cat !== 'class_session' &&
        b.cat !== 'free_time'
      ) {
        if (!b.baseIdeal) b.baseIdeal = ideal;
        ideal = Math.max(20, Math.min(120, Math.round((b.baseIdeal * insights.categoryMultipliers[b.cat]) / 5) * 5));
        b.ideal = ideal;
      }
      const cf = plan.scheduler.cats[b.cat] || { rigid: b.cat === 'hobby' };
      const isRigid = b.fixed ?? cf.rigid ?? (cf.minFrac === undefined);
      const minDur = isRigid
        ? ideal
        : Math.min(ideal, Math.max(15, Math.round((ideal * (cf.minFrac ?? 0.6)) / 5) * 5));
      const prio = scoreBlockPriority(
        b,
        intensity,
        focus,
        dayKey,
        nowMin,
        plan,
        insights,
        autoAdapt,
        db,
        recentCompletedCats
      );
      return {
        block: b,
        ideal,
        minDur,
        prio,
        origStart: b.was ? b.was[0] : b.start,
      };
    })
    .sort((a, b) => {
      const ao = a.block.order;
      const bo = b.block.order;
      if (ao !== undefined && bo !== undefined && ao !== bo) return ao - bo;
      if (ao !== undefined && bo === undefined) return -1;
      if (ao === undefined && bo !== undefined) return 1;
      return b.prio - a.prio || a.origStart - b.origStart;
    });

  // If Hardcore hours target is active, enforce budget cap for flexible blocks
  const maxFlexMinBudget =
    intensity === 'hard' && capInfo.hardcoreHours !== null
      ? capInfo.hardcoreHours * 60
      : Infinity;

  let usedFlexMin = list
    .filter(
      (b) =>
        !isImmutableClass(b) &&
        (b.status === 'completed' ||
          b.status === 'running' ||
          (b.pin && b.status !== 'missed' && b.status !== 'unscheduled'))
    )
    .reduce((acc, b) => acc + Math.max(0, b.end - b.start), 0);

  let placedCount = 0;
  let droppedCount = 0;

  const gapCursors = gaps.map((g) => g[0]);

  const tryFit = (minStart: number, dur: number): number | null => {
    for (let i = 0; i < gaps.length; i++) {
      const st = Math.max(gapCursors[i], gaps[i][0], minStart);
      if (st + dur <= gaps[i][1]) {
        gapCursors[i] = st + dur + buf;
        return st;
      }
    }
    return null;
  };

  for (const c of candidates) {
    const b = c.block;
    if (intensity === 'light' && c.prio < 10) {
      b.status = 'unscheduled';
      b.reason = 'light_mode';
      droppedCount++;
      continue;
    }

    if (usedFlexMin + c.minDur > maxFlexMinBudget) {
      b.status = 'unscheduled';
      b.reason = 'hour_cap';
      droppedCount++;
      continue;
    }

    const desiredDur =
      usedFlexMin + c.ideal <= maxFlexMinBudget
        ? c.ideal
        : Math.max(c.minDur, Math.floor((maxFlexMinBudget - usedFlexMin) / 5) * 5);

    const earliest = Math.max(
      pullNow || b.order !== undefined ? nowMin : Math.max(nowMin, c.origStart),
      b.floorMin ?? 0
    );
    let fittedStart = tryFit(earliest, desiredDur);
    let finalDur = desiredDur;

    if (fittedStart === null && c.minDur < desiredDur) {
      fittedStart = tryFit(earliest, c.minDur);
      finalDur = c.minDur;
    }
    // Second try from nowMin if original start was later and no explicit anchor floor was set
    if (fittedStart === null && earliest > nowMin && !b.floorMin) {
      fittedStart = tryFit(nowMin, desiredDur);
      finalDur = desiredDur;
      if (fittedStart === null && c.minDur < desiredDur) {
        fittedStart = tryFit(nowMin, c.minDur);
        finalDur = c.minDur;
      }
    }

    if (fittedStart !== null) {
      if (fittedStart !== b.start || fittedStart + finalDur !== b.end) {
        b.was = b.was || [b.start, b.end];
      }
      b.start = fittedStart;
      b.end = fittedStart + finalDur;
      if (b.status === 'unscheduled') b.status = 'pending';
      delete b.reason;
      usedFlexMin += finalDur;
      placedCount++;
    } else {
      b.status = 'unscheduled';
      b.reason = 'no_room';
      droppedCount++;
    }
  }

  list.sort((a, b) => a.start - b.start || a.end - b.end);
  return { placed: placedCount, dropped: droppedCount };
}

export function adjustScheduleForHardcoreHours(
  dayKey: string,
  hours: number,
  db: WorklogDB,
  plan: PlanConfig
): { addedUnits: number; warnings: ScheduleWarning[] } {
  const day = ensureDayRecord(db, dayKey, plan);
  day.intensity = 'hard';
  if (dayKey === getTodayKey()) {
    db.intensity = 'hard';
  }
  const cap = getDayCapacityInfo(dayKey, day, db, plan);
  const clampedHours = Math.max(1, Math.min(cap.maxFreeHours, Math.round(hours)));
  day.hardcoreHours = clampedHours;
  if (dayKey === getTodayKey()) {
    db.hardcoreHours = clampedHours;
  }

  const rawList = day[day.track] || [];
  // Prune previously auto-injected untouched hc_ filler blocks so repeated slider drags never pile up duplicates
  const list = rawList.filter((b) => {
    const isUntouchedHc =
      /hc_/.test(b.id) &&
      (b.status === 'pending' || b.status === 'unscheduled') &&
      (b.elapsedSec || 0) === 0;
    return !isUntouchedHc;
  });
  day[day.track] = list;

  // Capture stable baseline duration on every flexible block before scaling up or down
  for (const b of list) {
    if (!isImmutableClass(b) && b.status !== 'missed') {
      if (!b.baseIdeal) {
        b.baseIdeal =
          b.ideal ||
          (b.orig ? Math.max(15, b.orig[1] - b.orig[0]) : Math.max(15, b.end - b.start));
      }
      if (b.status === 'unscheduled' && (b.reason === 'hour_cap' || b.reason === 'no_room')) {
        b.status = b.elapsedSec > 0 ? 'paused' : 'pending';
        delete b.reason;
      }
    }
  }

  const targetFlexMin = clampedHours * 60;
  const lockedFlexMin = list
    .filter(
      (b) =>
        !isImmutableClass(b) &&
        b.status !== 'missed' &&
        (b.status === 'completed' || b.status === 'running' || Boolean(b.pin))
    )
    .reduce((acc, b) => acc + Math.max(0, b.end - b.start), 0);

  const movable = list.filter(
    (b) =>
      !isImmutableClass(b) &&
      !b.pin &&
      (b.status === 'pending' || b.status === 'paused')
  );

  // Restore baseline durations first
  for (const b of movable) {
    b.ideal = b.baseIdeal || b.ideal || Math.max(15, b.end - b.start);
  }

  const baseMovableMin = movable.reduce((acc, b) => acc + b.ideal, 0);
  const availableMovableMin = Math.max(0, targetFlexMin - lockedFlexMin);

  if (baseMovableMin > availableMovableMin && movable.length > 0) {
    // Scale down resizable study blocks toward minFrac so as many blocks stay scheduled as possible
    const resizable = movable.filter((b) => {
      const cf = plan.scheduler.cats[b.cat] || { rigid: true };
      const isRigid = b.fixed ?? cf.rigid ?? (cf.minFrac === undefined);
      return !isRigid && b.status === 'pending' && (b.elapsedSec || 0) === 0;
    });
    const fixedMovableMin = movable
      .filter((b) => !resizable.includes(b))
      .reduce((acc, b) => acc + b.ideal, 0);
    const resizableBaseMin = resizable.reduce((acc, b) => acc + b.ideal, 0);
    const targetResizableMin = Math.max(0, availableMovableMin - fixedMovableMin);

    if (resizableBaseMin > 0 && targetResizableMin < resizableBaseMin) {
      const ratio = targetResizableMin / resizableBaseMin;
      for (const b of resizable) {
        const cf = plan.scheduler.cats[b.cat] || {};
        const minDur = Math.max(25, Math.round((b.ideal * (cf.minFrac ?? 0.55)) / 5) * 5);
        const scaled = Math.max(minDur, Math.min(b.ideal, Math.round((b.ideal * ratio) / 5) * 5));
        b.ideal = scaled;
        b.end = b.start + scaled;
      }
    }
  } else if (availableMovableMin > baseMovableMin + 15) {
    // Expand existing resizable study blocks first (normal + exam-prep) to deepen coverage
    let surplus = availableMovableMin - baseMovableMin;
    const expandable = movable.filter(
      (b) =>
        b.status === 'pending' &&
        (b.elapsedSec || 0) === 0 &&
        /_theory$|_practice$|recall|special_study|english/.test(b.cat)
    );
    if (expandable.length > 0 && surplus >= 15) {
      const perBlockBoost = Math.floor(surplus / expandable.length / 5) * 5;
      if (perBlockBoost >= 5) {
        for (const b of expandable) {
          const maxCap = /_practice$/.test(b.cat) ? 180 : 120;
          const nextDur = Math.min(maxCap, b.ideal + Math.min(45, perBlockBoost));
          const delta = nextDur - b.ideal;
          if (delta > 0) {
            b.ideal = nextDur;
            b.end = b.start + nextDur;
            surplus -= delta;
          }
        }
      }
    }
  }

  const afterResizeFlexMin =
    lockedFlexMin + movable.reduce((acc, b) => acc + b.ideal, 0);
  let addedUnits = 0;

  if (afterResizeFlexMin < targetFlexMin - 25) {
    let remainingNeed = targetFlexMin - afterResizeFlexMin;
    const alreadyOnDay = new Set(list.map((b) => b.unit).filter(Boolean));
    const activeCampaign = (db.examCampaigns || []).find(
      (c) => dayKey >= c.startDate && dayKey <= c.targetDate
    );

    const candidateUnits = plan.units.filter((u) => {
      if (alreadyOnDay.has(u.id)) return false;
      if (activeCampaign && activeCampaign.subject !== 'all') {
        if (u.subject !== activeCampaign.subject) return false;
        if (
          u.subject === 'maths' &&
          activeCampaign.part &&
          activeCampaign.part !== 'all' &&
          u.part !== activeCampaign.part
        ) {
          return false;
        }
      }
      return !db.theoryUnits?.[u.id];
    });

    const fallbackUnits = candidateUnits.length
      ? candidateUnits
      : plan.units.filter((u) => {
          if (alreadyOnDay.has(u.id)) return false;
          if (
            activeCampaign &&
            activeCampaign.subject !== 'all' &&
            u.subject !== activeCampaign.subject
          ) {
            return false;
          }
          if (
            activeCampaign?.subject === 'maths' &&
            activeCampaign.part &&
            activeCampaign.part !== 'all' &&
            u.part !== activeCampaign.part
          ) {
            return false;
          }
          return true;
        });

    const usedIds = new Set(list.map((b) => b.id));
    let seq = 0;
    const mathsPaperLabel =
      activeCampaign?.part === 'applied'
        ? 'Applied Maths'
        : activeCampaign?.part === 'pure'
          ? 'Pure Maths'
          : 'Combined Maths';

    while (remainingNeed >= 40 && seq < 12) {
      const u =
        fallbackUnits.length > 0
          ? fallbackUnits[seq % fallbackUnits.length]
          : undefined;
      const isPaperCycle = !u || seq % 3 === 2;
      const dur = isPaperCycle
        ? Math.min(120, Math.max(45, remainingNeed))
        : Math.min(90, Math.max(40, remainingNeed));
      const cat: CategoryId = isPaperCycle
        ? activeCampaign?.subject === 'physics'
          ? 'physics_practice'
          : activeCampaign?.subject === 'chemistry'
            ? 'chem_practice'
            : 'maths_practice'
        : u.subject === 'maths'
          ? 'maths_theory'
          : u.subject === 'physics'
            ? 'physics_theory'
            : 'chem_theory';

      const id = `${dayKey}${day.track[0]}hc_${Date.now().toString(36)}_${++seq}`;
      if (!usedIds.has(id)) {
        usedIds.add(id);
        list.push({
          id,
          start: 360,
          end: 360 + dur,
          orig: [360, 360 + dur],
          ideal: dur,
          baseIdeal: dur,
          cat,
          unit: isPaperCycle ? null : u.id,
          stage: null,
          status: 'pending',
          elapsedSec: 0,
          custom: true,
          campaignId: activeCampaign?.id,
          isPaper: isPaperCycle,
          title: isPaperCycle
            ? `Hardcore Drill: ${cat.startsWith('physics') ? 'Physics' : cat.startsWith('chem') ? 'Chemistry' : mathsPaperLabel} Past Paper`
            : `Rapid Theory Sweep: ${u.title}`,
        });
        addedUnits++;
      }
      remainingNeed -= dur;
    }
  }

  packDaySchedule(dayKey, db, plan, { pullFromNow: dayKey === getTodayKey() });
  return {
    addedUnits,
    warnings: computeDayWarnings(dayKey, db, plan),
  };
}

export function computeDayWarnings(
  dayKey: string,
  db: WorklogDB,
  plan: PlanConfig,
  lang: 'en' | 'si' = 'en'
): ScheduleWarning[] {
  const day = db.days[dayKey];
  if (!day) return [];
  const blocks = day[day.track] || [];
  const warnings: ScheduleWarning[] = [];

  const prefSleep = getPreferredSleepCutoff(day, db);
  const capInfo = getDayCapacityInfo(dayKey, day, db, plan);
  const active = blocks.filter(
    (b) => b.status !== 'missed' && b.status !== 'unscheduled'
  );

  const latestEnd = active.reduce((mx, b) => Math.max(mx, b.end), 0);
  if (latestEnd > prefSleep) {
    warnings.push({
      code: 'late_night',
      severity: latestEnd > Math.max(1560, prefSleep + 30) ? 'danger' : 'warn',
      message:
        lang === 'si'
          ? `කාල සටහන ${formatMin12(latestEnd, 'si')} දක්වා දිවෙයි (ඔබේ ${formatMin12(prefSleep, 'si')} නින්ද සීමාව ඉක්මවයි).`
          : `Schedule runs until ${formatMin12(latestEnd)} (past your ${formatMin12(prefSleep)} sleep target).`,
    });
  }

  const flexStudyMin = active
    .filter((b) => !isImmutableClass(b) && b.cat !== 'walk' && b.cat !== 'vtaper' && b.cat !== 'hobby' && b.cat !== 'free_time')
    .reduce((acc, b) => acc + Math.max(0, b.end - b.start), 0);

  if (flexStudyMin > capInfo.recommendedCapMin + 60) {
    const hrs = (flexStudyMin / 60).toFixed(1);
    const dayTypeLabel =
      day.track === 'class'
        ? db.routineBlueprint?.hasSchool === false
          ? lang === 'si'
            ? 'පන්ති දිනයක්'
            : 'Class Day'
          : lang === 'si'
            ? 'පාසල් දිනයක්'
            : 'School Day'
        : lang === 'si'
          ? 'නිවසේ දිනයක්'
          : 'Home Day';
    warnings.push({
      code: 'overload',
      severity: flexStudyMin > capInfo.recommendedCapMin + 180 ? 'danger' : 'warn',
      message:
        lang === 'si'
          ? `ඉහළ දෛනික අධ්‍යයන ප්‍රමාණයකි (${dayTypeLabel} තුළ පැය ${hrs}ක නම්‍යශීලී අධ්‍යයනය).`
          : `High daily study volume (${hrs}h flexible study on a ${dayTypeLabel}).`,
    });
  }

  if (latestEnd > 1440 && prefSleep <= 1560) {
    const tomorrowTrack = inferTrackForDate(addDays(dayKey, 1), db);
    const tomorrowWake = getWakeMinForTrack(tomorrowTrack, db);
    const sleepHrs = (tomorrowWake + 1440 - latestEnd) / 60;
    if (sleepHrs < 6) {
      warnings.push({
        code: 'short_sleep',
        severity: 'danger',
        message:
          lang === 'si'
            ? `හෙට ${formatMin12(tomorrowWake, 'si')} අවදි වීමට පෙර පැය ${sleepHrs.toFixed(1)}ක නින්දක් පමණි.`
            : `Only ${sleepHrs.toFixed(1)}h sleep window before tomorrow's ${formatMin12(tomorrowWake)} wake-up.`,
      });
    }
  }

  const unschedCount = blocks.filter((b) => b.status === 'unscheduled').length;
  if (unschedCount > 0) {
    warnings.push({
      code: 'unscheduled_items',
      severity: 'warn',
      message:
        lang === 'si'
          ? `සැසි ${unschedCount} ක් අද කාල සීමාවට ඇතුළත් කළ නොහැකි විය — හෙටට ගෙන යන්න.`
          : `${unschedCount} block${unschedCount === 1 ? '' : 's'} couldn't fit today's budget — roll them to tomorrow.`,
    });
  }

  return warnings;
}

export function rolloverBlocksToTomorrow(
  db: WorklogDB,
  fromDayKey: string,
  plan: PlanConfig,
  blockIds?: string[]
): number {
  const day = ensureDayRecord(db, fromDayKey, plan);
  const list = day[day.track] || [];
  const nextKey = addDays(fromDayKey, 1);
  const nextDay = ensureDayRecord(db, nextKey, plan);
  const nextList = nextDay[nextDay.track] || [];

  const targetSet = blockIds ? new Set(blockIds) : null;
  const toMove = list.filter((b) => {
    if (isFixedAnchor(b) || b.status === 'completed' || b.status === 'missed') return false;
    if (targetSet) return targetSet.has(b.id);
    if (b.status === 'unscheduled') return true;
    const pref = getPreferredSleepCutoff(day, db);
    return b.end > pref;
  });

  if (toMove.length === 0) return 0;

  const moveIds = new Set(toMove.map((b) => b.id));
  day[day.track] = list.filter((b) => !moveIds.has(b.id));

  for (const b of toMove) {
    nextList.push({
      ...b,
      id: `${nextKey}${nextDay.track[0]}r_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      status: b.elapsedSec > 0 ? 'paused' : 'pending',
      custom: true,
    });
    delete nextList[nextList.length - 1].reason;
  }

  packDaySchedule(nextKey, db, plan, { pullFromNow: false });
  return toMove.length;
}

/**
 * Schedules a distraction/errand item strictly inside a free-time or gap/break slot
 * without displacing or interrupting scheduled study blocks.
 */
export function scheduleBreakOrFreeTimeActivity(
  dayKey: string,
  db: WorklogDB,
  plan: PlanConfig,
  rawTitle: string,
  rawDurMin = 15
): { start: number; end: number; slotKind: 'existing_free' | 'gap_break' } {
  const durMin = Math.max(5, Math.min(60, Math.round(rawDurMin || 15)));
  const day = ensureDayRecord(db, dayKey, plan);
  const track = day.track || inferTrackForDate(dayKey, db);
  day[track] ||= [];
  const list = day[track]!;
  const isToday = dayKey === getTodayKey();
  const minStart = isToday ? getNowMinutes(dayKey) : getWakeMinForTrack(track, db);
  const cleanTitle = `Break Errand: ${rawTitle.trim().slice(0, 96)}`;

  // 1. Check for an upcoming pending free_time block that has enough time
  const freeCandidates = list
    .filter((b) => b.cat === 'free_time' && b.status === 'pending' && b.end >= minStart + 5)
    .sort((a, b) => a.start - b.start);

  for (const freeBlk of freeCandidates) {
    const availStart = Math.max(minStart, freeBlk.start);
    const availSpan = freeBlk.end - availStart;
    if (availSpan >= durMin) {
      const assignedStart = availStart;
      const assignedEnd = assignedStart + durMin;
      if (availSpan >= durMin + 10) {
        // Split cleanly: keep remaining free_time window untouched
        freeBlk.start = assignedEnd;
        freeBlk.ideal = Math.max(5, freeBlk.end - freeBlk.start);
        list.push({
          id: `${dayKey}${track[0]}dj_${Date.now().toString(36)}`,
          start: assignedStart,
          end: assignedEnd,
          orig: [assignedStart, assignedEnd],
          ideal: durMin,
          cat: 'free_time',
          unit: null,
          stage: null,
          pin: true,
          fixed: false,
          status: 'pending',
          elapsedSec: 0,
          custom: true,
          title: cleanTitle,
        });
      } else {
        freeBlk.title = `${cleanTitle} (${freeBlk.title})`;
      }
      list.sort((a, b) => a.start - b.start);
      return { start: assignedStart, end: assignedEnd, slotKind: 'existing_free' };
    }
  }

  // 2. Otherwise find the earliest free gap between active scheduled blocks (without moving study blocks!)
  const active = list
    .filter((b) => b.status !== 'missed' && b.status !== 'unscheduled')
    .sort((a, b) => a.start - b.start);

  let cursor = minStart;
  for (const blk of active) {
    if (blk.start - cursor >= durMin) {
      const s = cursor;
      const e = s + durMin;
      list.push({
        id: `${dayKey}${track[0]}dj_${Date.now().toString(36)}`,
        start: s,
        end: e,
        orig: [s, e],
        ideal: durMin,
        cat: 'free_time',
        unit: null,
        stage: null,
        pin: true,
        status: 'pending',
        elapsedSec: 0,
        custom: true,
        title: cleanTitle,
      });
      list.sort((a, b) => a.start - b.start);
      return { start: s, end: e, slotKind: 'gap_break' };
    }
    cursor = Math.max(cursor, blk.end);
  }

  // 3. Fallback: place right after the last scheduled block as a wind-down free-time activity
  const start = cursor;
  const end = start + durMin;
  list.push({
    id: `${dayKey}${track[0]}dj_${Date.now().toString(36)}`,
    start,
    end,
    orig: [start, end],
    ideal: durMin,
    cat: 'free_time',
    unit: null,
    stage: null,
    pin: true,
    status: 'pending',
    elapsedSec: 0,
    custom: true,
    title: cleanTitle,
  });
  list.sort((a, b) => a.start - b.start);
  return { start, end, slotKind: 'gap_break' };
}

export function closePastDays(db: WorklogDB, plan: PlanConfig): boolean {
  const todayStr = getTodayKey();
  let changed = false;

  for (const d of Object.keys(db.days || {})) {
    if (d >= todayStr) continue;
    const day = db.days[d];
    if (!day.intensity) {
      day.intensity = db.intensity || 'normal';
      changed = true;
    }

    for (const b of [...(day.class || []), ...(day.home || [])]) {
      if (b.status === 'running') {
        b.elapsedSec = getBlockLiveSec(b);
        delete b.lastStartedAt;
        b.status = 'paused';
        changed = true;
      }
      if (['pending', 'paused', 'unscheduled'].includes(b.status) && !b.traded) {
        changed = true;
        const liveSec = getBlockLiveSec(b);
        if (b.cat === 'adaptive_buffer' || b.cat === 'free_time') {
          b.status = 'completed';
          b.loggedMin = Math.round(liveSec / 60);
          b.completedAt = b.completedAt || new Date().toISOString();
          delete b.needsTrade;
          delete b.brk;
          delete b.brkStartAt;
          delete b.brkEndAt;
        } else if (liveSec >= Math.max(180, Math.min(900, getMinCompleteSec(b)))) {
          b.status = 'completed';
          b.loggedMin = b.loggedMin ?? Math.max(1, Math.round(liveSec / 60));
          b.completedAt = b.completedAt || new Date().toISOString();
          if (b.unit && /_theory$/.test(b.cat)) {
            db.theoryUnits[b.unit] = true;
          }
        } else {
          // Enforce high penalty + 1,500 XP paywall on unfinished past study blocks (not hobbies)
          b.status = 'missed';
          b.expired = true;
          if (b.cat !== 'hobby') b.needsTrade = true;
          delete b.reason;
        }
      }
    }
  }
  return changed;
}

export function getFreeMinutesLeftToday(
  dayKey: string,
  db: WorklogDB,
  plan: PlanConfig
): number {
  const day = ensureDayRecord(db, dayKey, plan);
  const blocks = day[day.track] || [];
  const isToday = dayKey === getTodayKey();
  const nowMin = isToday ? getNowMinutes(dayKey) : getWakeMinForTrack(day.track, db);
  const cut = getDayCapacityInfo(dayKey, day, db, plan).effectiveCutoff;
  const buf = getEffectiveBreakMin(day, db, plan);
  let booked = 0;
  let count = 0;
  for (const b of blocks) {
    if (b.status === 'completed' || b.status === 'missed') continue;
    booked +=
      b.status === 'unscheduled'
        ? b.ideal || Math.max(15, b.end - b.start)
        : Math.max(0, b.end - Math.max(b.start, nowMin));
    count++;
  }
  return Math.max(0, cut - nowMin - booked - count * buf);
}

export function endDayNow(
  dayKey: string,
  db: WorklogDB,
  plan: PlanConfig
): { endMin: number; missedCount: number; completedCount: number } {
  const day = ensureDayRecord(db, dayKey, plan);
  const endMin = getNowMinutes(dayKey);
  day.cutoff = endMin;
  let missedCount = 0;
  let completedCount = 0;

  for (const b of day[day.track] || []) {
    if (b.status === 'running') {
      b.elapsedSec = getBlockLiveSec(b);
      delete b.lastStartedAt;
      b.status = 'paused';
    }
    if (['pending', 'paused', 'unscheduled'].includes(b.status)) {
      const liveSec = getBlockLiveSec(b);
      if (b.cat === 'adaptive_buffer' || b.cat === 'free_time') {
        b.status = 'completed';
        b.loggedMin = Math.round(liveSec / 60);
        b.completedAt = b.completedAt || new Date().toISOString();
        delete b.needsTrade;
        delete b.brk;
        delete b.brkStartAt;
        delete b.brkEndAt;
      } else if (liveSec >= Math.max(180, Math.min(900, getMinCompleteSec(b)))) {
        b.status = 'completed';
        b.loggedMin = b.loggedMin ?? Math.max(1, Math.round(liveSec / 60));
        b.completedAt = b.completedAt || new Date().toISOString();
        if (b.unit && /_theory$/.test(b.cat)) {
          db.theoryUnits[b.unit] = true;
        }
        completedCount++;
      } else {
        b.status = 'missed';
        b.expired = true;
        if (b.cat !== 'hobby') b.needsTrade = true;
        b.skippedAt = b.skippedAt || Date.now();
        delete b.reason;
        if (b.cat !== 'hobby') missedCount++;
      }
    }
  }

  return { endMin, missedCount, completedCount };
}

export function daysUntil(fromDay: string, toDay: string): number {
  return diffDays(fromDay, toDay);
}

export function reorderBlockStep(
  dayKey: string,
  blockId: string,
  direction: 'up' | 'down',
  db: WorklogDB,
  plan: PlanConfig
): { moved: boolean; title?: string; newStart?: number; reason?: string } {
  const day = ensureDayRecord(db, dayKey, plan);
  const list = day[day.track] || [];
  const movable = list.filter(
    (b) => !isImmutableClass(b) && ['pending', 'paused', 'unscheduled'].includes(b.status)
  );
  const idx = movable.findIndex((b) => b.id === blockId);
  if (idx < 0) return { moved: false, reason: 'Block is not movable.' };

  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= movable.length) {
    return { moved: false, reason: direction === 'up' ? 'Already at top.' : 'Already at bottom.' };
  }

  const target = movable[idx];
  const neighbor = movable[swapIdx];

  // Clear pin on the swapped pair so they can cleanly exchange timeline slots
  delete target.pin;
  delete neighbor.pin;
  if (target.status === 'unscheduled') {
    target.status = target.elapsedSec > 0 ? 'paused' : 'pending';
    delete target.reason;
  }
  if (neighbor.status === 'unscheduled') {
    neighbor.status = neighbor.elapsedSec > 0 ? 'paused' : 'pending';
    delete neighbor.reason;
  }

  movable[idx] = neighbor;
  movable[swapIdx] = target;

  // Assign deterministic sequential order across all movable blocks on this track
  movable.forEach((b, i) => {
    b.order = i;
    delete b.was;
  });

  packDaySchedule(dayKey, db, plan, { pullFromNow: false });
  return {
    moved: true,
    title: target.title,
    newStart: target.start,
  };
}

export function reorderBlockToSlot(
  dayKey: string,
  blockId: string,
  targetFullIndex: number,
  db: WorklogDB,
  plan: PlanConfig
): { moved: boolean; title?: string; newStart?: number } {
  const day = ensureDayRecord(db, dayKey, plan);
  const list = day[day.track] || [];
  const fromIdx = list.findIndex((b) => b.id === blockId);
  if (fromIdx < 0) return { moved: false };
  const dragged = list[fromIdx];
  if (isImmutableClass(dragged) || !['pending', 'paused', 'unscheduled'].includes(dragged.status)) {
    return { moved: false };
  }

  // Reorder inside the full visual timeline list
  const visual = [...list];
  visual.splice(fromIdx, 1);
  const clampedTarget = Math.max(0, Math.min(visual.length, targetFullIndex));
  visual.splice(clampedTarget, 0, dragged);

  // Unpin the dragged block and reactivate if it came out of overflow
  delete dragged.pin;
  if (dragged.status === 'unscheduled') {
    dragged.status = dragged.elapsedSec > 0 ? 'paused' : 'pending';
    delete dragged.reason;
  }

  const isToday = dayKey === getTodayKey();
  const nowMin = isToday ? getNowMinutes(dayKey) : getWakeMinForTrack(day.track, db);
  const buf = getEffectiveBreakMin(day, db, plan);
  let anchorFloor = nowMin;
  let seq = 0;

  for (const b of visual) {
    if (isImmutableClass(b) || b.status === 'completed' || b.status === 'running') {
      const postRecovery =
        isImmutableClass(b) && b.end - b.start >= 180
          ? 15
          : b.status === 'completed' && b.brk
            ? Math.max(buf, b.brk[1] - b.end)
            : buf;
      if (b.status !== 'missed') {
        anchorFloor = Math.max(anchorFloor, b.end + postRecovery);
      }
      continue;
    }
    if (['pending', 'paused', 'unscheduled'].includes(b.status)) {
      if (b.pin) {
        anchorFloor = Math.max(anchorFloor, b.end + buf);
        continue;
      }
      if (b.status === 'unscheduled') {
        b.status = b.elapsedSec > 0 ? 'paused' : 'pending';
        delete b.reason;
      }
      b.order = seq++;
      b.floorMin = anchorFloor > nowMin ? anchorFloor : undefined;
      if (!b.floorMin) delete b.floorMin;
      delete b.was;
    }
  }

  day[day.track] = visual;
  packDaySchedule(dayKey, db, plan, { pullFromNow: false });
  return {
    moved: true,
    title: dragged.title,
    newStart: dragged.start,
  };
}
