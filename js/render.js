// เครื่องวาดเกียรติบัตรบน canvas — เบราว์เซอร์จัดสระ/วรรณยุกต์ไทยให้ถูกต้องเอง

export const FIELD_LABELS = {
  school: 'ชื่อโรงเรียน', intro: 'ข้อความคงที่', name: 'ชื่อ-สกุล', line: 'ข้อความรางวัล',
  event: 'ชื่องาน', date: 'วันที่ (ถ้ามี)', signer: 'ผู้ลงนาม'
};
export const FONTS = [
  { id: 'Sarabun', label: 'สารบรรณ (Sarabun)' },
  { id: 'Charmonman', label: 'ตัวเขียน (Charmonman)' },
  { id: 'Kanit', label: 'คณิต (Kanit)' }
];
export const INTRO_DEFAULT = 'มอบเกียรติบัตรฉบับนี้ไว้เพื่อแสดงว่า';
export const SAMPLE_LONG_NAME = 'เด็กหญิงกัลยารัตน์ ศรีสุวรรณวงศ์ชัย';
export const LOGO_SLOTS = [[0.12, 0.14], [0.5, 0.13], [0.88, 0.14], [0.12, 0.85], [0.5, 0.88], [0.88, 0.85]];
export const LOGO_SLOT_NAMES = ['บนซ้าย', 'บนกลาง', 'บนขวา', 'ล่างซ้าย', 'ล่างกลาง', 'ล่างขวา'];
export const LOGO_SIZES = { s: 0.09, m: 0.13, l: 0.17 };

const F = (key, y, size, bold, extra = {}) => ({ key, y, size, bold, font: 'Sarabun', color: key === 'name' ? '#1E3A8A' : '#1B2330', visible: true, maxW: 0.78, ...extra });
export const LAYOUTS = [
  { name: 'มาตรฐาน มีตราด้านบน', fields: () => [
    F('school', 0.265, 0.046, true), F('intro', 0.335, 0.03, false, { text: INTRO_DEFAULT }), F('name', 0.415, 0.066, true),
    F('line', 0.505, 0.032, false), F('event', 0.565, 0.032, false), F('date', 0.625, 0.027, false), F('signer', 0.745, 0.026, false)] },
  { name: 'ชื่อใหญ่กลางหน้า', fields: () => [
    F('school', 0.25, 0.044, true), F('intro', 0.315, 0.029, false, { text: INTRO_DEFAULT }), F('name', 0.41, 0.085, true),
    F('line', 0.515, 0.032, false), F('event', 0.575, 0.032, false), F('date', 0.632, 0.027, false), F('signer', 0.75, 0.026, false)] },
  { name: 'เรียบง่าย ไม่มีตรา', fields: () => [
    F('school', 0.17, 0.048, true), F('intro', 0.25, 0.031, false, { text: INTRO_DEFAULT }), F('name', 0.34, 0.07, true),
    F('line', 0.44, 0.033, false), F('event', 0.505, 0.033, false), F('date', 0.57, 0.028, false), F('signer', 0.7, 0.027, false)] }
];

/* ---------- ตัวช่วย ---------- */
const imgCache = new Map();
export function loadImage(src) {
  if (!src) return Promise.resolve(null);
  if (imgCache.has(src)) return imgCache.get(src);
  const p = new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error('โหลดรูปไม่ได้'));
    im.src = src;
  });
  imgCache.set(src, p);
  return p;
}

let fontsReady;
export function ensureFonts() {
  return fontsReady || (fontsReady = Promise.all(
    ['Sarabun', 'Charmonman', 'Kanit'].flatMap(f => ['400', '700'].map(w => document.fonts.load(`${w} 40px ${f}`, 'กขคabc')))
  ).catch(() => {}));
}

const THAI_DIGITS = '๐๑๒๓๔๕๖๗๘๙';
export const thaiDigits = s => String(s).replace(/[0-9]/g, d => THAI_DIGITS[d]);
const MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
export function formatThaiDate(iso, useThai) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const s = `${d} ${MONTHS[m - 1]} พ.ศ. ${y + 543}`;
  return useThai ? thaiDigits(s) : s;
}
// ช่วงวันที่: เดือนเดียวกัน → 1 – 5 ธันวาคม พ.ศ. 2569 · ต่างเดือน → 28 พฤศจิกายน – 2 ธันวาคม พ.ศ. 2569
// ต่างปี → 30 ธันวาคม พ.ศ. 2569 – 2 มกราคม พ.ศ. 2570
export function formatThaiDateRange(a, b, useThai) {
  if (!a) return '';
  if (!b || b === a) return formatThaiDate(a, useThai);
  if (b < a) [a, b] = [b, a];
  const [y1, m1, d1] = a.split('-').map(Number), [y2, m2, d2] = b.split('-').map(Number);
  let s;
  if (y1 === y2 && m1 === m2) s = `${d1} – ${d2} ${MONTHS[m2 - 1]} พ.ศ. ${y2 + 543}`;
  else if (y1 === y2) s = `${d1} ${MONTHS[m1 - 1]} – ${d2} ${MONTHS[m2 - 1]} พ.ศ. ${y2 + 543}`;
  else s = `${d1} ${MONTHS[m1 - 1]} พ.ศ. ${y1 + 543} – ${d2} ${MONTHS[m2 - 1]} พ.ศ. ${y2 + 543}`;
  return useThai ? thaiDigits(s) : s;
}
export function dateText(job) {
  if (!job.hasDate || !job.date) return '';
  const th = job.numFmt !== 'arabic';
  if (job.dateMode === 'range' && job.dateEnd && job.dateEnd !== job.date)
    return 'ระหว่างวันที่ ' + formatThaiDateRange(job.date, job.dateEnd, th);
  return 'ให้ไว้ ณ วันที่ ' + formatThaiDate(job.date, th);
}

const ALIAS = {
  'รางวัล': '__award', 'รายการแข่งขัน': '__comp', 'รายการ': '__comp', 'ชั้น/ห้อง': '__room', 'ห้อง': '__room',
  'ชั้น': '__room', 'ชื่อ-สกุล': '__name', 'ชื่อ': '__name'
};
export function fillLine(line, row) {
  return String(line || '').replace(/\{([^}]+)\}/g, (_, k) => {
    k = k.trim();
    if (!row) return `[${k}]`;
    if (ALIAS[k]) return row[ALIAS[k]] || '';
    if (row.__raw && k in row.__raw) return String(row.__raw[k] ?? '');
    return '';
  }).replace(/\s{2,}/g, ' ').trim();
}

export function textsFor(job, row, sampleName) {
  return {
    school: job.school || '',
    name: row ? row.__name : (sampleName || '[ชื่อ-สกุล]'),
    line: fillLine(job.line, row),
    event: job.event || '',
    date: dateText(job),
    signerName: job.signerName ? `(${job.signerName})` : '',
    signerTitle: job.signerTitle || ''
  };
}

const fontStr = (f, px) => `${f.bold ? 700 : 400} ${px}px ${f.font || 'Sarabun'}, Sarabun, sans-serif`;

// วัดและจัดข้อความให้พอดีกรอบ: mode 'shrink' ย่ออย่างเดียว, 'wrap' ย่อนิดหน่อยแล้วตัดเป็น 2 บรรทัด
function layoutText(ctx, text, f, W, H, mode) {
  const maxW = (f.maxW || 0.78) * W;
  let px = f.size * H;
  ctx.font = fontStr(f, px);
  let lines = [text];
  let w = ctx.measureText(text).width;
  let scale = 1;
  if (w > maxW) {
    if (mode === 'wrap' && w * 0.85 > maxW && text.includes(' ')) {
      const parts = text.split(' ');
      let best = null;
      for (let i = 1; i < parts.length; i++) {
        const a = parts.slice(0, i).join(' '), b = parts.slice(i).join(' ');
        const m = Math.max(ctx.measureText(a).width, ctx.measureText(b).width);
        if (!best || m < best.m) best = { a, b, m };
      }
      lines = [best.a, best.b];
      w = best.m;
      if (w > maxW) scale = maxW / w;
    } else scale = maxW / w;
    scale = Math.max(scale, 0.45);
    px *= scale;
  }
  return { lines, px, scale };
}

export function nameFitScale(ctx, tpl, W, H, name) {
  const f = tpl.fields.find(x => x.key === 'name');
  return f ? layoutText(ctx, name, f, W, H, 'shrink').scale : 1;
}

/* ---------- วาดเกียรติบัตร ---------- */
// assets = { bg: Image, sig: Image|null, logos: [{img, pos, size}] }
export function drawCertificate(ctx, W, H, tpl, assets, job, row, opts = {}) {
  ctx.save();
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  if (assets.bg) ctx.drawImage(assets.bg, 0, 0, W, H);

  for (const lg of assets.logos || []) {
    if (!lg.img) continue;
    const [sx, sy] = LOGO_SLOTS[lg.pos ?? 1];
    const box = (LOGO_SIZES[lg.size] || LOGO_SIZES.m) * H;
    const r = Math.min(box / lg.img.width, box / lg.img.height);
    const w = lg.img.width * r, h = lg.img.height * r;
    ctx.drawImage(lg.img, sx * W - w / 2, sy * H - h / 2, w, h);
  }

  const T = textsFor(job, row, opts.sampleName);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const boxes = [];
  for (const f of tpl.fields) {
    if (!f.visible) continue;
    const cx = W / 2, cy = f.y * H;
    ctx.fillStyle = f.color || '#1B2330';
    let top, bottom;
    if (f.key === 'signer') {
      const px = f.size * H;
      const sigH = 0.08 * H;
      if (assets.sig) {
        const r = Math.min(sigH / assets.sig.height, (0.3 * W) / assets.sig.width);
        const w = assets.sig.width * r, h = assets.sig.height * r;
        ctx.drawImage(assets.sig, cx - w / 2, cy - px * 0.7 - h, w, h);
      }
      const n = layoutText(ctx, T.signerName, f, W, H, 'shrink');
      ctx.font = fontStr(f, n.px);
      if (T.signerName) ctx.fillText(T.signerName, cx, cy);
      const t = layoutText(ctx, T.signerTitle, f, W, H, 'wrap');
      ctx.font = fontStr(f, t.px);
      t.lines.forEach((ln, i) => ctx.fillText(ln, cx, cy + px * 1.35 + i * t.px * 1.3));
      top = cy - px * 0.7 - sigH; bottom = cy + px * 1.35 + t.lines.length * t.px * 1.3;
    } else {
      const text = f.key === 'intro' ? (f.text ?? INTRO_DEFAULT) : T[f.key];
      const L = layoutText(ctx, text || '', f, W, H, f.key === 'name' ? 'shrink' : 'wrap');
      ctx.font = fontStr(f, L.px);
      const lh = L.px * 1.3;
      const y0 = cy - (L.lines.length - 1) * lh / 2;
      if (text) L.lines.forEach((ln, i) => ctx.fillText(ln, cx, y0 + i * lh));
      const half = Math.max(f.size * H * 0.75, (L.lines.length * lh) / 2);
      top = cy - half; bottom = cy + half;
    }
    boxes.push({ key: f.key, x: W * (1 - (f.maxW || 0.78)) / 2, w: W * (f.maxW || 0.78), top, bottom });
  }

  if (opts.guides) {
    ctx.lineWidth = Math.max(1, W / 700);
    ctx.font = `700 ${Math.round(H * 0.022)}px Sarabun, sans-serif`;
    ctx.textAlign = 'left';
    ctx.setLineDash([W / 160, W / 220]);
    ctx.strokeStyle = 'rgba(217,119,87,.55)';
    ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.stroke();
    for (const b of boxes) {
      const on = b.key === opts.selected;
      ctx.fillStyle = on ? 'rgba(30,58,138,.12)' : 'rgba(30,58,138,.04)';
      ctx.fillRect(b.x, b.top, b.w, b.bottom - b.top);
      ctx.setLineDash(on ? [] : [W / 160, W / 220]);
      ctx.strokeStyle = on ? '#1E3A8A' : 'rgba(30,58,138,.55)';
      ctx.lineWidth = on ? Math.max(2, W / 400) : Math.max(1, W / 700);
      ctx.strokeRect(b.x, b.top, b.w, b.bottom - b.top);
      if (on) {
        const tag = FIELD_LABELS[b.key] + '  ↕';
        const tw = ctx.measureText(tag).width + H * 0.02;
        ctx.fillStyle = '#1E3A8A';
        ctx.fillRect(b.x, b.top - H * 0.035, tw, H * 0.035);
        ctx.fillStyle = '#fff';
        ctx.fillText(tag, b.x + H * 0.01, b.top - H * 0.0175);
      }
    }
    ctx.setLineDash([]);
    if (opts.boxesOut) opts.boxesOut.splice(0, opts.boxesOut.length, ...boxes);
  }
  ctx.restore();
}

export async function loadAssets(bgUrl, job) {
  const [bg, sig, ...logoImgs] = await Promise.all([
    loadImage(bgUrl), loadImage(job.signature), ...(job.logos || []).map(l => loadImage(l.img).catch(() => null))
  ]);
  return { bg, sig, logos: (job.logos || []).map((l, i) => ({ ...l, img: logoImgs[i] })) };
}

export function pixelSize(tpl, dpi) {
  const long = Math.round(297 / 25.4 * dpi), short = Math.round(210 / 25.4 * dpi);
  return tpl.orient === 'portrait' ? [short, long] : [long, short];
}

export function renderCanvas(tpl, assets, job, row, width, opts) {
  const ratio = tpl.orient === 'portrait' ? 297 / 210 : 210 / 297;
  const W = Math.round(width), H = Math.round(width * ratio);
  const c = opts?.canvas || document.createElement('canvas');
  c.width = W; c.height = H;
  drawCertificate(c.getContext('2d'), W, H, tpl, assets, job, row, opts);
  return c;
}
