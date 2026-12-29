import type { SceneCelestialMode, SceneSkyMode } from '@/libs/const/type'
import type { WeatherIconKey } from '@/libs/const/weatherMap'

// 稀有天象自动奇遇标识（保持 3% 优先触发）
export type PrimaryAutoEncounterId = 'meteor-shower' | 'double-rainbow'

// 山谷生灵自动奇遇标识（第四阶段四种原创像素生灵）
export type CreatureEncounterId = 'butterfly' | 'squirrel' | 'owl' | 'golden-chick'

// 全量自动随机奇遇标识（每次开页至多自动选中一种，共享跨窗自然日冷却表）
export type AutoEncounterId = PrimaryAutoEncounterId | CreatureEncounterId

// 手动隐藏互动彩蛋目标标识
export type SecretTriggerTarget = 'rivet' | 'moon' | 'sun' | 'tree-left' | 'tree-right'

// 公共调度器效果槽位：月亮彩蛋与随机流星雨共用 meteor-shower 槽位天然防叠加
export type EncounterSlotId =
  | 'meteor-shower'
  | 'double-rainbow'
  | 'butterfly'
  | 'squirrel'
  | 'owl'
  | 'golden-chick'
  | 'rivet-sprite'
  | 'sun-burst'
  | 'tree-birds-left'
  | 'tree-birds-right'

export type EncounterPauseReason = 'hidden' | 'idle'

export type EncounterCanvasLayer =
  | 'sky'
  | 'valley'
  | 'searchBack'
  | 'searchFront'
  | 'navBack'
  | 'navFront'

export interface EncounterCanvasDemands {
  sky: boolean;
  valley: boolean;
  searchBack: boolean;
  searchFront: boolean;
  navBack: boolean;
  navFront: boolean;
}

export interface EncounterSizeMetrics {
  width: number;
  height: number;
  dpr: number;
  unit: number;
  searchWidth: number;
  searchHeight: number;
  searchPadX: number;
  searchPadTop: number;
  searchPadBottom: number;
  navWidth: number;
  navHeight: number;
  navPadX: number;
  navPadTop: number;
  navPadBottom: number;
}

export interface SearchTabAnchor {
  left: number;
  right: number;
  top: number;
  cx: number;
  width: number;
  isActive: boolean;
}

export interface SearchAnchor {
  railWidth: number;
  railHeight: number;
  tabs: SearchTabAnchor[];
}

export interface NavigationAnchor {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface OrbAnchor {
  cx: number;
  cy: number;
  radius: number;
}

export interface EncounterAnchors {
  search: SearchAnchor | null;
  navigation: NavigationAnchor | null;
  sun: OrbAnchor | null;
  moon: OrbAnchor | null;
}

export interface EncounterCanvasContexts {
  sky: CanvasRenderingContext2D | null;
  valley: CanvasRenderingContext2D | null;
  searchBack: CanvasRenderingContext2D | null;
  searchFront: CanvasRenderingContext2D | null;
  navBack: CanvasRenderingContext2D | null;
  navFront: CanvasRenderingContext2D | null;
}

export interface EncounterRenderContext {
  contexts: EncounterCanvasContexts;
  size: EncounterSizeMetrics;
  anchors: EncounterAnchors;
  timeMs: number;
}

export interface EncounterRenderResult {
  settled: boolean;
}

export interface EncounterEffectInstance {
  readonly layers: readonly EncounterCanvasLayer[];
  render: (context: EncounterRenderContext) => EncounterRenderResult;
  // 可选：声明该效果当前的期望渲染间隔（毫秒），并发时由调度器取所有活跃槽位的最小值
  getFrameIntervalMs?: (timeMs: number) => number;
  resize?: (size: EncounterSizeMetrics) => void;
  destroy?: () => void;
}

export interface AutoEncounterSceneInput {
  minute: number;
  weather: WeatherIconKey;
  celestialMode: SceneCelestialMode;
  skyMode: SceneSkyMode;
  isNightTheme: boolean;
  hasVisibleNavigation?: boolean;
}

export type EncounterCooldownMap = Partial<Record<AutoEncounterId, string>>

export type AutoEncounterDecisionReason =
  | 'hit'
  | 'miss'
  | 'ineligible'
  | 'cooldown'
  | 'active-slot'

export interface AutoEncounterDecision {
  shouldTrigger: boolean;
  encounterId: AutoEncounterId | null;
  reason: AutoEncounterDecisionReason;
}

export interface ClickTargetRule {
  requiredClicks: number;
  windowMs: number;
  slotId: EncounterSlotId;
}

export interface RailShakeOffset {
  x: number;
  y: number;
}
