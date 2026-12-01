import React, { useMemo, useState } from 'react';
import { Clock } from 'lucide-react';
import type { CategoryId, PlanConfig, WorklogDB } from '../types.ts';
import {
  getCategoryLabel,
  getSubjectDisplayName,
  getTrainingShortLabel,
  isTrainingEnabled,
} from '../lib/studyEngine.ts';
import { AppDialog } from './ui.tsx';
import { getActiveExamSubjects, getAllActiveSubjects } from '../lib/examPrep.ts';
import { getCatLabelI18n, getSubjectLabelI18n, useI18n } from '../lib/i18n.ts';
import { translateUnitCode, translateUnitTitle } from '../lib/scheduleI18n.ts';
import { formatClock24, getNowMinutes, getTodayKey } from '../lib/time.ts';

interface AddBlockModalProps {
  db?: WorklogDB;
  plan: PlanConfig;
  selectedDate: string;
  onAdd: (data: {
    title: string;
    cat: CategoryId;
    unit: string | null;
    customSubject?: string;
    durMin: number;
    startStr: string;
    pin: boolean;
  }) => void;
  onClose: () => void;
}

export const AddBlockModal: React.FC<AddBlockModalProps> = ({
  db,
  plan,
  selectedDate,
  onAdd,
  onClose,
}) => {
  const { lang, t } = useI18n();
  const isSi = lang === 'si';
  const isToday = selectedDate === getTodayKey();
  const activeNie = useMemo(
    () => (db ? getActiveExamSubjects(db, plan) : []),
    [db, plan]
  );
  const allActiveSubjs = useMemo(
    () => (db ? getAllActiveSubjects(db, plan) : []),
    [db, plan]
  );
  const trainingEnabled = isTrainingEnabled(db);
  const trainingLabel = isSi ? getSubjectLabelI18n('vtaper', 'si') : getTrainingShortLabel(db);

  const defaultCat: CategoryId = activeNie.includes('maths')
    ? 'maths_theory'
    : activeNie.includes('physics')
      ? 'physics_theory'
      : activeNie.includes('chemistry')
        ? 'chem_theory'
        : 'special_study';

  const [title, setTitle] = useState('');
  const [cat, setCat] = useState<CategoryId>(defaultCat);
  const [unit, setUnit] = useState<string>('');
  const [customSubject, setCustomSubject] = useState<string>(() => {
    const firstNonNie = allActiveSubjs.find(
      (s) => activeNie.length === 0 || (s !== 'maths' && s !== 'physics' && s !== 'chemistry')
    );
    return firstNonNie ? getSubjectDisplayName(firstNonNie, db) : '';
  });
  const [durMin, setDurMin] = useState(60);
  const [startStr, setStartStr] = useState('');
  const [pin, setPin] = useState(false);

  const categoryOptions = useMemo(() => {
    const opts: Array<{ id: CategoryId; label: string }> = [];
    if (activeNie.includes('maths')) {
      opts.push({ id: 'maths_theory', label: getCatLabelI18n('maths_theory', lang) });
      opts.push({ id: 'maths_practice', label: getCatLabelI18n('maths_practice', lang) });
    }
    if (activeNie.includes('physics')) {
      opts.push({ id: 'physics_theory', label: getCatLabelI18n('physics_theory', lang) });
      opts.push({ id: 'physics_practice', label: getCatLabelI18n('physics_practice', lang) });
    }
    if (activeNie.includes('chemistry')) {
      opts.push({ id: 'chem_theory', label: getCatLabelI18n('chem_theory', lang) });
      opts.push({ id: 'chem_practice', label: getCatLabelI18n('chem_practice', lang) });
    }
    opts.push({ id: 'special_study', label: getCatLabelI18n('special_study', lang) });
    opts.push({
      id: 'class_session',
      label: isSi ? 'පන්ති සැසිය (පැ 1 – 10)' : 'Classes (1h – 10h)',
    });
    opts.push({ id: 'recall', label: getCatLabelI18n('recall', lang) });
    if (trainingEnabled) {
      opts.push({ id: 'vtaper', label: trainingLabel });
    }
    opts.push({ id: 'walk', label: getCatLabelI18n('walk', lang) });
    opts.push({ id: 'hobby', label: getCatLabelI18n('hobby', lang) });
    opts.push({ id: 'free_time', label: getCatLabelI18n('free_time', lang) });
    return opts;
  }, [activeNie, trainingEnabled, trainingLabel, lang, isSi]);

  const handleSetNow = () => {
    const nowStr = formatClock24(getNowMinutes(selectedDate));
    setStartStr(nowStr);
    setPin(true);
  };

  const isClassBlock = cat === 'class_session';
  const showSubjectTag = cat === 'special_study' || cat === 'class_session';
  const showUnitSelect =
    cat.startsWith('maths') || cat.startsWith('physics') || cat.startsWith('chem');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const selectedUnit = plan.units.find((u) => u.id === unit);
    const chosenSubj = showSubjectTag && customSubject.trim() ? customSubject.trim() : undefined;
    const finalTitle =
      title.trim() ||
      (selectedUnit
        ? isSi
          ? `සිද්ධාන්ත පුනරීක්ෂණය: ${translateUnitTitle(selectedUnit.id, 'si', selectedUnit.title)}`
          : `Rapid Theory Sweep: ${selectedUnit.title}`
        : isClassBlock
          ? chosenSubj
            ? isSi
              ? `${chosenSubj} පන්තිය`
              : `${chosenSubj} Class`
            : isSi
              ? 'පන්ති සැසිය'
              : 'Class Session'
          : cat === 'free_time'
            ? isSi
              ? '[නිදහස් වේලාව] පුද්ගලික විවේකය'
              : '[FREE TIME] Personal Break'
            : chosenSubj
              ? isSi
                ? `${chosenSubj} අධ්‍යයන සැසිය`
                : `${chosenSubj} Study Block`
              : isSi
                ? getCatLabelI18n(cat, 'si', chosenSubj)
                : getCategoryLabel(cat, plan, db, chosenSubj));

    const clampedDur = isClassBlock
      ? Math.max(60, Math.min(600, Math.round(durMin / 30) * 30))
      : Math.max(15, Math.min(360, durMin));
    onAdd({
      title: finalTitle,
      cat,
      unit: unit || null,
      customSubject: chosenSubj,
      durMin: clampedDur,
      startStr,
      pin,
    });
    onClose();
  };

  const filteredUnits = plan.units.filter((u) => {
    if (cat.startsWith('maths')) return u.subject === 'maths';
    if (cat.startsWith('physics')) return u.subject === 'physics';
    if (cat.startsWith('chem')) return u.subject === 'chemistry';
    return true;
  });

  return (
    <AppDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={
        isSi
          ? 'අධ්‍යයන, පන්ති, විනෝදාංශ හෝ පුහුණු සැසියක් එක් කරන්න'
          : 'Add Study, Class, Hobby or Workout Block'
      }
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            {isSi ? 'සැසියේ මාතෘකාව' : 'Block Title'}
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                isSi
                  ? 'තෝරාගත් විෂයය අනුව ස්වයංක්‍රීයව නම් කිරීමට හිස්ව තබන්න...'
                  : 'Leave blank to auto-name from selected subject/category...'
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300/70 bg-white/80 px-3 py-2 text-sm text-slate-900 focus:border-[var(--accent-primary)] focus:outline-none dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
            />
          </label>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {isSi ? 'ප්‍රවර්ගය' : 'Category'}
              <select
                value={cat}
                onChange={(e) => {
                  const nextCat = e.target.value as CategoryId;
                  setCat(nextCat);
                  setUnit('');
                  if (nextCat === 'class_session') {
                    setDurMin((prev) =>
                      Math.max(60, Math.min(600, Math.round(prev / 30) * 30))
                    );
                  } else {
                    setDurMin((prev) => Math.max(15, Math.min(360, prev)));
                  }
                }}
                className="mt-1.5 w-full rounded-lg border border-slate-300/70 bg-white/80 px-3 py-2 text-sm text-slate-900 focus:border-[var(--accent-primary)] focus:outline-none dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
              >
                {categoryOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            {showUnitSelect ? (
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {isSi ? 'විෂය ඒකකය (විකල්ප)' : 'Link Syllabus Unit (Optional)'}
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300/70 bg-white/80 px-3 py-2 text-sm text-slate-900 focus:border-[var(--accent-primary)] focus:outline-none dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                >
                  <option value="">{t('common.none')}</option>
                  {filteredUnits.map((u) => (
                    <option key={u.id} value={u.id}>
                      {translateUnitCode(u.code, lang)} · {translateUnitTitle(u.id, lang, u.title)}
                    </option>
                  ))}
                </select>
              </label>
            ) : showSubjectTag ? (
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {isSi ? 'විෂයය (විකල්ප)' : 'Subject Tag (Optional)'}
                <select
                  value={customSubject}
                  onChange={(e) => setCustomSubject(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300/70 bg-white/80 px-3 py-2 text-sm text-slate-900 focus:border-[var(--accent-primary)] focus:outline-none dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                >
                  <option value="">{getSubjectLabelI18n('general', lang)}</option>
                  {allActiveSubjs.map((s) => {
                    const disp = getSubjectDisplayName(s, db);
                    const localizedDisp = getSubjectLabelI18n(s, lang, disp);
                    return (
                      <option key={s} value={disp}>
                        {localizedDisp}
                      </option>
                    );
                  })}
                </select>
              </label>
            ) : (
              <div className="flex items-end pb-2 text-xs text-slate-500 dark:text-slate-400">
                {cat === 'free_time'
                  ? isSi
                    ? 'නිදහස් වේලාව දඩ නොමැතිව ස්ථාවරව පවතී.'
                    : 'Free time stays anchored with 0 XP penalties.'
                  : cat === 'hobby'
                    ? isSi
                      ? 'මඟහැරුණද දඩ නොමැතිව විනෝදාංශ ලකුණු හිමිවේ.'
                      : 'Hobbies earn XP without lock penalties if skipped.'
                    : isSi
                      ? 'හොඳම පවතින කාල කවුළුවට ස්වයංක්‍රීයව එක් කෙරේ.'
                      : 'Scheduled into your best available window.'}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {isClassBlock
                ? isSi
                  ? 'කාලසීමාව (පැ 1 – 10)'
                  : 'Duration (1h – 10h)'
                : isSi
                  ? 'කාලසීමාව (මිනි)'
                  : 'Duration (min)'}
              {isClassBlock ? (
                <select
                  value={Math.max(60, Math.min(600, Math.round(durMin / 30) * 30))}
                  onChange={(e) => setDurMin(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-lg border border-slate-300/70 bg-white/80 px-3 py-2 font-mono text-sm text-slate-900 focus:border-[var(--accent-primary)] focus:outline-none dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                >
                  {Array.from({ length: 19 }, (_, i) => 60 + i * 30).map((m) => {
                    const hrs = m / 60;
                    const hrsFmt = Number.isInteger(hrs) ? `${hrs}` : hrs.toFixed(1);
                    return (
                      <option key={m} value={m}>
                        {hrsFmt}{t('common.hoursShort')} ({m}{t('common.minutesShort')})
                      </option>
                    );
                  })}
                </select>
              ) : (
                <input
                  type="number"
                  min={15}
                  max={360}
                  step={5}
                  value={durMin}
                  onChange={(e) => setDurMin(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-lg border border-slate-300/70 bg-white/80 px-3 py-2 font-mono text-sm text-slate-900 focus:border-[var(--accent-primary)] focus:outline-none dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                />
              )}
            </label>

            <div className="text-xs font-medium text-slate-700 dark:text-slate-300 sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {isSi ? 'ආරම්භක වේලාව' : 'Start Time'} (
                  {isToday
                    ? isSi
                      ? 'හිස් නම් දැන් සිට'
                      : 'blank = from Now'
                    : isSi
                      ? 'විකල්ප'
                      : 'optional'}
                  )
                </span>
                {isToday && (
                  <button
                    type="button"
                    onClick={handleSetNow}
                    className="accent-text inline-flex items-center gap-1 font-mono text-[11px] font-semibold hover:underline"
                  >
                    <Clock className="h-3 w-3" />
                    {isSi ? 'දැන් වේලාව යොදන්න' : 'Sync to Now'}
                  </button>
                )}
              </div>
              <div className="mt-1.5 flex items-center gap-3">
                <input
                  type="time"
                  value={startStr}
                  onChange={(e) => {
                    const val = e.target.value;
                    setStartStr(val);
                    setPin(Boolean(val));
                  }}
                  className="min-w-0 flex-1 rounded-lg border border-slate-300/70 bg-white/80 px-3 py-2 font-mono text-sm text-slate-900 focus:border-[var(--accent-primary)] focus:outline-none dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-3 border-t border-slate-200/60 pt-4 dark:border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="glass-subtle rounded-lg px-4 py-2 text-xs font-medium text-slate-700 hover:brightness-110 dark:text-slate-200"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap shrink-0"
            >
              {isSi ? 'එක් කර කාල සටහන සකසන්න' : 'Add & Pack Schedule'}
            </button>
          </div>
      </form>
    </AppDialog>
  );
};

