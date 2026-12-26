export type GamePhase = 'IDLE' | 'PLAYING' | 'PAUSED' | 'VICTORY' | 'DEFEAT';

export type ViewerCommand = 'ATTAQUE' | 'FEU' | 'BOUCLIER' | 'HEAL' | 'GO';

export type GiftTier = 'small' | 'medium' | 'large';

export type SimulationIntensity = 'calm' | 'normal' | 'hype';

export type TikTokConnectionMode =
  | 'disconnected'
  | 'connecting'
  | 'connector'
  | 'webhook'
  | 'error';

export interface BossDefinition {
  id: string;
  name: string;
  subtitle: string;
  element: string;
  baseHp: number;
  attackPower: number;
  attackIntervalSec: number;
  difficultyLabel: string;
  imageUrl: string;
  accentColor: string;
  secondaryColor: string;
  auraColor: string;
}

export interface CommandConfig {
  command: ViewerCommand;
  label: string;
  description: string;
  aliases: string[];
  damage: number;
  points: number;
  shieldGain: number;
  healGain: number;
  energyGain: number;
  color: string;
}

export interface GiftRule {
  id: string;
  name: string;
  keyword: string;
  tier: GiftTier;
  coinValue: number;
  damage: number;
  points: number;
  shieldGain: number;
  healGain: number;
  energyGain: number;
  effectLabel: string;
}

export interface GameSettings {
  selectedBossId: string;
  difficultyMultiplier: number;
  roundDurationSec: number;
  autoNextDelaySec: number;
  soundEnabled: boolean;
  spamCooldownMs: number;
  likesPerEnergyPoint: number;
  commands: Record<ViewerCommand, CommandConfig>;
  gifts: GiftRule[];
}

export interface ActiveBossState {
  id: string;
  name: string;
  subtitle: string;
  element: string;
  level: number;
  hp: number;
  maxHp: number;
  attackPower: number;
  attackIntervalSec: number;
  difficultyLabel: string;
  imageUrl: string;
  accentColor: string;
  secondaryColor: string;
  auraColor: string;
  isEnraged: boolean;
  telegraphing: boolean;
  attackProgress: number; // 0..1 countdown to next boss strike
}

export interface PlayerRecord {
  id: string;
  username: string;
  displayName: string;
  points: number;
  damageDealt: number;
  actionsCount: number;
  defenseProvided: number;
  healsProvided: number;
  giftsSent: number;
  likesSent: number;
  sharesSent: number;
  lastCommand?: ViewerCommand;
  lastActiveAt: number;
}

export interface LeaderboardSummary {
  topAttackers: PlayerRecord[];
  mostActive: PlayerRecord | null;
  bestDefender: PlayerRecord | null;
  totalParticipants: number;
}

export interface CommentFeedItem {
  id: string;
  username: string;
  displayName: string;
  text: string;
  command?: ViewerCommand;
  giftTier?: GiftTier;
  deltaLabel?: string;
  timestamp: number;
  source: 'tiktok' | 'simulation' | 'admin';
}

export interface AlertItem {
  id: string;
  kind: 'gift' | 'follow' | 'share' | 'burst' | 'boss';
  title: string;
  subtitle: string;
  tier?: GiftTier;
  timestamp: number;
}

export interface LiveStats {
  totalParticipants: number;
  totalCommands: number;
  totalDamageDealt: number;
  totalLikes: number;
  totalGifts: number;
  totalFollows: number;
  totalShares: number;
  bossesDefeated: number;
  gamesPlayed: number;
  gamesLost: number;
  blockedSpam: number;
  duplicatesIgnored: number;
}

export interface MatchHistoryEntry {
  id: string;
  bossId: string;
  bossName: string;
  level: number;
  outcome: 'VICTORY' | 'DEFEAT';
  durationSec: number;
  damageDealt: number;
  participants: number;
  mvpUsername: string | null;
  finishedAt: number;
}

export interface AgentStatus {
  id: string;
  name: string;
  role: string;
  status: 'active' | 'idle' | 'warning';
  metricLabel: string;
  metricValue: string;
}

export interface TikTokStatus {
  mode: TikTokConnectionMode;
  username: string;
  statusMessage: string;
  reconnectAttempts: number;
  lastEventAt: number | null;
  eventsPerMinute: number;
  hasConnectorPackage: boolean;
  webhookProtected: boolean;
}

export interface SimulationStatus {
  running: boolean;
  intensity: SimulationIntensity;
  eventsGenerated: number;
}

export interface GameSnapshot {
  phase: GamePhase;
  level: number;
  boss: ActiveBossState;
  nextBossPreview: Pick<BossDefinition, 'id' | 'name' | 'subtitle' | 'element' | 'imageUrl' | 'accentColor'>;
  timerSec: number;
  roundDurationSec: number;
  autoNextTimerSec: number;
  teamHp: number;
  teamMaxHp: number;
  teamShield: number;
  teamMaxShield: number;
  collectiveEnergy: number; // 0..100
  collectiveBuffActive: boolean;
  collectiveBuffTimerSec: number;
  shareBuffActive: boolean;
  shareBuffTimerSec: number;
  comboCount: number;
  stats: LiveStats;
  leaderboard: LeaderboardSummary;
  recentComments: CommentFeedItem[];
  recentAlerts: AlertItem[];
  welcomeBanner: { id: string; username: string; timestamp: number } | null;
  history: MatchHistoryEntry[];
  settings: GameSettings;
  agents: AgentStatus[];
  tiktok: TikTokStatus;
  simulation: SimulationStatus;
  serverTime: number;
}

export type FxEventType =
  | 'attack'
  | 'fire'
  | 'shield'
  | 'heal'
  | 'go'
  | 'gift'
  | 'boss_attack'
  | 'like_batch'
  | 'follow'
  | 'share'
  | 'burst'
  | 'victory'
  | 'defeat';

export interface GameFxEvent {
  id: string;
  type: FxEventType;
  username: string;
  value?: number;
  label?: string;
  tier?: GiftTier;
  color?: string;
  timestamp: number;
}

export type ServerMessage =
  | { type: 'snapshot'; payload: GameSnapshot }
  | { type: 'fx'; payload: GameFxEvent }
  | { type: 'toast'; payload: { level: 'info' | 'success' | 'warning' | 'error'; message: string } };

export interface IncomingTikTokEvent {
  kind: 'comment' | 'like' | 'gift' | 'follow' | 'share';
  id?: string;
  username: string;
  displayName?: string;
  text?: string;
  likeCount?: number;
  giftName?: string;
  giftKeyword?: string;
  coinValue?: number;
  repeatCount?: number;
  source?: 'tiktok' | 'simulation' | 'admin';
}
