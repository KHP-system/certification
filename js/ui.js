// ตัวช่วยหน้าจอที่ใช้ร่วมกัน

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const ICON = {
  medal: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="9" r="6"/><path d="M8.5 14 7 22l5-3 5 3-1.5-8"/></svg>',
  lock: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  upload: '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#5B6472" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/></svg>',
  down: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 4v12M7 11l5 5 5-5M4 20h16"/></svg>',
  trash: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  warn: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#9A6400" stroke-width="2" stroke-linecap="round" aria-hidden="true" style="flex:none;margin-top:3px"><path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17v.5"/></svg>',
  plus: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>'
};

export function toast(msg, ms = 3200) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

export function confirmBox(title, text, okLabel = 'ตกลง', danger = false) {
  return new Promise(res => {
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="mt">
      <h2 id="mt" style="margin:0;font-size:20px">${esc(title)}</h2>
      <p style="margin:0;color:#3D4654">${esc(text)}</p>
      <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap">
        <button class="btn" data-r="0">ยกเลิก</button>
        <button class="btn ${danger ? 'btn-d' : 'btn-p'}" data-r="1">${esc(okLabel)}</button>
      </div></div>`;
    bg.addEventListener('click', e => {
      const b = e.target.closest('[data-r]');
      if (b || e.target === bg) { bg.remove(); res(b?.dataset.r === '1'); }
    });
    document.body.appendChild(bg);
    bg.querySelector('[data-r="1"]').focus();
  });
}

// ย่อรูปให้ด้านยาวไม่เกิน maxSide แล้วคืนเป็น dataURL
export async function imageFileToDataUrl(file, maxSide, type = 'image/png', q = 0.9) {
  const url = URL.createObjectURL(file);
  try {
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('ไฟล์รูปเปิดไม่ได้')); i.src = url; });
    return canvasFromImage(im, maxSide).toDataURL(type, q);
  } finally { URL.revokeObjectURL(url); }
}
export function canvasFromImage(im, maxSide) {
  const r = Math.min(1, maxSide / Math.max(im.width, im.height));
  const c = document.createElement('canvas');
  c.width = Math.round(im.width * r); c.height = Math.round(im.height * r);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.drawImage(im, 0, 0, c.width, c.height);
  return c;
}

export function progressHTML(names, step, maxStep, actPrefix) {
  const n = names.length;
  const edge = 50 / n;
  const fill = n > 1 ? ((maxStep - 1) / (n - 1)) * (100 - 100 / n) : 0;
  const items = names.map((name, i) => {
    const k = i + 1, cur = k === step, done = !cur && k <= maxStep, locked = !cur && !done;
    const label = locked ? `ขั้นที่ ${k} ${name} (ยังไม่เปิด)` : `ขั้นที่ ${k} ${name}`;
    return `<li><button class="nd ${cur ? 'cur' : done ? 'done' : ''}" ${locked ? 'disabled' : ''} data-act="${actPrefix}" data-step="${k}" aria-label="${esc(label)}" ${cur ? 'aria-current="step"' : ''}>${locked ? ICON.lock : done ? '✓' : k}</button><span class="nl ${cur ? 'cur' : done ? 'done' : ''}">${esc(name)}</span></li>`;
  }).join('');
  return `<section class="prog" aria-label="ความคืบหน้า">
    <div class="prog-head"><div class="prog-t">ขั้นที่ ${step} จาก ${n} · ${esc(names[step - 1])}</div>
    <div class="hint" style="margin:0">ขั้นที่ทำแล้วกดย้อนกลับไปแก้ได้ · ขั้นถัดไปจะเปิดเมื่อทำขั้นนี้เสร็จ</div></div>
    <div class="prog-bar"><div class="prog-track" style="left:${edge}%;right:${edge}%"></div><div class="prog-fill" style="left:${edge}%;width:${fill}%"></div>
    <ol style="grid-template-columns:repeat(${n},minmax(0,1fr))">${items}</ol></div></section>`;
}

export const fmtDate = ts => ts ? new Date(ts).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
