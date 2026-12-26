// Removes outer solid pitch-black backgrounds from generated boss sprites using
// a fast border-seeded BFS flood-fill with soft edge feathering, leaving dark
// interior scales completely solid and opaque on top of the arena backdrop.

const cutoutCache = new Map<string, HTMLCanvasElement>();
const pendingCache = new Map<string, Promise<HTMLCanvasElement>>();

function removeOuterBlack(img: HTMLImageElement): HTMLCanvasElement {
  const maxDim = 640;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
  const h = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.drawImage(img, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;

  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const luminanceAt = (idx: number): number => {
    const p = idx * 4;
    return Math.max(data[p], data[p + 1], data[p + 2]);
  };

  const hardBg = 22;
  const softBg = 46;

  const enqueue = (x: number, y: number) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const idx = y * w + x;
    if (visited[idx]) return;
    if (luminanceAt(idx) <= hardBg) {
      visited[idx] = 1;
      queue[tail++] = idx;
    }
  };

  // Seed along all four borders
  for (let x = 0; x < w; x++) {
    enqueue(x, 0);
    enqueue(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    enqueue(0, y);
    enqueue(w - 1, y);
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    data[idx * 4 + 3] = 0;

    if (x > 0) enqueue(x - 1, y);
    if (x < w - 1) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y < h - 1) enqueue(x, y + 1);
  }

  // Feather 1-2px ring bordering transparent pixels
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (visited[idx]) continue;
      const lum = luminanceAt(idx);
      if (lum > softBg) continue;
      const touchesBg =
        visited[idx - 1] || visited[idx + 1] || visited[idx - w] || visited[idx + w];
      if (touchesBg) {
        const t = Math.max(0, Math.min(1, (lum - hardBg) / (softBg - hardBg)));
        data[idx * 4 + 3] = Math.round(data[idx * 4 + 3] * t);
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

export function loadBossCutout(url: string): Promise<HTMLCanvasElement> {
  const cached = cutoutCache.get(url);
  if (cached) return Promise.resolve(cached);

  const pending = pendingCache.get(url);
  if (pending) return pending;

  const promise = new Promise<HTMLCanvasElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      try {
        const processed = removeOuterBlack(img);
        cutoutCache.set(url, processed);
        pendingCache.delete(url);
        resolve(processed);
      } catch (err) {
        pendingCache.delete(url);
        reject(err);
      }
    };
    img.onerror = (err) => {
      pendingCache.delete(url);
      reject(err);
    };
    img.src = url;
  });

  pendingCache.set(url, promise);
  return promise;
}
