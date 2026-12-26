import 'dotenv/config';
import { timingSafeEqual } from 'crypto';
import express from 'express';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import { CombatAgent } from './server/agents/combatAgent';
import { SimulationAgent } from './server/agents/simulationAgent';
import { TikTokAgent } from './server/agents/tiktokAgent';
import { GameDatabase } from './server/database';
import type { GameFxEvent, GameSnapshot, ServerMessage, ViewerCommand } from './src/shared/types';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Input validation schemas
const IncomingEventSchema = z.object({
  kind: z.enum(['comment', 'like', 'gift', 'follow', 'share']),
  id: z.string().max(120).optional(),
  username: z.string().min(1).max(40),
  displayName: z.string().max(40).optional(),
  text: z.string().max(180).optional(),
  likeCount: z.number().int().min(1).max(500).optional(),
  giftName: z.string().max(60).optional(),
  giftKeyword: z.string().max(60).optional(),
  coinValue: z.number().min(0).max(100000).optional(),
  repeatCount: z.number().int().min(1).max(50).optional(),
  source: z.enum(['tiktok', 'simulation', 'admin']).optional(),
});

const CommandConfigSchema = z.object({
  command: z.enum(['ATTAQUE', 'FEU', 'BOUCLIER', 'HEAL', 'GO']),
  label: z.string().min(1).max(32),
  description: z.string().max(100),
  aliases: z.array(z.string().max(24)).max(12),
  damage: z.number().min(0).max(5000),
  points: z.number().min(0).max(2000),
  shieldGain: z.number().min(0).max(100),
  healGain: z.number().min(0).max(100),
  energyGain: z.number().min(0).max(100),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});

const GiftRuleSchema = z.object({
  id: z.string().min(1).max(48),
  name: z.string().min(1).max(48),
  keyword: z.string().min(1).max(32),
  tier: z.enum(['small', 'medium', 'large']),
  coinValue: z.number().min(0).max(100000),
  damage: z.number().min(0).max(25000),
  points: z.number().min(0).max(10000),
  shieldGain: z.number().min(0).max(100),
  healGain: z.number().min(0).max(100),
  energyGain: z.number().min(0).max(100),
  effectLabel: z.string().max(80),
});

const SettingsPatchSchema = z.object({
  selectedBossId: z.string().max(48).optional(),
  difficultyMultiplier: z.number().min(0.5).max(3.5).optional(),
  roundDurationSec: z.number().int().min(30).max(300).optional(),
  autoNextDelaySec: z.number().int().min(3).max(30).optional(),
  soundEnabled: z.boolean().optional(),
  spamCooldownMs: z.number().int().min(250).max(5000).optional(),
  likesPerEnergyPoint: z.number().int().min(1).max(50).optional(),
  commands: z
    .record(z.enum(['ATTAQUE', 'FEU', 'BOUCLIER', 'HEAL', 'GO']), CommandConfigSchema)
    .optional(),
  gifts: z.array(GiftRuleSchema).min(1).max(12).optional(),
});

const SimulationControlSchema = z.object({
  action: z.enum(['start', 'stop', 'intensity', 'event']),
  intensity: z.enum(['calm', 'normal', 'hype']).optional(),
  event: IncomingEventSchema.optional(),
});

async function bootstrap(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '128kb' }));
  app.set('trust proxy', 1);

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const broadcast = (message: ServerMessage): void => {
    const encoded = JSON.stringify(message);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(encoded);
      }
    }
  };

  // Initialize database & multi-agent core
  const db = new GameDatabase();
  const combat = new CombatAgent(db, (msg) => {
    broadcast(msg as { type: 'snapshot'; payload: GameSnapshot } | { type: 'fx'; payload: GameFxEvent });
  });
  const tiktok = new TikTokAgent((event) => {
    combat.processIncomingEvent(event);
  });
  const simulation = new SimulationAgent((event) => {
    combat.processIncomingEvent(event);
  });

  combat.bindExternalStatus(
    () => tiktok.getStatus(),
    () => simulation.getStatus(),
  );

  wss.on('connection', (socket) => {
    const initPayload: ServerMessage = {
      type: 'snapshot',
      payload: combat.getSnapshot(),
    };
    socket.send(JSON.stringify(initPayload));
  });

  // REST API endpoints
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, clients: wss.clients.size });
  });

  app.get('/api/state', (_req, res) => {
    res.json(combat.getSnapshot());
  });

  app.post('/api/game/control', (req, res) => {
    const parsed = z
      .object({
        action: z.enum(['start', 'pause', 'stop', 'restart', 'next-boss', 'select-boss', 'reset-stats']),
        bossId: z.string().max(48).optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Commande de contrôle invalide.' });
      return;
    }

    switch (parsed.data.action) {
      case 'start':
        combat.startGame();
        break;
      case 'pause':
        combat.pauseGame();
        break;
      case 'stop':
        combat.stopGame();
        break;
      case 'restart':
        combat.restartGame();
        break;
      case 'next-boss':
        combat.nextBoss();
        break;
      case 'select-boss':
        if (parsed.data.bossId) combat.selectBoss(parsed.data.bossId);
        break;
      case 'reset-stats':
        combat.resetStats();
        break;
    }

    res.json({ ok: true, state: combat.getSnapshot() });
  });

  app.put('/api/settings', (req, res) => {
    const parsed = SettingsPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Paramètres invalides.' });
      return;
    }
    const patch = parsed.data;
    combat.updateSettings({
      ...patch,
      commands: patch.commands as Record<ViewerCommand, z.infer<typeof CommandConfigSchema>> | undefined,
    });
    res.json({ ok: true, state: combat.getSnapshot() });
  });

  app.post('/api/simulation', (req, res) => {
    const parsed = SimulationControlSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Requête de simulation invalide.' });
      return;
    }

    const { action, intensity, event } = parsed.data;
    if (action === 'start') {
      simulation.start(intensity);
      combat.broadcastNow();
    } else if (action === 'stop') {
      simulation.stop();
      combat.broadcastNow();
    } else if (action === 'intensity' && intensity) {
      simulation.setIntensity(intensity);
      combat.broadcastNow();
    } else if (action === 'event' && event) {
      simulation.triggerManual({
        kind: event.kind,
        id: event.id,
        username: event.username,
        displayName: event.displayName,
        text: event.text,
        likeCount: event.likeCount,
        giftName: event.giftName,
        giftKeyword: event.giftKeyword,
        coinValue: event.coinValue,
        repeatCount: event.repeatCount,
        source: event.source ?? 'simulation',
      });
    }

    res.json({ ok: true, simulation: simulation.getStatus() });
  });

  app.post('/api/tiktok/connect', async (req, res) => {
    const parsed = z.object({ username: z.string().min(1).max(40) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Nom d’utilisateur TikTok requis.' });
      return;
    }
    const result = await tiktok.connect(parsed.data.username);
    combat.broadcastNow();
    res.json({ ...result, tiktok: tiktok.getStatus() });
  });

  app.post('/api/tiktok/disconnect', (_req, res) => {
    tiktok.disconnect();
    combat.broadcastNow();
    res.json({ ok: true, tiktok: tiktok.getStatus() });
  });

  // External TikTok LIVE Webhook Bridge (TikFinity single-URL GET or custom JSON POST)
  const checkWebhookSecret = (req: express.Request): boolean => {
    const configuredSecret = process.env.TIKTOK_WEBHOOK_SECRET;
    if (!configuredSecret) return true;
    const headerVal = String(req.headers['x-webhook-secret'] ?? '');
    const queryVal = typeof req.query.secret === 'string' ? req.query.secret : '';
    const provided = headerVal || queryVal;
    const a = Buffer.from(provided);
    const b = Buffer.from(configuredSecret);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  };

  const toOptInt = (v: unknown, min: number, max: number): number | undefined => {
    if (v === undefined || v === null || v === '') return undefined;
    const n = Number(v);
    if (!Number.isFinite(n)) return undefined;
    return Math.min(max, Math.max(min, Math.round(n)));
  };

  const normalizeWebhookInput = (raw: Record<string, unknown>) => {
    const pickStr = (...keys: string[]): string | undefined => {
      for (const k of keys) {
        const val = raw[k];
        if (typeof val === 'string' && val.trim().length > 0) return val.trim();
      }
      return undefined;
    };

    const text = pickStr('text', 'comment', 'message', 'msg', 'cmd');
    const giftName = pickStr('giftName', 'gift', 'gift_name');
    const giftKeyword = pickStr('giftKeyword', 'giftName', 'gift', 'gift_name');
    const likeCount = toOptInt(raw.likeCount ?? raw.likes ?? raw.count, 1, 500);
    const coinValue = toOptInt(raw.coinValue ?? raw.coins ?? raw.diamondCount ?? raw.value, 0, 100000);
    const repeatCount = toOptInt(raw.repeatCount ?? raw.repeat, 1, 50);

    const rawKind = (pickStr('kind', 'type', 'event') ?? '').toLowerCase();
    let kind: 'comment' | 'like' | 'gift' | 'follow' | 'share' = 'comment';
    if (rawKind === 'like' || rawKind === 'likes') kind = 'like';
    else if (rawKind === 'gift' || rawKind === 'cadeau') kind = 'gift';
    else if (rawKind === 'follow' || rawKind === 'abonne') kind = 'follow';
    else if (rawKind === 'share' || rawKind === 'partage') kind = 'share';
    else if (rawKind === 'comment' || rawKind === 'chat') kind = 'comment';
    else if (giftKeyword) kind = 'gift';
    else if (likeCount && !text) kind = 'like';

    const username =
      pickStr('username', 'uniqueId', 'user', 'nickname', 'author') ?? 'SpectateurTikTok';
    const displayName = pickStr('displayName', 'nickname', 'username', 'user') ?? username;

    return {
      kind,
      id: pickStr('id', 'msgId'),
      username: username.slice(0, 40),
      displayName: displayName.slice(0, 40),
      text: text ? text.slice(0, 180) : kind === 'comment' ? 'ATTAQUE' : undefined,
      likeCount: kind === 'like' ? likeCount ?? 10 : undefined,
      giftName: giftName?.slice(0, 60),
      giftKeyword: giftKeyword?.slice(0, 60),
      coinValue,
      repeatCount,
      source: 'tiktok' as const,
    };
  };

  const handleWebhookEvent = (req: express.Request, res: express.Response): void => {
    if (!checkWebhookSecret(req)) {
      res.status(401).json({ ok: false, error: 'Secret webhook invalide.' });
      return;
    }

    const bodyObj = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const queryObj = req.query && typeof req.query === 'object' ? (req.query as Record<string, unknown>) : {};
    const merged = { ...queryObj, ...bodyObj };

    const normalized = normalizeWebhookInput(merged);
    const parsed = IncomingEventSchema.safeParse(normalized);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Format d’événement invalide.' });
      return;
    }

    tiktok.markWebhookEvent();
    const outcome = combat.processIncomingEvent({
      kind: parsed.data.kind,
      id: parsed.data.id,
      username: parsed.data.username,
      displayName: parsed.data.displayName,
      text: parsed.data.text,
      likeCount: parsed.data.likeCount,
      giftName: parsed.data.giftName,
      giftKeyword: parsed.data.giftKeyword,
      coinValue: parsed.data.coinValue,
      repeatCount: parsed.data.repeatCount,
      source: 'tiktok',
    });

    res.json({ ok: outcome.ok, reason: outcome.reason });
  };

  app.post('/api/tiktok/event', handleWebhookEvent);
  app.get('/api/tiktok/event', handleWebhookEvent);

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[BOSS BATTLE LIVE] Serveur actif sur http://localhost:${PORT} (WebSocket /ws)`);
  });

  // Start light demo simulation automatically? No — keep clean idle unless user clicks Start Simulation,
  // but game phase starts PLAYING ready to receive real/simulated commands immediately!
  const shutdown = (): void => {
    simulation.stop();
    tiktok.disconnect(false);
    combat.dispose();
    db.flushNow();
    wss.close();
    server.close();
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

void bootstrap();
