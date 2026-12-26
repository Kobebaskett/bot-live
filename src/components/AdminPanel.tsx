import { useState } from 'react';
import {
  Play,
  Pause,
  Square,
  RotateCcw,
  SkipForward,
  Volume2,
  VolumeX,
  Copy,
  Check,
  Wifi,
  WifiOff,
  Bot,
  Trash2,
  Plus,
} from 'lucide-react';
import { BOSS_CATALOG } from '../shared/catalog';
import type {
  GameSettings,
  GameSnapshot,
  GiftRule,
  GiftTier,
  IncomingTikTokEvent,
  SimulationIntensity,
  ViewerCommand,
} from '../shared/types';

interface AdminPanelProps {
  snapshot: GameSnapshot;
  onControl: (
    action: 'start' | 'pause' | 'stop' | 'restart' | 'next-boss' | 'select-boss' | 'reset-stats',
    bossId?: string,
  ) => Promise<void>;
  onUpdateSettings: (patch: Partial<GameSettings>) => Promise<void>;
  onSimulate: (payload: {
    action: 'start' | 'stop' | 'intensity' | 'event';
    intensity?: SimulationIntensity;
    event?: IncomingTikTokEvent;
  }) => Promise<void>;
  onConnectTikTok: (username: string) => Promise<{ ok: boolean; message?: string; error?: string }>;
  onDisconnectTikTok: () => Promise<void>;
}

type AdminTab = 'control' | 'tiktok' | 'simulation' | 'config' | 'agents';

export function AdminPanel({
  snapshot,
  onControl,
  onUpdateSettings,
  onSimulate,
  onConnectTikTok,
  onDisconnectTikTok,
}: AdminPanelProps) {
  const [tab, setTab] = useState<AdminTab>('control');
  const [tiktokHandle, setTiktokHandle] = useState(snapshot.tiktok.username || '');
  const [tiktokNotice, setTiktokNotice] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [copiedObs, setCopiedObs] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  // Manual simulation form
  const [mockUser, setMockUser] = useState('Kaelen_FR');
  const [mockText, setMockText] = useState('FEU');

  // Config draft state synced when user edits
  const [configSavedMsg, setConfigSavedMsg] = useState<string | null>(null);
  const [draftGifts, setDraftGifts] = useState<GiftRule[]>(snapshot.settings.gifts);
  const [draftCommands, setDraftCommands] = useState(snapshot.settings.commands);

  const obsUrl = typeof window !== 'undefined' ? `${window.location.origin}/?view=obs` : '/?view=obs';
  const webhookUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/tiktok/event` : '/api/tiktok/event';

  const copyText = async (value: string, target: 'obs' | 'webhook') => {
    try {
      await navigator.clipboard.writeText(value);
      if (target === 'obs') {
        setCopiedObs(true);
        setTimeout(() => setCopiedObs(false), 1800);
      } else {
        setCopiedWebhook(true);
        setTimeout(() => setCopiedWebhook(false), 1800);
      }
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleConnect = async () => {
    if (!tiktokHandle.trim()) return;
    setConnecting(true);
    setTiktokNotice(null);
    try {
      const res = await onConnectTikTok(tiktokHandle.trim());
      setTiktokNotice(res.message || res.error || (res.ok ? 'Connecté.' : 'Échec de connexion.'));
    } finally {
      setConnecting(false);
    }
  };

  const handleSaveConfig = async () => {
    await onUpdateSettings({ commands: draftCommands, gifts: draftGifts });
    setConfigSavedMsg('Configuration enregistrée.');
    setTimeout(() => setConfigSavedMsg(null), 2200);
  };

  const updateGiftField = <K extends keyof GiftRule>(idx: number, field: K, value: GiftRule[K]) => {
    setDraftGifts((prev) => prev.map((g, i) => (i === idx ? { ...g, [field]: value } : g)));
  };

  const addGiftRule = () => {
    setDraftGifts((prev) => [
      ...prev,
      {
        id: `gift-${Date.now()}`,
        name: 'Nouveau Cadeau',
        keyword: 'star',
        tier: 'medium',
        coinValue: 50,
        damage: 250,
        points: 110,
        shieldGain: 15,
        healGain: 15,
        energyGain: 15,
        effectLabel: 'Impact spécial',
      },
    ]);
  };

  const removeGiftRule = (idx: number) => {
    setDraftGifts((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const tabs: { id: AdminTab; label: string }[] = [
    { id: 'control', label: 'Contrôle Live' },
    { id: 'simulation', label: 'Simulation' },
    { id: 'tiktok', label: 'TikTok LIVE' },
    { id: 'config', label: 'Points & Cadeaux' },
    { id: 'agents', label: 'Agents & Stats' },
  ];

  return (
    <section className="rounded-xl border border-slate-800/90 bg-[#0D131F] p-5">
      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-950/70 p-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                if (t.id === 'config') {
                  setDraftGifts(snapshot.settings.gifts);
                  setDraftCommands(snapshot.settings.commands);
                }
              }}
              className={`whitespace-nowrap shrink-0 rounded-md px-3.5 py-2 text-xs font-medium transition-colors ${
                tab === t.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-400">
          <span>Phase : <strong className="text-slate-100">{snapshot.phase}</strong></span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => void onUpdateSettings({ soundEnabled: !snapshot.settings.soundEnabled })}
            className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-slate-700/80 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-amber-500/60 hover:text-amber-300"
          >
            {snapshot.settings.soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            {snapshot.settings.soundEnabled ? 'Sons actifs' : 'Sons coupés'}
          </button>
        </div>
      </div>

      {/* TAB 1: Live Control */}
      {tab === 'control' && (
        <div className="mt-5 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
          <div className="space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Commandes de partie</h3>
              <div className="mt-3 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => void onControl('start')}
                  className="flex items-center gap-2 whitespace-nowrap rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-400"
                >
                  <Play className="h-3.5 w-3.5" /> Démarrer
                </button>
                <button
                  type="button"
                  onClick={() => void onControl('pause')}
                  className="flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-100 transition-colors hover:border-slate-500"
                >
                  <Pause className="h-3.5 w-3.5" /> Pause
                </button>
                <button
                  type="button"
                  onClick={() => void onControl('stop')}
                  className="flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-100 transition-colors hover:border-slate-500"
                >
                  <Square className="h-3.5 w-3.5" /> Arrêter
                </button>
                <button
                  type="button"
                  onClick={() => void onControl('restart')}
                  className="flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-100 transition-colors hover:border-amber-500/60"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Redémarrer
                </button>
                <button
                  type="button"
                  onClick={() => void onControl('next-boss')}
                  className="flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-100 transition-colors hover:border-amber-500/60"
                >
                  <SkipForward className="h-3.5 w-3.5" /> Boss suivant
                </button>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-300">Difficulté</span>
                  <span className="font-mono font-semibold text-amber-300 tabular-nums">
                    {snapshot.settings.difficultyMultiplier.toFixed(1)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={3}
                  step={0.1}
                  value={snapshot.settings.difficultyMultiplier}
                  onChange={(e) =>
                    void onUpdateSettings({ difficultyMultiplier: Number(e.target.value) })
                  }
                  className="mt-3 w-full accent-amber-500"
                />
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-300">Durée du combat</span>
                  <span className="font-mono font-semibold text-slate-100 tabular-nums">
                    {snapshot.settings.roundDurationSec}s
                  </span>
                </div>
                <input
                  type="range"
                  min={60}
                  max={240}
                  step={10}
                  value={snapshot.settings.roundDurationSec}
                  onChange={(e) =>
                    void onUpdateSettings({ roundDurationSec: Number(e.target.value) })
                  }
                  className="mt-3 w-full accent-amber-500"
                />
              </div>
            </div>

            {/* OBS Browser Source Link */}
            <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-4">
              <div className="text-xs font-semibold text-slate-200">Source navigateur OBS (16:9 pur)</div>
              <p className="mt-1 text-xs text-slate-400">
                Collez cette URL dans OBS en 1920×1080 pour afficher uniquement le jeu sans panneau administrateur.
              </p>
              <div className="mt-3 flex items-center gap-2">
                <input
                  readOnly
                  value={obsUrl}
                  className="min-w-0 flex-1 rounded-md border border-slate-800 bg-[#080B12] px-3 py-2 font-mono text-xs text-slate-300"
                />
                <button
                  type="button"
                  onClick={() => void copyText(obsUrl, 'obs')}
                  className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-700 px-3 py-2 text-xs font-medium text-slate-100 hover:border-amber-500/60"
                >
                  {copiedObs ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedObs ? 'Copié' : 'Copier'}
                </button>
              </div>
            </div>
          </div>

          {/* Boss Selector */}
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Choix du boss</h3>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1">
              {BOSS_CATALOG.map((boss) => {
                const active = snapshot.boss.id === boss.id;
                return (
                  <button
                    key={boss.id}
                    type="button"
                    onClick={() => void onControl('select-boss', boss.id)}
                    className={`flex items-center gap-3 rounded-lg border p-2.5 text-left transition-colors ${
                      active
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'border-slate-800 bg-slate-950/45 hover:border-slate-600'
                    }`}
                  >
                    <img
                      src={boss.imageUrl}
                      alt={boss.name}
                      referrerPolicy="no-referrer"
                      className="h-12 w-12 shrink-0 rounded-md bg-black object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-slate-100">{boss.name}</div>
                      <div className="text-xs text-slate-400">
                        {boss.element} · {boss.difficultyLabel} · {boss.baseHp} PV base
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Simulation Mode */}
      {tab === 'simulation' && (
        <div className="mt-5 grid gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Essaim automatique (test sans TikTok)</h3>
              <p className="mt-1 text-xs text-slate-400">
                Simule une vraie foule de spectateurs : commandes, likes regroupés, cadeaux, abonnements et partages.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                {snapshot.simulation.running ? (
                  <button
                    type="button"
                    onClick={() => void onSimulate({ action: 'stop' })}
                    className="flex items-center gap-2 whitespace-nowrap rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500"
                  >
                    <Square className="h-3.5 w-3.5" /> Arrêter la simulation
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void onSimulate({ action: 'start', intensity: snapshot.simulation.intensity })}
                    className="flex items-center gap-2 whitespace-nowrap rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                  >
                    <Play className="h-3.5 w-3.5" /> Lancer la simulation
                  </button>
                )}

                <div className="flex items-center gap-1 rounded-lg bg-slate-950 p-1">
                  {(['calm', 'normal', 'hype'] as SimulationIntensity[]).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => void onSimulate({ action: 'intensity', intensity: lvl })}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                        snapshot.simulation.intensity === lvl
                          ? 'bg-slate-800 text-amber-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {lvl === 'calm' ? 'Calme' : lvl === 'normal' ? 'Normal' : 'Intense'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Custom mock comment test */}
            <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-4">
              <div className="text-xs font-semibold text-slate-200">Tester un commentaire personnalisé</div>
              <div className="mt-3 flex flex-wrap gap-2">
                <input
                  value={mockUser}
                  onChange={(e) => setMockUser(e.target.value)}
                  placeholder="Pseudo TikTok"
                  className="w-36 rounded-md border border-slate-700 bg-[#080B12] px-3 py-2 text-xs text-slate-100"
                />
                <input
                  value={mockText}
                  onChange={(e) => setMockText(e.target.value)}
                  placeholder="Ex: FEU, ATTAQUE, HEAL..."
                  className="min-w-0 flex-1 rounded-md border border-slate-700 bg-[#080B12] px-3 py-2 text-xs text-slate-100"
                />
                <button
                  type="button"
                  onClick={() =>
                    void onSimulate({
                      action: 'event',
                      event: {
                        kind: 'comment',
                        username: mockUser || 'Testeur',
                        displayName: mockUser || 'Testeur',
                        text: mockText || 'ATTAQUE',
                        source: 'simulation',
                      },
                    })
                  }
                  className="whitespace-nowrap rounded-md bg-slate-800 px-4 py-2 text-xs font-medium text-amber-300 hover:bg-slate-700"
                >
                  Envoyer
                </button>
              </div>
            </div>
          </div>

          {/* Instant Event Triggers */}
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Déclencheurs instantanés</h3>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {(['ATTAQUE', 'FEU', 'BOUCLIER', 'HEAL', 'GO'] as ViewerCommand[]).map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  onClick={() =>
                    void onSimulate({
                      action: 'event',
                      event: {
                        kind: 'comment',
                        username: mockUser || 'Testeur',
                        text: cmd,
                        source: 'admin',
                      },
                    })
                  }
                  className="rounded-md border border-slate-700/80 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-100 transition-colors hover:border-amber-500/70 hover:text-amber-300"
                >
                  {cmd}
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  void onSimulate({
                    action: 'event',
                    event: { kind: 'like', username: mockUser || 'Testeur', likeCount: 25, source: 'admin' },
                  })
                }
                className="rounded-md border border-slate-700/80 bg-slate-900 px-3 py-2 text-xs font-medium text-rose-300 hover:border-rose-400/70"
              >
                +25 Likes
              </button>
              <button
                type="button"
                onClick={() =>
                  void onSimulate({
                    action: 'event',
                    event: { kind: 'gift', username: mockUser || 'Testeur', giftKeyword: 'rose', coinValue: 1, source: 'admin' },
                  })
                }
                className="rounded-md border border-slate-700/80 bg-slate-900 px-3 py-2 text-xs font-medium text-yellow-300 hover:border-yellow-400/70"
              >
                Petit cadeau
              </button>
              <button
                type="button"
                onClick={() =>
                  void onSimulate({
                    action: 'event',
                    event: { kind: 'gift', username: mockUser || 'Testeur', giftKeyword: 'heart', coinValue: 100, source: 'admin' },
                  })
                }
                className="rounded-md border border-slate-700/80 bg-slate-900 px-3 py-2 text-xs font-medium text-orange-300 hover:border-orange-400/70"
              >
                Cadeau moyen
              </button>
              <button
                type="button"
                onClick={() =>
                  void onSimulate({
                    action: 'event',
                    event: { kind: 'gift', username: mockUser || 'Testeur', giftKeyword: 'lion', coinValue: 500, source: 'admin' },
                  })
                }
                className="rounded-md border border-amber-500/50 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/25"
              >
                Gros cadeau
              </button>
              <button
                type="button"
                onClick={() =>
                  void onSimulate({
                    action: 'event',
                    event: { kind: 'follow', username: `Abonne_${Math.floor(10 + Math.random() * 89)}`, source: 'admin' },
                  })
                }
                className="rounded-md border border-slate-700/80 bg-slate-900 px-3 py-2 text-xs font-medium text-emerald-300 hover:border-emerald-400/70"
              >
                Nouvel abonné
              </button>
              <button
                type="button"
                onClick={() =>
                  void onSimulate({
                    action: 'event',
                    event: { kind: 'share', username: mockUser || 'Testeur', source: 'admin' },
                  })
                }
                className="rounded-md border border-slate-700/80 bg-slate-900 px-3 py-2 text-xs font-medium text-amber-200 hover:border-amber-400/70"
              >
                Partage
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: TikTok LIVE Connection */}
      {tab === 'tiktok' && (
        <div className="mt-5 grid gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Connexion au live public TikTok</h3>
              <p className="mt-1 text-xs text-slate-400">
                Aucun mot de passe n’est jamais demandé. Saisissez uniquement le @pseudo public du compte en direct.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                value={tiktokHandle}
                onChange={(e) => setTiktokHandle(e.target.value)}
                placeholder="@votre_pseudo_tiktok"
                className="min-w-0 flex-1 rounded-md border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-slate-100"
              />
              <button
                type="button"
                disabled={connecting}
                onClick={() => void handleConnect()}
                className="flex items-center gap-2 whitespace-nowrap rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
              >
                <Wifi className="h-3.5 w-3.5" />
                {connecting ? 'Connexion...' : 'Connecter TikTok'}
              </button>
              <button
                type="button"
                onClick={() => void onDisconnectTikTok()}
                className="flex items-center gap-2 whitespace-nowrap rounded-md border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-200 hover:border-slate-500"
              >
                <WifiOff className="h-3.5 w-3.5" /> Déconnecter
              </button>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">État</span>
                <span className="font-semibold text-slate-100">{snapshot.tiktok.mode}</span>
              </div>
              <p className="mt-2 text-slate-300">{tiktokNotice || snapshot.tiktok.statusMessage}</p>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-400">
                <span>Flux : {snapshot.tiktok.eventsPerMinute} év./min</span>
                <span>Module direct : {snapshot.tiktok.hasConnectorPackage ? 'Installé' : 'Non installé (mode Webhook prêt)'}</span>
              </div>
            </div>
          </div>

          {/* Webhook Bridge Info */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
            <h4 className="text-xs font-semibold text-slate-100">Passerelle Webhook universelle (TikFinity / Relais)</h4>
            <p className="mt-1 text-xs text-slate-400">
              Envoyez vos événements TikTok en HTTP POST vers cette URL (ajoutez l’en-tête <code className="text-amber-300">x-webhook-secret</code> si configuré dans <code className="text-slate-300">.env</code>).
            </p>
            <div className="mt-3 flex items-center gap-2">
              <input
                readOnly
                value={webhookUrl}
                className="min-w-0 flex-1 rounded-md border border-slate-800 bg-[#080B12] px-3 py-2 font-mono text-xs text-slate-300"
              />
              <button
                type="button"
                onClick={() => void copyText(webhookUrl, 'webhook')}
                className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-700 px-3 py-2 text-xs text-slate-100 hover:border-amber-500/60"
              >
                {copiedWebhook ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedWebhook ? 'Copié' : 'Copier'}
              </button>
            </div>
            <pre className="mt-3 overflow-x-auto rounded-md bg-[#080B12] p-3 font-mono text-[11px] text-slate-300">
{`{
  "kind": "comment",
  "username": "pseudo",
  "text": "FEU"
}`}
            </pre>
          </div>
        </div>
      )}

      {/* TAB 4: Points & Gifts Config */}
      {tab === 'config' && (
        <div className="mt-5 space-y-6">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">Équilibrage des commandes</h3>
              <div className="flex items-center gap-3">
                {configSavedMsg && <span className="text-xs text-emerald-400">{configSavedMsg}</span>}
                <button
                  type="button"
                  onClick={() => void handleSaveConfig()}
                  className="rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                >
                  Enregistrer
                </button>
              </div>
            </div>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[540px] text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Commande</th>
                    <th className="py-2 px-2 font-medium">Dégâts</th>
                    <th className="py-2 px-2 font-medium">Points</th>
                    <th className="py-2 px-2 font-medium">Bouclier</th>
                    <th className="py-2 px-2 font-medium">Soin</th>
                    <th className="py-2 pl-2 font-medium">Énergie</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {(['ATTAQUE', 'FEU', 'BOUCLIER', 'HEAL', 'GO'] as ViewerCommand[]).map((key) => {
                    const cfg = draftCommands[key];
                    return (
                      <tr key={key}>
                        <td className="py-2 pr-3 font-semibold text-slate-100">{cfg.command}</td>
                        {(['damage', 'points', 'shieldGain', 'healGain', 'energyGain'] as const).map((field) => (
                          <td key={field} className="py-2 px-2">
                            <input
                              type="number"
                              min={0}
                              value={cfg[field]}
                              onChange={(e) =>
                                setDraftCommands((prev) => ({
                                  ...prev,
                                  [key]: { ...prev[key], [field]: Math.max(0, Number(e.target.value)) },
                                }))
                              }
                              className="w-20 rounded border border-slate-700 bg-[#080B12] px-2 py-1 font-mono text-xs text-slate-100 tabular-nums"
                            />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Gift Rules */}
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">Configuration des cadeaux TikTok</h3>
              <button
                type="button"
                onClick={addGiftRule}
                className="flex items-center gap-1.5 rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/60"
              >
                <Plus className="h-3.5 w-3.5" /> Ajouter un cadeau
              </button>
            </div>

            <div className="mt-3 space-y-2.5">
              {draftGifts.map((gift, idx) => (
                <div
                  key={gift.id}
                  className="grid grid-cols-2 items-center gap-2.5 rounded-lg border border-slate-800 bg-slate-950/50 p-3 md:grid-cols-[1.2fr_0.9fr_0.8fr_0.7fr_0.7fr_0.7fr_auto]"
                >
                  <input
                    value={gift.name}
                    onChange={(e) => updateGiftField(idx, 'name', e.target.value)}
                    placeholder="Nom"
                    className="rounded border border-slate-700 bg-[#080B12] px-2.5 py-1.5 text-xs text-slate-100"
                  />
                  <input
                    value={gift.keyword}
                    onChange={(e) => updateGiftField(idx, 'keyword', e.target.value)}
                    placeholder="Mot-clé"
                    className="rounded border border-slate-700 bg-[#080B12] px-2.5 py-1.5 font-mono text-xs text-slate-200"
                  />
                  <select
                    value={gift.tier}
                    onChange={(e) => updateGiftField(idx, 'tier', e.target.value as GiftTier)}
                    className="rounded border border-slate-700 bg-[#080B12] px-2 py-1.5 text-xs text-slate-100"
                  >
                    <option value="small">Petit</option>
                    <option value="medium">Moyen</option>
                    <option value="large">Gros</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    value={gift.damage}
                    onChange={(e) => updateGiftField(idx, 'damage', Number(e.target.value))}
                    title="Dégâts"
                    className="rounded border border-slate-700 bg-[#080B12] px-2 py-1.5 font-mono text-xs text-slate-100 tabular-nums"
                  />
                  <input
                    type="number"
                    min={0}
                    value={gift.points}
                    onChange={(e) => updateGiftField(idx, 'points', Number(e.target.value))}
                    title="Points"
                    className="rounded border border-slate-700 bg-[#080B12] px-2 py-1.5 font-mono text-xs text-slate-100 tabular-nums"
                  />
                  <input
                    type="number"
                    min={0}
                    value={gift.coinValue}
                    onChange={(e) => updateGiftField(idx, 'coinValue', Number(e.target.value))}
                    title="Pièces"
                    className="rounded border border-slate-700 bg-[#080B12] px-2 py-1.5 font-mono text-xs text-slate-100 tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => removeGiftRule(idx)}
                    aria-label={`Supprimer ${gift.name}`}
                    className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-800 text-slate-400 hover:border-red-500/60 hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Multi-Agent Architecture & Stats */}
      {tab === 'agents' && (
        <div className="mt-5 space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {snapshot.agents.map((agent) => (
              <div
                key={agent.id}
                className="rounded-lg border border-slate-800 bg-slate-950/50 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bot className="h-4 w-4 text-amber-400" />
                    <span className="text-sm font-semibold text-slate-100">{agent.name}</span>
                  </div>
                  <span
                    className={`text-[11px] font-medium ${
                      agent.status === 'active'
                        ? 'text-emerald-400'
                        : agent.status === 'warning'
                          ? 'text-red-400'
                          : 'text-slate-400'
                    }`}
                  >
                    {agent.status === 'active' ? 'Actif' : agent.status === 'warning' ? 'Alerte' : 'Veille'}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-slate-400">{agent.role}</p>
                <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-2.5 text-xs">
                  <span className="text-slate-500">{agent.metricLabel}</span>
                  <span className="font-mono text-slate-200 tabular-nums">{agent.metricValue}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {[
              { label: 'Commandes', value: snapshot.stats.totalCommands },
              { label: 'Dégâts totaux', value: snapshot.stats.totalDamageDealt.toLocaleString('fr-FR') },
              { label: 'Likes', value: snapshot.stats.totalLikes.toLocaleString('fr-FR') },
              { label: 'Cadeaux', value: snapshot.stats.totalGifts },
              { label: 'Boss vaincus', value: snapshot.stats.bossesDefeated },
              { label: 'Spam bloqué', value: snapshot.stats.blockedSpam + snapshot.stats.duplicatesIgnored },
            ].map((stat) => (
              <div key={stat.label} className="rounded-lg border border-slate-800 bg-slate-950/40 px-3.5 py-3">
                <div className="text-[11px] text-slate-400">{stat.label}</div>
                <div className="mt-1 font-mono text-lg font-bold text-slate-100 tabular-nums">
                  {stat.value}
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between border-t border-slate-800 pt-4">
            <div className="text-xs text-slate-400">
              {snapshot.history.length} partie(s) archivée(s) dans la base serveur persistante.
            </div>
            <button
              type="button"
              onClick={() => void onControl('reset-stats')}
              className="rounded-md border border-red-500/40 px-3.5 py-2 text-xs font-medium text-red-300 hover:bg-red-500/10"
            >
              Réinitialiser les statistiques
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
