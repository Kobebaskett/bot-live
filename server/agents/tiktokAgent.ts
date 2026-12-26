import type { IncomingTikTokEvent, TikTokConnectionMode, TikTokStatus } from '../../src/shared/types';
import { sanitizeText } from './moderationAgent';

type EventHandler = (event: IncomingTikTokEvent) => void;

interface WebcastLikeClient {
  connect: () => Promise<unknown>;
  disconnect: () => void;
  on: (event: string, listener: (data: Record<string, unknown>) => void) => void;
}

const MAX_RECONNECT_ATTEMPTS = 5;

export class TikTokAgent {
  private mode: TikTokConnectionMode = 'disconnected';
  private username = process.env.TIKTOK_DEFAULT_USERNAME || '';
  private statusMessage = 'En attente de connexion (@pseudo public ou passerelle webhook).';
  private reconnectAttempts = 0;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private lastEventAt: number | null = null;
  private recentEventTimestamps: number[] = [];
  private activeClient: WebcastLikeClient | null = null;
  private hasConnectorPackage = false;
  private intentionalDisconnect = false;

  constructor(private onEvent: EventHandler) {
    void this.detectConnectorPackage();
  }

  private async detectConnectorPackage(): Promise<boolean> {
    try {
      const modName = 'tiktok-live-connector';
      await import(/* @vite-ignore */ modName);
      this.hasConnectorPackage = true;
      return true;
    } catch {
      this.hasConnectorPackage = false;
      return false;
    }
  }

  public markWebhookEvent(): void {
    const now = Date.now();
    this.lastEventAt = now;
    this.recentEventTimestamps.push(now);
    this.pruneTimestamps(now);
    if (this.mode !== 'connector') {
      this.mode = 'webhook';
      this.statusMessage = 'Passerelle webhook active (événements reçus en direct).';
    }
  }

  private pruneTimestamps(now: number): void {
    const cutoff = now - 60_000;
    while (this.recentEventTimestamps.length > 0 && this.recentEventTimestamps[0] < cutoff) {
      this.recentEventTimestamps.shift();
    }
  }

  public async connect(rawUsername: string): Promise<{ ok: boolean; message: string }> {
    const clean = sanitizeText(rawUsername, 40).replace(/^@+/, '').replace(/[^a-zA-Z0-9._]/g, '');
    if (!clean) {
      this.mode = 'error';
      this.statusMessage = 'Veuillez saisir un nom d’utilisateur TikTok public valide (sans mot de passe).';
      return { ok: false, message: this.statusMessage };
    }

    this.disconnect(false);
    this.intentionalDisconnect = false;
    this.username = clean;
    this.reconnectAttempts = 0;
    this.mode = 'connecting';
    this.statusMessage = `Connexion au live public @${clean}...`;

    const installed = await this.detectConnectorPackage();
    if (!installed) {
      this.mode = 'webhook';
      this.statusMessage = `Prêt pour @${clean} via Webhook Bridge (/api/tiktok/event). Installez "tiktok-live-connector" pour le mode direct.`;
      return { ok: true, message: this.statusMessage };
    }

    return this.openConnectorSession(clean);
  }

  private async openConnectorSession(cleanUsername: string): Promise<{ ok: boolean; message: string }> {
    try {
      const modName = 'tiktok-live-connector';
      const mod = (await import(/* @vite-ignore */ modName)) as {
        TikTokLiveConnection?: new (uniqueId: string, options?: Record<string, unknown>) => WebcastLikeClient;
        WebcastPushConnection?: new (uniqueId: string, options?: Record<string, unknown>) => WebcastLikeClient;
        RoomIdRouteConfig?: { skipFetchRoomIdFromEulerRoute?: boolean };
      };

      if (mod.RoomIdRouteConfig && !process.env.SIGN_API_KEY) {
        mod.RoomIdRouteConfig.skipFetchRoomIdFromEulerRoute = true;
      }

      const Ctor = mod.TikTokLiveConnection ?? mod.WebcastPushConnection;
      if (!Ctor) {
        this.mode = 'error';
        this.statusMessage = 'Version incompatible de tiktok-live-connector.';
        return { ok: false, message: this.statusMessage };
      }

      const options: Record<string, unknown> = {
        processInitialData: false,
        enableExtendedGiftInfo: true,
        fetchRoomInfoOnConnect: true,
      };
      if (process.env.SIGN_API_KEY) {
        options.apiKey = process.env.SIGN_API_KEY;
      }

      const client = new Ctor(cleanUsername, options);

      this.activeClient = client;

      const extractUser = (data: Record<string, unknown>) => {
        const userObj =
          data.user && typeof data.user === 'object' ? (data.user as Record<string, unknown>) : null;
        const uniqueId = String(userObj?.uniqueId ?? data.uniqueId ?? 'viewer');
        const nickname = String(userObj?.nickname ?? data.nickname ?? uniqueId);
        return { uniqueId, nickname };
      };

      const extractMsgId = (data: Record<string, unknown>, prefix: string) => {
        const commonObj =
          data.common && typeof data.common === 'object'
            ? (data.common as Record<string, unknown>)
            : null;
        return String(commonObj?.msgId ?? data.msgId ?? `${prefix}-${Date.now()}-${Math.random()}`);
      };

      client.on('chat', (data) => {
        const { uniqueId, nickname } = extractUser(data);
        this.recordEvent(() =>
          this.onEvent({
            kind: 'comment',
            id: extractMsgId(data, 'c'),
            username: uniqueId,
            displayName: nickname,
            text: String(data.comment ?? ''),
            source: 'tiktok',
          }),
        );
      });

      client.on('like', (data) => {
        const { uniqueId, nickname } = extractUser(data);
        this.recordEvent(() =>
          this.onEvent({
            kind: 'like',
            id: extractMsgId(data, 'l'),
            username: uniqueId,
            displayName: nickname,
            likeCount: Number(data.likeCount ?? data.count ?? 1),
            source: 'tiktok',
          }),
        );
      });

      client.on('gift', (data) => {
        const giftObj =
          data.gift && typeof data.gift === 'object' ? (data.gift as Record<string, unknown>) : null;
        const extObj =
          data.extendedGiftInfo && typeof data.extendedGiftInfo === 'object'
            ? (data.extendedGiftInfo as Record<string, unknown>)
            : null;
        const giftType = Number(giftObj?.gift_type ?? giftObj?.type ?? data.giftType ?? 0);
        const repeatEnd = Boolean(data.repeatEnd ?? (data.repeat_end === 1));
        if (giftType === 1 && !repeatEnd) return;

        const { uniqueId, nickname } = extractUser(data);
        const giftName = String(
          extObj?.name ?? giftObj?.name ?? data.giftName ?? 'Cadeau TikTok',
        );
        const diamondCount = Number(
          extObj?.diamond_count ?? giftObj?.diamondCount ?? data.diamondCount ?? 1,
        );
        this.recordEvent(() =>
          this.onEvent({
            kind: 'gift',
            id: extractMsgId(data, 'g'),
            username: uniqueId,
            displayName: nickname,
            giftName,
            giftKeyword: giftName,
            coinValue: diamondCount,
            repeatCount: Number(data.repeatCount ?? 1),
            source: 'tiktok',
          }),
        );
      });

      client.on('follow', (data) => {
        const { uniqueId, nickname } = extractUser(data);
        this.recordEvent(() =>
          this.onEvent({
            kind: 'follow',
            id: extractMsgId(data, `f-${uniqueId}`),
            username: uniqueId,
            displayName: nickname,
            source: 'tiktok',
          }),
        );
      });

      client.on('share', (data) => {
        const { uniqueId, nickname } = extractUser(data);
        this.recordEvent(() =>
          this.onEvent({
            kind: 'share',
            id: extractMsgId(data, `s-${uniqueId}`),
            username: uniqueId,
            displayName: nickname,
            source: 'tiktok',
          }),
        );
      });

      client.on('streamEnd', () => {
        this.mode = 'disconnected';
        this.statusMessage = `Le live de @${cleanUsername} est terminé.`;
      });

      client.on('disconnected', () => {
        if (!this.intentionalDisconnect && this.mode === 'connector') {
          this.scheduleReconnect(cleanUsername);
        }
      });

      client.on('error', () => {
        // Handled cleanly through connect catch and disconnected backoff
      });

      await client.connect();
      this.mode = 'connector';
      this.reconnectAttempts = 0;
      this.statusMessage = `Connecté au live TikTok @${cleanUsername}.`;
      return { ok: true, message: this.statusMessage };
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Erreur de connexion inconnue.';
      const lower = raw.toLowerCase();
      let friendly: string;
      let retryable = false;

      if (lower.includes('user_not_found') || lower.includes('19881007')) {
        friendly = `Compte @${cleanUsername} introuvable ou pas en live actuellement. Vérifiez l’orthographe exacte du pseudo et que le live est bien démarré.`;
      } else if (lower.includes('offline') || lower.includes('not live')) {
        friendly = `@${cleanUsername} n’est pas en direct pour le moment. Lancez votre live TikTok puis réessayez.`;
      } else if (lower.includes('blocked by tiktok') || lower.includes('sigi_state') || lower.includes('room id')) {
        friendly = `TikTok bloque l’accès direct depuis ce serveur cloud. Utilisez la passerelle Webhook ci-dessous avec TikFinity (ou lancez le projet sur votre PC).`;
      } else {
        friendly = `Échec de connexion à @${cleanUsername} : ${raw.slice(0, 140)}`;
        retryable = true;
      }

      this.mode = 'error';
      this.statusMessage = friendly;
      if (retryable) {
        this.scheduleReconnect(cleanUsername, friendly);
      }
      return { ok: false, message: this.statusMessage };
    }
  }

  private scheduleReconnect(cleanUsername: string, lastReason?: string): void {
    if (this.intentionalDisconnect || this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) return;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectAttempts += 1;
    const delayMs = Math.min(30_000, 2000 * Math.pow(2, this.reconnectAttempts - 1));
    this.statusMessage = lastReason
      ? `${lastReason} (Nouvel essai ${this.reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS}...)`
      : `Reconnexion à @${cleanUsername} (tentative ${this.reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})...`;
    this.reconnectTimer = setTimeout(() => {
      void this.openConnectorSession(cleanUsername);
    }, delayMs);
  }

  private recordEvent(cb: () => void): void {
    const now = Date.now();
    this.lastEventAt = now;
    this.recentEventTimestamps.push(now);
    this.pruneTimestamps(now);
    cb();
  }

  public disconnect(resetStatus = true): void {
    this.intentionalDisconnect = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.activeClient) {
      try {
        this.activeClient.disconnect();
      } catch {
        // Ignore teardown errors
      }
      this.activeClient = null;
    }
    if (resetStatus) {
      this.mode = 'disconnected';
      this.reconnectAttempts = 0;
      this.statusMessage = 'Déconnecté.';
    }
  }

  public getStatus(): TikTokStatus {
    this.pruneTimestamps(Date.now());
    return {
      mode: this.mode,
      username: this.username,
      statusMessage: this.statusMessage,
      reconnectAttempts: this.reconnectAttempts,
      lastEventAt: this.lastEventAt,
      eventsPerMinute: this.recentEventTimestamps.length,
      hasConnectorPackage: this.hasConnectorPackage,
      webhookProtected: Boolean(process.env.TIKTOK_WEBHOOK_SECRET),
    };
  }
}
