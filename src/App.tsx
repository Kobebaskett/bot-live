import { useCallback, useRef, useState } from 'react';
import { MonitorPlay, SlidersHorizontal, Play, Square } from 'lucide-react';
import type { GameFxEvent, ViewerCommand } from './shared/types';
import { useGameSocket } from './lib/useGameSocket';
import { LiveStage } from './components/LiveStage';
import { AdminPanel } from './components/AdminPanel';

function isObsRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('view') === 'obs' || window.location.pathname === '/obs';
}

export default function App() {
  const fxQueueRef = useRef<GameFxEvent[]>([]);
  const [adminOpen, setAdminOpen] = useState(true);
  const obsMode = isObsRoute();

  const handleFx = useCallback((fx: GameFxEvent) => {
    // Keep queue bounded so tabs returning from background stay crisp
    if (fxQueueRef.current.length > 40) fxQueueRef.current.shift();
    fxQueueRef.current.push(fx);
  }, []);

  const {
    snapshot,
    connected,
    error,
    gameControl,
    updateSettings,
    sendSimulation,
    connectTikTok,
    disconnectTikTok,
  } = useGameSocket(handleFx);

  if (!snapshot) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#080B12] px-6 text-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-amber-400">BOSS BATTLE LIVE</h1>
          <p className="mt-2 text-sm text-slate-400">
            {error || 'Connexion au serveur temps réel en cours...'}
          </p>
        </div>
      </div>
    );
  }

  // Pure 16:9 broadcast overlay for OBS Browser Source
  if (obsMode) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black">
        <div className="w-full max-w-[1920px]">
          <LiveStage snapshot={snapshot} fxQueueRef={fxQueueRef} obsMode />
        </div>
      </div>
    );
  }

  const quickTrigger = (cmd: ViewerCommand) => {
    void sendSimulation({
      action: 'event',
      event: {
        kind: 'comment',
        username: 'StreamAdmin',
        displayName: 'StreamAdmin',
        text: cmd,
        source: 'admin',
      },
    });
  };

  return (
    <div className="min-h-screen bg-[#080B12] text-slate-100">
      {/* Clean 3-zone Top Bar */}
      <header className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 border-b border-slate-800/80 px-6 py-4">
        <a
          href="/"
          className="font-display whitespace-nowrap shrink-0 text-lg font-bold tracking-wide text-slate-50"
        >
          Boss Battle Live
        </a>

        <nav className="hidden items-center gap-6 text-sm text-slate-400 md:flex">
          <a href="#arena" className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-100">
            Arène 16:9
          </a>
          <a href="#admin" className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-100">
            Administration
          </a>
          <a
            href="/?view=obs"
            className="flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors hover:text-amber-300"
          >
            <MonitorPlay className="h-3.5 w-3.5" />
            Vue OBS
          </a>
        </nav>

        <div className="flex shrink-0 items-center gap-3">
          {snapshot.simulation.running ? (
            <button
              type="button"
              onClick={() => void sendSimulation({ action: 'stop' })}
              className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500"
            >
              <Square className="h-3.5 w-3.5" />
              Arrêter le test
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void sendSimulation({ action: 'start', intensity: 'normal' })}
              className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-400"
            >
              <Play className="h-3.5 w-3.5" />
              Lancer le test
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-6 px-6 py-6">
        {/* Main 16:9 Stage */}
        <section id="arena">
          <LiveStage snapshot={snapshot} fxQueueRef={fxQueueRef} />

          {/* Quiet Action Strip right underneath the 16:9 broadcast frame */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs text-slate-400">Tester en direct :</span>
              {(['ATTAQUE', 'FEU', 'BOUCLIER', 'HEAL', 'GO'] as ViewerCommand[]).map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  onClick={() => quickTrigger(cmd)}
                  className="whitespace-nowrap rounded-md border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-amber-500/60 hover:text-amber-300"
                >
                  {cmd}
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  void sendSimulation({
                    action: 'event',
                    event: {
                      kind: 'gift',
                      username: 'VIP_Live',
                      displayName: 'VIP_Live',
                      giftKeyword: 'lion',
                      coinValue: 500,
                      source: 'admin',
                    },
                  })
                }
                className="whitespace-nowrap rounded-md border border-amber-500/45 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300 transition-colors hover:bg-amber-500/20"
              >
                Tester gros cadeau
              </button>
            </div>

            <div className="flex items-center gap-4 text-xs text-slate-400">
              <span>{connected ? 'WebSocket actif' : 'Reconnexion...'}</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setAdminOpen((v) => !v)}
                className="flex items-center gap-1.5 whitespace-nowrap font-medium text-slate-200 hover:text-amber-300"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                {adminOpen ? 'Masquer l’admin' : 'Ouvrir l’admin'}
              </button>
            </div>
          </div>
        </section>

        {/* Admin & Simulation Console */}
        {adminOpen && (
          <div id="admin">
            <AdminPanel
              snapshot={snapshot}
              onControl={gameControl}
              onUpdateSettings={updateSettings}
              onSimulate={sendSimulation}
              onConnectTikTok={connectTikTok}
              onDisconnectTikTok={disconnectTikTok}
            />
          </div>
        )}
      </main>
    </div>
  );
}
