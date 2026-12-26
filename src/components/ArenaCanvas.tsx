import { useEffect, useRef } from 'react';
import { ARENA_BACKGROUND_URL } from '../shared/catalog';
import type { GameFxEvent, GameSnapshot } from '../shared/types';
import { loadBossCutout } from '../lib/spriteCutout';

interface ArenaCanvasProps {
  snapshot: GameSnapshot;
  fxQueueRef: React.MutableRefObject<GameFxEvent[]>;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  glow?: boolean;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  sub?: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

interface SlashEffect {
  x: number;
  y: number;
  angle: number;
  life: number;
  maxLife: number;
  color: string;
  length: number;
}

interface Projectile {
  x: number;
  y: number;
  tx: number;
  ty: number;
  speed: number;
  size: number;
  color: string;
  kind: 'fire' | 'meteor' | 'beam';
  life: number;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
}

interface BannerOverlay {
  title: string;
  subtitle: string;
  color: string;
  life: number;
  maxLife: number;
}

export function ArenaCanvas({ snapshot, fxQueueRef }: ArenaCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const snapshotRef = useRef<GameSnapshot>(snapshot);
  snapshotRef.current = snapshot;

  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const bossSpriteMapRef = useRef<Map<string, HTMLCanvasElement>>(new Map());

  useEffect(() => {
    const bg = new Image();
    bg.src = ARENA_BACKGROUND_URL;
    bg.onload = () => {
      bgImgRef.current = bg;
    };
  }, []);

  useEffect(() => {
    const url = snapshot.boss.imageUrl;
    if (bossSpriteMapRef.current.has(url)) return;
    let active = true;
    loadBossCutout(url)
      .then((sprite) => {
        if (active) bossSpriteMapRef.current.set(url, sprite);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [snapshot.boss.imageUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const embers: Particle[] = Array.from({ length: 46 }, () => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.015,
      vy: -(0.025 + Math.random() * 0.055),
      size: 1.2 + Math.random() * 2.8,
      life: Math.random(),
      maxLife: 1,
      color: Math.random() > 0.35 ? '#fbbf24' : '#fb923c',
    }));

    const particles: Particle[] = [];
    const floats: FloatingText[] = [];
    const slashes: SlashEffect[] = [];
    const projectiles: Projectile[] = [];
    const shockwaves: Shockwave[] = [];
    let banner: BannerOverlay | null = null;

    let hitFlash = 0;
    let redVignette = 0;
    let shieldPulse = 0;
    let healPulse = 0;
    let bossRecoil = 0;
    let bossLunge = 0;
    let shakePower = 0;
    let lightningFlash = 0;

    let rafId = 0;
    let lastTs = performance.now();

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = parent.clientWidth;
      const h = parent.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const spawnBurst = (cx: number, cy: number, count: number, color: string, speed = 260) => {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = speed * (0.28 + Math.random() * 0.85);
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 35,
          size: 2 + Math.random() * 4.5,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.45,
          color,
          glow: true,
        });
      }
    };

    const consumeFx = (fx: GameFxEvent, w: number, h: number) => {
      const bx = w * 0.5;
      const by = h * 0.51;

      switch (fx.type) {
        case 'attack': {
          hitFlash = Math.min(1, hitFlash + 0.55);
          bossRecoil = Math.min(22, bossRecoil + 9);
          shakePower = Math.max(shakePower, 5);
          slashes.push({
            x: bx + (Math.random() - 0.5) * w * 0.14,
            y: by + (Math.random() - 0.5) * h * 0.16,
            angle: -0.9 + Math.random() * 1.8,
            life: 0,
            maxLife: 0.28,
            color: fx.color || '#fbbf24',
            length: Math.min(w, h) * 0.34,
          });
          spawnBurst(bx + (Math.random() - 0.5) * 60, by + (Math.random() - 0.5) * 50, 14, '#fef08a', 240);
          floats.push({
            x: bx + (Math.random() - 0.5) * 140,
            y: by - 45 + (Math.random() - 0.5) * 50,
            vy: -78,
            text: `-${fx.value ?? 0}`,
            sub: fx.username,
            color: '#fef3c7',
            life: 0,
            maxLife: 1.05,
            scale: 1,
          });
          break;
        }
        case 'fire': {
          const fromLeft = Math.random() > 0.5;
          projectiles.push({
            x: fromLeft ? w * 0.1 : w * 0.9,
            y: h * 0.88,
            tx: bx + (Math.random() - 0.5) * 50,
            ty: by + (Math.random() - 0.5) * 40,
            speed: 980,
            size: 16,
            color: '#ef4444',
            kind: 'fire',
            life: 0,
          });
          hitFlash = Math.min(1, hitFlash + 0.85);
          bossRecoil = Math.min(28, bossRecoil + 14);
          shakePower = Math.max(shakePower, 10);
          shockwaves.push({
            x: bx,
            y: by,
            radius: 14,
            maxRadius: Math.min(w, h) * 0.26,
            life: 0,
            maxLife: 0.42,
            color: '#fb923c',
            lineWidth: 5,
          });
          spawnBurst(bx, by, 26, '#f97316', 340);
          floats.push({
            x: bx + (Math.random() - 0.5) * 130,
            y: by - 75,
            vy: -88,
            text: `-${fx.value ?? 0} CRIT`,
            sub: fx.username,
            color: '#fca5a5',
            life: 0,
            maxLife: 1.25,
            scale: 1.25,
          });
          break;
        }
        case 'shield': {
          shieldPulse = 1;
          spawnBurst(w * 0.5, h * 0.82, 18, '#38bdf8', 190);
          floats.push({
            x: w * 0.5 + (Math.random() - 0.5) * 180,
            y: h * 0.72,
            vy: -55,
            text: `+${fx.value ?? 0} BOUCLIER`,
            sub: fx.username,
            color: '#7dd3fc',
            life: 0,
            maxLife: 1.15,
            scale: 0.92,
          });
          break;
        }
        case 'heal': {
          healPulse = 1;
          for (let i = 0; i < 20; i++) {
            particles.push({
              x: w * (0.25 + Math.random() * 0.5),
              y: h * 0.92,
              vx: (Math.random() - 0.5) * 40,
              vy: -(90 + Math.random() * 140),
              size: 3 + Math.random() * 4,
              life: 0,
              maxLife: 0.8 + Math.random() * 0.4,
              color: '#34d399',
              glow: true,
            });
          }
          floats.push({
            x: w * 0.5 + (Math.random() - 0.5) * 180,
            y: h * 0.68,
            vy: -55,
            text: `+${fx.value ?? 0} PV`,
            sub: fx.username,
            color: '#6ee7b7',
            life: 0,
            maxLife: 1.15,
            scale: 0.95,
          });
          break;
        }
        case 'go': {
          hitFlash = 0.85;
          bossRecoil = 18;
          shakePower = Math.max(shakePower, 9);
          for (let i = 0; i < 4; i++) {
            slashes.push({
              x: bx + (Math.random() - 0.5) * 150,
              y: by + (Math.random() - 0.5) * 110,
              angle: -1.1 + i * 0.72,
              life: 0,
              maxLife: 0.34,
              color: '#f59e0b',
              length: Math.min(w, h) * 0.42,
            });
          }
          shockwaves.push({
            x: bx,
            y: by,
            radius: 18,
            maxRadius: Math.min(w, h) * 0.34,
            life: 0,
            maxLife: 0.48,
            color: '#fbbf24',
            lineWidth: 6,
          });
          spawnBurst(bx, by, 30, '#fde047', 370);
          floats.push({
            x: bx,
            y: by - 90,
            vy: -92,
            text: `RAID -${fx.value ?? 0}`,
            sub: fx.username,
            color: '#fde68a',
            life: 0,
            maxLife: 1.3,
            scale: 1.2,
          });
          break;
        }
        case 'gift': {
          const isLarge = fx.tier === 'large';
          const isMedium = fx.tier === 'medium';
          hitFlash = 1;
          bossRecoil = isLarge ? 30 : isMedium ? 22 : 14;
          shakePower = Math.max(shakePower, isLarge ? 20 : isMedium ? 12 : 6);
          if (isLarge) lightningFlash = 1;

          const meteors = isLarge ? 6 : isMedium ? 3 : 1;
          for (let i = 0; i < meteors; i++) {
            projectiles.push({
              x: bx + (i - meteors / 2) * 110 + (Math.random() - 0.5) * 40,
              y: -30 - i * 45,
              tx: bx + (Math.random() - 0.5) * 120,
              ty: by + (Math.random() - 0.5) * 70,
              speed: isLarge ? 920 : 760,
              size: isLarge ? 24 : isMedium ? 18 : 12,
              color: isLarge ? '#fbbf24' : isMedium ? '#fb923c' : '#fde047',
              kind: 'meteor',
              life: 0,
            });
          }

          shockwaves.push({
            x: bx,
            y: by,
            radius: 22,
            maxRadius: Math.min(w, h) * (isLarge ? 0.56 : isMedium ? 0.4 : 0.28),
            life: 0,
            maxLife: isLarge ? 0.72 : 0.48,
            color: isLarge ? '#f59e0b' : '#fde047',
            lineWidth: isLarge ? 8 : 5,
          });

          spawnBurst(bx, by, isLarge ? 68 : isMedium ? 40 : 22, isLarge ? '#fbbf24' : '#fb923c', isLarge ? 520 : 350);

          if (isLarge || isMedium) {
            banner = {
              title: `${fx.username} · ${fx.label ?? 'Cadeau'}`,
              subtitle: `Frappe spéciale : -${fx.value ?? 0} PV`,
              color: isLarge ? '#f59e0b' : '#fb923c',
              life: 0,
              maxLife: isLarge ? 3.2 : 2.3,
            };
          }

          floats.push({
            x: bx,
            y: by - 105,
            vy: -76,
            text: `-${fx.value ?? 0}`,
            sub: `${fx.username} · ${fx.label ?? ''}`,
            color: '#fde047',
            life: 0,
            maxLife: 1.55,
            scale: isLarge ? 1.55 : isMedium ? 1.3 : 1.1,
          });
          break;
        }
        case 'boss_attack': {
          bossLunge = 1;
          redVignette = 0.85;
          shakePower = Math.max(shakePower, 15);
          shockwaves.push({
            x: bx,
            y: by,
            radius: 24,
            maxRadius: Math.max(w, h) * 0.55,
            life: 0,
            maxLife: 0.55,
            color: '#ef4444',
            lineWidth: 10,
          });
          floats.push({
            x: w * 0.5,
            y: h * 0.72,
            vy: -52,
            text: fx.label || 'ATTAQUE DU BOSS',
            color: '#fca5a5',
            life: 0,
            maxLife: 1.45,
            scale: 1.25,
          });
          break;
        }
        case 'burst': {
          lightningFlash = 0.85;
          hitFlash = 1;
          shakePower = Math.max(shakePower, 18);
          shockwaves.push({
            x: bx,
            y: by,
            radius: 20,
            maxRadius: Math.max(w, h) * 0.65,
            life: 0,
            maxLife: 0.75,
            color: '#f59e0b',
            lineWidth: 10,
          });
          spawnBurst(bx, by, 72, '#fbbf24', 520);
          banner = {
            title: 'Fureur collective déclenchée',
            subtitle: `Dégâts ×1.5 pendant 14s · -${fx.value ?? 0} PV`,
            color: '#f59e0b',
            life: 0,
            maxLife: 3.1,
          };
          break;
        }
        case 'like_batch': {
          for (let i = 0; i < 8; i++) {
            particles.push({
              x: w * (0.2 + Math.random() * 0.6),
              y: h * 0.94,
              vx: (bx - w * 0.5) * 0.3 + (Math.random() - 0.5) * 65,
              vy: -(110 + Math.random() * 90),
              size: 2.5 + Math.random() * 3.5,
              life: 0,
              maxLife: 0.9,
              color: '#fb7185',
              glow: true,
            });
          }
          break;
        }
        case 'share': {
          shockwaves.push({
            x: bx,
            y: h * 0.86,
            radius: 20,
            maxRadius: w * 0.5,
            life: 0,
            maxLife: 0.65,
            color: '#fbbf24',
            lineWidth: 4,
          });
          banner = {
            title: `${fx.username} partage le live`,
            subtitle: 'Bonus collectif : dégâts ×1.25 (10s)',
            color: '#fbbf24',
            life: 0,
            maxLife: 2.3,
          };
          break;
        }
        case 'victory': {
          lightningFlash = 1;
          shakePower = 18;
          spawnBurst(bx, by, 85, '#f59e0b', 500);
          break;
        }
        case 'defeat': {
          redVignette = 1;
          shakePower = 12;
          break;
        }
        default:
          break;
      }
    };

    const render = (ts: number) => {
      resize();
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      const t = ts / 1000;
      const snap = snapshotRef.current;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;

      // Drain FX queue
      while (fxQueueRef.current.length > 0) {
        const nextFx = fxQueueRef.current.shift();
        if (nextFx) consumeFx(nextFx, w, h);
      }

      // Decay dynamic states
      hitFlash = Math.max(0, hitFlash - dt * 3.8);
      redVignette = Math.max(0, redVignette - dt * 2.1);
      shieldPulse = Math.max(0, shieldPulse - dt * 1.9);
      healPulse = Math.max(0, healPulse - dt * 1.9);
      bossRecoil = Math.max(0, bossRecoil - dt * 45);
      bossLunge = Math.max(0, bossLunge - dt * 2.9);
      shakePower = Math.max(0, shakePower - dt * 28);
      lightningFlash = Math.max(0, lightningFlash - dt * 3.2);

      ctx.save();
      if (shakePower > 0.2) {
        const ox = (Math.random() - 0.5) * shakePower * 1.4;
        const oy = (Math.random() - 0.5) * shakePower * 1.1;
        ctx.translate(ox, oy);
      }

      // 1. Arena background (cover fit)
      ctx.fillStyle = '#080b12';
      ctx.fillRect(0, 0, w, h);
      const bg = bgImgRef.current;
      if (bg && bg.complete && bg.naturalWidth > 0) {
        const imgRatio = bg.naturalWidth / bg.naturalHeight;
        const canvasRatio = w / h;
        let dw = w;
        let dh = h;
        let dx = 0;
        let dy = 0;
        if (canvasRatio > imgRatio) {
          dh = w / imgRatio;
          dy = (h - dh) * 0.5;
        } else {
          dw = h * imgRatio;
          dx = (w - dw) * 0.5;
        }
        ctx.drawImage(bg, dx, dy, dw, dh);
      }

      // Darken subtly for crisp foreground contrast
      const scrim = ctx.createRadialGradient(w * 0.5, h * 0.45, Math.min(w, h) * 0.12, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
      scrim.addColorStop(0, 'rgba(8, 11, 18, 0.16)');
      scrim.addColorStop(1, 'rgba(5, 7, 13, 0.74)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, w, h);

      // Floor rune ring underneath the boss
      const bx = w * 0.5 + (bossRecoil > 0 ? Math.sin(t * 70) * bossRecoil * 0.35 : 0);
      const baseBossY = h * 0.51;
      const hoverY = Math.sin(t * 2.15) * (h * 0.014);
      const by = baseBossY + hoverY - bossRecoil * 0.35 + bossLunge * 22;

      ctx.save();
      ctx.translate(w * 0.5, h * 0.8);
      ctx.scale(1, 0.25);
      const runeRadius = Math.min(w, h) * 0.32;
      const auraGrad = ctx.createRadialGradient(0, 0, runeRadius * 0.1, 0, 0, runeRadius * 1.1);
      auraGrad.addColorStop(0, snap.boss.isEnraged ? 'rgba(239, 68, 68, 0.52)' : snap.boss.auraColor);
      auraGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(0, 0, runeRadius * 1.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = snap.boss.telegraphing
        ? 'rgba(239, 68, 68, 0.78)'
        : snap.collectiveBuffActive
          ? 'rgba(251, 191, 36, 0.72)'
          : 'rgba(245, 158, 11, 0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, runeRadius * 0.82, 0, Math.PI * 2);
      ctx.stroke();

      // Telegraph attack charge arc
      if (snap.phase === 'PLAYING' && snap.boss.attackProgress > 0.02) {
        ctx.strokeStyle = snap.boss.telegraphing ? '#ef4444' : 'rgba(245, 158, 11, 0.6)';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(
          0,
          0,
          runeRadius * 0.94,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * snap.boss.attackProgress,
        );
        ctx.stroke();
      }
      ctx.restore();

      // Ambient drifting embers
      for (const e of embers) {
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        if (e.y < -0.05) {
          e.y = 1.04;
          e.x = Math.random();
        }
        if (e.x < -0.05) e.x = 1.05;
        if (e.x > 1.05) e.x = -0.05;
        const alpha = Math.max(0, Math.min(0.75, 1 - Math.abs(e.y - 0.5) * 1.4));
        ctx.fillStyle = e.color;
        ctx.globalAlpha = alpha * 0.65;
        ctx.beginPath();
        ctx.arc(e.x * w, e.y * h, e.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 2. Boss sprite
      const sprite = bossSpriteMapRef.current.get(snap.boss.imageUrl);
      const breathScale = 1 + Math.sin(t * 2.15) * 0.018 + bossLunge * 0.14;
      const bossSize = Math.min(w * 0.56, h * 0.78) * breathScale;

      if (sprite) {
        ctx.save();
        ctx.translate(bx, by);
        if (snap.phase === 'VICTORY') {
          ctx.globalAlpha = 0.22;
          ctx.filter = 'grayscale(1) brightness(0.6)';
        } else if (snap.boss.telegraphing) {
          ctx.shadowColor = '#ef4444';
          ctx.shadowBlur = 46;
        } else if (snap.boss.isEnraged) {
          ctx.shadowColor = snap.boss.secondaryColor;
          ctx.shadowBlur = 32;
        } else {
          ctx.shadowColor = snap.boss.accentColor;
          ctx.shadowBlur = 22;
        }

        const sw = sprite.width;
        const sh = sprite.height;
        const aspect = sw / Math.max(1, sh);
        const drawW = aspect >= 1 ? bossSize : bossSize * aspect;
        const drawH = aspect >= 1 ? bossSize / aspect : bossSize;
        ctx.drawImage(sprite, -drawW / 2, -drawH / 2, drawW, drawH);

        // Hit flash overlay
        if (hitFlash > 0.03) {
          ctx.globalCompositeOperation = 'source-atop';
          ctx.fillStyle = `rgba(255, 244, 214, ${hitFlash * 0.65})`;
          ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);
          ctx.globalCompositeOperation = 'source-over';
        }
        ctx.restore();
      }

      // 3. Shield & Heal foreground auras
      if (shieldPulse > 0.02) {
        ctx.save();
        const sg = ctx.createRadialGradient(w * 0.5, h * 0.96, w * 0.05, w * 0.5, h * 0.96, w * 0.48);
        sg.addColorStop(0, `rgba(56, 189, 248, ${shieldPulse * 0.35})`);
        sg.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = sg;
        ctx.fillRect(0, h * 0.45, w, h * 0.55);

        ctx.strokeStyle = `rgba(125, 211, 252, ${shieldPulse * 0.85})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 1.15, Math.min(w, h) * 0.58, Math.PI * 1.18, Math.PI * 1.82);
        ctx.stroke();
        ctx.restore();
      }

      if (healPulse > 0.02) {
        ctx.save();
        const hg = ctx.createLinearGradient(0, h, 0, h * 0.45);
        hg.addColorStop(0, `rgba(16, 185, 129, ${healPulse * 0.32})`);
        hg.addColorStop(1, 'rgba(16, 185, 129, 0)');
        ctx.fillStyle = hg;
        ctx.fillRect(0, h * 0.45, w, h * 0.55);
        ctx.restore();
      }

      // 4. Projectiles
      for (let i = projectiles.length - 1; i >= 0; i--) {
        const p = projectiles[i];
        const dx = p.tx - p.x;
        const dy = p.ty - p.y;
        const dist = Math.hypot(dx, dy);
        const step = p.speed * dt;
        if (dist <= step + 8) {
          spawnBurst(p.tx, p.ty, p.kind === 'meteor' ? 18 : 12, p.color, 260);
          projectiles.splice(i, 1);
          continue;
        }
        p.x += (dx / dist) * step;
        p.y += (dy / dist) * step;

        ctx.save();
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 24;
        ctx.fillStyle = '#fff7ed';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.globalAlpha = 0.55;
        ctx.fill();
        ctx.restore();
      }

      // 5. Slashes
      for (let i = slashes.length - 1; i >= 0; i--) {
        const s = slashes[i];
        s.life += dt;
        if (s.life >= s.maxLife) {
          slashes.splice(i, 1);
          continue;
        }
        const progress = s.life / s.maxLife;
        const alpha = 1 - progress;
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.angle);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = (1 - progress) * 10 + 1;
        ctx.shadowColor = s.color;
        ctx.shadowBlur = 20;
        ctx.beginPath();
        ctx.moveTo(-s.length * 0.5, 0);
        ctx.quadraticCurveTo(0, -18, s.length * 0.5, 0);
        ctx.stroke();
        ctx.restore();
      }

      // 6. Shockwaves
      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.life += dt;
        if (sw.life >= sw.maxLife) {
          shockwaves.splice(i, 1);
          continue;
        }
        const p = sw.life / sw.maxLife;
        const eased = 1 - Math.pow(1 - p, 3);
        const r = sw.radius + (sw.maxRadius - sw.radius) * eased;
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.85;
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = Math.max(1, sw.lineWidth * (1 - p));
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 7. Sparks & Particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.life += dt;
        if (pt.life >= pt.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 180 * dt;
        const alpha = 1 - pt.life / pt.maxLife;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pt.color;
        if (pt.glow) {
          ctx.shadowColor = pt.color;
          ctx.shadowBlur = 12;
        }
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 8. Floating damage / buff texts
      for (let i = floats.length - 1; i >= 0; i--) {
        const ft = floats[i];
        ft.life += dt;
        if (ft.life >= ft.maxLife) {
          floats.splice(i, 1);
          continue;
        }
        ft.y += ft.vy * dt;
        ft.vy *= 0.94;
        const alpha = Math.max(0, 1 - Math.pow(ft.life / ft.maxLife, 1.8));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.textAlign = 'center';
        const fontSize = Math.round(24 * ft.scale);
        ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(5, 7, 13, 0.9)';
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        if (ft.sub) {
          ctx.font = '600 12px "Outfit", sans-serif';
          ctx.lineWidth = 3;
          ctx.strokeText(ft.sub, ft.x, ft.y + 16);
          ctx.fillStyle = '#e2e8f0';
          ctx.fillText(ft.sub, ft.x, ft.y + 16);
        }
        ctx.restore();
      }

      // 9. Special Event Banner (gifts / burst / share)
      if (banner) {
        banner.life += dt;
        if (banner.life >= banner.maxLife) {
          banner = null;
        } else {
          const fadeIn = Math.min(1, banner.life * 5);
          const fadeOut = Math.min(1, (banner.maxLife - banner.life) * 3);
          const a = Math.min(fadeIn, fadeOut);
          ctx.save();
          ctx.globalAlpha = a;
          const bw = Math.min(w * 0.72, 470);
          const bh = 62;
          const rx = (w - bw) / 2;
          const ry = h * 0.14;
          ctx.fillStyle = 'rgba(9, 13, 22, 0.88)';
          ctx.strokeStyle = banner.color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(rx, ry, bw, bh, 12);
          ctx.fill();
          ctx.stroke();

          ctx.textAlign = 'center';
          ctx.font = '700 17px "Cinzel", Georgia, serif';
          ctx.fillStyle = banner.color;
          ctx.fillText(banner.title, w * 0.5, ry + 28);
          ctx.font = '500 12px "Outfit", sans-serif';
          ctx.fillStyle = '#e2e8f0';
          ctx.fillText(banner.subtitle, w * 0.5, ry + 47);
          ctx.restore();
        }
      }

      // 10. Global flash & vignette overlays
      if (lightningFlash > 0.02) {
        ctx.fillStyle = `rgba(255, 248, 220, ${lightningFlash * 0.28})`;
        ctx.fillRect(0, 0, w, h);
      }
      if (redVignette > 0.02) {
        const vg = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.2, w * 0.5, h * 0.5, Math.max(w, h) * 0.65);
        vg.addColorStop(0, 'rgba(239,68,68,0)');
        vg.addColorStop(1, `rgba(239,68,68,${redVignette * 0.48})`);
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, w, h);
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [fxQueueRef]);

  return (
    <canvas
      ref={canvasRef}
      className="block h-full w-full"
      aria-label={`Arène de combat contre ${snapshot.boss.name}`}
    />
  );
}
