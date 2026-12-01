import type { WorklogDB } from '../types.ts';
import { ambientMixerToolPlugin } from './ambientMixerTool.tsx';
import { bodyDoublingToolPlugin } from './bodyDoublingTool.tsx';
import { extraToolsPlugin } from './extraTools.tsx';
import { formulaSheetToolPlugin } from './formulaSheetTool.tsx';
import { insightsLabToolPlugin } from './insightsLabTool.tsx';
import { miniToolsToolPlugin } from './miniToolsTool.tsx';
import { mockExamToolPlugin } from './mockExamTool.tsx';
import { omrSheetToolPlugin } from './omrSheetTool.tsx';
import { paperHubToolPlugin } from './paperHubTool.tsx';
import { practiceLabToolPlugin } from './practiceLabTool.tsx';
import { sleepDetectorToolPlugin } from './sleepDetectorTool.tsx';
import type { ToolPlugin } from './types.ts';
import { whiteboardToolPlugin } from './whiteboardTool.tsx';

/**
 * Self-registering Study Tools registry.
 * Only Sleep Detector (`sleep_detector`) is enabled by default.
 */
export const TOOL_PLUGINS: ToolPlugin[] = [
  sleepDetectorToolPlugin,
  ambientMixerToolPlugin,
  formulaSheetToolPlugin,
  practiceLabToolPlugin,
  paperHubToolPlugin,
  omrSheetToolPlugin,
  miniToolsToolPlugin,
  extraToolsPlugin,
  whiteboardToolPlugin,
  mockExamToolPlugin,
  bodyDoublingToolPlugin,
  insightsLabToolPlugin,
];

export function getDefaultEnabledToolIds(): string[] {
  return TOOL_PLUGINS.filter((p) => p.defaultEnabled).map((p) => p.id);
}

export function resolveEnabledToolIds(db?: Partial<WorklogDB> | null): string[] {
  const validIds = new Set(TOOL_PLUGINS.map((p) => p.id));
  if (db && Array.isArray(db.enabledTools)) {
    return db.enabledTools.filter((id) => validIds.has(id));
  }
  return getDefaultEnabledToolIds();
}

export function getToolPlugin(id: string): ToolPlugin | undefined {
  return TOOL_PLUGINS.find((p) => p.id === id);
}

export type { ToolPlugin, ToolPluginContext } from './types.ts';
