import { randomUUID } from 'crypto';
import { getBossById, getNextBoss } from '../../src/shared/catalog';
import type {
  ActiveBossState,
  AgentStatus,
  AlertItem,
  BossDefinition,
  CommentFeedItem,
  GameFxEvent,
  GamePhase,
  GameSettings,
  GameSnapshot,
  IncomingTikTokEvent,
  SimulationStatus,
  TikTokStatus,
} from '../../src/shared/types';
import type { GameDatabase } from '../database';
import { EngagementAgent } from './engagementAgent';
import { ModerationAgent, sanitizeText } from './moderationAgent';
import { RankingAgent } from './rankingAgent';

const MAX_COMMENTS = 20;
const MAX_ALERTS = 8;
const TEAM_MAX_HP = 100;
const TEAM_MAX_SHIELD = 100;
const TICK_MS = 100;
const BROADCAST_THROTTLE_MS = 180;

export class CombatAgent {
  private phase: GamePhase = 'PLAYING';
  private level = 1;
  private activeBossDef: BossDefinition;
  private bossHp = 0;
  private bossMaxHp = 0;
  private bossAttackElapsedMs = 0;
  private timerSec = 120;
  private autoNextTimerSec = 10;
  private teamHp = TEAM_MAX_HP;
  private teamShield = 20;
  private collectiveEnergy = 0;
  private collectiveBuffTimerSec = 0;
  private shareBuffTimerSec = 0;
  private comboCount = 0;
  private lastComboAt = 0;
  private roundDamageDealt = 0;
  private roundStartedAt = Date.now();
  private welcomeBanner: { id: string; username: string; timestamp: number } | null = null;
  private welcomeExpiresAt = 0;

  private recentComments: CommentFeedItem[] = [];
  private recentAlerts: AlertItem[] = [];

  private tickHandle: NodeJS.Timeout | null = null;
  private broadcastPending = false;
  private lastBroadcastAt = 0;
  private broadcastTimer: NodeJS.Timeout | null = null;

  public moderation: ModerationAgent;
  public ranking: RankingAgent;
  public engagement: EngagementAgent;

  private getTikTokStatus: () => TikTokStatus = () => ({
    mode: 'disconnected',
    username: '',
    statusMessage: 'Déconnecté',
    reconnectAttempts: 0,
    lastEventAt: null,
    eventsPerMinute: 0,
    hasConnectorPackage: false,
    webhookProtected: false,
  });

  private getSimulationStatus: () => SimulationStatus = () => ({
    running: false,
    intensity: 'normal',
    eventsGenerated: 0,
  });

  constructor(
    private db: GameDatabase,
    private emitMessage: (msg: { type: 'snapshot'; payload: GameSnapshot } | { type: 'fx'; payload: GameFxEvent }) => void,
  ) {
    this.moderation = new ModerationAgent();
    this.ranking = new RankingAgent(db);
    this.engagement = new EngagementAgent((batch) => {
      this.handleLikeBatch(batch.totalLikes, batch.contributors, batch.topSender);
    });

    const settings = this.db.getState().settings;
    this.activeBossDef = getBossById(settings.selectedBossId);
    this.spawnBoss(this.activeBossDef, 1, 'PLAYING');
    this.startLoop();
  }

  public bindExternalStatus(
    tiktokFn: () => TikTokStatus,
    simFn: () => SimulationStatus,
  ): void {
    this.getTikTokStatus = tiktokFn;
    this.getSimulationStatus = simFn;
  }

  private startLoop(): void {
    if (this.tickHandle) return;
    this.tickHandle = setInterval(() => this.tick(), TICK_MS);
  }

  public dispose(): void {
    if (this.tickHandle) {
      clearInterval(this.tickHandle);
      this.tickHandle = null;
    }
    if (this.broadcastTimer) {
      clearTimeout(this.broadcastTimer);
      this.broadcastTimer = null;
    }
    this.engagement.dispose();
  }

  private getSettings(): GameSettings {
    return this.db.getState().settings;
  }

  private computeMaxHp(def: BossDefinition, level: number): number {
    const diff = this.getSettings().difficultyMultiplier;
    const scale = 1 + (level - 1) * 0.28;
    return Math.max(400, Math.round(def.baseHp * scale * diff));
  }

  private spawnBoss(def: BossDefinition, level: number, targetPhase: GamePhase): void {
    this.activeBossDef = def;
    this.level = Math.max(1, level);
    this.bossMaxHp = this.computeMaxHp(def, this.level);
    this.bossHp = this.bossMaxHp;
    this.bossAttackElapsedMs = 0;
    this.timerSec = this.getSettings().roundDurationSec;
    this.autoNextTimerSec = this.getSettings().autoNextDelaySec;
    this.teamHp = TEAM_MAX_HP;
    this.teamShield = 25;
    this.collectiveEnergy = Math.min(25, this.collectiveEnergy);
    this.collectiveBuffTimerSec = 0;
    this.shareBuffTimerSec = 0;
    this.comboCount = 0;
    this.roundDamageDealt = 0;
    this.roundStartedAt = Date.now();
    this.phase = targetPhase;

    if (targetPhase === 'PLAYING') {
      this.pushAlert({
        kind: 'boss',
        title: `${def.name} (Niv. ${this.level})`,
        subtitle: `Le combat commence ! Tapez ATTAQUE, FEU, BOUCLIER, HEAL ou GO.`,
      });
    }
    this.scheduleBroadcast(true);
  }

  private tick(): void {
    const now = Date.now();

    // Handle welcome banner rotation
    if (!this.welcomeBanner || now >= this.welcomeExpiresAt) {
      const nextName = this.engagement.popWelcome();
      if (nextName) {
        this.welcomeBanner = { id: randomUUID(), username: nextName, timestamp: now };
        this.welcomeExpiresAt = now + 3800;
        this.scheduleBroadcast();
      } else if (this.welcomeBanner && now >= this.welcomeExpiresAt) {
        this.welcomeBanner = null;
        this.scheduleBroadcast();
      }
    }

    if (this.comboCount > 0 && now - this.lastComboAt > 4500) {
      this.comboCount = 0;
    }

    const dtSec = TICK_MS / 1000;

    if (this.phase === 'PLAYING') {
      this.timerSec = Math.max(0, this.timerSec - dtSec);

      if (this.collectiveBuffTimerSec > 0) {
        this.collectiveBuffTimerSec = Math.max(0, this.collectiveBuffTimerSec - dtSec);
      }
      if (this.shareBuffTimerSec > 0) {
        this.shareBuffTimerSec = Math.max(0, this.shareBuffTimerSec - dtSec);
      }

      // Boss automatic attack cadence (faster when enraged <35% HP)
      const isEnraged = this.bossHp / this.bossMaxHp < 0.35;
      const intervalMs = (isEnraged ? this.activeBossDef.attackIntervalSec * 0.72 : this.activeBossDef.attackIntervalSec) * 1000;
      this.bossAttackElapsedMs += TICK_MS;

      if (this.bossAttackElapsedMs >= intervalMs) {
        this.bossAttackElapsedMs = 0;
        this.executeBossAttack(isEnraged);
      }

      if (this.timerSec <= 0 || this.teamHp <= 0) {
        this.triggerDefeat();
      } else {
        this.scheduleBroadcast();
      }
    } else if (this.phase === 'VICTORY' || this.phase === 'DEFEAT') {
      this.autoNextTimerSec = Math.max(0, this.autoNextTimerSec - dtSec);
      if (this.autoNextTimerSec <= 0) {
        if (this.phase === 'VICTORY') {
          const next = getNextBoss(this.activeBossDef.id);
          this.spawnBoss(next, this.level + 1, 'PLAYING');
        } else {
          this.spawnBoss(this.activeBossDef, this.level, 'PLAYING');
        }
      } else {
        this.scheduleBroadcast();
      }
    }
  }

  private executeBossAttack(isEnraged: boolean): void {
    const diff = this.getSettings().difficultyMultiplier;
    const rawDamage = Math.round(this.activeBossDef.attackPower * (isEnraged ? 1.35 : 1) * Math.min(1.8, Math.max(0.6, diff)));
    const absorbed = Math.min(this.teamShield, rawDamage);
    this.teamShield = Math.max(0, this.teamShield - absorbed);
    const hpDamage = Math.max(0, rawDamage - absorbed);
    this.teamHp = Math.max(0, this.teamHp - hpDamage);

    this.emitFx({
      type: 'boss_attack',
      username: this.activeBossDef.name,
      value: hpDamage,
      label: absorbed > 0 ? `-${hpDamage} PV (${absorbed} bloqués)` : `-${hpDamage} PV`,
      color: '#ef4444',
    });

    if (hpDamage >= 10) {
      this.pushAlert({
        kind: 'boss',
        title: `${this.activeBossDef.name} frappe !`,
        subtitle: absorbed > 0 ? `${absorbed} absorbés par le bouclier · -${hpDamage} PV` : `Équipe touchée : -${hpDamage} PV`,
      });
    }
  }

  private applyDamageMultiplier(baseDamage: number): number {
    let mult = 1;
    if (this.collectiveBuffTimerSec > 0) mult *= 1.5;
    if (this.shareBuffTimerSec > 0) mult *= 1.25;
    if (this.comboCount >= 5) mult *= 1.15;
    return Math.round(baseDamage * mult);
  }

  private addCollectiveEnergy(amount: number): void {
    this.collectiveEnergy = Math.min(100, this.collectiveEnergy + amount);
    if (this.collectiveEnergy >= 100 && this.phase === 'PLAYING') {
      this.collectiveEnergy = 0;
      this.collectiveBuffTimerSec = 14;
      const burstDmg = Math.round(this.bossMaxHp * 0.085);
      this.dealDamageToBoss(burstDmg, 'Communauté');
      this.teamShield = Math.min(TEAM_MAX_SHIELD, this.teamShield + 20);
      this.teamHp = Math.min(TEAM_MAX_HP, this.teamHp + 15);
      this.emitFx({
        type: 'burst',
        username: 'ÉQUIPE',
        value: burstDmg,
        label: 'FUREUR COLLECTIVE !',
        color: '#f59e0b',
      });
      this.pushAlert({
        kind: 'burst',
        title: 'Fureur collective déclenchée',
        subtitle: `-${burstDmg} PV sur le boss · Dégâts ×1.5 pendant 14s`,
      });
    }
  }

  private dealDamageToBoss(damage: number, _source: string): void {
    if (this.phase !== 'PLAYING' || damage <= 0) return;
    this.bossHp = Math.max(0, this.bossHp - damage);
    this.roundDamageDealt += damage;
    this.db.getState().stats.totalDamageDealt += damage;

    if (this.bossHp <= 0) {
      this.triggerVictory();
    }
  }

  private triggerVictory(): void {
    if (this.phase === 'VICTORY') return;
    this.phase = 'VICTORY';
    this.autoNextTimerSec = this.getSettings().autoNextDelaySec;
    const stats = this.db.getState().stats;
    stats.bossesDefeated += 1;
    stats.gamesPlayed += 1;

    const lb = this.ranking.getSummary();
    this.db.recordMatch({
      id: randomUUID(),
      bossId: this.activeBossDef.id,
      bossName: this.activeBossDef.name,
      level: this.level,
      outcome: 'VICTORY',
      durationSec: Math.max(1, Math.round((Date.now() - this.roundStartedAt) / 1000)),
      damageDealt: this.roundDamageDealt,
      participants: lb.totalParticipants,
      mvpUsername: lb.topAttackers[0]?.displayName ?? null,
      finishedAt: Date.now(),
    });

    this.emitFx({
      type: 'victory',
      username: 'Communauté',
      label: 'BOSS VAINCU !',
      color: '#f59e0b',
    });
    this.scheduleBroadcast(true);
  }

  private triggerDefeat(): void {
    if (this.phase === 'DEFEAT') return;
    this.phase = 'DEFEAT';
    this.autoNextTimerSec = this.getSettings().autoNextDelaySec;
    const stats = this.db.getState().stats;
    stats.gamesLost += 1;
    stats.gamesPlayed += 1;

    const lb = this.ranking.getSummary();
    this.db.recordMatch({
      id: randomUUID(),
      bossId: this.activeBossDef.id,
      bossName: this.activeBossDef.name,
      level: this.level,
      outcome: 'DEFEAT',
      durationSec: Math.max(1, Math.round((Date.now() - this.roundStartedAt) / 1000)),
      damageDealt: this.roundDamageDealt,
      participants: lb.totalParticipants,
      mvpUsername: lb.topAttackers[0]?.displayName ?? null,
      finishedAt: Date.now(),
    });

    this.emitFx({
      type: 'defeat',
      username: this.activeBossDef.name,
      label: 'TEMPS ÉCOULÉ',
      color: '#ef4444',
    });
    this.scheduleBroadcast(true);
  }

  private handleLikeBatch(totalLikes: number, contributors: number, topSender: string): void {
    const stats = this.db.getState().stats;
    stats.totalLikes += totalLikes;
    const perEnergy = Math.max(1, this.getSettings().likesPerEnergyPoint);
    const energyGain = Math.min(25, Math.max(1, Math.round(totalLikes / perEnergy)));

    if (this.phase === 'PLAYING') {
      this.addCollectiveEnergy(energyGain);
    }

    this.emitFx({
      type: 'like_batch',
      username: topSender,
      value: totalLikes,
      label: `+${totalLikes} likes (${contributors})`,
      color: '#f43f5e',
    });
    this.db.scheduleSave();
    this.scheduleBroadcast();
  }

  public processIncomingEvent(event: IncomingTikTokEvent): { ok: boolean; reason?: string } {
    const source = event.source ?? 'tiktok';
    const settings = this.getSettings();
    const stats = this.db.getState().stats;

    if (event.kind === 'comment') {
      const mod = this.moderation.inspectComment({
        id: event.id,
        username: event.username,
        displayName: event.displayName,
        text: event.text ?? '',
        cooldownMs: settings.spamCooldownMs,
        commands: settings.commands,
        bypassCooldown: source === 'admin',
      });

      if (!mod.allowed) {
        if (mod.reason === 'spam') stats.blockedSpam += 1;
        if (mod.reason === 'duplicate') stats.duplicatesIgnored += 1;
        return { ok: false, reason: mod.reason };
      }

      if (!mod.command) {
        this.pushComment({
          id: randomUUID(),
          username: mod.sanitizedUsername,
          displayName: mod.sanitizedDisplayName,
          text: mod.sanitizedText,
          timestamp: Date.now(),
          source,
        });
        this.scheduleBroadcast();
        return { ok: true };
      }

      const cmdCfg = settings.commands[mod.command];
      const isPlaying = this.phase === 'PLAYING';
      const dealt = isPlaying ? this.applyDamageMultiplier(cmdCfg.damage) : 0;

      if (isPlaying) {
        this.comboCount += 1;
        this.lastComboAt = Date.now();
        this.dealDamageToBoss(dealt, mod.sanitizedDisplayName);
        if (cmdCfg.shieldGain > 0) {
          this.teamShield = Math.min(TEAM_MAX_SHIELD, this.teamShield + cmdCfg.shieldGain);
        }
        if (cmdCfg.healGain > 0) {
          this.teamHp = Math.min(TEAM_MAX_HP, this.teamHp + cmdCfg.healGain);
        }
        this.addCollectiveEnergy(cmdCfg.energyGain);
        stats.totalCommands += 1;
      }

      this.ranking.recordCommand({
        username: mod.sanitizedUsername,
        displayName: mod.sanitizedDisplayName,
        command: mod.command,
        damage: dealt,
        points: cmdCfg.points,
        shieldGain: cmdCfg.shieldGain,
        healGain: cmdCfg.healGain,
      });
      stats.totalParticipants = Object.keys(this.db.getState().players).length;

      const deltaLabel =
        mod.command === 'BOUCLIER'
          ? `+${cmdCfg.shieldGain} bouclier`
          : mod.command === 'HEAL'
            ? `+${cmdCfg.healGain} PV`
            : `-${dealt} PV`;

      this.pushComment({
        id: randomUUID(),
        username: mod.sanitizedUsername,
        displayName: mod.sanitizedDisplayName,
        text: mod.sanitizedText,
        command: mod.command,
        deltaLabel: isPlaying ? deltaLabel : 'En attente',
        timestamp: Date.now(),
        source,
      });

      const fxType =
        mod.command === 'FEU'
          ? 'fire'
          : mod.command === 'BOUCLIER'
            ? 'shield'
            : mod.command === 'HEAL'
              ? 'heal'
              : mod.command === 'GO'
                ? 'go'
                : 'attack';

      this.emitFx({
        type: fxType,
        username: mod.sanitizedDisplayName,
        value: mod.command === 'BOUCLIER' ? cmdCfg.shieldGain : mod.command === 'HEAL' ? cmdCfg.healGain : dealt,
        label: deltaLabel,
        color: cmdCfg.color,
      });

      this.scheduleBroadcast();
      return { ok: true };
    }

    if (event.kind === 'like') {
      const safeName = sanitizeText(event.username || 'voyageur', 32).replace(/^@+/, '') || 'voyageur';
      const safeDisplay = sanitizeText(event.displayName || safeName, 32) || safeName;
      const count = Math.max(1, Math.min(200, Math.round(event.likeCount ?? 1)));
      this.ranking.recordLike(safeName, safeDisplay, count);
      stats.totalParticipants = Object.keys(this.db.getState().players).length;
      this.engagement.queueLikes(safeDisplay, count);
      return { ok: true };
    }

    if (event.kind === 'gift') {
      if (this.moderation.isDuplicateEventId(event.id)) {
        stats.duplicatesIgnored += 1;
        return { ok: false, reason: 'duplicate' };
      }

      const safeName = sanitizeText(event.username || 'donateur', 32).replace(/^@+/, '') || 'donateur';
      const safeDisplay = sanitizeText(event.displayName || safeName, 32) || safeName;
      const repeat = Math.max(1, Math.min(20, Math.round(event.repeatCount ?? 1)));
      const rule = this.engagement.resolveGiftRule({
        giftName: event.giftName,
        giftKeyword: event.giftKeyword,
        coinValue: event.coinValue,
        rules: settings.gifts,
      });

      const totalDmg = this.phase === 'PLAYING' ? this.applyDamageMultiplier(rule.damage * repeat) : 0;
      const totalShield = rule.shieldGain * repeat;
      const totalHeal = rule.healGain * repeat;
      const totalPoints = rule.points * repeat;

      if (this.phase === 'PLAYING') {
        this.dealDamageToBoss(totalDmg, safeDisplay);
        this.teamShield = Math.min(TEAM_MAX_SHIELD, this.teamShield + totalShield);
        this.teamHp = Math.min(TEAM_MAX_HP, this.teamHp + totalHeal);
        this.addCollectiveEnergy(rule.energyGain * repeat);
      }

      stats.totalGifts += repeat;
      this.ranking.recordGift({
        username: safeName,
        displayName: safeDisplay,
        damage: totalDmg,
        points: totalPoints,
        shieldGain: totalShield,
        healGain: totalHeal,
        repeatCount: repeat,
      });
      stats.totalParticipants = Object.keys(this.db.getState().players).length;

      this.pushComment({
        id: randomUUID(),
        username: safeName,
        displayName: safeDisplay,
        text: `${rule.name}${repeat > 1 ? ` ×${repeat}` : ''}`,
        giftTier: rule.tier,
        deltaLabel: `-${totalDmg} PV`,
        timestamp: Date.now(),
        source,
      });

      this.pushAlert({
        kind: 'gift',
        tier: rule.tier,
        title: `${safeDisplay} · ${rule.name}`,
        subtitle: `${rule.effectLabel} (-${totalDmg} PV)`,
      });

      this.emitFx({
        type: 'gift',
        username: safeDisplay,
        value: totalDmg,
        tier: rule.tier,
        label: rule.name,
        color: rule.tier === 'large' ? '#f59e0b' : rule.tier === 'medium' ? '#fb923c' : '#fde047',
      });

      this.scheduleBroadcast(true);
      return { ok: true };
    }

    if (event.kind === 'follow') {
      if (this.moderation.isDuplicateEventId(event.id)) {
        stats.duplicatesIgnored += 1;
        return { ok: false, reason: 'duplicate' };
      }
      const safeName = sanitizeText(event.username || 'abonne', 32).replace(/^@+/, '') || 'abonne';
      const safeDisplay = sanitizeText(event.displayName || safeName, 32) || safeName;
      stats.totalFollows += 1;
      this.ranking.recordFollow(safeName, safeDisplay);
      stats.totalParticipants = Object.keys(this.db.getState().players).length;
      this.engagement.enqueueWelcome(safeDisplay);
      this.addCollectiveEnergy(6);

      this.pushAlert({
        kind: 'follow',
        title: `Bienvenue ${safeDisplay}`,
        subtitle: 'Nouvel abonné rejoint la bataille (+6 énergie)',
      });
      this.emitFx({
        type: 'follow',
        username: safeDisplay,
        label: `Bienvenue ${safeDisplay}`,
        color: '#34d399',
      });
      this.scheduleBroadcast();
      return { ok: true };
    }

    if (event.kind === 'share') {
      if (this.moderation.isDuplicateEventId(event.id)) {
        stats.duplicatesIgnored += 1;
        return { ok: false, reason: 'duplicate' };
      }
      const safeName = sanitizeText(event.username || 'heros', 32).replace(/^@+/, '') || 'heros';
      const safeDisplay = sanitizeText(event.displayName || safeName, 32) || safeName;
      stats.totalShares += 1;
      this.shareBuffTimerSec = 10;
      this.addCollectiveEnergy(10);
      this.ranking.recordShare(safeName, safeDisplay);
      stats.totalParticipants = Object.keys(this.db.getState().players).length;

      this.pushAlert({
        kind: 'share',
        title: `${safeDisplay} a partagé le live`,
        subtitle: 'Bonus collectif : dégâts ×1.25 pendant 10s',
      });
      this.emitFx({
        type: 'share',
        username: safeDisplay,
        label: 'Bonus partage ×1.25',
        color: '#fbbf24',
      });
      this.scheduleBroadcast();
      return { ok: true };
    }

    return { ok: false, reason: 'unknown_kind' };
  }

  // Admin controls
  public startGame(): void {
    if (this.phase === 'PAUSED') {
      this.phase = 'PLAYING';
      this.scheduleBroadcast(true);
      return;
    }
    this.spawnBoss(this.activeBossDef, this.level, 'PLAYING');
  }

  public pauseGame(): void {
    if (this.phase === 'PLAYING') {
      this.phase = 'PAUSED';
      this.scheduleBroadcast(true);
    }
  }

  public stopGame(): void {
    this.phase = 'IDLE';
    this.timerSec = this.getSettings().roundDurationSec;
    this.bossAttackElapsedMs = 0;
    this.scheduleBroadcast(true);
  }

  public restartGame(): void {
    this.spawnBoss(this.activeBossDef, 1, 'PLAYING');
  }

  public selectBoss(bossId: string): void {
    const def = getBossById(bossId);
    const nextSettings: GameSettings = {
      ...this.getSettings(),
      selectedBossId: def.id,
    };
    this.db.updateSettings(nextSettings);
    this.spawnBoss(def, this.level, this.phase === 'IDLE' ? 'IDLE' : 'PLAYING');
  }

  public nextBoss(): void {
    const next = getNextBoss(this.activeBossDef.id);
    this.spawnBoss(next, this.level + 1, 'PLAYING');
  }

  public updateSettings(partial: Partial<GameSettings>): void {
    const current = this.getSettings();
    const merged: GameSettings = {
      ...current,
      ...partial,
      difficultyMultiplier:
        typeof partial.difficultyMultiplier === 'number'
          ? Math.max(0.5, Math.min(3.5, Number(partial.difficultyMultiplier.toFixed(2))))
          : current.difficultyMultiplier,
      roundDurationSec:
        typeof partial.roundDurationSec === 'number'
          ? Math.max(30, Math.min(300, Math.round(partial.roundDurationSec)))
          : current.roundDurationSec,
      spamCooldownMs:
        typeof partial.spamCooldownMs === 'number'
          ? Math.max(250, Math.min(5000, Math.round(partial.spamCooldownMs)))
          : current.spamCooldownMs,
      likesPerEnergyPoint:
        typeof partial.likesPerEnergyPoint === 'number'
          ? Math.max(1, Math.min(50, Math.round(partial.likesPerEnergyPoint)))
          : current.likesPerEnergyPoint,
      commands: partial.commands
        ? { ...current.commands, ...partial.commands }
        : current.commands,
      gifts: Array.isArray(partial.gifts) && partial.gifts.length > 0 ? partial.gifts : current.gifts,
    };
    this.db.updateSettings(merged);

    if (partial.difficultyMultiplier !== undefined) {
      const ratio = this.bossMaxHp > 0 ? this.bossHp / this.bossMaxHp : 1;
      this.bossMaxHp = this.computeMaxHp(this.activeBossDef, this.level);
      this.bossHp = Math.max(1, Math.round(this.bossMaxHp * ratio));
    }
    this.scheduleBroadcast(true);
  }

  public resetStats(): void {
    this.db.resetStats();
    this.recentComments = [];
    this.recentAlerts = [];
    this.scheduleBroadcast(true);
  }

  private pushComment(item: CommentFeedItem): void {
    this.recentComments = [item, ...this.recentComments].slice(0, MAX_COMMENTS);
  }

  private pushAlert(alert: Omit<AlertItem, 'id' | 'timestamp'>): void {
    this.recentAlerts = [
      { ...alert, id: randomUUID(), timestamp: Date.now() },
      ...this.recentAlerts,
    ].slice(0, MAX_ALERTS);
  }

  private emitFx(fx: Omit<GameFxEvent, 'id' | 'timestamp'>): void {
    this.emitMessage({
      type: 'fx',
      payload: { ...fx, id: randomUUID(), timestamp: Date.now() },
    });
  }

  private scheduleBroadcast(immediate = false): void {
    const now = Date.now();
    if (immediate || now - this.lastBroadcastAt >= BROADCAST_THROTTLE_MS) {
      this.broadcastNow();
      return;
    }
    if (this.broadcastPending) return;
    this.broadcastPending = true;
    this.broadcastTimer = setTimeout(() => {
      this.broadcastPending = false;
      this.broadcastNow();
    }, BROADCAST_THROTTLE_MS);
  }

  public broadcastNow(): void {
    this.lastBroadcastAt = Date.now();
    this.emitMessage({ type: 'snapshot', payload: this.getSnapshot() });
  }

  public getSnapshot(): GameSnapshot {
    const isEnraged = this.bossMaxHp > 0 && this.bossHp / this.bossMaxHp < 0.35;
    const intervalMs = (isEnraged ? this.activeBossDef.attackIntervalSec * 0.72 : this.activeBossDef.attackIntervalSec) * 1000;
    const attackProgress = Math.min(1, Math.max(0, this.bossAttackElapsedMs / Math.max(1000, intervalMs)));
    const next = getNextBoss(this.activeBossDef.id);

    const boss: ActiveBossState = {
      id: this.activeBossDef.id,
      name: this.activeBossDef.name,
      subtitle: this.activeBossDef.subtitle,
      element: this.activeBossDef.element,
      level: this.level,
      hp: Math.round(this.bossHp),
      maxHp: Math.round(this.bossMaxHp),
      attackPower: this.activeBossDef.attackPower,
      attackIntervalSec: this.activeBossDef.attackIntervalSec,
      difficultyLabel: this.activeBossDef.difficultyLabel,
      imageUrl: this.activeBossDef.imageUrl,
      accentColor: this.activeBossDef.accentColor,
      secondaryColor: this.activeBossDef.secondaryColor,
      auraColor: this.activeBossDef.auraColor,
      isEnraged,
      telegraphing: this.phase === 'PLAYING' && attackProgress > 0.8,
      attackProgress,
    };

    const tiktok = this.getTikTokStatus();
    const simulation = this.getSimulationStatus();

    const agents: AgentStatus[] = [
      {
        id: 'combat',
        name: 'Agent Combat',
        role: 'Boucle 10 Hz, phases de boss & transitions auto',
        status: this.phase === 'PLAYING' ? 'active' : 'idle',
        metricLabel: 'Phase',
        metricValue: `${this.phase} · Niv. ${this.level}`,
      },
      this.moderation.getStatus(),
      this.engagement.getStatus(),
      this.ranking.getStatus(),
      {
        id: 'tiktok',
        name: 'Agent TikTok',
        role: 'Connecteur LIVE & passerelle webhook sécurisée',
        status:
          tiktok.mode === 'connector' || tiktok.mode === 'webhook'
            ? 'active'
            : tiktok.mode === 'error'
              ? 'warning'
              : 'idle',
        metricLabel: 'Flux',
        metricValue: `${tiktok.eventsPerMinute} év./min`,
      },
      {
        id: 'simulation',
        name: 'Agent Simulation',
        role: 'Générateur de spectateurs de test sans TikTok',
        status: simulation.running ? 'active' : 'idle',
        metricLabel: 'Générés',
        metricValue: `${simulation.eventsGenerated} événements`,
      },
    ];

    return {
      phase: this.phase,
      level: this.level,
      boss,
      nextBossPreview: {
        id: next.id,
        name: next.name,
        subtitle: next.subtitle,
        element: next.element,
        imageUrl: next.imageUrl,
        accentColor: next.accentColor,
      },
      timerSec: Math.round(this.timerSec * 10) / 10,
      roundDurationSec: this.getSettings().roundDurationSec,
      autoNextTimerSec: Math.ceil(this.autoNextTimerSec),
      teamHp: Math.round(this.teamHp),
      teamMaxHp: TEAM_MAX_HP,
      teamShield: Math.round(this.teamShield),
      teamMaxShield: TEAM_MAX_SHIELD,
      collectiveEnergy: Math.round(this.collectiveEnergy),
      collectiveBuffActive: this.collectiveBuffTimerSec > 0,
      collectiveBuffTimerSec: Math.ceil(this.collectiveBuffTimerSec),
      shareBuffActive: this.shareBuffTimerSec > 0,
      shareBuffTimerSec: Math.ceil(this.shareBuffTimerSec),
      comboCount: this.comboCount,
      stats: { ...this.db.getState().stats },
      leaderboard: this.ranking.getSummary(),
      recentComments: this.recentComments,
      recentAlerts: this.recentAlerts,
      welcomeBanner: this.welcomeBanner,
      history: this.db.getState().history,
      settings: structuredClone(this.getSettings()),
      agents,
      tiktok,
      simulation,
      serverTime: Date.now(),
    };
  }
}
