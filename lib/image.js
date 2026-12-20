const MAX_TILE_WIDTH = 1280;

export function planTiles(W, H) {
  const tileH = Math.max(800, Math.round(W * 1.6));
  if (H <= tileH * 1.15) return [{ y0: 0, h: H }];
  const overlap = Math.round(tileH * 0.3);
  const tiles = [];
  for (let y0 = 0; ; y0 += tileH - overlap) {
    const h = Math.min(tileH, H - y0);
    tiles.push({ y0, h });
    if (y0 + h >= H) break;
  }
  return tiles;
}

async function blobToBase64(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function renderTile(bitmap, tile) {
  const W = bitmap.width;
  const scale = Math.min(1, MAX_TILE_WIDTH / W);
  const cw = Math.round(W * scale), ch = Math.round(tile.h * scale);
  const canvas = new OffscreenCanvas(cw, ch);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, cw, ch);
  ctx.drawImage(bitmap, 0, tile.y0, W, tile.h, 0, 0, cw, ch);
  const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.85 });
  return { b64: await blobToBase64(blob), pixels: ctx.getImageData(0, 0, cw, ch), scale };
}

const hex = (r, g, b) => "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

export function sampleColors(pixels, x, y, w, h) {
  const { data, width, height } = pixels;
  const x0 = Math.max(0, Math.floor(x)), y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(width, Math.ceil(x + w)), y1 = Math.min(height, Math.ceil(y + h));
  const bins = new Map();
  const step = Math.max(1, Math.floor(Math.sqrt(((x1 - x0) * (y1 - y0)) / 4000)));
  for (let yy = y0; yy < y1; yy += step) {
    for (let xx = x0; xx < x1; xx += step) {
      const i = (yy * width + xx) * 4;
      const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
      const b = bins.get(key) || [0, 0, 0, 0];
      b[0] += data[i]; b[1] += data[i + 1]; b[2] += data[i + 2]; b[3]++;
      bins.set(key, b);
    }
  }
  let best = null;
  for (const b of bins.values()) if (!best || b[3] > best[3]) best = b;
  if (!best) return { bg: "#ffffff", fg: "#000000" };
  const [r, g, bl] = [best[0] / best[3], best[1] / best[3], best[2] / best[3]];
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  return { bg: hex(r, g, bl), fg: lum > 140 ? "#111111" : "#f5f5f5" };
}

const overlapOfSmaller = (a, b) => {
  const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return (ix * iy) / (Math.min(a.w * a.h, b.w * b.h) || 1);
};

export async function finishMasks(regions, pixels) {
  for (const r of regions) {
    if (!r._maskJob) continue;
    try { r.mask = await coverMask(pixels, r._maskJob.rect, r._maskJob.core, r.bg); } catch { r.mask = null; }
    delete r._maskJob;
    if (!r.mask) delete r.cover;
  }
  return regions;
}

export function regionsFromTile(json, tile, tileIndex, tileCount, W, pixels, scale) {
  const out = [];
  for (const r of json.regions || []) {
    if (!Array.isArray(r.box_2d) || r.box_2d.length !== 4 || !(Array.isArray(r.sents) || Array.isArray(r.seg))) continue;
    const [ymin, xmin, ymax, xmax] = r.box_2d.map(Number);
    if (tileIndex > 0 && ymin < 40) continue;
    if (tileIndex < tileCount - 1 && ymax > 960) continue;
    const box = {
      x: (xmin / 1000) * W,
      y: tile.y0 + (ymin / 1000) * tile.h,
      w: ((xmax - xmin) / 1000) * W,
      h: ((ymax - ymin) / 1000) * tile.h,
    };
    if (box.w < 4 || box.h < 4) continue;
    const colors = sampleColors(pixels, box.x * scale, (box.y - tile.y0) * scale, box.w * scale, box.h * scale);
    const padX = box.w * 0.25, padY = box.h * 0.4;
    const cover = { x: Math.max(0, box.x - padX), y: Math.max(tile.y0, box.y - padY) };
    cover.w = Math.min(W, box.x + box.w + padX) - cover.x;
    cover.h = Math.min(tile.y0 + tile.h, box.y + box.h + padY) - cover.y;
    const toTile = (b) => ({ x: b.x * scale, y: (b.y - tile.y0) * scale, w: b.w * scale, h: b.h * scale });
    out.push({ ...box, type: r.type || "speech", en: r.en || "", sents: r.sents, seg: r.seg, ...colors, cover, _maskJob: { rect: toTile(cover), core: toTile(box) } });
  }
  return out;
}

export function dedupe(regions) {
  const kept = [];
  for (const r of [...regions].sort((a, b) => b.w * b.h - a.w * a.h)) {
    const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const inside = (k) => { const a = norm(r.en), b = norm(k.en); return a.length >= 4 && b.includes(a); };
    if (!kept.some((k) => overlapOfSmaller(k, r) > 0.45 || (overlapOfSmaller(k, r) > 0.05 && inside(k)))) kept.push(r);
  }
  return kept.sort((a, b) => a.y - b.y || a.x - b.x);
}

function boxPass(src, w, h, r, horizontal, mode) {
  const out = new Uint8Array(w * h);
  const L = horizontal ? w : h, M = horizontal ? h : w;
  for (let m = 0; m < M; m++) {
    let sum = 0;
    const at = (i) => src[horizontal ? m * w + i : i * w + m];
    for (let i = 0; i < Math.min(r, L); i++) sum += at(i);
    for (let i = 0; i < L; i++) {
      if (i + r < L) sum += at(i + r);
      if (i - r - 1 >= 0) sum -= at(i - r - 1);
      out[horizontal ? m * w + i : i * w + m] = mode === "dilate" ? (sum > 0 ? 1 : 0) : (sum === 2 * r + 1 ? 1 : 0);
    }
  }
  return out;
}

const morph = (m, w, h, r, mode) => boxPass(boxPass(m, w, h, r, true, mode), w, h, r, false, mode);

function roundedCore(w, h, cx0, cy0, cx1, cy1) {
  const px = (cx1 - cx0) * 0.12 + 6, py = (cy1 - cy0) * 0.22 + 6;
  const x0 = Math.max(0, cx0 - px), y0 = Math.max(0, cy0 - py), x1 = Math.min(w, cx1 + px), y1 = Math.min(h, cy1 + py);
  const rad = Math.min(x1 - x0, y1 - y0) * 0.4;
  const out = new Uint8Array(w * h);
  for (let y = Math.floor(y0); y < y1; y++) for (let x = Math.floor(x0); x < x1; x++) {
    const dx = Math.max(x0 + rad - x, 0, x - (x1 - rad)), dy = Math.max(y0 + rad - y, 0, y - (y1 - rad));
    if (dx * dx + dy * dy <= rad * rad) out[y * w + x] = 1;
  }
  return out;
}

export async function coverMask(pixels, rect, core, bgHex) {
  const { data, width } = pixels;
  const x0 = Math.max(0, Math.floor(rect.x)), y0 = Math.max(0, Math.floor(rect.y));
  const w = Math.min(width - x0, Math.ceil(rect.w)), h = Math.min(pixels.height - y0, Math.ceil(rect.h));
  if (w < 8 || h < 8) return null;
  const br = parseInt(bgHex.slice(1, 3), 16), bgG = parseInt(bgHex.slice(3, 5), 16), bb = parseInt(bgHex.slice(5, 7), 16);
  const bg = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = ((y0 + y) * width + x0 + x) * 4;
      const d = Math.abs(data[i] - br) + Math.abs(data[i + 1] - bgG) + Math.abs(data[i + 2] - bb);
      bg[y * w + x] = d < 36 ? 1 : 0;
    }
  }
  const r = Math.max(2, Math.min(8, Math.round(core.h * 0.06)));
  let m = morph(morph(bg, w, h, r, "dilate"), w, h, r, "erode");
  const cx0 = Math.max(0, Math.floor(core.x - x0)), cy0 = Math.max(0, Math.floor(core.y - y0));
  const cx1 = Math.min(w, Math.ceil(core.x + core.w - x0)), cy1 = Math.min(h, Math.ceil(core.y + core.h - y0));
  let inCore = 0, coreArea = 0;
  for (let y = cy0; y < cy1; y++) for (let x = cx0; x < cx1; x++) { coreArea++; inCore += m[y * w + x]; }
  if (!coreArea || inCore / coreArea < 0.75) return null;
  const keep = new Uint8Array(w * h);
  const stack = [];
  for (let y = cy0; y < cy1; y++) for (let x = cx0; x < cx1; x++) { const i = y * w + x; if (m[i] && !keep[i]) { keep[i] = 1; stack.push(i); } }
  while (stack.length) {
    const i = stack.pop(), x = i % w, y = (i / w) | 0;
    if (x > 0 && m[i - 1] && !keep[i - 1]) { keep[i - 1] = 1; stack.push(i - 1); }
    if (x < w - 1 && m[i + 1] && !keep[i + 1]) { keep[i + 1] = 1; stack.push(i + 1); }
    if (y > 0 && m[i - w] && !keep[i - w]) { keep[i - w] = 1; stack.push(i - w); }
    if (y < h - 1 && m[i + w] && !keep[i + w]) { keep[i + w] = 1; stack.push(i + w); }
  }
  m = keep;
  let edge = 0, edgeOn = 0;
  const e = Math.min(r + 2, (w >> 2), (h >> 2));
  for (let x = e; x < w - e; x++) { edge += 2; edgeOn += m[e * w + x] + m[(h - 1 - e) * w + x]; }
  for (let y = e; y < h - e; y++) { edge += 2; edgeOn += m[y * w + e] + m[y * w + w - 1 - e]; }
  const leaky = edgeOn / edge > 0.06;
  if (leaky) {
    const rr = roundedCore(w, h, cx0, cy0, cx1, cy1);
    for (let i = 0; i < m.length; i++) m[i] = m[i] && rr[i] ? 1 : 0;
  }
  const outside = new Uint8Array(w * h);
  const st2 = [];
  const seed = (i) => { if (!m[i] && !outside[i]) { outside[i] = 1; st2.push(i); } };
  for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
  while (st2.length) {
    const i = st2.pop(), x = i % w, y = (i / w) | 0;
    if (x > 0) seed(i - 1);
    if (x < w - 1) seed(i + 1);
    if (y > 0) seed(i - w);
    if (y < h - 1) seed(i + w);
  }
  for (let i = 0; i < m.length; i++) if (!m[i] && !outside[i]) m[i] = 1;
  let total = 0;
  for (const v of m) total += v;
  if (total / (w * h) > 0.97) m = roundedCore(w, h, cx0, cy0, cx1, cy1);
  m = morph(m, w, h, 1, "dilate");
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(w, h);
  for (let i = 0; i < m.length; i++) { img.data[i * 4 + 3] = m[i] ? 255 : 0; }
  ctx.putImageData(img, 0, 0);
  const blob = await canvas.convertToBlob({ type: "image/png" });
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return "data:image/png;base64," + btoa(s);
}
