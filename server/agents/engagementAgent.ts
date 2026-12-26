import type { AgentStatus, GiftRule, GiftTier } from '../../src/shared/types';

export interface LikeBatchPayload {
  totalLikes: number;
  contributors: number;
  topSender: string;
}

export class EngagementAgent {
  private pendingLikes = 0;
  private pendingSenders = new Map<string, number>();
  private batchTimer: NodeJS.Timeout | null = null;
  private welcomeQueue: string[] = [];
  public batchesEmitted = 0;
  public giftsMatched = 0;

  constructor(private onLikeBatch: (batch: LikeBatchPayload) => void) {}

  public queueLikes(username: string, count: number): void {
    const safeCount = Math.max(1, Math.min(500, Math.round(count)));
    this.pendingLikes += safeCount;
    this.pendingSenders.set(username, (this.pendingSenders.get(username) ?? 0) + safeCount);

    if (!this.batchTimer) {
      this.batchTimer = setTimeout(() => {
        this.flushLikes();
      }, 650);
    }
  }

  public flushLikes(): void {
    if (this.batchTimer) {
      clearTimeout(this.batchTimer);
      this.batchTimer = null;
    }
    if (this.pendingLikes <= 0) return;

    let topSender = 'Communauté';
    let topCount = -1;
    for (const [name, cnt] of this.pendingSenders.entries()) {
      if (cnt > topCount) {
        topCount = cnt;
        topSender = name;
      }
    }

    const payload: LikeBatchPayload = {
      totalLikes: this.pendingLikes,
      contributors: this.pendingSenders.size,
      topSender,
    };

    this.pendingLikes = 0;
    this.pendingSenders.clear();
    this.batchesEmitted += 1;
    this.onLikeBatch(payload);
  }

  public enqueueWelcome(username: string): void {
    if (this.welcomeQueue.length > 20) this.welcomeQueue.shift();
    this.welcomeQueue.push(username);
  }

  public popWelcome(): string | null {
    return this.welcomeQueue.shift() ?? null;
  }

  public resolveGiftRule(params: {
    giftName?: string;
    giftKeyword?: string;
    coinValue?: number;
    rules: GiftRule[];
  }): GiftRule {
    this.giftsMatched += 1;
    const rawKey = `${params.giftKeyword ?? ''} ${params.giftName ?? ''}`.toLowerCase().trim();

    if (rawKey) {
      const matched = params.rules.find(
        (r) =>
          r.keyword &&
          (rawKey.includes(r.keyword.toLowerCase()) || rawKey.includes(r.name.toLowerCase())),
      );
      if (matched) return matched;
    }

    const coins = Math.max(1, params.coinValue ?? 1);
    const tier: GiftTier = coins >= 300 ? 'large' : coins >= 50 ? 'medium' : 'small';

    const byTier = params.rules.find((r) => r.tier === tier);
    if (byTier) return byTier;

    return (
      params.rules[0] ?? {
        id: 'fallback-gift',
        name: params.giftName || 'Cadeau Live',
        keyword: 'gift',
        tier,
        coinValue: coins,
        damage: tier === 'large' ? 850 : tier === 'medium' ? 350 : 110,
        points: tier === 'large' ? 400 : tier === 'medium' ? 160 : 40,
        shieldGain: tier === 'large' ? 45 : tier === 'medium' ? 20 : 8,
        healGain: tier === 'large' ? 40 : tier === 'medium' ? 18 : 6,
        energyGain: tier === 'large' ? 45 : tier === 'medium' ? 20 : 8,
        effectLabel: 'Bonus spécial',
      }
    );
  }

  public dispose(): void {
    if (this.batchTimer) {
      clearTimeout(this.batchTimer);
      this.batchTimer = null;
    }
  }

  public getStatus(): AgentStatus {
    return {
      id: 'engagement',
      name: 'Agent Engagement',
      role: 'Agrégation likes, cadeaux, abonnés & partages',
      status: this.pendingLikes > 0 || this.welcomeQueue.length > 0 ? 'active' : 'idle',
      metricLabel: 'Lots traités',
      metricValue: `${this.batchesEmitted} lots likes · ${this.giftsMatched} cadeaux`,
    };
  }
}
