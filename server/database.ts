import fs from 'fs';
import path from 'path';
import { DEFAULT_SETTINGS } from '../src/shared/catalog';
import type { GameSettings, LiveStats, MatchHistoryEntry, PlayerRecord } from '../src/shared/types';

export interface DatabaseState {
  version: number;
  settings: GameSettings;
  stats: LiveStats;
  players: Record<string, PlayerRecord>;
  history: MatchHistoryEntry[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'boss-battle-db.json');

function ensureConfinement(targetPath: string, baseDir: string): void {
  const normalizedBase = path.resolve(baseDir);
  const normalizedTarget = path.resolve(targetPath);
  if (!normalizedTarget.startsWith(normalizedBase + path.sep)) {
    throw new Error('Chemin de base de données invalide.');
  }
}

export function createEmptyStats(): LiveStats {
  return {
    totalParticipants: 0,
    totalCommands: 0,
    totalDamageDealt: 0,
    totalLikes: 0,
    totalGifts: 0,
    totalFollows: 0,
    totalShares: 0,
    bossesDefeated: 0,
    gamesPlayed: 0,
    gamesLost: 0,
    blockedSpam: 0,
    duplicatesIgnored: 0,
  };
}

function createInitialDb(): DatabaseState {
  return {
    version: 1,
    settings: structuredClone(DEFAULT_SETTINGS),
    stats: createEmptyStats(),
    players: {},
    history: [],
  };
}

export class GameDatabase {
  private state: DatabaseState;
  private flushTimer: NodeJS.Timeout | null = null;
  private dirty = false;

  constructor() {
    this.state = this.load();
  }

  private load(): DatabaseState {
    try {
      ensureConfinement(DB_FILE, DATA_DIR);
      if (!fs.existsSync(DB_FILE)) {
        return createInitialDb();
      }
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<DatabaseState>;
      const initial = createInitialDb();
      return {
        version: 1,
        settings: {
          ...initial.settings,
          ...(parsed.settings ?? {}),
          commands: {
            ...initial.settings.commands,
            ...(parsed.settings?.commands ?? {}),
          },
          gifts:
            Array.isArray(parsed.settings?.gifts) && parsed.settings.gifts.length > 0
              ? parsed.settings.gifts
              : initial.settings.gifts,
        },
        stats: {
          ...initial.stats,
          ...(parsed.stats ?? {}),
        },
        players: parsed.players && typeof parsed.players === 'object' ? parsed.players : {},
        history: Array.isArray(parsed.history) ? parsed.history.slice(0, 30) : [],
      };
    } catch {
      return createInitialDb();
    }
  }

  public getState(): DatabaseState {
    return this.state;
  }

  public scheduleSave(): void {
    this.dirty = true;
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushNow();
    }, 1200);
  }

  public flushNow(): void {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (!this.dirty) return;
    try {
      ensureConfinement(DB_FILE, DATA_DIR);
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmpFile = path.resolve(DATA_DIR, `boss-battle-db.${process.pid}.tmp`);
      ensureConfinement(tmpFile, DATA_DIR);
      fs.writeFileSync(tmpFile, JSON.stringify(this.state, null, 2), 'utf-8');
      fs.renameSync(tmpFile, DB_FILE);
      this.dirty = false;
    } catch (err) {
      console.error('[Database] Échec sauvegarde:', err instanceof Error ? err.message : err);
    }
  }

  public resetStats(): void {
    this.state.stats = createEmptyStats();
    this.state.players = {};
    this.state.history = [];
    this.dirty = true;
    this.flushNow();
  }

  public recordMatch(entry: MatchHistoryEntry): void {
    this.state.history = [entry, ...this.state.history].slice(0, 25);
    this.scheduleSave();
  }

  public updateSettings(next: GameSettings): void {
    this.state.settings = structuredClone(next);
    this.dirty = true;
    this.flushNow();
  }
}
