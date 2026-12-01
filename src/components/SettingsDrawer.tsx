import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Clock,
  Compass,
  Copy,
  Crosshair,
  Download,
  Eye,
  Film,
  FolderOpen,
  GraduationCap,
  Layers,
  LayoutTemplate,
  ListFilter,
  Monitor,
  MousePointer,
  Palette,
  PanelBottom,
  Play,
  Plus,
  RotateCcw,
  Save,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  Upload,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { processAvatarImageFile } from '../lib/avatar.ts';
import type {
  AccentId,
  AnimationLevel,
  ClickSparkColorId,
  ClockFormatPreset,
  CornerRadiusPreset,
  CursorStyleId,
  CustomGlowItem,
  DockScope,
  FocusMode,
  FontPresetId,
  IntensityMode,
  InterfaceStyleId,
  MenuBarConfig,
  PlanConfig,
  ThemeId,
  UiAppearanceSettings,
  UiDensityPreset,
  UserProfile,
  VideoWallpaperItem,
  WallpaperId,
  WorklogDB,
} from '../types.ts';
import {
  ACCENTS,
  DEFAULT_APPEARANCE,
  INTERFACE_STYLES,
  THEMES,
  WALLPAPERS,
  buildStarterW3cTokensJson,
  getAccentMetaI18n,
  getInterfaceStyleMetaI18n,
  getThemeMetaI18n,
  getWallpaperMetaI18n,
  parseW3cTokensJson,
} from '../lib/themes.ts';
import { TOOL_PLUGINS } from '../tools/index.ts';
import {
  clearEventLog,
  formatEventLogText,
  getEventLog,
  subscribeEventLog,
  type EventLogCategory,
  type EventLogEntry,
} from '../lib/trustAndGraph.ts';
import {
  clearAllLocalVideos,
  deleteLocalVideo,
  extractVideoFilesFromDrop,
  saveLocalVideoFiles,
} from '../lib/videoStore.ts';
import { type I18nKey, getSubjectLabelI18n, useI18n } from '../lib/i18n.ts';
import { AppSelect, AppSwitch } from './ui.tsx';

interface SettingsDrawerProps {
  appearance: UiAppearanceSettings;
  db: WorklogDB;
  plan?: PlanConfig;
  syllabusRaw?: unknown;
  hasCustomPlan?: boolean;
  hasCustomSyllabus?: boolean;
  hasUnsavedChanges?: boolean;
  isSavingWorkspace?: boolean;
  onToggleAutosave?: (enabled: boolean) => void;
  onSaveWorkspaceNow?: () => Promise<boolean> | void;
  onImportSeparateFile?: (
    kind: 'data' | 'plan' | 'syllabus',
    raw: unknown
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpdateAppearance: (patch: Partial<UiAppearanceSettings>) => void;
  onResetAppearance: () => void;
  onResetLogs: () => void;
  onResetPlans: () => void;
  onResetSeed: () => void;
  onUpdateWorkspaceDefaults: (patch: {
    soundMuted?: boolean;
    intensity?: IntensityMode;
    focus?: FocusMode;
    breakMin?: number;
    sleepCutoffMin?: number;
  }) => void;
  onUpdateUserProfile: (patch: UserProfile | null) => void;
  onReplayTour: () => void;
  onOpenSetupModal: () => void;
  onClose: () => void;
  initialSection?: SettingsSection;
}

export type SettingsSection = 'wallpapers' | 'themes' | 'workspace';

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  appearance,
  db,
  plan,
  syllabusRaw,
  hasCustomPlan,
  hasCustomSyllabus,
  hasUnsavedChanges,
  isSavingWorkspace,
  onToggleAutosave,
  onSaveWorkspaceNow,
  onImportSeparateFile,
  onUpdateAppearance,
  onResetAppearance,
  onResetLogs,
  onResetPlans,
  onResetSeed,
  onUpdateWorkspaceDefaults,
  onUpdateUserProfile,
  onReplayTour,
  onOpenSetupModal,
  onClose,
  initialSection,
}) => {
  const { lang, t } = useI18n();
  const isSi = lang === 'si';
  const [section, setSection] = useState<SettingsSection>(initialSection || 'wallpapers');
  useEffect(() => {
    if (initialSection) setSection(initialSection);
  }, [initialSection]);
  const [importErrorMsg, setImportErrorMsg] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [videoNameInput, setVideoNameInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [replaceOnFolder, setReplaceOnFolder] = useState(true);
  const [dragOver, setDragOver] = useState(false);
  const [resetTarget, setResetTarget] = useState<'logs' | 'plans' | 'seed'>('logs');
  const [confirmReset, setConfirmReset] = useState(false);
  const [themeFilter, setThemeFilter] = useState<'all' | 'dark' | 'light'>('all');
  const [eventLogEntries, setEventLogEntries] = useState<EventLogEntry[]>(() => getEventLog());
  const [eventCategoryFilter, setEventCategoryFilter] = useState<'all' | EventLogCategory>('all');
  const [copiedEvents, setCopiedEvents] = useState(false);
  const [tokensFileError, setTokensFileError] = useState<string | null>(null);
  const [newGlowColor, setNewGlowColor] = useState('#3b82f6');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const tokensFileInputRef = useRef<HTMLInputElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setEventLogEntries(getEventLog());
    return subscribeEventLog(() => setEventLogEntries(getEventLog()));
  }, []);

  const allThemes = Object.values(THEMES);
  const themeList = allThemes.filter((t) =>
    themeFilter === 'all' ? true : themeFilter === 'dark' ? t.isDark : !t.isDark
  );
  const accentList = Object.values(ACCENTS);
  const playlist = appearance.videoPlaylist || [];

  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute('webkitdirectory', '');
      folderInputRef.current.setAttribute('directory', '');
    }
  }, [section]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleUploadFiles = async (files: FileList | File[] | null, replaceExisting = false) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      if (replaceExisting) {
        await clearAllLocalVideos();
      }
      const added = await saveLocalVideoFiles(files);
      if (added.length > 0) {
        const nextPlaylist = replaceExisting ? added : [...playlist, ...added];
        onUpdateAppearance({
          wallpaperId: 'video',
          solidMode: false,
          videoPlaylist: nextPlaylist,
          activeVideoId: replaceExisting
            ? added[0].id
            : appearance.activeVideoId || added[0].id,
        });
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (folderInputRef.current) folderInputRef.current.value = '';
    }
  };

  const handleAddVideoUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const url = videoUrlInput.trim();
    if (!url) return;
    const rawName =
      videoNameInput.trim() ||
      url.split('/').pop()?.split('?')[0]?.replace(/\.[^.]+$/, '') ||
      `${isSi ? 'වීඩියෝව' : 'Video'} ${playlist.length + 1}`;
    const item: VideoWallpaperItem = {
      id: `uvid_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      name: rawName.slice(0, 48),
      source: 'url',
      url,
      addedAt: Date.now(),
    };
    const nextPlaylist = [...playlist, item];
    onUpdateAppearance({
      wallpaperId: 'video',
      solidMode: false,
      videoPlaylist: nextPlaylist,
      activeVideoId: appearance.activeVideoId || item.id,
    });
    setVideoUrlInput('');
    setVideoNameInput('');
  };

  const handleRemoveVideo = async (item: VideoWallpaperItem) => {
    if (item.source === 'local') {
      await deleteLocalVideo(item.id);
    }
    const nextPlaylist = playlist.filter((v) => v.id !== item.id);
    const nextActive =
      appearance.activeVideoId === item.id ? nextPlaylist[0]?.id || '' : appearance.activeVideoId;
    onUpdateAppearance({
      videoPlaylist: nextPlaylist,
      activeVideoId: nextActive,
    });
  };

  const handleClearPlaylist = async () => {
    await clearAllLocalVideos();
    onUpdateAppearance({
      videoPlaylist: [],
      activeVideoId: '',
    });
  };

  const handleUploadTokensFile = async (file: File | null) => {
    if (!file) return;
    setTokensFileError(null);
    try {
      const text = await file.text();
      const rawJson = JSON.parse(text) as unknown;
      const parsed = parseW3cTokensJson(rawJson, file.name);
      if (!parsed.ok) {
        setTokensFileError(parsed.error);
        return;
      }
      onUpdateAppearance({
        interfaceStyle: 'custom',
        customVisualTokens: parsed.tokens,
      });
    } catch (err) {
      setTokensFileError(
        isSi
          ? `වලංගු JSON ගොනුවක් නොවේ: ${String(err)}`
          : `Invalid .tokens.json file: ${String(err)}`
      );
    } finally {
      if (tokensFileInputRef.current) tokensFileInputRef.current.value = '';
    }
  };

  const handleDownloadStarterTokens = () => {
    const content = buildStarterW3cTokensJson();
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'layout.tokens.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    const prevBodyOverscroll = body.style.overscrollBehavior;

    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    body.style.overscrollBehavior = 'none';

    const backdropEl = backdropRef.current;
    const canAncestorScroll = (start: HTMLElement | null, deltaY: number): boolean => {
      let node: HTMLElement | null = start;
      while (node && node !== backdropEl) {
        if (node.scrollHeight > node.clientHeight + 1) {
          const overflowY = window.getComputedStyle(node).overflowY;
          if (overflowY === 'auto' || overflowY === 'scroll') {
            if (deltaY < 0 && node.scrollTop > 0) return true;
            if (deltaY > 0 && node.scrollTop + node.clientHeight < node.scrollHeight - 1) return true;
          }
        }
        node = node.parentElement;
      }
      return false;
    };

    const onBackdropWheel = (e: WheelEvent) => {
      const scrollEl = scrollBodyRef.current;
      const target = e.target as Node | null;
      if (!scrollEl || !target || !scrollEl.contains(target)) {
        e.preventDefault();
        return;
      }
      const targetEl = target instanceof HTMLElement ? target : target.parentElement;
      if (!canAncestorScroll(targetEl, e.deltaY)) {
        e.preventDefault();
      }
    };

    const onBackdropTouchMove = (e: TouchEvent) => {
      const scrollEl = scrollBodyRef.current;
      const target = e.target as Node | null;
      if (!scrollEl || !target || !scrollEl.contains(target)) {
        e.preventDefault();
      }
    };

    backdropEl?.addEventListener('wheel', onBackdropWheel, { passive: false });
    backdropEl?.addEventListener('touchmove', onBackdropTouchMove, { passive: false });

    return () => {
      backdropEl?.removeEventListener('wheel', onBackdropWheel);
      backdropEl?.removeEventListener('touchmove', onBackdropTouchMove);
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      body.style.overscrollBehavior = prevBodyOverscroll;
    };
  }, []);

  return (
    <div
      ref={backdropRef}
      className="fixed inset-0 z-50 flex justify-end overscroll-none bg-slate-950/55 backdrop-blur-xs"
      onClick={onClose}
    >
      <motion.aside
        role="dialog"
        aria-modal="true"
        initial={appearance.animations === 'reduced' ? false : { x: '100%' }}
        animate={{ x: 0 }}
        exit={appearance.animations === 'reduced' ? undefined : { x: '100%' }}
        transition={{ type: 'spring', stiffness: 360, damping: 34 }}
        onClick={(e) => e.stopPropagation()}
        className="glass-overlay flex h-full w-full max-w-2xl flex-col rounded-none border-l border-y-0 border-r-0 shadow-2xl"
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200/60 px-6 py-4 dark:border-white/10">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {isSi ? `${t('brand.full')} සැකසුම්` : `${t('brand.full')} Settings`}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isSi
                ? 'පසුබිම, පෙනුම, කර්සරය, ඩොක් හා වැඩබිම'
                : 'Backdrop, appearance, cursor, dock & workspace'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onResetAppearance}
              className="glass-subtle inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-700 hover:brightness-110 dark:text-slate-200 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {isSi ? 'පෙනුම යළි සකසන්න' : 'Reset UI'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              className="glass-subtle rounded-lg p-2 text-slate-600 hover:brightness-110 dark:text-slate-300"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Settings Navigation Tabs */}
        <div className="border-b border-slate-200/60 px-6 py-3 dark:border-white/10">
          <div className="glass-subtle grid grid-cols-3 gap-1 rounded-xl p-1">
            {(
              [
                ['wallpapers', isSi ? 'පසුබිම' : 'Backdrop', Film],
                ['themes', isSi ? 'පෙනුම' : 'Appearance', Palette],
                ['workspace', isSi ? 'වැඩබිම' : 'Workspace', Sliders],
              ] as Array<[SettingsSection, string, React.ComponentType<{ className?: string }>]>
            ).map(([id, label, Icon]) => {
              const active = section === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSection(id)}
                  className={`relative inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors focus:outline-none whitespace-nowrap ${
                    active
                      ? 'text-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={appearance.animations === 'reduced' ? undefined : 'settings-nav-pill'}
                      className="absolute inset-0 rounded-lg bg-white shadow-xs dark:bg-white/15"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-2">
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Content */}
        <div
          ref={scrollBodyRef}
          className="flex-1 space-y-6 overflow-y-auto overscroll-contain px-6 py-5"
        >
          {section === 'wallpapers' && (
            <>
              {/* Live Video Wallpaper Studio */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <Film className="h-4 w-4 accent-text" />
                    <span>
                      {isSi
                        ? `සජීවී වීඩියෝ (${playlist.length})`
                        : `Live Video (${playlist.length})`}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAppearance({
                          wallpaperId: 'video',
                          solidMode: false,
                        })
                      }
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                        appearance.wallpaperId === 'video' && !appearance.solidMode
                          ? 'accent-btn'
                          : 'glass-subtle text-slate-700 hover:brightness-110 dark:text-slate-200'
                      }`}
                    >
                      {appearance.wallpaperId === 'video'
                        ? isSi
                          ? 'වීඩියෝව සක්‍රීයයි'
                          : 'Video Active'
                        : isSi
                          ? 'වීඩියෝ පසුබිම සක්‍රීය කරන්න'
                          : 'Enable Video Backdrop'}
                    </button>
                  </div>
                </div>

                {/* Upload Dropzone + Folder & File Selectors */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={async (e) => {
                    e.preventDefault();
                    setDragOver(false);
                    const extracted = await extractVideoFilesFromDrop(e.dataTransfer);
                    await handleUploadFiles(extracted, false);
                  }}
                  className={`rounded-xl border border-dashed p-4 transition-colors ${
                    dragOver
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'border-slate-300/80 dark:border-white/15'
                  }`}
                >
                  <input
                    ref={folderInputRef}
                    type="file"
                    accept="video/*,.mp4,.webm,.mov,.m4v,.ogv"
                    multiple
                    onChange={(e) => handleUploadFiles(e.target.files, replaceOnFolder)}
                    className="hidden"
                  />
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="video/*,.mp4,.webm,.mov,.m4v,.ogv"
                    multiple
                    onChange={(e) => handleUploadFiles(e.target.files, false)}
                    className="hidden"
                  />
                  <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
                    <div className="text-center sm:text-left">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {isSi
                          ? 'වීඩියෝ ගොනු කළඹක් තෝරන්න (හෝ ගොනු මෙහි ඇද දමන්න)'
                          : 'Select a Video Folder (or drop folder / files here)'}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {isSi
                          ? 'ඔබගේ කළඹේ ඇති සියලුම වීඩියෝ ගොනු දේශීය බ්‍රවුසර ගබඩාවට පූරණය කරයි'
                          : 'Loads all MP4, WebM, MOV videos from your folder into local browser storage'}
                      </div>
                      <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={replaceOnFolder}
                          onChange={(e) => setReplaceOnFolder(e.target.checked)}
                          className="accent-[var(--accent-primary)]"
                        />
                        <span>
                          {isSi
                            ? 'කළඹක් තෝරන විට වත්මන් ධාවන ලැයිස්තුව ප්‍රතිස්ථාපනය කරන්න'
                            : 'Replace current playlist when picking a folder'}
                        </span>
                      </label>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => folderInputRef.current?.click()}
                        className="accent-btn inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        {uploading
                          ? isSi
                            ? 'පරිලෝකනය වෙමින්...'
                            : 'Scanning...'
                          : isSi
                            ? 'කළඹ තෝරන්න'
                            : 'Select Folder'}
                      </button>
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => fileInputRef.current?.click()}
                        className="glass-subtle inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-slate-800 hover:brightness-110 dark:text-slate-100 whitespace-nowrap shrink-0"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {isSi ? 'ගොනු' : 'Files'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Add Remote Video URL */}
                <form onSubmit={handleAddVideoUrl} className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="url"
                    value={videoUrlInput}
                    onChange={(e) => setVideoUrlInput(e.target.value)}
                    placeholder={
                      isSi
                        ? 'සෘජු වීඩියෝ සබැඳිය ඇතුළත් කරන්න'
                        : 'Direct video URL (https://.../background.mp4)'
                    }
                    className="glass-subtle flex-1 rounded-lg px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                  <input
                    type="text"
                    value={videoNameInput}
                    onChange={(e) => setVideoNameInput(e.target.value)}
                    placeholder={isSi ? 'නාමය (විකල්ප)' : 'Label (optional)'}
                    className="glass-subtle sm:w-36 rounded-lg px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                  <button
                    type="submit"
                    className="glass-subtle inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-slate-800 hover:brightness-110 dark:text-slate-100 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {isSi ? 'සබැඳිය එක් කරන්න' : 'Add URL'}
                  </button>
                </form>

                {/* Playback & Rotation Controls */}
                <div className="glass-subtle space-y-4 rounded-xl p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-1 rounded-lg bg-slate-200/60 p-1 dark:bg-slate-950/60">
                      {(
                        [
                          ['rotate', isSi ? 'ලැයිස්තුව මාරු කරන්න' : 'Rotate Playlist'],
                          ['single', isSi ? 'තනි පුනරාවර්තනය' : 'Single Loop'],
                        ] as const
                      ).map(([modeKey, modeLbl]) => {
                        const active =
                          modeKey === 'single'
                            ? appearance.videoMode === 'single'
                            : appearance.videoMode !== 'single';
                        return (
                          <button
                            key={modeKey}
                            type="button"
                            onClick={() => onUpdateAppearance({ videoMode: modeKey })}
                            className={`relative rounded-md px-3 py-1.5 text-xs font-semibold transition-colors focus:outline-none whitespace-nowrap ${
                              active
                                ? 'text-slate-900 dark:text-white'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId={appearance.animations === 'reduced' ? undefined : 'settings-video-mode-pill'}
                                className="absolute inset-0 rounded-md bg-white shadow-xs dark:bg-white/15"
                              />
                            )}
                            <span className="relative z-10">{modeLbl}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={playlist.length <= 1}
                        onClick={() => window.dispatchEvent(new CustomEvent('learnos:video-prev'))}
                        title={isSi ? 'පෙර වීඩියෝව' : 'Previous video'}
                        className="glass-subtle rounded-lg p-1.5 text-slate-700 hover:brightness-110 disabled:opacity-40 dark:text-slate-200"
                      >
                        <SkipBack className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={playlist.length <= 1}
                        onClick={() => window.dispatchEvent(new CustomEvent('learnos:video-next'))}
                        title={isSi ? 'ඊළඟ වීඩියෝව' : 'Next video'}
                        className="glass-subtle rounded-lg p-1.5 text-slate-700 hover:brightness-110 disabled:opacity-40 dark:text-slate-200"
                      >
                        <SkipForward className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateAppearance({ videoShuffle: !appearance.videoShuffle })}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          appearance.videoShuffle
                            ? 'accent-btn'
                            : 'glass-subtle text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <Shuffle className="h-3.5 w-3.5" />
                        {isSi ? 'අහඹු ලෙස' : 'Shuffle'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateAppearance({ videoMuted: !(appearance.videoMuted !== false) })}
                        className="glass-subtle inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                      >
                        {appearance.videoMuted !== false ? (
                          <>
                            <VolumeX className="h-3.5 w-3.5" />
                            {isSi ? 'නිහඬයි' : 'Muted'}
                          </>
                        ) : (
                          <>
                            <Volume2 className="h-3.5 w-3.5" />
                            {isSi ? 'ශබ්දය සක්‍රීයයි' : 'Sound On'}
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Rotation Interval / Mode */}
                  {appearance.videoMode !== 'single' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/50 pt-3 dark:border-white/10">
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {isSi ? 'වීඩියෝව මාරු කරන්න:' : 'Switch Video:'}
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onUpdateAppearance({ videoRotateOnEnd: true })}
                          className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                            appearance.videoRotateOnEnd
                              ? 'accent-btn'
                              : 'glass-subtle text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {isSi ? 'අවසන් වූ විට' : 'On End'}
                        </button>
                        {[15, 30, 45, 60, 120, 300].map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            onClick={() =>
                              onUpdateAppearance({ videoRotateOnEnd: false, videoRotateSec: sec })
                            }
                            className={`rounded px-2 py-1 font-mono text-xs tabular-nums whitespace-nowrap ${
                              !appearance.videoRotateOnEnd && (appearance.videoRotateSec || 45) === sec
                                ? 'accent-btn'
                                : 'glass-subtle text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {sec >= 60
                              ? `${sec / 60}${t('common.minutesShort')}`
                              : `${sec}${t('common.secondsShort')}`}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Playback Speed + Audio Volume + Video Dimming + Video Blur */}
                  <div className="grid grid-cols-1 gap-3 border-t border-slate-200/50 pt-3 dark:border-white/10 sm:grid-cols-2">
                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                        <span>{isSi ? 'ධාවන වේගය' : 'Playback Speed'}</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {appearance.videoPlaybackRate || 1}×
                        </span>
                      </div>
                      <div className="mt-1.5 flex gap-1">
                        {[0.5, 0.75, 1, 1.25, 1.5].map((rate) => (
                          <button
                            key={rate}
                            type="button"
                            onClick={() => onUpdateAppearance({ videoPlaybackRate: rate })}
                            className={`flex-1 rounded py-1 font-mono text-xs tabular-nums ${
                              (appearance.videoPlaybackRate || 1) === rate
                                ? 'accent-btn'
                                : 'glass-subtle text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {rate}×
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                        <span>{isSi ? 'වීඩියෝ හඬ' : 'Video Volume'}</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {appearance.videoMuted !== false
                            ? isSi
                              ? 'නිහඬයි'
                              : 'Muted'
                            : `${appearance.videoVolume ?? 50}%`}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        disabled={appearance.videoMuted !== false}
                        value={appearance.videoVolume ?? 50}
                        onChange={(e) => onUpdateAppearance({ videoVolume: Number(e.target.value) })}
                        className="mt-2.5 w-full accent-[var(--accent-primary)] disabled:opacity-40"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                        <span>{isSi ? 'වීඩියෝ අඳුරු ආවරණය' : 'Video Dimming Scrim'}</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {appearance.videoDimming ?? 35}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={85}
                        step={5}
                        value={appearance.videoDimming ?? 35}
                        onChange={(e) => onUpdateAppearance({ videoDimming: Number(e.target.value) })}
                        className="mt-2 w-full accent-[var(--accent-primary)]"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                        <span>{isSi ? 'පසුබිම් වීඩියෝ බොඳවීම' : 'Background Video Blur'}</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {appearance.videoBlur ?? 0} {isSi ? 'පික්සල්' : 'px'}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={16}
                        step={1}
                        value={appearance.videoBlur ?? 0}
                        onChange={(e) => onUpdateAppearance({ videoBlur: Number(e.target.value) })}
                        className="mt-2 w-full accent-[var(--accent-primary)]"
                      />
                    </div>
                  </div>
                </div>

                {/* Video Playlist Items */}
                {playlist.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>
                        {isSi
                          ? 'ධාවන ලැයිස්තුව — වහාම වාදනය කිරීමට වීඩියෝවක් මත ක්ලික් කරන්න'
                          : 'Playlist Queue — click any video to play immediately'}
                      </span>
                      <button
                        type="button"
                        onClick={handleClearPlaylist}
                        className="text-rose-500 hover:underline whitespace-nowrap"
                      >
                        {isSi ? 'සියල්ල මකන්න' : 'Clear All'}
                      </button>
                    </div>
                    <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                      {playlist.map((vid, idx) => {
                        const isActive = appearance.activeVideoId === vid.id;
                        return (
                          <div
                            key={vid.id}
                            className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                              isActive
                                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                                : 'glass-subtle'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateAppearance({
                                  wallpaperId: 'video',
                                  solidMode: false,
                                  activeVideoId: vid.id,
                                })
                              }
                              className="flex min-w-0 flex-1 items-center gap-2 text-left"
                            >
                              <Play className="accent-text h-3.5 w-3.5 shrink-0" />
                              <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                                {idx + 1}. {vid.name}
                              </span>
                              <span className="shrink-0 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                ·{' '}
                                {vid.source === 'local'
                                  ? isSi
                                    ? 'දේශීය'
                                    : 'Local'
                                  : isSi
                                    ? 'සබැඳිය'
                                    : 'URL'}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveVideo(vid)}
                              aria-label={isSi ? `${vid.name} ඉවත් කරන්න` : `Remove ${vid.name}`}
                              className="rounded p-1 text-slate-400 hover:text-rose-500"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Built-in Animated Wallpapers + Custom Image */}
              <div className="border-t border-slate-200/60 pt-5 dark:border-white/10">
                <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Monitor className="h-4 w-4 accent-text" />
                  <span>{isSi ? 'පසුබිම' : 'Background'}</span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {WALLPAPERS.map((w) => {
                    const active = appearance.wallpaperId === w.id;
                    const meta = getWallpaperMetaI18n(w.id, lang);
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() =>
                          onUpdateAppearance({
                            wallpaperId: w.id as WallpaperId,
                            solidMode: w.id === 'solid',
                          })
                        }
                        className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                            : 'glass-subtle hover:brightness-110'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {meta.name}
                          </span>
                          {active && <Check className="accent-text h-3.5 w-3.5 shrink-0" />}
                        </div>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {meta.description}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-4">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {isSi
                      ? 'ස්ථිර පසුබිම් රූප සබැඳිය (සජීවී වීඩියෝ නොමැති විට භාවිත වේ)'
                      : 'Static Background Image URL (used when not in Live Video mode)'}
                    <div className="mt-1.5 flex gap-2">
                      <input
                        type="url"
                        value={appearance.customWallpaperUrl || ''}
                        onChange={(e) => onUpdateAppearance({ customWallpaperUrl: e.target.value })}
                        placeholder={
                          isSi
                            ? 'https://example.com/pashubima.jpg'
                            : 'https://example.com/wallpaper.jpg'
                        }
                        className="glass-subtle flex-1 rounded-lg px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
                      />
                      {appearance.customWallpaperUrl && (
                        <button
                          type="button"
                          onClick={() => onUpdateAppearance({ customWallpaperUrl: '' })}
                          className="glass-subtle rounded-lg px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                        >
                          {t('common.clear')}
                        </button>
                      )}
                    </div>
                  </label>
                </div>
              </div>
            </>
          )}

          {section === 'themes' && (
            <>
              {/* Visual Style Selector */}
              <div>
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <LayoutTemplate className="h-4 w-4 accent-text" />
                    <span>{isSi ? 'දෘශ්‍ය ශෛලිය' : 'Visual Style'}</span>
                  </div>
                  <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    {INTERFACE_STYLES.length} {isSi ? 'විකල්ප' : 'styles'}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {INTERFACE_STYLES.map((styleMeta) => {
                    const active = (appearance.interfaceStyle || 'default') === styleMeta.id;
                    const meta = getInterfaceStyleMetaI18n(styleMeta.id, lang);
                    return (
                      <button
                        key={styleMeta.id}
                        type="button"
                        onClick={() =>
                          onUpdateAppearance({ interfaceStyle: styleMeta.id as InterfaceStyleId })
                        }
                        className={`flex flex-col justify-between rounded-xl border p-3 text-left transition-all focus:outline-none ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                            : 'glass-subtle hover:brightness-110'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {meta.name}
                          </span>
                          {active && <Check className="accent-text h-3.5 w-3.5 shrink-0" />}
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                          {meta.description}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {/* Custom W3C Design Tokens (.tokens.json) Upload Panel */}
                {(appearance.interfaceStyle === 'custom' || appearance.customVisualTokens) && (
                  <div className="glass-subtle mt-3 rounded-xl border p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {isSi
                            ? 'W3C Design Tokens (.tokens.json)'
                            : 'W3C Design Tokens (.tokens.json)'}
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {isSi
                            ? 'W3C Format ($value / $type) පිරිසැලසුම් ගොනුවක් උඩුගත කර වර්ණ, වටකුරු බව, බොඳවීම හා අකුරු යොදන්න.'
                            : 'Upload a W3C Design Tokens JSON file ($value / $type) to customize surfaces, radius, blur, shadows, accent & fonts.'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <input
                          ref={tokensFileInputRef}
                          type="file"
                          accept=".json,.tokens.json,application/json"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0] || null;
                            void handleUploadTokensFile(file);
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => tokensFileInputRef.current?.click()}
                          className="accent-btn inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          <span>{isSi ? '.tokens.json උඩුගත කරන්න' : 'Upload .tokens.json'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleDownloadStarterTokens}
                          className="glass-panel inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:brightness-110 dark:text-slate-200 whitespace-nowrap"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>{isSi ? 'ආදර්ශ ගොනුව' : 'Starter Template'}</span>
                        </button>
                      </div>
                    </div>

                    {tokensFileError && (
                      <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-600 dark:text-rose-300">
                        {tokensFileError}
                      </div>
                    )}

                    {appearance.customVisualTokens ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/60 bg-white/40 px-3 py-2 text-xs dark:border-white/10 dark:bg-black/20">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="flex items-center gap-1 shrink-0">
                            {appearance.customVisualTokens.bgCanvas && (
                              <span
                                className="h-3 w-3 rounded-full border border-white/30"
                                title={`canvas: ${appearance.customVisualTokens.bgCanvas}`}
                                style={{ background: appearance.customVisualTokens.bgCanvas }}
                              />
                            )}
                            {appearance.customVisualTokens.glassSurface && (
                              <span
                                className="h-3 w-3 rounded-full border border-white/30"
                                title={`surface: ${appearance.customVisualTokens.glassSurface}`}
                                style={{ background: appearance.customVisualTokens.glassSurface }}
                              />
                            )}
                            {appearance.customVisualTokens.accentPrimary && (
                              <span
                                className="h-3 w-3 rounded-full border border-white/30"
                                title={`accent: ${appearance.customVisualTokens.accentPrimary}`}
                                style={{ background: appearance.customVisualTokens.accentPrimary }}
                              />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                              {appearance.customVisualTokens.fileName}
                            </div>
                            <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                              {appearance.customVisualTokens.tokenCount} tokens
                              {appearance.customVisualTokens.glassRadius
                                ? ` · r=${appearance.customVisualTokens.glassRadius}`
                                : ''}
                              {appearance.customVisualTokens.glassBlur
                                ? ` · blur=${appearance.customVisualTokens.glassBlur}`
                                : ''}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {appearance.interfaceStyle !== 'custom' && (
                            <button
                              type="button"
                              onClick={() => onUpdateAppearance({ interfaceStyle: 'custom' })}
                              className="text-[11px] font-semibold accent-text hover:underline"
                            >
                              {isSi ? 'යොදන්න' : 'Apply'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setTokensFileError(null);
                              onUpdateAppearance({
                                customVisualTokens: undefined,
                                interfaceStyle:
                                  appearance.interfaceStyle === 'custom'
                                    ? 'default'
                                    : appearance.interfaceStyle,
                              });
                            }}
                            className="inline-flex items-center gap-1 text-[11px] text-rose-500 hover:underline"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>{t('common.clear')}</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isSi
                          ? 'තවම .tokens.json ගොනුවක් උඩුගත කර නැත. "Starter Template" බාගත කර හෝ ඔබේ ගොනුව උඩුගත කරන්න.'
                          : 'No token file loaded yet. Upload your .tokens.json file or download the starter template.'}
                      </div>
                    )}
                  </div>
                )}

                {/* Manual Ambient Color Glows Builder */}
                {(() => {
                  const glows = appearance.customGlows || [];
                  const maxGlows = 8;
                  const presetColors = [
                    '#3b82f6',
                    '#10b981',
                    '#8b5cf6',
                    '#f43f5e',
                    '#f59e0b',
                    '#06b6d4',
                    '#ec4899',
                    '#84cc16',
                  ];
                  const addGlow = (color: string) => {
                    if (glows.length >= maxGlows) return;
                    const idx = glows.length;
                    const defaultSpots = [
                      { x: 18, y: 22, size: 54 },
                      { x: 82, y: 28, size: 52 },
                      { x: 52, y: 78, size: 58 },
                      { x: 24, y: 74, size: 48 },
                      { x: 76, y: 76, size: 50 },
                      { x: 50, y: 20, size: 46 },
                      { x: 12, y: 50, size: 48 },
                      { x: 88, y: 52, size: 48 },
                    ];
                    const spot = defaultSpots[idx % defaultSpots.length];
                    const next: CustomGlowItem = {
                      id: `glow_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
                      color,
                      opacity: 42,
                      size: spot.size,
                      x: spot.x,
                      y: spot.y,
                    };
                    onUpdateAppearance({ customGlows: [...glows, next] });
                  };
                  const updateGlow = (id: string, patch: Partial<CustomGlowItem>) => {
                    onUpdateAppearance({
                      customGlows: glows.map((g) => (g.id === id ? { ...g, ...patch } : g)),
                    });
                  };
                  const removeGlow = (id: string) => {
                    onUpdateAppearance({
                      customGlows: glows.filter((g) => g.id !== id),
                    });
                  };
                  const addTrio = () => {
                    onUpdateAppearance({
                      customGlows: [
                        { id: `glow_${Date.now().toString(36)}_1`, color: '#3b82f6', opacity: 42, size: 56, x: 18, y: 20 },
                        { id: `glow_${Date.now().toString(36)}_2`, color: '#8b5cf6', opacity: 38, size: 54, x: 82, y: 26 },
                        { id: `glow_${Date.now().toString(36)}_3`, color: '#06b6d4', opacity: 34, size: 58, x: 52, y: 80 },
                      ],
                    });
                  };

                  return (
                    <div className="glass-subtle mt-3 rounded-xl border p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                            <Sparkles className="h-3.5 w-3.5 accent-text" />
                            <span>{isSi ? 'පසුබිම් වර්ණ දීප්ති (Ambient Glows)' : 'Ambient Color Glows'}</span>
                            <span className="font-mono text-[10px] font-normal text-slate-500 dark:text-slate-400">
                              {glows.length}/{maxGlows}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {isSi
                              ? 'ඕනෑම දෘශ්‍ය ශෛලියක් පිටුපසින් අභිරුචි වර්ණ දීප්ති බෝල එක් කර පිහිටීම හා ප්‍රමාණය සකසන්න.'
                              : 'Add manual colored glow blobs behind panels in any visual style and tune position, size, and intensity.'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={addTrio}
                            className="glass-panel rounded-lg px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:brightness-110 dark:text-slate-200 whitespace-nowrap"
                          >
                            {isSi ? 'ත්‍රිත්ව පෙරසැකසුම' : 'Add Trio'}
                          </button>
                          {glows.length > 0 && (
                            <button
                              type="button"
                              onClick={() => onUpdateAppearance({ customGlows: [] })}
                              className="glass-panel rounded-lg px-2.5 py-1 text-[11px] font-medium text-rose-500 hover:brightness-110 whitespace-nowrap"
                            >
                              {t('common.clear')}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Quick Color Palette + Custom Picker */}
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {presetColors.map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              disabled={glows.length >= maxGlows}
                              onClick={() => addGlow(hex)}
                              title={isSi ? `${hex} දීප්තිය එක් කරන්න` : `Add ${hex} glow`}
                              aria-label={`Add ${hex} glow`}
                              className="h-6 w-6 rounded-full border border-white/40 shadow-xs transition-transform hover:scale-110 disabled:cursor-not-allowed disabled:opacity-40"
                              style={{
                                background: hex,
                                boxShadow: `0 0 10px ${hex}66`,
                              }}
                            />
                          ))}
                        </div>
                        <div className="flex items-center gap-1.5 pl-1">
                          <input
                            type="color"
                            value={newGlowColor}
                            onChange={(e) => setNewGlowColor(e.target.value)}
                            aria-label={isSi ? 'අභිරුචි දීප්ති වර්ණය' : 'Custom glow color'}
                            className="h-7 w-8 cursor-pointer rounded border border-slate-300/60 bg-transparent p-0.5 dark:border-white/15"
                          />
                          <button
                            type="button"
                            disabled={glows.length >= maxGlows}
                            onClick={() => addGlow(newGlowColor)}
                            className="accent-btn inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                          >
                            <Plus className="h-3 w-3" />
                            <span>{isSi ? 'දීප්තියක් එක් කරන්න' : 'Add Glow'}</span>
                          </button>
                        </div>
                      </div>

                      {/* Active Glows List */}
                      {glows.length > 0 && (
                        <div className="space-y-2 pt-1">
                          {glows.map((glow, idx) => (
                            <div
                              key={glow.id}
                              className="rounded-xl border border-slate-200/60 bg-white/40 p-2.5 dark:border-white/10 dark:bg-black/20"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <input
                                    type="color"
                                    value={glow.color}
                                    onChange={(e) => updateGlow(glow.id, { color: e.target.value })}
                                    aria-label={isSi ? `දීප්තිය ${idx + 1} වර්ණය` : `Glow ${idx + 1} color`}
                                    className="h-6 w-7 cursor-pointer rounded border border-slate-300/60 bg-transparent p-0.5 dark:border-white/15"
                                  />
                                  <span className="font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                                    #{idx + 1} · {glow.color.toUpperCase()}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => removeGlow(glow.id)}
                                  aria-label={isSi ? `දීප්තිය ${idx + 1} ඉවත් කරන්න` : `Remove glow ${idx + 1}`}
                                  className="rounded p-1 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4">
                                <label className="text-[10px] text-slate-600 dark:text-slate-300">
                                  <div className="flex justify-between font-mono tabular-nums">
                                    <span>{isSi ? 'තීව්‍රතාව' : 'Opacity'}</span>
                                    <span>{glow.opacity}%</span>
                                  </div>
                                  <input
                                    type="range"
                                    min={10}
                                    max={80}
                                    value={glow.opacity}
                                    onChange={(e) =>
                                      updateGlow(glow.id, { opacity: Number(e.target.value) })
                                    }
                                    className="mt-1 w-full"
                                  />
                                </label>
                                <label className="text-[10px] text-slate-600 dark:text-slate-300">
                                  <div className="flex justify-between font-mono tabular-nums">
                                    <span>{isSi ? 'ප්‍රමාණය' : 'Size'}</span>
                                    <span>{glow.size}%</span>
                                  </div>
                                  <input
                                    type="range"
                                    min={25}
                                    max={90}
                                    value={glow.size}
                                    onChange={(e) =>
                                      updateGlow(glow.id, { size: Number(e.target.value) })
                                    }
                                    className="mt-1 w-full"
                                  />
                                </label>
                                <label className="text-[10px] text-slate-600 dark:text-slate-300">
                                  <div className="flex justify-between font-mono tabular-nums">
                                    <span>X</span>
                                    <span>{glow.x}%</span>
                                  </div>
                                  <input
                                    type="range"
                                    min={5}
                                    max={95}
                                    value={glow.x}
                                    onChange={(e) =>
                                      updateGlow(glow.id, { x: Number(e.target.value) })
                                    }
                                    className="mt-1 w-full"
                                  />
                                </label>
                                <label className="text-[10px] text-slate-600 dark:text-slate-300">
                                  <div className="flex justify-between font-mono tabular-nums">
                                    <span>Y</span>
                                    <span>{glow.y}%</span>
                                  </div>
                                  <input
                                    type="range"
                                    min={5}
                                    max={95}
                                    value={glow.y}
                                    onChange={(e) =>
                                      updateGlow(glow.id, { y: Number(e.target.value) })
                                    }
                                    className="mt-1 w-full"
                                  />
                                </label>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* One-Click Mood Presets */}
              <div className="border-t border-slate-200/60 pt-4 dark:border-white/10">
                <div className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Sparkles className="h-4 w-4 accent-text" />
                  <span>{isSi ? 'පෙරසැකසුම්' : 'Presets'}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      {
                        id: 'midnight',
                        label: isSi ? 'මධ්‍යම රාත්‍රී වීදුරු' : 'Midnight Glass',
                        sub: isSi ? 'ඔබ්සිඩියන් · පැහැදිලි දාර' : 'Obsidian · Crisp rim',
                        patch: {
                          interfaceStyle: 'default' as InterfaceStyleId,
                          themeId: 'obsidian' as ThemeId,
                          accentId: 'blue' as AccentId,
                          customAccentHex: '',
                          solidMode: false,
                          glassBlur: 18,
                          cardOpacity: 78,
                          borderStrength: 50,
                          specularRim: true,
                          fontPreset: 'outfit' as FontPresetId,
                        },
                      },
                      {
                        id: 'cinema',
                        label: isSi ? 'සිනමා අඳුරු' : 'Cinema Dark',
                        sub: isSi ? 'ටෝකියෝ · ගැඹුරු බොඳවීම' : 'Tokyo · Deep blur',
                        patch: {
                          interfaceStyle: 'default' as InterfaceStyleId,
                          themeId: 'tokyo' as ThemeId,
                          accentId: 'violet' as AccentId,
                          customAccentHex: '',
                          solidMode: false,
                          glassBlur: 24,
                          cardOpacity: 66,
                          borderStrength: 65,
                          specularRim: true,
                          fontPreset: 'jakarta' as FontPresetId,
                        },
                      },
                      {
                        id: 'minimal',
                        label: isSi ? 'සරල තීන්ත' : 'Minimal Ink',
                        sub: isSi ? 'ඒකවර්ණ · සරල මැට්' : 'Mono Ink · Clean matte',
                        patch: {
                          interfaceStyle: 'mono_ink' as InterfaceStyleId,
                          themeId: 'nord' as ThemeId,
                          accentId: 'cyan' as AccentId,
                          customAccentHex: '',
                          solidMode: true,
                          glassBlur: 0,
                          cardOpacity: 96,
                          borderStrength: 35,
                          specularRim: false,
                          fontPreset: 'mono' as FontPresetId,
                        },
                      },
                      {
                        id: 'daylight',
                        label: isSi ? 'දිවා ස්ටුඩියෝ' : 'Daylight Studio',
                        sub: isSi ? 'හිම · සංස්කරණ පෙනුම' : 'Frost · Editorial',
                        patch: {
                          interfaceStyle: 'default' as InterfaceStyleId,
                          themeId: 'daylight' as ThemeId,
                          accentId: 'blue' as AccentId,
                          customAccentHex: '',
                          solidMode: false,
                          glassBlur: 16,
                          cardOpacity: 82,
                          borderStrength: 45,
                          specularRim: true,
                          fontPreset: 'editorial' as FontPresetId,
                        },
                      },
                    ]
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onUpdateAppearance(p.patch)}
                      className="glass-subtle rounded-xl border p-2.5 text-left transition-all hover:brightness-110"
                    >
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
                        {p.label}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {p.sub}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Compact Color Themes */}
              <div className="border-t border-slate-200/60 pt-4 dark:border-white/10">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <Palette className="h-4 w-4 accent-text" />
                    <span>
                      {isSi ? `තේමා (${allThemes.length})` : `Themes (${allThemes.length})`}
                    </span>
                  </div>
                  <div className="glass-subtle flex items-center gap-1 rounded-lg p-1 text-xs">
                    {(
                      [
                        ['all', isSi ? `සියල්ල (${allThemes.length})` : `All (${allThemes.length})`],
                        [
                          'dark',
                          isSi
                            ? `අඳුරු (${allThemes.filter((x) => x.isDark).length})`
                            : `Dark (${allThemes.filter((x) => x.isDark).length})`,
                        ],
                        [
                          'light',
                          isSi
                            ? `ආලෝක (${allThemes.filter((x) => !x.isDark).length})`
                            : `Light (${allThemes.filter((x) => !x.isDark).length})`,
                        ],
                      ] as const
                    ).map(([k, lbl]) => {
                      const active = themeFilter === k;
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setThemeFilter(k)}
                          className={`relative rounded-md px-2.5 py-1 font-medium transition-colors focus:outline-none whitespace-nowrap ${
                            active
                              ? 'text-slate-900 dark:text-white'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId={appearance.animations === 'reduced' ? undefined : 'settings-theme-filter-pill'}
                              className="absolute inset-0 rounded-md bg-white shadow-xs dark:bg-white/15"
                            />
                          )}
                          <span className="relative z-10">{lbl}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {themeList.map((tm) => {
                    const active = appearance.themeId === tm.id;
                    const meta = getThemeMetaI18n(tm.id as ThemeId, lang);
                    return (
                      <button
                        key={tm.id}
                        type="button"
                        title={meta.subtitle}
                        onClick={() =>
                          onUpdateAppearance({
                            themeId: tm.id as ThemeId,
                            accentId: tm.defaultAccent,
                          })
                        }
                        className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left transition-all focus:outline-none ${
                          active
                            ? 'border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]'
                            : 'border-slate-300/60 hover:brightness-110 dark:border-white/10'
                        }`}
                        style={{
                          backgroundColor: `rgba(${tm.surfaceRgb}, 0.88)`,
                          color: tm.isDark ? '#f8fafc' : '#0f172a',
                        }}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold">{meta.name}</div>
                          <div className="mt-1 flex items-center gap-1">
                            <span
                              className="h-2.5 w-2.5 rounded-full border border-white/20 shrink-0"
                              style={{ backgroundColor: tm.bgHex }}
                            />
                            <span
                              className="h-2.5 w-2.5 rounded-full border border-white/20 shrink-0"
                              style={{ background: tm.wp1 }}
                            />
                            <span
                              className="h-2.5 w-2.5 rounded-full border border-white/20 shrink-0"
                              style={{ background: tm.wp2 }}
                            />
                            <span className="ml-1 font-mono text-[10px] opacity-65">
                              {tm.isDark ? (isSi ? 'අඳුරු' : 'Dark') : isSi ? 'ආලෝක' : 'Light'}
                            </span>
                          </div>
                        </div>
                        {active && <Check className="accent-text h-3.5 w-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Accent Colors */}
              <div className="border-t border-slate-200/60 pt-4 dark:border-white/10">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <Sparkles className="h-4 w-4 accent-text" />
                    <span>{t('settings.accent')}</span>
                  </div>
                  {appearance.customAccentHex && (
                    <button
                      type="button"
                      onClick={() => onUpdateAppearance({ customAccentHex: '' })}
                      className="text-xs font-medium text-slate-500 hover:underline dark:text-slate-400"
                    >
                      {isSi
                        ? `අභිරුචි වර්ණය ඉවත් කරන්න (${appearance.customAccentHex})`
                        : `Reset Custom (${appearance.customAccentHex})`}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {accentList.map((a) => {
                    const active = !appearance.customAccentHex && appearance.accentId === a.id;
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() =>
                          onUpdateAppearance({ accentId: a.id as AccentId, customAccentHex: '' })
                        }
                        className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-slate-900 dark:text-white'
                            : 'glass-subtle text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: a.hoverHex }}
                          />
                          <span className="truncate">{getAccentMetaI18n(a.id as AccentId, lang)}</span>
                        </span>
                        {active && <Check className="accent-text h-3 w-3 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-slate-200/50 px-3 py-2.5 dark:border-white/10">
                  <div>
                    <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      {isSi ? 'අභිරුචි උප වර්ණය' : 'Custom Accent Hex Color'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isSi
                        ? 'බොත්තම්, වළලු හා ප්‍රගති තීරු සඳහා ඕනෑම වර්ණයක් තෝරන්න'
                        : 'Pick any custom highlight hue across buttons, rings & bars'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label={isSi ? 'අභිරුචි උප වර්ණය' : 'Custom accent color'}
                      value={
                        appearance.customAccentHex ||
                        ACCENTS[appearance.accentId]?.hex ||
                        '#2563eb'
                      }
                      onChange={(e) => onUpdateAppearance({ customAccentHex: e.target.value })}
                      className="h-8 w-11 cursor-pointer rounded border border-slate-300/60 bg-transparent p-0.5 dark:border-white/15"
                    />
                  </div>
                </div>
              </div>

              {/* Typography & Font Style */}
              <div className="border-t border-slate-200/60 pt-5 dark:border-white/10">
                <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Type className="h-4 w-4 accent-text" />
                  <span>{isSi ? 'අකුරු විලාසය' : 'Typography'}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      [
                        'outfit',
                        isSi ? 'නවීන ජ්‍යාමිතික' : 'Outfit Modern',
                        isSi ? 'පිරිසිදු නවීන සංදර්ශන අකුරු' : 'Clean geometric display',
                      ],
                      [
                        'jakarta',
                        isSi ? 'ස්ටුඩියෝ පැහැදිලි' : 'Jakarta Studio',
                        isSi ? 'තියුණු පැහැදිලි අතුරුමුහුණත' : 'Tight crisp SaaS UI',
                      ],
                      [
                        'editorial',
                        isSi ? 'සම්භාව්‍ය සිරස්තල' : 'Fraunces Serif',
                        isSi ? 'පුවත්පත් ශෛලියේ මාතෘකා' : 'Editorial headings',
                      ],
                      [
                        'mono',
                        isSi ? 'ඒක-පළල යතුරු' : 'JetBrains Mono',
                        isSi ? 'පර්යන්ත පෙනුම සහිත අකුරු' : 'Full terminal look',
                      ],
                    ] as Array<[FontPresetId, string, string]>
                  ).map(([val, lbl, sub]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onUpdateAppearance({ fontPreset: val })}
                      className={`rounded-xl border p-2.5 text-left transition-colors ${
                        (appearance.fontPreset || 'outfit') === val
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-slate-900 dark:text-white'
                          : 'glass-subtle text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <div className="text-xs font-semibold">{lbl}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {sub}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Glass & Surface Controls */}
              <div className="space-y-4 border-t border-slate-200/60 pt-5 dark:border-white/10">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <Layers className="h-4 w-4 accent-text" />
                    <span>{isSi ? 'වීදුරු හා මතුපිට' : 'Glass & Surface'}</span>
                  </div>
                  <div className="glass-subtle flex items-center gap-1 rounded-lg p-1 shrink-0">
                    {(
                      [
                        [false, isSi ? 'වීදුරු' : 'Glass'],
                        [true, isSi ? 'ඝන' : 'Solid'],
                      ] as const
                    ).map(([solidVal, lbl]) => {
                      const active = Boolean(appearance.solidMode) === solidVal;
                      return (
                        <button
                          key={String(solidVal)}
                          type="button"
                          onClick={() => onUpdateAppearance({ solidMode: solidVal })}
                          className={`relative rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus:outline-none whitespace-nowrap ${
                            active
                              ? 'text-slate-900 dark:text-white'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId={appearance.animations === 'reduced' ? undefined : 'settings-solid-pill'}
                              className="absolute inset-0 rounded-md bg-white shadow-xs dark:bg-white/15"
                            />
                          )}
                          <span className="relative z-10">{lbl}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                      <span>{isSi ? 'වීදුරු බොඳවීම' : 'Glass Blur'}</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {appearance.solidMode
                          ? isSi
                            ? '0 පික්සල්'
                            : '0px'
                          : isSi
                            ? `${appearance.glassBlur} පික්සල්`
                            : `${appearance.glassBlur}px`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={28}
                      step={2}
                      disabled={appearance.solidMode}
                      value={appearance.glassBlur}
                      onChange={(e) => onUpdateAppearance({ glassBlur: Number(e.target.value) })}
                      className="mt-2 w-full accent-[var(--accent-primary)] disabled:opacity-40"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                      <span>{isSi ? 'කාඩ්පත් පාරාන්ධතාව' : 'Card Opacity'}</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {appearance.solidMode ? '98%' : `${appearance.cardOpacity}%`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={50}
                      max={96}
                      step={2}
                      disabled={appearance.solidMode}
                      value={appearance.cardOpacity}
                      onChange={(e) => onUpdateAppearance({ cardOpacity: Number(e.target.value) })}
                      className="mt-2 w-full accent-[var(--accent-primary)] disabled:opacity-40"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                      <span>{isSi ? 'පසුබිම් දීප්තිය' : 'Backdrop Brightness'}</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {appearance.wallpaperOpacity}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={15}
                      max={100}
                      step={5}
                      value={appearance.wallpaperOpacity}
                      onChange={(e) =>
                        onUpdateAppearance({ wallpaperOpacity: Number(e.target.value) })
                      }
                      className="mt-2 w-full accent-[var(--accent-primary)]"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                      <span>{isSi ? 'අකුරු ප්‍රමාණය' : 'Text Scale'}</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {appearance.fontScale || 100}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={88}
                      max={112}
                      step={2}
                      value={appearance.fontScale || 100}
                      onChange={(e) => onUpdateAppearance({ fontScale: Number(e.target.value) })}
                      className="mt-2 w-full accent-[var(--accent-primary)]"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                      <span>{isSi ? 'වීදුරු දාර පැහැදිලි බව' : 'Glass Border Contrast'}</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {appearance.borderStrength ?? 50}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={appearance.borderStrength ?? 50}
                      onChange={(e) =>
                        onUpdateAppearance({ borderStrength: Number(e.target.value) })
                      }
                      className="mt-2 w-full accent-[var(--accent-primary)]"
                    />
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-slate-200/50 px-3 py-2 dark:border-white/10">
                    <div>
                      <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                        {isSi ? 'ඉහළ දාර දිලිසීම' : 'Specular Edge Rim'}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isSi ? 'වීදුරු ඉහළ දාරයේ ආලෝක රේඛාව' : 'Top-edge frosted highlight'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAppearance({ specularRim: !(appearance.specularRim !== false) })
                      }
                      className={`rounded-lg px-3 py-1 text-xs font-semibold whitespace-nowrap shrink-0 ${
                        appearance.specularRim !== false
                          ? 'accent-btn'
                          : 'glass-subtle text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {appearance.specularRim !== false ? t('common.on') : t('common.off')}
                    </button>
                  </div>
                </div>

                {/* Corner Radius, Density & Animations */}
                <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-3">
                  <div>
                    <div className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                      {isSi ? 'කෙළවර වක්‍රතාව' : 'Corner Radius'}
                    </div>
                    <div className="glass-subtle grid grid-cols-3 gap-1 rounded-lg p-1">
                      {(
                        [
                          ['sharp', isSi ? 'තියුණු' : 'Sharp'],
                          ['balanced', isSi ? 'මැද' : 'Mid'],
                          ['soft', isSi ? 'මෘදු' : 'Soft'],
                        ] as Array<[CornerRadiusPreset, string]>
                      ).map(([val, lbl]) => {
                        const active = (appearance.cornerRadius || 'balanced') === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => onUpdateAppearance({ cornerRadius: val })}
                            className={`relative rounded py-1 text-xs font-medium transition-colors focus:outline-none whitespace-nowrap ${
                              active
                                ? 'text-slate-900 dark:text-white'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId={appearance.animations === 'reduced' ? undefined : 'settings-radius-pill'}
                                className="absolute inset-0 rounded bg-white shadow-xs dark:bg-white/15"
                              />
                            )}
                            <span className="relative z-10">{lbl}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                      {isSi ? 'කාඩ්පත් ඝනත්වය' : 'Card Density'}
                    </div>
                    <div className="glass-subtle grid grid-cols-2 gap-1 rounded-lg p-1">
                      {(
                        [
                          ['comfortable', isSi ? 'සුවපහසු' : 'Comfy'],
                          ['compact', isSi ? 'සංයුක්ත' : 'Compact'],
                        ] as Array<[UiDensityPreset, string]>
                      ).map(([val, lbl]) => {
                        const active = (appearance.uiDensity || 'comfortable') === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => onUpdateAppearance({ uiDensity: val })}
                            className={`relative rounded py-1 text-xs font-medium transition-colors focus:outline-none whitespace-nowrap ${
                              active
                                ? 'text-slate-900 dark:text-white'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId={appearance.animations === 'reduced' ? undefined : 'settings-density-pill'}
                                className="absolute inset-0 rounded bg-white shadow-xs dark:bg-white/15"
                              />
                            )}
                            <span className="relative z-10">{lbl}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                      {isSi ? 'චලන ස්වභාවය' : 'Motion Feel'}
                    </div>
                    <div className="glass-subtle grid grid-cols-3 gap-1 rounded-lg p-1">
                      {(
                        [
                          ['expressive', isSi ? 'සජීවී' : 'Pop'],
                          ['smooth', isSi ? 'සුමට' : 'Smooth'],
                          ['reduced', t('common.off')],
                        ] as Array<[AnimationLevel, string]>
                      ).map(([val, lbl]) => {
                        const active = appearance.animations === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => onUpdateAppearance({ animations: val })}
                            className={`relative rounded py-1 text-xs font-medium transition-colors focus:outline-none whitespace-nowrap ${
                              active
                                ? 'text-slate-900 dark:text-white'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId={appearance.animations === 'reduced' ? undefined : 'settings-anim-pill'}
                                className="absolute inset-0 rounded bg-white shadow-xs dark:bg-white/15"
                              />
                            )}
                            <span className="relative z-10">{lbl}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Cursor Style Selector + Smart Snap Options */}
              {(() => {
                const activeCursor: CursorStyleId =
                  appearance.cursorStyle ||
                  (appearance.snapCursor?.enabled ? 'snap' : 'system');
                const sc = {
                  ...(DEFAULT_APPEARANCE.snapCursor!),
                  ...appearance.snapCursor,
                  enabled: activeCursor === 'snap',
                };
                const cursorOptions: Array<{
                  id: CursorStyleId;
                  name: string;
                  desc: string;
                }> = [
                  {
                    id: 'system',
                    name: isSi ? 'පද්ධති කර්සරය' : 'System Default',
                    desc: isSi
                      ? 'මෙහෙයුම් පද්ධතියේ සාමාන්‍ය කර්සරය'
                      : 'Native OS pointer with zero overlay',
                  },
                  {
                    id: 'pointer',
                    name: isSi ? 'මැජික් කර්සරය' : 'Magic Pointer',
                    desc: isSi
                      ? 'වර්ණ දිලිසෙන වෙක්ටර් කර්සරය'
                      : 'Crisp accent vector arrow with active glow',
                  },
                  {
                    id: 'target',
                    name: isSi ? 'ඉලක්ක දර්ශකය' : 'Target Reticle',
                    desc: isSi
                      ? 'බොත්තම් මත ස්වයංක්‍රීයව ස්නැප් වන කොන් හතර'
                      : 'Rotating corner brackets that lock onto controls',
                  },
                  {
                    id: 'ring',
                    name: isSi ? 'වළලු කර්සරය' : 'Halo Ring',
                    desc: isSi
                      ? 'සුමට ප්‍රත්‍යාස්ථ වළල්ල සහ මැද තිත'
                      : 'Smooth damped orbital ring with center dot',
                  },
                  {
                    id: 'snap',
                    name: isSi ? 'ස්මාර්ට් ස්නැප්' : 'Smart Snap',
                    desc: isSi
                      ? 'RBush සිතියම මඟින් පාලන වෙත ඇදී යයි'
                      : 'RBush spatial reticle with magnetic attraction',
                  },
                ];
                return (
                  <div className="space-y-3 border-t border-slate-200/60 pt-5 dark:border-white/10">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      <MousePointer className="accent-text h-4 w-4 shrink-0" />
                      <span>{isSi ? 'කර්සරය' : 'Cursor'}</span>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {cursorOptions.map((opt) => {
                        const active = activeCursor === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              onUpdateAppearance({
                                cursorStyle: opt.id,
                                snapCursor: { ...sc, enabled: opt.id === 'snap' },
                              })
                            }
                            className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all ${
                              active
                                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                                : 'glass-subtle hover:brightness-110'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                {opt.name}
                              </span>
                              {active && <Check className="accent-text h-3.5 w-3.5 shrink-0" />}
                            </div>
                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                              {opt.desc}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    {activeCursor === 'snap' && (
                      <div className="glass-subtle space-y-3 rounded-xl p-4">
                        <div>
                          <div className="mb-1 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                            <span>{isSi ? 'ස්නැප් පරාසය' : 'Snap Range'}</span>
                            <span className="font-mono tabular-nums">{sc.snapRangePx} px</span>
                          </div>
                          <input
                            type="range"
                            min={1}
                            max={24}
                            step={1}
                            value={sc.snapRangePx}
                            onChange={(e) =>
                              onUpdateAppearance({
                                snapCursor: { ...sc, snapRangePx: Number(e.target.value) },
                              })
                            }
                            className="w-full cursor-pointer accent-[var(--accent-primary)]"
                          />
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div>
                            <div className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                              {isSi ? 'සක්‍රීය ආකාරය' : 'Trigger'}
                            </div>
                            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-900/[0.06] p-1 dark:bg-white/[0.06]">
                              {(
                                [
                                  ['always', isSi ? 'චලනය + ඇදීම' : 'Glide & Drag'],
                                  ['drag', isSi ? 'ඇදීම පමණි' : 'Drag Only'],
                                ] as const
                              ).map(([val, lbl]) => {
                                const active = sc.mode === val;
                                return (
                                  <button
                                    key={val}
                                    type="button"
                                    onClick={() =>
                                      onUpdateAppearance({ snapCursor: { ...sc, mode: val } })
                                    }
                                    className={`relative rounded-md py-1 text-xs font-medium transition-colors focus:outline-none whitespace-nowrap ${
                                      active
                                        ? 'text-slate-900 dark:text-white'
                                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                                    }`}
                                  >
                                    {active && (
                                      <motion.span
                                        layoutId={appearance.animations === 'reduced' ? undefined : 'settings-snap-trigger-pill'}
                                        className="absolute inset-0 rounded-md bg-white shadow-xs dark:bg-white/15"
                                      />
                                    )}
                                    <span className="relative z-10">{lbl}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div>
                            <div className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                              {isSi ? 'ආකර්ෂණ බලය' : 'Strength'}
                            </div>
                            <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-900/[0.06] p-1 dark:bg-white/[0.06]">
                              {(
                                [
                                  ['subtle', isSi ? 'මෘදු' : 'Subtle'],
                                  ['balanced', isSi ? 'මධ්‍යම' : 'Balanced'],
                                  ['magnetic', isSi ? 'ප්‍රබල' : 'Magnetic'],
                                ] as const
                              ).map(([val, lbl]) => {
                                const active = sc.strength === val;
                                return (
                                  <button
                                    key={val}
                                    type="button"
                                    onClick={() =>
                                      onUpdateAppearance({ snapCursor: { ...sc, strength: val } })
                                    }
                                    className={`relative rounded-md py-1 text-xs font-medium transition-colors focus:outline-none whitespace-nowrap ${
                                      active
                                        ? 'text-slate-900 dark:text-white'
                                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                                    }`}
                                  >
                                    {active && (
                                      <motion.span
                                        layoutId={appearance.animations === 'reduced' ? undefined : 'settings-snap-strength-pill'}
                                        className="absolute inset-0 rounded-md bg-white shadow-xs dark:bg-white/15"
                                      />
                                    )}
                                    <span className="relative z-10">{lbl}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-3">
                          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/40 px-2.5 py-1.5 dark:border-white/10">
                            <span className="text-xs text-slate-700 dark:text-slate-300">
                              {isSi ? 'කොටු දාරය' : 'Outline'}
                            </span>
                            <AppSwitch
                              checked={sc.showOutline}
                              onCheckedChange={(checked) =>
                                onUpdateAppearance({ snapCursor: { ...sc, showOutline: checked } })
                              }
                              ariaLabel={isSi ? 'කොටු දාරය' : 'Outline'}
                            />
                          </div>

                          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/40 px-2.5 py-1.5 dark:border-white/10">
                            <span className="text-xs text-slate-700 dark:text-slate-300">
                              {isSi ? 'ස්නැප් තිත' : 'Anchor Dot'}
                            </span>
                            <AppSwitch
                              checked={sc.showDot}
                              onCheckedChange={(checked) =>
                                onUpdateAppearance({ snapCursor: { ...sc, showDot: checked } })
                              }
                              ariaLabel={isSi ? 'ස්නැප් තිත' : 'Anchor Dot'}
                            />
                          </div>

                          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/40 px-2.5 py-1.5 dark:border-white/10">
                            <span className="text-xs text-slate-700 dark:text-slate-300">
                              {isSi ? 'දිශා රේඛාව' : 'Guide'}
                            </span>
                            <AppSwitch
                              checked={sc.showGuide}
                              onCheckedChange={(checked) =>
                                onUpdateAppearance({ snapCursor: { ...sc, showGuide: checked } })
                              }
                              ariaLabel={isSi ? 'දිශා රේඛාව' : 'Guide'}
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Click Sparks Controls */}
              {(() => {
                const spark = {
                  ...(DEFAULT_APPEARANCE.clickSpark!),
                  ...appearance.clickSpark,
                };
                const colorChoices: Array<{ id: ClickSparkColorId; label: string; dot: string }> = [
                  { id: 'accent', label: isSi ? 'උප වර්ණය' : 'Accent', dot: 'var(--accent-hover)' },
                  {
                    id: 'rainbow',
                    label: isSi ? 'දේදුනු' : 'Rainbow',
                    dot: 'conic-gradient(from 0deg, #ef4444, #f59e0b, #10b981, #3b82f6, #a855f7, #ef4444)',
                  },
                  { id: 'cyan', label: isSi ? 'නිල්' : 'Cyan', dot: '#22d3ee' },
                  { id: 'emerald', label: isSi ? 'මරකත' : 'Emerald', dot: '#10b981' },
                  { id: 'teal', label: isSi ? 'ටීල්' : 'Teal', dot: '#14b8a6' },
                  { id: 'indigo', label: isSi ? 'ඉන්ඩිගෝ' : 'Indigo', dot: '#6366f1' },
                  { id: 'violet', label: isSi ? 'දම්' : 'Violet', dot: '#8b5cf6' },
                  { id: 'fuchsia', label: isSi ? 'දිලිසෙන රෝස' : 'Fuchsia', dot: '#e879f9' },
                  { id: 'coral', label: isSi ? 'කොරල්' : 'Coral', dot: '#f97316' },
                  { id: 'rose', label: isSi ? 'රෝස' : 'Rose', dot: '#fb7185' },
                  { id: 'gold', label: isSi ? 'රන්' : 'Gold', dot: '#fbbf24' },
                  { id: 'white', label: isSi ? 'සුදු' : 'White', dot: '#f8fafc' },
                  { id: 'custom', label: isSi ? 'අභිරුචි' : 'Custom', dot: spark.customHex || '#38bdf8' },
                ];
                return (
                  <div className="glass-subtle space-y-3 rounded-xl p-4">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          <Crosshair className="accent-text h-4 w-4 shrink-0" />
                          <span>{isSi ? 'ක්ලික් ප්‍රයෝග' : 'Click Sparks'}</span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {isSi
                            ? 'ක්ලික් කරන විට දිස්වන විදුලි පුපුරු විලාසය පාලනය කරන්න'
                            : 'Control when and how micro spark bursts fire on clicks'}
                        </p>
                      </div>
                      <AppSwitch
                        checked={spark.enabled}
                        onCheckedChange={(checked) =>
                          onUpdateAppearance({ clickSpark: { ...spark, enabled: checked } })
                        }
                        ariaLabel={isSi ? 'ක්ලික් ප්‍රයෝග' : 'Click Sparks'}
                      />
                    </div>

                    {spark.enabled && (
                      <div className="space-y-3 border-t border-slate-200/50 pt-3 dark:border-white/10">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div>
                            <div className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                              {isSi ? 'ක්‍රියාත්මක වන ස්ථාන' : 'Trigger Scope'}
                            </div>
                            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-900/[0.06] p-1 dark:bg-white/[0.06]">
                              {(
                                [
                                  ['controls', isSi ? 'පාලන මත පමණි' : 'Controls Only'],
                                  ['anywhere', isSi ? 'ඕනෑම තැනක' : 'Anywhere'],
                                ] as const
                              ).map(([val, lbl]) => {
                                const active = spark.trigger === val;
                                return (
                                  <button
                                    key={val}
                                    type="button"
                                    onClick={() =>
                                      onUpdateAppearance({ clickSpark: { ...spark, trigger: val } })
                                    }
                                    className={`relative rounded-md py-1 text-xs font-medium transition-colors focus:outline-none whitespace-nowrap ${
                                      active
                                        ? 'text-slate-900 dark:text-white'
                                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                                    }`}
                                  >
                                    {active && (
                                      <motion.span
                                        layoutId={appearance.animations === 'reduced' ? undefined : 'settings-spark-trigger-pill'}
                                        className="absolute inset-0 rounded-md bg-white shadow-xs dark:bg-white/15"
                                      />
                                    )}
                                    <span className="relative z-10">{lbl}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div>
                            <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                              <span>{isSi ? 'පුපුරු වර්ණය' : 'Color'}</span>
                              {spark.color === 'custom' && (
                                <label className="inline-flex items-center gap-1.5 font-mono text-[11px] cursor-pointer">
                                  <span>{spark.customHex || '#38bdf8'}</span>
                                  <input
                                    type="color"
                                    value={spark.customHex || '#38bdf8'}
                                    onChange={(e) =>
                                      onUpdateAppearance({
                                        clickSpark: {
                                          ...spark,
                                          color: 'custom',
                                          customHex: e.target.value,
                                        },
                                      })
                                    }
                                    className="h-5 w-7 cursor-pointer rounded border border-slate-300/60 bg-transparent p-0 dark:border-white/20"
                                  />
                                </label>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {colorChoices.map((c) => {
                                const active = spark.color === c.id;
                                return (
                                  <button
                                    key={c.id}
                                    type="button"
                                    onClick={() =>
                                      onUpdateAppearance({ clickSpark: { ...spark, color: c.id } })
                                    }
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
                                      active
                                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-slate-900 dark:text-white'
                                        : 'border-slate-300/60 text-slate-600 dark:border-white/10 dark:text-slate-300'
                                    }`}
                                  >
                                    <span
                                      className="h-2.5 w-2.5 rounded-full border border-black/15"
                                      style={{ background: c.dot }}
                                    />
                                    <span>{c.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <div>
                            <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                              <span>{isSi ? 'ගණන' : 'Count'}</span>
                              <span className="font-mono font-semibold tabular-nums">
                                {spark.count}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={4}
                              max={14}
                              step={1}
                              value={spark.count}
                              onChange={(e) =>
                                onUpdateAppearance({
                                  clickSpark: { ...spark, count: Number(e.target.value) },
                                })
                              }
                              className="mt-1.5 w-full accent-[var(--accent-primary)]"
                            />
                          </div>

                          <div>
                            <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                              <span>{isSi ? 'පරාසය' : 'Radius'}</span>
                              <span className="font-mono font-semibold tabular-nums">
                                {spark.radius}px
                              </span>
                            </div>
                            <input
                              type="range"
                              min={8}
                              max={40}
                              step={2}
                              value={spark.radius}
                              onChange={(e) =>
                                onUpdateAppearance({
                                  clickSpark: { ...spark, radius: Number(e.target.value) },
                                })
                              }
                              className="mt-1.5 w-full accent-[var(--accent-primary)]"
                            />
                          </div>

                          <div>
                            <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                              <span>{isSi ? 'කාලය' : 'Duration'}</span>
                              <span className="font-mono font-semibold tabular-nums">
                                {spark.duration}ms
                              </span>
                            </div>
                            <input
                              type="range"
                              min={160}
                              max={700}
                              step={20}
                              value={spark.duration}
                              onChange={(e) =>
                                onUpdateAppearance({
                                  clickSpark: { ...spark, duration: Number(e.target.value) },
                                })
                              }
                              className="mt-1.5 w-full accent-[var(--accent-primary)]"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Top Menu Bar Editor */}
              {(() => {
                const menuBar: MenuBarConfig = {
                  ...DEFAULT_APPEARANCE.menuBar!,
                  ...appearance.menuBar,
                };
                const updateMenuBar = (patch: Partial<MenuBarConfig>) =>
                  onUpdateAppearance({ menuBar: { ...menuBar, ...patch } });
                const itemToggles: Array<{ key: keyof MenuBarConfig; label: string }> = [
                  { key: 'showBrandLogo', label: isSi ? 'සන්නාම ලාංඡනය' : 'Brand Logo' },
                  { key: 'showBrandText', label: isSi ? 'සන්නාම නාමය' : 'Brand Name' },
                  { key: 'showNavTabs', label: isSi ? 'මූලික පිටු පටි' : 'Navigation Tabs' },
                  { key: 'showClock', label: isSi ? 'සජීවී ඔරලෝසුව' : 'Live Clock' },
                  { key: 'showEndDay', label: isSi ? 'දිනය අවසන් බොත්තම' : 'End Day Button' },
                  { key: 'showSearch', label: isSi ? 'විධාන සෙවුම (⌘K)' : 'Search (⌘K)' },
                  { key: 'showSound', label: isSi ? 'ශබ්ද බොත්තම' : 'Sound Mute' },
                  { key: 'showThemeToggle', label: isSi ? 'ආලෝක/අඳුරු මාරුව' : 'Theme Switch' },
                  { key: 'showLanguage', label: isSi ? 'භාෂා බොත්තම' : 'Language' },
                  { key: 'showAccount', label: isSi ? 'ගිණුම හා පැතිකඩ' : 'Account Menu' },
                ];
                return (
                  <div className="glass-subtle space-y-3 rounded-xl p-4">
                    <div>
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        <Sliders className="accent-text h-4 w-4 shrink-0" />
                        <span>{isSi ? 'ඉහළ මෙනු තීරුව' : 'Menu Bar'}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {isSi
                          ? 'ස්වයං සැඟවීම, ඝනත්වය හා ඉහළ තීරුවේ දර්ශනය වන සියලු අයිතම පාලනය කරන්න'
                          : 'Configure auto-hide, compact density, and toggle every item in the top bar'}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/40 px-3 py-2 dark:border-white/10">
                        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                          {isSi ? 'ස්වයංක්‍රීයව සඟවන්න' : 'Auto-Hide Menu Bar'}
                        </span>
                        <AppSwitch
                          checked={menuBar.autoHide}
                          onCheckedChange={(checked) => updateMenuBar({ autoHide: checked })}
                          ariaLabel={isSi ? 'ස්වයංක්‍රීයව සඟවන්න' : 'Auto-Hide Menu Bar'}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/40 px-3 py-2 dark:border-white/10">
                        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                          {isSi ? 'සංයුක්ත උස' : 'Compact Height'}
                        </span>
                        <AppSwitch
                          checked={menuBar.compact}
                          onCheckedChange={(checked) => updateMenuBar({ compact: checked })}
                          ariaLabel={isSi ? 'සංයුක්ත උස' : 'Compact Height'}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 border-t border-slate-200/50 pt-3 dark:border-white/10">
                      {itemToggles.map((item) => (
                        <div
                          key={item.key}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/35 px-2.5 py-1.5 dark:border-white/10"
                        >
                          <span className="truncate text-xs text-slate-700 dark:text-slate-300">
                            {item.label}
                          </span>
                          <AppSwitch
                            checked={Boolean(menuBar[item.key])}
                            onCheckedChange={(checked) => updateMenuBar({ [item.key]: checked })}
                            ariaLabel={item.label}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Dock Behavior Controls */}
              {(() => {
                const dock = {
                  ...(DEFAULT_APPEARANCE.dock!),
                  ...appearance.dock,
                };
                const pinnedSet = new Set(dock.pinnedToolIds || []);
                const togglePinned = (toolId: string) => {
                  const next = new Set(pinnedSet);
                  if (next.has(toolId)) next.delete(toolId);
                  else next.add(toolId);
                  onUpdateAppearance({
                    dock: { ...dock, pinnedToolIds: Array.from(next) },
                  });
                };
                return (
                  <div className="glass-subtle space-y-3 rounded-xl p-4">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          <PanelBottom className="accent-text h-4 w-4 shrink-0" />
                          <span>{isSi ? 'ඩොක් තීරුව' : 'Dock'}</span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {isSi
                            ? 'පහළ ඉක්මන් ඩොක් තීරුවේ දර්ශනය වන මෙවලම් හා විශාලනය සකසන්න'
                            : 'Configure tools shown, auto-hide & hover zoom on the bottom dock'}
                        </p>
                      </div>
                      <AppSwitch
                        checked={dock.enabled}
                        onCheckedChange={(checked) =>
                          onUpdateAppearance({ dock: { ...dock, enabled: checked } })
                        }
                        ariaLabel={isSi ? 'ඩොක් තීරුව' : 'Dock'}
                      />
                    </div>

                    {dock.enabled && (
                      <div className="space-y-3 border-t border-slate-200/50 pt-3 dark:border-white/10">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/40 px-3 py-2 dark:border-white/10">
                            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                              {isSi ? 'ස්වයංක්‍රීයව සඟවන්න' : 'Auto-Hide'}
                            </span>
                            <AppSwitch
                              checked={dock.autoHide}
                              onCheckedChange={(checked) =>
                                onUpdateAppearance({ dock: { ...dock, autoHide: checked } })
                              }
                              ariaLabel={isSi ? 'ස්වයංක්‍රීයව සඟවන්න' : 'Auto-Hide'}
                            />
                          </div>

                          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/40 px-3 py-2 dark:border-white/10">
                            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                              {isSi ? 'පිටු පටිත්ත පෙන්වන්න' : 'Show Page Views'}
                            </span>
                            <AppSwitch
                              checked={dock.showViews}
                              onCheckedChange={(checked) =>
                                onUpdateAppearance({ dock: { ...dock, showViews: checked } })
                              }
                              ariaLabel={isSi ? 'පිටු පටිත්ත පෙන්වන්න' : 'Show Page Views'}
                            />
                          </div>
                        </div>

                        <div>
                          <div className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                            {isSi ? 'පෙන්වන මෙවලම්' : 'Tools Shown'}
                          </div>
                          <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-900/[0.06] p-1 dark:bg-white/[0.06]">
                            {(
                              [
                                ['all', isSi ? 'සියලු මෙවලම්' : 'All Tools'],
                                ['enabled', isSi ? 'සක්‍රීය පමණි' : 'Enabled Only'],
                                ['pinned', isSi ? 'ඇමුණු පමණි' : 'Pinned'],
                              ] as Array<[DockScope, string]>
                            ).map(([val, lbl]) => {
                              const active = dock.scope === val;
                              return (
                                <button
                                  key={val}
                                  type="button"
                                  onClick={() =>
                                    onUpdateAppearance({ dock: { ...dock, scope: val } })
                                  }
                                  className={`relative rounded-md py-1 text-xs font-medium transition-colors focus:outline-none whitespace-nowrap ${
                                    active
                                      ? 'text-slate-900 dark:text-white'
                                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                                  }`}
                                >
                                  {active && (
                                    <motion.span
                                      layoutId={appearance.animations === 'reduced' ? undefined : 'settings-dock-scope-pill'}
                                      className="absolute inset-0 rounded-md bg-white shadow-xs dark:bg-white/15"
                                    />
                                  )}
                                  <span className="relative z-10">{lbl}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {dock.scope === 'pinned' && (
                          <div className="grid grid-cols-2 gap-1.5 pt-1 sm:grid-cols-3">
                            {TOOL_PLUGINS.map((plugin) => {
                              const checked = pinnedSet.has(plugin.id);
                              const titleKey = `tool.${plugin.id}.title` as I18nKey;
                              const translated = t(titleKey);
                              const label =
                                translated === String(titleKey) ? plugin.shortName : translated;
                              return (
                                <button
                                  key={plugin.id}
                                  type="button"
                                  onClick={() => togglePinned(plugin.id)}
                                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                                    checked
                                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-slate-900 dark:text-white'
                                      : 'border-slate-300/50 text-slate-600 dark:border-white/10 dark:text-slate-300'
                                  }`}
                                >
                                  <span className="truncate flex-1">{label}</span>
                                  {checked && <Check className="accent-text h-3 w-3 shrink-0" />}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div>
                            <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                              <span>{isSi ? 'අයිකන ප්‍රමාණය' : 'Icon Size'}</span>
                              <span className="font-mono font-semibold tabular-nums">
                                {dock.iconSize}px
                              </span>
                            </div>
                            <input
                              type="range"
                              min={28}
                              max={42}
                              step={2}
                              value={dock.iconSize}
                              onChange={(e) =>
                                onUpdateAppearance({
                                  dock: { ...dock, iconSize: Number(e.target.value) },
                                })
                              }
                              className="mt-1.5 w-full accent-[var(--accent-primary)]"
                            />
                          </div>

                          <div>
                            <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                              <span>{isSi ? 'විශාලන ප්‍රමාණය' : 'Hover Zoom'}</span>
                              <span className="font-mono font-semibold tabular-nums">
                                {dock.magnification}px
                              </span>
                            </div>
                            <input
                              type="range"
                              min={28}
                              max={72}
                              step={2}
                              value={dock.magnification}
                              onChange={(e) =>
                                onUpdateAppearance({
                                  dock: { ...dock, magnification: Number(e.target.value) },
                                })
                              }
                              className="mt-1.5 w-full accent-[var(--accent-primary)]"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </>
          )}

          {section === 'workspace' && (
            <div className="space-y-5">
              {/* Academic Level & Subject Track */}
              <div className="glass-subtle flex flex-wrap items-center justify-between gap-3 rounded-xl p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <GraduationCap className="accent-text h-4 w-4 shrink-0" />
                    <span>
                      {isSi ? 'අධ්‍යයන සැකසුම' : 'Academic Setup'}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {isSi ? 'සක්‍රීය:' : 'Active:'}{' '}
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {db.academicProfile?.streamOrProgram ||
                        (isSi
                          ? 'භෞතික විද්‍යා අංශය · උසස් පෙළ'
                          : 'Physical Science · G.C.E. A/L')}
                      {' · '}
                      {(() => {
                        const raw = db.academicProfile?.subjects?.length
                          ? db.academicProfile.subjects.map((s) =>
                              s === 'combined_maths' ? 'maths' : s
                            )
                          : ['maths', 'physics', 'chemistry'];
                        return raw
                          .map((s) => {
                            if (s === 'maths') {
                              return db.academicProfile?.mathsPart === 'pure'
                                ? getSubjectLabelI18n('pure', lang)
                                : db.academicProfile?.mathsPart === 'applied'
                                  ? getSubjectLabelI18n('applied', lang)
                                  : getSubjectLabelI18n('maths', lang);
                            }
                            if (s === 'physics' || s === 'chemistry') {
                              return getSubjectLabelI18n(s, lang);
                            }
                            if (s === 'ict') return isSi ? 'තොරතුරු තාක්ෂණය' : 'ICT';
                            const custom = db.academicProfile?.customSubjects?.find(
                              (c) =>
                                c.id.toLowerCase() === s.toLowerCase() ||
                                c.name.toLowerCase() === s.toLowerCase()
                            );
                            return custom?.name || getSubjectLabelI18n(s, lang);
                          })
                          .join(', ');
                      })()}
                    </span>
                    {db.routineBlueprint && (
                      <span>
                        {isSi
                          ? ` · සතිපතා පන්ති ${db.routineBlueprint.recurringClasses.length} · විනෝදාංශ ${db.routineBlueprint.hobbies.length} · ${
                              db.routineBlueprint.bodyTraining.enabled
                                ? db.routineBlueprint.bodyTraining.title
                                : 'ව්‍යායාම නැත'
                            }`
                          : ` · ${db.routineBlueprint.recurringClasses.length} weekly classes · ${db.routineBlueprint.hobbies.length} hobbies · ${
                              db.routineBlueprint.bodyTraining.enabled
                                ? db.routineBlueprint.bodyTraining.title
                                : 'No workout'
                            }`}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onReplayTour();
                    }}
                    className="glass-subtle inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-slate-700 hover:brightness-110 dark:text-slate-200 whitespace-nowrap"
                  >
                    <Compass className="h-3.5 w-3.5" />
                    {isSi ? 'මාර්ගෝපදේශය නැවත බලන්න' : 'Replay Tour'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSetupModal();
                    }}
                    className="accent-btn rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    {isSi ? 'සැලසුම, පන්ති හා සැකසුම සංස්කරණය' : 'Edit Plan, Classes & Setup'}
                  </button>
                </div>
              </div>

              {/* Personal Profile */}
              {(() => {
                const prof = db.userProfile;
                const profName = prof?.displayName?.trim() || (isSi ? 'ශිෂ්‍යයා' : 'Scholar');
                const profInitials = (profName.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('') || 'S').toUpperCase();
                return (
                  <div className="glass-subtle space-y-3 rounded-xl p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        <User className="accent-text h-4 w-4" />
                        <span>{isSi ? 'පැතිකඩ' : 'Profile'}</span>
                      </div>
                      {(prof?.displayName || prof?.targetTrackNote || prof?.bio || prof?.avatarDataUrl) && (
                        <button
                          type="button"
                          onClick={() => onUpdateUserProfile(null)}
                          className="text-xs font-medium text-rose-500 hover:underline"
                        >
                          {isSi ? 'පැතිකඩ හිස් කරන්න' : 'Clear Profile'}
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {isSi
                        ? 'අධ්‍යයන කාමර හැඳුනුම, සූත්‍ර පත්‍රිකා මුද්‍රණ ශීර්ෂ, සැලසුම් උපස්ථ (plan.json) සහ විගණන වාර්තා සඳහා භාවිත වේ.'
                        : 'Used for Study Rooms identity, formula sheet print headers, plan.json exports, and signed audit proofs.'}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200/50 p-3 dark:border-white/10">
                      <div className="relative shrink-0">
                        {prof?.avatarDataUrl ? (
                          <img
                            src={prof.avatarDataUrl}
                            alt={profName}
                            className="h-14 w-14 rounded-full object-cover ring-2 ring-[var(--accent-primary)]/45"
                          />
                        ) : (
                          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--accent-primary)] font-mono text-base font-bold text-white">
                            {profInitials}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                          {isSi ? 'පැතිකඩ ඡායාරූපය' : 'Profile Picture'}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="glass-subtle inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:brightness-110 dark:text-slate-200">
                            <Camera className="h-3.5 w-3.5 accent-text" />
                            <span>
                              {prof?.avatarDataUrl
                                ? isSi ? 'ඡායාරූපය වෙනස් කරන්න' : 'Change Photo'
                                : isSi ? 'ඡායාරූපයක් එක් කරන්න' : 'Upload Photo'}
                            </span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/gif"
                              className="sr-only"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                if (!file) return;
                                setAvatarError(null);
                                try {
                                  const avatarDataUrl = await processAvatarImageFile(file);
                                  onUpdateUserProfile({
                                    ...db.userProfile,
                                    avatarDataUrl,
                                  });
                                } catch (err) {
                                  setAvatarError(
                                    err instanceof Error ? err.message : 'Unable to process image.'
                                  );
                                }
                              }}
                            />
                          </label>
                          {prof?.avatarDataUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                setAvatarError(null);
                                const next: UserProfile = {
                                  ...db.userProfile,
                                  avatarDataUrl: undefined,
                                };
                                if (!next.displayName && !next.targetTrackNote && !next.bio) {
                                  onUpdateUserProfile(null);
                                } else {
                                  onUpdateUserProfile(next);
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 px-2.5 py-1.5 text-xs font-medium text-rose-500 hover:bg-rose-500/10"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              {isSi ? 'ඉවත් කරන්න' : 'Remove Photo'}
                            </button>
                          )}
                        </div>
                        {avatarError && (
                          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-500">
                            {avatarError}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="text-xs text-slate-600 dark:text-slate-300">
                        {isSi ? 'පෙනෙන නම' : 'Display Name'}
                        <input
                          type="text"
                          value={db.userProfile?.displayName || ''}
                          onChange={(e) =>
                            onUpdateUserProfile({
                              ...db.userProfile,
                              displayName: e.target.value.slice(0, 40),
                            })
                          }
                          placeholder={isSi ? 'උදා: කසුන් පෙරේරා' : 'e.g., Kasun Perera'}
                          className="mt-1 w-full rounded-lg border border-slate-300/70 bg-white/80 px-3 py-1.5 text-xs text-slate-900 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                        />
                      </label>
                      <label className="text-xs text-slate-600 dark:text-slate-300">
                        {isSi ? 'ඉලක්ක විභාග සටහන' : 'Target Exam / Track Note'}
                        <input
                          type="text"
                          value={db.userProfile?.targetTrackNote || ''}
                          onChange={(e) =>
                            onUpdateUserProfile({
                              ...db.userProfile,
                              targetTrackNote: e.target.value.slice(0, 80),
                            })
                          }
                          placeholder={
                            isSi
                              ? 'උදා: 2027 භෞතික විද්‍යා අංශය · දිවයිනේ ප්‍රථම ස්ථානය'
                              : 'e.g., 2027 Physical Science · Island Rank'
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300/70 bg-white/80 px-3 py-1.5 text-xs text-slate-900 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                        />
                      </label>
                    </div>
                    <label className="block text-xs text-slate-600 dark:text-slate-300">
                      {isSi ? 'පෞද්ගලික අධ්‍යයන සටහන' : 'Study Motto / Personal Note'}
                      <input
                        type="text"
                        value={db.userProfile?.bio || ''}
                        onChange={(e) =>
                          onUpdateUserProfile({
                            ...db.userProfile,
                            bio: e.target.value.slice(0, 200),
                          })
                        }
                        placeholder={isSi ? 'උදා: දිනපතා පසුගිය ප්‍රශ්න පත්‍ර 2ක්...' : 'e.g., Daily past paper discipline...'}
                        className="mt-1 w-full rounded-lg border border-slate-300/70 bg-white/80 px-3 py-1.5 text-xs text-slate-900 dark:border-white/15 dark:bg-slate-950/60 dark:text-slate-100"
                      />
                    </label>
                  </div>
                );
              })()}

              {/* Clock & Timeline Visibility Customizations */}
              <div className="glass-subtle space-y-3 rounded-xl p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Eye className="accent-text h-4 w-4" />
                  <span>{isSi ? 'ඔරලෝසුව හා දසුන' : 'Clock & View'}</span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200/50 px-3 py-2 dark:border-white/10">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-200">
                      <Clock className="h-3.5 w-3.5 text-slate-400" />
                      {t('settings.clockFormat')}
                    </span>
                    <div className="glass-subtle grid grid-cols-2 gap-1 rounded-lg p-0.5">
                      {(['12h', '24h'] as ClockFormatPreset[]).map((fmt) => {
                        const active = (appearance.clockFormat || '12h') === fmt;
                        return (
                          <button
                            key={fmt}
                            type="button"
                            onClick={() => onUpdateAppearance({ clockFormat: fmt })}
                            className={`relative rounded px-2.5 py-1 font-mono text-xs font-semibold transition-colors focus:outline-none whitespace-nowrap ${
                              active
                                ? 'text-slate-900 dark:text-white'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId={appearance.animations === 'reduced' ? undefined : 'settings-clock-format-pill'}
                                className="absolute inset-0 rounded bg-white shadow-xs dark:bg-white/15"
                              />
                            )}
                            <span className="relative z-10">
                              {isSi ? (fmt === '12h' ? 'පැය 12' : 'පැය 24') : fmt.toUpperCase()}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200/50 px-3 py-2 dark:border-white/10">
                    <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      {isSi ? 'සජීවී ඔරලෝසු තත්පර' : 'Live Clock Seconds'}
                    </span>
                    <AppSwitch
                      checked={appearance.showClockSeconds !== false}
                      onCheckedChange={(checked) =>
                        onUpdateAppearance({ showClockSeconds: checked })
                      }
                      ariaLabel={isSi ? 'සජීවී ඔරලෝසු තත්පර' : 'Live Clock Seconds'}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200/50 px-3 py-2 dark:border-white/10">
                    <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      {isSi ? 'ඉහළ ලකුණු හා දර්ශක තීරුව' : 'Top XP & KPI Strip'}
                    </span>
                    <AppSwitch
                      checked={appearance.showKpiStrip !== false}
                      onCheckedChange={(checked) =>
                        onUpdateAppearance({ showKpiStrip: checked })
                      }
                      ariaLabel={isSi ? 'ඉහළ ලකුණු හා දර්ශක තීරුව' : 'Top XP & KPI Strip'}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200/50 px-3 py-2 dark:border-white/10">
                    <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      {isSi ? 'අවසන් කළ සැසි සඟවන්න' : 'Hide Completed Blocks'}
                    </span>
                    <AppSwitch
                      checked={Boolean(appearance.hideCompletedBlocks)}
                      onCheckedChange={(checked) =>
                        onUpdateAppearance({ hideCompletedBlocks: checked })
                      }
                      ariaLabel={isSi ? 'අවසන් කළ සැසි සඟවන්න' : 'Hide Completed Blocks'}
                    />
                  </div>
                </div>
              </div>

              <div className="glass-subtle space-y-4 rounded-xl p-4">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isSi ? 'අධ්‍යයන පෙරනිමි' : 'Study Defaults'}
                </div>

                <div className="flex items-center justify-between gap-4 border-b border-slate-200/50 pb-3 dark:border-white/10">
                  <div>
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {isSi ? 'කාල ගණක ශබ්ද ඉඟි' : 'Timer Audio Cues'}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {isSi
                        ? 'ආරම්භ කිරීම, අවසන් කිරීම හා මඟහැරීමේ ශබ්ද ඉඟි වාදනය කරන්න'
                        : 'Play crisp start, completion, and miss sound cues'}
                    </div>
                  </div>
                  <AppSwitch
                    checked={!db.soundMuted}
                    onCheckedChange={(checked) => onUpdateWorkspaceDefaults({ soundMuted: !checked })}
                    ariaLabel={isSi ? 'කාල ගණක ශබ්ද ඉඟි' : 'Timer Audio Cues'}
                  />
                </div>

                <div>
                  <div className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    {isSi ? 'පෙරනිමි තීව්‍රතා මට්ටම' : 'Global Intensity Default'}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['light', isSi ? 'සැහැල්ලු (මිනි 25)' : 'Light (25m)'],
                        ['normal', isSi ? 'සාමාන්‍ය (මිනි 15)' : 'Standard (15m)'],
                        ['hard', isSi ? 'දැඩි (මිනි 5)' : 'Hardcore (5m)'],
                      ] as Array<[IntensityMode, string]>
                    ).map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => onUpdateWorkspaceDefaults({ intensity: val })}
                        className={`rounded-lg py-2 text-xs font-semibold whitespace-nowrap ${
                          db.intensity === val
                            ? 'accent-btn'
                            : 'glass-subtle text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    {isSi ? 'පෙරනිමි අවධාන මාදිලිය' : 'Global Focus Mode Default'}
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        ['balanced', t('planner.focusBalanced')],
                        ['theory', t('planner.focusTheory')],
                        ['paper', t('planner.focusPaper')],
                        [
                          'workout',
                          db.routineBlueprint?.bodyTraining?.enabled === false
                            ? isSi
                              ? 'විවේකය'
                              : 'Rest'
                            : db.routineBlueprint?.bodyTraining?.style === 'gym_weights'
                              ? isSi
                                ? 'බර ඉසිලීම'
                                : 'Gym'
                              : db.routineBlueprint?.bodyTraining?.style === 'cardio_run'
                                ? isSi
                                  ? 'හෘද ව්‍යායාම'
                                  : 'Cardio'
                                : db.routineBlueprint?.bodyTraining?.style === 'sports_martial'
                                  ? isSi
                                    ? 'ක්‍රීඩා'
                                    : 'Sports'
                                  : db.routineBlueprint?.bodyTraining?.style === 'mobility_yoga'
                                    ? isSi
                                      ? 'නම්‍යශීලී'
                                      : 'Mobility'
                                    : db.routineBlueprint?.bodyTraining?.style === 'custom'
                                      ? t('planner.focusWorkout')
                                      : isSi
                                        ? 'ශරීර පුහුණුව'
                                        : 'Body Training',
                        ],
                      ] as Array<[FocusMode, string]>
                    ).map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => onUpdateWorkspaceDefaults({ focus: val })}
                        className={`rounded-lg py-2 text-xs font-semibold whitespace-nowrap truncate ${
                          db.focus === val
                            ? 'accent-btn'
                            : 'glass-subtle text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <div className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t('settings.breakDuration')}
                    </div>
                    <div className="flex gap-1">
                      {[5, 10, 15, 20, 30].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => onUpdateWorkspaceDefaults({ breakMin: m })}
                          className={`flex-1 rounded-lg py-1.5 font-mono text-xs tabular-nums whitespace-nowrap ${
                            (db.breakMin ?? 15) === m
                              ? 'accent-btn'
                              : 'glass-subtle text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {isSi ? `${m}මි` : `${m}m`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t('settings.sleepCutoff')}
                    </div>
                    <AppSelect
                      value={String(db.sleepCutoffMin ?? 1380)}
                      onValueChange={(val) =>
                        onUpdateWorkspaceDefaults({ sleepCutoffMin: Number(val) })
                      }
                      ariaLabel={t('settings.sleepCutoff')}
                      className="w-full font-mono"
                      options={[
                        { value: '1320', label: isSi ? 'රාත්‍රී 10:00' : '10:00 PM' },
                        { value: '1350', label: isSi ? 'රාත්‍රී 10:30' : '10:30 PM' },
                        { value: '1380', label: isSi ? 'රාත්‍රී 11:00' : '11:00 PM' },
                        { value: '1410', label: isSi ? 'රාත්‍රී 11:30' : '11:30 PM' },
                        { value: '1440', label: isSi ? 'මධ්‍යම රාත්‍රී 12:00' : '12:00 AM' },
                        { value: '1500', label: isSi ? 'පෙ.ව. 01:00' : '01:00 AM' },
                        { value: '1560', label: isSi ? 'පෙ.ව. 02:00' : '02:00 AM' },
                        { value: '1590', label: isSi ? 'පෙ.ව. 02:30' : '02:30 AM' },
                        { value: '1620', label: isSi ? 'පෙ.ව. 03:00' : '03:00 AM' },
                        { value: '1650', label: isSi ? 'පෙ.ව. 03:30' : '03:30 AM' },
                        { value: '1680', label: isSi ? 'පෙ.ව. 04:00' : '04:00 AM' },
                      ]}
                    />
                  </div>
                </div>
              </div>

              {/* Autosave & Manual Saving Card */}
              <div className="glass-subtle space-y-3 rounded-xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      <span>{isSi ? 'ස්වයංක්‍රීය සුරැකීම (Autosave)' : 'Automatic Saving (Autosave)'}</span>
                      {db.autosaveEnabled === false && hasUnsavedChanges && (
                        <span className="rounded-md bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-600 dark:text-amber-300">
                          {isSi ? 'සුරැක නැත' : 'Unsaved'}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {db.autosaveEnabled !== false
                        ? isSi
                          ? 'සක්‍රීයයි: වෙනස්කම් ස්වයංක්‍රීයව data/ ෆෝල්ඩරයට සහ බ්‍රව්සරයට සුරැකේ.'
                          : 'Enabled: schedules, logs, and settings save automatically to storage.'
                        : isSi
                          ? 'අක්‍රීයයි: "දැන් සුරකින්න" ක්ලික් කරන තෙක් හෝ නිර්යාත කරන තෙක් වෙනස්කම් සැසියේ මතකයේ පමණක් පවතී.'
                          : 'Disabled: changes stay in memory only until you click Save Workspace Now or export JSON.'}
                    </p>
                  </div>
                  <AppSwitch
                    checked={db.autosaveEnabled !== false}
                    onCheckedChange={(checked) => onToggleAutosave?.(checked)}
                    ariaLabel={isSi ? 'ස්වයංක්‍රීය සුරැකීම' : 'Automatic Saving'}
                  />
                </div>

                {onSaveWorkspaceNow && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/50 pt-3 dark:border-white/10">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {db.autosaveEnabled === false
                        ? hasUnsavedChanges
                          ? isSi
                            ? 'දැනට සුරැක නොමැති සැසි වෙනස්කම් පවතී.'
                            : 'You have unsaved changes in this session.'
                          : isSi
                            ? 'අවසන් වරට අතින් සුරැකූ තත්ත්වය යාවත්කාලීනය.'
                            : 'Workspace matches last manual save.'
                        : isSi
                          ? 'අවශ්‍ය නම් දැන්ම අතින් සුරැකීමක් කළ හැක.'
                          : 'You can also trigger an immediate manual snapshot anytime.'}
                    </span>
                    <button
                      type="button"
                      disabled={isSavingWorkspace}
                      onClick={() => void onSaveWorkspaceNow()}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all disabled:opacity-50 whitespace-nowrap ${
                        db.autosaveEnabled === false && hasUnsavedChanges
                          ? 'accent-btn'
                          : 'glass-panel text-slate-800 hover:brightness-110 dark:text-slate-100'
                      }`}
                    >
                      <Save className="h-3.5 w-3.5" />
                      {isSavingWorkspace
                        ? isSi ? 'සුරකිමින්...' : 'Saving...'
                        : isSi ? 'දැන් වැඩබිම සුරකින්න' : 'Save Workspace Now'}
                    </button>
                  </div>
                )}
              </div>

              {/* Reset Logs & Plans Controls */}
              <div className="glass-subtle space-y-3 rounded-xl p-4">
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {isSi ? 'දත්ත හා යළි සැකසුම' : 'Data & Reset'}
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {isSi
                      ? 'සියලු අධ්‍යයන වාර්තා හා ලකුණු මකන්නද නැතහොත් කාල සටහන් හා විභාග වේග සැලසුම් යළි සකසන්නද යන්න තෝරන්න.'
                      : 'Choose whether to wipe all study logs/marks/XP or reset schedules & exam sprints.'}
                  </p>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <AppSelect
                    value={resetTarget}
                    onValueChange={(val) => {
                      setResetTarget(val as 'logs' | 'plans' | 'seed');
                      setConfirmReset(false);
                    }}
                    ariaLabel={isSi ? 'යළි සැකසීමේ විකල්පය' : 'Reset target'}
                    className="min-w-0 flex-1"
                    options={[
                      {
                        value: 'logs',
                        label: isSi
                          ? 'සියලු වාර්තා මකන්න (ඉතිහාසය හා ලකුණු — සැලසුම් තබාගන්න)'
                          : 'Reset All Logs (history, XP, marks & paper classes — keep plans)',
                      },
                      {
                        value: 'plans',
                        label: isSi
                          ? 'සියලු සැලසුම් යළි සකසන්න (කාල සටහන් හා වේග සැලසුම් — වාර්තා තබාගන්න)'
                          : 'Reset All Plans (schedules & exam sprints — keep logs)',
                      },
                      {
                        value: 'seed',
                        label: isSi
                          ? 'සියල්ල මකා මුල් හිස් තත්ත්වයට යළි සකසන්න (දත්ත, සැලසුම් හා විෂය නිර්දේශ)'
                          : 'Full Reset to Blank Default (wipe all data, plans & syllabus)',
                      },
                    ]}
                  />

                  {confirmReset ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (resetTarget === 'logs') onResetLogs();
                          else if (resetTarget === 'plans') onResetPlans();
                          else onResetSeed();
                          setConfirmReset(false);
                        }}
                        className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500 whitespace-nowrap"
                      >
                        {isSi ? 'යළි සැකසීම තහවුරු කරන්න' : 'Confirm Reset'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="glass-subtle rounded-lg px-3 py-2 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap"
                      >
                        {t('common.cancel')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmReset(true)}
                      className="rounded-lg border border-rose-500/45 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-500/20 dark:text-rose-400 whitespace-nowrap shrink-0"
                    >
                      {isSi ? 'තේරූ දෑ යළි සකසන්න' : 'Reset Selected'}
                    </button>
                  )}
                </div>

                {/* Separate Data / Plan / Syllabus Import & Export */}
                <div className="space-y-2 border-t border-slate-200/50 pt-3 dark:border-white/10">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {isSi
                      ? 'වෙන වෙනම ගොනු ආයාත හා නිර්යාත කිරීම (දත්ත / සැලසුම / විෂය නිර්දේශය)'
                      : 'Separate File Import & Export (Data / Plan / Syllabus)'}
                  </div>
                  {importErrorMsg && (
                    <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-[11px] text-rose-600 dark:text-rose-300">
                      {importErrorMsg}
                    </div>
                  )}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {(
                      [
                        {
                          kind: 'data' as const,
                          title: isSi ? 'දත්ත (db.json)' : 'Data (db.json)',
                          status: `${Object.keys(db.days || {}).length} ${t('common.days')}`,
                          onExport: () => {
                            const blob = new Blob([JSON.stringify(db, null, 2)], {
                              type: 'application/json',
                            });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `tantra-nous-db-${new Date().toISOString().slice(0, 10)}.json`;
                            a.click();
                            URL.revokeObjectURL(url);
                          },
                          canExport: true,
                        },
                        {
                          kind: 'plan' as const,
                          title: isSi ? 'සැලසුම (plan.json)' : 'Plan (plan.json)',
                          status: hasCustomPlan
                            ? isSi ? 'අභිරුචි ගොනුව' : 'Custom Loaded'
                            : isSi ? 'හිස් මූලික' : 'Blank Default',
                          onExport: () => {
                            if (!plan) return;
                            const portablePlanExport = {
                              schemaVersion: 2,
                              exportedAt: new Date().toISOString(),
                              plan,
                              ...(db.userProfile ? { userProfile: db.userProfile } : {}),
                              ...(db.academicProfile ? { academicProfile: db.academicProfile } : {}),
                              ...(db.routineBlueprint ? { routineBlueprint: db.routineBlueprint } : {}),
                              ...(db.examCampaigns?.length ? { examCampaigns: db.examCampaigns } : {}),
                              ...(db.appearance ? { appearance: db.appearance } : {}),
                              ...(db.language ? { language: db.language } : {}),
                              ...(db.enabledTools !== undefined ? { enabledTools: db.enabledTools } : {}),
                              intensity: db.intensity,
                              focus: db.focus,
                              ...(db.track ? { track: db.track } : {}),
                              ...(typeof db.breakMin === 'number' ? { breakMin: db.breakMin } : {}),
                              ...(typeof db.sleepCutoffMin === 'number'
                                ? { sleepCutoffMin: db.sleepCutoffMin }
                                : {}),
                              ...(db.soundMuted !== undefined ? { soundMuted: db.soundMuted } : {}),
                              ...(db.autosaveEnabled !== undefined
                                ? { autosaveEnabled: db.autosaveEnabled }
                                : {}),
                            };
                            const blob = new Blob([JSON.stringify(portablePlanExport, null, 2)], {
                              type: 'application/json',
                            });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `tantra-nous-plan-${new Date().toISOString().slice(0, 10)}.json`;
                            a.click();
                            URL.revokeObjectURL(url);
                          },
                          canExport: Boolean(plan),
                        },
                        {
                          kind: 'syllabus' as const,
                          title: isSi ? 'විෂය නිර්දේශය' : 'Syllabus JSON',
                          status: hasCustomSyllabus
                            ? isSi ? 'පූරණය කර ඇත' : 'Loaded'
                            : `${plan?.units.length || 0} ${isSi ? 'ඒකක' : 'units'}`,
                          onExport: () => {
                            const payload = syllabusRaw || { units: plan?.units || [] };
                            const blob = new Blob([JSON.stringify(payload, null, 2)], {
                              type: 'application/json',
                            });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `tantra-nous-syllabus-${new Date().toISOString().slice(0, 10)}.json`;
                            a.click();
                            URL.revokeObjectURL(url);
                          },
                          canExport: Boolean(syllabusRaw || (plan?.units.length || 0) > 0),
                        },
                      ]
                    ).map((slot) => (
                      <div key={slot.kind} className="glass-panel rounded-lg p-2.5 text-xs">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {slot.title}
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                          {slot.status}
                        </div>
                        <div className="mt-2 flex items-center gap-1.5">
                          {onImportSeparateFile && (
                            <label className="glass-subtle flex-1 cursor-pointer inline-flex items-center justify-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-700 hover:brightness-110 dark:text-slate-200 whitespace-nowrap">
                              <Upload className="h-3 w-3" />
                              <span>{isSi ? 'ආයාත' : 'Import'}</span>
                              <input
                                type="file"
                                accept="application/json,.json"
                                onChange={async (e) => {
                                  const f = e.target.files?.[0];
                                  e.target.value = '';
                                  if (!f) return;
                                  setImportErrorMsg(null);
                                  try {
                                    const parsed = JSON.parse(await f.text());
                                    const res = await onImportSeparateFile(slot.kind, parsed);
                                    if (!res.ok && res.error) setImportErrorMsg(res.error);
                                  } catch {
                                    setImportErrorMsg(
                                      isSi
                                        ? 'වලංගු JSON ගොනුවක් කියවීමට නොහැකි විය.'
                                        : 'Unable to parse valid JSON from this file.'
                                    );
                                  }
                                }}
                                className="hidden"
                              />
                            </label>
                          )}
                          <button
                            type="button"
                            disabled={!slot.canExport}
                            onClick={slot.onExport}
                            className="glass-subtle flex-1 inline-flex items-center justify-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-700 hover:brightness-110 disabled:opacity-40 dark:text-slate-200 whitespace-nowrap"
                          >
                            <Download className="h-3 w-3" />
                            <span>{isSi ? 'නිර්යාත' : 'Export'}</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setResetTarget('logs');
                      setConfirmReset(true);
                    }}
                    className="glass-subtle rounded-lg px-3 py-1.5 text-xs font-medium text-rose-600 hover:brightness-110 dark:text-rose-400 whitespace-nowrap"
                  >
                    {t('progress.resetLogs')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setResetTarget('plans');
                      setConfirmReset(true);
                    }}
                    className="glass-subtle rounded-lg px-3 py-1.5 text-xs font-medium text-amber-600 hover:brightness-110 dark:text-amber-400 whitespace-nowrap"
                  >
                    {t('progress.resetPlans')}
                  </button>
                </div>
              </div>

              {/* Workspace Event Log */}
              <div className="glass-subtle space-y-3 rounded-xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      <ListFilter className="accent-text h-4 w-4" />
                      <span>
                        {isSi
                          ? `සිදුවීම් සටහන (${eventLogEntries.length}/500)`
                          : `Event Log (${eventLogEntries.length}/500)`}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {isSi
                        ? 'මෑත දැනුම්දීම්, කාල සටහන් වෙනස්කම්, මෙවලම් ක්‍රියා හා ආරක්ෂණ අනතුරු ඇඟවීම්.'
                        : 'Recent notifications, schedule adjustments, tool actions, and verification alerts.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <AppSelect
                      value={eventCategoryFilter}
                      onValueChange={(val) =>
                        setEventCategoryFilter(val as 'all' | EventLogCategory)
                      }
                      ariaLabel={isSi ? 'සිදුවීම් ප්‍රවර්ගය පෙරන්න' : 'Filter event log category'}
                      variant="panel"
                      size="xs"
                      options={[
                        { value: 'all', label: t('common.all') },
                        { value: 'planner', label: t('nav.planner') },
                        { value: 'tools', label: t('nav.tools') },
                        { value: 'room', label: t('nav.studyRoom') },
                        { value: 'exam', label: isSi ? 'විභාග' : 'Exams' },
                        { value: 'security', label: isSi ? 'ආරක්ෂාව' : 'Security' },
                        { value: 'system', label: isSi ? 'පද්ධතිය' : 'System' },
                      ]}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const filtered =
                          eventCategoryFilter === 'all'
                            ? eventLogEntries
                            : eventLogEntries.filter((e) => e.category === eventCategoryFilter);
                        void navigator.clipboard?.writeText(formatEventLogText(filtered));
                        setCopiedEvents(true);
                        window.setTimeout(() => setCopiedEvents(false), 1600);
                      }}
                      className="glass-panel inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-700 hover:brightness-110 dark:text-slate-200 whitespace-nowrap"
                    >
                      {copiedEvents ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedEvents ? t('common.copied') : t('common.copy')}
                    </button>
                    <button
                      type="button"
                      onClick={() => clearEventLog()}
                      className="glass-panel rounded-lg px-2.5 py-1 text-xs font-medium text-rose-500 hover:brightness-110 whitespace-nowrap"
                    >
                      {t('common.clear')}
                    </button>
                  </div>
                </div>

                {(() => {
                  const filtered =
                    eventCategoryFilter === 'all'
                      ? eventLogEntries
                      : eventLogEntries.filter((e) => e.category === eventCategoryFilter);
                  if (filtered.length === 0) {
                    return (
                      <div className="rounded-lg border border-dashed border-slate-300/60 px-3 py-4 text-center text-xs text-slate-500 dark:border-white/15 dark:text-slate-400">
                        {isSi
                          ? 'මෙම ප්‍රවර්ගයේ තවම සිදුවීම් වාර්තා වී නැත.'
                          : 'No events logged in this category yet.'}
                      </div>
                    );
                  }
                  const catLabelSi: Record<EventLogCategory, string> = {
                    planner: 'සැලසුම්',
                    tools: 'මෙවලම්',
                    room: 'කාමර',
                    exam: 'විභාග',
                    security: 'ආරක්ෂාව',
                    system: 'පද්ධතිය',
                  };
                  return (
                    <div className="learnos-scroll max-h-52 space-y-1.5 overflow-y-auto pr-1 text-xs">
                      {filtered.slice(0, 80).map((evt) => (
                        <div
                          key={evt.id}
                          className="glass-panel flex items-start justify-between gap-2 rounded-lg px-3 py-1.5"
                        >
                          <div className="min-w-0 flex-1">
                            <span className="mr-1.5 font-mono text-[10px] uppercase accent-text">
                              [{isSi ? catLabelSi[evt.category] || evt.category : evt.category}]
                            </span>
                            <span className="text-slate-800 dark:text-slate-200 break-words">
                              {evt.message}
                            </span>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                            {new Date(evt.ts).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            </div>
          )}
        </div>
      </motion.aside>
    </div>
  );
};
