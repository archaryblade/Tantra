import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  CheckSquare,
  Coffee,
  Database,
  Dumbbell,
  FileJson,
  GraduationCap,
  Layers,
  Plus,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import type {
  AcademicProfile,
  AlStreamId,
  BodyTrainingStyle,
  CustomSubjectItem,
  EducationLevelId,
  ExamCampaign,
  FreeTimeSlot,
  HobbySlot,
  HobbyWindow,
  MathsPartFilter,
  PlanConfig,
  RecurringClassSlot,
  RoutineBlueprint,
  UnifiedUnit,
  VTaperExercise,
  WorklogDB,
} from '../types.ts';
import {
  HOBBY_PRESETS,
  SUBJECT_PRESETS_BY_TRACK,
  TRAINING_PRESETS,
  createDefaultBlueprint,
  getDefaultExamDateForYear,
  getUpcomingDefaultSitting,
} from '../lib/studyEngine.ts';
import {
  parseDataImportJson,
  parsePlanImportJson,
  parseSyllabusImportJson,
  type DataImportSummary,
  type PlanImportSummary,
  type PlanPortableData,
  type RawSyllabus,
  type SyllabusImportSummary,
} from '../lib/planImport.ts';
import type { SetupImportBundle } from '../lib/storageApi.ts';
import { formatMin12, getTodayKey } from '../lib/time.ts';
import { getDayNameI18n, getSubjectLabelI18n, useI18n } from '../lib/i18n.ts';
import { AppSelect } from './ui.tsx';

interface AcademicSetupModalProps {
  initialProfile?: AcademicProfile;
  initialBlueprint?: RoutineBlueprint;
  initialSleepCutoffMin: number;
  initialAutosaveEnabled?: boolean;
  canClose: boolean;
  hasCustomPlan?: boolean;
  hasCustomSyllabus?: boolean;
  onImportFiles?: (bundle: SetupImportBundle, finishSetup: boolean) => Promise<void> | void;
  onSave: (
    profile: AcademicProfile,
    sleepCutoffMin: number,
    blueprint: RoutineBlueprint,
    autosaveEnabled: boolean
  ) => void;
  onClose: () => void;
}

const LEVELS: Array<{
  id: EducationLevelId;
  title: string;
  titleSi: string;
  subtitle: string;
  subtitleSi: string;
  tag: string;
  tagSi: string;
}> = [
  {
    id: 'ol',
    title: 'G.C.E. O/L',
    titleSi: 'අ.පො.ස. සාමාන්‍ය පෙළ',
    subtitle: 'Ordinary Level · Grades 10–11 core syllabus & papers',
    subtitleSi: 'සාමාන්‍ය පෙළ · 10–11 ශ්‍රේණි මූලික විෂය නිර්දේශය හා ප්‍රශ්න පත්‍ර',
    tag: 'School + Papers',
    tagSi: 'පාසල + පත්‍ර',
  },
  {
    id: 'al',
    title: 'G.C.E. A/L',
    titleSi: 'අ.පො.ස. උසස් පෙළ',
    subtitle: 'Advanced Level · All streams, custom subjects & full papers',
    subtitleSi: 'උසස් පෙළ · සියලු විෂය ධාරා, අභිරුචි විෂයයන් හා සම්පූර්ණ පත්‍ර',
    tag: 'All Streams',
    tagSi: 'සියලු ධාරා',
  },
  {
    id: 'university',
    title: 'University / College',
    titleSi: 'විශ්වවිද්‍යාල / උසස් අධ්‍යාපන',
    subtitle: 'Lectures, labs, semester exams, assignments & projects',
    subtitleSi: 'දේශන, විද්‍යාගාර, සමාසික විභාග, පැවරුම් හා ව්‍යාපෘති',
    tag: 'Modules + Labs',
    tagSi: 'ඒකක + විද්‍යාගාර',
  },
  {
    id: 'phd',
    title: 'PhD & Research',
    titleSi: 'ආචාර්ය උපාධි හා පර්යේෂණ',
    subtitle: 'Literature review, experiments, manuscripts & defense prep',
    subtitleSi: 'සාහිත්‍ය විමර්ශන, පරීක්ෂණ, නිබන්ධන හා ඉදිරිපත් කිරීම්',
    tag: 'Research Deep Work',
    tagSi: 'ගැඹුරු පර්යේෂණ',
  },
  {
    id: 'custom',
    title: 'Custom / Independent',
    titleSi: 'අභිරුචි / ස්වාධීන අධ්‍යයන',
    subtitle: 'Self-study, certifications, coding bootcamps or personal goals',
    subtitleSi: 'ස්වයං අධ්‍යයන, සහතිකපත්, ක්‍රමලේඛන පුහුණු හා පෞද්ගලික ඉලක්ක',
    tag: 'Any Goal',
    tagSi: 'ඕනෑම ඉලක්කයක්',
  },
];

const AL_STREAMS: Array<{
  id: AlStreamId;
  title: string;
  titleSi: string;
  subtitle: string;
  subtitleSi: string;
}> = [
  {
    id: 'physical_science',
    title: 'Physical Science (Maths)',
    titleSi: 'භෞතික විද්‍යා (ගණිත) ධාරාව',
    subtitle: 'Combined Maths, Physics, Chemistry or ICT',
    subtitleSi: 'සංයුක්ත ගණිතය, භෞතික විද්‍යාව, රසායන විද්‍යාව හෝ තොරතුරු තාක්ෂණය',
  },
  {
    id: 'bio_science',
    title: 'Biological Science',
    titleSi: 'ජීව විද්‍යා ධාරාව',
    subtitle: 'Biology, Chemistry & Physics',
    subtitleSi: 'ජීව විද්‍යාව, රසායන විද්‍යාව හා භෞතික විද්‍යාව',
  },
  {
    id: 'commerce',
    title: 'Commerce Stream',
    titleSi: 'වාණිජ ධාරාව',
    subtitle: 'Accounting, Business Studies & Economics',
    subtitleSi: 'ගිණුම්කරණය, ව්‍යාපාර අධ්‍යයනය හා ආර්ථික විද්‍යාව',
  },
  {
    id: 'technology',
    title: 'Technology Stream',
    titleSi: 'තාක්ෂණවේද ධාරාව',
    subtitle: 'Engineering Tech, Bio-Systems, SFT & ICT',
    subtitleSi: 'ඉංජිනේරු තාක්ෂණය, ජෛව පද්ධති, විද්‍යාව හා තොරතුරු තාක්ෂණය',
  },
  {
    id: 'arts',
    title: 'Arts & Humanities',
    titleSi: 'කලා හා මානව ශාස්ත්‍ර ධාරාව',
    subtitle: 'Economics, Political Science, Logic & Languages',
    subtitleSi: 'ආර්ථික විද්‍යාව, දේශපාලන විද්‍යාව, තර්ක ශාස්ත්‍රය හා භාෂා',
  },
  {
    id: 'custom',
    title: 'Custom A/L Combo',
    titleSi: 'අභිරුචි උසස් පෙළ සංයෝජනය',
    subtitle: 'Mix any 3+ custom subjects or languages',
    subtitleSi: 'ඕනෑම අභිරුචි විෂයයන් 3+ හෝ භාෂා එක් කරන්න',
  },
];

const SLEEP_OPTION_MINS = [1320, 1350, 1380, 1440, 1500, 1560, 1620, 1680];

const TRAINING_SI_MAP: Record<BodyTrainingStyle, { label: string; shortLabel: string; desc: string }> = {
  vtaper_calisthenics: {
    label: 'කැලිස්තෙනික්ස් හා ශරීර හැඩගැන්වීම',
    shortLabel: 'ශරීර පුහුණුව',
    desc: 'ආකර්ෂණ, තල්ලු කිරීම්, පේළි හා මූලික ශක්ති ප්‍රගතිය',
  },
  gym_weights: {
    label: 'බර ඉසිලීම හා ශක්ති පුහුණුව',
    shortLabel: 'ශක්ති පුහුණුව',
    desc: 'මූලික බර එසවීම්, මාංශපේශි වර්ධනය හා ප්‍රගතිශීලී පුහුණුව',
  },
  cardio_run: {
    label: 'දිවීම හා හෘද පුහුණුව',
    shortLabel: 'හෘද පුහුණුව',
    desc: 'දරාගැනීමේ දිවීම, වේග පරතර හා ක්‍රියාශීලී පුහුණුව',
  },
  sports_martial: {
    label: 'ක්‍රීඩා හා සටන් කලා',
    shortLabel: 'ක්‍රීඩා',
    desc: 'කණ්ඩායම් පුහුණු, පිහිනුම්, බැඩ්මින්ටන් හෝ කුසලතා අභ්‍යාස',
  },
  mobility_yoga: {
    label: 'නම්‍යශීලීතාව, ඉරියව් හා යෝග',
    shortLabel: 'නම්‍යශීලීතාව',
    desc: 'මේස ඉරියව් ප්‍රතිසාධනය, නම්‍යශීලීතාව හා හුස්ම පාලනය',
  },
  custom: {
    label: 'අභිරුචි ශරීර පුහුණුව',
    shortLabel: 'පුහුණුව',
    desc: 'ඔබගේම අභිරුචි පුහුණු රටාව හා ව්‍යායාම සකසන්න',
  },
  none: {
    label: 'සැලසුම් කළ ව්‍යායාම නොමැත',
    shortLabel: 'විවේකය',
    desc: 'අධ්‍යයනය, පන්ති, විනෝදාංශ හා නිදහස් වේලාව කෙරෙහි අවධානය යොමු කරන්න',
  },
};

const HOBBY_SI_TITLES: Record<string, string> = {
  Reading: 'කියවීම',
  'Coding / Side Project': 'ක්‍රමලේඛන / ව්‍යාපෘති',
  'Music / Instrument': 'සංගීතය / වාදනය',
  'Art / Sketching': 'චිත්‍ර / රූප ඇඳීම',
  'Gaming / Esports': 'පරිගණක ක්‍රීඩා',
  'Language Learning': 'භාෂා ඉගෙනීම',
  'Journaling & Reflection': 'දිනපොත් හා සටහන්',
  'Photography / Design': 'ඡායාරූපකරණය / නිර්මාණ',
};

function getWindowLabel(win: HobbyWindow, lang: 'en' | 'si'): string {
  if (lang !== 'si') {
    if (win === 'morning') return 'Morning';
    if (win === 'afternoon') return 'Afternoon';
    if (win === 'evening') return 'Evening';
    return 'Any Time';
  }
  if (win === 'morning') return 'උදෑසන';
  if (win === 'afternoon') return 'සවස';
  if (win === 'evening') return 'රාත්‍රී';
  return 'ඕනෑම වේලාවක';
}

const DAY_LETTERS_EN = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;
const DAY_LETTERS_SI = ['ඉ', 'ස', 'අ', 'බ', 'බ්‍ර', 'සි', 'සෙ'] as const;
const CLASS_DURATION_OPTIONS: number[] = Array.from({ length: 19 }, (_, i) => 60 + i * 30);

function minToTimeInput(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function timeInputToMin(val: string, fallback: number): number {
  const [hh, mm] = val.split(':').map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return fallback;
  return hh * 60 + mm;
}

function getPresetsKey(level: EducationLevelId, streamId: AlStreamId): string {
  if (level === 'al') {
    return streamId === 'custom' ? 'al_physical_science' : `al_${streamId}`;
  }
  return level;
}

function defaultStreamLabel(level: EducationLevelId, streamId: AlStreamId, lang: 'en' | 'si' = 'en'): string {
  if (level === 'ol') return lang === 'si' ? 'අ.පො.ස. සාමාන්‍ය පෙළ' : 'G.C.E. O/L';
  if (level === 'al') {
    const found = AL_STREAMS.find((s) => s.id === streamId);
    if (lang === 'si') return `${found?.titleSi || 'අභිරුචි'} · උසස් පෙළ`;
    return `${found?.title || 'Custom'} · G.C.E. A/L`;
  }
  if (level === 'university') return lang === 'si' ? 'විශ්වවිද්‍යාල / උපාධි' : 'Undergraduate / University';
  if (level === 'phd') return lang === 'si' ? 'ආචාර්ය උපාධි හා පර්යේෂණ' : 'PhD & Research';
  return lang === 'si' ? 'පෞද්ගලික අධ්‍යයන සැලැස්ම' : 'Personal Mastery Plan';
}

function formatDaysShort(days: number[], lang: 'en' | 'si' = 'en'): string {
  if (days.length === 7) return lang === 'si' ? 'සෑම දිනකම' : 'Every day';
  if (days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d))) {
    return lang === 'si' ? 'සතියේ දින' : 'Weekdays';
  }
  if (days.length === 2 && days.includes(0) && days.includes(6)) {
    return lang === 'si' ? 'සති අන්ත' : 'Weekends';
  }
  return [...days]
    .sort((a, b) => a - b)
    .map((d) => getDayNameI18n(d, lang, true))
    .join(', ');
}

function formatHoursDuration(min: number, lang: 'en' | 'si' = 'en'): string {
  const hrs = min / 60;
  const u = lang === 'si' ? 'පැ' : 'h';
  return Number.isInteger(hrs) ? `${hrs}${u}` : `${hrs.toFixed(1)}${u}`;
}

export const AcademicSetupModal: React.FC<AcademicSetupModalProps> = ({
  initialProfile,
  initialBlueprint,
  initialSleepCutoffMin,
  initialAutosaveEnabled,
  canClose,
  hasCustomPlan,
  hasCustomSyllabus,
  onImportFiles,
  onSave,
  onClose,
}) => {
  const { lang } = useI18n();
  const isSi = lang === 'si';
  const minUnit = isSi ? 'මි' : 'm';
  const dayLetters = isSi ? DAY_LETTERS_SI : DAY_LETTERS_EN;
  const initLevel: EducationLevelId = initialProfile?.educationLevel || 'al';
  const initStream: AlStreamId = initialProfile?.streamId || 'physical_science';

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [level, setLevel] = useState<EducationLevelId>(initLevel);
  const [streamId, setStreamId] = useState<AlStreamId>(initStream);
  const [streamOrProgram, setStreamOrProgram] = useState<string>(
    initialProfile?.streamOrProgram || defaultStreamLabel(initLevel, initStream)
  );
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>(() => {
    const raw = initialProfile?.subjects;
    if (Array.isArray(raw) && raw.length > 0) {
      const normalized = raw.map((s) => (s === 'combined_maths' ? 'maths' : s));
      return normalized.length === 1 && normalized[0] === 'maths' && !initialProfile?.streamId
        ? ['maths', 'physics', 'chemistry']
        : normalized;
    }
    return ['maths', 'physics', 'chemistry'];
  });
  const [customSubjects, setCustomSubjects] = useState<CustomSubjectItem[]>(
    () => initialProfile?.customSubjects || []
  );
  const [newSubjInput, setNewSubjInput] = useState('');
  const [mathsPart, setMathsPart] = useState<MathsPartFilter>(
    initialProfile?.mathsPart || 'all'
  );
  const [sleepMin, setSleepMin] = useState<number>(
    Math.max(1260, Math.min(1680, initialSleepCutoffMin || 1380))
  );
  const [autosaveEnabled, setAutosaveEnabled] = useState<boolean>(
    initialAutosaveEnabled !== false
  );

  const [blueprint, setBlueprint] = useState<RoutineBlueprint>(() => {
    if (initialBlueprint) {
      return JSON.parse(JSON.stringify(initialBlueprint)) as RoutineBlueprint;
    }
    return createDefaultBlueprint({
      level: initLevel,
      streamId: initStream,
      subjects: initialProfile?.subjects,
      customSubjects: initialProfile?.customSubjects,
    });
  });

  // Step 2: Add Class form state
  const [clsTitle, setClsTitle] = useState('');
  const [clsSubject, setClsSubject] = useState('General');
  const [clsDays, setClsDays] = useState<number[]>([2, 4]);
  const [clsStartMin, setClsStartMin] = useState<number>(930); // 3:30 PM
  const [clsDurMin, setClsDurMin] = useState<number>(120); // 2h

  // Step 3: Add Free Time form state
  const [ftLabel, setFtLabel] = useState('');
  const [ftDays, setFtDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [ftStartMin, setFtStartMin] = useState<number>(960); // 4:00 PM
  const [ftDurMin, setFtDurMin] = useState<number>(45);

  // Step 3: Add Custom Hobby form state
  const [hbTitle, setHbTitle] = useState('');
  const [hbDays, setHbDays] = useState<number[]>([0, 3, 6]);
  const [hbDurMin, setHbDurMin] = useState<number>(45);
  const [hbWindow, setHbWindow] = useState<HobbyWindow>('evening');

  // Step 4: Add Exercise form state
  const [exName, setExName] = useState('');
  const [exRx, setExRx] = useState('3 × 10 reps');
  const [exCue, setExCue] = useState('');

  const [notice, setNotice] = useState<string | null>(null);

  const [stagedData, setStagedData] = useState<{
    fileName: string;
    dbRaw: Partial<WorklogDB>;
    summary: DataImportSummary;
  } | null>(null);
  const [stagedPlan, setStagedPlan] = useState<({
    fileName: string;
    planRaw: PlanConfig;
    summary: PlanImportSummary;
  } & PlanPortableData) | null>(null);
  const [stagedSyllabus, setStagedSyllabus] = useState<{
    fileName: string;
    syllabusRaw?: RawSyllabus;
    directUnits?: UnifiedUnit[];
    summary: SyllabusImportSummary;
  } | null>(null);
  const [importErrors, setImportErrors] = useState<{
    data?: string;
    plan?: string;
    syllabus?: string;
  }>({});
  const [applyingImport, setApplyingImport] = useState(false);

  const handleStageFile = async (
    slot: 'data' | 'plan' | 'syllabus',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportErrors((prev) => ({ ...prev, [slot]: undefined }));
    try {
      const text = await file.text();
      const parsedJson = JSON.parse(text);
      if (slot === 'data') {
        const res = parseDataImportJson(parsedJson);
        if (!res.ok) {
          setImportErrors((prev) => ({
            ...prev,
            data: isSi ? `දත්ත ගොනුව වලංගු නැත: ${res.error}` : res.error,
          }));
          return;
        }
        setStagedData({ fileName: file.name, dbRaw: res.dbRaw, summary: res.summary });
      } else if (slot === 'plan') {
        const res = parsePlanImportJson(parsedJson);
        if (!res.ok) {
          setImportErrors((prev) => ({
            ...prev,
            plan: isSi ? `සැලසුම් ගොනුව වලංගු නැත: ${res.error}` : res.error,
          }));
          return;
        }
        setStagedPlan({
          fileName: file.name,
          planRaw: res.planRaw,
          userProfile: res.userProfile,
          academicProfile: res.academicProfile,
          routineBlueprint: res.routineBlueprint,
          examCampaigns: res.examCampaigns,
          appearance: res.appearance,
          language: res.language,
          enabledTools: res.enabledTools,
          intensity: res.intensity,
          focus: res.focus,
          track: res.track,
          breakMin: res.breakMin,
          sleepCutoffMin: res.sleepCutoffMin,
          soundMuted: res.soundMuted,
          autosaveEnabled: res.autosaveEnabled,
          summary: res.summary,
        });
      } else {
        const res = parseSyllabusImportJson(parsedJson);
        if (!res.ok) {
          setImportErrors((prev) => ({
            ...prev,
            syllabus: isSi ? `විෂය නිර්දේශ ගොනුව වලංගු නැත: ${res.error}` : res.error,
          }));
          return;
        }
        setStagedSyllabus({
          fileName: file.name,
          syllabusRaw: res.syllabusRaw,
          directUnits: res.directUnits,
          summary: res.summary,
        });
      }
    } catch {
      setImportErrors((prev) => ({
        ...prev,
        [slot]: isSi
          ? 'වලංගු JSON ගොනුවක් කියවීමට නොහැකි විය.'
          : 'Unable to parse valid JSON from this file.',
      }));
    }
  };

  const handleApplyStagedImports = async (finishSetup: boolean) => {
    if (!onImportFiles || (!stagedData && !stagedPlan && !stagedSyllabus)) return;
    setApplyingImport(true);
    try {
      const bundle: SetupImportBundle = {
        ...(stagedData ? { dataRaw: stagedData.dbRaw } : {}),
        ...(stagedPlan
          ? {
              planRaw: stagedPlan.planRaw,
              userProfile: stagedPlan.userProfile,
              academicProfile: stagedPlan.academicProfile,
              routineBlueprint: stagedPlan.routineBlueprint,
              examCampaigns: stagedPlan.examCampaigns,
              appearance: stagedPlan.appearance,
              language: stagedPlan.language,
              enabledTools: stagedPlan.enabledTools,
              intensity: stagedPlan.intensity,
              focus: stagedPlan.focus,
              track: stagedPlan.track,
              breakMin: stagedPlan.breakMin,
              sleepCutoffMin: stagedPlan.sleepCutoffMin,
              soundMuted: stagedPlan.soundMuted,
              autosaveEnabled: stagedPlan.autosaveEnabled,
            }
          : {}),
        ...(stagedSyllabus
          ? {
              syllabusRaw: stagedSyllabus.syllabusRaw,
              directUnits: stagedSyllabus.directUnits,
            }
          : {}),
        markSetupCompleted: finishSetup,
      };
      await onImportFiles(bundle, finishSetup);

      if (!finishSetup) {
        const importedProf = stagedData?.dbRaw?.academicProfile || stagedPlan?.academicProfile;
        if (importedProf) {
          if (importedProf.educationLevel) setLevel(importedProf.educationLevel);
          if (importedProf.streamId) setStreamId(importedProf.streamId);
          if (importedProf.streamOrProgram) setStreamOrProgram(importedProf.streamOrProgram);
          if (Array.isArray(importedProf.subjects) && importedProf.subjects.length > 0) {
            setSelectedSubjects(importedProf.subjects);
          }
          if (Array.isArray(importedProf.customSubjects)) {
            setCustomSubjects(importedProf.customSubjects);
          }
          if (importedProf.mathsPart) setMathsPart(importedProf.mathsPart);
        }
        const importedSleep =
          typeof stagedData?.dbRaw?.sleepCutoffMin === 'number'
            ? stagedData.dbRaw.sleepCutoffMin
            : stagedPlan?.sleepCutoffMin;
        if (typeof importedSleep === 'number') {
          setSleepMin(importedSleep);
        }
        const importedAutosave =
          typeof stagedData?.dbRaw?.autosaveEnabled === 'boolean'
            ? stagedData.dbRaw.autosaveEnabled
            : stagedPlan?.autosaveEnabled;
        if (typeof importedAutosave === 'boolean') {
          setAutosaveEnabled(importedAutosave);
        }
        const importedBp = stagedData?.dbRaw?.routineBlueprint || stagedPlan?.routineBlueprint;
        if (importedBp) {
          setBlueprint(JSON.parse(JSON.stringify(importedBp)) as RoutineBlueprint);
        }
        setStagedData(null);
        setStagedPlan(null);
        setStagedSyllabus(null);
        setNotice(
          isSi
            ? 'තෝරාගත් ගොනු සාර්ථකව ආයාත කළා. පහත සැකසුම් පරීක්ෂා කර ඉදිරියට යන්න.'
            : 'Imported files into workspace. Review your track settings below or continue to Step 2.'
        );
      }
    } finally {
      setApplyingImport(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && canClose) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canClose, onClose]);

  const trackPresets = useMemo(
    () => SUBJECT_PRESETS_BY_TRACK[getPresetsKey(level, streamId)] || SUBJECT_PRESETS_BY_TRACK.custom,
    [level, streamId]
  );

  const allSubjectChoices = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ id: string; name: string; isCustom: boolean }> = [];
    for (const p of trackPresets) {
      if (!seen.has(p.id)) {
        seen.add(p.id);
        list.push({ id: p.id, name: p.name, isCustom: false });
      }
    }
    for (const c of customSubjects) {
      if (!seen.has(c.id)) {
        seen.add(c.id);
        list.push({ id: c.id, name: c.name, isCustom: true });
      }
    }
    for (const s of selectedSubjects) {
      if (!seen.has(s)) {
        seen.add(s);
        list.push({ id: s, name: s, isCustom: true });
      }
    }
    return list;
  }, [trackPresets, customSubjects, selectedSubjects]);

  const handleSelectLevel = (nextLevel: EducationLevelId) => {
    setNotice(null);
    setLevel(nextLevel);
    const nextStream: AlStreamId = nextLevel === 'al' ? streamId : 'custom';
    const nextPresets = SUBJECT_PRESETS_BY_TRACK[getPresetsKey(nextLevel, nextStream)] || SUBJECT_PRESETS_BY_TRACK.custom;
    setSelectedSubjects(nextPresets.slice(0, 3).map((x) => x.id));
    setStreamOrProgram(defaultStreamLabel(nextLevel, nextStream));
    const defaults = createDefaultBlueprint({ level: nextLevel, streamId: nextStream });
    setBlueprint((prev) => ({
      ...prev,
      goalTitle: defaults.goalTitle,
      paperGoal: defaults.paperGoal,
      hasSchool: nextLevel === 'ol' || nextLevel === 'al',
      schoolLabel: defaults.schoolLabel,
      wakeUpClassMin: defaults.wakeUpClassMin,
    }));
  };

  const handleSelectAlStream = (nextStream: AlStreamId) => {
    setNotice(null);
    setStreamId(nextStream);
    const nextPresets =
      SUBJECT_PRESETS_BY_TRACK[getPresetsKey('al', nextStream)] ||
      SUBJECT_PRESETS_BY_TRACK.al_physical_science;
    setSelectedSubjects(nextPresets.slice(0, 3).map((x) => x.id));
    setStreamOrProgram(defaultStreamLabel('al', nextStream));
  };

  const toggleSubject = (id: string) => {
    setNotice(null);
    setSelectedSubjects((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) {
          setNotice(
            isSi
              ? 'අවම වශයෙන් එක් සක්‍රීය විෂයයක් හෝ ඉලක්ක මාතෘකාවක් තබා ගන්න.'
              : 'Keep at least one active subject or goal topic.'
          );
          return prev;
        }
        return prev.filter((x) => x !== id);
      }
      return [...prev, id];
    });
  };

  const handleAddCustomSubject = () => {
    const clean = newSubjInput.trim();
    if (!clean) return;
    setNotice(null);
    const existing = allSubjectChoices.find(
      (c) => c.id.toLowerCase() === clean.toLowerCase() || c.name.toLowerCase() === clean.toLowerCase()
    );
    if (existing) {
      if (!selectedSubjects.includes(existing.id)) {
        setSelectedSubjects((prev) => [...prev, existing.id]);
      }
    } else {
      const id = clean;
      setCustomSubjects((prev) => [...prev, { id, name: clean }]);
      setSelectedSubjects((prev) => [...prev, id]);
    }
    setNewSubjInput('');
  };

  const toggleDayInList = (days: number[], dow: number): number[] => {
    if (days.includes(dow)) {
      return days.length > 1 ? days.filter((d) => d !== dow) : days;
    }
    return [...days, dow].sort((a, b) => a - b);
  };

  const handleAddClass = () => {
    const subjName = clsSubject !== 'General' ? getSubjectLabelI18n(clsSubject, lang, clsSubject) : '';
    const cleanTitle =
      clsTitle.trim() ||
      (subjName
        ? isSi ? `${subjName} පන්තිය` : `${subjName} Class`
        : isSi ? 'අධ්‍යයන පන්තිය' : 'Study Class');
    const item: RecurringClassSlot = {
      id: `cls_${Date.now().toString(36)}`,
      title: cleanTitle,
      subject: clsSubject,
      days: clsDays.length > 0 ? clsDays : [1],
      startMin: clsStartMin,
      durationMin: clsDurMin,
    };
    setBlueprint((prev) => ({
      ...prev,
      recurringClasses: [...prev.recurringClasses, item],
    }));
    setClsTitle('');
  };

  const handleAddFreeTime = (preset?: { label: string; days: number[]; startMin: number; durationMin: number }) => {
    const item: FreeTimeSlot = {
      id: `ft_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      label: preset?.label || ftLabel.trim() || (isSi ? 'නිදහස් කාලය හා විවේකය' : 'Free Time & Unwind'),
      days: preset?.days || (ftDays.length > 0 ? ftDays : [0, 1, 2, 3, 4, 5, 6]),
      startMin: preset?.startMin ?? ftStartMin,
      durationMin: preset?.durationMin ?? ftDurMin,
    };
    setBlueprint((prev) => ({
      ...prev,
      freeTimes: [...prev.freeTimes, item],
    }));
    if (!preset) setFtLabel('');
  };

  const toggleHobbyPreset = (preset: { title: string; durationMin: number; preferredWindow: HobbyWindow }) => {
    const exists = blueprint.hobbies.some(
      (h) => h.title.toLowerCase() === preset.title.toLowerCase()
    );
    if (exists) {
      setBlueprint((prev) => ({
        ...prev,
        hobbies: prev.hobbies.filter((h) => h.title.toLowerCase() !== preset.title.toLowerCase()),
      }));
    } else {
      const item: HobbySlot = {
        id: `hb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        title: preset.title,
        days: [0, 3, 6],
        durationMin: preset.durationMin,
        preferredWindow: preset.preferredWindow,
      };
      setBlueprint((prev) => ({
        ...prev,
        hobbies: [...prev.hobbies, item],
      }));
    }
  };

  const handleAddHobby = () => {
    const clean = hbTitle.trim();
    if (!clean) return;
    const item: HobbySlot = {
      id: `hb_${Date.now().toString(36)}`,
      title: clean,
      days: hbDays.length > 0 ? hbDays : [0, 6],
      durationMin: hbDurMin,
      preferredWindow: hbWindow,
    };
    setBlueprint((prev) => ({
      ...prev,
      hobbies: [...prev.hobbies, item],
    }));
    setHbTitle('');
  };

  const handleSelectTrainingStyle = (style: BodyTrainingStyle) => {
    const preset = TRAINING_PRESETS[style];
    setBlueprint((prev) => ({
      ...prev,
      bodyTraining: {
        enabled: style !== 'none',
        style,
        title: preset.defaultTitle,
        days: [...preset.defaultDays],
        durationMin: preset.defaultDurationMin,
        preferredStartMin: preset.defaultStartMin,
        exercises: preset.exercises.map((e) => ({ ...e })),
      },
    }));
  };

  const handleUpdateExercise = (idx: number, patch: Partial<VTaperExercise>) => {
    setBlueprint((prev) => ({
      ...prev,
      bodyTraining: {
        ...prev.bodyTraining,
        exercises: prev.bodyTraining.exercises.map((ex, i) =>
          i === idx ? { ...ex, ...patch } : ex
        ),
      },
    }));
  };

  const handleAddExercise = () => {
    const clean = exName.trim();
    if (!clean) return;
    setBlueprint((prev) => ({
      ...prev,
      bodyTraining: {
        ...prev.bodyTraining,
        exercises: [
          ...prev.bodyTraining.exercises,
          {
            name: clean,
            prescription: exRx.trim() || '3 × 10',
            cue: exCue.trim() || (isSi ? 'පාලිත වේගයෙන්' : 'Controlled tempo'),
          },
        ],
      },
    }));
    setExName('');
    setExCue('');
  };

  const handleComplete = () => {
    const finalSubjects = selectedSubjects.length > 0 ? selectedSubjects : ['Deep Work'];
    const mergedCustom = [...customSubjects];
    for (const s of finalSubjects) {
      if (
        s !== 'maths' &&
        s !== 'physics' &&
        s !== 'chemistry' &&
        s !== 'ict' &&
        !mergedCustom.some((c) => c.id === s)
      ) {
        mergedCustom.push({ id: s, name: s });
      }
    }

    onSave(
      {
        setupCompleted: true,
        educationLevel: level,
        streamId: level === 'al' ? streamId : undefined,
        streamOrProgram: streamOrProgram.trim() || defaultStreamLabel(level, streamId, lang),
        mathsPart: level === 'al' && finalSubjects.includes('maths') ? mathsPart : 'all',
        subjects: finalSubjects,
        customSubjects: mergedCustom.length > 0 ? mergedCustom : undefined,
        updatedAt: Date.now(),
      },
      sleepMin,
      blueprint,
      autosaveEnabled
    );
  };

  const isSchoolLevel = level === 'ol' || level === 'al';
  const stepMeta: Array<{ num: 1 | 2 | 3 | 4; label: string }> = [
    { num: 1, label: isSi ? 'විෂය ධාරාව හා විෂයයන්' : 'Track & Subjects' },
    {
      num: 2,
      label: isSi
        ? isSchoolLevel ? 'පාසල හා පන්ති' : 'සතිපතා පන්ති'
        : isSchoolLevel ? 'School & Classes' : 'Weekly Classes',
    },
    { num: 3, label: isSi ? 'නිදහස් කාලය හා විනෝදාංශ' : 'Free Time & Hobbies' },
    { num: 4, label: isSi ? 'පුහුණුව හා සාරාංශය' : 'Body & Auto-Adapt' },
  ];

  const stepHeading =
    step === 1
      ? isSi ? 'ඔබේ අධ්‍යයන ධාරාව, විෂයයන් සහ දෛනික කාල රාමුව සකසන්න' : 'Design Your Study Track, Subjects & Daily Window'
      : step === 2
        ? isSchoolLevel
          ? isSi ? 'පාසල් වේලාවන් සහ සතිපතා පන්ති' : 'School Hours & Recurring Weekly Classes'
          : isSi ? 'දේශන, විද්‍යාගාර හා සතිපතා පන්ති' : 'Lectures, Labs & Recurring Weekly Classes'
        : step === 3
          ? isSi ? 'සුරැකි නිදහස් වේලාවන් හා විනෝදාංශ' : 'Protected Free Times & Personal Hobbies'
          : isSi ? 'ශරීර පුහුණුව, ස්වයං-අනුගත හා සැලසුම් සාරාංශය' : 'Body Training, Auto-Adapt & Plan Summary';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={isSi ? 'පෞද්ගලික කාලසටහන් හා සැලසුම් නිර්මාපකය' : 'Personal Routine & Plan Designer'}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="glass-overlay flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl shadow-2xl"
      >
        {/* Header */}
        <div className="border-b border-slate-200/60 px-6 py-4 dark:border-white/10">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="accent-text flex items-center gap-2 text-xs font-semibold">
                <GraduationCap className="h-4 w-4" />
                <span>
                  {isSi
                    ? `පෞද්ගලික දිනචරියා හා සැලසුම් නිර්මාපකය · පියවර ${step} / 4`
                    : `Personal Routine & Study Plan Designer · Step ${step} of 4`}
                </span>
              </div>
              <h2 className="font-display mt-1 text-lg font-bold text-slate-900 dark:text-white">
                {stepHeading}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {isSi
                  ? 'ඔබේ ජීවන රටාවට ගැළපෙන පරිදි පාසල්/පන්ති වේලා, නිදහස් කාලය, විනෝදාංශ, ව්‍යායාම හා ස්වයං-අනුගත වේගය සකසන්න.'
                  : 'Tailor school/class anchors, free time, hobbies, workouts, and auto-adaptive pacing to fit your life.'}
              </p>
            </div>
            {canClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label={isSi ? 'සැකසුම වසන්න' : 'Close setup'}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/50 dark:text-slate-400 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Clickable 4-Step Tabs */}
          <div className="mt-3 grid grid-cols-4 gap-1.5">
            {stepMeta.map((s) => (
              <button
                key={s.num}
                type="button"
                onClick={() => setStep(s.num)}
                className={`rounded-lg px-2 py-1.5 text-left text-[11px] font-medium transition-colors whitespace-nowrap truncate ${
                  step === s.num
                    ? 'accent-btn'
                    : s.num < step
                      ? 'glass-subtle text-emerald-600 dark:text-emerald-400'
                      : 'glass-subtle text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <span className="font-mono mr-1.5">{s.num}.</span>
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {notice && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
              <span>{notice}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="font-semibold underline shrink-0"
              >
                {isSi ? 'ඉවත් කරන්න' : 'Dismiss'}
              </button>
            </div>
          )}

          {/* STEP 1: OPTIONAL IMPORTS + TRACK, SUBJECTS, GOAL & WAKE/SLEEP WINDOW */}
          {step === 1 && (
            <div className="space-y-5">
              {onImportFiles && (
                <div className="glass-subtle rounded-2xl border border-slate-300/60 p-4 dark:border-white/15">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                        <Upload className="accent-text h-3.5 w-3.5" />
                        <span>
                          {isSi
                            ? 'පවතින ගොනු ආයාත කරන්න (විකල්ප · වෙන වෙනම ගොනු)'
                            : 'Import Existing Files (Optional · Separate Files)'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {isSi
                          ? 'දත්ත, සැලසුම හෝ විෂය නිර්දේශය සඳහා වෙන වෙනම JSON ගොනු ඇත්නම් මෙහි ආයාත කරන්න; නැතහොත් පහතින් අලුතින් සකසන්න.'
                          : 'Upload any combination of Workspace Data, Plan/Schedule, and Syllabus JSON files, or configure a fresh setup below.'}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {/* 1. Data JSON */}
                    <div className="glass-panel flex flex-col justify-between rounded-xl p-3">
                      <div>
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                            <Database className="accent-text h-3.5 w-3.5 shrink-0" />
                            {isSi ? 'දත්ත ගොනුව' : 'Data JSON'}
                          </span>
                          {stagedData && (
                            <button
                              type="button"
                              onClick={() => setStagedData(null)}
                              className="text-[11px] text-rose-500 hover:underline"
                            >
                              {isSi ? 'ඉවත් කරන්න' : 'Clear'}
                            </button>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          {isSi
                            ? 'ලකුණු, දෛනික සටහන් හා උපස්ථ (db.json)'
                            : 'Logs, unit marks, classes & profile (db.json)'}
                        </p>
                      </div>
                      <div className="mt-2.5 space-y-1.5">
                        {stagedData && (
                          <div className="flex items-start gap-1.5 rounded-lg bg-emerald-500/10 px-2 py-1.5 text-[11px] text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <div className="min-w-0">
                              <div className="truncate font-mono font-semibold">{stagedData.fileName}</div>
                              <div className="text-[10px] opacity-85">
                                {isSi
                                  ? `දින ${stagedData.summary.daysCount} · ලකුණු ${stagedData.summary.marksCount}`
                                  : `${stagedData.summary.daysCount} days · ${stagedData.summary.marksCount} units`}
                              </div>
                            </div>
                          </div>
                        )}
                        {importErrors.data && (
                          <div className="flex items-start gap-1 rounded-lg bg-rose-500/10 px-2 py-1 text-[10px] text-rose-600 dark:text-rose-300">
                            <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                            <span>{importErrors.data}</span>
                          </div>
                        )}
                        <label className="glass-subtle flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 hover:brightness-110 dark:text-slate-100">
                          <Upload className="h-3 w-3" />
                          <span>
                            {stagedData
                              ? isSi ? 'වෙනස් කරන්න' : 'Replace File'
                              : isSi ? 'දත්ත තෝරන්න' : 'Choose Data JSON'}
                          </span>
                          <input
                            type="file"
                            accept="application/json,.json"
                            onChange={(e) => void handleStageFile('data', e)}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>

                    {/* 2. Plan / Schedule JSON */}
                    <div className="glass-panel flex flex-col justify-between rounded-xl p-3">
                      <div>
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                            <CalendarClock className="accent-text h-3.5 w-3.5 shrink-0" />
                            {isSi ? 'සැලසුම් ගොනුව' : 'Plan / Schedule JSON'}
                          </span>
                          {stagedPlan ? (
                            <button
                              type="button"
                              onClick={() => setStagedPlan(null)}
                              className="text-[11px] text-rose-500 hover:underline"
                            >
                              {isSi ? 'ඉවත් කරන්න' : 'Clear'}
                            </button>
                          ) : hasCustomPlan ? (
                            <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                              {isSi ? 'පූරිතයි' : 'Loaded'}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          {isSi
                            ? 'සතිපතා කාලසටහන, නීති හා ඉලක්ක (plan.json)'
                            : 'Weekly templates, rules & targets (plan.json)'}
                        </p>
                      </div>
                      <div className="mt-2.5 space-y-1.5">
                        {stagedPlan && (
                          <div className="flex items-start gap-1.5 rounded-lg bg-emerald-500/10 px-2 py-1.5 text-[11px] text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <div className="min-w-0">
                              <div className="truncate font-mono font-semibold">{stagedPlan.fileName}</div>
                              <div className="text-[10px] opacity-85">
                                {isSi
                                  ? `ඒකක ${stagedPlan.summary.unitsCount} · සැසි ${stagedPlan.summary.homeSlots}`
                                  : `${stagedPlan.summary.unitsCount} units · ${stagedPlan.summary.homeSlots} home slots`}
                              </div>
                            </div>
                          </div>
                        )}
                        {importErrors.plan && (
                          <div className="flex items-start gap-1 rounded-lg bg-rose-500/10 px-2 py-1 text-[10px] text-rose-600 dark:text-rose-300">
                            <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                            <span>{importErrors.plan}</span>
                          </div>
                        )}
                        <label className="glass-subtle flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 hover:brightness-110 dark:text-slate-100">
                          <Upload className="h-3 w-3" />
                          <span>
                            {stagedPlan
                              ? isSi ? 'වෙනස් කරන්න' : 'Replace File'
                              : isSi ? 'සැලසුම තෝරන්න' : 'Choose Plan JSON'}
                          </span>
                          <input
                            type="file"
                            accept="application/json,.json"
                            onChange={(e) => void handleStageFile('plan', e)}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>

                    {/* 3. Syllabus JSON */}
                    <div className="glass-panel flex flex-col justify-between rounded-xl p-3">
                      <div>
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                            <FileJson className="accent-text h-3.5 w-3.5 shrink-0" />
                            {isSi ? 'විෂය නිර්දේශය' : 'Syllabus JSON'}
                          </span>
                          {stagedSyllabus ? (
                            <button
                              type="button"
                              onClick={() => setStagedSyllabus(null)}
                              className="text-[11px] text-rose-500 hover:underline"
                            >
                              {isSi ? 'ඉවත් කරන්න' : 'Clear'}
                            </button>
                          ) : hasCustomSyllabus ? (
                            <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                              {isSi ? 'පූරිතයි' : 'Loaded'}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          {isSi
                            ? 'විෂය ඒකක හා පාඩම් විස්තර (syllabus.json)'
                            : 'Subject units, lessons & topics (syllabus.json)'}
                        </p>
                      </div>
                      <div className="mt-2.5 space-y-1.5">
                        {stagedSyllabus && (
                          <div className="flex items-start gap-1.5 rounded-lg bg-emerald-500/10 px-2 py-1.5 text-[11px] text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <div className="min-w-0">
                              <div className="truncate font-mono font-semibold">{stagedSyllabus.fileName}</div>
                              <div className="text-[10px] opacity-85">
                                {isSi
                                  ? `ඒකක ${stagedSyllabus.summary.unitCount} · පාඩම් ${stagedSyllabus.summary.lessonCount}`
                                  : `${stagedSyllabus.summary.unitCount} units · ${stagedSyllabus.summary.lessonCount} lessons`}
                              </div>
                            </div>
                          </div>
                        )}
                        {importErrors.syllabus && (
                          <div className="flex items-start gap-1 rounded-lg bg-rose-500/10 px-2 py-1 text-[10px] text-rose-600 dark:text-rose-300">
                            <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                            <span>{importErrors.syllabus}</span>
                          </div>
                        )}
                        <label className="glass-subtle flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 hover:brightness-110 dark:text-slate-100">
                          <Upload className="h-3 w-3" />
                          <span>
                            {stagedSyllabus
                              ? isSi ? 'වෙනස් කරන්න' : 'Replace File'
                              : isSi ? 'නිර්දේශය තෝරන්න' : 'Choose Syllabus JSON'}
                          </span>
                          <input
                            type="file"
                            accept="application/json,.json"
                            onChange={(e) => void handleStageFile('syllabus', e)}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>
                  </div>

                  {(stagedData || stagedPlan || stagedSyllabus) && (
                    <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200/60 pt-3 dark:border-white/10">
                      <button
                        type="button"
                        disabled={applyingImport}
                        onClick={() => void handleApplyStagedImports(false)}
                        className="glass-panel rounded-lg px-3 py-1.5 text-xs font-medium text-slate-700 hover:brightness-110 disabled:opacity-50 dark:text-slate-200 whitespace-nowrap"
                      >
                        {isSi ? 'සැකසුම් පියවර වෙත පූරණය කරන්න' : 'Load into Setup Steps'}
                      </button>
                      <button
                        type="button"
                        disabled={applyingImport}
                        onClick={() => void handleApplyStagedImports(true)}
                        className="accent-btn inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                      >
                        <Check className="h-3.5 w-3.5" />
                        {isSi ? 'ආයාත කර වැඩබිම අරඹන්න' : 'Apply & Open Workspace'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div>
                <div className="mb-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {isSi ? '1. අධ්‍යාපන මට්ටම හෝ අධ්‍යයන ධාරාව' : '1. Education Level or Learning Track'}
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {LEVELS.map((item) => {
                    const active = item.id === level;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectLevel(item.id)}
                        className={`flex flex-col justify-between rounded-xl border p-3 text-left transition-all ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] shadow-sm'
                            : 'glass-subtle hover:brightness-110'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 dark:text-white">
                            {isSi ? item.titleSi : item.title}
                          </span>
                          <span className="font-mono text-[10px] accent-text font-semibold shrink-0">
                            {isSi ? item.tagSi : item.tag}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                          {isSi ? item.subtitleSi : item.subtitle}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {level === 'al' && (
                <div>
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <Layers className="accent-text h-3.5 w-3.5" />
                    <span>{isSi ? 'අ.පො.ස. උසස් පෙළ විෂය ධාරාව' : 'G.C.E. A/L Subject Stream'}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {AL_STREAMS.map((st) => {
                      const active = st.id === streamId;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => handleSelectAlStream(st.id)}
                          className={`rounded-xl border p-2.5 text-left transition-all ${
                            active
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] shadow-sm'
                              : 'glass-subtle hover:brightness-110'
                          }`}
                        >
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            {isSi ? st.titleSi : st.title}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {isSi ? st.subtitleSi : st.subtitle}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {(level !== 'al' || streamId === 'custom') && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {isSi ? 'පාඨමාලාව / ප්‍රධාන විෂය / සැලසුම් නාමය' : 'Program / Major / Plan Name'}
                    <input
                      type="text"
                      value={streamOrProgram}
                      onChange={(e) => setStreamOrProgram(e.target.value)}
                      placeholder={isSi ? 'උදා: පරිගණක විද්‍යා උපාධිය / 11 ශ්‍රේණිය සා.පෙළ' : 'e.g. Computer Science BSc / Grade 11 O/L / Full-Stack Prep'}
                      className="mt-1 w-full rounded-lg border border-slate-300/70 bg-white/80 px-3 py-2 text-xs text-slate-900 focus:border-[var(--accent-primary)] focus:outline-none dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {isSi ? 'ඉලක්ක විභාගය හෝ කඩඉම් නාමය' : 'Target Milestone / Exam Name'}
                    <input
                      type="text"
                      value={blueprint.goalTitle}
                      onChange={(e) =>
                        setBlueprint((prev) => ({ ...prev, goalTitle: e.target.value }))
                      }
                      placeholder={isSi ? 'උදා: සමාසික අවසාන විභාගය' : 'e.g. Semester Finals / Qualifying Exam'}
                      className="mt-1 w-full rounded-lg border border-slate-300/70 bg-white/80 px-3 py-2 text-xs text-slate-900 focus:border-[var(--accent-primary)] focus:outline-none dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                    />
                  </label>
                </div>
              )}

              {/* Subjects Picker + Custom Subject Adder */}
              <div>
                <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <span className="flex items-center gap-1.5">
                    <BookOpen className="accent-text h-3.5 w-3.5" />
                    {isSi ? 'සක්‍රීය විෂයයන් හා අවධාන මාතෘකා' : 'Active Subjects & Focus Topics'}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    {isSi ? `සක්‍රීය ${selectedSubjects.length}` : `${selectedSubjects.length} active`}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {allSubjectChoices.map((sub) => {
                    const checked = selectedSubjects.includes(sub.id);
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => toggleSubject(sub.id)}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-all ${
                          checked
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                            : 'glass-subtle opacity-75 hover:opacity-100'
                        }`}
                      >
                        <div className="min-w-0 truncate text-xs font-semibold text-slate-900 dark:text-white">
                          {getSubjectLabelI18n(sub.id, lang, sub.name)}
                        </div>
                        {checked ? (
                          <CheckSquare className="accent-text h-4 w-4 shrink-0" />
                        ) : (
                          <Square className="h-4 w-4 shrink-0 text-slate-400" />
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-2.5 flex items-center gap-2">
                  <input
                    type="text"
                    value={newSubjInput}
                    onChange={(e) => setNewSubjInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomSubject();
                      }
                    }}
                    placeholder={
                      isSi
                        ? 'අභිරුචි විෂයයක් හෝ ඒකකයක් එක් කරන්න (උදා: කාබනික රසායනය, තොරතුරු තාක්ෂණය)...'
                        : 'Add custom subject or module (e.g. Organic Chemistry, Data Structures, French)...'
                    }
                    className="min-w-0 flex-1 rounded-lg border border-slate-300/70 bg-white/80 px-3 py-2 text-xs text-slate-900 focus:border-[var(--accent-primary)] focus:outline-none dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomSubject}
                    className="glass-subtle inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-semibold text-slate-800 hover:brightness-110 dark:text-slate-100 whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {isSi ? 'විෂයයක් එක් කරන්න' : 'Add Subject'}
                  </button>
                </div>
              </div>

              {/* Maths scope when A/L Maths is selected */}
              {level === 'al' && selectedSubjects.includes('maths') && (
                <div>
                  <div className="mb-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {isSi ? 'සංයුක්ත ගණිත අවධානය' : 'Combined Mathematics Focus'}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ['all', isSi ? 'ශුද්ධ + ව්‍යවහාරික' : 'Pure + Applied'],
                        ['pure', isSi ? 'ශුද්ධ ගණිතය පමණි' : 'Pure Maths Only'],
                        ['applied', isSi ? 'ව්‍යවහාරික ගණිතය පමණි' : 'Applied Maths Only'],
                      ] as Array<[MathsPartFilter, string]>
                    ).map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setMathsPart(val)}
                        className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                          mathsPart === val
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-slate-900 dark:text-white'
                            : 'glass-subtle text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Exam Sitting Year, Target Date & Past-Paper Range */}
              {(() => {
                const todayKey = getTodayKey();
                const upcoming = getUpcomingDefaultSitting(todayKey);
                const curYear = Number(todayKey.slice(0, 4)) || new Date().getFullYear();
                const selectedExamYear =
                  blueprint.examYear ||
                  Number(blueprint.targetExamDate?.slice(0, 4)) ||
                  upcoming.examYear;
                const sittingYears = Array.from(
                  new Set([
                    selectedExamYear,
                    ...Array.from({ length: 6 }, (_, i) => curYear + i),
                  ])
                ).sort((a, b) => a - b);
                const paperYearsAll = Array.from(
                  { length: Math.max(curYear, 2026) - 1970 + 1 },
                  (_, i) => Math.max(curYear, 2026) - i
                );
                const pStart = blueprint.paperYearStart ?? 2015;
                const pEnd = blueprint.paperYearEnd ?? 2026;

                return (
                  <>
                    <div className="glass-subtle grid grid-cols-1 gap-3 rounded-xl p-3.5 sm:grid-cols-4">
                      <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        <div className="mb-1">
                          {level === 'ol' || level === 'al'
                            ? isSi ? 'විභාග වර්ෂය' : 'Exam Sitting Year'
                            : isSi ? 'ඉලක්ක වර්ෂය' : 'Target Year'}
                        </div>
                        <AppSelect
                          value={String(selectedExamYear)}
                          onValueChange={(val) => {
                            const yr = Number(val);
                            const nextDate = getDefaultExamDateForYear(yr);
                            setBlueprint((prev) => ({
                              ...prev,
                              examYear: yr,
                              targetExamDate: nextDate,
                              goalTitle:
                                level === 'al' && /^G\.C\.E\. A\/L(\s+\d{4})?\s+Target$/i.test(prev.goalTitle)
                                  ? `G.C.E. A/L ${yr} Target`
                                  : prev.goalTitle,
                            }));
                          }}
                          ariaLabel={level === 'ol' || level === 'al' ? 'Exam Sitting Year' : 'Target Year'}
                          className="w-full font-mono"
                          options={sittingYears.map((yr) => ({
                            value: String(yr),
                            label: `${yr}${
                              level === 'al'
                                ? isSi ? ' උ.පෙළ' : ' A/L'
                                : level === 'ol'
                                  ? isSi ? ' සා.පෙළ' : ' O/L'
                                  : ''
                            }`,
                          }))}
                        />
                      </div>
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {isSi ? 'නිශ්චිත ඉලක්ක දිනය' : 'Exact Target Date'}
                        <input
                          type="date"
                          value={blueprint.targetExamDate}
                          onChange={(e) => {
                            const val = e.target.value;
                            const yrFromDate = Number(val.slice(0, 4));
                            setBlueprint((prev) => ({
                              ...prev,
                              targetExamDate: val,
                              examYear:
                                Number.isFinite(yrFromDate) && yrFromDate >= 2024
                                  ? yrFromDate
                                  : prev.examYear,
                            }));
                          }}
                          className="mt-1 w-full rounded-lg border border-slate-300/70 bg-white/80 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                        />
                      </label>
                      <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        <div className="mb-1">
                          {isSi ? 'ප්‍රශ්න පත්‍ර ආරම්භක වර්ෂය' : 'Past Papers From'}
                        </div>
                        <AppSelect
                          value={String(pStart)}
                          onValueChange={(val) => {
                            const nextStart = Number(val);
                            setBlueprint((prev) => ({
                              ...prev,
                              paperYearStart: nextStart,
                              paperYearEnd: Math.max(nextStart, prev.paperYearEnd ?? 2026),
                            }));
                          }}
                          ariaLabel={isSi ? 'ප්‍රශ්න පත්‍ර ආරම්භක වර්ෂය' : 'Past Papers From'}
                          className="w-full font-mono"
                          options={paperYearsAll.map((yr) => ({
                            value: String(yr),
                            label: String(yr),
                          }))}
                        />
                      </div>
                      <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        <div className="mb-1">
                          {isSi ? 'ප්‍රශ්න පත්‍ර අවසන් වර්ෂය' : 'Past Papers To'}
                        </div>
                        <AppSelect
                          value={String(pEnd)}
                          onValueChange={(val) => {
                            const nextEnd = Number(val);
                            setBlueprint((prev) => ({
                              ...prev,
                              paperYearEnd: nextEnd,
                              paperYearStart: Math.min(nextEnd, prev.paperYearStart ?? 2015),
                            }));
                          }}
                          ariaLabel={isSi ? 'ප්‍රශ්න පත්‍ර අවසන් වර්ෂය' : 'Past Papers To'}
                          className="w-full font-mono"
                          options={paperYearsAll.map((yr) => ({
                            value: String(yr),
                            label: String(yr),
                          }))}
                        />
                      </div>
                    </div>

                    {/* Pacing & Wake Window */}
                    <div className="glass-subtle grid grid-cols-1 gap-3 rounded-xl p-3.5 sm:grid-cols-3">
                      <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        <div className="mb-1">
                          {isSi ? 'අධ්‍යයන සැසි දිග' : 'Study Block Length'}
                        </div>
                        <AppSelect
                          value={String(blueprint.studyBlockMin)}
                          onValueChange={(val) =>
                            setBlueprint((prev) => ({
                              ...prev,
                              studyBlockMin: Number(val) as 45 | 60 | 90,
                            }))
                          }
                          ariaLabel={isSi ? 'අධ්‍යයන සැසි දිග' : 'Study Block Length'}
                          className="w-full font-mono"
                          options={[
                            { value: '45', label: isSi ? 'මිනිත්තු 45 සැසි' : '45 min blocks' },
                            { value: '60', label: isSi ? 'මිනිත්තු 60 සැසි' : '60 min blocks' },
                            { value: '90', label: isSi ? 'මිනිත්තු 90 සැසි' : '90 min blocks' },
                          ]}
                        />
                      </div>
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {isSi ? 'අවදි වීම (පන්ති/පාසල් දින)' : 'Wake (Class/School)'}
                        <input
                          type="time"
                          value={minToTimeInput(blueprint.wakeUpClassMin)}
                          onChange={(e) =>
                            setBlueprint((prev) => ({
                              ...prev,
                              wakeUpClassMin: timeInputToMin(e.target.value, 360),
                            }))
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300/70 bg-white/80 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                        />
                      </label>
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {isSi ? 'අවදි වීම (නිවසේ දින)' : 'Wake (Home Day)'}
                        <input
                          type="time"
                          value={minToTimeInput(blueprint.wakeUpHomeMin)}
                          onChange={(e) =>
                            setBlueprint((prev) => ({
                              ...prev,
                              wakeUpHomeMin: timeInputToMin(e.target.value, 420),
                            }))
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300/70 bg-white/80 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                        />
                      </label>
                    </div>
                  </>
                );
              })()}

              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <span>{isSi ? 'නින්දට යන ඉලක්ක සීමාව' : 'Sleep Cutoff Target'}</span>
                  <span className="accent-text font-mono tabular-nums">
                    {formatMin12(sleepMin, lang)}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8">
                  {SLEEP_OPTION_MINS.map((min) => (
                    <button
                      key={min}
                      type="button"
                      onClick={() => setSleepMin(min)}
                      className={`rounded-lg border py-1.5 font-mono text-[11px] font-semibold tabular-nums transition-colors ${
                        sleepMin === min
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
                          : 'glass-subtle text-slate-700 hover:brightness-110 dark:text-slate-200'
                      }`}
                    >
                      {formatMin12(min, lang)}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick Autosave Choice in Step 1 */}
              <div className="glass-subtle flex flex-wrap items-center justify-between gap-3 rounded-xl p-3.5">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    {isSi ? 'ස්වයංක්‍රීය සුරැකීම (Autosave)' : 'Automatic Saving (Autosave)'}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {autosaveEnabled
                      ? isSi
                        ? 'සියලු වෙනස්කම් ස්වයංක්‍රීයව data/ හා බ්‍රව්සරයේ සුරැකේ.'
                        : 'Changes save automatically as you study and edit.'
                      : isSi
                        ? 'අතින් සුරකින තෙක් හෝ නිර්යාත කරන තෙක් තාවකාලිකව මතකයේ පමණක් තබයි.'
                        : 'Session-only in memory — nothing is saved until you click Save or Export.'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setAutosaveEnabled(true)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                      autosaveEnabled
                        ? 'accent-btn'
                        : 'glass-panel text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {isSi ? 'ස්වයං-සුරැකුම සක්‍රීය' : 'Autosave On'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAutosaveEnabled(false)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                      !autosaveEnabled
                        ? 'accent-btn'
                        : 'glass-panel text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {isSi ? 'අතින් පමණයි' : 'Manual Only'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: SCHOOL HOURS & RECURRING WEEKLY CLASSES */}
          {step === 2 && (
            <div className="space-y-5">
              {/* School Schedule */}
              <div className="glass-subtle space-y-3 rounded-xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                      <CalendarClock className="accent-text h-4 w-4" />
                      <span>
                        {isSchoolLevel
                          ? isSi ? 'පාසල් පැමිණීම හා වේලාවන්' : 'School Attendance & Hours'
                          : isSi ? 'දිවා පාසල් / විශ්වවිද්‍යාල කාලය (විකල්ප)' : 'Daytime School / Campus Block (Optional)'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {isSchoolLevel
                        ? isSi
                          ? 'පාසල් දිනවල ස්ථාවර පාසල් කාලසටහන තබා අධ්‍යයන හා ව්‍යායාම ඒ අවට ස්වයංක්‍රීයව සකසයි.'
                          : 'Anchors your fixed school timetable on school days so study and workouts auto-pack around it.'
                        : isSi
                          ? 'සතියේ දිනවල ස්ථාවර දේශන හෝ රැකියා කාලයක් ඇත්නම් පමණක් සක්‍රීය කරන්න.'
                          : 'Enable only if you have a fixed daily campus/work block on weekdays.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setBlueprint((prev) => ({ ...prev, hasSchool: !prev.hasSchool }))
                    }
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                      blueprint.hasSchool
                        ? 'accent-btn'
                        : 'glass-panel text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {blueprint.hasSchool
                      ? isSi ? 'පාසල සක්‍රීයයි' : 'School Enabled'
                      : isSi ? 'නිත්‍ය පාසලක් නැත' : 'No Regular School'}
                  </button>
                </div>

                {blueprint.hasSchool && (
                  <div className="space-y-3 border-t border-slate-200/50 pt-3 dark:border-white/10">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {isSi ? 'පාසලේ / ආයතනයේ නම' : 'School / Institution Label'}
                        <input
                          type="text"
                          value={blueprint.schoolLabel}
                          onChange={(e) =>
                            setBlueprint((prev) => ({ ...prev, schoolLabel: e.target.value }))
                          }
                          placeholder={isSi ? 'උදා: පාසල් පන්ති' : 'e.g. School Classes'}
                          className="mt-1 w-full rounded-lg border border-slate-300/70 bg-white/80 px-2.5 py-1.5 text-xs text-slate-900 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                        />
                      </label>
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {isSi ? 'ආරම්භක වේලාව' : 'Start Time'}
                        <input
                          type="time"
                          value={minToTimeInput(blueprint.schoolStartMin)}
                          onChange={(e) =>
                            setBlueprint((prev) => ({
                              ...prev,
                              schoolStartMin: timeInputToMin(e.target.value, 450),
                            }))
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300/70 bg-white/80 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                        />
                      </label>
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {isSi ? 'අවසන් වේලාව' : 'End Time'}
                        <input
                          type="time"
                          value={minToTimeInput(blueprint.schoolEndMin)}
                          onChange={(e) =>
                            setBlueprint((prev) => ({
                              ...prev,
                              schoolEndMin: timeInputToMin(e.target.value, 810),
                            }))
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300/70 bg-white/80 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-slate-600 dark:text-slate-400">
                        {isSi ? 'පාසල් දින:' : 'School Days:'}
                      </span>
                      {dayLetters.map((ltr, idx) => {
                        const active = blueprint.schoolDays.includes(idx);
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() =>
                              setBlueprint((prev) => ({
                                ...prev,
                                schoolDays: toggleDayInList(prev.schoolDays, idx),
                              }))
                            }
                            className={`h-7 w-7 rounded-lg font-mono text-xs font-semibold transition-colors ${
                              active
                                ? 'accent-btn'
                                : 'glass-panel text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {ltr}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Recurring Weekly Classes / Tuition / Lectures */}
              <div className="glass-subtle space-y-3 rounded-xl p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      {isSi ? 'සතිපතා පන්ති, උපකාරක පන්ති හා දේශන' : 'Recurring Weekly Classes, Tuition & Lectures'}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {isSi
                        ? 'ඔබේ සතිපතා පන්ති (පැය 1 සිට 10 දක්වා) එක් කළ විට එම දිනවල ස්වයංක්‍රීයව ස්ථාපිත වේ.'
                        : 'Add your weekly classes (1h to 10h) and they will lock into those days automatically.'}
                    </p>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap shrink-0">
                    {isSi
                      ? `${blueprint.recurringClasses.length} සැකසූ`
                      : `${blueprint.recurringClasses.length} configured`}
                  </span>
                </div>

                {blueprint.recurringClasses.length > 0 && (
                  <div className="space-y-1.5">
                    {blueprint.recurringClasses.map((cls) => (
                      <div
                        key={cls.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/60 bg-white/40 px-3 py-2 text-xs dark:border-white/10 dark:bg-white/5"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {cls.title}
                          </span>
                          <span className="mx-1.5 text-slate-400">·</span>
                          <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                            {formatDaysShort(cls.days, lang)} · {formatMin12(cls.startMin, lang)} ({formatHoursDuration(cls.durationMin, lang)})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setBlueprint((prev) => ({
                              ...prev,
                              recurringClasses: prev.recurringClasses.filter((c) => c.id !== cls.id),
                            }))
                          }
                          aria-label={isSi ? `${cls.title} ඉවත් කරන්න` : `Remove ${cls.title}`}
                          className="rounded p-1 text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2.5 border-t border-slate-200/50 pt-3 dark:border-white/10 sm:grid-cols-4">
                  <input
                    type="text"
                    value={clsTitle}
                    onChange={(e) => setClsTitle(e.target.value)}
                    placeholder={isSi ? 'පන්තියේ නම (උදා: භෞතික විද්‍යා සිද්ධාන්ත)' : 'Class / Lecture name (e.g. Physics Theory)'}
                    className="sm:col-span-2 rounded-lg border border-slate-300/70 bg-white/80 px-2.5 py-1.5 text-xs text-slate-900 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                  />
                  <AppSelect
                    value={clsSubject}
                    onValueChange={setClsSubject}
                    ariaLabel={isSi ? 'විෂයය' : 'Subject'}
                    className="w-full"
                    options={[
                      { value: 'General', label: isSi ? 'පොදු විෂයය' : 'General Subject' },
                      ...allSubjectChoices
                        .filter((s) => selectedSubjects.includes(s.id))
                        .map((s) => ({
                          value: s.name,
                          label: getSubjectLabelI18n(s.id, lang, s.name),
                        })),
                    ]}
                  />
                  <AppSelect
                    value={String(clsDurMin)}
                    onValueChange={(val) => setClsDurMin(Number(val))}
                    ariaLabel={isSi ? 'කාලසීමාව' : 'Duration'}
                    className="w-full font-mono"
                    options={CLASS_DURATION_OPTIONS.map((m) => ({
                      value: String(m),
                      label: `${formatHoursDuration(m, lang)} (${m}${minUnit})`,
                    }))}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {dayLetters.map((ltr, idx) => {
                      const active = clsDays.includes(idx);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setClsDays((prev) => toggleDayInList(prev, idx))}
                          className={`h-7 w-7 rounded-lg font-mono text-xs font-semibold ${
                            active
                              ? 'accent-btn'
                              : 'glass-panel text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {ltr}
                        </button>
                      );
                    })}
                    <input
                      type="time"
                      value={minToTimeInput(clsStartMin)}
                      onChange={(e) => setClsStartMin(timeInputToMin(e.target.value, 930))}
                      className="ml-2 rounded-lg border border-slate-300/70 bg-white/80 px-2.5 py-1 font-mono text-xs text-slate-900 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddClass}
                    className="accent-btn inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {isSi ? 'සතිපතා පන්තිය එක් කරන්න' : 'Add Weekly Class'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: PROTECTED FREE TIMES & HOBBIES */}
          {step === 3 && (
            <div className="space-y-5">
              {/* Protected Free Times */}
              <div className="glass-subtle space-y-3 rounded-xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                      <Coffee className="accent-text h-4 w-4" />
                      <span>{isSi ? 'සුරැකි නිදහස් කාල පරාස' : 'Protected Free-Time Windows'}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {isSi
                        ? 'ආහාර, විවේක හෝ පවුලේ ස්ථාවර කාලයන්ය. අධ්‍යයන සැසි මේ මත නොවැටේ; මඟහැරුණත් දඩයක් නැත.'
                        : 'Fixed recharge, meal, or family time. Study blocks never schedule over these and skipping carries zero penalty.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        handleAddFreeTime({
                          label: isSi ? 'රාත්‍රී ආහාරය හා විවේකය' : 'Dinner & Unwind',
                          days: [0, 1, 2, 3, 4, 5, 6],
                          startMin: 1200,
                          durationMin: 45,
                        })
                      }
                      className="glass-panel rounded-md px-2 py-1 text-[11px] font-medium text-slate-700 hover:brightness-110 dark:text-slate-200 whitespace-nowrap"
                    >
                      {isSi ? '+ රාත්‍රී ආහාරය 8:00' : '+ Dinner 8 PM'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleAddFreeTime({
                          label: isSi ? 'සවස් විවේකය' : 'Afternoon Recharge',
                          days: [1, 2, 3, 4, 5],
                          startMin: 960,
                          durationMin: 45,
                        })
                      }
                      className="glass-panel rounded-md px-2 py-1 text-[11px] font-medium text-slate-700 hover:brightness-110 dark:text-slate-200 whitespace-nowrap"
                    >
                      {isSi ? '+ සවස් විවේකය 4:00' : '+ Recharge 4 PM'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleAddFreeTime({
                          label: isSi ? 'ඉරිදා විවේක කාලය' : 'Sunday Off-Block',
                          days: [0],
                          startMin: 840,
                          durationMin: 120,
                        })
                      }
                      className="glass-panel rounded-md px-2 py-1 text-[11px] font-medium text-slate-700 hover:brightness-110 dark:text-slate-200 whitespace-nowrap"
                    >
                      {isSi ? '+ ඉරිදා පැය 2 විවේකය' : '+ Sunday 2h Off'}
                    </button>
                  </div>
                </div>

                {blueprint.freeTimes.length > 0 && (
                  <div className="space-y-1.5">
                    {blueprint.freeTimes.map((ft) => (
                      <div
                        key={ft.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/60 bg-white/40 px-3 py-1.5 text-xs dark:border-white/10 dark:bg-white/5"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {ft.label}
                          </span>
                          <span className="mx-1.5 text-slate-400">·</span>
                          <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                            {formatDaysShort(ft.days, lang)} · {formatMin12(ft.startMin, lang)} ({ft.durationMin}{minUnit})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setBlueprint((prev) => ({
                              ...prev,
                              freeTimes: prev.freeTimes.filter((x) => x.id !== ft.id),
                            }))
                          }
                          aria-label={isSi ? `${ft.label} ඉවත් කරන්න` : `Remove ${ft.label}`}
                          className="rounded p-1 text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2 border-t border-slate-200/50 pt-3 dark:border-white/10 sm:grid-cols-4">
                  <input
                    type="text"
                    value={ftLabel}
                    onChange={(e) => setFtLabel(e.target.value)}
                    placeholder={isSi ? 'නිදහස් වේලාවේ නම (උදා: සවස් ඇවිදීම / පවුල)' : 'Free-time label (e.g. Evening Walk / Family)'}
                    className="sm:col-span-2 rounded-lg border border-slate-300/70 bg-white/80 px-2.5 py-1.5 text-xs text-slate-900 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                  />
                  <input
                    type="time"
                    value={minToTimeInput(ftStartMin)}
                    onChange={(e) => setFtStartMin(timeInputToMin(e.target.value, 960))}
                    className="rounded-lg border border-slate-300/70 bg-white/80 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                  />
                  <AppSelect
                    value={String(ftDurMin)}
                    onValueChange={(val) => setFtDurMin(Number(val))}
                    ariaLabel={isSi ? 'කාලසීමාව' : 'Duration'}
                    className="w-full font-mono"
                    options={[15, 30, 45, 60, 90, 120, 180, 240].map((m) => ({
                      value: String(m),
                      label: isSi ? `මිනිත්තු ${m}` : `${m} min`,
                    }))}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {dayLetters.map((ltr, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setFtDays((prev) => toggleDayInList(prev, idx))}
                        className={`h-7 w-7 rounded-lg font-mono text-xs font-semibold ${
                          ftDays.includes(idx)
                            ? 'accent-btn'
                            : 'glass-panel text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {ltr}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddFreeTime()}
                    className="glass-panel inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-800 hover:brightness-110 dark:text-slate-100 whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {isSi ? 'නිදහස් කාලය එක් කරන්න' : 'Add Free Time'}
                  </button>
                </div>
              </div>

              {/* Personal Hobbies */}
              <div className="glass-subtle space-y-3 rounded-xl p-4">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                    <Sparkles className="accent-text h-4 w-4" />
                    <span>{isSi ? 'පෞද්ගලික විනෝදාංශ හා රුචිකත්වයන්' : 'Personal Hobbies & Interests'}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {isSi
                      ? 'සම්පූර්ණ කළ විට ලකුණු ලැබෙන, මඟහැරුණත් දඩයක් නැති නම්‍යශීලී විනෝදාංශ සැසි සකසන්න.'
                      : 'Schedule flexible hobby blocks that earn XP when completed without penalties if skipped.'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {HOBBY_PRESETS.map((hp) => {
                    const active = blueprint.hobbies.some(
                      (h) => h.title.toLowerCase() === hp.title.toLowerCase()
                    );
                    const displayTitle = isSi ? HOBBY_SI_TITLES[hp.title] || hp.title : hp.title;
                    return (
                      <button
                        key={hp.title}
                        type="button"
                        onClick={() => toggleHobbyPreset(hp)}
                        className={`rounded-lg border px-2.5 py-2 text-left text-[11px] font-medium transition-colors ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-slate-900 dark:text-white'
                            : 'glass-panel text-slate-600 hover:brightness-110 dark:text-slate-300'
                        }`}
                      >
                        <div className="truncate font-semibold">{displayTitle}</div>
                        <div className="font-mono text-[10px] text-slate-500 truncate">
                          {hp.durationMin}{minUnit} · {getWindowLabel(hp.preferredWindow, lang)}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {blueprint.hobbies.length > 0 && (
                  <div className="space-y-1.5">
                    {blueprint.hobbies.map((hb) => (
                      <div
                        key={hb.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/60 bg-white/40 px-3 py-1.5 text-xs dark:border-white/10 dark:bg-white/5"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {isSi ? HOBBY_SI_TITLES[hb.title] || hb.title : hb.title}
                          </span>
                          <span className="mx-1.5 text-slate-400">·</span>
                          <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                            {formatDaysShort(hb.days, lang)} · {hb.durationMin}{minUnit} ({getWindowLabel(hb.preferredWindow, lang)})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setBlueprint((prev) => ({
                              ...prev,
                              hobbies: prev.hobbies.filter((x) => x.id !== hb.id),
                            }))
                          }
                          aria-label={isSi ? `${hb.title} ඉවත් කරන්න` : `Remove ${hb.title}`}
                          className="rounded p-1 text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2 border-t border-slate-200/50 pt-3 dark:border-white/10 sm:grid-cols-4">
                  <input
                    type="text"
                    value={hbTitle}
                    onChange={(e) => setHbTitle(e.target.value)}
                    placeholder={isSi ? 'අභිරුචි විනෝදාංශය (උදා: චෙස්, ගිටාර්, ඉවුම්)' : 'Custom hobby (e.g. Chess, Guitar, Cooking)'}
                    className="sm:col-span-2 rounded-lg border border-slate-300/70 bg-white/80 px-2.5 py-1.5 text-xs text-slate-900 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                  />
                  <AppSelect
                    value={String(hbDurMin)}
                    onValueChange={(val) => setHbDurMin(Number(val))}
                    ariaLabel={isSi ? 'කාලසීමාව' : 'Duration'}
                    className="w-full font-mono"
                    options={[15, 20, 30, 45, 60, 90, 120, 180].map((m) => ({
                      value: String(m),
                      label: isSi ? `මිනිත්තු ${m}` : `${m} min`,
                    }))}
                  />
                  <AppSelect
                    value={hbWindow}
                    onValueChange={(val) => setHbWindow(val as HobbyWindow)}
                    ariaLabel={isSi ? 'කැමති වේලාව' : 'Preferred Window'}
                    className="w-full"
                    options={[
                      { value: 'morning', label: getWindowLabel('morning', lang) },
                      { value: 'afternoon', label: getWindowLabel('afternoon', lang) },
                      { value: 'evening', label: getWindowLabel('evening', lang) },
                      { value: 'any', label: getWindowLabel('any', lang) },
                    ]}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {dayLetters.map((ltr, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setHbDays((prev) => toggleDayInList(prev, idx))}
                        className={`h-7 w-7 rounded-lg font-mono text-xs font-semibold ${
                          hbDays.includes(idx)
                            ? 'accent-btn'
                            : 'glass-panel text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {ltr}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleAddHobby}
                    className="glass-panel inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-800 hover:brightness-110 dark:text-slate-100 whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {isSi ? 'විනෝදාංශය එක් කරන්න' : 'Add Custom Hobby'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: BODY TRAINING, AUTO-ADAPT & PLAN SUMMARY */}
          {step === 4 && (
            <div className="space-y-5">
              <div>
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <Dumbbell className="accent-text h-3.5 w-3.5" />
                  <span>{isSi ? 'ශරීර පුහුණුව හා යෝග්‍යතා රටාව' : 'Body Training & Fitness Routine'}</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {(Object.keys(TRAINING_PRESETS) as BodyTrainingStyle[]).map((styleKey) => {
                    const meta = TRAINING_PRESETS[styleKey];
                    const siMeta = TRAINING_SI_MAP[styleKey];
                    const active = blueprint.bodyTraining.style === styleKey;
                    return (
                      <button
                        key={styleKey}
                        type="button"
                        onClick={() => handleSelectTrainingStyle(styleKey)}
                        className={`rounded-xl border p-3 text-left transition-all ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] shadow-sm'
                            : 'glass-subtle hover:brightness-110'
                        }`}
                      >
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          {isSi ? siMeta.label : meta.label}
                        </div>
                        <div className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                          {isSi ? siMeta.desc : meta.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {blueprint.bodyTraining.style !== 'none' && (
                <div className="glass-subtle space-y-3 rounded-xl p-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      {isSi ? 'සැසියේ නම' : 'Session Title'}
                      <input
                        type="text"
                        value={blueprint.bodyTraining.title}
                        onChange={(e) =>
                          setBlueprint((prev) => ({
                            ...prev,
                            bodyTraining: { ...prev.bodyTraining, title: e.target.value },
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300/70 bg-white/80 px-2.5 py-1.5 text-xs text-slate-900 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                      />
                    </label>
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      {isSi ? 'කැමති වේලාව' : 'Preferred Time'}
                      <input
                        type="time"
                        value={minToTimeInput(blueprint.bodyTraining.preferredStartMin)}
                        onChange={(e) =>
                          setBlueprint((prev) => ({
                            ...prev,
                            bodyTraining: {
                              ...prev.bodyTraining,
                              preferredStartMin: timeInputToMin(e.target.value, 1020),
                            },
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300/70 bg-white/80 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                      />
                    </label>
                    <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      <div className="mb-1">
                        {isSi ? 'කාලසීමාව (මිනිත්තු)' : 'Duration (min)'}
                      </div>
                      <AppSelect
                        value={String(blueprint.bodyTraining.durationMin)}
                        onValueChange={(val) =>
                          setBlueprint((prev) => ({
                            ...prev,
                            bodyTraining: {
                              ...prev.bodyTraining,
                              durationMin: Number(val),
                            },
                          }))
                        }
                        ariaLabel={isSi ? 'කාලසීමාව (මිනිත්තු)' : 'Duration (min)'}
                        className="w-full font-mono"
                        options={[15, 25, 30, 40, 45, 60, 75, 90, 120, 150].map((m) => ({
                          value: String(m),
                          label: isSi ? `මිනිත්තු ${m}` : `${m} min`,
                        }))}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 text-xs text-slate-600 dark:text-slate-400">
                      {isSi ? 'පුහුණු දින:' : 'Training Days:'}
                    </span>
                    {dayLetters.map((ltr, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() =>
                          setBlueprint((prev) => ({
                            ...prev,
                            bodyTraining: {
                              ...prev.bodyTraining,
                              days: toggleDayInList(prev.bodyTraining.days, idx),
                            },
                          }))
                        }
                        className={`h-7 w-7 rounded-lg font-mono text-xs font-semibold ${
                          blueprint.bodyTraining.days.includes(idx)
                            ? 'accent-btn'
                            : 'glass-panel text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {ltr}
                      </button>
                    ))}
                  </div>

                  {/* Editable Exercises */}
                  <div className="space-y-1.5 border-t border-slate-200/50 pt-3 dark:border-white/10">
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {isSi
                        ? `ව්‍යායාම හා අභ්‍යාස (${blueprint.bodyTraining.exercises.length})`
                        : `Exercises & Drills (${blueprint.bodyTraining.exercises.length})`}
                    </div>
                    {blueprint.bodyTraining.exercises.map((ex, idx) => (
                      <div key={idx} className="grid grid-cols-1 gap-1.5 sm:grid-cols-12 sm:items-center">
                        <input
                          type="text"
                          value={ex.name}
                          onChange={(e) => handleUpdateExercise(idx, { name: e.target.value })}
                          placeholder={isSi ? 'ව්‍යායාමයේ නම' : 'Exercise name'}
                          className="sm:col-span-4 rounded-lg border border-slate-300/70 bg-white/80 px-2 py-1 text-xs text-slate-900 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                        />
                        <input
                          type="text"
                          value={ex.prescription}
                          onChange={(e) => handleUpdateExercise(idx, { prescription: e.target.value })}
                          placeholder={isSi ? 'වාර × පුනරාවර්තන / මිනිත්තු' : 'Sets × reps / min'}
                          className="sm:col-span-3 rounded-lg border border-slate-300/70 bg-white/80 px-2 py-1 font-mono text-xs text-slate-900 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                        />
                        <input
                          type="text"
                          value={ex.cue}
                          onChange={(e) => handleUpdateExercise(idx, { cue: e.target.value })}
                          placeholder={isSi ? 'ඉරියව් සටහන / ඉලක්කය' : 'Form cue / target'}
                          className="sm:col-span-4 rounded-lg border border-slate-300/70 bg-white/80 px-2 py-1 text-xs text-slate-900 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setBlueprint((prev) => ({
                              ...prev,
                              bodyTraining: {
                                ...prev.bodyTraining,
                                exercises: prev.bodyTraining.exercises.filter((_, i) => i !== idx),
                              },
                            }))
                          }
                          aria-label={isSi ? 'ව්‍යායාමය ඉවත් කරන්න' : 'Remove exercise'}
                          className="rounded p-1 text-slate-400 hover:text-rose-500 justify-self-end"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    <div className="grid grid-cols-1 gap-1.5 pt-1 sm:grid-cols-12 sm:items-center">
                      <input
                        type="text"
                        value={exName}
                        onChange={(e) => setExName(e.target.value)}
                        placeholder={isSi ? 'ව්‍යායාමයක් එක් කරන්න...' : 'Add exercise / drill...'}
                        className="sm:col-span-4 rounded-lg border border-slate-300/70 bg-white/80 px-2 py-1 text-xs text-slate-900 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={exRx}
                        onChange={(e) => setExRx(e.target.value)}
                        placeholder={isSi ? 'වාර / කාලසීමාව' : 'Sets / duration'}
                        className="sm:col-span-3 rounded-lg border border-slate-300/70 bg-white/80 px-2 py-1 font-mono text-xs text-slate-900 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={exCue}
                        onChange={(e) => setExCue(e.target.value)}
                        placeholder={isSi ? 'සටහන් / උපදෙස්' : 'Notes / cue'}
                        className="sm:col-span-3 rounded-lg border border-slate-300/70 bg-white/80 px-2 py-1 text-xs text-slate-900 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={handleAddExercise}
                        className="sm:col-span-2 glass-panel inline-flex items-center justify-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-800 hover:brightness-110 dark:text-slate-100 whitespace-nowrap"
                      >
                        <Plus className="h-3 w-3" />
                        {isSi ? 'එක් කරන්න' : 'Add'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Auto-Adapt Toggle */}
              <div className="glass-subtle flex items-center justify-between gap-4 rounded-xl p-4">
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    {isSi
                      ? 'සම්පූර්ණ කළ හා මඟහැරුණු සැසි අනුව සැලසුම ස්වයං-අනුගත කරන්න'
                      : 'Auto-Adapt Schedule From Completed & Skipped Tasks'}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {isSi
                      ? 'ඔබේ සැබෑ වේගය අනුව අධ්‍යයන සැසි දිග සකසා වැඩිපුර මඟහැරෙන විෂයයන් ශක්තිමත්ම අවධාන කාලයට ගෙන එයි.'
                      : 'Automatically tunes study block durations to your actual pace and moves high-miss subjects into your strongest focus window.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setBlueprint((prev) => ({
                      ...prev,
                      autoAdaptEnabled: !prev.autoAdaptEnabled,
                    }))
                  }
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                    blueprint.autoAdaptEnabled
                      ? 'accent-btn'
                      : 'glass-panel text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {blueprint.autoAdaptEnabled
                    ? isSi ? 'ස්වයං-අනුගත සක්‍රීයයි' : 'Auto-Adapt On'
                    : isSi ? 'අතින් පමණයි' : 'Manual Only'}
                </button>
              </div>

              {/* Autosave Preference Card */}
              <div className="glass-subtle flex flex-wrap items-center justify-between gap-4 rounded-xl p-4">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    {isSi
                      ? 'ඔබේ වැඩබිම් දත්ත ස්වයංක්‍රීයව සුරකින්නද? (Autosave)'
                      : 'Do You Want Automatic Saving (Autosave)?'}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {autosaveEnabled
                      ? isSi
                        ? 'සක්‍රීයයි: කාලසටහන්, ලකුණු හා සැකසුම් data/ ෆෝල්ඩරයේ හා බ්‍රව්සරයේ ස්වයංක්‍රීයව සුරැකේ.'
                        : 'Enabled: schedules, logs, and settings save automatically. You can turn this off anytime in Settings.'
                      : isSi
                        ? 'අක්‍රීයයි: අතින් "Save Now" ක්ලික් කරන තෙක් හෝ JSON නිර්යාත කරන තෙක් කිසිදු දත්තයක් ස්වයංක්‍රීයව ලියැවෙන්නේ නැත.'
                        : 'Disabled: keeps everything purely in session memory with zero automatic writes until you click Save Now or export JSON.'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setAutosaveEnabled(true)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                      autosaveEnabled
                        ? 'accent-btn'
                        : 'glass-panel text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {isSi ? 'සක්‍රීය කරන්න' : 'Autosave On'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAutosaveEnabled(false)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                      !autosaveEnabled
                        ? 'accent-btn'
                        : 'glass-panel text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {isSi ? 'අක්‍රීය කරන්න' : 'Manual Only'}
                  </button>
                </div>
              </div>

              {/* Plan Summary Card */}
              <div className="glass-subtle rounded-xl p-4 text-xs">
                <div className="font-semibold text-slate-900 dark:text-white">
                  {isSi ? 'සැලසුම් සැකිලි සාරාංශය' : 'Plan Blueprint Summary'}
                </div>
                <div className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">{isSi ? 'ධාරාව:' : 'Track:'}</span>
                    <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {streamOrProgram || defaultStreamLabel(level, streamId, lang)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">{isSi ? 'විෂයයන්:' : 'Subjects:'}</span>
                    <span className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                      {isSi ? `${selectedSubjects.length} සක්‍රීයයි` : `${selectedSubjects.length} active`}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">{isSi ? 'පාසල / පන්ති:' : 'School / Classes:'}</span>
                    <span className="font-mono text-slate-800 dark:text-slate-200">
                      {blueprint.hasSchool
                        ? `${formatMin12(blueprint.schoolStartMin, lang)}–${formatMin12(blueprint.schoolEndMin, lang)}`
                        : isSi ? 'පාසලක් නැත' : 'No school'}{' '}
                      · {isSi ? `පන්ති ${blueprint.recurringClasses.length}` : `${blueprint.recurringClasses.length} classes`}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">{isSi ? 'නිදහස් කාලය හා විනෝදාංශ:' : 'Free Time & Hobbies:'}</span>
                    <span className="font-mono text-slate-800 dark:text-slate-200">
                      {isSi
                        ? `නිදහස් ${blueprint.freeTimes.length} · විනෝදාංශ ${blueprint.hobbies.length}`
                        : `${blueprint.freeTimes.length} free · ${blueprint.hobbies.length} hobbies`}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">{isSi ? 'ශරීර පුහුණුව:' : 'Body Training:'}</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {blueprint.bodyTraining.style === 'none'
                        ? isSi ? 'විවේකය / නැත' : 'Rest / None'
                        : `${isSi ? TRAINING_SI_MAP[blueprint.bodyTraining.style].shortLabel : TRAINING_PRESETS[blueprint.bodyTraining.style].shortLabel} (${blueprint.bodyTraining.durationMin}${minUnit})`}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">{isSi ? 'විභාග වර්ෂය හා දිනය:' : 'Exam Sitting & Date:'}</span>
                    <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {blueprint.examYear || blueprint.targetExamDate.slice(0, 4)} · {blueprint.targetExamDate}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">{isSi ? 'පසුගිය ප්‍රශ්න පත්‍ර පරාසය:' : 'Past-Paper Range:'}</span>
                    <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {blueprint.paperYearStart ?? 2015}–{blueprint.paperYearEnd ?? 2026}{' '}
                      ({Math.max(1, (blueprint.paperYearEnd ?? 2026) - (blueprint.paperYearStart ?? 2015) + 1)}{' '}
                      {isSi ? 'වසර' : 'yrs'})
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">{isSi ? 'අවදි කාල රාමුව:' : 'Awake Window:'}</span>
                    <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {formatMin12(blueprint.wakeUpHomeMin, lang)} → {formatMin12(sleepMin, lang)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">{isSi ? 'සුරැකීමේ මාදිලිය:' : 'Saving Mode:'}</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {autosaveEnabled
                        ? isSi ? 'ස්වයං-සුරැකුම සක්‍රීයයි' : 'Autosave On'
                        : isSi ? 'අතින් සුරැකීම පමණයි' : 'Manual Save Only'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/60 px-6 py-4 dark:border-white/10">
          <div>
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : 1))}
                className="glass-subtle inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium text-slate-700 hover:brightness-110 dark:text-slate-200 whitespace-nowrap"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {isSi ? 'ආපසු' : 'Back'}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleComplete}
                className="glass-subtle rounded-lg px-3.5 py-2 text-xs font-medium text-slate-600 hover:brightness-110 dark:text-slate-300 whitespace-nowrap"
              >
                {autosaveEnabled
                  ? isSi ? 'දැනට පවතින සැලසුම ඉක්මනින් සුරකින්න' : 'Quick Save Current Plan'
                  : isSi ? 'මෙම සැසියට පමණක් යොදන්න' : 'Apply Without Saving'}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {step < 4 ? (
              <button
                type="button"
                onClick={() => setStep((s) => (s < 4 ? ((s + 1) as 1 | 2 | 3 | 4) : 4))}
                className="accent-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                {isSi ? `${stepMeta[step]?.label || 'ඊළඟ'} වෙත යන්න` : `Continue to ${stepMeta[step]?.label || 'Next'}`}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleComplete}
                className="accent-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Check className="h-3.5 w-3.5" />
                {autosaveEnabled
                  ? isSi ? 'සුරැක සැලසුම සාදන්න' : 'Save & Generate Plan'
                  : isSi ? 'සැලසුම සාදන්න (ස්වයං-සුරැකුම අක්‍රීයයි)' : 'Generate Plan (No Autosave)'}
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
};
