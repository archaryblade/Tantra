import type {
  AccentId,
  AnimationLevel,
  ClickSparkColorId,
  InterfaceStyleId,
  ThemeId,
  UiAppearanceSettings,
  WallpaperId,
} from '../types.ts';

export const DEFAULT_APPEARANCE: UiAppearanceSettings = {
  themeId: 'obsidian',
  accentId: 'blue',
  customAccentHex: '',
  interfaceStyle: 'default',
  wallpaperId: 'aurora_mesh',
  glassBlur: 12,
  cardOpacity: 88,
  wallpaperOpacity: 60,
  borderStrength: 55,
  specularRim: true,
  animations: 'expressive',
  solidMode: false,
  customWallpaperUrl: '',
  cornerRadius: 'balanced',
  uiDensity: 'comfortable',
  fontScale: 100,
  fontPreset: 'outfit',
  clockFormat: '12h',
  showClockSeconds: true,
  showKpiStrip: true,
  hideCompletedBlocks: false,
  videoPlaylist: [],
  videoMode: 'rotate',
  activeVideoId: '',
  videoRotateSec: 45,
  videoRotateOnEnd: false,
  videoShuffle: false,
  videoMuted: true,
  videoVolume: 50,
  videoPlaybackRate: 1,
  videoDimming: 35,
  videoBlur: 0,
  snapCursor: {
    enabled: false,
    mode: 'always',
    strength: 'balanced',
    snapRangePx: 2,
    showOutline: false,
    showDot: false,
    showGuide: false,
  },
  cursorStyle: 'system',
  clickSpark: {
    enabled: true,
    trigger: 'controls',
    color: 'accent',
    customHex: '#60a5fa',
    count: 7,
    size: 8,
    radius: 16,
    duration: 320,
  },
  dock: {
    enabled: true,
    autoHide: false,
    showViews: true,
    scope: 'enabled',
    pinnedToolIds: [
      'paper_hub',
      'omr_sheet',
      'sleep_detector',
      'body_doubling',
      'ambient_mixer',
      'mini_tools',
      'extra_tools',
    ],
    iconSize: 36,
    magnification: 48,
  },
  menuBar: {
    autoHide: false,
    compact: true,
    showBrandLogo: true,
    showBrandText: true,
    showNavTabs: true,
    showClock: true,
    showEndDay: true,
    showSearch: true,
    showLanguage: true,
    showSound: false,
    showThemeToggle: false,
    showAccount: true,
  },
};

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  subtitle: string;
  isDark: boolean;
  bgHex: string;
  surfaceRgb: string;
  surface2Rgb: string;
  borderRgba: string;
  borderHiRgba: string;
  wp1: string;
  wp2: string;
  wp3: string;
  defaultAccent: AccentId;
}

export const THEMES: Record<ThemeId, ThemeMeta> = {
  obsidian: {
    id: 'obsidian',
    name: 'Obsidian Glass',
    subtitle: 'Deep midnight slate with crisp cobalt specular glass',
    isDark: true,
    bgHex: '#060913',
    surfaceRgb: '14, 19, 32',
    surface2Rgb: '22, 30, 50',
    borderRgba: 'rgba(255, 255, 255, 0.11)',
    borderHiRgba: 'rgba(255, 255, 255, 0.22)',
    wp1: 'rgba(59, 130, 246, 0.30)',
    wp2: 'rgba(16, 185, 129, 0.22)',
    wp3: 'rgba(99, 102, 241, 0.20)',
    defaultAccent: 'blue',
  },
  nord: {
    id: 'nord',
    name: 'Nordic Dark',
    subtitle: 'Arctic Polar Night slate with frosted glacier blue & aurora',
    isDark: true,
    bgHex: '#2e3440',
    surfaceRgb: '59, 66, 82',
    surface2Rgb: '67, 76, 94',
    borderRgba: 'rgba(216, 222, 233, 0.16)',
    borderHiRgba: 'rgba(136, 192, 208, 0.34)',
    wp1: 'rgba(136, 192, 208, 0.30)',
    wp2: 'rgba(94, 129, 172, 0.28)',
    wp3: 'rgba(163, 190, 140, 0.20)',
    defaultAccent: 'cyan',
  },
  gruvbox: {
    id: 'gruvbox',
    name: 'Gruvbox Dark',
    subtitle: 'Warm retro charcoal with golden amber, terracotta & aqua',
    isDark: true,
    bgHex: '#1d2021',
    surfaceRgb: '40, 40, 40',
    surface2Rgb: '60, 56, 54',
    borderRgba: 'rgba(235, 219, 178, 0.14)',
    borderHiRgba: 'rgba(250, 189, 47, 0.30)',
    wp1: 'rgba(215, 153, 33, 0.30)',
    wp2: 'rgba(254, 128, 25, 0.24)',
    wp3: 'rgba(142, 192, 124, 0.20)',
    defaultAccent: 'amber',
  },
  catppuccin: {
    id: 'catppuccin',
    name: 'Catppuccin Mocha',
    subtitle: 'Velvet mocha base with pastel lavender, mauve & sapphire',
    isDark: true,
    bgHex: '#1e1e2e',
    surfaceRgb: '36, 39, 58',
    surface2Rgb: '49, 50, 68',
    borderRgba: 'rgba(205, 214, 244, 0.14)',
    borderHiRgba: 'rgba(180, 190, 254, 0.30)',
    wp1: 'rgba(203, 166, 247, 0.28)',
    wp2: 'rgba(116, 199, 236, 0.24)',
    wp3: 'rgba(245, 194, 231, 0.18)',
    defaultAccent: 'violet',
  },
  dracula: {
    id: 'dracula',
    name: 'Dracula',
    subtitle: 'Classic midnight plum with vivid orchid, pink & frost cyan',
    isDark: true,
    bgHex: '#191a26',
    surfaceRgb: '40, 42, 54',
    surface2Rgb: '52, 55, 70',
    borderRgba: 'rgba(248, 248, 242, 0.13)',
    borderHiRgba: 'rgba(189, 147, 249, 0.32)',
    wp1: 'rgba(189, 147, 249, 0.32)',
    wp2: 'rgba(255, 121, 198, 0.22)',
    wp3: 'rgba(139, 233, 253, 0.20)',
    defaultAccent: 'violet',
  },
  tokyo: {
    id: 'tokyo',
    name: 'Tokyo Midnight',
    subtitle: 'Velvet indigo night with electric violet and rose rim',
    isDark: true,
    bgHex: '#090716',
    surfaceRgb: '19, 15, 38',
    surface2Rgb: '30, 24, 58',
    borderRgba: 'rgba(196, 181, 253, 0.14)',
    borderHiRgba: 'rgba(167, 139, 250, 0.28)',
    wp1: 'rgba(139, 92, 246, 0.34)',
    wp2: 'rgba(244, 63, 94, 0.22)',
    wp3: 'rgba(59, 130, 246, 0.20)',
    defaultAccent: 'violet',
  },
  monokai: {
    id: 'monokai',
    name: 'Monokai Pro',
    subtitle: 'Smoked obsidian studio with warm gold, coral & mint glass',
    isDark: true,
    bgHex: '#1e1d22',
    surfaceRgb: '45, 42, 46',
    surface2Rgb: '64, 60, 66',
    borderRgba: 'rgba(252, 252, 250, 0.13)',
    borderHiRgba: 'rgba(255, 216, 102, 0.30)',
    wp1: 'rgba(255, 216, 102, 0.26)',
    wp2: 'rgba(255, 97, 136, 0.22)',
    wp3: 'rgba(169, 220, 118, 0.18)',
    defaultAccent: 'amber',
  },
  rosepine: {
    id: 'rosepine',
    name: 'Rosé Pine',
    subtitle: 'Soho dusk velvet with muted rose, iris & coastal foam',
    isDark: true,
    bgHex: '#191724',
    surfaceRgb: '31, 29, 46',
    surface2Rgb: '38, 35, 58',
    borderRgba: 'rgba(224, 222, 244, 0.13)',
    borderHiRgba: 'rgba(235, 188, 186, 0.30)',
    wp1: 'rgba(196, 167, 231, 0.28)',
    wp2: 'rgba(235, 111, 146, 0.22)',
    wp3: 'rgba(156, 207, 216, 0.20)',
    defaultAccent: 'rose',
  },
  solarized: {
    id: 'solarized',
    name: 'Solarized Dark',
    subtitle: 'Precision deep oceanic teal with cyan, cobalt & ochre',
    isDark: true,
    bgHex: '#002b36',
    surfaceRgb: '7, 54, 66',
    surface2Rgb: '14, 70, 84',
    borderRgba: 'rgba(147, 161, 161, 0.18)',
    borderHiRgba: 'rgba(42, 161, 152, 0.35)',
    wp1: 'rgba(42, 161, 152, 0.30)',
    wp2: 'rgba(38, 139, 210, 0.26)',
    wp3: 'rgba(181, 137, 0, 0.18)',
    defaultAccent: 'cyan',
  },
  everforest: {
    id: 'everforest',
    name: 'Everforest Dark',
    subtitle: 'Soft slate-moss green tuned for long zero-glare sessions',
    isDark: true,
    bgHex: '#232a2e',
    surfaceRgb: '45, 53, 59',
    surface2Rgb: '55, 65, 72',
    borderRgba: 'rgba(211, 198, 170, 0.14)',
    borderHiRgba: 'rgba(167, 192, 128, 0.32)',
    wp1: 'rgba(167, 192, 128, 0.28)',
    wp2: 'rgba(131, 192, 146, 0.24)',
    wp3: 'rgba(219, 188, 127, 0.18)',
    defaultAccent: 'emerald',
  },
  aurora: {
    id: 'aurora',
    name: 'Aurora Borealis',
    subtitle: 'Deep arctic teal with glowing cyan & emerald drift',
    isDark: true,
    bgHex: '#041016',
    surfaceRgb: '10, 24, 32',
    surface2Rgb: '16, 38, 48',
    borderRgba: 'rgba(165, 243, 252, 0.13)',
    borderHiRgba: 'rgba(103, 232, 249, 0.28)',
    wp1: 'rgba(6, 182, 212, 0.34)',
    wp2: 'rgba(16, 185, 129, 0.28)',
    wp3: 'rgba(56, 189, 248, 0.20)',
    defaultAccent: 'cyan',
  },
  forest: {
    id: 'forest',
    name: 'Forest Sanctuary',
    subtitle: 'Deep botanical moss with calm emerald & amber light',
    isDark: true,
    bgHex: '#05100b',
    surfaceRgb: '11, 24, 18',
    surface2Rgb: '18, 38, 28',
    borderRgba: 'rgba(167, 243, 208, 0.13)',
    borderHiRgba: 'rgba(52, 211, 153, 0.26)',
    wp1: 'rgba(16, 185, 129, 0.32)',
    wp2: 'rgba(245, 158, 11, 0.18)',
    wp3: 'rgba(20, 184, 166, 0.22)',
    defaultAccent: 'emerald',
  },
  crimson: {
    id: 'crimson',
    name: 'Crimson Velocity',
    subtitle: 'Carbon charcoal surface tuned for hardcore sprints',
    isDark: true,
    bgHex: '#10070a',
    surfaceRgb: '26, 13, 18',
    surface2Rgb: '40, 20, 28',
    borderRgba: 'rgba(253, 164, 175, 0.14)',
    borderHiRgba: 'rgba(251, 113, 133, 0.28)',
    wp1: 'rgba(244, 63, 94, 0.30)',
    wp2: 'rgba(245, 158, 11, 0.20)',
    wp3: 'rgba(168, 85, 247, 0.18)',
    defaultAccent: 'rose',
  },
  daylight: {
    id: 'daylight',
    name: 'Nordic Daylight',
    subtitle: 'Frosted alabaster glass over soft sapphire air',
    isDark: false,
    bgHex: '#eaf0f8',
    surfaceRgb: '255, 255, 255',
    surface2Rgb: '241, 245, 252',
    borderRgba: 'rgba(15, 23, 42, 0.10)',
    borderHiRgba: 'rgba(15, 23, 42, 0.20)',
    wp1: 'rgba(59, 130, 246, 0.22)',
    wp2: 'rgba(16, 185, 129, 0.18)',
    wp3: 'rgba(139, 92, 246, 0.16)',
    defaultAccent: 'blue',
  },
  gruvbox_light: {
    id: 'gruvbox_light',
    name: 'Gruvbox Light',
    subtitle: 'Warm vintage parchment glass with amber & sage ink',
    isDark: false,
    bgHex: '#fbf1c7',
    surfaceRgb: '253, 246, 215',
    surface2Rgb: '242, 229, 188',
    borderRgba: 'rgba(60, 56, 54, 0.14)',
    borderHiRgba: 'rgba(181, 118, 20, 0.28)',
    wp1: 'rgba(215, 153, 33, 0.22)',
    wp2: 'rgba(152, 151, 26, 0.16)',
    wp3: 'rgba(214, 93, 14, 0.16)',
    defaultAccent: 'amber',
  },
  catppuccin_latte: {
    id: 'catppuccin_latte',
    name: 'Catppuccin Latte',
    subtitle: 'Crisp warm studio paper with lavender & sky glass',
    isDark: false,
    bgHex: '#eff1f5',
    surfaceRgb: '255, 255, 255',
    surface2Rgb: '230, 233, 239',
    borderRgba: 'rgba(76, 79, 105, 0.12)',
    borderHiRgba: 'rgba(136, 57, 239, 0.26)',
    wp1: 'rgba(136, 57, 239, 0.18)',
    wp2: 'rgba(30, 102, 245, 0.16)',
    wp3: 'rgba(23, 146, 153, 0.16)',
    defaultAccent: 'violet',
  },
};

export interface AccentMeta {
  id: AccentId;
  name: string;
  hex: string;
  hoverHex: string;
  softRgba: string;
}

export const ACCENTS: Record<AccentId, AccentMeta> = {
  blue: {
    id: 'blue',
    name: 'Cobalt Blue',
    hex: '#2563eb',
    hoverHex: '#3b82f6',
    softRgba: 'rgba(59, 130, 246, 0.16)',
  },
  indigo: {
    id: 'indigo',
    name: 'Deep Indigo',
    hex: '#4f46e5',
    hoverHex: '#6366f1',
    softRgba: 'rgba(99, 102, 241, 0.17)',
  },
  cyan: {
    id: 'cyan',
    name: 'Electric Cyan',
    hex: '#0891b2',
    hoverHex: '#06b6d4',
    softRgba: 'rgba(6, 182, 212, 0.16)',
  },
  teal: {
    id: 'teal',
    name: 'Arctic Teal',
    hex: '#0d9488',
    hoverHex: '#14b8a6',
    softRgba: 'rgba(20, 184, 166, 0.16)',
  },
  emerald: {
    id: 'emerald',
    name: 'Emerald',
    hex: '#059669',
    hoverHex: '#10b981',
    softRgba: 'rgba(16, 185, 129, 0.16)',
  },
  lime: {
    id: 'lime',
    name: 'Citrus Lime',
    hex: '#65a30d',
    hoverHex: '#84cc16',
    softRgba: 'rgba(132, 204, 22, 0.16)',
  },
  amber: {
    id: 'amber',
    name: 'Solar Amber',
    hex: '#d97706',
    hoverHex: '#f59e0b',
    softRgba: 'rgba(245, 158, 11, 0.16)',
  },
  coral: {
    id: 'coral',
    name: 'Warm Coral',
    hex: '#ea580c',
    hoverHex: '#f97316',
    softRgba: 'rgba(249, 115, 22, 0.16)',
  },
  rose: {
    id: 'rose',
    name: 'Crimson Rose',
    hex: '#e11d48',
    hoverHex: '#f43f5e',
    softRgba: 'rgba(244, 63, 94, 0.16)',
  },
  fuchsia: {
    id: 'fuchsia',
    name: 'Neon Fuchsia',
    hex: '#c026d3',
    hoverHex: '#e879f9',
    softRgba: 'rgba(217, 70, 239, 0.17)',
  },
  violet: {
    id: 'violet',
    name: 'Royal Violet',
    hex: '#7c3aed',
    hoverHex: '#8b5cf6',
    softRgba: 'rgba(139, 92, 246, 0.18)',
  },
  slate: {
    id: 'slate',
    name: 'Graphite Mono',
    hex: '#475569',
    hoverHex: '#64748b',
    softRgba: 'rgba(100, 116, 139, 0.18)',
  },
};

export interface InterfaceStyleMeta {
  id: InterfaceStyleId;
  name: string;
  description: string;
}

export const INTERFACE_STYLES: InterfaceStyleMeta[] = [
  {
    id: 'default',
    name: 'Studio Glass',
    description: 'Balanced translucent glass cards, soft specular rims, and calm depth',
  },
  {
    id: 'glitch_hairline',
    name: 'Kinetic Hairline',
    description:
      'Minimal, sharp-cornered, flat interface with hairline borders and generous whitespace; glitch effects (RGB split, scanlines, brief jitter) on interaction states only',
  },
  {
    id: 'swiss_editorial',
    name: 'Swiss Editorial',
    description: 'Flat high-contrast planes, strict 1px grid rules, crisp corners, zero blur',
  },
  {
    id: 'bento_soft',
    name: 'Tactile Bento',
    description: 'Generous 22px rounded tiles, airy whitespace, and pillowy elevation',
  },
  {
    id: 'terminal_hud',
    name: 'Monolith HUD',
    description: 'Square-cornered instrumentation panels, crisp gridlines, and monospace readouts',
  },
  {
    id: 'zen_ink',
    name: 'Silent Canvas',
    description: 'Distraction-free flat canvas with faint hairline dividers and zero shadows',
  },
];

export interface WallpaperMeta {
  id: WallpaperId;
  name: string;
  description: string;
}

export const WALLPAPERS: WallpaperMeta[] = [
  {
    id: 'video',
    name: 'Live Video',
    description: 'Play one video on loop or rotate smoothly across your personal video playlist',
  },
  {
    id: 'aurora_mesh',
    name: 'Aurora Mesh',
    description: 'Slow drifting atmospheric ribbons glowing smoothly under frosted glass',
  },
  {
    id: 'starfield',
    name: 'Starfield Drift',
    description: 'Deep space parallax particles & gentle orbital motion on 60fps canvas',
  },
  {
    id: 'nebula_waves',
    name: 'Cosmic Nebula',
    description: 'Layered flowing wave contours with volumetric depth',
  },
  {
    id: 'constellation',
    name: 'Constellation Grid',
    description: 'Connected geometric nodes drifting softly in the background',
  },
  {
    id: 'minimal_gradient',
    name: 'Minimal Breathing',
    description: 'Calm subtle studio gradient with ultra-gentle luminance pulse',
  },
  {
    id: 'solid',
    name: 'Clean Solid',
    description: 'Pure distraction-free solid canvas without animated layers',
  },
];

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const r = parseInt(full.slice(0, 2), 16) || 59;
  const g = parseInt(full.slice(2, 4), 16) || 130;
  const b = parseInt(full.slice(4, 6), 16) || 246;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const VALID_SPARK_COLORS = new Set<ClickSparkColorId>([
  'accent',
  'white',
  'cyan',
  'emerald',
  'teal',
  'indigo',
  'violet',
  'fuchsia',
  'coral',
  'rose',
  'gold',
  'rainbow',
  'custom',
]);

const VALID_INTERFACES = new Set<InterfaceStyleId>([
  'default',
  'glitch_hairline',
  'swiss_editorial',
  'bento_soft',
  'terminal_hud',
  'zen_ink',
]);

export function resolveAppearance(raw?: Partial<UiAppearanceSettings> | null): UiAppearanceSettings {
  const cleanCustomHex =
    typeof raw?.customAccentHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.customAccentHex.trim())
      ? raw.customAccentHex.trim()
      : '';
  const cleanSparkCustomHex =
    typeof raw?.clickSpark?.customHex === 'string' &&
    /^#[0-9a-fA-F]{6}$/.test(raw.clickSpark.customHex.trim())
      ? raw.clickSpark.customHex.trim()
      : DEFAULT_APPEARANCE.clickSpark!.customHex;
  const defaultMenuBar = DEFAULT_APPEARANCE.menuBar!;
  return {
    themeId: raw?.themeId && THEMES[raw.themeId] ? raw.themeId : DEFAULT_APPEARANCE.themeId,
    accentId: raw?.accentId && ACCENTS[raw.accentId] ? raw.accentId : DEFAULT_APPEARANCE.accentId,
    customAccentHex: cleanCustomHex,
    interfaceStyle:
      raw?.interfaceStyle && VALID_INTERFACES.has(raw.interfaceStyle)
        ? raw.interfaceStyle
        : DEFAULT_APPEARANCE.interfaceStyle,
    wallpaperId:
      raw?.wallpaperId && WALLPAPERS.some((w) => w.id === raw.wallpaperId)
        ? raw.wallpaperId
        : DEFAULT_APPEARANCE.wallpaperId,
    glassBlur:
      typeof raw?.glassBlur === 'number'
        ? Math.max(0, Math.min(28, Math.round(raw.glassBlur)))
        : DEFAULT_APPEARANCE.glassBlur,
    cardOpacity:
      typeof raw?.cardOpacity === 'number'
        ? Math.max(50, Math.min(96, Math.round(raw.cardOpacity)))
        : DEFAULT_APPEARANCE.cardOpacity,
    wallpaperOpacity:
      typeof raw?.wallpaperOpacity === 'number'
        ? Math.max(15, Math.min(100, Math.round(raw.wallpaperOpacity)))
        : DEFAULT_APPEARANCE.wallpaperOpacity,
    borderStrength:
      typeof raw?.borderStrength === 'number'
        ? Math.max(0, Math.min(100, Math.round(raw.borderStrength)))
        : DEFAULT_APPEARANCE.borderStrength,
    specularRim: raw?.specularRim !== undefined ? Boolean(raw.specularRim) : true,
    animations:
      raw?.animations === 'expressive' || raw?.animations === 'smooth' || raw?.animations === 'reduced'
        ? raw.animations
        : DEFAULT_APPEARANCE.animations,
    solidMode: Boolean(raw?.solidMode),
    customWallpaperUrl: raw?.customWallpaperUrl || '',
    cornerRadius:
      raw?.cornerRadius === 'sharp' || raw?.cornerRadius === 'balanced' || raw?.cornerRadius === 'soft'
        ? raw.cornerRadius
        : DEFAULT_APPEARANCE.cornerRadius,
    uiDensity:
      raw?.uiDensity === 'compact' || raw?.uiDensity === 'comfortable'
        ? raw.uiDensity
        : DEFAULT_APPEARANCE.uiDensity,
    fontScale:
      typeof raw?.fontScale === 'number'
        ? Math.max(88, Math.min(115, Math.round(raw.fontScale)))
        : DEFAULT_APPEARANCE.fontScale,
    fontPreset:
      raw?.fontPreset === 'outfit' ||
      raw?.fontPreset === 'jakarta' ||
      raw?.fontPreset === 'editorial' ||
      raw?.fontPreset === 'mono'
        ? raw.fontPreset
        : DEFAULT_APPEARANCE.fontPreset,
    clockFormat: raw?.clockFormat === '24h' ? '24h' : '12h',
    showClockSeconds: raw?.showClockSeconds !== undefined ? Boolean(raw.showClockSeconds) : true,
    showKpiStrip: raw?.showKpiStrip !== undefined ? Boolean(raw.showKpiStrip) : true,
    hideCompletedBlocks: Boolean(raw?.hideCompletedBlocks),
    videoPlaylist: Array.isArray(raw?.videoPlaylist) ? raw.videoPlaylist : [],
    videoMode: raw?.videoMode === 'single' ? 'single' : 'rotate',
    activeVideoId: raw?.activeVideoId || '',
    videoRotateSec:
      typeof raw?.videoRotateSec === 'number'
        ? Math.max(5, Math.min(600, Math.round(raw.videoRotateSec)))
        : DEFAULT_APPEARANCE.videoRotateSec,
    videoRotateOnEnd: Boolean(raw?.videoRotateOnEnd),
    videoShuffle: Boolean(raw?.videoShuffle),
    videoMuted: raw?.videoMuted !== undefined ? Boolean(raw.videoMuted) : true,
    videoVolume:
      typeof raw?.videoVolume === 'number'
        ? Math.max(0, Math.min(100, Math.round(raw.videoVolume)))
        : DEFAULT_APPEARANCE.videoVolume,
    videoPlaybackRate:
      typeof raw?.videoPlaybackRate === 'number'
        ? Math.max(0.5, Math.min(2, raw.videoPlaybackRate))
        : DEFAULT_APPEARANCE.videoPlaybackRate,
    videoDimming:
      typeof raw?.videoDimming === 'number'
        ? Math.max(0, Math.min(85, Math.round(raw.videoDimming)))
        : DEFAULT_APPEARANCE.videoDimming,
    videoBlur:
      typeof raw?.videoBlur === 'number'
        ? Math.max(0, Math.min(16, Math.round(raw.videoBlur)))
        : DEFAULT_APPEARANCE.videoBlur,
    snapCursor: {
      enabled: raw?.cursorStyle
        ? raw.cursorStyle === 'snap'
        : Boolean(raw?.snapCursor?.enabled),
      mode: raw?.snapCursor?.mode === 'drag' ? 'drag' : 'always',
      strength:
        raw?.snapCursor?.strength === 'subtle' || raw?.snapCursor?.strength === 'magnetic'
          ? raw.snapCursor.strength
          : 'balanced',
      snapRangePx:
        typeof raw?.snapCursor?.snapRangePx === 'number'
          ? Math.max(1, Math.min(24, Math.round(raw.snapCursor.snapRangePx)))
          : 2,
      showOutline: Boolean(raw?.snapCursor?.showOutline),
      showDot: Boolean(raw?.snapCursor?.showDot),
      showGuide: Boolean(raw?.snapCursor?.showGuide),
    },
    cursorStyle:
      raw?.cursorStyle === 'snap' ||
      raw?.cursorStyle === 'pointer' ||
      raw?.cursorStyle === 'target' ||
      raw?.cursorStyle === 'ring' ||
      raw?.cursorStyle === 'system'
        ? raw.cursorStyle
        : raw?.snapCursor?.enabled
          ? 'snap'
          : 'system',
    clickSpark: {
      enabled: raw?.clickSpark?.enabled !== undefined ? Boolean(raw.clickSpark.enabled) : true,
      trigger: raw?.clickSpark?.trigger === 'anywhere' ? 'anywhere' : 'controls',
      color:
        raw?.clickSpark?.color && VALID_SPARK_COLORS.has(raw.clickSpark.color)
          ? raw.clickSpark.color
          : 'accent',
      customHex: cleanSparkCustomHex,
      count:
        typeof raw?.clickSpark?.count === 'number'
          ? Math.max(4, Math.min(14, Math.round(raw.clickSpark.count)))
          : 7,
      size:
        typeof raw?.clickSpark?.size === 'number'
          ? Math.max(4, Math.min(18, Math.round(raw.clickSpark.size)))
          : 8,
      radius:
        typeof raw?.clickSpark?.radius === 'number'
          ? Math.max(8, Math.min(40, Math.round(raw.clickSpark.radius)))
          : 16,
      duration:
        typeof raw?.clickSpark?.duration === 'number'
          ? Math.max(160, Math.min(700, Math.round(raw.clickSpark.duration)))
          : 320,
    },
    dock: {
      enabled: raw?.dock?.enabled !== undefined ? Boolean(raw.dock.enabled) : true,
      autoHide: Boolean(raw?.dock?.autoHide),
      showViews: raw?.dock?.showViews !== undefined ? Boolean(raw.dock.showViews) : true,
      scope:
        raw?.dock?.scope === 'enabled' || raw?.dock?.scope === 'pinned' || raw?.dock?.scope === 'all'
          ? raw.dock.scope
          : 'enabled',
      pinnedToolIds: Array.isArray(raw?.dock?.pinnedToolIds)
        ? raw.dock.pinnedToolIds.filter((id): id is string => typeof id === 'string')
        : DEFAULT_APPEARANCE.dock!.pinnedToolIds,
      iconSize:
        typeof raw?.dock?.iconSize === 'number'
          ? Math.max(28, Math.min(44, Math.round(raw.dock.iconSize)))
          : 36,
      magnification:
        typeof raw?.dock?.magnification === 'number'
          ? Math.max(28, Math.min(64, Math.round(raw.dock.magnification)))
          : 48,
    },
    menuBar: {
      autoHide: raw?.menuBar?.autoHide ?? defaultMenuBar.autoHide,
      compact: raw?.menuBar?.compact ?? defaultMenuBar.compact,
      showBrandLogo: raw?.menuBar?.showBrandLogo ?? defaultMenuBar.showBrandLogo,
      showBrandText: raw?.menuBar?.showBrandText ?? defaultMenuBar.showBrandText,
      showNavTabs: raw?.menuBar?.showNavTabs ?? defaultMenuBar.showNavTabs,
      showClock: raw?.menuBar?.showClock ?? defaultMenuBar.showClock,
      showEndDay: raw?.menuBar?.showEndDay ?? defaultMenuBar.showEndDay,
      showSearch: raw?.menuBar?.showSearch ?? defaultMenuBar.showSearch,
      showLanguage: raw?.menuBar?.showLanguage ?? defaultMenuBar.showLanguage,
      showSound: raw?.menuBar?.showSound ?? defaultMenuBar.showSound,
      showThemeToggle: raw?.menuBar?.showThemeToggle ?? defaultMenuBar.showThemeToggle,
      showAccount: raw?.menuBar?.showAccount ?? defaultMenuBar.showAccount,
    },
  };
}

export function applyAppearanceToDocument(cfg: UiAppearanceSettings): void {
  const theme = THEMES[cfg.themeId] || THEMES.obsidian;
  const accent = ACCENTS[cfg.accentId] || ACCENTS.blue;
  const root = document.documentElement;

  root.classList.toggle('dark', theme.isDark);
  root.classList.toggle('reduced-motion', cfg.animations === 'reduced');
  root.dataset.theme = theme.id;
  root.dataset.interface = cfg.interfaceStyle || 'default';
  root.dataset.solid = cfg.solidMode ? '1' : '0';
  root.dataset.density = cfg.uiDensity || 'comfortable';
  root.style.fontSize = `${cfg.fontScale || 100}%`;

  const preset = cfg.fontPreset || 'outfit';
  if (preset === 'jakarta') {
    root.style.setProperty('--font-sans', '"Noto Sans Sinhala", "Plus Jakarta Sans", -apple-system, sans-serif');
    root.style.setProperty('--font-display', '"Plus Jakarta Sans", "Noto Sans Sinhala", sans-serif');
  } else if (preset === 'editorial') {
    root.style.setProperty('--font-sans', '"Noto Sans Sinhala", "Plus Jakarta Sans", -apple-system, sans-serif');
    root.style.setProperty('--font-display', '"Fraunces", "Noto Sans Sinhala", Georgia, serif');
  } else if (preset === 'mono') {
    root.style.setProperty('--font-sans', '"JetBrains Mono", "Noto Sans Sinhala", monospace');
    root.style.setProperty('--font-display', '"JetBrains Mono", "Noto Sans Sinhala", monospace');
  } else {
    root.style.setProperty('--font-sans', '"Noto Sans Sinhala", "Outfit", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif');
    root.style.setProperty('--font-display', '"Outfit", "Noto Sans Sinhala", sans-serif');
  }

  const cardAlpha = cfg.solidMode ? 0.98 : cfg.cardOpacity / 100;
  const subAlpha = cfg.solidMode ? 0.96 : Math.min(0.95, cardAlpha + 0.08);
  const blurPx = cfg.solidMode ? 0 : cfg.glassBlur;
  const radiusPx =
    cfg.cornerRadius === 'sharp' ? 10 : cfg.cornerRadius === 'soft' ? 22 : 16;

  const strength = cfg.borderStrength ?? 50;
  const borderAlpha = Number((0.03 + (strength / 100) * 0.24).toFixed(3));
  const computedBorder = theme.isDark
    ? `rgba(255, 255, 255, ${borderAlpha})`
    : `rgba(15, 23, 42, ${borderAlpha})`;

  root.style.setProperty('--bg-canvas', theme.bgHex);
  root.style.setProperty('--glass-surface', `rgba(${theme.surfaceRgb}, ${cardAlpha.toFixed(2)})`);
  root.style.setProperty('--glass-surface-2', `rgba(${theme.surface2Rgb}, ${subAlpha.toFixed(2)})`);
  root.style.setProperty('--glass-border', computedBorder);
  root.style.setProperty('--glass-border-hi', theme.borderHiRgba);
  root.style.setProperty('--glass-blur', `${blurPx}px`);
  root.style.setProperty('--glass-radius', `${radiusPx}px`);
  root.style.setProperty(
    '--glass-spec',
    cfg.specularRim === false
      ? 'none'
      : theme.isDark
        ? 'inset 0 1px 0 rgba(255, 255, 255, 0.16), inset 0 -1px 0 rgba(255, 255, 255, 0.04)'
        : 'inset 0 1px 0 rgba(255, 255, 255, 0.85), inset 0 -1px 0 rgba(15, 23, 42, 0.04)'
  );
  root.style.setProperty(
    '--glass-shadow',
    theme.isDark
      ? '0 12px 30px -10px rgba(0, 0, 0, 0.55), 0 1px 3px rgba(0, 0, 0, 0.25)'
      : '0 10px 26px -10px rgba(15, 23, 42, 0.12), 0 1px 3px rgba(15, 23, 42, 0.05)'
  );

  const activeHex = cfg.customAccentHex || accent.hex;
  const activeHoverHex = cfg.customAccentHex || accent.hoverHex;
  const activeSoft = cfg.customAccentHex ? hexToRgba(cfg.customAccentHex, 0.18) : accent.softRgba;
  root.style.setProperty('--accent-primary', activeHex);
  root.style.setProperty('--accent-hover', activeHoverHex);
  root.style.setProperty('--accent-soft', activeSoft);
  root.style.setProperty('--wp-1', theme.wp1);
  root.style.setProperty('--wp-2', theme.wp2);
  root.style.setProperty('--wp-3', theme.wp3);
  root.style.setProperty('--wp-opacity', String(cfg.wallpaperOpacity / 100));
}

export function getSpringForLevel(level: AnimationLevel) {
  if (level === 'reduced') return { duration: 0.05 };
  if (level === 'smooth') return { type: 'spring' as const, stiffness: 320, damping: 32, mass: 0.9 };
  return { type: 'spring' as const, stiffness: 460, damping: 32, mass: 0.78 };
}

const THEME_SI: Record<ThemeId, { name: string; subtitle: string }> = {
  obsidian: {
    name: 'ඔබ්සිඩියන් වීදුරු',
    subtitle: 'ගැඹුරු මධ්‍යම රාත්‍රී පසුබිම හා නිල් වීදුරු දීප්තිය',
  },
  nord: {
    name: 'නෝර්ඩික් අඳුරු',
    subtitle: 'උතුරු ධ්‍රැව රාත්‍රී පසුබිම හා හිම නිල් ආලෝකය',
  },
  gruvbox: {
    name: 'ගෘව්බොක්ස් අඳුරු',
    subtitle: 'උණුසුම් රන්වන් කහ, තඹ හා සාම්ප්‍රදායික අඳුරු වර්ණ',
  },
  catppuccin: {
    name: 'මෝකා වෙල්වට්',
    subtitle: 'මෘදු කෝපි අඳුරු පසුබිම හා දම්-නිල් පැහැයන්',
  },
  dracula: {
    name: 'ඩ්‍රැකියුලා රාත්‍රී',
    subtitle: 'දීප්තිමත් දම්, රෝස හා සිසිල් නිල් පසුබිම',
  },
  tokyo: {
    name: 'ටෝකියෝ මධ්‍යම රාත්‍රිය',
    subtitle: 'ගැඹුරු ඉන්ඩිගෝ රාත්‍රිය හා විදුලි දම් ආලෝකය',
  },
  monokai: {
    name: 'මොනොකායි ස්ටුඩියෝ',
    subtitle: 'උණුසුම් රන්, කොරල් හා මින්ට් වීදුරු පෙනුම',
  },
  rosepine: {
    name: 'රෝස් පයින් සැඳෑව',
    subtitle: 'මෘදු සැඳෑ දම්, රෝස හා වෙරළ නිල් වර්ණ',
  },
  solarized: {
    name: 'සාගර අඳුරු',
    subtitle: 'ගැඹුරු සාගර කොළ-නිල් පසුබිම හා පැහැදිලි වර්ණ',
  },
  everforest: {
    name: 'වන අඳුරු',
    subtitle: 'දිගු කාලීන අධ්‍යයනයට සුදුසු සෞම්‍ය කොළ පැහැය',
  },
  aurora: {
    name: 'අවුරෝරා ආලෝකය',
    subtitle: 'ගැඹුරු ආක්ටික් නිල් හා දිදුලන කොළ රැළි',
  },
  forest: {
    name: 'වන අභයභූමිය',
    subtitle: 'ශාන්ත හරිත වනාන්තර හා උණුසුම් රන් ආලෝකය',
  },
  crimson: {
    name: 'රක්ත වේගය',
    subtitle: 'දැඩි අධ්‍යයන වේගය සඳහා කාබන් අඟුරු පසුබිම',
  },
  daylight: {
    name: 'දිවා ආලෝකය',
    subtitle: 'පැහැදිලි සුදු වීදුරු හා මෘදු නිල් අහස',
  },
  gruvbox_light: {
    name: 'උණුසුම් පත්‍රිකා ආලෝකය',
    subtitle: 'පැරණි පත්‍රිකා පැහැය හා උණුසුම් තඹ අකුරු',
  },
  catppuccin_latte: {
    name: 'ලාටේ දිවා පත්‍රය',
    subtitle: 'පිරිසිදු සුදු කඩදාසි පසුබිම හා දම්-නිල් වීදුරු',
  },
};

const ACCENT_SI: Record<AccentId, string> = {
  blue: 'කොබෝල්ට් නිල්',
  indigo: 'ගැඹුරු ඉන්ඩිගෝ',
  cyan: 'විදුලි නිල්',
  teal: 'ආක්ටික් තද නිල්',
  emerald: 'මරකත කොළ',
  lime: 'පැහැදිලි ලයිම් කොළ',
  amber: 'සූර්ය රන්වන්',
  coral: 'උණුසුම් කොරල්',
  rose: 'රක්ත රෝස',
  fuchsia: 'දිලිසෙන දම් රෝස',
  violet: 'රාජකීය දම්',
  slate: 'මිනිරන් අළු',
};

const INTERFACE_STYLE_SI: Record<InterfaceStyleId, { name: string; description: string }> = {
  default: {
    name: 'ස්ටුඩියෝ වීදුරු',
    description: 'සුමට වීදුරු කාඩ්පත්, මෘදු දාර දීප්තිය සහ සමතුලිත ගැඹුර',
  },
  glitch_hairline: {
    name: 'චලන රේඛා (කෙස් රේඛා)',
    description:
      'තියුණු කෙළවර, පැතලි මතුපිට, සියුම් කෙස් රේඛා දාර හා පුළුල් ඉඩකඩ; ස්පර්ශ කරන විට පමණක් සියුම් වර්ණ විභේදන හා කම්පන ප්‍රයෝග',
  },
  swiss_editorial: {
    name: 'ස්විස් මුද්‍රණ ශෛලිය',
    description: 'පැතලි පැහැදිලි මතුපිට, තියුණු රේඛා සහ බොඳවීම් රහිත පිරිසැලසුම',
  },
  bento_soft: {
    name: 'මෘදු බෙන්ටෝ කොටු',
    description: 'වටකුරු කෙළවර, සුවපහසු ඉඩකඩ සහ සැහැල්ලු ගැඹුර',
  },
  terminal_hud: {
    name: 'ඒකලිත පර්යන්ත පුවරුව',
    description: 'කොටු හැඩැති දාර, නිරවද්‍ය ඉලක්කම් සහ පැහැදිලි සීමා රේඛා',
  },
  zen_ink: {
    name: 'නිහඬ කැන්වසය',
    description: 'සෙවනැලි රහිත, සියුම් බෙදුම් රේඛා සහිත සන්සුන් වැඩබිම',
  },
};

const WALLPAPER_SI: Record<WallpaperId, { name: string; description: string }> = {
  video: {
    name: 'සජීවී වීඩියෝ',
    description: 'එක් වීඩියෝවක් නැවත වාදනය කරන්න හෝ ඔබේ වීඩියෝ ලැයිස්තුව අතර මාරු වන්න',
  },
  aurora_mesh: {
    name: 'අවුරෝරා රැළි',
    description: 'වීදුරු පසුබිම යටින් සෙමින් ගලන වර්ණවත් ආලෝක රැළි',
  },
  starfield: {
    name: 'තරු අභ්‍යවකාශ ගමන',
    description: 'ගැඹුරු අභ්‍යවකාශයේ සුමටව චලනය වන තරු අංශු පසුබිම',
  },
  nebula_waves: {
    name: 'විශ්ව නෙබියුලා',
    description: 'බහු ස්ථර ගැඹුරකින් ගලන ආලෝක තරංග රටා',
  },
  constellation: {
    name: 'තාරකා රටා ජාලය',
    description: 'පසුබිමේ සුමටව සම්බන්ධ වී චලනය වන ජ්‍යාමිතික තරු ලක්ෂ්‍ය',
  },
  minimal_gradient: {
    name: 'සෞම්‍ය හුස්ම ගැනීම',
    description: 'මෘදු ආලෝක ස්පන්දනයක් සහිත සරල ශාන්ත පසුබිම',
  },
  solid: {
    name: 'පිරිසිදු ඒකවර්ණ',
    description: 'සජීවී චලනයන් නොමැති අවධානය බිඳ නොදමන ඒකවර්ණ පසුබිම',
  },
};

export function getThemeMetaI18n(id: ThemeId, lang: 'en' | 'si'): { name: string; subtitle: string } {
  const base = THEMES[id] || THEMES.obsidian;
  if (lang === 'si') return THEME_SI[id] || { name: base.name, subtitle: base.subtitle };
  return { name: base.name, subtitle: base.subtitle };
}

export function getAccentMetaI18n(id: AccentId, lang: 'en' | 'si'): string {
  const base = ACCENTS[id] || ACCENTS.blue;
  if (lang === 'si') return ACCENT_SI[id] || base.name;
  return base.name;
}

export function getInterfaceStyleMetaI18n(
  id: InterfaceStyleId,
  lang: 'en' | 'si'
): { name: string; description: string } {
  const base = INTERFACE_STYLES.find((s) => s.id === id) || INTERFACE_STYLES[0];
  if (lang === 'si') return INTERFACE_STYLE_SI[id] || { name: base.name, description: base.description };
  return { name: base.name, description: base.description };
}

export function getWallpaperMetaI18n(id: WallpaperId, lang: 'en' | 'si'): { name: string; description: string } {
  const base = WALLPAPERS.find((w) => w.id === id) || WALLPAPERS[0];
  if (lang === 'si') return WALLPAPER_SI[id] || { name: base.name, description: base.description };
  return { name: base.name, description: base.description };
}

