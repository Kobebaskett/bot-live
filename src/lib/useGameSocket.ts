import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  GameFxEvent,
  GameSettings,
  GameSnapshot,
  IncomingTikTokEvent,
  ServerMessage,
  SimulationIntensity,
} from '../shared/types';
import { soundEngine } from './soundEngine';

export function useGameSocket(onFx: (fx: GameFxEvent) => void) {
  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onFxRef = useRef(onFx);
  onFxRef.current = onFx;

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      ws = new WebSocket(url);

      ws.onopen = () => {
        if (disposed) return;
        setConnected(true);
        setError(null);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as ServerMessage;
          if (msg.type === 'snapshot') {
            setSnapshot(msg.payload);
            soundEngine.setEnabled(msg.payload.settings.soundEnabled);
          } else if (msg.type === 'fx') {
            soundEngine.playFx(msg.payload.type, msg.payload.tier);
            onFxRef.current(msg.payload);
          }
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onerror = () => {
        if (!disposed) setError('Connexion temps réel interrompue');
      };

      ws.onclose = () => {
        if (disposed) return;
        setConnected(false);
        reconnectTimer = window.setTimeout(connect, 1600);
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, []);

  const gameControl = useCallback(
    async (
      action: 'start' | 'pause' | 'stop' | 'restart' | 'next-boss' | 'select-boss' | 'reset-stats',
      bossId?: string,
    ) => {
      const res = await fetch('/api/game/control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, bossId }),
      });
      if (!res.ok) throw new Error('Action refusée par le serveur.');
      const data = (await res.json()) as { ok: boolean; state?: GameSnapshot };
      if (data.state) setSnapshot(data.state);
    },
    [],
  );

  const updateSettings = useCallback(async (patch: Partial<GameSettings>) => {
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) throw new Error('Impossible d’enregistrer la configuration.');
    const data = (await res.json()) as { ok: boolean; state?: GameSnapshot };
    if (data.state) setSnapshot(data.state);
  }, []);

  const sendSimulation = useCallback(
    async (payload: {
      action: 'start' | 'stop' | 'intensity' | 'event';
      intensity?: SimulationIntensity;
      event?: IncomingTikTokEvent;
    }) => {
      await fetch('/api/simulation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    },
    [],
  );

  const connectTikTok = useCallback(async (username: string) => {
    const res = await fetch('/api/tiktok/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username }),
    });
    return (await res.json()) as { ok: boolean; message?: string; error?: string };
  }, []);

  const disconnectTikTok = useCallback(async () => {
    await fetch('/api/tiktok/disconnect', { method: 'POST' });
  }, []);

  return {
    snapshot,
    connected,
    error,
    gameControl,
    updateSettings,
    sendSimulation,
    connectTikTok,
    disconnectTikTok,
  };
}
