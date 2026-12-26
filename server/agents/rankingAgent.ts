import type { GameDatabase } from '../database';
import type { AgentStatus, LeaderboardSummary, PlayerRecord, ViewerCommand } from '../../src/shared/types';

export class RankingAgent {
  constructor(private db: GameDatabase) {}

  private ensurePlayer(username: string, displayName: string): PlayerRecord {
    const players = this.db.getState().players;
    const key = username.toLowerCase();
    let record = players[key];
    if (!record) {
      record = {
        id: key,
        username,
        displayName: displayName || username,
        points: 0,
        damageDealt: 0,
        actionsCount: 0,
        defenseProvided: 0,
        healsProvided: 0,
        giftsSent: 0,
        likesSent: 0,
        sharesSent: 0,
        lastActiveAt: Date.now(),
      };
      players[key] = record;
    } else if (displayName) {
      record.displayName = displayName;
    }
    return record;
  }

  public recordCommand(params: {
    username: string;
    displayName: string;
    command: ViewerCommand;
    damage: number;
    points: number;
    shieldGain: number;
    healGain: number;
  }): PlayerRecord {
    const p = this.ensurePlayer(params.username, params.displayName);
    p.damageDealt += Math.max(0, Math.round(params.damage));
    p.points += Math.max(0, Math.round(params.points));
    p.actionsCount += 1;
    p.defenseProvided += Math.max(0, Math.round(params.shieldGain));
    p.healsProvided += Math.max(0, Math.round(params.healGain));
    p.lastCommand = params.command;
    p.lastActiveAt = Date.now();
    this.db.scheduleSave();
    return p;
  }

  public recordGift(params: {
    username: string;
    displayName: string;
    damage: number;
    points: number;
    shieldGain: number;
    healGain: number;
    repeatCount: number;
  }): PlayerRecord {
    const p = this.ensurePlayer(params.username, params.displayName);
    p.giftsSent += Math.max(1, params.repeatCount);
    p.damageDealt += Math.max(0, Math.round(params.damage));
    p.points += Math.max(0, Math.round(params.points));
    p.defenseProvided += Math.max(0, Math.round(params.shieldGain));
    p.healsProvided += Math.max(0, Math.round(params.healGain));
    p.actionsCount += 1;
    p.lastActiveAt = Date.now();
    this.db.scheduleSave();
    return p;
  }

  public recordLike(username: string, displayName: string, count: number): PlayerRecord {
    const p = this.ensurePlayer(username, displayName);
    p.likesSent += count;
    p.points += Math.max(1, Math.floor(count / 5));
    p.lastActiveAt = Date.now();
    this.db.scheduleSave();
    return p;
  }

  public recordShare(username: string, displayName: string): PlayerRecord {
    const p = this.ensurePlayer(username, displayName);
    p.sharesSent += 1;
    p.points += 30;
    p.actionsCount += 1;
    p.lastActiveAt = Date.now();
    this.db.scheduleSave();
    return p;
  }

  public recordFollow(username: string, displayName: string): PlayerRecord {
    const p = this.ensurePlayer(username, displayName);
    p.points += 25;
    p.lastActiveAt = Date.now();
    this.db.scheduleSave();
    return p;
  }

  public getSummary(): LeaderboardSummary {
    const list = Object.values(this.db.getState().players);
    const totalParticipants = list.length;

    const topAttackers = [...list]
      .sort((a, b) => b.damageDealt - a.damageDealt || b.points - a.points)
      .slice(0, 3);

    const mostActive =
      [...list].sort((a, b) => b.actionsCount - a.actionsCount || b.points - a.points)[0] ?? null;

    const bestDefender =
      [...list]
        .filter((p) => p.defenseProvided + p.healsProvided > 0)
        .sort(
          (a, b) =>
            b.defenseProvided + b.healsProvided - (a.defenseProvided + a.healsProvided) ||
            b.points - a.points,
        )[0] ?? null;

    return {
      topAttackers,
      mostActive,
      bestDefender,
      totalParticipants,
    };
  }

  public getStatus(): AgentStatus {
    const count = Object.keys(this.db.getState().players).length;
    return {
      id: 'ranking',
      name: 'Agent Classement',
      role: 'Scores persistants, Top 3 & MVP',
      status: count > 0 ? 'active' : 'idle',
      metricLabel: 'Participants',
      metricValue: `${count} enregistrés`,
    };
  }
}
