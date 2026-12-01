import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookCheck,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Download,
  FileSpreadsheet,
  GraduationCap,
  GripVertical,
  ListChecks,
  Lock,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  AnimatedCircularProgressBar,
  BorderBeam,
  MagicCard,
  NumberTicker,
  ShimmerButton,
} from './magicui.tsx';
import { SpotlightCard } from './reactbits.tsx';
import type { WizardFlow } from './GuidedTaskWizard.tsx';
import { computeBehavioralAnalytics } from '../lib/studyEngine.ts';
import type {
  DailyPaperSections,
  FocusMode,
  IntensityMode,
  PaperSectionLog,
  PlanConfig,
  ScheduleBlock,
  TrackType,
  UiAppearanceSettings,
  WorklogDB,
} from '../types.ts';
import {
  computeDayWarnings,
  getDayCapacityInfo,
  getEffectiveBreakMin,
  getEffectiveFocus,
  getEffectiveIntensity,
  getPreferredSleepCutoff,
  isImmutableClass,
} from '../lib/scheduler.ts';
import { getSpringForLevel } from '../lib/themes.ts';
import {
  addDays,
  diffDays,
  formatClockTime,
  formatDurationSec,
  formatHms,
  getNowMinutes,
  getTodayKey,
  parseDateKey,
} from '../lib/time.ts';
import {
  computeAdaptiveInsights,
  getCategoryLabel,
  getConfiguredPaperYears,
  getSubjectDisplayName,
  getTrainingShortLabel,
  isTrainingEnabled,
} from '../lib/studyEngine.ts';
import {
  canonicalizeSubjectName,
  getActiveExamSubjects,
  getAllActiveSubjects,
} from '../lib/examPrep.ts';
import {
  PENALTY_DEFER,
  PENALTY_DELETE,
  PENALTY_EARLY_SPAM,
  PENALTY_UNDO,
  TRADE_COST,
  computeDaySubjectBreakdown,
  computeStats,
  getBlockEffectiveSec,
  getBlockLiveSec,
  getBlockXpDelta,
  getBreakRemainingSec,
  getMinCompleteSec,
} from '../lib/xp.ts';
import {
  getDayNameI18n,
  getMonthNameI18n,
  getRankLabelI18n,
  getSubjectLabelI18n,
  useI18n,
} from '../lib/i18n.ts';
import {
  translateBlockTitle,
  translateExercise,
  translateTrainingStage,
  translateUnitCode,
  translateUnitTitle,
} from '../lib/scheduleI18n.ts';

interface PlannerViewProps {
  db: WorklogDB;
  plan: PlanConfig;
  selectedDate: string;
  appearance: UiAppearanceSettings;
  onSelectDate: (d: string) => void;
  onSetTrack: (track: TrackType) => void;
  onSetIntensity: (mode: IntensityMode) => void;
  onSetFocus: (focus: FocusMode) => void;
  onSetBreakLen: (min: number) => void;
  onSetHardcoreHours: (hrs: number) => void;
  onTakeBreak: (min: number) => void;
  onSkipBreak: (blockId: string) => void;
  onPackNow: () => void;
  onResetDayPlan: () => void;
  onRolloverOverflow: () => void;
  onToggleSound: () => void;
  onBlockAction: (
    id: string,
    action: 'start' | 'pause' | 'done' | 'miss' | 'undo' | 'unlock' | 'delete' | 'rollover_one'
  ) => void;
  onToggleUnitTheory: (unitId: string) => void;
  onOpenUnitMarks: (unitId: string) => void;
  onUpdateDayLog: (patch: {
    questionsDone?: number;
    extraFullPapers?: number;
    notes?: string;
    paperSections?: DailyPaperSections;
  }) => void;
  onSyncPaperSectionToUnit: (
    section: 'mcq' | 'structured' | 'essay',
    unitId: string,
    year: string,
    got: number,
    total: number
  ) => void;
  onDeleteCampaign: (campaignId: string) => void;
  onOpenAddModal: () => void;
  onOpenSetupModal: () => void;
  onOpenWizard: (flow?: WizardFlow, query?: string) => void;
  onReorderToSlot: (blockId: string, targetFullIndex: number) => void;
  onSetSleepCutoff: (min: number) => void;
  onExportIcs: () => void;
}

const DEFAULT_PAPER_SECTIONS: DailyPaperSections = {
  mcq: { papers: 0, got: 0, total: 50, year: '2024' },
  structured: { papers: 0, got: 0, total: 40, year: '2024' },
  essay: { papers: 0, got: 0, total: 60, year: '2024' },
};

const LiveClockBadge: React.FC<{ clockFormat?: '12h' | '24h'; showSeconds?: boolean }> = ({
  clockFormat = '12h',
  showSeconds = true,
}) => {
  const { lang } = useI18n();
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    let id: number | null = null;
    const start = () => {
      if (id === null && !document.hidden) {
        id = window.setInterval(() => setNowMs(Date.now()), showSeconds ? 1000 : 10000);
      }
    };
    const stop = () => {
      if (id !== null) {
        window.clearInterval(id);
        id = null;
      }
    };
    const onVis = () => {
      if (document.hidden) stop();
      else {
        setNowMs(Date.now());
        start();
      }
    };
    start();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [showSeconds]);

  const nowDate = new Date(nowMs);
  const hh24 = nowDate.getHours();
  const mm = String(nowDate.getMinutes()).padStart(2, '0');
  const ss = String(nowDate.getSeconds()).padStart(2, '0');
  const formattedClock =
    clockFormat === '24h'
      ? `${String(hh24).padStart(2, '0')}:${mm}${showSeconds ? `:${ss}` : ''}`
      : lang === 'si'
        ? `${hh24 >= 12 ? 'ප.ව.' : 'පෙ.ව.'} ${String(hh24 % 12 || 12).padStart(2, '0')}:${mm}${showSeconds ? `:${ss}` : ''}`
        : `${String(hh24 % 12 || 12).padStart(2, '0')}:${mm}${showSeconds ? `:${ss}` : ''} ${hh24 >= 12 ? 'PM' : 'AM'}`;

  return (
    <span className="glass-panel inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0">
      <Clock className="accent-text h-3.5 w-3.5 shrink-0" />
      {formattedClock}
    </span>
  );
};

const BlockLiveCountdown: React.FC<{ block: ScheduleBlock; idealMin: number }> = ({
  block,
  idealMin,
}) => {
  const { lang } = useI18n();
  const isRunning = block.status === 'running';
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!isRunning) return;
    setNowMs(Date.now());
    let id: number | null = null;
    const start = () => {
      if (id === null && !document.hidden) {
        id = window.setInterval(() => setNowMs(Date.now()), 1000);
      }
    };
    const stop = () => {
      if (id !== null) {
        window.clearInterval(id);
        id = null;
      }
    };
    const onVis = () => {
      if (document.hidden) stop();
      else {
        setNowMs(Date.now());
        start();
      }
    };
    start();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [isRunning, block.id, block.lastStartedAt, block.elapsedSec]);

  const liveSec = getBlockLiveSec(block, nowMs);
  const remSec = idealMin * 60 - liveSec;
  const isSi = lang === 'si';

  return (
    <span
      className={`font-mono font-medium tabular-nums ${
        block.cat === 'adaptive_buffer'
          ? 'text-emerald-600 dark:text-emerald-400'
          : isRunning
            ? 'accent-text'
            : 'text-amber-600 dark:text-amber-400'
      }`}
    >
      {block.cat === 'adaptive_buffer'
        ? isRunning
          ? isSi ? 'විවේක ගණනය' : 'Break Countdown'
          : isSi ? 'විවේකය විරාමගතයි' : 'Break Paused'
        : isRunning
          ? isSi ? 'ගණනය වෙමින්' : 'Countdown'
          : isSi ? 'විරාමගතයි' : 'Paused'}{' '}
      ·{' '}
      {remSec >= 0
        ? isSi
          ? `ඉතිරි ${formatHms(remSec)}`
          : `${formatHms(remSec)} left`
        : isSi
          ? `අතිරේක +${formatHms(-remSec)}`
          : `+${formatHms(-remSec)} overtime`}{' '}
      <span className="text-slate-500 dark:text-slate-400">
        ({isSi ? `ගතවූ ${formatHms(liveSec)}` : `${formatHms(liveSec)} elapsed`})
      </span>
    </span>
  );
};

const BlockDoneButton: React.FC<{
  block: ScheduleBlock;
  onDone: () => void;
}> = ({ block, onDone }) => {
  const { lang } = useI18n();
  const minReqSec = getMinCompleteSec(block);
  const isRunning = block.status === 'running';
  const [nowMs, setNowMs] = useState(() => Date.now());
  const canCompleteHonest = getBlockLiveSec(block, nowMs) >= minReqSec;

  useEffect(() => {
    if (!isRunning || canCompleteHonest) return;
    setNowMs(Date.now());
    let id: number | null = null;
    const start = () => {
      if (id === null && !document.hidden) {
        id = window.setInterval(() => setNowMs(Date.now()), 1000);
      }
    };
    const stop = () => {
      if (id !== null) {
        window.clearInterval(id);
        id = null;
      }
    };
    const onVis = () => {
      if (document.hidden) stop();
      else {
        setNowMs(Date.now());
        start();
      }
    };
    start();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [isRunning, canCompleteHonest, block.id, block.lastStartedAt, block.elapsedSec]);

  const minReq = Math.ceil(minReqSec / 60);
  const isSi = lang === 'si';

  return (
    <button
      type="button"
      onClick={onDone}
      title={
        block.cat === 'adaptive_buffer'
          ? isSi ? 'සක්‍රීය විවේකය අවසන් කර කාලසටහන යළි අරඹන්න' : 'End active break and resume schedule'
          : canCompleteHonest
            ? isSi ? 'සැසිය සම්පූර්ණ කළ ලෙස සලකුණු කරන්න' : 'Mark block completed'
            : isSi
              ? `පළමුව අවම වශයෙන් මිනිත්තු ${minReq} ක් ධාවනය කරන්න (ඉක්මන් අවසන් කිරීමේ දඩය ලකුණු -${PENALTY_EARLY_SPAM})`
              : `Run timer at least ${minReq}m first (early spam costs -${PENALTY_EARLY_SPAM} XP)`
      }
      className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
        canCompleteHonest
          ? 'bg-emerald-600 text-white hover:bg-emerald-500'
          : 'glass-subtle text-slate-600 hover:brightness-110 dark:text-slate-300'
      }`}
    >
      <Check className="h-3.5 w-3.5" />
      {block.cat === 'adaptive_buffer'
        ? isSi ? 'විවේකය නිමයි' : 'End Break'
        : canCompleteHonest
          ? isSi ? 'අවසන්' : 'Done'
          : isSi ? `අවසන් (${minReq}මි අවශ්‍යයි)` : `Done (${minReq}m req)`}
    </button>
  );
};

const BreakLiveLeftText: React.FC<{ block: ScheduleBlock }> = ({ block }) => {
  const { lang } = useI18n();
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    let id: number | null = null;
    const start = () => {
      if (id === null && !document.hidden) {
        id = window.setInterval(() => setNowMs(Date.now()), 1000);
      }
    };
    const stop = () => {
      if (id !== null) {
        window.clearInterval(id);
        id = null;
      }
    };
    const onVis = () => {
      if (document.hidden) stop();
      else {
        setNowMs(Date.now());
        start();
      }
    };
    start();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [block.id, block.brkEndAt]);

  return (
    <span className="font-semibold">
      {lang === 'si'
        ? `ඉතිරි ${formatHms(getBreakRemainingSec(block, nowMs))}`
        : `${formatHms(getBreakRemainingSec(block, nowMs))} left`}
    </span>
  );
};

export const PlannerView: React.FC<PlannerViewProps> = ({
  db,
  plan,
  selectedDate,
  appearance,
  onSelectDate,
  onSetTrack,
  onSetIntensity,
  onSetFocus,
  onSetBreakLen,
  onSetHardcoreHours,
  onTakeBreak,
  onSkipBreak,
  onPackNow,
  onResetDayPlan,
  onRolloverOverflow,
  onToggleSound,
  onBlockAction,
  onToggleUnitTheory,
  onOpenUnitMarks,
  onUpdateDayLog,
  onSyncPaperSectionToUnit,
  onDeleteCampaign,
  onOpenAddModal,
  onOpenSetupModal,
  onOpenWizard,
  onReorderToSlot,
  onSetSleepCutoff,
  onExportIcs,
}) => {
  const { lang } = useI18n();
  const isSi = lang === 'si';
  const minUnit = isSi ? 'මි' : 'm';
  const hrUnit = isSi ? 'පැ' : 'h';
  const xpLabel = isSi ? 'ලකුණු' : 'XP';
  const [confirmMissId, setConfirmMissId] = useState<string | null>(null);
  const [confirmUnlockId, setConfirmUnlockId] = useState<string | null>(null);
  const [expandedVtId, setExpandedVtId] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [previewIds, setPreviewIds] = useState<string[] | null>(null);
  const [showBreakPicker, setShowBreakPicker] = useState(false);
  const [customBreakMin, setCustomBreakMin] = useState(15);
  const [breakPopoverPos, setBreakPopoverPos] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });
  const breakPickerRef = useRef<HTMLDivElement | null>(null);
  const breakBtnRef = useRef<HTMLButtonElement | null>(null);
  const breakPopoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showBreakPicker) return;
    const updatePos = () => {
      const btn = breakBtnRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const popWidth = 288;
      const left = Math.max(12, Math.min(window.innerWidth - popWidth - 12, rect.right - popWidth));
      const top = Math.min(window.innerHeight - 260, rect.bottom + 8);
      setBreakPopoverPos({ top, left });
    };
    updatePos();
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !breakPickerRef.current?.contains(target) &&
        !breakPopoverRef.current?.contains(target)
      ) {
        setShowBreakPicker(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowBreakPicker(false);
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
    };
  }, [showBreakPicker]);

  const today = getTodayKey();
  const isToday = selectedDate === today;
  const nowMin = getNowMinutes(today);
  const day = db.days[selectedDate];
  const track: TrackType = day?.track || 'home';
  const blocks: ScheduleBlock[] = day?.[track] || [];
  const intensity = getEffectiveIntensity(day, db);
  const focus = getEffectiveFocus(day, db);
  const breakMin = getEffectiveBreakMin(day, db, plan);
  const capInfo = getDayCapacityInfo(selectedDate, day, db, plan);
  const prefSleep = getPreferredSleepCutoff(day, db);
  const warnings = computeDayWarnings(selectedDate, db, plan, lang);
  const stats = computeStats(db, plan);
  const breakdown = computeDaySubjectBreakdown(day, plan);

  const vtDoneCount = Object.values(db.days || {})
    .flatMap((d) => [...(d.class || []), ...(d.home || [])])
    .filter((b) => b.cat === 'vtaper' && b.status === 'completed' && getBlockEffectiveSec(b) >= 900)
    .length;
  const activeVtStage =
    plan.vtaper.length > 0
      ? plan.vtaper[Math.min(plan.vtaper.length - 1, Math.floor(vtDoneCount / 4))] || plan.vtaper[0]
      : undefined;

  const dayStudySec = blocks
    .filter((b) => b.status === 'completed' || b.status === 'running' || b.status === 'paused')
    .filter((b) => b.cat !== 'vtaper')
    .reduce((acc, b) => acc + getBlockEffectiveSec(b), 0);

  const activeCampaigns = (db.examCampaigns || []).filter((c) => c.targetDate >= today);
  const springTransition = useMemo(
    () => getSpringForLevel(appearance.animations),
    [appearance.animations]
  );

  useEffect(() => {
    setDraggedId(null);
    setPreviewIds(null);
  }, [selectedDate, track]);

  const clockFmt = appearance.clockFormat || '12h';
  const showClockSec = appearance.showClockSeconds !== false;
  const trainingEnabled = isTrainingEnabled(db);
  const trainingShortLabel = getTrainingShortLabel(db, lang);
  const hasSetup = Boolean(db.academicProfile?.setupCompleted);
  const eduLevel = db.academicProfile?.educationLevel || 'al';
  const isTraditionalPaperTrack = eduLevel === 'al' || eduLevel === 'ol';
  const adaptiveInsights = useMemo(() => computeAdaptiveInsights(db, plan, lang), [db, plan, lang]);
  const behavioralInsights = useMemo(() => computeBehavioralAnalytics(db, plan), [db, plan]);
  const levelShortLabel = !hasSetup
    ? isSi ? 'සැකසුම අවශ්‍යයි' : 'Setup Required'
    : eduLevel === 'ol'
      ? isSi ? 'සා.පෙළ' : 'O/L'
      : eduLevel === 'al'
        ? isSi ? 'උ.පෙළ' : 'A/L'
        : eduLevel === 'university'
          ? isSi ? 'විශ්වවිද්‍යාල' : 'Semester'
          : eduLevel === 'phd'
            ? isSi ? 'පර්යේෂණ' : 'Research'
            : isSi ? 'සැලැස්ම' : 'Plan';

  const academicScopeLabel = useMemo(() => {
    if (!hasSetup && plan.units.length === 0) {
      return isSi ? 'වැඩබිම සකසන්න / ගොනු ආයාත කරන්න' : 'Setup / Import Files';
    }
    const rawSubjs = db.academicProfile?.subjects?.length
      ? db.academicProfile.subjects.map((s) => (s === 'combined_maths' ? 'maths' : s))
      : activeExamSubjectsFromPlan(plan);
    const labels = rawSubjs.slice(0, 3).map((s) => {
      if (s === 'maths') {
        return db.academicProfile?.mathsPart === 'pure'
          ? isSi ? 'ශුද්ධ ගණිතය' : 'Pure'
          : db.academicProfile?.mathsPart === 'applied'
            ? isSi ? 'ව්‍යවහාරික ගණිතය' : 'Applied'
            : isSi ? 'ගණිතය' : 'Maths';
      }
      return getSubjectLabelI18n(s, lang, getSubjectDisplayName(s, db));
    });
    const extra = rawSubjs.length > 3 ? ` +${rawSubjs.length - 3}` : '';
    return `${levelShortLabel} · ${labels.join(' · ') || (isSi ? 'අභිරුචි සැලැස්ම' : 'Custom Plan')}${extra}`;
  }, [db, plan, hasSetup, levelShortLabel, isSi, lang]);

  function activeExamSubjectsFromPlan(p: PlanConfig): string[] {
    return getActiveExamSubjects(db, p);
  }

  const displayBlocks = useMemo(() => {
    const ordered =
      !draggedId || !previewIds
        ? blocks
        : (() => {
            const byId = new Map(blocks.map((b) => [b.id, b]));
            const picked = previewIds
              .map((id) => byId.get(id))
              .filter((b): b is ScheduleBlock => Boolean(b));
            const missing = blocks.filter((b) => !previewIds.includes(b.id));
            return [...picked, ...missing];
          })();
    if (appearance.hideCompletedBlocks && !draggedId) {
      return ordered.filter((b) => b.status !== 'completed');
    }
    return ordered;
  }, [blocks, draggedId, previewIds, appearance.hideCompletedBlocks]);

  const hiddenCompletedCount = appearance.hideCompletedBlocks
    ? blocks.filter((b) => b.status === 'completed').length
    : 0;

  const runningBlock = blocks.find((b) => b.status === 'running');
  const pausedBlock = blocks.find((b) => b.status === 'paused');
  const nextPendingBlock = blocks.find((b) => b.status === 'pending');
  const recBlock = isToday ? runningBlock || pausedBlock || nextPendingBlock : undefined;

  const configuredYears = useMemo(() => getConfiguredPaperYears(db), [db]);
  const defaultPaperYear = String(configuredYears[0] || 2025);

  const paperSections: DailyPaperSections = {
    mcq: { ...DEFAULT_PAPER_SECTIONS.mcq, year: defaultPaperYear, ...(day?.paperSections?.mcq || {}) },
    structured: { ...DEFAULT_PAPER_SECTIONS.structured, year: defaultPaperYear, ...(day?.paperSections?.structured || {}) },
    essay: { ...DEFAULT_PAPER_SECTIONS.essay, year: defaultPaperYear, ...(day?.paperSections?.essay || {}) },
  };

  const updatePaperSection = (
    key: 'mcq' | 'structured' | 'essay',
    patch: Partial<PaperSectionLog>
  ) => {
    onUpdateDayLog({
      paperSections: {
        ...paperSections,
        [key]: {
          ...paperSections[key],
          ...patch,
        },
      },
    });
  };

  const parsedSelDate = parseDateKey(selectedDate);
  const weekdayLabel = `${getDayNameI18n(parsedSelDate.getDay(), lang, true)}, ${getMonthNameI18n(parsedSelDate.getMonth(), lang)} ${parsedSelDate.getDate()}`;

  const targetDateForCountdown = (db.routineBlueprint?.targetExamDate || plan.meta.examDate || '').trim();
  const hasTargetCountdown = /^\d{4}-\d{2}-\d{2}$/.test(targetDateForCountdown);
  const rawDaysToAl = hasTargetCountdown ? diffDays(today, targetDateForCountdown) : null;
  const examSittingYear =
    db.routineBlueprint?.examYear ||
    (hasTargetCountdown ? Number(targetDateForCountdown.slice(0, 4)) : '') ||
    '';

  const activeExamSubjects = useMemo(() => getActiveExamSubjects(db, plan), [db, plan]);
  const allActiveSubjs = useMemo(() => getAllActiveSubjects(db, plan), [db, plan]);
  const scopedLinkUnits = useMemo(() => {
    const part = db.academicProfile?.mathsPart || 'all';
    return plan.units.filter((u) => {
      if (!activeExamSubjects.includes(u.subject)) return false;
      if (u.subject === 'maths' && part !== 'all' && u.part !== part) return false;
      return true;
    });
  }, [plan.units, activeExamSubjects, db.academicProfile?.mathsPart]);

  const pillarRows: Array<[string, number, string]> = useMemo(() => {
    const rows: Array<[string, number, string]> = [];
    const seenCanon = new Set<string>();
    const thTag = isSi ? 'සි' : 'th';
    const prTag = isSi ? 'ප්‍ර' : 'pr';
    const addCanonicalRow = (keyId: string, label: string, mins: number, detail: string) => {
      const key = keyId.toLowerCase();
      if (seenCanon.has(key)) {
        const existingIdx = rows.findIndex(([rLabel]) => rLabel.toLowerCase() === key);
        if (existingIdx >= 0) {
          const prevMin = rows[existingIdx][1];
          rows[existingIdx] = [rows[existingIdx][0], prevMin + mins, `${prevMin + mins}${minUnit}`];
        }
        return;
      }
      seenCanon.add(key);
      rows.push([label, mins, detail]);
    };

    if (activeExamSubjects.includes('maths')) {
      addCanonicalRow(
        'maths',
        isSi ? 'සංයුක්ත ගණිතය' : 'Maths',
        breakdown.mT + breakdown.mP,
        `${breakdown.mT}${minUnit} ${thTag} · ${breakdown.mP}${minUnit} ${prTag}`
      );
    }
    if (activeExamSubjects.includes('physics')) {
      addCanonicalRow(
        'physics',
        isSi ? 'භෞතික විද්‍යාව' : 'Physics',
        breakdown.pT + breakdown.pP,
        `${breakdown.pT}${minUnit} ${thTag} · ${breakdown.pP}${minUnit} ${prTag}`
      );
    }
    if (activeExamSubjects.includes('chemistry')) {
      addCanonicalRow(
        'chemistry',
        isSi ? 'රසායන විද්‍යාව' : 'Chemistry',
        breakdown.cT + breakdown.cP,
        `${breakdown.cT}${minUnit} ${thTag} · ${breakdown.cP}${minUnit} ${prTag}`
      );
    }

    for (const [cName, cMin] of Object.entries(breakdown.customSubjectTotals || {})) {
      const canon = canonicalizeSubjectName(cName, db);
      addCanonicalRow(canon, getSubjectLabelI18n(canon, lang, canon), cMin, `${cMin}${minUnit}`);
    }
    for (const s of allActiveSubjs) {
      if (activeExamSubjects.includes(s as 'maths' | 'physics' | 'chemistry')) continue;
      const disp = getSubjectDisplayName(s, db);
      addCanonicalRow(s, getSubjectLabelI18n(s, lang, disp), 0, `0${minUnit}`);
    }

    if (trainingEnabled || breakdown.vM > 0) {
      rows.push([trainingShortLabel, breakdown.vM, `${breakdown.vM}${minUnit}`]);
    }
    if ((db.routineBlueprint?.hobbies?.length || 0) > 0 || breakdown.hobbyM > 0) {
      rows.push([isSi ? 'විනෝදාංශ' : 'Hobbies', breakdown.hobbyM, `${breakdown.hobbyM}${minUnit}`]);
    }
    if (breakdown.classM > 0) {
      rows.push([isSi ? 'පාසල් / පන්ති' : 'School / Classes', breakdown.classM, `${breakdown.classM}${minUnit}`]);
    }
    if (breakdown.otherM > 0 || rows.length < 3) {
      rows.push([isSi ? 'මතක පුහුණුව / අධ්‍යයනය' : 'Recall / Study', breakdown.otherM, `${breakdown.otherM}${minUnit}`]);
    }
    return rows;
  }, [activeExamSubjects, allActiveSubjs, breakdown, db, trainingEnabled, trainingShortLabel, isSi, lang, minUnit]);

  const sectionMeta: Array<{
    key: 'mcq' | 'structured' | 'essay';
    title: string;
    defaultTotal: number;
  }> = [
    { key: 'mcq', title: isSi ? 'බහුවරණ කොටස' : 'MCQ Paper Block', defaultTotal: 50 },
    { key: 'structured', title: isSi ? 'ව්‍යුහගත රචනා කොටස' : 'Structured Essay Block', defaultTotal: 40 },
    { key: 'essay', title: isSi ? 'රචනා කොටස' : 'Essay Paper Block', defaultTotal: 60 },
  ];

  return (
    <div className="space-y-6">
      {/* Compact Gamified Status & KPI Strip (Magic UI MagicCard + NumberTicker + Circular Gauge) */}
      {appearance.showKpiStrip !== false && (
      <MagicCard className="rounded-2xl">
      <section className="grid grid-cols-1 divide-y divide-slate-200/60 dark:divide-white/10 sm:grid-cols-2 lg:grid-cols-5 lg:divide-x lg:divide-y-0">
        <div className="min-w-0 p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate" title={getRankLabelI18n(stats.rank, lang)}>
              {isSi ? `මට්ටම ${stats.level}/${stats.maxLevel}` : `Lv ${stats.level}/${stats.maxLevel}`} · {getRankLabelI18n(stats.rank, lang)}
            </span>
            {stats.xpPenalty > 0 && (
              <span className="font-mono text-[11px] tabular-nums text-rose-500 dark:text-rose-400 shrink-0">
                -{stats.xpPenalty.toLocaleString()}
              </span>
            )}
          </div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            <NumberTicker value={stats.xp} /> {xpLabel}
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/70 dark:bg-white/10">
            <div
              className="h-full transition-all duration-300"
              style={{ width: `${stats.lvlPct}%`, backgroundColor: 'var(--accent-primary)' }}
            />
          </div>
          <div className="mt-1 font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
            {isSi
              ? `${Math.round(stats.xpGainMult * 100)}% ලකුණු ඵලදාව · ${stats.penaltyMult.toFixed(2)}× දඩ`
              : `${Math.round(stats.xpGainMult * 100)}% XP yield · ${stats.penaltyMult.toFixed(2)}x pen`}
          </div>
        </div>

        <div className="min-w-0 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {isSi ? 'අඛණ්ඩතාව හා සංයෝජනය' : 'Consistency & Combo'}
          </div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {isSi ? (
              <>දින <NumberTicker value={stats.streak} /> · {stats.combo}×</>
            ) : (
              <><NumberTicker value={stats.streak} />d streak · {stats.combo}x</>
            )}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {stats.lockedCount > 0 ? (
              <span className="font-medium text-rose-600 dark:text-rose-400">
                {isSi
                  ? `අගුළු දැමූ ${stats.lockedCount} (මුදාගැනීමට ලකුණු ${TRADE_COST.toLocaleString()})`
                  : `${stats.lockedCount} locked (${TRADE_COST.toLocaleString()} XP unlock)`}
              </span>
            ) : (
              isSi ? 'අගුළු දැමූ සැසි නැත' : 'Zero locked blocks'
            )}
          </div>
        </div>

        <div className="flex min-w-0 items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {isSi ? 'සිද්ධාන්ත ආවරණය' : 'Theory Coverage'}
            </div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              <NumberTicker value={stats.theoryCount} /> / {stats.totalUnits}
            </div>
            <div className="mt-1 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {isSi
                ? `අවශ්‍ය වේගය: සතියට ${stats.thPaceWeek}`
                : `Pace needed: ${stats.thPaceWeek}/wk`}
            </div>
          </div>
          <AnimatedCircularProgressBar
            value={Math.round((stats.theoryCount / Math.max(1, stats.totalUnits)) * 100)}
            size={44}
            strokeWidth={9}
            className="shrink-0 text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex min-w-0 items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {stats.paperGoal}{' '}
              {isTraditionalPaperTrack
                ? isSi ? 'පසුගිය ප්‍රශ්න පත්‍ර' : 'Past Papers'
                : isSi ? 'ඉලක්ක සැසි' : 'Target Sessions'}
            </div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              <NumberTicker value={stats.eqPapers} /> / {stats.paperGoal}
            </div>
            <div className="mt-1 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {isSi
                ? `${stats.paperPct}% · සතියට ${stats.papPaceWeek} අවශ්‍යයි`
                : `${stats.paperPct}% · ${stats.papPaceWeek}/wk needed`}
            </div>
          </div>
          <AnimatedCircularProgressBar
            value={Math.min(100, Math.round(stats.paperPct))}
            size={44}
            strokeWidth={9}
            className="shrink-0 text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex min-w-0 items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <span className="truncate">
                {levelShortLabel}
                {examSittingYear ? ` ${examSittingYear}` : ''} {isSi ? 'සූදානම' : 'Readiness'}
              </span>
              <span className="accent-text font-mono shrink-0">
                {isSi ? `+${stats.xpAlJump}%` : `+${stats.xpAlJump}% XP`}
              </span>
            </div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {rawDaysToAl === null ? (
                <button
                  type="button"
                  onClick={onOpenSetupModal}
                  className="text-slate-500 hover:underline dark:text-slate-400"
                >
                  —
                </button>
              ) : rawDaysToAl < 0 ? (
                <button
                  type="button"
                  onClick={onOpenSetupModal}
                  className="text-amber-600 hover:underline dark:text-amber-400"
                  title={
                    isSi
                      ? `ඉලක්ක දිනය (${targetDateForCountdown}) පසු වී ඇත — ඊළඟ විභාග දිනය සකසන්න`
                      : `Target date (${targetDateForCountdown}) passed — click to set your next sitting`
                  }
                >
                  {isSi ? 'දිනය පසු විය' : 'Date Passed'}
                </button>
              ) : (
                isSi ? `දින ${rawDaysToAl} ක්` : `${rawDaysToAl}d left`
              )}
            </div>
            <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 truncate">
              {stats.isAlAPlusReady
                ? isSi
                  ? `මට්ටම ${stats.level}/${stats.maxLevel}: උපරිම`
                  : `Lv ${stats.level}/${stats.maxLevel}: Peak Ready`
                : trainingEnabled
                  ? isSi
                    ? `${trainingShortLabel} ${stats.vt}% · වාර ${stats.term}%`
                    : `${trainingShortLabel} ${stats.vt}% · Term ${stats.term}%`
                  : isSi
                    ? `වාර / ඇගයීම් ${stats.term}%`
                    : `Term / Eval ${stats.term}%`}
            </div>
          </div>
          <AnimatedCircularProgressBar
            value={stats.al}
            size={48}
            strokeWidth={9}
            className="shrink-0 text-slate-900 dark:text-slate-100"
          />
        </div>
      </section>
      </MagicCard>
      )}

      {/* Guided Task Assistant & Quick Deterministic Control Panel */}
      <section className="glass-panel rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ShimmerButton
            type="button"
            onClick={() => onOpenWizard('choose')}
          >
            <ListChecks className="h-4 w-4" />
            {isSi ? 'මඟපෙන්වන කාර්යය අරඹන්න' : 'Start Guided Task'}
          </ShimmerButton>
          <button
            type="button"
            onClick={onOpenSetupModal}
            className="glass-subtle inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-700 hover:brightness-110 dark:text-slate-200 whitespace-nowrap shrink-0"
            title={isSi ? 'අධ්‍යයන මට්ටම, විෂය ධාරාව සහ විෂයයන් වෙනස් කරන්න' : 'Change Academic Level, Stream & Subjects'}
          >
            <GraduationCap className="accent-text h-3.5 w-3.5" />
            <span>{academicScopeLabel}</span>
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-3 border-t border-slate-200/60 pt-4 dark:border-white/10 xl:flex-row xl:items-center xl:justify-between">
          {/* Primary Planning Tracks (Single-elevation tonal segments, zero nested cards) */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Focus Mode Track */}
            <div
              role="group"
              aria-label={isSi ? 'අවධාන මාදිලිය' : 'Focus mode'}
              className="inline-flex min-h-8 flex-wrap items-center gap-0.5 rounded-lg bg-slate-900/[0.06] p-0.5 dark:bg-white/[0.06]"
            >
              {(
                [
                  ['balanced', isSi ? 'සමතුලිත' : 'Balanced'],
                  ['theory', isSi ? 'සිද්ධාන්ත / ගැඹුරු' : 'Theory / Deep'],
                  [
                    'paper',
                    isTraditionalPaperTrack
                      ? isSi ? `ප්‍රශ්න පත්‍ර ${stats.paperGoal}` : `${stats.paperGoal} Papers`
                      : isSi ? 'පුහුණුව' : 'Practice',
                  ],
                  ...(trainingEnabled ? [['workout', trainingShortLabel] as [FocusMode, string]] : []),
                ] as Array<[FocusMode, string]>
              ).map(([val, label]) => {
                const isActive = focus === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => onSetFocus(val)}
                    className={`relative h-7 rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'text-slate-900 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId={appearance.animations === 'reduced' ? undefined : 'planner-focus-pill'}
                        transition={springTransition}
                        className="absolute inset-0 rounded-md bg-white shadow-xs dark:bg-white/15"
                      />
                    )}
                    <span className="relative z-10">{label}</span>
                  </button>
                );
              })}
            </div>

            <span className="hidden h-4 w-px bg-slate-200/80 dark:bg-white/10 sm:inline-block" aria-hidden="true" />

            {/* Intensity Mode Track */}
            <div
              role="group"
              aria-label={isSi ? 'තීව්‍රතා මාදිලිය' : 'Intensity mode'}
              className="inline-flex min-h-8 flex-wrap items-center gap-0.5 rounded-lg bg-slate-900/[0.06] p-0.5 dark:bg-white/[0.06]"
            >
              {(
                [
                  ['light', isSi ? 'සැහැල්ලු (25මි)' : 'Light · 25m'],
                  ['normal', isSi ? 'සාමාන්‍ය (15මි)' : 'Standard · 15m'],
                  ['hard', isSi ? 'දැඩි (5මි)' : 'Hardcore · 5m'],
                ] as Array<[IntensityMode, string]>
              ).map(([val, label]) => {
                const isActive = intensity === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => onSetIntensity(val)}
                    className={`relative h-7 rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? val === 'hard'
                          ? 'text-white'
                          : 'text-slate-900 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId={appearance.animations === 'reduced' ? undefined : 'planner-intensity-pill'}
                        transition={springTransition}
                        className={`absolute inset-0 rounded-md shadow-xs ${
                          val === 'hard'
                            ? 'bg-rose-600'
                            : 'bg-white dark:bg-white/15'
                        }`}
                      />
                    )}
                    <span className="relative z-10">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Break Duration, Sleep Target & Sound Cue Strip */}
          <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
            <div className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900/[0.06] px-1.5 py-0.5 dark:bg-white/[0.06]">
              <span className="px-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {isSi ? 'විවේකය' : 'Break'}
              </span>
              <div className="flex items-center gap-0.5">
                {[5, 10, 15, 20, 30].map((m) => {
                  const isActive = breakMin === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onSetBreakLen(m)}
                      className={`relative h-7 rounded-md px-2 font-mono text-xs tabular-nums whitespace-nowrap transition-colors ${
                        isActive
                          ? 'text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId={appearance.animations === 'reduced' ? undefined : 'planner-break-pill'}
                          transition={springTransition}
                          className="accent-btn absolute inset-0 rounded-md shadow-xs"
                        />
                      )}
                      <span className="relative z-10">{m}{minUnit}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900/[0.06] px-2.5 whitespace-nowrap dark:bg-white/[0.06]">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {isSi ? 'නින්ද' : 'Sleep'}
              </span>
              <select
                value={prefSleep}
                onChange={(e) => onSetSleepCutoff(Number(e.target.value))}
                className="bg-transparent font-mono text-xs font-medium text-slate-800 focus:outline-none dark:text-slate-100"
              >
                {[1320, 1350, 1380, 1410, 1440, 1500, 1560, 1590, 1620, 1650, 1680].map((val) => (
                  <option key={val} value={val}>
                    {formatClockTime(val, clockFmt, lang)}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={onToggleSound}
              title={
                db.soundMuted
                  ? isSi ? 'ශබ්ද සංඥා සක්‍රීය කරන්න' : 'Unmute timer cues'
                  : isSi ? 'ශබ්ද සංඥා නිහඬ කරන්න' : 'Mute timer cues'
              }
              aria-label={db.soundMuted ? 'Unmute timer cues' : 'Mute timer cues'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900/[0.06] text-slate-600 transition-colors hover:bg-slate-900/[0.1] hover:text-slate-900 dark:bg-white/[0.06] dark:text-slate-300 dark:hover:bg-white/[0.12] dark:hover:text-white shrink-0"
            >
              {db.soundMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {/* Hardcore Daily Hours Slider (ONLY visible on Today when Hardcore Mode is active) */}
        {isToday && intensity === 'hard' && (() => {
          const sliderMax = Math.max(1, capInfo.maxFreeHours);
          const sliderVal = Math.max(
            1,
            Math.min(sliderMax, capInfo.hardcoreHours ?? Math.min(sliderMax, 8))
          );
          const scheduledHrs = (capInfo.scheduledFlexMin / 60).toFixed(1);
          return (
            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 backdrop-blur-md sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {capInfo.cutoffPassed
                    ? isSi
                      ? `දැඩි මාදිලියේ අධ්‍යයන අයවැය (අද නින්ද සීමාව ${formatClockTime(capInfo.effectiveCutoff, clockFmt, lang)} පසු වී ඇත)`
                      : `Hardcore Mode Study Budget (Sleep cutoff ${formatClockTime(capInfo.effectiveCutoff, clockFmt, lang)} passed today)`
                    : isSi
                      ? `දැඩි මාදිලියේ අධ්‍යයන අයවැය (අද උපරිම 1${hrUnit} – ${sliderMax}${hrUnit})`
                      : `Hardcore Mode Study Budget (1h – ${sliderMax}h max available today)`}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  {capInfo.cutoffPassed
                    ? isSi
                      ? `ඔබේ වත්මන් වේලාව අද නින්ද සීමාව (${formatClockTime(capInfo.effectiveCutoff, clockFmt, lang)}) ඉක්මවා ඇත — රාත්‍රී අධ්‍යයනය සඳහා සීමාව වැඩි කරන්න හෝ හෙට දිනය සැලසුම් කරන්න · `
                      : `Your current clock is past today's ${formatClockTime(capInfo.effectiveCutoff, clockFmt, lang)} sleep target — raise Sleep target for late-night study or plan tomorrow · `
                    : isSi
                      ? 'මෙය සකස් කිරීමෙන් අද දින කාලසටහනේ සැසි ස්වයංක්‍රීයව ප්‍රසාරණය හෝ කෙටි වේ · '
                      : 'Adjusting this dynamically expands or trims blocks across today’s normal and exam-prep schedules · '}
                  <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                    {isSi ? `පැය ${scheduledHrs} සැලසුම් කර ඇත` : `${scheduledHrs}h scheduled`}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-3 sm:w-80">
                <input
                  type="range"
                  min={1}
                  max={sliderMax}
                  step={1}
                  disabled={sliderMax <= 1}
                  value={sliderVal}
                  onChange={(e) => onSetHardcoreHours(Number(e.target.value))}
                  className="w-full cursor-pointer accent-rose-600 disabled:cursor-not-allowed disabled:opacity-50"
                />
                <span className="w-14 text-right font-mono text-sm font-bold tabular-nums text-rose-700 dark:text-rose-300">
                  {sliderVal}{hrUnit}
                </span>
              </div>
            </div>
          );
        })()}
        {!isToday && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-300/50 bg-white/40 px-3.5 py-2 text-[11px] text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
            <span>
              {isSi
                ? `ඔබ ${selectedDate} දිනයේ සැලසුම නරඹමින් සිටී — මෙහි වෙනස්කම් අද දිනයට බල නොපායි.`
                : `Viewing ${selectedDate} — edits here stay scoped to this date without modifying today's workspace defaults.`}
            </span>
          </div>
        )}
      </section>

      {/* Active Exam Campaigns */}
      {activeCampaigns.length > 0 && (
        <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {activeCampaigns.map((camp) => {
            const left = Math.max(0, diffDays(today, camp.targetDate));
            const campSubjLabel =
              camp.subject === 'maths'
                ? camp.part === 'applied'
                  ? isSi ? 'ව්‍යවහාරික ගණිතය' : 'APPLIED MATHS'
                  : camp.part === 'pure'
                    ? isSi ? 'ශුද්ධ ගණිතය' : 'PURE MATHS'
                    : isSi ? 'සංයුක්ත ගණිතය' : 'COMBINED MATHS'
                : getSubjectLabelI18n(camp.subject, lang, camp.subject.toUpperCase());
            return (
              <div
                key={camp.id}
                className="glass-panel flex items-center justify-between gap-4 rounded-2xl px-4 py-3"
              >
                <div>
                  <div className="accent-text text-xs font-medium">
                    {isSi
                      ? `සක්‍රීය විභාග වේග සැලසුම · සංකීර්ණත්වය ${camp.complexityPct}% · දින ${left} ඉතිරියි`
                      : `Active Exam Sprint · ${camp.complexityPct}% Complexity · ${left}d left`}
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {isSi
                      ? `${campSubjLabel} විභාගය (${camp.targetDate}) — ඒකක ${camp.unitIds.length} සහ ප්‍රශ්න පත්‍ර ${camp.targetPapers}`
                      : `${campSubjLabel} Exam (${camp.targetDate}) — ${camp.unitIds.length} units & ${camp.targetPapers} papers`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteCampaign(camp.id)}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-200/50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-white/10 whitespace-nowrap shrink-0"
                >
                  {isSi ? 'මකන්න' : 'Clear'}
                </button>
              </div>
            );
          })}
        </section>
      )}

      {/* Day Navigation Toolbar (responsive wrap prevents clipping longer Sinhala labels) */}
      <section className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="glass-panel flex items-center rounded-xl shrink-0">
            <button
              type="button"
              onClick={() => onSelectDate(addDays(selectedDate, -1))}
              className="p-1.5 text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              aria-label={isSi ? 'පෙර දිනය' : 'Previous day'}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onSelectDate(today)}
              title={
                isToday
                  ? isSi ? 'අද දිනය බලමින්' : 'Viewing Today'
                  : isSi ? `අද වෙත යන්න (${today})` : `Jump back to Today (${today})`
              }
              className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
            >
              <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
              <span className="font-mono tabular-nums">{selectedDate}</span>
              <span className="text-slate-500 dark:text-slate-400">
                · {weekdayLabel}
                {isToday ? (isSi ? ' · අද' : ' · Today') : ''}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSelectDate(addDays(selectedDate, 1))}
              className="p-1.5 text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              aria-label={isSi ? 'ඊළඟ දිනය' : 'Next day'}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          {!isToday && (
            <button
              type="button"
              onClick={() => onSelectDate(today)}
              className="glass-panel accent-text rounded-xl px-2.5 py-1.5 text-xs font-semibold hover:brightness-110 whitespace-nowrap shrink-0"
              title={isSi ? `අද දිනයට ආපසු යන්න (${today})` : `Return to Today (${today})`}
            >
              {isSi ? 'අද' : 'Today'}
            </button>
          )}

          <div className="glass-subtle flex items-center gap-0.5 rounded-xl p-1 shrink-0">
            <button
              type="button"
              onClick={() => onSetTrack('class')}
              className={`rounded-lg px-2 py-1 text-xs font-medium whitespace-nowrap ${
                track === 'class'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-white/15 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {db.routineBlueprint?.hasSchool === false
                ? isSi ? 'පන්ති' : 'Class'
                : isSi ? 'පාසල්' : 'School'}
            </button>
            <button
              type="button"
              onClick={() => onSetTrack('home')}
              className={`rounded-lg px-2 py-1 text-xs font-medium whitespace-nowrap ${
                track === 'home'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-white/15 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {isSi ? 'නිවස' : 'Home'}
            </button>
          </div>

          <LiveClockBadge clockFormat={clockFmt} showSeconds={showClockSec} />
        </div>

        <div ref={breakPickerRef} className="relative flex flex-wrap items-center gap-1.5">
          {isToday && (
            <button
              ref={breakBtnRef}
              type="button"
              aria-haspopup="true"
              aria-expanded={showBreakPicker}
              onClick={() => {
                setCustomBreakMin(breakMin);
                const btn = breakBtnRef.current;
                if (btn) {
                  const rect = btn.getBoundingClientRect();
                  const popWidth = 288;
                  setBreakPopoverPos({
                    top: Math.min(window.innerHeight - 260, rect.bottom + 8),
                    left: Math.max(12, Math.min(window.innerWidth - popWidth - 12, rect.right - popWidth)),
                  });
                }
                setShowBreakPicker((v) => !v);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 backdrop-blur-md hover:bg-emerald-500/25 dark:text-emerald-300 whitespace-nowrap shrink-0"
            >
              <Coffee className="h-3.5 w-3.5 shrink-0" />
              <span>{isSi ? `විවේකය (${breakMin}${minUnit})` : `Break (${breakMin}m)`}</span>
              <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform ${showBreakPicker ? 'rotate-180' : ''}`} />
            </button>
          )}
          <button
            type="button"
            onClick={onPackNow}
            title={isSi ? 'දැන් සිට සකසන්න' : 'Pack Now'}
            aria-label={isSi ? 'දැන් සිට සකසන්න' : 'Pack Now'}
            className="glass-panel inline-flex items-center justify-center rounded-xl p-2 text-slate-800 hover:brightness-110 dark:text-slate-100 shrink-0"
          >
            <Wand2 className="h-3.5 w-3.5 shrink-0" />
          </button>
          <button
            type="button"
            onClick={onResetDayPlan}
            title={isSi ? 'මෙම දිනය සහ ඉදිරි සැලසුම් යළි සකසන්න' : 'Reset this day & future planned edits'}
            aria-label={isSi ? 'මෙම දිනය සහ ඉදිරි සැලසුම් යළි සකසන්න' : 'Reset this day & future planned edits'}
            className="glass-panel inline-flex items-center justify-center rounded-xl p-2 text-slate-700 hover:brightness-110 dark:text-slate-200 shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" />
          </button>
          <button
            type="button"
            onClick={onExportIcs}
            title={isSi ? 'දින 7ක දින දසුන් ගොනුව නිර්යාත කරන්න' : 'Export 7-Day .ics Calendar'}
            aria-label={isSi ? 'දින දසුන නිර්යාත කරන්න' : 'Export .ics Calendar'}
            className="glass-panel inline-flex items-center justify-center rounded-xl p-2 text-slate-700 hover:brightness-110 dark:text-slate-200 shrink-0"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
          </button>
          <button
            type="button"
            onClick={onOpenAddModal}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span>{isSi ? 'එක් කරන්න' : 'Add'}</span>
          </button>

          {showBreakPicker &&
            typeof document !== 'undefined' &&
            createPortal(
              <div
                ref={breakPopoverRef}
                style={{ top: breakPopoverPos.top, left: breakPopoverPos.left }}
                className="glass-panel fixed z-50 w-72 rounded-2xl border border-emerald-500/35 p-3.5 shadow-2xl"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <span>{isSi ? 'විවේක කාල පරාසය තෝරන්න' : 'Select Break Time Frame'}</span>
                  <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                    {isSi ? 'සජීවී ගණනය' : 'Live Countdown'}
                  </span>
                </div>
                <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                  {[5, 10, 15, 20, 25, 30, 45, 60].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        onTakeBreak(m);
                        setShowBreakPicker(false);
                      }}
                      className={`rounded-lg py-1.5 font-mono text-xs font-semibold tabular-nums transition-colors ${
                        breakMin === m
                          ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                          : 'glass-subtle text-slate-700 hover:brightness-110 dark:text-slate-200'
                      }`}
                    >
                      {m}{minUnit}
                    </button>
                  ))}
                </div>
                <form
                  className="mt-3 flex items-center gap-1.5 border-t border-slate-200/60 pt-2.5 dark:border-white/10"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const mins = Math.max(1, Math.min(180, Math.round(customBreakMin || 10)));
                    onTakeBreak(mins);
                    setShowBreakPicker(false);
                  }}
                >
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={customBreakMin}
                    onChange={(e) => setCustomBreakMin(Math.max(1, Math.min(180, Number(e.target.value))))}
                    aria-label={isSi ? 'අභිරුචි විවේක මිනිත්තු' : 'Custom break minutes'}
                    className="w-16 rounded-lg border border-slate-300/70 bg-white/80 px-2 py-1.5 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                  />
                  <span className="text-xs text-slate-500 dark:text-slate-400">{isSi ? 'මිනි' : 'min'}</span>
                  <button
                    type="submit"
                    className="ml-auto rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap"
                  >
                    {isSi ? 'විවේකය අරඹන්න' : 'Start Break'}
                  </button>
                </form>
              </div>,
              document.body
            )}
        </div>
      </section>

      {/* Overload & Late-Night Warning Banner */}
      {warnings.length > 0 && (
        <section className="flex flex-col gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            {warnings.map((w) => (
              <div
                key={w.code}
                className={`flex items-center gap-2 text-xs font-medium ${
                  w.severity === 'danger'
                    ? 'text-rose-700 dark:text-rose-300'
                    : 'text-amber-800 dark:text-amber-200'
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>{w.message}</span>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={onRolloverOverflow}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-500 whitespace-nowrap shrink-0"
          >
            {isSi ? 'අතිරික්ත සැසි හෙටට ගෙන යන්න' : 'Roll Overflow to Tomorrow'}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </section>
      )}

      {/* Main Split Workspace: Timeline + Sidebar */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Timeline List */}
        <div
          className="space-y-2.5 lg:col-span-8"
          onDragOver={(e) => {
            if (draggedId) e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (!draggedId) return;
            const order = previewIds || blocks.map((x) => x.id);
            const targetIdx = order.indexOf(draggedId);
            const id = draggedId;
            setDraggedId(null);
            setPreviewIds(null);
            if (targetIdx >= 0) onReorderToSlot(id, targetIdx);
          }}
        >
          {/* Up Next / Active / Resume Paused Spotlight Card (Magic UI BorderBeam focal anchor) */}
          {recBlock && (
            <div className="glass-panel relative flex flex-col gap-3 overflow-hidden rounded-2xl px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
              {appearance.animations !== 'reduced' && (
                <BorderBeam size={80} duration={5.5} borderWidth={1.5} />
              )}
              <div className="relative z-10 min-w-0">
                <div className="accent-text text-xs font-semibold">
                  {recBlock.status === 'running'
                    ? isSi ? 'සක්‍රීය සැසිය ක්‍රියාත්මකයි' : 'Active Session Running'
                    : recBlock.status === 'paused'
                      ? isSi ? 'විරාම ගත සැසිය යළි අරඹන්න' : 'Resume Paused Session'
                      : isSi ? 'ඊළඟට නිර්දේශිත සැසිය' : 'Up Next Recommended'}
                  <span className="mx-1.5">·</span>
                  <span className="font-mono tabular-nums">
                    {formatClockTime(recBlock.start, clockFmt, lang)} – {formatClockTime(recBlock.end, clockFmt, lang)}
                  </span>
                </div>
                <div className="mt-0.5 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {translateBlockTitle(
                    recBlock.title,
                    {
                      cat: recBlock.cat,
                      unitId: recBlock.unit,
                      customSubject: recBlock.customSubject,
                      stage: recBlock.stage,
                    },
                    lang,
                    plan,
                    db
                  )}
                </div>
              </div>
              {recBlock.status === 'running' ? (
                <button
                  type="button"
                  onClick={() => onBlockAction(recBlock.id, 'pause')}
                  className="glass-subtle relative z-10 inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-slate-800 hover:brightness-110 dark:text-slate-100 whitespace-nowrap shrink-0"
                >
                  <Pause className="h-3.5 w-3.5" />
                  {isSi ? 'විරාම කරන්න' : 'Pause Session'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onBlockAction(recBlock.id, 'start')}
                  className="accent-btn relative z-10 inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Play className="h-3.5 w-3.5" />
                  {recBlock.status === 'paused'
                    ? isSi ? 'දැන් යළි අරඹන්න' : 'Resume Now'
                    : isSi ? 'දැන් අරඹන්න' : 'Start Now'}
                </button>
              )}
            </div>
          )}

          {hiddenCompletedCount > 0 && (
            <div className="glass-subtle rounded-xl px-3.5 py-2 text-xs text-slate-500 dark:text-slate-400">
              {isSi
                ? `සැකසුම් මඟින් සම්පූර්ණ කළ සැසි ${hiddenCompletedCount} ක් සඟවා ඇත.`
                : `${hiddenCompletedCount} completed block${hiddenCompletedCount === 1 ? '' : 's'} hidden via Settings.`}
            </div>
          )}

          {displayBlocks.length === 0 ? (
            <div className="glass-panel rounded-2xl p-8 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                {blocks.length > 0 && hiddenCompletedCount > 0
                  ? isSi
                    ? `${selectedDate} සඳහා සියලු සැසි ${hiddenCompletedCount} සම්පූර්ණ කර ඇත.`
                    : `All ${hiddenCompletedCount} blocks for ${selectedDate} are completed.`
                  : isSi
                    ? `${selectedDate} සඳහා සැලසුම් කළ සැසි නොමැත.`
                    : `No blocks scheduled for ${selectedDate}.`}
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={onOpenAddModal}
                  className="accent-btn rounded-lg px-4 py-2 text-xs font-semibold"
                >
                  {isSi ? 'පළමු සැසිය එක් කරන්න' : 'Add First Block'}
                </button>
                {!hasSetup && (
                  <button
                    type="button"
                    onClick={onOpenSetupModal}
                    className="glass-subtle rounded-lg px-4 py-2 text-xs font-semibold text-slate-700 hover:brightness-110 dark:text-slate-200"
                  >
                    {isSi ? 'සැකසුම හෝ ගොනු ආයාත කරන්න' : 'Setup & Import Files'}
                  </button>
                )}
              </div>
            </div>
          ) : (
            displayBlocks.map((b) => {
              const isDone = b.status === 'completed';
              const isRunning = b.status === 'running';
              const isPaused = b.status === 'paused';
              const isMissed = b.status === 'missed';
              const isUnsched = b.status === 'unscheduled';
              const immutable = isImmutableClass(b);
              const canDrag = !immutable && !isDone && !isRunning && !isMissed;
              const isDragging = draggedId === b.id;
              const xpDelta = getBlockXpDelta(b);
              const effMin = Math.round(getBlockEffectiveSec(b) / 60);
              const durMin = Math.max(10, b.end - b.start);
              const idealMin = b.ideal || durMin;
              const thDone = b.unit ? Boolean(db.theoryUnits?.[b.unit]) : false;

              const customTraining =
                db.routineBlueprint?.bodyTraining &&
                db.routineBlueprint.bodyTraining.style !== 'vtaper_calisthenics' &&
                db.routineBlueprint.bodyTraining.enabled
                  ? db.routineBlueprint.bodyTraining
                  : null;
              const isTrainingBlock = b.cat === 'vtaper' || (Boolean(customTraining) && b.cat === 'walk');
              const rawVtStage =
                b.cat === 'vtaper' && !customTraining && plan.vtaper.length > 0
                  ? plan.vtaper[Math.min(plan.vtaper.length - 1, Math.max(0, (b.stage || 1) - 1))]
                  : null;
              const vtStage = rawVtStage ? translateTrainingStage(rawVtStage, lang) : null;
              const activeExercises = customTraining
                ? isTrainingBlock
                  ? customTraining.exercises.map((ex) => translateExercise(ex, lang))
                  : []
                : vtStage?.exercises || [];
              const exerciseHeaderLabel = customTraining
                ? isSi
                  ? `${translateBlockTitle(customTraining.title, { cat: b.cat }, lang, plan, db)} (අභ්‍යාස ${activeExercises.length})`
                  : `${customTraining.title} (${activeExercises.length} drills)`
                : vtStage
                  ? isSi
                    ? `${vtStage.label} (ව්‍යායාම ${vtStage.exercises.length})`
                    : `${vtStage.label} (${vtStage.exercises.length} exercises)`
                  : '';
              const isNoPaywallCat =
                b.cat === 'adaptive_buffer' || b.cat === 'free_time' || b.cat === 'hobby';
              const isPenaltyFreeCat = b.cat === 'adaptive_buffer' || b.cat === 'free_time';

              const breakLeftSec =
                isDone && b.brk && isToday ? getBreakRemainingSec(b) : 0;
              const hasLiveBreak = Boolean(
                isDone &&
                  b.brk &&
                  isToday &&
                  breakLeftSec > 0 &&
                  (b.brkEndAt ? true : b.brk[0] <= nowMin && nowMin < b.brk[1])
              );

              return (
                <motion.div
                  key={b.id}
                  layout={draggedId ? 'position' : false}
                  transition={springTransition}
                  onDragOver={(e) => {
                    if (!draggedId) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (draggedId === b.id) return;
                    setPreviewIds((prev) => {
                      const base = prev ? [...prev] : blocks.map((x) => x.id);
                      const fromIdx = base.indexOf(draggedId);
                      const toIdx = base.indexOf(b.id);
                      if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return prev;
                      base.splice(fromIdx, 1);
                      base.splice(toIdx, 0, draggedId);
                      return base;
                    });
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!draggedId) return;
                    const order = previewIds || blocks.map((x) => x.id);
                    const targetIdx = order.indexOf(draggedId);
                    const id = draggedId;
                    setDraggedId(null);
                    setPreviewIds(null);
                    if (targetIdx >= 0) onReorderToSlot(id, targetIdx);
                  }}
                  className="space-y-2.5"
                >
                  <SpotlightCard
                    spotlightColor={
                      isRunning
                        ? 'rgba(59, 130, 246, 0.22)'
                        : isDone
                          ? 'rgba(16, 185, 129, 0.12)'
                          : 'rgba(148, 163, 184, 0.11)'
                    }
                    draggable={canDrag}
                    onDragStart={(e) => {
                      if (!canDrag) {
                        e.preventDefault();
                        return;
                      }
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', b.id);
                      setDraggedId(b.id);
                      setPreviewIds(blocks.map((x) => x.id));
                    }}
                    onDragEnd={() => {
                      if (draggedId && previewIds) {
                        const targetIdx = previewIds.indexOf(draggedId);
                        const id = draggedId;
                        setDraggedId(null);
                        setPreviewIds(null);
                        if (targetIdx >= 0) onReorderToSlot(id, targetIdx);
                      } else {
                        setDraggedId(null);
                        setPreviewIds(null);
                      }
                    }}
                    className={`rounded-2xl p-4 transition-all duration-150 ${
                      canDrag ? 'cursor-grab active:cursor-grabbing' : ''
                    } ${
                      isDragging
                        ? 'scale-[1.01] opacity-75 ring-2 ring-[var(--accent-primary)] shadow-2xl'
                        : isRunning
                          ? 'ring-2 ring-[var(--accent-primary)]'
                          : isMissed
                            ? 'border-rose-500/45 bg-rose-500/10'
                            : isDone
                              ? 'border-emerald-500/35'
                              : ''
                    }`}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        {canDrag && (
                          <span
                            className="mt-0.5 shrink-0 text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-200"
                            title={isSi ? 'අනුපිළිවෙල වෙනස් කිරීමට ඇදගෙන යන්න' : 'Drag anywhere in timeline to reorder'}
                            aria-hidden="true"
                          >
                            <GripVertical className="h-4 w-4" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                              {isUnsched
                                ? isSi ? 'සැලසුම් නොකළ' : 'Unscheduled'
                                : `${formatClockTime(b.start, clockFmt, lang)} – ${formatClockTime(b.end, clockFmt, lang)}`}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{durMin}{minUnit}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {b.cat === 'class_session' && b.custom
                                ? isSi ? 'පන්ති අධ්‍යයන සැසිය' : 'Class Study Block'
                                : getCategoryLabel(b.cat, plan, db, b.customSubject, lang)}
                            </span>
                            {b.unit && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className={`font-mono ${isSi ? '' : 'uppercase'}`}>
                                  {translateUnitCode(b.unit, lang)}
                                  {thDone ? ' ✓' : ''}
                                </span>
                              </>
                            )}
                            {immutable && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{isSi ? 'ස්ථාවර නැංගුරම' : 'Fixed Anchor'}</span>
                              </>
                            )}
                          </div>

                        <div
                          className={`mt-1 text-sm font-semibold ${
                            isDone
                              ? 'text-slate-500 line-through dark:text-slate-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {translateBlockTitle(
                            b.title,
                            {
                              cat: b.cat,
                              unitId: b.unit,
                              customSubject: b.customSubject,
                              stage: b.stage,
                            },
                            lang,
                            plan,
                            db
                          )}
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                          {isDone && (
                            <span className="font-mono font-medium tabular-nums text-emerald-600 dark:text-emerald-400">
                              {b.cat === 'adaptive_buffer'
                                ? isSi ? `විවේකය නිමයි · මිනි ${effMin} විවේකය` : `Break completed · ${effMin}m rest`
                                : b.cat === 'free_time'
                                  ? isSi ? `නිදහස් වේලාව නිමයි · මිනි ${effMin}` : `Free time completed · ${effMin}m`
                                  : isSi
                                    ? `සම්පූර්ණයි · ${effMin}${minUnit} / ${idealMin}${minUnit} වාර්තා විය · +${xpDelta} ${xpLabel}`
                                    : `Completed · ${effMin}m / ${idealMin}m logged · +${xpDelta} XP`}
                            </span>
                          )}
                          {(isRunning || isPaused) && (
                            <BlockLiveCountdown block={b} idealMin={idealMin} />
                          )}
                          {isMissed && !isNoPaywallCat && (
                            <span className="inline-flex items-center gap-1 font-mono font-medium tabular-nums text-rose-600 dark:text-rose-400">
                              <Lock className="h-3 w-3" />
                              {isSi
                                ? `මඟහැරුණි (${xpDelta} දඩය) · අගුල ඇරීමට: ලකුණු ${TRADE_COST.toLocaleString()}`
                                : `Missed (${xpDelta} XP penalty) · Paywall: ${TRADE_COST.toLocaleString()} XP to unlock`}
                            </span>
                          )}
                          {isMissed && b.cat === 'hobby' && (
                            <span className="font-mono font-medium text-slate-500 dark:text-slate-400">
                              {isSi ? 'විනෝදාංශය මඟහැරියා (දඩ ලකුණු 0)' : 'Hobby skipped (0 XP penalty)'}
                            </span>
                          )}
                          {isUnsched && (
                            <span className="text-amber-600 dark:text-amber-400">
                              {isSi
                                ? `අතිරික්තය (${b.reason === 'hour_cap' ? 'දැඩි පැය සීමාව ඉක්මවා ඇත' : 'නින්ද සීමාවට පෙර ඉඩ මදියි'})`
                                : `Overflow (${b.reason === 'hour_cap' ? 'beyond Hardcore hour cap' : 'no room before cutoff'})`}
                            </span>
                          )}
                        </div>

                        {/* Expandable Training Exercise Checklist inside block */}
                        {isTrainingBlock && activeExercises.length > 0 && (
                          <div className="mt-2">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedVtId(expandedVtId === b.id ? null : b.id)
                              }
                              className="accent-text inline-flex items-center gap-1 text-xs font-medium hover:underline"
                            >
                              {expandedVtId === b.id ? (
                                <ChevronDown className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5" />
                              )}
                              {exerciseHeaderLabel}
                            </button>
                            {expandedVtId === b.id && (
                              <ul className="glass-subtle mt-2 space-y-1.5 rounded-xl p-3 text-xs">
                                {activeExercises.map((ex, idx) => (
                                  <li key={idx}>
                                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                                      {ex.name}
                                    </span>{' '}
                                    <span className="accent-text font-mono">
                                      — {ex.prescription}
                                    </span>
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                      {ex.cue}
                                    </div>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        )}
                        </div>
                      </div>

                      {/* Controls */}
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {isMissed && b.cat === 'hobby' ? (
                          <button
                            type="button"
                            onClick={() => onBlockAction(b.id, 'unlock')}
                            className="glass-subtle inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-700 hover:brightness-110 dark:text-slate-200 whitespace-nowrap"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            {isSi ? 'විනෝදාංශය යළි සකසන්න' : 'Restore Hobby'}
                          </button>
                        ) : isMissed && b.needsTrade && !isNoPaywallCat ? (
                          confirmUnlockId === b.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  onBlockAction(b.id, 'unlock');
                                  setConfirmUnlockId(null);
                                }}
                                disabled={stats.xp < TRADE_COST}
                                className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-40 whitespace-nowrap"
                              >
                                {isSi
                                  ? `තහවුරු -${TRADE_COST.toLocaleString()} ${xpLabel}`
                                  : `Confirm -${TRADE_COST.toLocaleString()} XP`}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmUnlockId(null)}
                                className="glass-subtle rounded-lg px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300"
                              >
                                {isSi ? 'අවලංගු' : 'Cancel'}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmUnlockId(b.id)}
                              disabled={stats.xp < TRADE_COST}
                              title={
                                stats.xp < TRADE_COST
                                  ? isSi
                                    ? `ලකුණු ${TRADE_COST.toLocaleString()} අවශ්‍යයි (ඔබ සතු ලකුණු ${stats.xp.toLocaleString()})`
                                    : `Need ${TRADE_COST.toLocaleString()} XP (you have ${stats.xp.toLocaleString()} XP)`
                                  : isSi
                                    ? `අගුල ඇරීමට ලකුණු ${TRADE_COST.toLocaleString()} වැය කරන්න`
                                    : `Spend ${TRADE_COST.toLocaleString()} XP to unlock`
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-500/20 disabled:opacity-40 dark:text-amber-300 whitespace-nowrap"
                            >
                              <Unlock className="h-3.5 w-3.5" />
                              {isSi
                                ? `අගුල අරින්න (${TRADE_COST.toLocaleString()})`
                                : `Unlock (${TRADE_COST.toLocaleString()} XP)`}
                            </button>
                          )
                        ) : isDone ? (
                          <>
                            {b.unit && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onToggleUnitTheory(b.unit!)}
                                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                                    thDone
                                      ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                                      : 'glass-subtle text-slate-700 hover:brightness-110 dark:text-slate-200'
                                  }`}
                                >
                                  <BookCheck className="h-3.5 w-3.5" />
                                  {thDone
                                    ? isSi ? 'සිද්ධාන්ත ආවරණය විය' : 'Theory Covered'
                                    : isSi ? 'සිද්ධාන්ත සලකුණු' : 'Mark Theory'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onOpenUnitMarks(b.unit!)}
                                  className="glass-subtle inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:brightness-110 dark:text-slate-200 whitespace-nowrap"
                                >
                                  <FileSpreadsheet className="h-3.5 w-3.5" />
                                  {isSi ? 'ලකුණු සටහන්' : 'Log Marks'}
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => onBlockAction(b.id, 'undo')}
                              title={
                                isPenaltyFreeCat
                                  ? isSi ? 'සැසිය ආපසු හරවන්න' : 'Revert block'
                                  : isSi
                                    ? `සැසිය ආපසු හරවන්න (දඩය ලකුණු -${PENALTY_UNDO})`
                                    : `Revert block to pending (-${PENALTY_UNDO} XP penalty)`
                              }
                              className="glass-subtle inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-700 hover:brightness-110 dark:text-slate-200 whitespace-nowrap"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              {isPenaltyFreeCat
                                ? isSi ? 'ආපසු හරවන්න' : 'Undo'
                                : isSi ? `ආපසු (-${PENALTY_UNDO})` : `Undo (-${PENALTY_UNDO})`}
                            </button>
                          </>
                        ) : (
                          <>
                            {isRunning ? (
                              <button
                                type="button"
                                onClick={() => onBlockAction(b.id, 'pause')}
                                className="glass-subtle inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-800 hover:brightness-110 dark:text-slate-100 whitespace-nowrap"
                              >
                                <Pause className="h-3.5 w-3.5" />
                                {isSi ? 'විරාමය' : 'Pause'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onBlockAction(b.id, 'start')}
                                className="accent-btn inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                              >
                                <Play className="h-3.5 w-3.5" />
                                {isPaused ? (isSi ? 'යළි අරඹන්න' : 'Resume') : isSi ? 'අරඹන්න' : 'Start'}
                              </button>
                            )}

                            <BlockDoneButton
                              block={b}
                              onDone={() => onBlockAction(b.id, 'done')}
                            />

                            {!immutable && !isPenaltyFreeCat && (
                              <button
                                type="button"
                                onClick={() => onBlockAction(b.id, 'rollover_one')}
                                title={
                                  isNoPaywallCat
                                    ? isSi ? 'හෙටට ගෙන යන්න' : 'Move to tomorrow'
                                    : isSi
                                      ? `හෙටට ගෙන යන්න (ගාස්තුව ලකුණු -${PENALTY_DEFER})`
                                      : `Move to tomorrow (-${PENALTY_DEFER} XP fee)`
                                }
                                className="glass-subtle inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:brightness-110 dark:text-slate-200 whitespace-nowrap"
                              >
                                <SkipForward className="h-3.5 w-3.5" />
                                {isSi ? 'හෙටට' : 'Tomorrow'}
                              </button>
                            )}

                            {b.cat !== 'adaptive_buffer' && (
                              isNoPaywallCat ? (
                                <button
                                  type="button"
                                  onClick={() => onBlockAction(b.id, 'miss')}
                                  className="glass-subtle rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:brightness-110 dark:text-slate-300 whitespace-nowrap"
                                >
                                  {isSi ? 'මඟහරින්න' : 'Skip'}
                                </button>
                              ) : confirmMissId === b.id ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onBlockAction(b.id, 'miss');
                                      setConfirmMissId(null);
                                    }}
                                    className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 whitespace-nowrap"
                                  >
                                    {isSi ? 'මඟහැරීම තහවුරු (අගුළු වේ!)' : 'Confirm Miss (Locks!)'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmMissId(null)}
                                    className="glass-subtle rounded-lg px-2 py-1.5 text-xs text-slate-600 dark:text-slate-300"
                                  >
                                    {isSi ? 'අවලංගු' : 'Cancel'}
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmMissId(b.id)}
                                  className="rounded-lg border border-rose-500/40 px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-500/10 dark:text-rose-400 whitespace-nowrap"
                                >
                                  {isSi ? 'මඟහැරුණා' : 'Miss'}
                                </button>
                              )
                            )}

                            {!immutable && (
                              <button
                                type="button"
                                onClick={() => onBlockAction(b.id, 'delete')}
                                title={
                                  isPenaltyFreeCat
                                    ? isSi ? 'සැසිය ඉවත් කරන්න' : 'Remove block'
                                    : isSi
                                      ? `සැසිය ඉවත් කරන්න (දඩය ලකුණු -${PENALTY_DELETE})`
                                      : `Remove block (-${PENALTY_DELETE} XP penalty)`
                                }
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/50 hover:text-rose-600 dark:hover:bg-white/10"
                                aria-label={isSi ? 'සැසිය මකන්න' : 'Delete block'}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </SpotlightCard>

                  {/* Inline Break Strip after completed blocks */}
                  {isDone && b.brk && (
                    <div
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-xs backdrop-blur-md ${
                        hasLiveBreak
                          ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'glass-subtle text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <span className="font-medium">
                        {hasLiveBreak
                          ? isSi ? '● සක්‍රීය ප්‍රතිසාධන විවේකය' : '● Active Recovery Break'
                          : isSi ? 'ප්‍රතිසාධන විවේකය' : 'Recovery Break'}{' '}
                        ({b.brk[1] - b.brk[0]}{minUnit})
                      </span>
                      <div className="flex items-center gap-3 font-mono tabular-nums">
                        {hasLiveBreak && (
                          <>
                            <BreakLiveLeftText block={b} />
                            <button
                              type="button"
                              onClick={() => onSkipBreak(b.id)}
                              className="rounded border border-emerald-500/40 px-2 py-0.5 font-sans text-xs font-semibold hover:bg-emerald-500/20"
                            >
                              {isSi ? 'විවේකය මඟහරින්න' : 'Skip Break'}
                            </button>
                          </>
                        )}
                        <span>
                          {formatClockTime(b.brk[0], clockFmt, lang)} – {formatClockTime(b.brk[1], clockFmt, lang)}
                        </span>
                      </div>
                    </div>
                  )}
                </motion.div>
              );
            })
          )}
        </div>

        {/* Right Sidebar: 3-Block Daily Paper Log + 4-Pillar Balance + V-Taper Routine */}
        <aside className="space-y-4 lg:col-span-4">
          {/* 3-Block Daily Paper Log (MCQ / Structured / Essay with Marks — clean hairline dividers, zero nested card-soup) */}
          <MagicCard className="rounded-2xl p-5">
            <div className="flex items-center justify-between border-b border-slate-200/60 pb-3 dark:border-white/10">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isSi ? 'දෛනික ප්‍රශ්න පත්‍ර හා ක්‍රියාත්මක සටහන' : 'Daily Paper & Execution Log'}
              </h3>
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {isSi ? `අධ්‍යයනය ${formatDurationSec(dayStudySec, lang)}` : `${formatDurationSec(dayStudySec, lang)} study`}
              </span>
            </div>

            {/* Three Dedicated Paper Section Rows: MCQ, Structured, Essay */}
            <div className="mt-3 divide-y divide-slate-200/50 dark:divide-white/10">
              {sectionMeta.map(({ key, title, defaultTotal }) => {
                const sec = paperSections[key];
                const pct =
                  sec.total > 0 ? Math.min(100, Math.round((sec.got / sec.total) * 100)) : null;

                return (
                  <div
                    key={key}
                    className="py-3 first:pt-1 last:pb-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {title}
                      </span>
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums ${
                          pct === null
                            ? 'text-slate-400'
                            : pct > 90
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : pct >= 70
                                ? 'accent-text'
                                : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {pct !== null
                          ? `${pct}% (${sec.got}/${sec.total})`
                          : isSi ? 'ලකුණු නැත' : 'No marks'}
                      </span>
                    </div>

                    <div className="mt-2 grid grid-cols-3 gap-2">
                      <label className="min-w-0 text-[11px] text-slate-500 dark:text-slate-400">
                        {isSi ? 'ප්‍රශ්න පත්‍ර' : 'Papers'}
                        <input
                          type="number"
                          min={0}
                          step={1}
                          value={sec.papers}
                          onChange={(e) =>
                            updatePaperSection(key, {
                              papers: Math.max(0, Math.round(Number(e.target.value) || 0)),
                            })
                          }
                          className="mt-0.5 w-full rounded border border-slate-300/70 bg-white/80 px-2 py-1 font-mono text-xs text-slate-900 focus:border-[var(--accent-primary)] focus:outline-none dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                        />
                      </label>
                      <label className="min-w-0 text-[11px] text-slate-500 dark:text-slate-400">
                        {isSi ? 'ලැබුණු ලකුණු' : 'Marks Got'}
                        <input
                          type="number"
                          min={0}
                          value={sec.got}
                          onChange={(e) =>
                            updatePaperSection(key, {
                              got: Math.max(0, Number(e.target.value)),
                            })
                          }
                          className="mt-0.5 w-full rounded border border-slate-300/70 bg-white/80 px-2 py-1 font-mono text-xs text-slate-900 focus:border-[var(--accent-primary)] focus:outline-none dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                        />
                      </label>
                      <label className="min-w-0 text-[11px] text-slate-500 dark:text-slate-400">
                        {isSi ? 'මුළු ලකුණු' : 'Out Of'}
                        <input
                          type="number"
                          min={1}
                          value={sec.total || defaultTotal}
                          onChange={(e) =>
                            updatePaperSection(key, {
                              total: Math.max(1, Number(e.target.value)),
                            })
                          }
                          className="mt-0.5 w-full rounded border border-slate-300/70 bg-white/80 px-2 py-1 font-mono text-xs text-slate-900 focus:border-[var(--accent-primary)] focus:outline-none dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                        />
                      </label>
                    </div>

                    {/* Optional Syllabus Unit Sync */}
                    <div className="mt-2 flex items-center gap-1.5">
                      <select
                        value={sec.unitId || ''}
                        onChange={(e) =>
                          updatePaperSection(key, {
                            unitId: e.target.value || undefined,
                          })
                        }
                        className="min-w-0 flex-1 rounded border border-slate-300/70 bg-white/80 px-2 py-1 text-[11px] text-slate-800 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-200"
                      >
                        <option value="">{isSi ? 'ඒකකයක් සම්බන්ධ කරන්න (අත්‍යවශ්‍ය නොවේ)' : 'Link unit (optional)'}</option>
                        {scopedLinkUnits.map((u) => (
                          <option key={u.id} value={u.id}>
                            {translateUnitCode(u.code, lang)} · {translateUnitTitle(u.id, lang, u.title)}
                          </option>
                        ))}
                      </select>
                      <select
                        value={sec.year || defaultPaperYear}
                        onChange={(e) => updatePaperSection(key, { year: e.target.value })}
                        aria-label={isSi ? `${title} වර්ෂය` : `${title} paper year`}
                        className="w-20 rounded border border-slate-300/70 bg-white/80 px-1.5 py-1 font-mono text-[11px] text-slate-800 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-200"
                      >
                        {!configuredYears.some((y) => String(y) === (sec.year || defaultPaperYear)) && (
                          <option value={sec.year || defaultPaperYear}>
                            {sec.year || defaultPaperYear}
                          </option>
                        )}
                        {configuredYears.map((y) => (
                          <option key={y} value={String(y)}>
                            {y}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!sec.unitId || (sec.total || 0) <= 0}
                        onClick={() =>
                          sec.unitId &&
                          onSyncPaperSectionToUnit(
                            key,
                            sec.unitId,
                            (sec.year || defaultPaperYear).trim() || defaultPaperYear,
                            sec.got,
                            sec.total || defaultTotal
                          )
                        }
                        className="accent-btn rounded px-2 py-1 text-[11px] font-semibold disabled:opacity-40 whitespace-nowrap shrink-0"
                      >
                        {isSi ? 'සුරකින්න' : 'Save'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-200/60 pt-3 dark:border-white/10">
              <label className="text-xs text-slate-600 dark:text-slate-400">
                {isSi ? 'සම්පූර්ණ කළ මුළු ප්‍රශ්න' : 'Total Qs Done'}
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={day?.questionsDone ?? 0}
                  onChange={(e) =>
                    onUpdateDayLog({
                      questionsDone: Math.max(0, Math.round(Number(e.target.value) || 0)),
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300/70 bg-white/80 px-3 py-1.5 font-mono text-sm text-slate-900 focus:border-[var(--accent-primary)] focus:outline-none dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                />
              </label>

              <label className="text-xs text-slate-600 dark:text-slate-400">
                {isSi ? 'අතිරේක සම්පූර්ණ ප්‍රශ්න පත්‍ර' : 'Extra Full Papers'}
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={day?.extraFullPapers ?? 0}
                  onChange={(e) =>
                    onUpdateDayLog({
                      extraFullPapers: Math.max(0, Math.round(Number(e.target.value) || 0)),
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300/70 bg-white/80 px-3 py-1.5 font-mono text-sm text-slate-900 focus:border-[var(--accent-primary)] focus:outline-none dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                />
              </label>
            </div>

            <label className="mt-3 block text-xs text-slate-600 dark:text-slate-400">
              {isSi ? 'වැරදි, දුර්වල ඒකක හා පුහුණු සටහන්' : 'Mistakes, Weak Topics & Workout Notes'}
              <textarea
                rows={3}
                value={day?.notes ?? ''}
                onChange={(e) => onUpdateDayLog({ notes: e.target.value })}
                placeholder={
                  isSi
                    ? 'දුර්වල සූත්‍ර, සුළු අතපසුවීම් හෝ ව්‍යායාම ප්‍රගතිය සටහන් කරන්න...'
                    : 'Log weak formulas, silly mistakes, or calisthenics progression...'
                }
                className="mt-1 w-full rounded-lg border border-slate-300/70 bg-white/80 px-3 py-2 text-sm text-slate-900 focus:border-[var(--accent-primary)] focus:outline-none dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
              />
            </label>
          </MagicCard>

          {/* Daily Balance & Auto-Adaptive Pacing */}
          <MagicCard className="rounded-2xl p-5">
            <div className="flex items-center justify-between border-b border-slate-200/60 pb-3 dark:border-white/10">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isSi ? 'දෛනික සමතුලිතතාව' : 'Daily Balance'}
              </h3>
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {isSi
                  ? `සි ${breakdown.theoryMin}${minUnit} · ප්‍ර ${breakdown.practiceMin}${minUnit}`
                  : `Th ${breakdown.theoryMin}m · Pr ${breakdown.practiceMin}m`}
              </span>
            </div>

            <div className="mt-3 space-y-2.5">
              {pillarRows.slice(0, 5).map(([label, totMin]) => {
                const pct = Math.min(100, Math.round((totMin / Math.max(1, breakdown.totalMin)) * 100));
                return (
                  <div key={label}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-700 dark:text-slate-300">{label}</span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {totMin}{minUnit} ({pct}%)
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/70 dark:bg-white/10">
                      <div
                        className="h-full transition-all duration-300"
                        style={{ width: `${pct}%`, backgroundColor: 'var(--accent-primary)' }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 space-y-1.5 border-t border-slate-200/60 pt-3 text-xs dark:border-white/10">
              {pillarRows.map(([label, totMin, detail]) => (
                <div key={label} className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-400">{label}</span>
                  <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {totMin}{minUnit}{' '}
                    <span className="text-slate-400 dark:text-slate-500">({detail})</span>
                  </span>
                </div>
              ))}
            </div>

            {db.routineBlueprint?.autoAdaptEnabled !== false && adaptiveInsights.summaryLines.length > 0 && (
              <div className="glass-subtle mt-3 rounded-xl px-3 py-2 text-[11px] text-slate-600 dark:text-slate-300">
                <span className="accent-text font-semibold">{isSi ? 'ස්වයං-අනුගත: ' : 'Auto-Adapt: '}</span>
                {adaptiveInsights.summaryLines[0]}
              </div>
            )}
            {(behavioralInsights.avgStartLatencyMin !== null ||
              behavioralInsights.subjectMultipliers.length > 0) && (
              <div className="glass-subtle mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-1.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  {isSi ? 'චක්‍රය:' : 'Cycle:'} {behavioralInsights.optimalCycleWorkMin}/{behavioralInsights.optimalCycleBreakMin}{minUnit}
                </span>
                {behavioralInsights.avgStartLatencyMin !== null && (
                  <span className={behavioralInsights.avoidanceAlert ? 'text-rose-500 font-semibold' : ''}>
                    {isSi ? 'ප්‍රමාදය:' : 'Latency:'} {behavioralInsights.avgStartLatencyMin}{minUnit}
                  </span>
                )}
              </div>
            )}
          </MagicCard>

          {/* Active Body Training Routine Card */}
          {(() => {
            const bt = db.routineBlueprint?.bodyTraining;
            if ((bt && (!bt.enabled || bt.style === 'none')) || (!bt && !activeVtStage)) {
              return (
                <MagicCard className="rounded-2xl p-5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {isSi ? 'සක්‍රීය විවේකය හා ප්‍රතිසාධනය' : 'Active Rest & Recovery'}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {isSi
                          ? 'දැනට ශරීර පුහුණු සැසි සැලසුම් කර නැත. සැකසුමෙන් ඕනෑම වේලාවක ව්‍යායාම එක් කරන්න.'
                          : 'No body training scheduled right now. Add workouts anytime in Setup.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenSetupModal}
                      className="glass-subtle rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-800 hover:brightness-110 dark:text-slate-100 whitespace-nowrap shrink-0"
                    >
                      {isSi ? 'සකසන්න' : 'Configure'}
                    </button>
                  </div>
                </MagicCard>
              );
            }
            const useCustomTraining = Boolean(
              bt && (bt.style !== 'vtaper_calisthenics' || !activeVtStage)
            );
            const localizedStage = activeVtStage ? translateTrainingStage(activeVtStage, lang) : null;
            const cardTitle =
              useCustomTraining && bt
                ? translateBlockTitle(bt.title, { cat: 'vtaper' }, lang, plan, db)
                : localizedStage?.label || (isSi ? 'ශරීර පුහුණුව' : 'Body Training');
            const cardSub =
              useCustomTraining && bt
                ? isSi
                  ? `${trainingShortLabel} · මිනි ${bt.durationMin} සැසිය`
                  : `${trainingShortLabel} · ${bt.durationMin}m split`
                : isSi
                  ? `සක්‍රීය පුහුණු අදියර · සැසි ${vtDoneCount} ක් වාර්තා විය`
                  : `Active Training Stage · ${vtDoneCount} sessions logged`;
            const exercises = (
              useCustomTraining && bt ? bt.exercises || [] : localizedStage?.exercises || []
            ).map((ex) => (useCustomTraining ? translateExercise(ex, lang) : ex));

            return (
              <MagicCard className="rounded-2xl p-5">
                <div className="border-b border-slate-200/60 pb-3 dark:border-white/10">
                  <div className="text-xs text-slate-500 dark:text-slate-400">{cardSub}</div>
                  <h3 className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {cardTitle}
                  </h3>
                </div>
                <ul className="mt-3 space-y-3">
                  {exercises.map((ex, i) => (
                    <li
                      key={i}
                      className="border-b border-slate-200/50 pb-2.5 last:border-0 last:pb-0 dark:border-white/10"
                    >
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {ex.name}
                      </div>
                      <div className="accent-text mt-0.5 font-mono text-xs">
                        {ex.prescription}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{ex.cue}</div>
                    </li>
                  ))}
                </ul>
              </MagicCard>
            );
          })()}
        </aside>
      </div>
    </div>
  );
};
