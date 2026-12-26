import { useEffect, useState } from 'react';
import { Shield, Flame, Heart, Swords, Zap, Users, Trophy, Clock } from 'lucide-react';
import type { GameFxEvent, GameSnapshot, ViewerCommand } from '../shared/types';
import { ArenaCanvas } from './ArenaCanvas';

interface LiveStageProps {
  snapshot: GameSnapshot;
  fxQueueRef: React.MutableRefObject<GameFxEvent[]>;
  obsMode?: boolean;
}

const CMD_COLOR: Record<ViewerCommand, string> = {
  ATTAQUE: 'text-amber-300',
  FEU: 'text-red-400',
  BOUCLIER: 'text-sky-300',
  HEAL: 'text-emerald-300',
  GO: 'text-amber-400',
};

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function LiveStage({ snapshot, fxQueueRef, obsMode = false }: LiveStageProps) {
  const { boss, teamHp, teamMaxHp, teamShield, teamMaxShield, collectiveEnergy, leaderboard } = snapshot;
  const hpPct = boss.maxHp > 0 ? Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100)) : 0;
  const [trailPct, setTrailPct] = useState(hpPct);

  useEffect(() => {
    if (hpPct > trailPct) {
      setTrailPct(hpPct);
      return;
    }
    const id = window.setTimeout(() => setTrailPct(hpPct), 220);
    return () => window.clearTimeout(id);
  }, [hpPct, trailPct]);

  const teamHpPct = Math.max(0, Math.min(100, (teamHp / Math.max(1, teamMaxHp)) * 100));
  const shieldPct = Math.max(0, Math.min(100, (teamShield / Math.max(1, teamMaxShield)) * 100));
  const energyPct = Math.max(0, Math.min(100, collectiveEnergy));
  const timerUrgent = snapshot.phase === 'PLAYING' && snapshot.timerSec <= 20;

  return (
    <div
      className={`relative w-full aspect-video overflow-hidden bg-[#080B12] ${
        obsMode ? '' : 'rounded-xl border border-slate-800/90 shadow-2xl shadow-black/60'
      }`}
    >
      <div className="grid h-full w-full grid-cols-[1fr_290px] xl:grid-cols-[1fr_320px]">
        {/* Main Arena Area */}
        <div className="relative h-full w-full overflow-hidden">
          <ArenaCanvas snapshot={snapshot} fxQueueRef={fxQueueRef} />

          {/* Top Boss Header Overlay */}
          <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-[#060910]/95 via-[#060910]/70 to-transparent px-5 pt-4 pb-8">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <span className="font-medium text-amber-400">Niveau {boss.level}</span>
                  <span aria-hidden="true">·</span>
                  <span>{boss.element}</span>
                  <span aria-hidden="true">·</span>
                  <span>{boss.difficultyLabel}</span>
                  {boss.isEnraged && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-red-400">Enragé</span>
                    </>
                  )}
                </div>
                <h1 className="font-display truncate text-xl font-bold tracking-wide text-slate-50 lg:text-2xl">
                  {boss.name}
                </h1>
              </div>

              <div className="flex shrink-0 items-center gap-3 text-right">
                <div>
                  <div className="text-[11px] font-medium text-slate-400">Temps restant</div>
                  <div
                    className={`flex items-center justify-end gap-1.5 font-mono text-2xl font-bold tabular-nums leading-none ${
                      timerUrgent ? 'text-red-400' : 'text-slate-50'
                    }`}
                  >
                    <Clock className="h-4 w-4 opacity-75" />
                    {formatClock(snapshot.timerSec)}
                  </div>
                </div>
              </div>
            </div>

            {/* Boss HP Bar */}
            <div className="mt-3">
              <div className="relative h-4 w-full overflow-hidden rounded-sm bg-slate-950/90 ring-1 ring-slate-700/80">
                {/* Delayed damage trail */}
                <div
                  className="absolute inset-y-0 left-0 bg-amber-400/75 transition-all duration-300 ease-out"
                  style={{ width: `${trailPct}%` }}
                />
                {/* Live HP fill */}
                <div
                  className="absolute inset-y-0 left-0 bg-gradient-to-r from-red-700 via-red-500 to-amber-500 transition-all duration-150"
                  style={{ width: `${hpPct}%` }}
                />
                <div className="relative z-10 flex h-full items-center justify-between px-2.5 font-mono text-[11px] font-bold text-white drop-shadow tabular-nums">
                  <span>{boss.hp.toLocaleString('fr-FR')} / {boss.maxHp.toLocaleString('fr-FR')} PV</span>
                  <span>{Math.round(hpPct)}%</span>
                </div>
              </div>
            </div>
          </div>

          {/* Subscriber Welcome Toast */}
          {snapshot.welcomeBanner && (
            <div
              key={snapshot.welcomeBanner.id}
              className="pointer-events-none animate-panel-in absolute left-5 bottom-14 rounded-lg border border-emerald-500/40 bg-[#090F16]/90 px-4 py-2 backdrop-blur-sm"
            >
              <div className="text-[11px] font-medium text-emerald-400">Nouvel abonné</div>
              <div className="text-sm font-semibold text-slate-50">
                Bienvenue {snapshot.welcomeBanner.username}
              </div>
            </div>
          )}

          {/* Active Team Buff Indicator */}
          {(snapshot.collectiveBuffActive || snapshot.shareBuffActive || snapshot.comboCount >= 5) && (
            <div className="pointer-events-none absolute right-5 bottom-14 flex items-center gap-3 rounded-lg border border-amber-500/35 bg-[#090D16]/88 px-3.5 py-1.5 text-xs font-medium text-amber-300">
              {snapshot.collectiveBuffActive && (
                <span className="tabular-nums">Fureur ×1.5 ({snapshot.collectiveBuffTimerSec}s)</span>
              )}
              {snapshot.shareBuffActive && (
                <span className="tabular-nums">Partage ×1.25 ({snapshot.shareBuffTimerSec}s)</span>
              )}
              {snapshot.comboCount >= 5 && (
                <span className="tabular-nums">Combo ×{snapshot.comboCount}</span>
              )}
            </div>
          )}

          {/* Bottom Viewer Command Bar inside 16:9 stage */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#060910]/95 via-[#060910]/78 to-transparent px-5 pt-6 pb-3">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-4 font-medium">
                <span className="flex items-center gap-1.5 text-amber-300">
                  <Swords className="h-3.5 w-3.5" /> ATTAQUE
                </span>
                <span className="flex items-center gap-1.5 text-red-400">
                  <Flame className="h-3.5 w-3.5" /> FEU
                </span>
                <span className="flex items-center gap-1.5 text-sky-300">
                  <Shield className="h-3.5 w-3.5" /> BOUCLIER
                </span>
                <span className="flex items-center gap-1.5 text-emerald-300">
                  <Heart className="h-3.5 w-3.5" /> HEAL
                </span>
                <span className="flex items-center gap-1.5 text-amber-400">
                  <Zap className="h-3.5 w-3.5" /> GO
                </span>
              </div>
              <div className="hidden items-center gap-2 text-[11px] text-slate-300 sm:flex">
                <span>Likes = énergie</span>
                <span aria-hidden="true">·</span>
                <span>Cadeaux = frappe spéciale</span>
              </div>
            </div>
          </div>

          {/* Victory / Defeat / Pause / Idle Overlays */}
          {(snapshot.phase === 'VICTORY' ||
            snapshot.phase === 'DEFEAT' ||
            snapshot.phase === 'PAUSED' ||
            snapshot.phase === 'IDLE') && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#060910]/72 px-6 text-center backdrop-blur-[2px]">
              {snapshot.phase === 'VICTORY' && (
                <div className="animate-panel-in max-w-md">
                  <div className="text-xs font-medium text-amber-400">Victoire de la communauté</div>
                  <h2 className="font-display mt-1 text-4xl font-extrabold tracking-wide text-amber-300">
                    Boss vaincu
                  </h2>
                  <p className="mt-2 text-sm text-slate-200">
                    {boss.name} a été terrassé au niveau {boss.level}.
                  </p>
                  {leaderboard.topAttackers[0] && (
                    <p className="mt-3 text-xs text-slate-300">
                      MVP : <span className="font-semibold text-white">{leaderboard.topAttackers[0].displayName}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">
                        {leaderboard.topAttackers[0].damageDealt.toLocaleString('fr-FR')} dégâts
                      </span>
                    </p>
                  )}
                  <div className="mt-5 font-mono text-xs text-amber-300 tabular-nums">
                    Prochain boss ({snapshot.nextBossPreview.name}) dans {snapshot.autoNextTimerSec}s
                  </div>
                </div>
              )}

              {snapshot.phase === 'DEFEAT' && (
                <div className="animate-panel-in max-w-md">
                  <div className="text-xs font-medium text-red-400">Fin de manche</div>
                  <h2 className="font-display mt-1 text-4xl font-extrabold tracking-wide text-red-400">
                    Défaite
                  </h2>
                  <p className="mt-2 text-sm text-slate-200">
                    {boss.name} a résisté avec{' '}
                    <span className="font-mono font-semibold tabular-nums">
                      {boss.hp.toLocaleString('fr-FR')} PV
                    </span>.
                  </p>
                  <div className="mt-5 font-mono text-xs text-slate-200 tabular-nums">
                    Nouvelle tentative automatique dans {snapshot.autoNextTimerSec}s
                  </div>
                </div>
              )}

              {snapshot.phase === 'PAUSED' && (
                <div className="animate-panel-in">
                  <h2 className="font-display text-3xl font-bold text-slate-100">Partie en pause</h2>
                  <p className="mt-2 text-sm text-slate-300">En attente de reprise depuis le panneau admin.</p>
                </div>
              )}

              {snapshot.phase === 'IDLE' && (
                <div className="animate-panel-in">
                  <h2 className="font-display text-3xl font-bold text-amber-300">Prêt pour le live</h2>
                  <p className="mt-2 text-sm text-slate-300">
                    Démarrez la partie depuis le panneau administrateur pour lancer le chronomètre.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Broadcast Rail */}
        <aside className="flex h-full flex-col justify-between overflow-hidden border-l border-slate-800/80 bg-[#0B101A] px-3.5 py-3.5">
          {/* Team Status Meters */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-200">Équipe</span>
              <span className="flex items-center gap-1 font-mono text-[11px] text-slate-300 tabular-nums">
                <Users className="h-3 w-3 text-slate-400" />
                {leaderboard.totalParticipants} joueurs
              </span>
            </div>

            <div className="space-y-2">
              <div>
                <div className="mb-1 flex justify-between text-[11px] text-slate-300">
                  <span>Vie équipe</span>
                  <span className="font-mono tabular-nums">{teamHp}/{teamMaxHp}</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-sm bg-slate-900">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-200"
                    style={{ width: `${teamHpPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex justify-between text-[11px] text-slate-300">
                  <span>Bouclier</span>
                  <span className="font-mono tabular-nums">{teamShield}/{teamMaxShield}</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-sm bg-slate-900">
                  <div
                    className="h-full bg-sky-400 transition-all duration-200"
                    style={{ width: `${shieldPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex justify-between text-[11px] text-slate-300">
                  <span>Énergie collective</span>
                  <span className="font-mono text-amber-300 tabular-nums">{energyPct}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-sm bg-slate-900">
                  <div
                    className="h-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-all duration-200"
                    style={{ width: `${energyPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="my-2.5 border-t border-slate-800/80" />

          {/* Leaderboard */}
          <div>
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-200">
              <Trophy className="h-3.5 w-3.5 text-amber-400" />
              Classement en direct
            </div>

            {leaderboard.topAttackers.length === 0 ? (
              <p className="py-2 text-xs text-slate-400">
                En attente des premières attaques du chat.
              </p>
            ) : (
              <div className="divide-y divide-slate-800/70 text-xs">
                {leaderboard.topAttackers.map((p, idx) => (
                  <div key={p.id} className="flex items-center justify-between py-1.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`font-mono text-[11px] font-bold tabular-nums ${
                          idx === 0 ? 'text-amber-400' : idx === 1 ? 'text-slate-300' : 'text-amber-700'
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <span className="truncate font-medium text-slate-100">{p.displayName}</span>
                    </div>
                    <span className="ml-2 shrink-0 font-mono text-[11px] text-amber-300 tabular-nums">
                      {p.damageDealt.toLocaleString('fr-FR')}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {(leaderboard.mostActive || leaderboard.bestDefender) && (
              <div className="mt-2 space-y-1 border-t border-slate-800/60 pt-2 text-[11px] text-slate-400">
                {leaderboard.mostActive && (
                  <div className="flex justify-between gap-2">
                    <span>Plus actif</span>
                    <span className="truncate font-medium text-slate-200">
                      {leaderboard.mostActive.displayName} ({leaderboard.mostActive.actionsCount})
                    </span>
                  </div>
                )}
                {leaderboard.bestDefender && (
                  <div className="flex justify-between gap-2">
                    <span>Meilleur défenseur</span>
                    <span className="truncate font-medium text-sky-300">
                      {leaderboard.bestDefender.displayName}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="my-2.5 border-t border-slate-800/80" />

          {/* Recent Comments Feed */}
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="mb-1.5 text-xs font-semibold text-slate-200">Dernières actions</div>
            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1 text-[11px]">
              {snapshot.recentComments.length === 0 ? (
                <p className="text-slate-400">Les commentaires TikTok et tests apparaîtront ici.</p>
              ) : (
                snapshot.recentComments.slice(0, 12).map((item) => (
                  <div key={item.id} className="flex items-baseline justify-between gap-2 py-0.5 leading-snug">
                    <div className="min-w-0 truncate">
                      <span className="font-semibold text-slate-200">{item.displayName}</span>{' '}
                      <span
                        className={
                          item.giftTier
                            ? 'font-medium text-amber-300'
                            : item.command
                              ? `font-medium ${CMD_COLOR[item.command]}`
                              : 'text-slate-400'
                        }
                      >
                        {item.text}
                      </span>
                    </div>
                    {item.deltaLabel && (
                      <span className="shrink-0 font-mono text-[10px] text-slate-400 tabular-nums">
                        {item.deltaLabel}
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
