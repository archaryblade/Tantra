import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  Eye,
  MoonStar,
  Save,
  Search,
  Settings,
  Sun,
  ThumbsDown,
  ThumbsUp,
  Users,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Toaster, toast as sonnerToast } from 'sonner';
import type {
  CategoryId,
  FocusMode,
  IntensityMode,
  PaperClassEntry,
  PaperClassGroup,
  PlanConfig,
  PlannerAction,
  ScheduleBlock,
  TermTestRecord,
  ThemeId,
  TrackType,
  UnifiedUnit,
  UnitMarkYear,
  WorklogDB,
} from './types.ts';
import { ensureDayRecord, hasAnyScheduleSource, regenerateUpcomingFromBlueprint, resetLogsOnly, resetPlansOnly, resetTimelineFromDate } from './lib/migrate.ts';
import { createEmptyWorklogDb, parseDataImportJson } from './lib/planImport.ts';
import {
  SESSION_PRESETS,
  createDefaultBlueprint,
  estimateCognitiveState,
  getSubjectDisplayName,
  runSessionPreset,
  type SessionPresetId,
} from './lib/studyEngine.ts';
import {
  adjustScheduleForHardcoreHours,
  closePastDays,
  endDayNow,
  getDayCapacityInfo,
  getEffectiveBreakMin,
  getEffectiveIntensity,
  isImmutableClass,
  packDaySchedule,
  reorderBlockToSlot,
  rolloverBlocksToTomorrow,
} from './lib/scheduler.ts';
import {
  buildExamPrepCampaign,
  syncActiveCampaignToDayTrack,
  type ExamPrepRequest,
} from './lib/examPrep.ts';
import { applyPlannerActions } from './lib/nlp.ts';
import {
  ACCENTS,
  DEFAULT_APPEARANCE,
  THEMES,
  applyAppearanceToDocument,
  getSpringForLevel,
  resolveAppearance,
} from './lib/themes.ts';
import {
  playCompleteTone,
  playErrorTone,
  playStartTone,
  setAudioMuted,
  useStudyAudioTools,
} from './lib/useStudyAudioTools.ts';
import { addDays, formatMin12, getNowMinutes, getTodayKey, parseClockStr } from './lib/time.ts';
import { clamp } from './lib/math.ts';
import {
  FOCUS_GRACE_SEC,
  FOCUS_PAPER_SWITCH_PENALTY,
  FOCUS_PENALTY_PER_10S,
  PENALTY_DEFER,
  PENALTY_DELETE,
  PENALTY_EARLY_SPAM,
  PENALTY_UNDO,
  TRADE_COST,
  calcUnitStats,
  computeStats,
  getBlockLiveSec,
  getBlockXpDelta,
  getBreakRemainingSec,
  getLevelModifiers,
  getMinCompleteSec,
  isPaperBlock,
} from './lib/xp.ts';
import {
  bootstrapWorkspace,
  clearLocalAutosaveBackup,
  flushWorkspaceBeacon,
  importWorkspaceDb,
  importWorkspacePlanFile,
  importWorkspaceSetupFiles,
  importWorkspaceSyllabusFile,
  isAutosaveActive,
  persistWorkspaceDb,
  resetWorkspaceToBlank,
  saveLocalBackupSync,
  type SetupImportBundle,
  type StorageBackendMode,
} from './lib/storageApi.ts';
import { PlannerView } from './components/PlannerView.tsx';
import { SyllabusView } from './components/SyllabusView.tsx';
import { ProgressView } from './components/ProgressView.tsx';
import { SettingsDrawer } from './components/SettingsDrawer.tsx';
import { WallpaperBackdrop } from './components/WallpaperBackdrop.tsx';
import { ExamPrepModal } from './components/ExamPrepModal.tsx';
import { AddBlockModal } from './components/AddBlockModal.tsx';
import { UnitMarksModal } from './components/UnitMarksModal.tsx';
import { FloatingTimer, FocusOverlay, MiniTimerDock } from './components/FocusWidgets.tsx';
import { GuidedTaskWizard, type WizardFlow } from './components/GuidedTaskWizard.tsx';
import { AcademicSetupModal } from './components/AcademicSetupModal.tsx';
import { ToolsView } from './components/ToolsView.tsx';
import { CommandPaletteModal } from './components/CommandPaletteModal.tsx';
import { FeatureTourModal } from './components/FeatureTourModal.tsx';
import { AccountBar } from './components/ui.tsx';
import { DictionaryMenuBarApplet, VoiceInputMenuBarApplet } from './components/MenuBarApplets.tsx';
import { Dock, DockIcon } from './components/magicui.tsx';
import { ClickSpark } from './components/reactbits.tsx';
import { CursorOverlay } from './components/CursorOverlay.tsx';
import { useWakeful } from './lib/useWakeful.ts';
import { useBodyDoubling } from './lib/useBodyDoubling.ts';
import { useParakeetVoice } from './lib/parakeetVoiceEngine.ts';
import {
  appendAuditChainEntry,
  buildIcsCalendar,
  pushEventLog,
  signAuditEntry,
} from './lib/trustAndGraph.ts';
import { getToolPlugin, getVisibleToolPlugins, resolveEnabledToolIds } from './tools/index.ts';
import { I18nContext, translateWith, type I18nKey, type Language, type TranslationVars } from './lib/i18n.ts';

type TabKey = 'planner' | 'syllabus' | 'progress' | 'tools';

function parseRouteFromHash(): { tab: TabKey; toolId: string | null; isStudyRoomInvite: boolean } {
  if (typeof window === 'undefined') {
    return { tab: 'planner', toolId: null, isStudyRoomInvite: false };
  }
  const hash = window.location.hash || '';
  if (hash.includes('studyroom=')) {
    return { tab: 'tools', toolId: 'body_doubling', isStudyRoomInvite: true };
  }
  const cleaned = hash.replace(/^#\/?/, '').split('?')[0];
  const parts = cleaned.split('/').filter(Boolean);
  const head = parts[0] as TabKey | undefined;
  if (head === 'syllabus' || head === 'progress' || head === 'planner') {
    return { tab: head, toolId: null, isStudyRoomInvite: false };
  }
  if (head === 'tools') {
    return { tab: 'tools', toolId: parts[1] || null, isStudyRoomInvite: false };
  }
  return { tab: 'planner', toolId: null, isStudyRoomInvite: false };
}

function cloneDb(db: WorklogDB): WorklogDB {
  return structuredClone(db);
}

export default function App() {
  const initialRoute = useMemo(() => parseRouteFromHash(), []);
  const [db, setDb] = useState<WorklogDB | null>(null);
  const lang: Language = db?.language === 'si' ? 'si' : 'en';
  const wakeful = useWakeful(lang);
  const audioTools = useStudyAudioTools();
  const bodyDoubling = useBodyDoubling();
  const [plan, setPlan] = useState<PlanConfig | null>(null);
  const [planMeta, setPlanMeta] = useState<{
    syllabusRaw: unknown;
    hasCustomPlan: boolean;
    hasCustomSyllabus: boolean;
  }>({ syllabusRaw: null, hasCustomPlan: false, hasCustomSyllabus: false });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>(initialRoute.tab);
  const [activeToolIdRoute, setActiveToolIdRoute] = useState<string | null>(initialRoute.toolId);
  const [selectedDate, setSelectedDate] = useState<string>(getTodayKey());
  const [lastDarkTheme, setLastDarkTheme] = useState<ThemeId>('obsidian');
  const [lastLightTheme, setLastLightTheme] = useState<ThemeId>('daylight');
  const [storageMode, setStorageMode] = useState<StorageBackendMode>('server');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isManualSaving, setIsManualSaving] = useState(false);

  const [showExamModal, setShowExamModal] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [requestedToolId, setRequestedToolId] = useState<string | null>(initialRoute.toolId);
  const [marksUnit, setMarksUnit] = useState<UnifiedUnit | null>(null);
  const [showFocusOverlay, setShowFocusOverlay] = useState(false);
  const [showAcademicSetup, setShowAcademicSetup] = useState(false);
  const [showFeatureTour, setShowFeatureTour] = useState(false);
  const [confirmEndDay, setConfirmEndDay] = useState(false);
  const [paperHubGuard, setPaperHubGuard] = useState<{ active: boolean; title?: string }>({
    active: false,
  });
  const [wizardState, setWizardState] = useState<{
    open: boolean;
    flow: WizardFlow;
    query?: string;
  }>({ open: false, flow: 'choose' });

  const isSavingRef = useRef(false);
  const pendingSaveRef = useRef<{ db: WorklogDB; mode: StorageBackendMode } | null>(null);
  const dbRef = useRef<WorklogDB | null>(null);
  const planRef = useRef<PlanConfig | null>(null);
  const storageModeRef = useRef<StorageBackendMode>(storageMode);
  const selectedDateRef = useRef<string>(selectedDate);
  const knownServerRevRef = useRef<number>(1);
  const syncedCampTrackKeysRef = useRef<Set<string>>(new Set());
  const prevNonToolsTabRef = useRef<Exclude<TabKey, 'tools'>>('planner');
  const lastInputAtRef = useRef<number>(Date.now());
  const keystrokeTimesRef = useRef<number[]>([]);
  const lastAutoPilotAtRef = useRef<number>(0);
  const [cogTick, setCogTick] = useState(0);
  const [clockNowMs, setClockNowMs] = useState(() => Date.now());

  if (tab !== 'tools') {
    prevNonToolsTabRef.current = tab;
  }

  dbRef.current = db;
  planRef.current = plan;
  storageModeRef.current = storageMode;
  selectedDateRef.current = selectedDate;

  const t = useCallback(
    (key: I18nKey, vars?: TranslationVars) => translateWith(lang, key, vars),
    [lang]
  );

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
      document.title = t('brand.full');
    }
  }, [lang, t]);

  const showToast = useCallback((msg: string) => {
    pushEventLog(msg);
    sonnerToast.custom(
      (id) => (
        <button
          type="button"
          onClick={() => sonnerToast.dismiss(id)}
          className="glass-panel mx-auto flex max-w-md items-center justify-center rounded-full border border-slate-300/60 px-4 py-2 text-xs font-medium text-slate-800 shadow-2xl transition-transform hover:scale-[1.01] dark:border-white/15 dark:text-slate-100"
        >
          <span className="truncate">{msg}</span>
        </button>
      ),
      { duration: 3200 }
    );
  }, []);

  const handleSetPaperHubGuardActive = useCallback((active: boolean, title?: string) => {
    setPaperHubGuard((prev) =>
      prev.active === active && prev.title === title ? prev : { active, title }
    );
  }, []);

  // Sync URL hash <-> active tab/tool while preserving #studyroom= invites
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.location.hash.includes('studyroom=') && tab === 'tools') return;
    const nextHash =
      tab === 'tools'
        ? activeToolIdRoute
          ? `#/tools/${encodeURIComponent(activeToolIdRoute)}`
          : '#/tools'
        : `#/${tab}`;
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${nextHash}`);
    }
  }, [tab, activeToolIdRoute]);

  useEffect(() => {
    const onHash = () => {
      const parsed = parseRouteFromHash();
      setTab(parsed.tab);
      if (parsed.toolId) {
        setActiveToolIdRoute(parsed.toolId);
        setRequestedToolId(parsed.toolId);
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const appearance = useMemo(() => resolveAppearance(db?.appearance), [db?.appearance]);

  useEffect(() => {
    applyAppearanceToDocument(appearance);
    if (THEMES[appearance.themeId]?.isDark) {
      setLastDarkTheme((prev) => (prev === appearance.themeId ? prev : appearance.themeId));
    } else if (THEMES[appearance.themeId]) {
      setLastLightTheme((prev) => (prev === appearance.themeId ? prev : appearance.themeId));
    }
  }, [appearance]);

  useEffect(() => {
    const showMenuClock = appearance.menuBar?.showClock !== false;
    if (!showMenuClock) return;
    const stepMs = appearance.showClockSeconds !== false ? 1000 : 15000;
    const id = window.setInterval(() => setClockNowMs(Date.now()), stepMs);
    return () => window.clearInterval(id);
  }, [appearance.menuBar?.showClock, appearance.showClockSeconds]);

  const flushSaveQueue = useCallback(async () => {
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    try {
      while (pendingSaveRef.current) {
        const next = pendingSaveRef.current;
        pendingSaveRef.current = null;
        next.db.rev = Math.max(
          Number(next.db.rev) || 1,
          knownServerRevRef.current,
          Number(dbRef.current?.rev) || 1
        );
        const data = await persistWorkspaceDb(next.db, next.mode);
        if (data && 'rev' in data) {
          knownServerRevRef.current = Math.max(knownServerRevRef.current, Number(data.rev) || 1);
          if (data.mergedDb) {
            dbRef.current = data.mergedDb;
            setDb(data.mergedDb);
            saveLocalBackupSync(data.mergedDb);
            pushEventLog(
              lang === 'si'
                ? 'සමගාමී සංස්කරණ ගැටුම ස්වයංක්‍රීයව ඒකාබද්ධ කෙරිණි.'
                : 'Concurrent edit conflict merged safely.',
              'system'
            );
          } else if (dbRef.current) {
            dbRef.current.rev = knownServerRevRef.current;
            saveLocalBackupSync(dbRef.current);
          }
        } else if (data && 'conflictStashed' in data) {
          knownServerRevRef.current = Math.max(knownServerRevRef.current, Number(data.serverRev) || 1);
          if (data.serverDb) {
            dbRef.current = data.serverDb;
            setDb(data.serverDb);
          }
          showToast(
            lang === 'si'
              ? 'ගැටුමක් හඳුනාගැනිණි — ඔබේ පිටපත දේශීයව ආරක්ෂිතව සුරකින ලදී.'
              : 'Sync conflict detected — your copy was stashed locally instead of overwriting.'
          );
        } else {
          showToast(
            lang === 'si'
              ? 'වැඩබිම් වෙනස්කම් සේවාදායකයේ සුරැකිය නොහැකි විය (දේශීයව සුරකින ලදී)'
              : 'Unable to save workspace changes (saved locally)'
          );
        }
      }
    } finally {
      isSavingRef.current = false;
    }
  }, [lang, showToast]);

  const persistDb = useCallback(
    (nextDb: WorklogDB, modeOverride?: StorageBackendMode, force = false) => {
      if (!force && !isAutosaveActive(nextDb)) {
        setHasUnsavedChanges(true);
        return;
      }
      const activeMode = modeOverride ?? storageModeRef.current;
      saveLocalBackupSync(nextDb);
      pendingSaveRef.current = { db: nextDb, mode: activeMode };
      setHasUnsavedChanges(false);
      void flushSaveQueue();
    },
    [flushSaveQueue]
  );

  const handleSaveWorkspaceNow = useCallback(async (): Promise<boolean> => {
    const curDb = dbRef.current;
    if (!curDb) return false;
    setIsManualSaving(true);
    try {
      const next = cloneDb(curDb);
      next.rev = Math.max(
        Number(next.rev) || 1,
        knownServerRevRef.current
      );
      next.updated = Date.now();
      saveLocalBackupSync(next);
      const res = await persistWorkspaceDb(next, storageModeRef.current);
      if (res && 'rev' in res) {
        knownServerRevRef.current = Math.max(knownServerRevRef.current, Number(res.rev) || 1);
        const finalDb = res.mergedDb || { ...next, rev: res.rev, updated: res.updated };
        dbRef.current = finalDb;
        setDb(finalDb);
        if (isAutosaveActive(finalDb)) {
          saveLocalBackupSync(finalDb);
        } else {
          clearLocalAutosaveBackup();
        }
        setHasUnsavedChanges(false);
        showToast(
          lang === 'si' ? 'වැඩබිම සාර්ථකව සුරකින ලදී.' : 'Workspace saved.'
        );
        return true;
      }
      if (res && 'conflictStashed' in res) {
        knownServerRevRef.current = Math.max(knownServerRevRef.current, Number(res.serverRev) || 1);
        if (res.serverDb) {
          dbRef.current = res.serverDb;
          setDb(res.serverDb);
        }
        showToast(
          lang === 'si'
            ? 'ගැටුමක් හඳුනාගැනිණි — ඔබේ පිටපත දේශීයව ආරක්ෂිතව සුරකින ලදී.'
            : 'Sync conflict detected — your copy was stashed locally.'
        );
        return false;
      }
      showToast(
        lang === 'si'
          ? 'වැඩබිම සුරැකීමට නොහැකි විය.'
          : 'Unable to save workspace changes.'
      );
      return false;
    } finally {
      setIsManualSaving(false);
    }
  }, [lang, showToast]);

  const handleToggleAutosave = useCallback(
    (enabled: boolean) => {
      const curDb = dbRef.current;
      if (!curDb) return;
      const draft = cloneDb(curDb);
      draft.autosaveEnabled = enabled;
      draft.updated = Date.now();
      dbRef.current = draft;
      setDb(draft);
      if (enabled) {
        persistDb(draft, storageModeRef.current, true);
        showToast(
          lang === 'si'
            ? 'ස්වයංක්‍රීය සුරැකීම සක්‍රීය කර වැඩබිම සුරකින ලදී.'
            : 'Autosave enabled — workspace saved.'
        );
      } else {
        pendingSaveRef.current = null;
        clearLocalAutosaveBackup();
        setHasUnsavedChanges(true);
        showToast(
          lang === 'si'
            ? 'ස්වයංක්‍රීය සුරැකීම අක්‍රීයයි. අවශ්‍ය විට "දැන් සුරකින්න" භාවිතා කරන්න.'
            : 'Autosave disabled — changes stay in memory until you click Save Workspace Now.'
        );
      }
    },
    [lang, persistDb, showToast]
  );

  const mutateDb = useCallback(
    (mutator: (draft: WorklogDB, p: PlanConfig) => void) => {
      const curDb = dbRef.current;
      const curPlan = planRef.current;
      if (!curDb || !curPlan) return;
      const dateKey = selectedDateRef.current;
      const draft = cloneDb(curDb);
      ensureDayRecord(draft, dateKey, curPlan);
      mutator(draft, curPlan);
      draft.updated = Date.now();
      dbRef.current = draft;
      setDb(draft);
      if (isAutosaveActive(draft)) {
        saveLocalBackupSync(draft);
        persistDb(draft);
      } else {
        setHasUnsavedChanges(true);
      }
    },
    [persistDb]
  );

  const handleToggleExperimentalFeatures = useCallback(
    (enabled: boolean) => {
      mutateDb((draft) => {
        draft.experimentalFeaturesEnabled = enabled;
      });
      showToast(
        enabled
          ? lang === 'si'
            ? 'පර්යේෂණාත්මක විශේෂාංග සක්‍රීය කරන ලදී — Whiteboard, Extra සහ App & AI Portal දැන් විවෘතයි.'
            : 'Experimental features enabled — Whiteboard, Extra, and App & AI Portal are now available in Tools.'
          : lang === 'si'
            ? 'පර්යේෂණාත්මක විශේෂාංග අක්‍රීය කරන ලදී.'
            : 'Experimental features disabled.'
      );
    },
    [lang, mutateDb, showToast]
  );

  const i18nVal = useMemo(
    () => ({
      lang,
      setLang: (next: Language) => {
        mutateDb((draft) => {
          draft.language = next;
        });
      },
      t,
    }),
    [lang, mutateDb, t]
  );

  // Global Ctrl+K / Cmd+K Command Palette & passive keystroke/mouse cadence tracking
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const now = Date.now();
      lastInputAtRef.current = now;
      keystrokeTimesRef.current.push(now);
      if (keystrokeTimesRef.current.length > 120) {
        keystrokeTimesRef.current = keystrokeTimesRef.current.slice(-80);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((v) => !v);
      }
    };
    const onPointer = () => {
      lastInputAtRef.current = Date.now();
    };
    const cogInterval = window.setInterval(() => {
      setCogTick((t) => t + 1);
    }, 15_000);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointer, { passive: true });
    return () => {
      window.clearInterval(cogInterval);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, []);

  const handleQuickAddStudyBlock = useCallback(
    (title: string, durMin = 20) => {
      mutateDb((draft, p) => {
        const targetDate = selectedDateRef.current || getTodayKey();
        const isTodayTarget = targetDate === getTodayKey();
        const d = ensureDayRecord(draft, targetDate, p);
        const list = d[d.track] || [];
        const start = isTodayTarget ? getNowMinutes(targetDate) : 360;
        const minOrder = list.reduce(
          (mn, item) => (typeof item.order === 'number' ? Math.min(mn, item.order) : mn),
          0
        );
        list.push({
          id: `${targetDate}${d.track[0]}q_${Date.now().toString(36)}`,
          start,
          end: start + durMin,
          orig: [start, start + durMin],
          ideal: durMin,
          cat: 'special_study',
          unit: null,
          stage: null,
          order: isTodayTarget ? minOrder - 1 : undefined,
          floorMin: isTodayTarget ? start : undefined,
          status: 'pending',
          elapsedSec: 0,
          custom: true,
          title: title.slice(0, 120),
        });
        packDaySchedule(targetDate, draft, p, { pullFromNow: isTodayTarget });
      });
      showToast(
        lang === 'si'
          ? `"${title.slice(0, 40)}" සැලසුම් කළා (මි ${durMin}).`
          : `Scheduled "${title.slice(0, 40)}" (${durMin}m).`
      );
    },
    [lang, mutateDb, showToast]
  );

  const handleOpenTool = useCallback(
    (toolId: string) => {
      const plugin = getToolPlugin(toolId);
      mutateDb((draft) => {
        if (plugin?.experimental && !draft.experimentalFeaturesEnabled) {
          draft.experimentalFeaturesEnabled = true;
        }
        const rawCur = Array.isArray(draft.enabledTools) ? draft.enabledTools : resolveEnabledToolIds(draft);
        if (!rawCur.includes(toolId)) {
          draft.enabledTools = [...rawCur, toolId];
        }
      });
      setRequestedToolId(toolId);
      setTab('tools');
    },
    [mutateDb]
  );

  const [requestedDictionaryWord, setRequestedDictionaryWord] = useState<string | null>(null);
  const handleParakeetConfigChange = useCallback(
    (nextCfg: NonNullable<WorklogDB['parakeetVoiceConfig']>) => {
      mutateDb((draft) => {
        draft.parakeetVoiceConfig = nextCfg;
      });
    },
    [mutateDb]
  );
  const parakeetVoice = useParakeetVoice({
    initialConfig: db?.parakeetVoiceConfig,
    onConfigChange: handleParakeetConfigChange,
    onToast: showToast,
  });

  const handleOpenDictionaryWord = useCallback(
    (word?: string) => {
      if (word && word.trim()) {
        setRequestedDictionaryWord(word.trim());
      }
      handleOpenTool('dictionary');
    },
    [handleOpenTool]
  );

  const handleRunSessionPreset = useCallback(
    (presetId: SessionPresetId) => {
      const def = SESSION_PRESETS.find((p) => p.id === presetId);
      if (def && def.enablesTools.length > 0) {
        mutateDb((draft) => {
          const cur = resolveEnabledToolIds(draft);
          const next = Array.from(new Set([...cur, ...def.enablesTools]));
          draft.enabledTools = next;
        });
      }
      const msg = runSessionPreset(presetId, audioTools, wakeful, lang);
      if (def?.preferredToolId) {
        setRequestedToolId(def.preferredToolId);
      }
      showToast(msg);
    },
    [audioTools, lang, mutateDb, showToast, wakeful]
  );

  const handleExportIcs = useCallback(() => {
    if (!dbRef.current || !planRef.current) return;
    const ics = buildIcsCalendar(dbRef.current, planRef.current, selectedDateRef.current, 7);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    a.download = `tantra-nous-${selectedDateRef.current}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    showToast(
      lang === 'si' ? 'දින 7 දින දර්ශන ගොනුව නිර්යාත කරන ලදී.' : 'Exported 7-day .ics calendar.'
    );
  }, [lang, showToast]);

  const cognitiveState = useMemo(() => {
    const now = Date.now();
    const recentKeys = keystrokeTimesRef.current.filter((t) => now - t < 60_000).length;
    const samples = db?.confidenceSamples || [];
    const recentSamples = samples.slice(-10);
    const recentAccuracyPct = recentSamples.length
      ? Math.round((recentSamples.filter((s) => s.correct).length / recentSamples.length) * 100)
      : null;

    let minsSinceLastBreak = 25;
    if (db) {
      const todayDay = db.days[getTodayKey()];
      const list = todayDay?.[todayDay.track || 'home'] || [];
      const running = list.find((b) => b.status === 'running' && b.cat !== 'adaptive_buffer');
      if (running) {
        minsSinceLastBreak = Math.round(getBlockLiveSec(running, now) / 60);
      }
    }

    return estimateCognitiveState({
      wakeful,
      lastInputAtMs: lastInputAtRef.current,
      keystrokesLastMin: recentKeys,
      minsSinceLastBreak,
      recentAccuracyPct,
      now: new Date(now + cogTick * 0),
    });
  }, [cogTick, db, wakeful]);

  const applyGlobalMuteState = useCallback(
    (muted: boolean) => {
      setAudioMuted(muted);
      audioTools.setGlobalMuted(muted);
      wakeful.setGlobalMuted(muted);
      bodyDoubling.setRemoteMuted(muted);
      if (muted && wakeful.alerting) {
        wakeful.silenceAlarm();
      }
    },
    [audioTools, bodyDoubling, wakeful]
  );

  const handleToggleGlobalMute = useCallback(() => {
    const nextMuted = !Boolean(dbRef.current?.soundMuted);
    applyGlobalMuteState(nextMuted);
    mutateDb((draft) => {
      draft.soundMuted = nextMuted;
    });
    showToast(
      nextMuted
        ? lang === 'si'
          ? 'සියලුම ශබ්ද, පරිසර සංගීතය, නළාව හා කාමර ශබ්දය නිහඬ කරන ලදී.'
          : 'Muted all audio cues, ambient mixer, chime, sleep alarm & room speaker.'
        : lang === 'si'
          ? 'Tantra Nous ශබ්දය සක්‍රීය කරන ලදී.'
          : 'Unmuted Tantra Nous audio.'
    );
  }, [applyGlobalMuteState, lang, mutateDb, showToast]);

  const handleUndoAutoPilot = useCallback(
    (decisionId: string) => {
      const target = dbRef.current?.autoPilotLog?.find((d) => d.id === decisionId);
      if (!target || target.undone) return;
      audioTools.setAllLayers(target.prevSnapshot.layers);
      audioTools.setBinauralPreset(target.prevSnapshot.binauralPreset);
      mutateDb((draft) => {
        draft.autoPilotLog = (draft.autoPilotLog || []).map((d) =>
          d.id === decisionId ? { ...d, undone: true } : d
        );
      });
      showToast(
        lang === 'si'
          ? `ස්වයං-පාලක ක්‍රියාව ආපසු හැරවූවා: ${target.actionTitle}`
          : `Reverted Auto-Pilot action: ${target.actionTitle}`
      );
    },
    [audioTools, lang, mutateDb, showToast]
  );

  // Closed-Loop Auto-Pilot Controller (with Undo snapshot logging)
  useEffect(() => {
    if (!db?.cognitiveAutoPilot) return;
    const now = Date.now();
    if (now - lastAutoPilotAtRef.current < 5 * 60_000) return;
    if (cognitiveState.verdict === 'Dipping' && !audioTools.hasAmbientPlaying) {
      lastAutoPilotAtRef.current = now;
      const prevSnapshot = {
        layers: { ...audioTools.layers },
        binauralPreset: audioTools.binauralPreset,
      };
      audioTools.setAllLayers({ rain: 35, cafe: 0, fan: 15, fireplace: 0 });
      audioTools.setBinauralPreset('deep_work');
      mutateDb((draft) => {
        draft.autoPilotLog = [
          ...(draft.autoPilotLog || []).slice(-29),
          {
            id: `ap_${now.toString(36)}`,
            ts: now,
            actionTitle: 'Enabled Rain + 40Hz Deep Work',
            reason: `Alertness/Focus dipping (${cognitiveState.confidenceReason})`,
            prevSnapshot,
          },
        ];
      });
      showToast(
        lang === 'si'
          ? 'ස්වයං-පාලකය: අවධානය අඩු වෙමින් පවතී — වැසි හඬ + ගැඹුරු අවධාන තරංග සක්‍රීය කළා.'
          : 'Auto-Pilot: Focus dipping — enabled Rain + 40Hz Deep Work.'
      );
    } else if (cognitiveState.verdict === 'Overloaded') {
      lastAutoPilotAtRef.current = now;
      const prevSnapshot = {
        layers: { ...audioTools.layers },
        binauralPreset: audioTools.binauralPreset,
      };
      if (audioTools.hasAmbientPlaying) {
        audioTools.setBinauralPreset('wind_down');
      }
      mutateDb((draft) => {
        draft.autoPilotLog = [
          ...(draft.autoPilotLog || []).slice(-29),
          {
            id: `ap_${now.toString(36)}`,
            ts: now,
            actionTitle: audioTools.hasAmbientPlaying
              ? 'Switched to Wind-Down Audio + Break Prompt'
              : 'High Load Break Prompt',
            reason: `High cognitive load (${cognitiveState.cognitiveLoadPct}%)`,
            prevSnapshot,
          },
        ];
      });
      showToast(
        lang === 'si'
          ? 'ස්වයං-පාලකය: මානසික බර ඉහළයි — මිනිත්තු 10 ක විවේකයක් හෝ සිහිකැඳවීම් සැසියක් ගන්න.'
          : 'Auto-Pilot: High cognitive load — take a 10m break or FSRS review.'
      );
    }
  }, [db?.cognitiveAutoPilot, cognitiveState.verdict, cognitiveState.confidenceReason, cognitiveState.cognitiveLoadPct, audioTools, lang, mutateDb, showToast]);

  // Flush latest workspace synchronously & via beacon on refresh, tab hide, or page close (only when autosave is enabled)
  useEffect(() => {
    const flushNow = () => {
      if (dbRef.current && isAutosaveActive(dbRef.current)) {
        flushWorkspaceBeacon(dbRef.current, storageModeRef.current);
      }
    };
    const onVisChange = () => {
      if (document.hidden && dbRef.current && isAutosaveActive(dbRef.current)) {
        persistDb(dbRef.current);
      }
    };
    window.addEventListener('beforeunload', flushNow);
    window.addEventListener('pagehide', flushNow);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('beforeunload', flushNow);
      window.removeEventListener('pagehide', flushNow);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [persistDb]);

  useEffect(() => {
    (async () => {
      try {
        const payload = await bootstrapWorkspace();
        setStorageMode(payload.mode);
        storageModeRef.current = payload.mode;
        setPlanMeta({
          syllabusRaw: payload.syllabusRaw ?? null,
          hasCustomPlan: Boolean(payload.hasCustomPlan),
          hasCustomSyllabus: Boolean(payload.hasCustomSyllabus),
        });
        const draft = cloneDb(payload.db);
        const closedPast = closePastDays(draft, payload.plan);
        const today = getTodayKey();
        const tomorrow = addDays(today, 1);
        const canBuildSchedule = hasAnyScheduleSource(draft, payload.plan);
        if (canBuildSchedule) {
          ensureDayRecord(draft, today, payload.plan);
        }
        const syncedToday = canBuildSchedule
          ? syncActiveCampaignToDayTrack(today, draft, payload.plan)
          : false;
        const syncedTomorrow = canBuildSchedule
          ? syncActiveCampaignToDayTrack(tomorrow, draft, payload.plan)
          : false;
        if (canBuildSchedule && draft.days[today]) {
          packDaySchedule(today, draft, payload.plan, { pullFromNow: false });
        }

        knownServerRevRef.current = Math.max(1, Number(draft.rev) || 1);
        planRef.current = payload.plan;
        dbRef.current = draft;
        setPlan(payload.plan);
        setDb(draft);
        applyGlobalMuteState(Boolean(draft.soundMuted));
        setSelectedDate(today);
        if (window.location.hash?.startsWith('#portal=')) {
          draft.experimentalFeaturesEnabled = true;
          const baseTools = Array.isArray(draft.enabledTools)
            ? draft.enabledTools
            : resolveEnabledToolIds(draft);
          if (!baseTools.includes('screen_portal')) {
            draft.enabledTools = [...baseTools, 'screen_portal'];
          }
          setRequestedToolId('screen_portal');
          setTab('tools');
        } else if (!draft.academicProfile?.setupCompleted) {
          setShowAcademicSetup(true);
        } else if (!draft.tourCompleted) {
          setShowFeatureTour(true);
        }
        if (draft.userProfile?.displayName) {
          bodyDoubling.setDefaultProfileName?.(draft.userProfile.displayName);
        }
        if (isAutosaveActive(draft)) {
          saveLocalBackupSync(draft);
        } else {
          clearLocalAutosaveBackup();
        }
        if (payload.corruptRecoveryPath) {
          showToast(
            `Recovered from corrupt db.json; backup preserved at ${payload.corruptRecoveryPath}`
          );
        }
        if ((closedPast || syncedToday || syncedTomorrow) && isAutosaveActive(draft)) {
          draft.updated = Date.now();
          persistDb(draft, payload.mode);
        }
      } catch (err) {
        setLoadError(String(err));
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ensure selected date always has a clean schedule instantiated and active exam sprint synced (only once user configures a schedule or imports a plan)
  useEffect(() => {
    if (!db || !plan || !hasAnyScheduleSource(db, plan)) return;
    const day = db.days[selectedDate];
    const list = day ? day[day.track] || [] : [];
    const matchingCamps = (db.examCampaigns || []).filter(
      (c) => selectedDate >= c.startDate && selectedDate <= c.targetDate
    );
    const hasAnyCampBlocks = matchingCamps.some((c) =>
      list.some((b) => b.campaignId === c.id)
    );
    const hasActiveOrDoneWork = list.some(
      (b) => b.status === 'completed' || b.status === 'running' || b.status === 'paused'
    );
    const campTrackKey = `${selectedDate}|${day?.track || 'home'}|${matchingCamps
      .map((c) => c.id)
      .join(',')}`;
    const needsCampSync =
      matchingCamps.length > 0 &&
      !hasAnyCampBlocks &&
      !hasActiveOrDoneWork &&
      !syncedCampTrackKeysRef.current.has(campTrackKey);

    if (!day || !list.length || needsCampSync) {
      if (matchingCamps.length > 0) {
        syncedCampTrackKeysRef.current.add(campTrackKey);
      }
      const curDb = dbRef.current;
      const curPlan = planRef.current;
      if (!curDb || !curPlan) return;
      const draft = cloneDb(curDb);
      const hadDay = Boolean(draft.days[selectedDate]);
      const dayRec = ensureDayRecord(draft, selectedDate, curPlan);
      const hadList = Boolean(day && (day[dayRec.track] || []).length > 0);
      const synced = syncActiveCampaignToDayTrack(selectedDate, draft, curPlan);
      if (!hadDay || !hadList || synced) {
        draft.updated = Date.now();
        dbRef.current = draft;
        setDb(draft);
        if (isAutosaveActive(draft)) {
          saveLocalBackupSync(draft);
          persistDb(draft);
        }
      }
    }
  }, [selectedDate, db, plan, persistDb]);

  const handleApplyWizardActions = (actions: PlannerAction[]) => {
    if (!db || !plan || actions.length === 0) return;
    let nextFocusDate: string | undefined;
    let appliedSummary: string[] = [];
    let appliedNotes: string[] = [];
    let appliedCount = 0;
    mutateDb((draft, p) => {
      const res = applyPlannerActions(actions, selectedDate, draft, p, lang);
      nextFocusDate = res.focusDate;
      appliedSummary = res.summary;
      appliedNotes = res.notes;
      appliedCount = res.appliedCount;
    });
    syncedCampTrackKeysRef.current.clear();
    const todayKey = getTodayKey();
    if (
      nextFocusDate &&
      nextFocusDate !== selectedDate &&
      (nextFocusDate === todayKey || selectedDate < todayKey)
    ) {
      setSelectedDate(nextFocusDate);
    }
    if (appliedCount > 0 && appliedSummary.length > 0) {
      showToast(appliedSummary.join(' '));
    } else if (appliedNotes.length > 0) {
      showToast(appliedNotes.join(' '));
    }
  };

  const handleReorderToSlot = (blockId: string, targetFullIndex: number) => {
    if (!db || !plan) return;
    mutateDb((draft, p) => {
      const res = reorderBlockToSlot(selectedDate, blockId, targetFullIndex, draft, p);
      if (res.moved && res.title) {
        showToast(
          lang === 'si'
            ? `"${res.title}" ගෙන ගියා${res.newStart !== undefined ? ` (${formatMin12(res.newStart, lang)})` : ''}.`
            : `Moved "${res.title}"${res.newStart !== undefined ? ` to ${formatMin12(res.newStart, lang)}` : ''}.`
        );
      }
    });
  };

  const handleBuildExamPrep = (req: ExamPrepRequest) => {
    let nextFocusDate: string | undefined;
    mutateDb((draft, p) => {
      const res = buildExamPrepCampaign(req, draft, p);
      nextFocusDate = res.campaign.startDate;
      showToast(
        lang === 'si'
          ? `${res.label} පෙරහුරු සැලසුම සෑදුවා (සිද්ධාන්ත ${res.theoryScheduled} + ප්‍රශ්න පත්‍ර ${res.papersScheduled} · දින ${res.daysUpdated}).`
          : `Built ${res.label} prep plan (${res.theoryScheduled} theory + ${res.papersScheduled} papers over ${res.daysUpdated}d).`
      );
    });
    syncedCampTrackKeysRef.current.clear();
    const todayKey = getTodayKey();
    if (
      nextFocusDate &&
      nextFocusDate !== selectedDate &&
      (nextFocusDate === todayKey || selectedDate < todayKey)
    ) {
      setSelectedDate(nextFocusDate);
    }
  };

  const handleResetSeed = useCallback(async () => {
    const res = await resetWorkspaceToBlank(storageMode);
    syncedCampTrackKeysRef.current.clear();
    knownServerRevRef.current = Math.max(1, Number(res.db.rev) || 1);
    pendingSaveRef.current = null;
    planRef.current = res.plan;
    dbRef.current = res.db;
    setPlan(res.plan);
    setPlanMeta({
      syllabusRaw: res.syllabusRaw,
      hasCustomPlan: res.hasCustomPlan,
      hasCustomSyllabus: res.hasCustomSyllabus,
    });
    clearLocalAutosaveBackup();
    setHasUnsavedChanges(false);
    setDb(res.db);
    setSelectedDate(getTodayKey());
    setShowSettings(false);
    setShowAcademicSetup(true);
    showToast(
      lang === 'si'
        ? 'සියලු දත්ත, සැලසුම් හා විෂය නිර්දේශ මුල් හිස් තත්ත්වයට යළි සකසන ලදී.'
        : 'Everything reset to blank default (all data, plans & syllabus cleared).'
    );
  }, [lang, storageMode, showToast]);

  const handleImportFilesBundle = useCallback(
    async (bundle: SetupImportBundle, finishSetup: boolean) => {
      const curDb = dbRef.current || createEmptyWorklogDb();
      const res = await importWorkspaceSetupFiles(bundle, curDb, storageModeRef.current);
      syncedCampTrackKeysRef.current.clear();
      const draft = cloneDb(res.db);
      const today = getTodayKey();
      if (hasAnyScheduleSource(draft, res.plan)) {
        ensureDayRecord(draft, today, res.plan);
        syncActiveCampaignToDayTrack(today, draft, res.plan);
        packDaySchedule(today, draft, res.plan, { pullFromNow: false });
      }
      knownServerRevRef.current = Math.max(1, Number(draft.rev) || 1);
      pendingSaveRef.current = null;
      planRef.current = res.plan;
      dbRef.current = draft;
      setPlan(res.plan);
      setPlanMeta({
        syllabusRaw: res.syllabusRaw,
        hasCustomPlan: res.hasCustomPlan,
        hasCustomSyllabus: res.hasCustomSyllabus,
      });
      if (isAutosaveActive(draft)) {
        saveLocalBackupSync(draft);
      } else {
        clearLocalAutosaveBackup();
      }
      setHasUnsavedChanges(false);
      setAudioMuted(Boolean(draft.soundMuted));
      if (draft.userProfile?.displayName) {
        bodyDoubling.setDefaultProfileName?.(draft.userProfile.displayName);
      }
      setDb(draft);
      if (hasAnyScheduleSource(draft, res.plan) && isAutosaveActive(draft)) {
        persistDb(draft, storageModeRef.current);
      }
      if (finishSetup) {
        setShowAcademicSetup(false);
        showToast(
          lang === 'si'
            ? 'ආයාත කළ ගොනු සමඟ වැඩබිම සකසන ලදී!'
            : 'Workspace ready with your imported files!'
        );
      }
    },
    [bodyDoubling, lang, persistDb, showToast]
  );

  const handleImportSeparateFile = useCallback(
    async (kind: 'data' | 'plan' | 'syllabus', raw: unknown): Promise<{ ok: boolean; error?: string }> => {
      const curDb = dbRef.current || createEmptyWorklogDb();
      const curPlan = planRef.current;
      if (!curPlan) return { ok: false, error: 'Workspace not initialized.' };

      if (kind === 'data') {
        const parsed = parseDataImportJson(raw);
        if (!parsed.ok) {
          showToast(parsed.error);
          return { ok: false, error: parsed.error };
        }
        const repaired = await importWorkspaceDb('upload', parsed.dbRaw, curPlan, storageModeRef.current);
        if (!repaired) {
          const msg = lang === 'si' ? 'දත්ත ගොනුව ආයාත කිරීමට අසමත් විය.' : 'Failed to import Data JSON.';
          showToast(msg);
          return { ok: false, error: msg };
        }
        syncedCampTrackKeysRef.current.clear();
        knownServerRevRef.current = Math.max(1, Number(repaired.rev) || 1);
        pendingSaveRef.current = null;
        dbRef.current = repaired;
        if (isAutosaveActive(repaired)) {
          saveLocalBackupSync(repaired);
        } else {
          clearLocalAutosaveBackup();
        }
        setHasUnsavedChanges(false);
        setAudioMuted(Boolean(repaired.soundMuted));
        if (repaired.userProfile?.displayName) {
          bodyDoubling.setDefaultProfileName?.(repaired.userProfile.displayName);
        }
        setDb(repaired);
        showToast(
          lang === 'si'
            ? 'දත්ත ගොනුව සාර්ථකව ආයාත කරන ලදී!'
            : 'Imported Workspace Data JSON!'
        );
        return { ok: true };
      }

      const res =
        kind === 'plan'
          ? await importWorkspacePlanFile(raw, curDb, storageModeRef.current)
          : await importWorkspaceSyllabusFile(raw, curDb, storageModeRef.current);

      if (!res.ok) {
        showToast(res.error);
        return { ok: false, error: res.error };
      }

      syncedCampTrackKeysRef.current.clear();
      const draft = cloneDb(res.db);
      const today = getTodayKey();
      if (hasAnyScheduleSource(draft, res.plan)) {
        ensureDayRecord(draft, today, res.plan);
        syncActiveCampaignToDayTrack(today, draft, res.plan);
        packDaySchedule(today, draft, res.plan, { pullFromNow: false });
      }
      knownServerRevRef.current = Math.max(1, Number(draft.rev) || 1);
      pendingSaveRef.current = null;
      planRef.current = res.plan;
      dbRef.current = draft;
      setPlan(res.plan);
      setPlanMeta({
        syllabusRaw: res.syllabusRaw,
        hasCustomPlan: res.hasCustomPlan,
        hasCustomSyllabus: res.hasCustomSyllabus,
      });
      if (isAutosaveActive(draft)) {
        saveLocalBackupSync(draft);
      } else {
        clearLocalAutosaveBackup();
      }
      setHasUnsavedChanges(false);
      setAudioMuted(Boolean(draft.soundMuted));
      if (draft.userProfile?.displayName) {
        bodyDoubling.setDefaultProfileName?.(draft.userProfile.displayName);
      }
      setDb(draft);
      if (hasAnyScheduleSource(draft, res.plan) && isAutosaveActive(draft)) {
        persistDb(draft, storageModeRef.current);
      }
      showToast(
        kind === 'plan'
          ? lang === 'si'
            ? 'සැලසුම් ගොනුව (plan.json) සාර්ථකව ආයාත කළා!'
            : 'Imported Plan / Schedule JSON!'
          : lang === 'si'
            ? 'විෂය නිර්දේශ ගොනුව (syllabus.json) සාර්ථකව ආයාත කළා!'
            : 'Imported Syllabus JSON!'
      );
      return { ok: true };
    },
    [bodyDoubling, lang, persistDb, showToast]
  );

  const handleResetLogs = useCallback(() => {
    if (!dbRef.current || !planRef.current) return;
    const nextDb = resetLogsOnly(cloneDb(dbRef.current), planRef.current);
    nextDb.updated = Date.now();
    dbRef.current = nextDb;
    setDb(nextDb);
    persistDb(nextDb);
    showToast(
      lang === 'si'
        ? 'සියලු සටහන්, ලකුණු, ඉතිහාසය හා දඩ යළි සකසන ලදී (සැලසුම් සුරැකිණි).'
        : 'All logs, marks, history & XP penalties have been reset (plans kept).'
    );
  }, [lang, persistDb, showToast]);

  const handleResetPlans = useCallback(() => {
    if (!dbRef.current || !planRef.current) return;
    syncedCampTrackKeysRef.current.clear();
    const nextDb = resetPlansOnly(cloneDb(dbRef.current), planRef.current);
    nextDb.updated = Date.now();
    dbRef.current = nextDb;
    setDb(nextDb);
    persistDb(nextDb);
    showToast(
      lang === 'si'
        ? 'සියලු කාලසටහන් හා විභාග වේග සැලසුම් මුල් තත්ත්වයට පත් කළා (සටහන් සුරැකිණි).'
        : 'All schedules & exam sprints have been reset to clean defaults (logs kept).'
    );
  }, [lang, persistDb, showToast]);

  const handleBlockAction = (
    id: string,
    action: 'start' | 'pause' | 'done' | 'miss' | 'undo' | 'unlock' | 'delete' | 'rollover_one' | 'trim_runaway'
  ): boolean => {
    if (!db || !plan) return false;
    const isToday = selectedDate === getTodayKey();
    const nowMin = getNowMinutes(selectedDate);

    const isPenaltyFree = (cat: CategoryId) => cat === 'adaptive_buffer' || cat === 'free_time';
    const isNoPaywall = (cat: CategoryId) => isPenaltyFree(cat) || cat === 'hobby';

    if (action === 'unlock') {
      const targetDay = db.days[selectedDate];
      const targetBlk = (targetDay?.[targetDay.track] || []).find((x) => x.id === id);
      const isFreeRestore = targetBlk ? isNoPaywall(targetBlk.cat) : false;
      const stats = computeStats(db, plan);
      if (!isFreeRestore && stats.xp < TRADE_COST) {
        showToast(
          lang === 'si'
            ? `අගුළු දමා ඇත: ලකුණු ${TRADE_COST.toLocaleString()} ක් අවශ්‍යයි (දැනට ${stats.xp.toLocaleString()}).`
            : `Locked: Need ${TRADE_COST.toLocaleString()} XP (currently ${stats.xp.toLocaleString()} XP).`
        );
        return false;
      }
      mutateDb((draft, p) => {
        const day = ensureDayRecord(draft, selectedDate, p);
        const b = (day[day.track] || []).find((x) => x.id === id);
        if (!b) return;
        if (!isNoPaywall(b.cat)) {
          draft.xpSpent = (draft.xpSpent || 0) + TRADE_COST;
        }
        b.status = (b.elapsedSec || 0) > 0 ? 'paused' : 'pending';
        b.traded = true;
        delete b.skippedAt;
        delete b.expired;
        delete b.undoneAt;
        delete b.needsTrade;
        delete b.reason;
        if (isToday) {
          const dur = b.ideal || Math.max(15, b.end - b.start);
          b.start = nowMin;
          b.end = nowMin + dur;
          packDaySchedule(selectedDate, draft, p, { pullFromNow: true });
        }
      });
      showToast(
        isFreeRestore
          ? lang === 'si'
            ? 'ගාස්තුවකින් තොරව ප්‍රතිසාධනය කරන ලදී.'
            : 'Restored with 0 XP cost.'
          : lang === 'si'
            ? `ලකුණු ${TRADE_COST.toLocaleString()} වැය කර සැසිය විවෘත කරන ලදී!`
            : `Spent ${TRADE_COST.toLocaleString()} XP — block unlocked!`
      );
      return true;
    }

    let actionSuccess = true;
    mutateDb((draft, p) => {
      let targetDayKey = selectedDate;
      let day = ensureDayRecord(draft, selectedDate, p);
      let list = day[day.track] || [];
      let idx = list.findIndex((b) => b.id === id);
      if (idx < 0) {
        for (const [dk, dRec] of Object.entries(draft.days || {})) {
          const activeList = dRec[dRec.track || 'home'] || [];
          const foundIdx = activeList.findIndex((b) => b.id === id);
          if (foundIdx >= 0) {
            targetDayKey = dk;
            day = dRec;
            list = activeList;
            idx = foundIdx;
            break;
          }
          for (const tr of ['home', 'class'] as const) {
            const trList = dRec[tr] || [];
            const trIdx = trList.findIndex((b) => b.id === id);
            if (trIdx >= 0) {
              targetDayKey = dk;
              day = dRec;
              list = trList;
              idx = trIdx;
              break;
            }
          }
          if (idx >= 0) break;
        }
      }
      if (idx < 0) {
        actionSuccess = false;
        return;
      }
      const b = list[idx];
      const targetIsToday = targetDayKey === getTodayKey();
      const targetNowMin = getNowMinutes(targetDayKey);
      const currentLevelMods = getLevelModifiers(computeStats(draft, p).level);

      const stopRunning = (item: typeof b) => {
        if (item.status === 'running') {
          item.elapsedSec = getBlockLiveSec(item);
          delete item.lastStartedAt;
        }
      };

      const recordPenalty = (reason: string, baseAmount: number): number => {
        if (baseAmount <= 0) return 0;
        const scaled = Math.round(baseAmount * currentLevelMods.penaltyMult);
        draft.xpPenalty = (draft.xpPenalty || 0) + scaled;
        draft.antiCheatLog = [
          ...(draft.antiCheatLog || []).slice(-49),
          { at: Date.now(), reason, xpDelta: -scaled },
        ];
        return scaled;
      };

      if (action === 'delete') {
        if (isImmutableClass(b)) {
          actionSuccess = false;
          return;
        }
        list.splice(idx, 1);
        if (!isPenaltyFree(b.cat)) {
          const charged = recordPenalty(`Removed block "${b.title}"`, PENALTY_DELETE);
          playErrorTone();
          showToast(
            lang === 'si'
              ? `සැසිය ඉවත් කළා (දඩය -${charged}).`
              : `Block removed (-${charged} XP penalty).`
          );
        } else {
          showToast(
            lang === 'si'
              ? b.cat === 'free_time'
                ? 'නිදහස් කාලය ඉවත් කළා.'
                : 'විවේක සැසිය ඉවත් කළා.'
              : b.cat === 'free_time'
                ? 'Removed free-time block.'
                : 'Removed break block.'
          );
        }
        if (targetIsToday) packDaySchedule(targetDayKey, draft, p);
      } else if (action === 'rollover_one') {
        if (isImmutableClass(b)) {
          actionSuccess = false;
          return;
        }
        const moved = rolloverBlocksToTomorrow(draft, targetDayKey, p, [id]);
        if (moved > 0) {
          if (!isNoPaywall(b.cat)) {
            const charged = recordPenalty(`Deferred "${b.title}" to tomorrow`, PENALTY_DEFER);
            showToast(
              lang === 'si'
                ? `සැසිය හෙටට ගෙන ගියා (ගාස්තුව -${charged}).`
                : `Moved block to tomorrow (-${charged} XP fee).`
            );
          } else {
            showToast(lang === 'si' ? 'සැසිය හෙටට ගෙන ගියා.' : 'Moved block to tomorrow.');
          }
        }
      } else if (action === 'trim_runaway') {
        const safeSec = (b.ideal || Math.max(15, b.end - b.start)) * 60;
        b.elapsedSec = safeSec;
        if (b.status === 'running') b.lastStartedAt = Date.now();
        showToast(
          lang === 'si'
            ? `කාල ගණකය මිනිත්තු ${Math.round(safeSec / 60)} කට සීමා කළා.`
            : `Capped timer to ${Math.round(safeSec / 60)}m.`
        );
      } else if (action === 'start') {
        if (b.status === 'missed') {
          actionSuccess = false;
          return;
        }
        const isStartingWorkBlock = b.cat !== 'adaptive_buffer';
        // Pause any other running block across DB and cleanly close active breaks when starting work
        for (const dRec of Object.values(draft.days)) {
          for (const item of [...(dRec.class || []), ...(dRec.home || [])]) {
            if (isStartingWorkBlock && item.id !== b.id) {
              delete item.brk;
              delete item.brkStartAt;
              delete item.brkEndAt;
            }
            if (item.id !== b.id && item.status === 'running') {
              item.elapsedSec = getBlockLiveSec(item);
              delete item.lastStartedAt;
              if (item.cat === 'adaptive_buffer') {
                item.loggedMin = Math.max(1, Math.round(item.elapsedSec / 60));
                item.status = 'completed';
                item.completedAt = new Date().toISOString();
              } else {
                item.status = 'paused';
              }
            } else if (
              isStartingWorkBlock &&
              item.id !== b.id &&
              item.cat === 'adaptive_buffer' &&
              item.status === 'paused'
            ) {
              item.loggedMin = Math.max(1, Math.round((item.elapsedSec || 0) / 60));
              item.status = 'completed';
              item.completedAt = new Date().toISOString();
            }
          }
        }
        if (
          targetIsToday &&
          !isImmutableClass(b) &&
          (b.status === 'unscheduled' ||
            (b.elapsedSec || 0) === 0 ||
            b.end <= targetNowMin ||
            b.start > targetNowMin)
        ) {
          const fullDur = Math.max(15, b.ideal || b.end - b.start);
          const remDur =
            (b.elapsedSec || 0) > 0
              ? Math.max(15, fullDur - Math.floor((b.elapsedSec || 0) / 60))
              : fullDur;
          b.was = b.was || [b.start, b.end];
          b.start = targetNowMin;
          b.end = targetNowMin + remDur;
          delete b.reason;
        }
        if (!b.startedAtMs) {
          b.startedAtMs = Date.now();
          if (targetIsToday && !isImmutableClass(b)) {
            b.startLatencyMin = clamp(targetNowMin - b.start, -30, 240);
          }
        }
        b.status = 'running';
        b.lastStartedAt = Date.now();
        if (targetIsToday) packDaySchedule(targetDayKey, draft, p);
        playStartTone();
        showToast(lang === 'si' ? `ඇරඹුණි: ${b.title}` : `Started: ${b.title}`);
      } else if (action === 'pause') {
        stopRunning(b);
        b.status = 'paused';
        showToast(lang === 'si' ? 'කාල ගණකය විරාම කළා.' : 'Timer paused.');
      } else if (action === 'done') {
        const liveSec = getBlockLiveSec(b);
        const minReqSec = getMinCompleteSec(b);
        if (liveSec < minReqSec) {
          actionSuccess = false;
          const charged = recordPenalty(
            `Spam/early Done on "${b.title}" (${liveSec}s < ${minReqSec}s)`,
            PENALTY_EARLY_SPAM
          );
          playErrorTone();
          const reqMin = Math.ceil(minReqSec / 60);
          const curMin = Math.floor(liveSec / 60);
          const curRem = liveSec % 60;
          showToast(
            lang === 'si'
              ? `කලින් අවසන් කිරීම අවහිර කළා (දඩය -${charged}): අවම මිනිත්තු ${reqMin} ක් අවශ්‍යයි (දැනට මිනි ${curMin} තත් ${curRem}).`
              : `Blocked fake completion (-${charged} XP): timer needs ${reqMin}m+ logged (currently ${curMin}m ${curRem}s).`
          );
          return;
        }
        stopRunning(b);
        const idealMin = b.ideal || Math.max(15, b.end - b.start);
        // Credit strictly real logged timer minutes (never inflate 0s to full idealMin)
        const maxSensibleMin = Math.max(idealMin * 2, 240);
        const actualMin = b.cat === 'class_session' && liveSec < 60 ? idealMin : Math.max(1, Math.round(liveSec / 60));
        b.loggedMin = Math.min(actualMin, maxSensibleMin);
        b.elapsedSec = liveSec > 0 ? Math.min(liveSec, maxSensibleMin * 60) : 0;
        b.status = 'completed';
        b.completedAt = new Date().toISOString();
        delete b.reason;
        // Clear stale active breaks across both tracks on this day so recovery breaks never queue/stack
        for (const item of [...(day.class || []), ...(day.home || [])]) {
          if (item.id !== b.id) {
            delete item.brk;
            delete item.brkStartAt;
            delete item.brkEndAt;
            if (item.cat === 'adaptive_buffer' && item.status === 'running') {
              item.elapsedSec = getBlockLiveSec(item);
              item.loggedMin = Math.max(1, Math.round(item.elapsedSec / 60));
              item.status = 'completed';
              item.completedAt = new Date().toISOString();
              delete item.lastStartedAt;
            }
          }
        }
        delete b.brk;
        delete b.brkStartAt;
        delete b.brkEndAt;
        if (b.cat === 'adaptive_buffer') {
          if (targetIsToday) packDaySchedule(targetDayKey, draft, p, { pullFromNow: true });
          playCompleteTone();
          showToast(
            lang === 'si'
              ? 'සක්‍රීය විවේකය අවසන් — ඊළඟ අධ්‍යයන සැසියට සූදානම්.'
              : 'Active break ended — ready for your next study block.'
          );
          return;
        }
        if (b.cat === 'free_time') {
          if (targetIsToday) packDaySchedule(targetDayKey, draft, p, { pullFromNow: true });
          playCompleteTone();
          showToast(lang === 'si' ? 'නිදහස් කාලය සම්පූර්ණයි.' : 'Free time completed.');
          return;
        }
        if (targetIsToday && !isImmutableClass(b) && b.end > targetNowMin) {
          b.end = Math.max(b.start + 5, targetNowMin);
        }
        if (b.unit && /_theory$/.test(b.cat)) {
          draft.theoryUnits[b.unit] = true;
        }
        const xpEarned = Math.round(getBlockXpDelta(b) * currentLevelMods.xpGainMult);
        if (targetIsToday && !isImmutableClass(b) && b.cat !== 'hobby') {
          const brkLen = getEffectiveBreakMin(day, draft, p) + (b.loggedMin >= 60 ? 5 : 0);
          const brkStartMs = Date.now();
          b.brk = [targetNowMin, targetNowMin + brkLen];
          b.brkStartAt = brkStartMs;
          b.brkEndAt = brkStartMs + brkLen * 60_000;
          packDaySchedule(targetDayKey, draft, p, { pullFromNow: true });
        } else if (targetIsToday) {
          packDaySchedule(targetDayKey, draft, p, { pullFromNow: true });
        }
        draft.auditChain = appendAuditChainEntry(
          draft.auditChain,
          'block_done',
          `${b.title} (${b.loggedMin}m)`
        );
        const pendingEntry = draft.auditChain[draft.auditChain.length - 1];
        if (pendingEntry) {
          void signAuditEntry(pendingEntry).then((signed) => {
            if (!signed.sig) return;
            mutateDb((d2) => {
              d2.auditChain = (d2.auditChain || []).map((e) =>
                e.idx === signed.idx && e.ts === signed.ts && e.hash === signed.hash ? signed : e
              );
            });
          });
        }
        playCompleteTone();
        showToast(
          lang === 'si'
            ? `සම්පූර්ණයි (සැබෑ කාලය මිනි ${b.loggedMin}) · +${xpEarned} ලකුණු`
            : `Completed (${b.loggedMin}m real time) · +${xpEarned} XP`
        );
      } else if (action === 'undo') {
        stopRunning(b);
        b.status = b.elapsedSec > 0 ? 'paused' : 'pending';
        b.undoneAt = Date.now();
        delete b.completedAt;
        delete b.loggedMin;
        delete b.brk;
        delete b.brkStartAt;
        delete b.brkEndAt;
        if (!isPenaltyFree(b.cat)) {
          const charged = recordPenalty(`Undid completed block "${b.title}"`, PENALTY_UNDO);
          playErrorTone();
          showToast(
            lang === 'si'
              ? `සැසිය ආපසු හැරවූවා (දඩය -${charged}).`
              : `Reverted block to pending (-${charged} XP penalty).`
          );
        } else {
          showToast(
            lang === 'si'
              ? b.cat === 'free_time'
                ? 'නිදහස් කාලය ආපසු හැරවූවා.'
                : 'විවේක කාල ගණකය ආපසු හැරවූවා.'
              : b.cat === 'free_time'
                ? 'Reverted free-time block.'
                : 'Reverted break timer.'
          );
        }
        if (targetIsToday) packDaySchedule(targetDayKey, draft, p);
      } else if (action === 'miss') {
        stopRunning(b);
        if (isPenaltyFree(b.cat)) {
          b.status = 'completed';
          b.loggedMin = Math.round(getBlockLiveSec(b) / 60);
          b.completedAt = new Date().toISOString();
          delete b.needsTrade;
          delete b.brk;
          delete b.brkStartAt;
          delete b.brkEndAt;
          delete b.reason;
          if (targetIsToday) packDaySchedule(targetDayKey, draft, p, { pullFromNow: true });
          showToast(
            lang === 'si'
              ? b.cat === 'free_time'
                ? 'නිදහස් කාලය මඟහැරියා (දඩ නැත).'
                : 'විවේකය මඟහැරියා (දඩ හෝ අගුළු නැත).'
              : b.cat === 'free_time'
                ? 'Free time skipped (0 XP penalty).'
                : 'Break skipped (no XP penalty or unlock lock).'
          );
          return;
        }
        if (b.cat === 'hobby') {
          b.status = 'missed';
          b.skippedAt = Date.now();
          delete b.needsTrade;
          delete b.reason;
          if (targetIsToday) packDaySchedule(targetDayKey, draft, p, { pullFromNow: true });
          showToast(
            lang === 'si'
              ? 'විනෝදාංශය මඟහැරියා (දඩ හෝ අගුළු නැත).'
              : 'Hobby skipped (0 XP penalty or lock).'
          );
          return;
        }
        b.status = 'missed';
        b.skippedAt = Date.now();
        b.needsTrade = true;
        delete b.reason;
        const pen = Math.round(Math.abs(getBlockXpDelta(b)) * currentLevelMods.penaltyMult);
        if (targetIsToday) packDaySchedule(targetDayKey, draft, p, { pullFromNow: true });
        playErrorTone();
      }
    });
    return actionSuccess;
  };

  const handleStartPaperHubSession = useCallback(
    (payload: {
      paperId: string;
      title: string;
      subject: string;
      durationMin: number;
    }) => {
      if (!db || !plan) return;
      const targetDate = selectedDateRef.current || getTodayKey();
      const isTodayTarget = targetDate === getTodayKey();
      const dur = clamp(Math.round(payload.durationMin || 60), 15, 360);
      const subj = payload.subject.toLowerCase();
      const mappedCat: CategoryId =
        subj === 'maths' || subj === 'combined_maths'
          ? 'maths_practice'
          : subj === 'physics'
            ? 'physics_practice'
            : subj === 'chemistry'
              ? 'chem_practice'
              : 'special_study';

      mutateDb((draft, p) => {
        const d = ensureDayRecord(draft, targetDate, p);
        const list = d[d.track] || [];
        // Pause any other running work block cleanly
        for (const dRec of Object.values(draft.days)) {
          for (const item of [...(dRec.class || []), ...(dRec.home || [])]) {
            if (item.paperHubId !== payload.paperId) {
              delete item.brk;
              delete item.brkStartAt;
              delete item.brkEndAt;
            }
            if (item.paperHubId !== payload.paperId && item.status === 'running') {
              item.elapsedSec = getBlockLiveSec(item);
              delete item.lastStartedAt;
              if (item.cat === 'adaptive_buffer') {
                item.loggedMin = Math.max(1, Math.round(item.elapsedSec / 60));
                item.status = 'completed';
                item.completedAt = new Date().toISOString();
              } else {
                item.status = 'paused';
              }
            }
          }
        }

        const existing = list.find(
          (b) => b.paperHubId === payload.paperId && b.status !== 'completed' && b.status !== 'missed'
        );
        const nowMin = isTodayTarget ? getNowMinutes(targetDate) : 360;
        if (existing) {
          existing.ideal = dur;
          if (!existing.startedAtMs) existing.startedAtMs = Date.now();
          if (isTodayTarget && (existing.elapsedSec || 0) === 0) {
            existing.start = nowMin;
            existing.end = nowMin + dur;
          } else {
            existing.end = Math.max(existing.start + 15, existing.start + dur);
          }
          existing.status = 'running';
          existing.lastStartedAt = Date.now();
        } else {
          const minOrder = list.reduce(
            (mn, item) => (typeof item.order === 'number' ? Math.min(mn, item.order) : mn),
            0
          );
          list.push({
            id: `${targetDate}${d.track[0]}ph_${Date.now().toString(36)}`,
            start: nowMin,
            end: nowMin + dur,
            orig: [nowMin, nowMin + dur],
            ideal: dur,
            cat: mappedCat,
            unit: null,
            stage: null,
            order: isTodayTarget ? minOrder - 1 : undefined,
            floorMin: isTodayTarget ? nowMin : undefined,
            status: 'running',
            elapsedSec: 0,
            startedAtMs: Date.now(),
            lastStartedAt: Date.now(),
            custom: true,
            paperHubId: payload.paperId,
            title: payload.title.slice(0, 120),
          });
        }
        if (isTodayTarget) {
          packDaySchedule(targetDate, draft, p, { pullFromNow: true });
        }
      });

      playStartTone();
      handleSetPaperHubGuardActive(true, payload.title);
      showToast(
        lang === 'si'
          ? `ප්‍රධාන සැලසුම මත විභාග සැසිය ඇරඹුණි: ${payload.title}`
          : `Started timed paper on schedule: ${payload.title}`
      );
    },
    [db, plan, mutateDb, handleSetPaperHubGuardActive, showToast, lang]
  );

  const handlePausePaperHubSession = useCallback(
    (paperId: string) => {
      if (!dbRef.current) return;
      let runningMatch: ScheduleBlock | null = null;
      for (const dRec of Object.values(dbRef.current.days || {})) {
        for (const item of [...(dRec.class || []), ...(dRec.home || [])]) {
          if (item.paperHubId === paperId && item.status === 'running') {
            runningMatch = item;
            break;
          }
        }
        if (runningMatch) break;
      }
      if (runningMatch) {
        handleBlockAction(runningMatch.id, 'pause');
      }
      handleSetPaperHubGuardActive(false);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [handleSetPaperHubGuardActive]
  );

  const handleDonePaperHubSession = useCallback(
    (paperId: string): boolean => {
      if (!dbRef.current) return false;
      let match: ScheduleBlock | null = null;
      for (const dRec of Object.values(dbRef.current.days || {})) {
        for (const item of [...(dRec.class || []), ...(dRec.home || [])]) {
          if (item.paperHubId === paperId && item.status !== 'completed' && item.status !== 'missed') {
            match = item;
            break;
          }
        }
        if (match) break;
      }
      if (!match) {
        handleSetPaperHubGuardActive(false);
        return false;
      }
      const ok = handleBlockAction(match.id, 'done');
      if (ok) {
        handleSetPaperHubGuardActive(false);
      }
      return ok;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [handleSetPaperHubGuardActive]
  );

  const todayKeyNow = getTodayKey();
  const runningBlock = db
    ? (() => {
        const orderedDays = [
          selectedDate,
          todayKeyNow,
          ...Object.keys(db.days).filter((k) => k !== selectedDate && k !== todayKeyNow),
        ];
        let fallbackBreak: ScheduleBlock | null = null;
        for (const dk of orderedDays) {
          const d = db.days[dk];
          if (!d) continue;
          const activeList = d[d.track || 'home'] || [];
          const otherList = d[d.track === 'class' ? 'home' : 'class'] || [];
          for (const b of [...activeList, ...otherList]) {
            if (b.status === 'running') {
              if (b.cat !== 'adaptive_buffer') return b;
              if (!fallbackBreak) fallbackBreak = b;
            }
          }
        }
        return fallbackBreak;
      })()
    : null;

  const activePaperBlock = useMemo(() => {
    if (!db) return null;
    if (runningBlock?.paperHubId) return runningBlock;
    for (const dk of [selectedDate, todayKeyNow, ...Object.keys(db.days)]) {
      const d = db.days[dk];
      if (!d) continue;
      for (const item of [...(d.home || []), ...(d.class || [])]) {
        if (item.paperHubId && (item.status === 'running' || item.status === 'paused')) {
          return item;
        }
      }
    }
    return null;
  }, [db, runningBlock, selectedDate, todayKeyNow]);

  // Paper-only Focus Guard: switching tabs or moving to another application during an active PAPER timer deducts heavy XP
  const awaySinceRef = useRef<number | null>(null);
  const chargedBaseRef = useRef<boolean>(false);
  const isPaperRunning = Boolean(runningBlock && plan && isPaperBlock(runningBlock, plan));
  const runningPaperId = isPaperRunning && runningBlock ? runningBlock.id : null;
  const timedPaperActive = Boolean(runningPaperId || paperHubGuard.active || activePaperBlock?.status === 'running');
  const todayBlocksAll = db
    ? db.days[todayKeyNow]?.[db.days[todayKeyNow]?.track || 'home'] || []
    : [];
  const activeBreakMatch = db
    ? (() => {
        const d = db.days[todayKeyNow];
        if (!d) return null;
        const list = d[d.track || 'home'] || [];
        const found = list.find(
          (b) =>
            b.brk &&
            (b.status === 'completed' || (b.cat === 'adaptive_buffer' && b.status === 'running')) &&
            getBreakRemainingSec(b, Date.now(), todayKeyNow) > 0
        );
        return found ? { dayKey: todayKeyNow, block: found } : null;
      })()
    : null;
  const activeBreakAnchor = activeBreakMatch?.block || null;
  const activeBreakId = activeBreakAnchor?.id || null;
  const activeBreakDayKey = activeBreakMatch?.dayKey || null;
  const activeBreakEndAt = activeBreakAnchor?.brkEndAt || null;

  useEffect(() => {
    if (!activeBreakId || !activeBreakDayKey) return;
    const checkExpire = () => {
      const curDb = dbRef.current;
      const curPlan = planRef.current;
      if (!curDb || !curPlan) return;
      const d = curDb.days[activeBreakDayKey];
      const anchor = (d?.[d.track] || []).find((x) => x.id === activeBreakId);
      if (!anchor || getBreakRemainingSec(anchor, Date.now(), activeBreakDayKey) > 0) return;
      mutateDb((draft, p) => {
        const dayRec = ensureDayRecord(draft, activeBreakDayKey, p);
        const blk = (dayRec[dayRec.track] || []).find((x) => x.id === activeBreakId);
        if (!blk) return;
        delete blk.brk;
        delete blk.brkStartAt;
        delete blk.brkEndAt;
        if (blk.cat === 'adaptive_buffer' && blk.status === 'running') {
          blk.elapsedSec = getBlockLiveSec(blk);
          blk.loggedMin = Math.max(1, Math.round(blk.elapsedSec / 60));
          blk.status = 'completed';
          blk.completedAt = new Date().toISOString();
          delete blk.lastStartedAt;
        }
        packDaySchedule(activeBreakDayKey, draft, p, { pullFromNow: activeBreakDayKey === getTodayKey() });
      });
      playCompleteTone();
      showToast(
        lang === 'si'
          ? 'විවේක කාලය අවසන් — ඊළඟ සැසියට සූදානම්!'
          : 'Break countdown finished — ready for your next block!'
      );
    };

    let timer: number | null = null;
    const start = () => {
      if (timer === null && !document.hidden) {
        timer = window.setInterval(checkExpire, 1000);
      }
    };
    const stop = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };
    const onVis = () => {
      if (document.hidden) stop();
      else {
        checkExpire();
        start();
      }
    };
    checkExpire();
    start();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [activeBreakId, activeBreakDayKey, activeBreakEndAt, mutateDb, showToast]);

  useEffect(() => {
    if (!timedPaperActive) {
      awaySinceRef.current = null;
      chargedBaseRef.current = false;
      return;
    }

    const activeGuardLabel =
      !runningPaperId && paperHubGuard.active && paperHubGuard.title
        ? `Paper Hub (${paperHubGuard.title})`
        : 'timed paper';

    const isAppFocused = () => {
      if (document.hidden) return false;
      if (document.hasFocus()) return true;
      const pipWin = (window as unknown as { __tantraPipWindow?: Window | null }).__tantraPipWindow;
      return Boolean(pipWin && !pipWin.closed && pipWin.document.hasFocus());
    };

    const flushAwayPenalty = (returningToTab: boolean) => {
      const started = awaySinceRef.current;
      if (!started) return;
      const awaySec = Math.floor((Date.now() - started) / 1000);
      if (awaySec <= FOCUS_GRACE_SEC) {
        if (returningToTab) {
          awaySinceRef.current = null;
          chargedBaseRef.current = false;
        }
        return;
      }

      const billableUnits = Math.max(1, Math.floor((awaySec - FOCUS_GRACE_SEC + 9) / 10));
      const basePenalty = chargedBaseRef.current ? 0 : FOCUS_PAPER_SWITCH_PENALTY;
      const rawPenalty = basePenalty + billableUnits * FOCUS_PENALTY_PER_10S;
      if (rawPenalty <= 0) return;

      chargedBaseRef.current = !returningToTab;
      awaySinceRef.current = returningToTab ? null : Date.now() - FOCUS_GRACE_SEC * 1000;

      let appliedPenalty = rawPenalty;
      mutateDb((draft, p) => {
        const mods = getLevelModifiers(computeStats(draft, p).level);
        appliedPenalty = Math.round(rawPenalty * mods.penaltyMult);
        draft.xpPenalty = (draft.xpPenalty || 0) + appliedPenalty;
        draft.antiCheatLog = [
          ...(draft.antiCheatLog || []).slice(-49),
          {
            at: Date.now(),
            reason: `Left tab/app during ${activeGuardLabel} (${awaySec}s · ${mods.penaltyMult}x Lv.${mods.level})`,
            xpDelta: -appliedPenalty,
          },
        ];
      });
      if (returningToTab) {
        playErrorTone();
        showToast(
          lang === 'si'
            ? `කාලගණන ප්‍රශ්න පත්‍රය අතරතුර තත්පර ${awaySec} ක් වෙනත් පිටුවකට ගියා (දඩය -${appliedPenalty.toLocaleString()})!`
            : `Switched away for ${awaySec}s during ${activeGuardLabel} (-${appliedPenalty.toLocaleString()} XP penalty)!`
        );
      }
    };

    let awayPoll: number | null = null;
    const stopAwayPoll = () => {
      if (awayPoll !== null) {
        window.clearInterval(awayPoll);
        awayPoll = null;
      }
    };

    const handleLeave = () => {
      if (isAppFocused()) return;
      if (!awaySinceRef.current) {
        awaySinceRef.current = Date.now();
        chargedBaseRef.current = false;
      }
      if (awayPoll === null) {
        awayPoll = window.setInterval(() => {
          if (isAppFocused()) {
            stopAwayPoll();
            flushAwayPenalty(true);
          } else if (
            awaySinceRef.current &&
            Date.now() - awaySinceRef.current >= (FOCUS_GRACE_SEC + 10) * 1000
          ) {
            flushAwayPenalty(false);
          }
        }, 5000);
      }
    };

    const handleReturn = () => {
      if (isAppFocused()) {
        stopAwayPoll();
        flushAwayPenalty(true);
      }
    };

    const handleVisibility = () => {
      if (document.hidden) handleLeave();
      else handleReturn();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleLeave);
    window.addEventListener('focus', handleReturn);

    return () => {
      stopAwayPoll();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleLeave);
      window.removeEventListener('focus', handleReturn);
    };
  }, [timedPaperActive, runningPaperId, paperHubGuard.active, paperHubGuard.title, mutateDb, showToast]);

  if (loading) {
    return (
      <I18nContext.Provider value={i18nVal}>
        <div className="relative flex min-h-screen items-center justify-center text-sm text-slate-500 dark:text-slate-300">
          <WallpaperBackdrop appearance={appearance} />
          <div className="glass-panel rounded-2xl px-6 py-4">{t('common.loading')}</div>
        </div>
      </I18nContext.Provider>
    );
  }

  if (loadError || !db || !plan) {
    return (
      <I18nContext.Provider value={i18nVal}>
        <div className="relative flex min-h-screen items-center justify-center p-6">
          <WallpaperBackdrop appearance={appearance} />
          <div className="glass-panel max-w-md space-y-4 rounded-2xl border-rose-500/40 p-6 text-sm text-rose-700 dark:text-rose-300">
            <p>
              {lang === 'si'
                ? `සැලසුම් වැඩබිම පූරණය කිරීමට නොහැකි විය: ${loadError || t('common.unknown')}`
                : `Failed to load planner workspace: ${loadError || 'Unknown error'}`}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-500"
            >
              {lang === 'si' ? 'නැවත උත්සාහ කරන්න' : 'Retry'}
            </button>
          </div>
        </div>
      </I18nContext.Provider>
    );
  }

  const pausedBlock =
    !runningBlock
      ? (() => {
          const orderedDays = [
            selectedDate,
            todayKeyNow,
            ...Object.keys(db.days).filter((k) => k !== selectedDate && k !== todayKeyNow),
          ];
          let firstPausedAny: (typeof todayBlocksAll)[number] | null = null;
          for (const dk of orderedDays) {
            const d = db.days[dk];
            if (!d) continue;
            const list = d[d.track || 'home'] || [];
            const withElapsed = list.find((b) => b.status === 'paused' && (b.elapsedSec || 0) > 0);
            if (withElapsed) return withElapsed;
            if (!firstPausedAny) {
              firstPausedAny = list.find((b) => b.status === 'paused') || null;
            }
          }
          return firstPausedAny;
        })()
      : null;

  const nowMinToday = getNowMinutes(getTodayKey());

  const isCurrentDark = THEMES[appearance.themeId]?.isDark ?? true;
  const headerStats = computeStats(db, plan);
  const sparkCfg = appearance.clickSpark || DEFAULT_APPEARANCE.clickSpark!;
  const sparkColorMap: Record<string, string> = {
    rainbow: 'rainbow',
    white: '#f8fafc',
    cyan: '#22d3ee',
    emerald: '#10b981',
    teal: '#14b8a6',
    indigo: '#6366f1',
    violet: '#8b5cf6',
    fuchsia: '#e879f9',
    coral: '#f97316',
    rose: '#fb7185',
    gold: '#fbbf24',
    custom: sparkCfg.customHex || '#38bdf8',
  };
  const resolvedSparkColor =
    sparkColorMap[sparkCfg.color] ||
    appearance.customAccentHex ||
    ACCENTS[appearance.accentId]?.hoverHex ||
    (isCurrentDark ? '#60a5fa' : '#2563eb');

  const dockCfg = appearance.dock || DEFAULT_APPEARANCE.dock!;
  const enabledToolIds = resolveEnabledToolIds(db);
  const menuBarCfg = {
    ...DEFAULT_APPEARANCE.menuBar!,
    ...appearance.menuBar,
  };
  const clockDate = new Date(clockNowMs);
  const nowClockLabel = clockDate.toLocaleTimeString(lang === 'si' ? 'si-LK' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
    ...(appearance.showClockSeconds !== false ? { second: '2-digit' } : {}),
    hour12: (appearance.clockFormat || '12h') !== '24h',
  });
  const nowDayShort = clockDate.toLocaleDateString(lang === 'si' ? 'si-LK' : 'en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const toggleLightDark = () => {
    const nextTheme: ThemeId = isCurrentDark
      ? THEMES[lastLightTheme]?.isDark === false
        ? lastLightTheme
        : 'daylight'
      : THEMES[lastDarkTheme]?.isDark
        ? lastDarkTheme
        : 'obsidian';
    mutateDb((draft) => {
      draft.appearance = {
        ...resolveAppearance(draft.appearance),
        themeId: nextTheme,
      };
    });
  };

  return (
    <I18nContext.Provider value={i18nVal}>
    <MotionConfig
      reducedMotion={appearance.animations === 'reduced' ? 'always' : 'user'}
      transition={getSpringForLevel(appearance.animations)}
    >
    <ClickSpark
      sparkColor={resolvedSparkColor}
      sparkSize={sparkCfg.size}
      sparkRadius={sparkCfg.radius}
      sparkCount={sparkCfg.count}
      duration={sparkCfg.duration}
      trigger={sparkCfg.trigger}
      disabled={appearance.animations === 'reduced' || sparkCfg.enabled === false}
    >
    <div className="relative min-h-screen bg-transparent text-slate-900 dark:text-slate-100">
      <WallpaperBackdrop appearance={appearance} />

      {/* macOS-style Editable Top Menu Bar */}
      <header
        className={`glass-header transition-transform duration-200 print:hidden ${
          menuBarCfg.autoHide
            ? 'fixed inset-x-0 top-0 z-40 -translate-y-[calc(100%-5px)] hover:translate-y-0 focus-within:translate-y-0'
            : 'sticky top-0 z-30'
        }`}
      >
        <div
          className={`mx-auto flex max-w-7xl items-center justify-between gap-3 px-3 sm:gap-5 sm:px-5 ${
            menuBarCfg.compact ? 'h-10 text-xs' : 'h-14 text-[13px]'
          }`}
        >
          {/* Left Zone: Brand + Primary Menu Navigation */}
          <div className="flex min-w-0 items-center gap-3 sm:gap-5">
            {(menuBarCfg.showBrandLogo || menuBarCfg.showBrandText) && (
              <button
                type="button"
                onClick={() => setTab('planner')}
                title={t('nav.backToPlanner')}
                className="inline-flex items-center gap-2.5 font-display font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 hover:opacity-85 transition-opacity cursor-pointer focus:outline-none"
              >
                {menuBarCfg.showBrandLogo && (
                  <img
                    src="./assets/aistudio/logo_dfc8bc7e.png"
                    alt={t('brand.full')}
                    className={`${menuBarCfg.compact ? 'h-7 w-auto' : 'h-10 w-auto'} object-contain shrink-0 drop-shadow-sm`}
                  />
                )}
                {menuBarCfg.showBrandText && (
                  <span className={menuBarCfg.compact ? 'text-sm' : 'text-[15px]'}>
                    <span className="text-[var(--accent-primary)]">{t('brand.first')}</span>{' '}
                    <span>{t('brand.update')}</span>
                  </span>
                )}
              </button>
            )}

            {menuBarCfg.showNavTabs && (
              <nav className="no-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto">
                {(
                  [
                    ['planner', t('nav.planner')],
                    ['syllabus', t('nav.syllabus')],
                    ['progress', t('nav.progress')],
                    ['tools', t('nav.tools')],
                  ] as Array<[TabKey, string]>
                ).map(([k, label]) => {
                  const active = tab === k;
                  const showToolsLiveDot =
                    k === 'tools' &&
                    (wakeful.watching ||
                      audioTools.hasAmbientPlaying ||
                      audioTools.chimeActive ||
                      audioTools.sleepTimerTotalMin > 0 ||
                      bodyDoubling.inRoom ||
                      parakeetVoice.phase === 'listening' ||
                      parakeetVoice.phase === 'transcribing' ||
                      paperHubGuard.active ||
                      activePaperBlock?.status === 'running');
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setTab(k)}
                      className={`relative inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors whitespace-nowrap shrink-0 focus:outline-none ${
                        active
                          ? 'text-slate-900 dark:text-white font-semibold'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId={appearance.animations === 'reduced' ? undefined : 'top-nav-pill'}
                          className="absolute inset-0 rounded-md bg-slate-900/[0.07] dark:bg-white/[0.11]"
                        />
                      )}
                      <span className="relative z-10 inline-flex items-center gap-1.5">
                        <span>{label}</span>
                        {showToolsLiveDot && (
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              wakeful.alerting ? 'bg-rose-500 animate-pulse' : 'bg-emerald-500'
                            }`}
                          />
                        )}
                      </span>
                    </button>
                  );
                })}
              </nav>
            )}
          </div>

          {/* Right Zone: macOS-style System Tray */}
          <div className="flex items-center gap-1 shrink-0">
            {db.autosaveEnabled === false && hasUnsavedChanges && (
              <button
                type="button"
                disabled={isManualSaving}
                onClick={() => void handleSaveWorkspaceNow()}
                className="accent-btn inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0"
                title={lang === 'si' ? 'වෙනස්කම් දැන් සුරකින්න' : 'Autosave is off — click to save changes now'}
              >
                <Save className="h-3.5 w-3.5 shrink-0" />
                <span>{isManualSaving ? (lang === 'si' ? '...' : 'Saving') : lang === 'si' ? 'සුරකින්න' : 'Save'}</span>
              </button>
            )}
            {menuBarCfg.showEndDay &&
              selectedDate === todayKeyNow &&
              (confirmEndDay ? (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      mutateDb((draft, p) => {
                        const res = endDayNow(todayKeyNow, draft, p);
                        playErrorTone();
                        showToast(
                          lang === 'si'
                            ? `දිනය අවසන් — ${res.completedCount} සම්පූර්ණයි, ${res.missedCount} මඟහැරුණු (විවෘත කිරීමට ${TRADE_COST.toLocaleString()}).`
                            : `Day ended — ${res.completedCount} completed, ${res.missedCount} missed (${TRADE_COST.toLocaleString()} XP unlock).`
                        );
                      });
                      setConfirmEndDay(false);
                    }}
                    className="h-7 rounded-md bg-rose-600 px-2 text-xs font-semibold text-white hover:bg-rose-500 whitespace-nowrap shrink-0"
                  >
                    {t('common.confirm')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmEndDay(false)}
                    className="h-7 rounded-md px-2 text-xs text-slate-600 hover:bg-slate-900/5 dark:text-slate-300 dark:hover:bg-white/10 whitespace-nowrap"
                  >
                    {t('common.cancel')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmEndDay(true)}
                  className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-500/10 dark:text-rose-400 whitespace-nowrap shrink-0"
                  title={t('nav.endDay')}
                >
                  <MoonStar className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden md:inline">{t('nav.endDay')}</span>
                </button>
              ))}

            {menuBarCfg.showSearch && (
              <button
                type="button"
                onClick={() => setShowCommandPalette(true)}
                className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-slate-600 transition-colors hover:bg-slate-900/5 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white whitespace-nowrap shrink-0"
                aria-label={t('nav.command')}
                title={`${t('nav.command')} (⌘K)`}
              >
                <Search className="h-3.5 w-3.5 shrink-0" />
                {!menuBarCfg.compact && (
                  <span className="hidden font-mono text-[10px] opacity-70 lg:inline">⌘K</span>
                )}
              </button>
            )}

            {menuBarCfg.showVoiceInput !== false && (
              <VoiceInputMenuBarApplet
                lang={lang}
                voice={parakeetVoice}
                onOpenVoiceTool={() => handleOpenTool('voice_input')}
                onLookupWord={(word) => handleOpenDictionaryWord(word)}
                onToast={showToast}
              />
            )}

            {menuBarCfg.showDictionary !== false && (
              <DictionaryMenuBarApplet
                lang={lang}
                savedWords={db.dictionarySavedWords || []}
                globalMuted={Boolean(db.soundMuted)}
                onToggleSaveWord={(word) => {
                  const norm = word.trim().toLowerCase();
                  if (!norm) return;
                  mutateDb((draft) => {
                    const cur = Array.isArray(draft.dictionarySavedWords)
                      ? draft.dictionarySavedWords
                      : [];
                    draft.dictionarySavedWords = cur.includes(norm)
                      ? cur.filter((w) => w !== norm)
                      : [norm, ...cur].slice(0, 200);
                  });
                }}
                onOpenDictionaryTool={(word) => handleOpenDictionaryWord(word)}
              />
            )}

            {menuBarCfg.showSound && (
              <button
                type="button"
                onClick={handleToggleGlobalMute}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-900/5 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white shrink-0"
                aria-label={db.soundMuted ? 'Unmute audio' : 'Mute audio'}
                title={db.soundMuted ? (lang === 'si' ? 'ශබ්දය සක්‍රීය කරන්න' : 'Unmute sound') : (lang === 'si' ? 'නිහඬ කරන්න' : 'Mute sound')}
              >
                {db.soundMuted ? <VolumeX className="h-3.5 w-3.5 text-rose-500" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>
            )}

            {menuBarCfg.showThemeToggle && (
              <button
                type="button"
                onClick={toggleLightDark}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-900/5 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white shrink-0"
                aria-label={isCurrentDark ? 'Switch to light theme' : 'Switch to dark theme'}
                title={isCurrentDark ? (lang === 'si' ? 'ආලෝක පෙනුම' : 'Light Mode') : (lang === 'si' ? 'අඳුරු පෙනුම' : 'Dark Mode')}
              >
                {isCurrentDark ? <Sun className="h-3.5 w-3.5" /> : <MoonStar className="h-3.5 w-3.5" />}
              </button>
            )}

            {menuBarCfg.showLanguage && (
              <button
                type="button"
                onClick={() =>
                  mutateDb((draft) => {
                    draft.language = draft.language === 'si' ? 'en' : 'si';
                  })
                }
                className="inline-flex h-7 items-center rounded-md px-2 font-mono text-xs font-medium text-slate-600 transition-colors hover:bg-slate-900/5 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white whitespace-nowrap shrink-0"
                aria-label={t('settings.language')}
                title={t('settings.language')}
              >
                {lang === 'si' ? t('nav.switchToEn') : t('nav.switchToSi')}
              </button>
            )}

            {menuBarCfg.showClock && (
              <button
                type="button"
                onClick={() => setShowSettings(true)}
                className="hidden sm:inline-flex h-7 items-center gap-1.5 rounded-md px-2 font-mono text-xs font-medium tabular-nums text-slate-700 transition-colors hover:bg-slate-900/5 dark:text-slate-200 dark:hover:bg-white/10 whitespace-nowrap shrink-0"
                title={t('nav.settings')}
              >
                {!menuBarCfg.compact && (
                  <span className="hidden lg:inline text-slate-500 dark:text-slate-400">{nowDayShort}</span>
                )}
                <span>{nowClockLabel}</span>
              </button>
            )}

            {(menuBarCfg.showAccount ||
              menuBarCfg.showEndDay ||
              menuBarCfg.showSearch ||
              menuBarCfg.showVoiceInput !== false ||
              menuBarCfg.showDictionary !== false ||
              menuBarCfg.showLanguage ||
              menuBarCfg.showClock) && (
              <span className="mx-0.5 h-3.5 w-px bg-slate-300/60 dark:bg-white/12" aria-hidden="true" />
            )}

            {menuBarCfg.showAccount ? (
              <AccountBar
                lang={lang}
                profile={db.userProfile}
                level={headerStats.level}
                xp={headerStats.xp}
                streak={headerStats.streak}
                goalTitle={db.routineBlueprint?.goalTitle}
                isDark={isCurrentDark}
                soundMuted={Boolean(db.soundMuted)}
                onToggleLanguage={() =>
                  mutateDb((draft) => {
                    draft.language = draft.language === 'si' ? 'en' : 'si';
                  })
                }
                onToggleTheme={toggleLightDark}
                onToggleMute={handleToggleGlobalMute}
                onUpdateProfile={(profilePatch) => {
                  mutateDb((draft) => {
                    draft.userProfile = profilePatch || undefined;
                  });
                  if (profilePatch?.displayName) {
                    bodyDoubling.setDefaultProfileName?.(profilePatch.displayName);
                  }
                  showToast(
                    profilePatch
                      ? lang === 'si' ? 'පෞද්ගලික ගිණුම යාවත්කාලීන කළා.' : 'Updated personal account profile.'
                      : lang === 'si' ? 'පෞද්ගලික ගිණුම හිස් කළා.' : 'Cleared personal account profile.'
                  );
                }}
                onOpenSetup={() => setShowAcademicSetup(true)}
                onOpenSettings={() => setShowSettings(true)}
                settingsLabel={t('nav.settings')}
              />
            ) : (
              <button
                type="button"
                onClick={() => setShowSettings(true)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-900/5 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white shrink-0"
                aria-label={t('nav.settings')}
                title={t('nav.settings')}
              >
                <Settings className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
        {menuBarCfg.autoHide && (
          <div className="absolute inset-x-0 -bottom-2 h-2 bg-transparent" aria-hidden="true" />
        )}
      </header>

      <AnimatePresence initial={false}>
        {bodyDoubling.pendingReconnectRoom && !bodyDoubling.inRoom && (
          <motion.div
            initial={appearance.animations === 'reduced' ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={appearance.animations === 'reduced' ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: appearance.animations === 'reduced' ? 0.01 : 0.16 }}
            className="relative z-20 mx-auto max-w-7xl px-4 pt-3 sm:px-6"
          >
            <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs">
              <div className="flex items-center gap-2 text-slate-800 dark:text-slate-100">
                <Users className="h-4 w-4 text-emerald-500 shrink-0" />
                <span>
                  {lang === 'si' ? 'පෙර අධ්‍යයන කාමර සැසිය ' : 'Previous Study Room session '}
                  <span className="font-mono font-bold">
                    {bodyDoubling.pendingReconnectRoom.roomCode}
                  </span>
                  {lang === 'si' ? ' යළි සම්බන්ධ වීමට සූදානම්ය.' : ' is ready to rejoin.'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleOpenTool('body_doubling');
                    void bodyDoubling.rejoinSavedRoom();
                  }}
                  className="accent-btn rounded-lg px-3 py-1 font-semibold whitespace-nowrap"
                >
                  {lang === 'si'
                    ? `කාමරයට යළි එක්වන්න (${bodyDoubling.pendingReconnectRoom.roomCode})`
                    : `Reconnect to Study Room ${bodyDoubling.pendingReconnectRoom.roomCode}`}
                </button>
                <button
                  type="button"
                  onClick={bodyDoubling.dismissPendingReconnect}
                  aria-label={t('common.close')}
                  className="rounded-lg p-1 text-slate-400 hover:text-slate-800 dark:hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="relative z-10 mx-auto max-w-7xl px-4 py-6 pb-28 sm:px-6">
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={appearance.animations === 'reduced' ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={appearance.animations === 'reduced' ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: appearance.animations === 'reduced' ? 0.01 : 0.18 }}
          >
            {tab === 'planner' && (
              <PlannerView
                db={db}
                plan={plan}
                selectedDate={selectedDate}
                appearance={appearance}
                onSelectDate={(d) => {
                  setConfirmEndDay(false);
                  setSelectedDate(d);
                }}
            onSetTrack={(track: TrackType) =>
              mutateDb((draft, p) => {
                const d = ensureDayRecord(draft, selectedDate, p);
                d.track = track;
                ensureDayRecord(draft, selectedDate, p);
                syncActiveCampaignToDayTrack(selectedDate, draft, p);
                packDaySchedule(selectedDate, draft, p, { pullFromNow: selectedDate === getTodayKey() });
              })
            }
            onSetIntensity={(mode: IntensityMode) =>
              mutateDb((draft, p) => {
                const d = ensureDayRecord(draft, selectedDate, p);
                d.intensity = mode;
                delete d.breakMin;
                if (selectedDate === getTodayKey()) {
                  draft.intensity = mode;
                  delete draft.breakMin;
                }
                if (mode === 'hard' && d.hardcoreHours) {
                  adjustScheduleForHardcoreHours(selectedDate, d.hardcoreHours, draft, p);
                } else {
                  packDaySchedule(selectedDate, draft, p, { pullFromNow: selectedDate === getTodayKey() });
                }
              })
            }
            onSetFocus={(focus: FocusMode) =>
              mutateDb((draft, p) => {
                const d = ensureDayRecord(draft, selectedDate, p);
                d.focus = focus;
                if (selectedDate === getTodayKey()) {
                  draft.focus = focus;
                }
                packDaySchedule(selectedDate, draft, p, { pullFromNow: selectedDate === getTodayKey() });
              })
            }
            onSetBreakLen={(min: number) =>
              mutateDb((draft, p) => {
                const d = ensureDayRecord(draft, selectedDate, p);
                d.breakMin = min;
                if (selectedDate === getTodayKey()) {
                  draft.breakMin = min;
                }
                packDaySchedule(selectedDate, draft, p, { pullFromNow: selectedDate === getTodayKey() });
              })
            }
            onSetHardcoreHours={(hrs: number) =>
              mutateDb((draft, p) => {
                adjustScheduleForHardcoreHours(selectedDate, hrs, draft, p);
              })
            }
            onTakeBreak={(min: number) =>
              mutateDb((draft, p) => {
                applyPlannerActions([{ do: 'break', minutes: min }], getTodayKey(), draft, p);
                playStartTone();
                showToast(
                  lang === 'si'
                    ? `මිනිත්තු ${min} ක සක්‍රීය විවේක කාල ගණකය ඇරඹුණි.`
                    : `Started ${min}m active break countdown.`
                );
              })
            }
            onSkipBreak={(blockId: string) =>
              mutateDb((draft, p) => {
                const d = ensureDayRecord(draft, selectedDate, p);
                for (const item of [...(d.class || []), ...(d.home || [])]) {
                  if (item.id === blockId || item.brk || item.brkEndAt) {
                    delete item.brk;
                    delete item.brkStartAt;
                    delete item.brkEndAt;
                  }
                  if (item.cat === 'adaptive_buffer' && item.status === 'running') {
                    item.elapsedSec = getBlockLiveSec(item);
                    item.loggedMin = Math.max(1, Math.round(item.elapsedSec / 60));
                    item.status = 'completed';
                    item.completedAt = new Date().toISOString();
                    delete item.lastStartedAt;
                  }
                }
                packDaySchedule(selectedDate, draft, p, { pullFromNow: selectedDate === getTodayKey() });
                showToast(
                  lang === 'si'
                    ? 'විවේකය අවසන් — ඊළඟ සැසි ඉදිරියට ගෙන ආවා.'
                    : 'Break ended — next blocks pulled forward.'
                );
              })
            }
            onPackNow={() =>
              mutateDb((draft, p) => {
                const res = packDaySchedule(selectedDate, draft, p, { pullFromNow: selectedDate === getTodayKey() });
                showToast(
                  lang === 'si'
                    ? `හිස් වේලාවන්ට සැසි ${res.placed} ක් ඇසුරුවා.`
                    : `Packed ${res.placed} block${res.placed === 1 ? '' : 's'} into free slots.`
                );
              })
            }
            onResetDayPlan={() =>
              mutateDb((draft, p) => {
                const res = resetTimelineFromDate(draft, p, selectedDate, true);
                showToast(
                  res.futureCleared > 0
                    ? lang === 'si'
                      ? `${selectedDate} සහ ඉදිරි සැලසුම් දින ${res.futureCleared} ක් යළි සකසන ලදී.`
                      : `Reset ${selectedDate} & ${res.futureCleared} future planned day(s) cleanly.`
                    : lang === 'si'
                      ? 'මුල් සැකිලි වේලාවන් ප්‍රතිසාධනය කළා.'
                      : 'Restored original template times.'
                );
              })
            }
            onRolloverOverflow={() =>
              mutateDb((draft, p) => {
                const moved = rolloverBlocksToTomorrow(draft, selectedDate, p);
                showToast(
                  moved > 0
                    ? lang === 'si'
                      ? `අතිරික්ත සැසි ${moved} ක් හෙටට ගෙන ගියා.`
                      : `Moved ${moved} overflow block${moved === 1 ? '' : 's'} to tomorrow.`
                    : lang === 'si'
                      ? 'ගෙන යාමට අතිරික්ත සැසි නොමැත.'
                      : 'No overflow blocks to move.'
                );
              })
            }
            onToggleSound={handleToggleGlobalMute}
            onBlockAction={handleBlockAction}
            onToggleUnitTheory={(unitId) =>
              mutateDb((draft) => {
                draft.theoryUnits[unitId] = !draft.theoryUnits[unitId];
              })
            }
            onOpenUnitMarks={(unitId) => {
              const u = plan.units.find((x) => x.id === unitId);
              if (u) setMarksUnit(u);
            }}
            onUpdateDayLog={(patch) =>
              mutateDb((draft, p) => {
                const d = ensureDayRecord(draft, selectedDate, p);
                if (patch.questionsDone !== undefined) d.questionsDone = patch.questionsDone;
                if (patch.extraFullPapers !== undefined) d.extraFullPapers = patch.extraFullPapers;
                if (patch.notes !== undefined) d.notes = patch.notes;
                if (patch.paperSections !== undefined) d.paperSections = patch.paperSections;
              })
            }
            onSyncPaperSectionToUnit={(section, unitId, year, got, total) =>
              mutateDb((draft) => {
                draft.unitMarks ||= {};
                draft.unitMarks[unitId] ||= {};
                const prev = draft.unitMarks[unitId][year] || {
                  mg: 0,
                  mt: 0,
                  sg: 0,
                  st: 0,
                  eg: 0,
                  et: 0,
                };
                if (section === 'mcq') {
                  prev.mg += got;
                  prev.mt += total;
                } else if (section === 'structured') {
                  prev.sg += got;
                  prev.st += total;
                } else {
                  prev.eg += got;
                  prev.et += total;
                }
                draft.unitMarks[unitId][year] = prev;
                draft.units[unitId] = calcUnitStats(draft, unitId).mastered;
                const u = plan.units.find((x) => x.id === unitId);
                playCompleteTone();
                showToast(
                  lang === 'si'
                    ? `${u?.code || unitId} (${year}) සඳහා ලකුණු (${got}/${total}) සුරකින ලදී.`
                    : `Saved ${section.toUpperCase()} marks (${got}/${total}) to ${u?.code || unitId} (${year}).`
                );
              })
            }
            onDeleteCampaign={(cid) =>
              mutateDb((draft) => {
                draft.examCampaigns = (draft.examCampaigns || []).filter((c) => c.id !== cid);
                showToast(lang === 'si' ? 'විභාග වේග සැලසුම ඉවත් කළා.' : 'Cleared exam campaign badge.');
              })
            }
            onOpenAddModal={() => setShowAddModal(true)}
            onOpenSetupModal={() => setShowAcademicSetup(true)}
            onOpenWizard={(flow = 'choose', query) =>
              setWizardState({ open: true, flow, query })
            }
            onExportIcs={handleExportIcs}
            onReorderToSlot={handleReorderToSlot}
            onSetSleepCutoff={(min) =>
              mutateDb((draft, p) => {
                const d = ensureDayRecord(draft, selectedDate, p);
                d.cutoff = min;
                if (selectedDate === getTodayKey()) {
                  draft.sleepCutoffMin = min;
                }
                if (getEffectiveIntensity(d, draft) === 'hard') {
                  const newCap = getDayCapacityInfo(selectedDate, d, draft, p);
                  const nextHc = Math.max(
                    1,
                    Math.min(newCap.maxFreeHours, d.hardcoreHours ?? draft.hardcoreHours ?? 8)
                  );
                  adjustScheduleForHardcoreHours(selectedDate, nextHc, draft, p);
                } else {
                  packDaySchedule(selectedDate, draft, p, { pullFromNow: selectedDate === getTodayKey() });
                }
              })
            }
          />
        )}

        {tab === 'syllabus' && (
          <SyllabusView
            db={db}
            plan={plan}
            onToggleTheory={(unitId) =>
              mutateDb((draft) => {
                draft.theoryUnits[unitId] = !draft.theoryUnits[unitId];
              })
            }
            onToggleLessonCheck={(unitId, level) =>
              mutateDb((draft) => {
                draft.lessonChecks ||= {};
                const key = `${unitId}:${level}`;
                draft.lessonChecks[key] = !draft.lessonChecks[key];
              })
            }
            onOpenMarksModal={(u) => setMarksUnit(u)}
            onUpdatePaperYears={(startYear, endYear) =>
              mutateDb((draft) => {
                draft.routineBlueprint ||= createDefaultBlueprint({
                  level: draft.academicProfile?.educationLevel || 'al',
                  streamId: draft.academicProfile?.streamId,
                  subjects: draft.academicProfile?.subjects,
                  customSubjects: draft.academicProfile?.customSubjects,
                });
                draft.routineBlueprint.paperYearStart = startYear;
                draft.routineBlueprint.paperYearEnd = endYear;
                showToast(
                  lang === 'si'
                    ? `ප්‍රශ්න පත්‍ර වර්ෂ පරාසය ${startYear}–${endYear} ලෙස යාවත්කාලීන කළා.`
                    : `Updated past paper range to ${startYear}–${endYear}.`
                );
              })
            }
            onOpenSetupModal={() => setShowAcademicSetup(true)}
          />
        )}

        {tab === 'progress' && (
          <ProgressView
            db={db}
            plan={plan}
            animations={appearance.animations}
            onJumpToDate={(dk) => {
              setSelectedDate(dk);
              setTab('planner');
            }}
            onImportJson={async (imported) => {
              await handleImportSeparateFile('data', imported);
            }}
            onResetSeed={handleResetSeed}
            onAddPaperClass={(group: Omit<PaperClassGroup, 'id' | 'entries'>) =>
              mutateDb((draft) => {
                draft.paperClasses = [
                  ...(draft.paperClasses || []),
                  {
                    ...group,
                    id: `pc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
                    entries: [],
                  },
                ];
                showToast(
                  lang === 'si'
                    ? `ප්‍රශ්න පත්‍ර පන්තිය එක් කළා: ${group.name}`
                    : `Added paper class: ${group.name}`
                );
              })
            }
            onDeletePaperClass={(classId: string) =>
              mutateDb((draft) => {
                draft.paperClasses = (draft.paperClasses || []).filter((c) => c.id !== classId);
                showToast(lang === 'si' ? 'ප්‍රශ්න පත්‍ර පන්තිය ඉවත් කළා.' : 'Removed paper class.');
              })
            }
            onAddPaperClassEntry={(classId: string, entry: Omit<PaperClassEntry, 'id'>) =>
              mutateDb((draft) => {
                draft.paperClasses = (draft.paperClasses || []).map((c) =>
                  c.id === classId
                    ? {
                        ...c,
                        entries: [
                          {
                            ...entry,
                            id: `pce_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
                          },
                          ...(c.entries || []),
                        ],
                      }
                    : c
                );
                playCompleteTone();
                showToast(
                  lang === 'si'
                    ? `${entry.paperName} සටහන් කළා (${entry.got}/${entry.total}).`
                    : `Logged ${entry.paperName} (${entry.got}/${entry.total}).`
                );
              })
            }
            onDeletePaperClassEntry={(classId: string, entryId: string) =>
              mutateDb((draft) => {
                draft.paperClasses = (draft.paperClasses || []).map((c) =>
                  c.id === classId
                    ? { ...c, entries: (c.entries || []).filter((e) => e.id !== entryId) }
                    : c
                );
                showToast(lang === 'si' ? 'ප්‍රශ්න පත්‍ර සටහන ඉවත් කළා.' : 'Removed paper entry.');
              })
            }
            onUpdateTermTest={(term: 1 | 2 | 3 | 4 | 5 | 6, patch: Partial<TermTestRecord>) =>
              mutateDb((draft) => {
                const list = [...(draft.termTests || [])];
                const idx = list.findIndex((t) => t.term === term);
                if (idx >= 0) {
                  list[idx] = { ...list[idx], ...patch };
                } else {
                  const grade = term <= 3 ? 12 : 13;
                  const subTerm = ((term - 1) % 3) + 1;
                  list.push({
                    term,
                    label: `Grade ${grade} · Term ${subTerm}`,
                    customSubjects: [],
                    ...patch,
                  });
                }
                draft.termTests = list.sort((a, b) => a.term - b.term);
              })
            }
            onUpdatePaperYears={(startYear, endYear) =>
              mutateDb((draft) => {
                draft.routineBlueprint ||= createDefaultBlueprint({
                  level: draft.academicProfile?.educationLevel || 'al',
                  streamId: draft.academicProfile?.streamId,
                  subjects: draft.academicProfile?.subjects,
                  customSubjects: draft.academicProfile?.customSubjects,
                });
                draft.routineBlueprint.paperYearStart = startYear;
                draft.routineBlueprint.paperYearEnd = endYear;
                showToast(
                  lang === 'si'
                    ? `ප්‍රශ්න පත්‍ර වර්ෂ පරාසය ${startYear}–${endYear} ලෙස යාවත්කාලීන කළා.`
                    : `Updated past paper range to ${startYear}–${endYear}.`
                );
              })
            }
          />
        )}

        {tab === 'tools' && (
          <ToolsView
            db={db}
            plan={plan}
            selectedDate={selectedDate}
            globalMuted={Boolean(db.soundMuted)}
            wakeful={wakeful}
            audioTools={audioTools}
            bodyDoubling={bodyDoubling}
            cognitiveState={cognitiveState}
            animations={appearance.animations}
            requestedToolId={requestedToolId}
            onClearRequestedTool={() => setRequestedToolId(null)}
            onActiveToolChange={(tid) => setActiveToolIdRoute(tid)}
            mutateDb={mutateDb}
            showToast={showToast}
            onQuickAddStudyBlock={handleQuickAddStudyBlock}
            onTakeBreak={(min) =>
              mutateDb((draft, p) => {
                applyPlannerActions([{ do: 'break', minutes: min }], getTodayKey(), draft, p);
                playStartTone();
                showToast(
                  lang === 'si'
                    ? `මිනිත්තු ${min} ක සක්‍රීය විවේක කාල ගණකය ඇරඹුණි.`
                    : `Started ${min}m active break countdown.`
                );
              })
            }
            onRunPreset={handleRunSessionPreset}
            onUndoAutoPilot={handleUndoAutoPilot}
            paperHubGuardActive={paperHubGuard.active}
            onSetPaperHubGuardActive={handleSetPaperHubGuardActive}
            activePaperBlock={activePaperBlock}
            onStartPaperHubSession={handleStartPaperHubSession}
            onPausePaperHubSession={handlePausePaperHubSession}
            onDonePaperHubSession={handleDonePaperHubSession}
            onOpenExperimentalSettings={() => {
              setShowSettings(true);
            }}
            parakeetVoice={parakeetVoice}
            requestedDictionaryWord={requestedDictionaryWord}
            onClearRequestedDictionaryWord={() => setRequestedDictionaryWord(null)}
            onLookupDictionaryWord={handleOpenDictionaryWord}
          />
        )}

          </motion.div>
        </AnimatePresence>
      </main>

      {/* Persistent hidden video element so Wakeful monitoring survives tab switches */}
      <video
        ref={wakeful.videoRef}
        playsInline
        muted
        className="pointer-events-none fixed h-px w-px opacity-0"
        aria-hidden="true"
      />

      {/* Global Wakeful Sleep Alert Banner */}
      {wakeful.alerting && (
        <div
          role="alert"
          className="fixed inset-x-0 top-16 z-40 mx-auto max-w-2xl px-4"
        >
          <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-rose-500 bg-rose-950/90 px-4 py-3 text-white shadow-2xl">
            <div className="flex items-center gap-2.5 text-xs font-semibold">
              <Eye className="h-4 w-4 text-rose-400 animate-pulse shrink-0" />
              <span>
                {lang === 'si' ? 'අවදි වන්න — ' : 'WAKE UP — '}
                {wakeful.alertReason || t('sleep.statusAlert')}
              </span>
            </div>
            <div className="row-wrap">
              <button
                type="button"
                onClick={wakeful.silenceAlarm}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
              >
                <VolumeX className="h-3.5 w-3.5" />
                {t('sleep.silenceAlarm')}
              </button>
              {wakeful.activeAlertId && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      wakeful.activeAlertId && wakeful.rateAlert(wakeful.activeAlertId, 1)
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:bg-white/20"
                  >
                    <ThumbsUp className="h-3.5 w-3.5" />
                    {lang === 'si' ? 'නිවැරදියි' : 'Correct'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      wakeful.activeAlertId && wakeful.rateAlert(wakeful.activeAlertId, -1)
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-medium text-rose-200 hover:bg-white/20"
                  >
                    <ThumbsDown className="h-3.5 w-3.5" />
                    {lang === 'si' ? 'වැරදි සංඥාවක්' : 'False alarm'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <AnimatePresence>
        {showSettings && (
          <SettingsDrawer
            appearance={appearance}
            db={db}
            plan={plan}
            syllabusRaw={planMeta.syllabusRaw}
            hasCustomPlan={planMeta.hasCustomPlan}
            hasCustomSyllabus={planMeta.hasCustomSyllabus}
            hasUnsavedChanges={hasUnsavedChanges}
            isSavingWorkspace={isManualSaving}
            onToggleAutosave={handleToggleAutosave}
            onToggleExperimentalFeatures={handleToggleExperimentalFeatures}
            onSaveWorkspaceNow={handleSaveWorkspaceNow}
            onImportSeparateFile={handleImportSeparateFile}
            onUpdateAppearance={(patch) =>
              mutateDb((draft) => {
                draft.appearance = {
                  ...resolveAppearance(draft.appearance),
                  ...patch,
                };
              })
            }
            onResetAppearance={() => {
              mutateDb((draft) => {
                draft.appearance = {
                  ...DEFAULT_APPEARANCE,
                  videoPlaylist: draft.appearance?.videoPlaylist || [],
                };
              });
              showToast(
                lang === 'si'
                  ? 'පෙනුම Tantra Nous මුල් සැකසුම් වෙත යළි සකසන ලදී.'
                  : 'Reset UI appearance to Tantra Nous defaults.'
              );
            }}
            onResetLogs={handleResetLogs}
            onResetPlans={handleResetPlans}
            onResetSeed={handleResetSeed}
            onUpdateWorkspaceDefaults={(patch) =>
              mutateDb((draft, p) => {
                const d = ensureDayRecord(draft, selectedDate, p);
                if (patch.soundMuted !== undefined) {
                  draft.soundMuted = patch.soundMuted;
                  applyGlobalMuteState(Boolean(patch.soundMuted));
                }
                if (patch.intensity !== undefined) {
                  d.intensity = draft.intensity = patch.intensity;
                  delete d.breakMin;
                  delete draft.breakMin;
                }
                if (patch.focus !== undefined) {
                  d.focus = draft.focus = patch.focus;
                }
                if (patch.breakMin !== undefined) {
                  d.breakMin = draft.breakMin = patch.breakMin;
                }
                if (patch.sleepCutoffMin !== undefined) {
                  d.cutoff = draft.sleepCutoffMin = patch.sleepCutoffMin;
                }
                if (getEffectiveIntensity(d, draft) === 'hard') {
                  const newCap = getDayCapacityInfo(selectedDate, d, draft, p);
                  const nextHc = Math.max(
                    1,
                    Math.min(newCap.maxFreeHours, d.hardcoreHours ?? draft.hardcoreHours ?? 8)
                  );
                  adjustScheduleForHardcoreHours(selectedDate, nextHc, draft, p);
                } else {
                  packDaySchedule(selectedDate, draft, p, { pullFromNow: selectedDate === getTodayKey() });
                }
              })
            }
            onUpdateUserProfile={(profilePatch) => {
              mutateDb((draft) => {
                draft.userProfile = profilePatch || undefined;
              });
              if (profilePatch?.displayName) {
                bodyDoubling.setDefaultProfileName?.(profilePatch.displayName);
              }
              showToast(
                profilePatch
                  ? lang === 'si' ? 'පෞද්ගලික පැතිකඩ යාවත්කාලීන කළා.' : 'Updated personal profile.'
                  : lang === 'si' ? 'පෞද්ගලික පැතිකඩ මකා දැමුවා.' : 'Cleared personal profile.'
              );
            }}
            onReplayTour={() => setShowFeatureTour(true)}
            onOpenSetupModal={() => setShowAcademicSetup(true)}
            onClose={() => setShowSettings(false)}
          />
        )}
      </AnimatePresence>

      {showAcademicSetup && (
        <AcademicSetupModal
          initialProfile={db.academicProfile}
          initialBlueprint={db.routineBlueprint}
          initialSleepCutoffMin={db.sleepCutoffMin ?? 1380}
          initialAutosaveEnabled={db.autosaveEnabled}
          canClose={Boolean(db.academicProfile?.setupCompleted)}
          hasCustomPlan={planMeta.hasCustomPlan}
          hasCustomSyllabus={planMeta.hasCustomSyllabus}
          onImportFiles={handleImportFilesBundle}
          onSave={(profile, sleepCutoffMin, routineBlueprint, autosaveEnabled) => {
            const shouldOfferTour = !db.tourCompleted;
            mutateDb((draft, p) => {
              draft.academicProfile = profile;
              draft.sleepCutoffMin = sleepCutoffMin;
              draft.routineBlueprint = routineBlueprint;
              draft.autosaveEnabled = autosaveEnabled;
              regenerateUpcomingFromBlueprint(draft, p, getTodayKey());
              const d = ensureDayRecord(draft, selectedDate, p);
              d.cutoff = sleepCutoffMin;
              if (getEffectiveIntensity(d, draft) === 'hard') {
                const cap = getDayCapacityInfo(selectedDate, d, draft, p);
                const nextHc = Math.max(
                  1,
                  Math.min(cap.maxFreeHours, d.hardcoreHours ?? draft.hardcoreHours ?? 8)
                );
                adjustScheduleForHardcoreHours(selectedDate, nextHc, draft, p);
              } else {
                packDaySchedule(selectedDate, draft, p, { pullFromNow: selectedDate === getTodayKey() });
              }
            });
            if (!autosaveEnabled) {
              clearLocalAutosaveBackup();
            }
            setShowAcademicSetup(false);
            if (shouldOfferTour) {
              setShowFeatureTour(true);
            }
            const subjNames = profile.subjects
              .slice(0, 4)
              .map((s) => getSubjectDisplayName(s, db || undefined));
            showToast(
              lang === 'si'
                ? `සැලසුම සෑදුවා: ${profile.streamOrProgram || 'පෞද්ගලික සැලසුම'} (${subjNames.join(', ')})${autosaveEnabled ? '' : ' · ස්වයං-සුරැකුම අක්‍රීයයි'}.`
                : `Plan generated: ${profile.streamOrProgram || 'Personal Plan'} (${subjNames.join(', ')})${autosaveEnabled ? '' : ' · Manual save mode'}.`
            );
          }}
          onClose={() => setShowAcademicSetup(false)}
        />
      )}

      <AnimatePresence>
        {showFeatureTour && (
          <FeatureTourModal
            animations={appearance.animations}
            onNavigateTab={(nextTab) => setTab(nextTab)}
            onComplete={() => {
              setShowFeatureTour(false);
              mutateDb((draft) => {
                draft.tourCompleted = true;
              });
            }}
          />
        )}
      </AnimatePresence>

      {wizardState.open && (
        <GuidedTaskWizard
          db={db}
          plan={plan}
          selectedDate={selectedDate}
          initialFlow={wizardState.flow}
          initialQuery={wizardState.query}
          onApply={handleApplyWizardActions}
          onOpenExamForm={() => setShowExamModal(true)}
          onClose={() => setWizardState({ open: false, flow: 'choose' })}
        />
      )}

      {showExamModal && (
        <ExamPrepModal
          db={db}
          plan={plan}
          onBuild={handleBuildExamPrep}
          onClose={() => setShowExamModal(false)}
        />
      )}

      {showAddModal && (
        <AddBlockModal
          db={db}
          plan={plan}
          selectedDate={selectedDate}
          onAdd={({ title, cat, unit, customSubject, durMin, startStr, pin }) => {
            mutateDb((draft, p) => {
              const isTodayTarget = selectedDate === getTodayKey();
              const d = ensureDayRecord(draft, selectedDate, p);
              const list = d[d.track] || [];
              const liveNowMin = isTodayTarget ? getNowMinutes(selectedDate) : 360;
              const parsedStart = startStr ? parseClockStr(startStr, selectedDate) : null;
              const start = parsedStart ?? liveNowMin;
              const shouldPin = parsedStart !== null ? pin : false;
              const minOrder = list.reduce(
                (mn, item) => (typeof item.order === 'number' ? Math.min(mn, item.order) : mn),
                0
              );
              const newBlock = {
                id: `${selectedDate}${d.track[0]}m_${Date.now().toString(36)}`,
                start,
                end: start + durMin,
                orig: [start, start + durMin] as [number, number],
                ideal: durMin,
                cat: cat as CategoryId,
                unit,
                customSubject,
                stage: null,
                pin: shouldPin ? true : undefined,
                order: shouldPin ? undefined : isTodayTarget ? minOrder - 1 : undefined,
                floorMin: !shouldPin && isTodayTarget ? liveNowMin : undefined,
                status: 'pending' as const,
                elapsedSec: 0,
                custom: true,
                title,
              };
              list.push(newBlock);
              if (getEffectiveIntensity(d, draft) === 'hard') {
                const cap = getDayCapacityInfo(selectedDate, d, draft, p);
                const nextScheduledMin = list
                  .filter(
                    (x) =>
                      !isImmutableClass(x) &&
                      x.status !== 'missed' &&
                      x.status !== 'unscheduled'
                  )
                  .reduce((acc, x) => acc + Math.max(15, x.end - x.start), 0);
                const neededHrs = Math.ceil(nextScheduledMin / 60);
                if (neededHrs > (cap.hardcoreHours ?? 0)) {
                  d.hardcoreHours = Math.min(cap.maxFreeHours, neededHrs);
                }
              }
              packDaySchedule(selectedDate, draft, p, { pullFromNow: false });
              showToast(
                lang === 'si'
                  ? `"${title}" එක් කළා (${formatMin12(newBlock.start, lang)}).`
                  : `Added "${title}" (${formatMin12(newBlock.start, lang)}).`
              );
            });
          }}
          onClose={() => setShowAddModal(false)}
        />
      )}

      {marksUnit && (
        <UnitMarksModal
          unit={marksUnit}
          db={db}
          onSaveYear={(unitId, year, entry: UnitMarkYear) =>
            mutateDb((draft) => {
              draft.unitMarks ||= {};
              draft.unitMarks[unitId] ||= {};
              draft.unitMarks[unitId][year] = entry;
              draft.units[unitId] = calcUnitStats(draft, unitId).mastered;
              showToast(
                lang === 'si'
                  ? `${marksUnit.code} සඳහා ${year} ලකුණු සුරැකිණි.`
                  : `Saved ${year} marks for ${marksUnit.code}.`
              );
            })
          }
          onDeleteYear={(unitId, year) =>
            mutateDb((draft) => {
              if (draft.unitMarks?.[unitId]) {
                delete draft.unitMarks[unitId][year];
                draft.units[unitId] = calcUnitStats(draft, unitId).mastered;
              }
            })
          }
          onClose={() => setMarksUnit(null)}
        />
      )}

      <FloatingTimer
        runningBlock={runningBlock}
        pausedBlock={pausedBlock}
        activeBreakBlock={activeBreakAnchor}
        isPaperRunning={isPaperRunning}
        onAction={(id, act) => handleBlockAction(id, act)}
        onSkipBreak={(blockId) =>
          mutateDb((draft, p) => {
            let targetDayKey = getTodayKey();
            for (const [dk, dRec] of Object.entries(draft.days || {})) {
              const list = dRec[dRec.track || 'home'] || [];
              if (list.some((x) => x.id === blockId)) {
                targetDayKey = dk;
                break;
              }
            }
            const d = ensureDayRecord(draft, targetDayKey, p);
            for (const item of [...(d.class || []), ...(d.home || [])]) {
              if (item.id === blockId || item.brk || item.brkEndAt) {
                delete item.brk;
                delete item.brkStartAt;
                delete item.brkEndAt;
              }
              if (item.cat === 'adaptive_buffer' && item.status === 'running') {
                item.elapsedSec = getBlockLiveSec(item);
                item.loggedMin = Math.max(1, Math.round(item.elapsedSec / 60));
                item.status = 'completed';
                item.completedAt = new Date().toISOString();
                delete item.lastStartedAt;
              }
            }
            packDaySchedule(targetDayKey, draft, p, { pullFromNow: targetDayKey === getTodayKey() });
            showToast(
              lang === 'si'
                ? 'විවේකය අවසන් — ඊළඟ සැසි ඉදිරියට ගෙන ආවා.'
                : 'Break ended — next blocks pulled forward.'
            );
          })
        }
        onExtendBreak={(blockId, extraMin) =>
          mutateDb((draft, p) => {
            let targetDayKey = getTodayKey();
            for (const [dk, dRec] of Object.entries(draft.days || {})) {
              const list = dRec[dRec.track || 'home'] || [];
              if (list.some((x) => x.id === blockId)) {
                targetDayKey = dk;
                break;
              }
            }
            const d = ensureDayRecord(draft, targetDayKey, p);
            const blk = (d[d.track] || []).find((x) => x.id === blockId);
            if (!blk) return;
            const nowM = targetDayKey === getTodayKey() ? getNowMinutes(targetDayKey) : nowMinToday;
            const curEndMs =
              blk.brkEndAt && blk.brkEndAt > Date.now()
                ? blk.brkEndAt
                : Date.now() + getBreakRemainingSec(blk) * 1000;
            const nextEndMs = curEndMs + extraMin * 60_000;
            const curEndMin = blk.brk ? blk.brk[1] : nowM;
            blk.brk = [blk.brk ? blk.brk[0] : nowM, curEndMin + extraMin];
            blk.brkStartAt = blk.brkStartAt || Date.now();
            blk.brkEndAt = nextEndMs;
            if (blk.cat === 'adaptive_buffer') {
              blk.ideal = Math.max(1, (blk.ideal || 10) + extraMin);
              blk.end = blk.start + blk.ideal;
            }
            packDaySchedule(targetDayKey, draft, p, { pullFromNow: targetDayKey === getTodayKey() });
            showToast(
              lang === 'si'
                ? `විවේකය මිනිත්තු +${extraMin} කින් දීර්ඝ කළා.`
                : `Extended break by +${extraMin}m.`
            );
          })
        }
        onOpenFocusOverlay={() => setShowFocusOverlay(true)}
      />

      <MiniTimerDock
        audioTools={audioTools}
        bodyDoubling={bodyDoubling}
        wakeful={wakeful}
        onOpenTool={handleOpenTool}
      />

      {/* Dynamic Quick-Launch Dock */}
      {dockCfg.enabled !== false &&
        !showFocusOverlay &&
        !showSettings &&
        !showCommandPalette &&
        !showAcademicSetup &&
        (() => {
          const visibleDockCatalog = getVisibleToolPlugins(db);
          const dockTools =
            dockCfg.scope === 'all'
              ? visibleDockCatalog
              : dockCfg.scope === 'pinned'
                ? visibleDockCatalog.filter((p) => (dockCfg.pinnedToolIds || []).includes(p.id))
                : visibleDockCatalog.filter((p) => enabledToolIds.includes(p.id));
          const resolvedTools =
            dockCfg.scope === 'pinned' && (dockCfg.pinnedToolIds || []).length === 0
              ? visibleDockCatalog.slice(0, 4)
              : dockTools;
          const baseSize = dockCfg.iconSize ?? 36;
          const magSize =
            appearance.animations === 'reduced'
              ? baseSize
              : Math.max(baseSize, dockCfg.magnification ?? 60);

          const getDockStatusDot = (id: string): 'emerald' | 'rose' | null => {
            if (id === 'sleep_detector') {
              return wakeful.alerting ? 'rose' : wakeful.watching ? 'emerald' : null;
            }
            if (id === 'ambient_mixer') {
              return audioTools.hasAmbientPlaying ||
                audioTools.chimeActive ||
                audioTools.sleepTimerTotalMin > 0
                ? 'emerald'
                : null;
            }
            if (id === 'body_doubling') {
              return bodyDoubling.inRoom ? 'emerald' : null;
            }
            if (id === 'paper_hub') {
              return paperHubGuard.active || activePaperBlock?.status === 'running'
                ? 'emerald'
                : null;
            }
            return null;
          };

          return (
            <div
              className={`pointer-events-none fixed inset-x-0 z-40 flex justify-center px-2 print:hidden ${
                dockCfg.autoHide ? 'bottom-0 pb-3 pt-10' : 'bottom-4'
              }`}
            >
              <div
                className={`pointer-events-auto max-w-full transition-all duration-200 ${
                  dockCfg.autoHide
                    ? 'translate-y-[calc(100%-12px)] opacity-70 hover:translate-y-0 hover:opacity-100 focus-within:translate-y-0 focus-within:opacity-100'
                    : ''
                }`}
              >
                <Dock iconSize={baseSize} iconMagnification={magSize} iconDistance={115}>
                  {dockCfg.showViews !== false && [
                    <DockIcon
                      key="view-planner"
                      title={t('nav.planner')}
                      active={tab === 'planner'}
                      onClick={() => setTab('planner')}
                    >
                      <CalendarDays className="h-4 w-4" />
                    </DockIcon>,
                    <DockIcon
                      key="view-syllabus"
                      title={t('nav.syllabus')}
                      active={tab === 'syllabus'}
                      onClick={() => setTab('syllabus')}
                    >
                      <BookOpen className="h-4 w-4" />
                    </DockIcon>,
                    <DockIcon
                      key="view-progress"
                      title={t('nav.progress')}
                      active={tab === 'progress'}
                      onClick={() => setTab('progress')}
                    >
                      <BarChart3 className="h-4 w-4" />
                    </DockIcon>,
                    <DockIcon
                      key="view-tools"
                      title={t('nav.tools')}
                      active={tab === 'tools'}
                      onClick={() =>
                        setTab((cur) => (cur === 'tools' ? prevNonToolsTabRef.current : 'tools'))
                      }
                    >
                      <Wrench className="h-4 w-4" />
                    </DockIcon>,
                    <span
                      key="view-divider"
                      aria-hidden="true"
                      className="mx-0.5 self-center h-5 w-px bg-slate-300/60 dark:bg-white/15 shrink-0"
                    />,
                  ]}
                  {resolvedTools.map((plugin) => {
                    const ToolIcon = plugin.icon;
                    const titleKey = `tool.${plugin.id}.title` as I18nKey;
                    const translated = t(titleKey);
                    const label = translated === String(titleKey) ? plugin.shortName : translated;
                    return (
                      <DockIcon
                        key={plugin.id}
                        title={label}
                        active={tab === 'tools' && activeToolIdRoute === plugin.id}
                        statusDot={getDockStatusDot(plugin.id)}
                        onClick={() => handleOpenTool(plugin.id)}
                      >
                        <ToolIcon className="h-4 w-4" />
                      </DockIcon>
                    );
                  })}
                  <span
                    aria-hidden="true"
                    className="mx-0.5 self-center h-5 w-px bg-slate-300/60 dark:bg-white/15 shrink-0"
                  />
                  <DockIcon
                    title={`${t('nav.command')} (⌘K)`}
                    onClick={() => setShowCommandPalette(true)}
                  >
                    <Search className="h-4 w-4" />
                  </DockIcon>
                </Dock>
              </div>
            </div>
          );
        })()}

      {showFocusOverlay && (
        <FocusOverlay
          block={runningBlock || pausedBlock}
          isPaper={Boolean(
            (runningBlock || pausedBlock) &&
              plan &&
              isPaperBlock((runningBlock || pausedBlock)!, plan)
          )}
          onAction={(id, act) => handleBlockAction(id, act)}
          onClose={() => setShowFocusOverlay(false)}
        />
      )}

      {showCommandPalette && (
        <CommandPaletteModal
          db={db}
          isDark={isCurrentDark}
          onClose={() => setShowCommandPalette(false)}
          onNavigateTab={(nextTab) => setTab(nextTab)}
          onOpenTool={handleOpenTool}
          onRunPreset={handleRunSessionPreset}
          onOpenWizard={() => setWizardState({ open: true, flow: 'choose' })}
          onOpenAddBlock={() => setShowAddModal(true)}
          onTakeBreak={(min) =>
            mutateDb((draft, p) => {
              applyPlannerActions([{ do: 'break', minutes: min }], getTodayKey(), draft, p);
              playStartTone();
              showToast(
                lang === 'si'
                  ? `මිනිත්තු ${min} ක සක්‍රීය විවේක කාල ගණකය ඇරඹුණි.`
                  : `Started ${min}m active break countdown.`
              );
            })
          }
          onPackNow={() =>
            mutateDb((draft, p) => {
              const res = packDaySchedule(selectedDate, draft, p, { pullFromNow: selectedDate === getTodayKey() });
              showToast(
                lang === 'si'
                  ? `හිස් වේලාවන්ට සැසි ${res.placed} ක් ඇසුරුවා.`
                  : `Packed ${res.placed} block${res.placed === 1 ? '' : 's'} into free slots.`
              );
            })
          }
          onToggleTheme={() => {
            const nextTheme: ThemeId = isCurrentDark
              ? THEMES[lastLightTheme]?.isDark === false
                ? lastLightTheme
                : 'daylight'
              : THEMES[lastDarkTheme]?.isDark
                ? lastDarkTheme
                : 'obsidian';
            mutateDb((draft) => {
              draft.appearance = {
                ...resolveAppearance(draft.appearance),
                themeId: nextTheme,
              };
            });
          }}
          onOpenSetup={() => setShowAcademicSetup(true)}
          onOpenSettings={() => setShowSettings(true)}
          onExportIcs={handleExportIcs}
        />
      )}

      <Toaster
        theme={isCurrentDark ? 'dark' : 'light'}
        position="bottom-center"
        toastOptions={{
          unstyled: true,
          classNames: {
            toast: 'flex w-auto justify-center !bg-transparent !border-0 !shadow-none !p-0',
          },
        }}
      />

      <CursorOverlay
        cursorStyle={appearance.cursorStyle || (appearance.snapCursor?.enabled ? 'snap' : 'system')}
        snapConfig={appearance.snapCursor}
        reducedMotion={appearance.animations === 'reduced'}
      />
    </div>
    </ClickSpark>
    </MotionConfig>
    </I18nContext.Provider>
  );
}
