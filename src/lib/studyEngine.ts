import type {
  AdaptiveInsights,
  AdaptiveWindowKey,
  AlStreamId,
  BodyTrainingConfig,
  BodyTrainingStyle,
  CategoryId,
  CustomSubjectItem,
  EducationLevelId,
  PlanConfig,
  RoutineBlueprint,
  ScheduleBlock,
  TrackType,
  VTaperExercise,
  WorklogDB,
} from '../types.ts';
import type { Language } from './i18n.ts';
import { getBlockEffectiveSec, calcUnitStats } from './xp.ts';
import { getTodayKey } from './time.ts';
import type { StudyAudioToolsController } from './useStudyAudioTools.ts';
import type { WakefulController } from './useWakeful.ts';

// -----------------------------------------------------------------------------
// Adaptive Presets, Training, Subject Metadata & Insights
// -----------------------------------------------------------------------------

export interface TrainingPresetMeta {
  style: BodyTrainingStyle;
  label: string;
  shortLabel: string;
  desc: string;
  defaultTitle: string;
  defaultDurationMin: number;
  defaultStartMin: number;
  defaultDays: number[];
  exercises: VTaperExercise[];
}

export const TRAINING_PRESETS: Record<BodyTrainingStyle, TrainingPresetMeta> = {
  vtaper_calisthenics: {
    style: 'vtaper_calisthenics',
    label: 'Calisthenics & Strength',
    shortLabel: 'Training',
    desc: 'Pull-ups, pike push-ups, rows & core progression',
    defaultTitle: 'Calisthenics & Strength Session',
    defaultDurationMin: 45,
    defaultStartMin: 1020, // 5:00 PM
    defaultDays: [1, 3, 5, 6],
    exercises: [
      { name: 'Wide / Neutral Pull-Ups', prescription: '4 × 6–10 reps', cue: 'Full dead-hang stretch, drive chest up' },
      { name: 'Pike Push-Ups / Dips', prescription: '4 × 8–12 reps', cue: 'Elbows tucked 45°, control eccentric' },
      { name: 'Inverted Rows / Australian Pulls', prescription: '3 × 10–14 reps', cue: 'Squeeze shoulder blades 1s at top' },
      { name: 'Hanging Knee Raises / Plank', prescription: '3 × 12–15 reps', cue: 'Brace core, avoid swinging' },
    ],
  },
  gym_weights: {
    style: 'gym_weights',
    label: 'Gym & Strength Weights',
    shortLabel: 'Gym',
    desc: 'Compound lifts, hypertrophy & progressive overload',
    defaultTitle: 'Gym Strength & Hypertrophy',
    defaultDurationMin: 60,
    defaultStartMin: 1050, // 5:30 PM
    defaultDays: [1, 3, 5, 6],
    exercises: [
      { name: 'Primary Compound Lift', prescription: '4 × 6–8 reps', cue: 'Squat, bench, deadlift or overhead press' },
      { name: 'Upper / Back Pull', prescription: '4 × 8–12 reps', cue: 'Lat pulldowns or barbell rows' },
      { name: 'Accessory Hypertrophy', prescription: '3 × 10–15 reps', cue: 'Controlled tempo, full range of motion' },
      { name: 'Core & Finisher', prescription: '10 min', cue: 'Cable crunches or loaded carries' },
    ],
  },
  cardio_run: {
    style: 'cardio_run',
    label: 'Running & Cardio',
    shortLabel: 'Cardio',
    desc: 'Zone-2 endurance runs, intervals & conditioning',
    defaultTitle: 'Cardio / Endurance Run',
    defaultDurationMin: 40,
    defaultStartMin: 420, // 7:00 AM
    defaultDays: [0, 2, 4, 6],
    exercises: [
      { name: 'Dynamic Warm-Up', prescription: '5 min', cue: 'Leg swings, ankle circles, light jog' },
      { name: 'Steady Zone-2 Run / Pace', prescription: '25–30 min', cue: 'Conversational breathing cadence' },
      { name: 'Cool-Down Walk & Stretch', prescription: '5–10 min', cue: 'Calves, quads, hip flexors' },
    ],
  },
  sports_martial: {
    style: 'sports_martial',
    label: 'Sports & Martial Arts',
    shortLabel: 'Sports',
    desc: 'Team practice, swimming, badminton, boxing or drills',
    defaultTitle: 'Sports / Skill Training',
    defaultDurationMin: 75,
    defaultStartMin: 1020, // 5:00 PM
    defaultDays: [2, 4, 6],
    exercises: [
      { name: 'Footwork & Mobility Prep', prescription: '10 min', cue: 'Agility ladder or shadow drills' },
      { name: 'Main Practice / Sparring / Match', prescription: '50 min', cue: 'Technical consistency under fatigue' },
      { name: 'Conditioning & Stretch', prescription: '15 min', cue: 'Hydrate and decompress spine' },
    ],
  },
  mobility_yoga: {
    style: 'mobility_yoga',
    label: 'Mobility, Posture & Yoga',
    shortLabel: 'Mobility',
    desc: 'Desk-posture recovery, flexibility & breathing reset',
    defaultTitle: 'Mobility & Posture Flow',
    defaultDurationMin: 30,
    defaultStartMin: 1140, // 7:00 PM
    defaultDays: [0, 1, 2, 3, 4, 5, 6],
    exercises: [
      { name: 'Thoracic & Neck Decompression', prescription: '8 min', cue: 'Open chest after long desk sessions' },
      { name: 'Hip Flexor & Hamstring Flow', prescription: '12 min', cue: 'Slow nasal inhales, deep holds' },
      { name: 'Breathwork & Core Reset', prescription: '10 min', cue: '4-4-6-2 box breathing' },
    ],
  },
  custom: {
    style: 'custom',
    label: 'Custom Body Training',
    shortLabel: 'Training',
    desc: 'Build your own custom training split & exercises',
    defaultTitle: 'Custom Training Session',
    defaultDurationMin: 45,
    defaultStartMin: 1050,
    defaultDays: [1, 3, 5],
    exercises: [
      { name: 'Warm-up & Activation', prescription: '10 min', cue: 'Prepare joints and target muscles' },
      { name: 'Main Training Block', prescription: '30 min', cue: 'Track sets, reps or pace' },
      { name: 'Cooldown', prescription: '5 min', cue: 'Slow heart rate and hydrate' },
    ],
  },
  none: {
    style: 'none',
    label: 'No Scheduled Workout',
    shortLabel: 'Rest',
    desc: 'Keep schedule focused on study, classes, hobbies & free time',
    defaultTitle: 'Rest / Active Walk',
    defaultDurationMin: 0,
    defaultStartMin: 1050,
    defaultDays: [],
    exercises: [],
  },
};

export const HOBBY_PRESETS: Array<{ title: string; durationMin: number; preferredWindow: 'morning' | 'afternoon' | 'evening' | 'any' }> = [
  { title: 'Reading', durationMin: 45, preferredWindow: 'evening' },
  { title: 'Coding / Side Project', durationMin: 60, preferredWindow: 'evening' },
  { title: 'Music / Instrument', durationMin: 45, preferredWindow: 'afternoon' },
  { title: 'Art / Sketching', durationMin: 45, preferredWindow: 'afternoon' },
  { title: 'Gaming / Esports', durationMin: 60, preferredWindow: 'evening' },
  { title: 'Language Learning', durationMin: 30, preferredWindow: 'morning' },
  { title: 'Journaling & Reflection', durationMin: 20, preferredWindow: 'evening' },
  { title: 'Photography / Design', durationMin: 60, preferredWindow: 'afternoon' },
];

export const SUBJECT_PRESETS_BY_TRACK: Record<string, Array<{ id: string; name: string }>> = {
  ol: [
    { id: 'Mathematics', name: 'Mathematics' },
    { id: 'Science', name: 'Science' },
    { id: 'English', name: 'English' },
    { id: 'History', name: 'History' },
    { id: 'ict', name: 'ICT' },
    { id: 'Commerce', name: 'Business & Accounting' },
  ],
  al_physical_science: [
    { id: 'maths', name: 'Combined Mathematics' },
    { id: 'physics', name: 'Physics' },
    { id: 'chemistry', name: 'Chemistry' },
    { id: 'ict', name: 'ICT (IT)' },
  ],
  al_bio_science: [
    { id: 'Biology', name: 'Biology' },
    { id: 'chemistry', name: 'Chemistry' },
    { id: 'physics', name: 'Physics' },
    { id: 'Agriculture', name: 'Agricultural Science' },
  ],
  al_commerce: [
    { id: 'Accounting', name: 'Accounting' },
    { id: 'Business Studies', name: 'Business Studies' },
    { id: 'Economics', name: 'Economics' },
    { id: 'ict', name: 'ICT' },
  ],
  al_technology: [
    { id: 'Engineering Tech', name: 'Engineering Technology' },
    { id: 'Science for Tech', name: 'Science for Technology' },
    { id: 'Bio-Systems Tech', name: 'Bio-Systems Technology' },
    { id: 'ict', name: 'ICT' },
  ],
  al_arts: [
    { id: 'Economics', name: 'Economics' },
    { id: 'Political Science', name: 'Political Science' },
    { id: 'Logic', name: 'Logic & Scientific Method' },
    { id: 'Geography', name: 'Geography' },
    { id: 'English Literature', name: 'English Literature' },
  ],
  university: [
    { id: 'Core Major', name: 'Core Major Module' },
    { id: 'Data Structures & Algorithms', name: 'Algorithms & Systems' },
    { id: 'Applied Calculus & Linear Algebra', name: 'Engineering Maths' },
    { id: 'Lab / Capstone Project', name: 'Lab / Project Work' },
  ],
  phd: [
    { id: 'Literature Review', name: 'Literature Review' },
    { id: 'Research Experiments', name: 'Experiments / Analysis' },
    { id: 'Manuscript & Thesis Writing', name: 'Thesis / Paper Writing' },
    { id: 'Advisor Seminar Prep', name: 'Qualifying / Seminar Prep' },
  ],
  custom: [
    { id: 'Deep Work Skill', name: 'Deep Work / Core Skill' },
    { id: 'Problem Solving', name: 'Practice & Drills' },
    { id: 'Language / Reading', name: 'Theory & Reading' },
  ],
};

export function getTrainingCategoryForStyle(style: BodyTrainingStyle): CategoryId {
  return style === 'cardio_run' || style === 'mobility_yoga' ? 'walk' : 'vtaper';
}

const TRAINING_SHORT_SI: Record<BodyTrainingStyle, string> = {
  vtaper_calisthenics: 'ශරීර පුහුණුව',
  gym_weights: 'බර ඉසිලීම',
  cardio_run: 'හෘද ව්‍යායාම',
  sports_martial: 'ක්‍රීඩා',
  mobility_yoga: 'නම්‍යශීලී පුහුණුව',
  custom: 'පුහුණුව',
  none: 'විවේකය',
};

export function getTrainingShortLabel(db?: WorklogDB, lang: 'en' | 'si' = 'en'): string {
  const bt = db?.routineBlueprint?.bodyTraining;
  if (!bt) return lang === 'si' ? 'ශරීර පුහුණුව' : 'Body Training';
  if (!bt.enabled || bt.style === 'none') return lang === 'si' ? 'ව්‍යායාම' : 'Fitness';
  if (bt.style === 'custom' && bt.title.trim()) {
    return bt.title.trim().split(/\s+/).slice(0, 2).join(' ');
  }
  if (lang === 'si') {
    return TRAINING_SHORT_SI[bt.style] || 'පුහුණුව';
  }
  return TRAINING_PRESETS[bt.style]?.shortLabel || 'Training';
}

export function isTrainingEnabled(db?: WorklogDB): boolean {
  if (!db?.routineBlueprint) return true;
  return Boolean(db.routineBlueprint.bodyTraining?.enabled && db.routineBlueprint.bodyTraining.style !== 'none');
}

export function getCategoryLabel(
  cat: CategoryId | string,
  plan: PlanConfig,
  db?: WorklogDB,
  customSubject?: string,
  lang: 'en' | 'si' = 'en'
): string {
  if (cat === 'hobby') return lang === 'si' ? 'විනෝදාංශය' : 'Hobby';
  if (cat === 'free_time') return lang === 'si' ? 'නිදහස් වේලාව' : 'Free Time';
  if (cat === 'class_session') {
    return customSubject
      ? lang === 'si'
        ? `${customSubject} පන්තිය`
        : `${customSubject} Class`
      : lang === 'si'
        ? 'පන්තිය'
        : 'Class';
  }
  if (cat === 'special_study' && customSubject) return customSubject;
  if (cat === 'vtaper' && db?.routineBlueprint?.bodyTraining?.enabled) {
    return getTrainingShortLabel(db, lang);
  }
  return (plan.categories as Record<string, { label?: string }>)[cat]?.label || customSubject || cat;
}

export function getWakeMinForTrack(track: TrackType, db?: WorklogDB): number {
  const bp = db?.routineBlueprint;
  if (bp) {
    return track === 'class' ? bp.wakeUpClassMin || 360 : bp.wakeUpHomeMin || 420;
  }
  return track === 'class' ? 255 : 345;
}

export function getSubjectDisplayName(idOrName: string, db?: WorklogDB): string {
  if (idOrName === 'maths' || idOrName === 'combined_maths') return 'Combined Maths';
  if (idOrName === 'physics') return 'Physics';
  if (idOrName === 'chemistry') return 'Chemistry';
  if (idOrName === 'ict') return 'ICT';
  const custom = db?.academicProfile?.customSubjects?.find(
    (c) => c.id.toLowerCase() === idOrName.toLowerCase() || c.name.toLowerCase() === idOrName.toLowerCase()
  );
  return custom?.name || idOrName;
}

export function getDefaultExamDateForYear(year: number): string {
  const safeYear = Math.max(2024, Math.min(2040, Math.round(year) || 2027));
  const aug1 = new Date(Date.UTC(safeYear, 7, 1));
  const dow = aug1.getUTCDay();
  const firstMonDay = dow === 1 ? 1 : dow === 0 ? 2 : 9 - dow;
  return `${safeYear}-08-${String(firstMonDay).padStart(2, '0')}`;
}

export function getUpcomingDefaultSitting(todayKey = getTodayKey()): {
  examYear: number;
  targetExamDate: string;
} {
  const curYr = Number(todayKey.slice(0, 4)) || new Date().getFullYear();
  const thisYrDate = getDefaultExamDateForYear(curYr);
  if (todayKey <= thisYrDate) {
    return { examYear: curYr, targetExamDate: thisYrDate };
  }
  const nextYr = curYr + 1;
  return { examYear: nextYr, targetExamDate: getDefaultExamDateForYear(nextYr) };
}

export function getConfiguredPaperYears(db?: WorklogDB): number[] {
  const rawStart = Number(db?.routineBlueprint?.paperYearStart) || 2015;
  const rawEnd = Number(db?.routineBlueprint?.paperYearEnd) || 2026;
  const lo = Math.max(1970, Math.min(2035, Math.min(rawStart, rawEnd)));
  const hi = Math.max(lo, Math.min(2035, Math.max(rawStart, rawEnd)));
  const years: number[] = [];
  for (let y = hi; y >= lo; y--) {
    years.push(y);
  }
  return years;
}

export function createDefaultBlueprint(opts: {
  level: EducationLevelId;
  streamId?: AlStreamId;
  goalTitle?: string;
  examYear?: number;
  targetExamDate?: string;
  paperYearStart?: number;
  paperYearEnd?: number;
  subjects?: string[];
  customSubjects?: CustomSubjectItem[];
}): RoutineBlueprint {
  const isSchoolLevel = opts.level === 'ol' || opts.level === 'al';
  const upcoming = getUpcomingDefaultSitting();
  const resolvedYear =
    opts.examYear ||
    (opts.targetExamDate ? Number(opts.targetExamDate.slice(0, 4)) : 0) ||
    upcoming.examYear;
  const resolvedDate =
    opts.targetExamDate ||
    (opts.examYear ? getDefaultExamDateForYear(opts.examYear) : upcoming.targetExamDate);
  const paperStart = Math.max(1970, Math.min(2035, opts.paperYearStart ?? 2015));
  const paperEnd = Math.max(paperStart, Math.min(2035, opts.paperYearEnd ?? 2026));

  const defaultGoal =
    opts.goalTitle ||
    (opts.level === 'ol'
      ? 'G.C.E. O/L Distinctions'
      : opts.level === 'al'
        ? `G.C.E. A/L ${resolvedYear} Target`
        : opts.level === 'university'
          ? 'Semester Finals & GPA Goal'
          : opts.level === 'phd'
            ? 'Research Milestone / Defense'
            : 'Personal Mastery Plan');

  const vtPreset = TRAINING_PRESETS.vtaper_calisthenics;
  const bodyTraining: BodyTrainingConfig = {
    enabled: true,
    style: 'vtaper_calisthenics',
    title: vtPreset.defaultTitle,
    days: [...vtPreset.defaultDays],
    durationMin: vtPreset.defaultDurationMin,
    preferredStartMin: vtPreset.defaultStartMin,
    exercises: vtPreset.exercises.map((e) => ({ ...e })),
  };

  return {
    wakeUpClassMin: isSchoolLevel ? 360 : 420,
    wakeUpHomeMin: 420,
    goalTitle: defaultGoal,
    examYear: resolvedYear,
    targetExamDate: resolvedDate,
    paperYearStart: paperStart,
    paperYearEnd: paperEnd,
    paperGoal: opts.level === 'phd' ? 40 : opts.level === 'university' ? 60 : 120,
    studyBlockMin: 60,
    hasSchool: isSchoolLevel,
    schoolLabel: opts.level === 'ol' ? 'School Classes' : 'School',
    schoolDays: [1, 2, 3, 4, 5],
    schoolStartMin: 450,
    schoolEndMin: 810,
    recurringClasses: [],
    freeTimes: [
      {
        id: 'ft_evening',
        label: 'Dinner & Unwind',
        days: [0, 1, 2, 3, 4, 5, 6],
        startMin: 1200,
        durationMin: 45,
      },
    ],
    hobbies: [
      {
        id: 'hb_reading',
        title: 'Reading / Personal Interest',
        days: [0, 3, 6],
        durationMin: 45,
        preferredWindow: 'evening',
      },
    ],
    bodyTraining,
    autoAdaptEnabled: true,
  };
}

function getWindowForStartMin(startMin: number): AdaptiveWindowKey {
  if (startMin < 720) return 'morning';
  if (startMin < 1080) return 'afternoon';
  return 'evening';
}

export function computeAdaptiveInsights(
  db: WorklogDB,
  plan?: PlanConfig,
  lang: 'en' | 'si' = 'en'
): AdaptiveInsights {
  const windowStats: Record<AdaptiveWindowKey, { completed: number; missed: number; rate: number }> = {
    morning: { completed: 0, missed: 0, rate: 0.5 },
    afternoon: { completed: 0, missed: 0, rate: 0.5 },
    evening: { completed: 0, missed: 0, rate: 0.5 },
  };

  const catTotals: Record<string, { completed: number; missed: number; ratioSum: number; ratioCount: number }> = {};

  for (const day of Object.values(db.days || {})) {
    const blocks: ScheduleBlock[] = day[day.track || 'home'] || [];
    for (const b of blocks) {
      if (b.cat === 'adaptive_buffer' || b.cat === 'free_time') continue;
      if (b.status !== 'completed' && b.status !== 'missed') continue;

      const win = getWindowForStartMin(b.start);
      if (b.status === 'completed') windowStats[win].completed++;
      else windowStats[win].missed++;

      const entry = (catTotals[b.cat] ||= { completed: 0, missed: 0, ratioSum: 0, ratioCount: 0 });
      if (b.status === 'completed') {
        entry.completed++;
        const ideal = b.baseIdeal || b.ideal || Math.max(15, b.end - b.start);
        const effMin = getBlockEffectiveSec(b) / 60;
        if (ideal >= 15 && effMin >= 5) {
          const r = Math.max(0.65, Math.min(1.5, effMin / ideal));
          entry.ratioSum += r;
          entry.ratioCount++;
        }
      } else {
        entry.missed++;
      }
    }
  }

  let sampleSize = 0;
  let bestWindow: AdaptiveWindowKey | null = null;
  let bestWinScore = -1;

  for (const w of ['morning', 'afternoon', 'evening'] as AdaptiveWindowKey[]) {
    const st = windowStats[w];
    const tot = st.completed + st.missed;
    sampleSize += tot;
    st.rate = tot > 0 ? st.completed / tot : 0.5;
    if (tot >= 2 && st.rate > bestWinScore) {
      bestWinScore = st.rate;
      bestWindow = w;
    }
  }

  const categoryMultipliers: Record<string, number> = {};
  const categoryMissRates: Record<string, number> = {};
  const focusBoosts: Record<string, number> = {};

  for (const [cat, st] of Object.entries(catTotals)) {
    const tot = st.completed + st.missed;
    if (tot > 0) {
      const missRate = st.missed / tot;
      categoryMissRates[cat] = Number(missRate.toFixed(2));
      if (tot >= 2 && missRate >= 0.35) {
        focusBoosts[cat] = Math.round(missRate * 18);
      }
    }
    if (st.ratioCount >= 2) {
      const avgRatio = st.ratioSum / st.ratioCount;
      const mult = Math.max(0.75, Math.min(1.35, 0.5 + 0.5 * avgRatio));
      categoryMultipliers[cat] = Number(mult.toFixed(2));
    }
  }

  const summaryLines: string[] = [];
  if (sampleSize === 0) {
    summaryLines.push(
      lang === 'si'
        ? 'ඔබේ අධ්‍යයන රටාව හඳුනාගනිමින් සිටී — කාලසීමාවන් සහ වේලාවන් ස්වයංක්‍රීයව සකස් වීමට සැසි කිහිපයක් සම්පූර්ණ කරන්න.'
        : 'Learning your pace — complete or miss a few blocks to auto-tune durations and time windows.'
    );
  } else {
    if (bestWindow) {
      const label =
        lang === 'si'
          ? bestWindow === 'morning'
            ? 'උදෑසන'
            : bestWindow === 'afternoon'
              ? 'සවස'
              : 'රාත්‍රී'
          : bestWindow === 'morning'
            ? 'Morning'
            : bestWindow === 'afternoon'
              ? 'Afternoon'
              : 'Evening';
      const pct = Math.round(windowStats[bestWindow].rate * 100);
      summaryLines.push(
        lang === 'si'
          ? `ඉහළම අවධාන කාලසීමාව: ${label} (සම්පූර්ණ කිරීම ${pct}%).`
          : `Peak focus window: ${label} (${pct}% completion).`
      );
    }
    const tuned = Object.entries(categoryMultipliers)
      .filter(([, m]) => Math.abs(m - 1) >= 0.08)
      .slice(0, 2);
    if (tuned.length > 0) {
      const desc = tuned
        .map(([cat, m]) => {
          const lbl = plan ? getCategoryLabel(cat, plan, db, undefined, lang) : cat;
          return `${lbl} ${Math.round(m * 100)}%`;
        })
        .join(', ');
      summaryLines.push(
        lang === 'si'
          ? `කාලසීමා වේගය සකස් කරන ලදී: ${desc}.`
          : `Duration pace tuned: ${desc}.`
      );
    }
    const highMiss = Object.entries(categoryMissRates)
      .filter(([, r]) => r >= 0.4)
      .slice(0, 2);
    if (highMiss.length > 0) {
      const desc = highMiss
        .map(([c]) => (plan ? getCategoryLabel(c, plan, db, undefined, lang) : c))
        .join(', ');
      summaryLines.push(
        lang === 'si'
          ? `මුල් කාල අවකාශ ප්‍රමුඛතාව සක්‍රීයයි: ${desc}.`
          : `Earlier slot boost active for: ${desc}.`
      );
    }
  }

  return {
    sampleSize,
    bestWindow,
    windowRates: windowStats,
    categoryMultipliers,
    categoryMissRates,
    focusBoosts,
    summaryLines,
  };
}

// -----------------------------------------------------------------------------
// Research-Based Procedural Algorithms
// 1. Borbely Two-Process Circadian (Process C) + Kleitman 90-min BRAC Ultradian
// 2. Bjork Desirable-Difficulty Cross-Subject Interleaving
// 3. Vygotsky Zone of Proximal Development (ZPD) Mastery & FSRS Due Targeting
// -----------------------------------------------------------------------------

/**
 * Combines Borbely's Two-Process circadian curve (alertness peaks around 09:30 and 18:00,
 * post-prandial dip around 14:15, nocturnal trough past 23:00) with Kleitman's 90-minute
 * Basic Rest-Activity Cycle (BRAC) ultradian wave and homeostatic sleep pressure (Process S).
 * Returns efficiency factor clamped in [0.72, 1.22].
 */
export function computeCircadianUltradianFactor(
  minuteOfDay: number,
  minsSinceBreak = 0,
  chronotypePeakHour = 9.5
): number {
  const hr = ((minuteOfDay % 1440) + 1440) % 1440 / 60;
  // Circadian two-harmonic alertness curve (morning + evening peaks, post-lunch dip)
  const phase1 = ((hr - chronotypePeakHour) / 24) * 2 * Math.PI;
  const phase2 = ((hr - 18.0) / 12) * 2 * Math.PI;
  const circadian = 0.94 + 0.14 * Math.cos(phase1) + 0.06 * Math.cos(phase2);

  // Kleitman 90-minute BRAC ultradian rhythm
  const bracPhase = ((Math.max(0, minsSinceBreak) % 90) / 90) * 2 * Math.PI;
  const ultradian = 1 + 0.06 * Math.cos(bracPhase);

  // Homeostatic Process S decay after ~50 continuous study minutes without recovery
  const processS = Math.max(0.78, 1 - Math.max(0, minsSinceBreak - 50) * 0.0032);

  return Number(Math.max(0.72, Math.min(1.22, circadian * ultradian * processS)).toFixed(3));
}

function getStudySubjectFamily(cat: CategoryId | string): string {
  if (cat.startsWith('maths')) return 'maths';
  if (cat.startsWith('physics')) return 'physics';
  if (cat.startsWith('chem')) return 'chemistry';
  return String(cat);
}

/**
 * Bjork Desirable-Difficulty Interleaving Score:
 * Penalizes immediate back-to-back blocks from the exact same subject family (-16)
 * and rewards fresh subject switches (+14) to maximize discriminative encoding.
 */
export function computeBjorkInterleavingBonus(
  cat: CategoryId | string,
  recentPlacedCats: Array<CategoryId | string>
): number {
  if (recentPlacedCats.length === 0) return 0;
  if (cat === 'adaptive_buffer' || cat === 'free_time' || cat === 'class_session') return 0;
  const fam = getStudySubjectFamily(cat);
  const lastFam = getStudySubjectFamily(recentPlacedCats[recentPlacedCats.length - 1]);
  if (fam === lastFam) return -16;
  const recentWindow = recentPlacedCats.slice(-2).map(getStudySubjectFamily);
  if (!recentWindow.includes(fam)) return 14;
  return 6;
}

/**
 * Vygotsky Zone of Proximal Development (ZPD) Priority Boost:
 * Targets units inside the 45%–88% formative mastery sweet spot (+12), boosts overdue
 * FSRS recall pressure (up to +14), and amplifies urgency for near-term exam campaigns.
 */
export function computeZpdPriorityBoost(
  unitId: string | null | undefined,
  db: WorklogDB,
  subject?: string,
  dayKey = getTodayKey()
): number {
  let boost = 0;

  if (unitId) {
    const st = calcUnitStats(db, unitId);
    const pcts = [st.mcqPct, st.strPct, st.essPct].filter((x): x is number => x !== null);
    if (pcts.length > 0) {
      const avg = pcts.reduce((a, b) => a + b, 0) / pcts.length;
      if (avg >= 45 && avg <= 88) {
        boost += 12; // Exact ZPD growth band
      } else if (avg < 45) {
        boost += 8; // Foundational scaffolding needed
      } else {
        boost -= 4; // Already near ceiling (>88%)
      }
    } else if (!db.theoryUnits?.[unitId]) {
      boost += 6; // Unstarted syllabus unit
    }
  }

  // FSRS due backlog pressure for subject (or overall deck)
  const now = Date.now();
  const cards = (db.fsrsCards || []).filter((c) => {
    if (!subject) return true;
    return c.subject.toLowerCase().includes(subject.toLowerCase());
  });
  if (cards.length > 0) {
    const dueCount = cards.filter((c) => c.dueAt <= now).length;
    const dueRatio = dueCount / cards.length;
    boost += Math.round(Math.min(14, dueRatio * 14));
  }

  // Active exam campaign proximity urgency
  const camps = db.examCampaigns || [];
  for (const camp of camps) {
    if (!subject || camp.subject === 'all' || camp.subject.toLowerCase() === subject.toLowerCase()) {
      const targetMs = Date.parse(`${camp.targetDate}T00:00:00Z`);
      const curMs = Date.parse(`${dayKey}T00:00:00Z`);
      const daysLeft = Number.isFinite(targetMs) && Number.isFinite(curMs)
        ? Math.max(1, Math.round((targetMs - curMs) / 86_400_000))
        : 30;
      if (daysLeft <= 14) boost += 10;
      else if (daysLeft <= 30) boost += 5;
      break;
    }
  }

  return boost;
}

// -----------------------------------------------------------------------------
// Session Presets (Quick Launchers)
// -----------------------------------------------------------------------------

export type SessionPresetId = 'deep_focus' | 'calm_reading' | 'power_nap' | 'stand_down';

export interface SessionPresetDef {
  id: SessionPresetId;
  name: string;
  summary: string;
  detail: string;
  enablesTools: string[];
  preferredToolId?: string;
}

export const SESSION_PRESETS: SessionPresetDef[] = [
  {
    id: 'deep_focus',
    name: 'Deep Focus',
    summary: '40Hz + Rain · 25m Chime · Sleep Guard Armed',
    detail:
      'Starts Rain (45%) & Fireplace (15%), engages Deep Work 40Hz binaural beat, arms 25m interval chime, and starts Wakeful sleep detector.',
    enablesTools: ['sleep_detector', 'ambient_mixer'],
    preferredToolId: 'ambient_mixer',
  },
  {
    id: 'calm_reading',
    name: 'Calm Reading',
    summary: '14Hz Beta + Cafe/Rain · 30m Chime',
    detail:
      'Blends gentle Cafe murmur (40%) + soft Rain (20%) with Reading 14Hz beta entrainment and a 30-minute chime.',
    enablesTools: ['ambient_mixer'],
    preferredToolId: 'ambient_mixer',
  },
  {
    id: 'power_nap',
    name: 'Power Nap (20m Fade)',
    summary: 'Rain + 4Hz Wind Down · 20m Fade-Out',
    detail:
      'Plays soft Rain + 4Hz Theta Wind Down with an automatic 20-minute sleep fade-out and stands down alarms.',
    enablesTools: ['ambient_mixer'],
    preferredToolId: 'ambient_mixer',
  },
  {
    id: 'stand_down',
    name: 'Silence All Tools',
    summary: 'Stop Ambient Audio, Chime & Sleep Guard',
    detail: 'Stops all running sound layers, interval chime, sleep timer, and sleep detector camera.',
    enablesTools: [],
  },
];

const SESSION_PRESETS_SI: Record<SessionPresetId, { name: string; summary: string; detail: string }> = {
  deep_focus: {
    name: 'ගැඹුරු අවධානය',
    summary: 'අවධාන තරංග + වැසි · මිනි 25 සීනුව · නිදිමත ආරක්ෂණය',
    detail: 'වැසි (45%) හා ගිනි උදුන (15%) සමඟ ගැඹුරු අවධාන තරංග, මිනි 25 සීනුව සහ නිදිමත හඳුනාගැනීම අරඹයි.',
  },
  calm_reading: {
    name: 'සන්සුන් කියවීම',
    summary: 'කියවීමේ තරංග + කැෆේ/වැසි · මිනි 30 සීනුව',
    detail: 'සැහැල්ලු කැෆේ (40%) + වැසි (20%) ශබ්ද සමඟ කියවීමේ තරංග හා මිනි 30 සීනුව අරඹයි.',
  },
  power_nap: {
    name: 'කෙටි නින්ද (මිනි 20)',
    summary: 'වැසි + සැහැල්ලු තරංග · මිනි 20 ක්‍රමික නිහඬතාව',
    detail: 'මෘදු වැසි හා සැහැල්ලු තරංග සමඟ මිනි 20 කින් ක්‍රමයෙන් නිහඬ වී අනතුරු ඇඟවීම් නතර කරයි.',
  },
  stand_down: {
    name: 'සියලු මෙවලම් නිහඬ කරන්න',
    summary: 'පරිසර ශබ්ද, සීනුව සහ නිදිමත හඳුනාගැනීම නතර කරන්න',
    detail: 'සියලු ශබ්ද ස්ථර, කාල සීනුව සහ කැමරා නිදිමත හඳුනාගැනීම නතර කරයි.',
  },
};

export function getSessionPresetsLocalized(lang: Language): SessionPresetDef[] {
  if (lang !== 'si') return SESSION_PRESETS;
  return SESSION_PRESETS.map((p) => ({
    ...p,
    name: SESSION_PRESETS_SI[p.id].name,
    summary: SESSION_PRESETS_SI[p.id].summary,
    detail: SESSION_PRESETS_SI[p.id].detail,
  }));
}

export function runSessionPreset(
  presetId: SessionPresetId,
  audioTools: StudyAudioToolsController,
  wakeful: WakefulController,
  lang: Language = 'en'
): string {
  const isSi = lang === 'si';
  if (presetId === 'deep_focus') {
    audioTools.setMasterVol(60);
    audioTools.startSleepTimer(0);
    audioTools.setAllLayers({ rain: 45, fireplace: 15, cafe: 0, fan: 0 });
    audioTools.setBinauralPreset('deep_work');
    audioTools.startChime(25);
    if (!wakeful.watching && !wakeful.loadingModel) {
      void wakeful.startWatching(null);
    }
    return isSi
      ? 'ගැඹුරු අවධානය සක්‍රීයයි: වැසි ශබ්දය, මිනි 25 සීනුව සහ නිදිමත ආරක්ෂණය සූදානම්.'
      : 'Deep Focus active: Rain + 40Hz Deep Work, 25m Chime, Sleep Detector armed.';
  }
  if (presetId === 'calm_reading') {
    audioTools.setMasterVol(55);
    audioTools.startSleepTimer(0);
    audioTools.setAllLayers({ cafe: 40, rain: 20, fan: 0, fireplace: 0 });
    audioTools.setBinauralPreset('reading');
    audioTools.startChime(30);
    return isSi
      ? 'සන්සුන් කියවීම සක්‍රීයයි: කැෆේ + වැසි ශබ්ද සහ මිනි 30 සීනුව.'
      : 'Calm Reading active: Cafe + Rain, 14Hz Reading mode, 30m Chime.';
  }
  if (presetId === 'power_nap') {
    audioTools.stopChime();
    if (wakeful.watching) wakeful.stopWatching(isSi ? 'කෙටි නින්ද' : 'Power nap preset');
    audioTools.setMasterVol(55);
    audioTools.setAllLayers({ rain: 45, fan: 15, cafe: 0, fireplace: 0 });
    audioTools.setBinauralPreset('wind_down');
    audioTools.startSleepTimer(20);
    return isSi
      ? 'කෙටි නින්ද සක්‍රීයයි: මිනිත්තු 20 කින් ශබ්දය ක්‍රමයෙන් නිහඬ වේ.'
      : 'Power Nap active: 20m fade-out with 4Hz Wind Down.';
  }
  audioTools.stopAmbientAudio();
  audioTools.stopChime();
  if (wakeful.watching) wakeful.stopWatching(isSi ? 'නිහඬ කරන ලදී' : 'Silenced via preset');
  return isSi
    ? 'සියලු ශබ්ද, සීනු සහ නිදිමත හඳුනාගැනීම නතර කරන ලදී.'
    : 'All active audio, chimes & Sleep Detector stopped.';
}

// -----------------------------------------------------------------------------
// Live Cognitive State Estimator (Camera as optional ~8% weight signal)
// -----------------------------------------------------------------------------

export interface LiveCognitiveState {
  alertnessPct: number;
  focusPct: number;
  cognitiveLoadPct: number;
  verdict: 'Peak Flow' | 'Steady' | 'Dipping' | 'Overloaded';
  recommendation: string;
  sources: string[];
  confidenceLevel: 'Low' | 'Medium' | 'High';
  confidenceReason: string;
}

export interface BehavioralAnalytics {
  subjectMultipliers: Array<{
    subject: string;
    multiplier: number;
    shrunkMultiplier: number;
    rawMultiplier: number;
    samples: number;
    isCalibrated: boolean;
  }>;
  avgStartLatencyMin: number | null;
  avoidanceAlert: boolean;
  optimalCycleWorkMin: number;
  optimalCycleBreakMin: number;
  chronotypeBins: Array<{
    hourLabel: string;
    hour: number;
    completionPct: number;
    count: number;
    done: number;
    missed: number;
  }>;
  peakWindowLabel: string;
}

const NON_STUDY_CATS = new Set([
  'vtaper',
  'recall',
  'hobby',
  'free_time',
  'adaptive_buffer',
  'class_session',
  'walk',
]);

const NON_STUDY_SUBJECTS = new Set([
  'vtaper',
  'recall',
  'hobby',
  'free_time',
  'buffer',
  'class',
  'walk',
]);

function normalizeSubjName(rawName: string, db: WorklogDB): string {
  const low = rawName.trim().toLowerCase();
  if (low === 'maths' || low === 'combined maths' || low === 'combined mathematics') return 'Combined Maths';
  if (low === 'physics') return 'Physics';
  if (low === 'chemistry') return 'Chemistry';
  if (low === 'ict') return 'ICT';
  return getSubjectDisplayName(rawName, db);
}

/**
 * Driven ~92% by Borbely circadian + Kleitman ultradian rhythm, typing/mouse cadence,
 * time since break, and practice accuracy. The Sleep Detector camera is strictly optional
 * (~8% weight) so studying without a camera never penalizes alertness or forces Low confidence.
 */
export function estimateCognitiveState(params: {
  wakeful: WakefulController;
  lastInputAtMs: number;
  keystrokesLastMin: number;
  minsSinceLastBreak: number;
  recentAccuracyPct: number | null;
  now?: Date;
}): LiveCognitiveState {
  const { wakeful, lastInputAtMs, keystrokesLastMin, minsSinceLastBreak, recentAccuracyPct } = params;
  const now = params.now || new Date();
  const minuteOfDay = now.getHours() * 60 + now.getMinutes();

  const sources: string[] = ['Borbely Circadian + 90m Ultradian'];
  const hasRecentCadence = Date.now() - lastInputAtMs < 600_000 || keystrokesLastMin > 0;
  if (hasRecentCadence) sources.push('Typing & input cadence');
  if (recentAccuracyPct !== null) sources.push('Practice accuracy');
  if (wakeful.watching) sources.push('Optional camera (~8% weight)');

  let confidenceLevel: LiveCognitiveState['confidenceLevel'] = 'Medium';
  let confidenceReason =
    'Driven by circadian + 90-minute ultradian curve (camera optional, no penalty when off).';
  if (hasRecentCadence && recentAccuracyPct !== null) {
    confidenceLevel = 'High';
    confidenceReason = wakeful.watching
      ? 'High-confidence fusion from circadian/ultradian curve, typing cadence, practice accuracy, and optional camera.'
      : 'High-confidence fusion from circadian/ultradian curve, typing cadence, and recent practice accuracy (camera off).';
  } else if (hasRecentCadence || recentAccuracyPct !== null) {
    confidenceLevel = 'Medium';
    confidenceReason = wakeful.watching
      ? 'Driven by circadian/ultradian curve + active study signal with light optional camera check.'
      : 'Driven by circadian/ultradian curve + active study signal (Sleep Detector camera optional).';
  } else {
    confidenceLevel = 'Medium';
    confidenceReason =
      'Baseline computed from Borbely circadian & Kleitman ultradian curve (camera optional).';
  }

  // Primary alertness baseline (~92% non-camera model)
  const bioFactor = computeCircadianUltradianFactor(minuteOfDay, minsSinceLastBreak);
  let alertness = Math.round(76 * bioFactor + (hasRecentCadence ? 6 : 0));

  // Optional Sleep Detector camera signal (~8% subtle adjustment unless active doze alert)
  if (wakeful.watching) {
    const camMod = Math.max(-7, Math.min(4, (wakeful.metrics.moving ? 4 : 0) - (wakeful.metrics.perclos ?? 0) * 8 - wakeful.metrics.closedSecs * 1.5));
    alertness += camMod;
    if (wakeful.alerting) {
      alertness = Math.min(alertness, 44);
    }
  }
  alertness = Math.max(12, Math.min(100, Math.round(alertness)));

  // Focus score primarily from input cadence + accuracy (optional camera <= ~4 pt nudge)
  const idleSec = Math.max(0, (Date.now() - lastInputAtMs) / 1000);
  let focus = 80;
  if (idleSec < 30) focus += 9;
  else if (idleSec > 240) focus -= 14;
  if (keystrokesLastMin >= 10) focus += 6;
  if (wakeful.watching && wakeful.metrics.lostSecs > 6) focus -= 4;
  if (recentAccuracyPct !== null) {
    focus = Math.round(focus * 0.72 + recentAccuracyPct * 0.28);
  }
  focus = Math.max(15, Math.min(100, focus));

  // Cognitive load from session stretch + accuracy strain
  let load = 34 + Math.min(42, Math.round(minsSinceLastBreak * 0.6));
  if (recentAccuracyPct !== null && recentAccuracyPct < 55) load += 16;
  if (alertness < 45) load += 12;
  load = Math.max(10, Math.min(100, load));

  let verdict: LiveCognitiveState['verdict'] = 'Steady';
  let recommendation = 'Good steady state — stay on current study block.';
  if (alertness < 45 || load >= 85) {
    verdict = 'Overloaded';
    recommendation = 'Fatigue spike detected — trigger a 10m break or swap to light FSRS review.';
  } else if (alertness < 64 || focus < 58) {
    verdict = 'Dipping';
    recommendation = 'Ultradian dip — take a 5m walk or switch to active recall / interleaving.';
  } else if (alertness >= 79 && focus >= 78 && load < 70) {
    verdict = 'Peak Flow';
    recommendation = 'Peak cognitive window — tackle past papers or ZPD priority units now.';
  }

  return {
    alertnessPct: alertness,
    focusPct: focus,
    cognitiveLoadPct: load,
    verdict,
    recommendation,
    sources,
    confidenceLevel,
    confidenceReason,
  };
}

export function computeBehavioralAnalytics(db: WorklogDB, plan: PlanConfig): BehavioralAnalytics {
  const subjStats = new Map<string, { est: number; actual: number; count: number }>();
  const latencies: number[] = [];
  const completedLengths: number[] = [];
  const hourBuckets = new Map<number, { done: number; missed: number }>();

  for (const day of Object.values(db.days || {})) {
    const blocks = day[day.track || 'home'] || [];
    for (const b of blocks) {
      if (b.cat === 'adaptive_buffer' || b.cat === 'free_time' || b.cat === 'class_session') continue;

      const hr = Math.floor((b.start % 1440) / 60);
      if (b.status === 'completed' || b.status === 'missed') {
        const hb = hourBuckets.get(hr) || { done: 0, missed: 0 };
        if (b.status === 'completed') hb.done += 1;
        else hb.missed += 1;
        hourBuckets.set(hr, hb);
      }

      if (typeof b.startLatencyMin === 'number' && Number.isFinite(b.startLatencyMin)) {
        latencies.push(b.startLatencyMin);
      }

      if (b.status === 'completed' && b.loggedMin && b.loggedMin > 0) {
        completedLengths.push(b.loggedMin);
        const rawCatSubj = plan.categories[b.cat]?.subj;
        if (NON_STUDY_CATS.has(b.cat) || (rawCatSubj && NON_STUDY_SUBJECTS.has(rawCatSubj))) {
          continue;
        }
        const rawName = b.customSubject || rawCatSubj || 'General';
        if (NON_STUDY_SUBJECTS.has(rawName.trim().toLowerCase())) {
          continue;
        }
        const subj = normalizeSubjName(rawName, db);
        const est = b.estimatedMin || b.ideal || Math.max(15, b.end - b.start);
        const cur = subjStats.get(subj) || { est: 0, actual: 0, count: 0 };
        cur.est += est;
        cur.actual += b.loggedMin;
        cur.count += 1;
        subjStats.set(subj, cur);
      }
    }
  }

  const SHRINK_K = 4;
  const CALIBRATION_MIN_SAMPLES = 5;
  const subjectMultipliers = Array.from(subjStats.entries()).map(([subject, v]) => {
    const rawMultiplier = Number(Math.max(0.5, Math.min(2.5, v.actual / Math.max(1, v.est))).toFixed(2));
    const alpha = v.count / (v.count + SHRINK_K);
    const shrunkMultiplier = Number((1 + alpha * (rawMultiplier - 1)).toFixed(2));
    return {
      subject,
      multiplier: shrunkMultiplier,
      shrunkMultiplier,
      rawMultiplier,
      samples: v.count,
      isCalibrated: v.count >= CALIBRATION_MIN_SAMPLES,
    };
  });

  const recentLatencies = latencies.slice(-8);
  const avgStartLatencyMin = recentLatencies.length
    ? Math.round(recentLatencies.reduce((a, b) => a + b, 0) / recentLatencies.length)
    : null;
  const avoidanceAlert = avgStartLatencyMin !== null && avgStartLatencyMin >= 15;

  const sortedLens = [...completedLengths].sort((a, b) => a - b);
  const medianWork = sortedLens.length
    ? sortedLens[Math.floor(sortedLens.length * 0.65)]
    : 55;
  const optimalCycleWorkMin = Math.max(25, Math.min(95, Math.round(medianWork / 5) * 5));
  const optimalCycleBreakMin = optimalCycleWorkMin >= 70 ? 18 : optimalCycleWorkMin >= 45 ? 12 : 7;

  const chronotypeBins = Array.from({ length: 16 }, (_, idx) => idx + 6).map((hr) => {
    const hb = hourBuckets.get(hr) || { done: 0, missed: 0 };
    const total = hb.done + hb.missed;
    const pct = total > 0 ? Math.round((hb.done / total) * 100) : 0;
    const h12 = hr > 12 ? `${hr - 12}p` : hr === 12 ? '12p' : `${hr}a`;
    return { hour: hr, hourLabel: h12, completionPct: pct, count: total, done: hb.done, missed: hb.missed };
  });

  const bestBin = [...chronotypeBins]
    .filter((b) => b.count >= 2)
    .sort((a, b) => b.completionPct - a.completionPct || b.done - a.done)[0];
  const peakWindowLabel = bestBin
    ? `${bestBin.hourLabel} · ${bestBin.completionPct}% completed (${bestBin.done}/${bestBin.count} blocks)`
    : 'Learning chronotype (needs 2+ blocks in an hour)…';

  return {
    subjectMultipliers,
    avgStartLatencyMin,
    avoidanceAlert,
    optimalCycleWorkMin,
    optimalCycleBreakMin,
    chronotypeBins,
    peakWindowLabel,
  };
}
