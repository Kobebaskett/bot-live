import type { AgentStatus, CommandConfig, ViewerCommand } from '../../src/shared/types';

export interface ParsedModerationResult {
  allowed: boolean;
  reason?: 'duplicate' | 'spam' | 'empty';
  sanitizedUsername: string;
  sanitizedDisplayName: string;
  sanitizedText: string;
  command: ViewerCommand | null;
}

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]+/g;
const DIACRITICS_RE = /[\u0300-\u036f]/g;
const DUPLICATE_TTL_MS = 5000;
const MAX_CACHE_ENTRIES = 600;

export function sanitizeText(value: string, maxLen: number): string {
  return value.replace(CONTROL_CHARS_RE, ' ').trim().slice(0, maxLen);
}

export function normalizeCommandToken(text: string): string {
  return text
    .normalize('NFD')
    .replace(DIACRITICS_RE, '')
    .toLowerCase()
    .replace(/^[!/#]+/, '')
    .trim();
}

export class ModerationAgent {
  private seenIds = new Map<string, number>();
  private seenFingerprints = new Map<string, number>();
  private userLastCommandAt = new Map<string, number>();
  public processedCount = 0;
  public blockedSpamCount = 0;
  public duplicateCount = 0;

  private prune(now: number): void {
    if (this.seenIds.size > MAX_CACHE_ENTRIES) {
      for (const [key, expiresAt] of this.seenIds.entries()) {
        if (expiresAt <= now) this.seenIds.delete(key);
      }
    }
    if (this.seenFingerprints.size > MAX_CACHE_ENTRIES) {
      for (const [key, expiresAt] of this.seenFingerprints.entries()) {
        if (expiresAt <= now) this.seenFingerprints.delete(key);
      }
    }
  }

  public parseCommand(text: string, commands: Record<ViewerCommand, CommandConfig>): ViewerCommand | null {
    const normalized = normalizeCommandToken(text);
    if (!normalized) return null;
    const firstWord = normalized.split(/\s+/)[0] ?? '';

    const entries = Object.values(commands);
    for (const cfg of entries) {
      if (firstWord === normalizeCommandToken(cfg.command)) {
        return cfg.command;
      }
      if (cfg.aliases.some((alias) => firstWord === normalizeCommandToken(alias))) {
        return cfg.command;
      }
    }
    // Also match clear exact substring for friendly chat messages like "aller feu!"
    for (const cfg of entries) {
      if (cfg.aliases.some((alias) => normalized.includes(normalizeCommandToken(alias)))) {
        return cfg.command;
      }
    }
    return null;
  }

  public inspectComment(params: {
    id?: string;
    username: string;
    displayName?: string;
    text: string;
    cooldownMs: number;
    commands: Record<ViewerCommand, CommandConfig>;
    bypassCooldown?: boolean;
  }): ParsedModerationResult {
    const now = Date.now();
    this.prune(now);

    const sanitizedUsername = sanitizeText(params.username || 'voyageur', 32).replace(/^@+/, '') || 'voyageur';
    const sanitizedDisplayName = sanitizeText(params.displayName || sanitizedUsername, 32) || sanitizedUsername;
    const sanitizedText = sanitizeText(params.text || '', 140);

    if (!sanitizedText) {
      return {
        allowed: false,
        reason: 'empty',
        sanitizedUsername,
        sanitizedDisplayName,
        sanitizedText: '',
        command: null,
      };
    }

    // 1. Exact ID deduplication
    if (params.id) {
      const safeId = sanitizeText(params.id, 96);
      const exp = this.seenIds.get(safeId);
      if (exp && exp > now) {
        this.duplicateCount += 1;
        return {
          allowed: false,
          reason: 'duplicate',
          sanitizedUsername,
          sanitizedDisplayName,
          sanitizedText,
          command: null,
        };
      }
      this.seenIds.set(safeId, now + DUPLICATE_TTL_MS);
    }

    const command = this.parseCommand(sanitizedText, params.commands);
    const fingerprint = `${sanitizedUsername.toLowerCase()}::${sanitizedText.toLowerCase()}`;

    // 2. Same user + identical text within TTL window
    if (!params.bypassCooldown) {
      const exp = this.seenFingerprints.get(fingerprint);
      if (exp && exp > now) {
        this.duplicateCount += 1;
        return {
          allowed: false,
          reason: 'duplicate',
          sanitizedUsername,
          sanitizedDisplayName,
          sanitizedText,
          command: null,
        };
      }
      this.seenFingerprints.set(fingerprint, now + DUPLICATE_TTL_MS);
    }

    // 3. Per-user command spam cooldown
    if (command && !params.bypassCooldown) {
      const userKey = sanitizedUsername.toLowerCase();
      const last = this.userLastCommandAt.get(userKey) ?? 0;
      if (now - last < params.cooldownMs) {
        this.blockedSpamCount += 1;
        return {
          allowed: false,
          reason: 'spam',
          sanitizedUsername,
          sanitizedDisplayName,
          sanitizedText,
          command,
        };
      }
      this.userLastCommandAt.set(userKey, now);
    }

    this.processedCount += 1;
    return {
      allowed: true,
      sanitizedUsername,
      sanitizedDisplayName,
      sanitizedText,
      command,
    };
  }

  public isDuplicateEventId(id: string | undefined): boolean {
    if (!id) return false;
    const now = Date.now();
    this.prune(now);
    const safeId = sanitizeText(id, 96);
    const exp = this.seenIds.get(safeId);
    if (exp && exp > now) {
      this.duplicateCount += 1;
      return true;
    }
    this.seenIds.set(safeId, now + DUPLICATE_TTL_MS);
    return false;
  }

  public getStatus(): AgentStatus {
    return {
      id: 'moderation',
      name: 'Agent Modération',
      role: 'Anti-spam, déduplication & analyse des commandes',
      status: this.blockedSpamCount > 0 || this.duplicateCount > 0 ? 'active' : 'idle',
      metricLabel: 'Filtrés',
      metricValue: `${this.blockedSpamCount + this.duplicateCount} bloqués · ${this.processedCount} OK`,
    };
  }
}
