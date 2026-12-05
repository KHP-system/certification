// หน้าค้นหาเกียรติบัตรสำหรับนักเรียน (ไม่ต้องใส่ PIN)
import { db } from './db.js';
import * as R from './render.js';
import { buildRows } from './importer.js';
import { exportOne } from './exporter.js';
import { $, esc, toast } from './ui.js';

const box = $('#results');
const norm = s => String(s || '').replace(/\s+/g, '').toLowerCase();
let jobs = null;
const tplCache = new Map();

async function getTpl(id) {
  if (!tplCache.has(id)) tplCache.set(id, db.getTemplate(id).then(async t => t && { tpl: t, bg: await db.getTemplateBg(id) }));
  return tplCache.get(id);
}

async function search(q) {
  const key = norm(q);
  if (key.length < 2) { box.innerHTML = '<p class="hint">พิมพ์ชื่อหรือนามสกุลอย่างน้อย 2 ตัวอักษร</p>'; return; }
  box.innerHTML = '<p class="hint">กำลังค้นหา…</p>';
  try {
    if (!jobs) { await db.init(); jobs = await db.listPublishedJobs(); }
  } catch (e) { box.innerHTML = `<div class="err">เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง</div>`; return; }
  const found = [];
  for (const j of jobs) {
    for (const r of buildRows(j.raw || [], j.mapping || {}, j.edits || {}, j.removed || [])) {
      if (norm(r.__name).includes(key)) found.push({ j, r });
    }
  }
  if (!found.length) {
    box.innerHTML = '<p style="margin:0">ไม่พบชื่อนี้ ลองพิมพ์แค่ชื่อหรือแค่นามสกุล<br><span class="hint">ถ้ายังไม่พบ ติดต่อครูผู้รับผิดชอบงานนั้น</span></p>';
    return;
  }
  box.innerHTML = `<p class="hint" style="margin:0">พบ ${found.length} รายการ</p>` + found.slice(0, 30).map((f, i) => `
    <article class="card stack" style="padding:16px;gap:10px">
      <canvas id="pv${i}" class="pv" width="700" height="495" aria-label="ตัวอย่างเกียรติบัตร"></canvas>
      <div><b style="font-size:18px">${esc(f.r.__name)}</b>
        <div style="color:#3D4654">${esc([f.r.__award, f.r.__comp].filter(Boolean).join(' · '))}</div>
        <div class="hint" style="margin:0">${esc(f.j.event)}</div></div>
      <div style="display:flex;gap:8px"><button class="btn btn-p" style="flex:1" data-i="${i}" data-f="pdf">ดาวน์โหลด PDF</button>
      <button class="btn" style="flex:1" data-i="${i}" data-f="jpg">บันทึกเป็นรูป</button></div>
    </article>`).join('');
  box.onclick = async e => {
    const b = e.target.closest('[data-f]');
    if (!b) return;
    const f = found[+b.dataset.i];
    b.disabled = true;
    try {
      const t = await getTpl(f.j.tplId);
      if (!t) throw new Error('ไม่พบแม่แบบของงานนี้');
      await R.ensureFonts();
      await exportOne(t.tpl, await R.loadAssets(t.bg, f.j), f.j, f.r, b.dataset.f);
    } catch (x) { toast('ดาวน์โหลดไม่สำเร็จ: ' + x.message, 6000); }
    b.disabled = false;
  };
  await R.ensureFonts();
  for (let i = 0; i < Math.min(found.length, 30); i++) {
    const f = found[i];
    const t = await getTpl(f.j.tplId).catch(() => null);
    const cv = $('#pv' + i);
    if (!t || !cv) continue;
    R.renderCanvas(t.tpl, await R.loadAssets(t.bg, f.j), f.j, f.r, 700, { canvas: cv });
  }
}

$('#sf').onsubmit = e => { e.preventDefault(); search($('#q').value); };
