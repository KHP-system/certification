// หน้าค้นหาเกียรติบัตรสำหรับนักเรียน (ไม่ต้องเข้าสู่ระบบ)
import { db, personKey, evalRequired, evalMaxOf, scaleOf } from './db.js';
import * as R from './render.js';
import { buildRows } from './importer.js';
import { exportOne } from './exporter.js';
import { $, esc, toast } from './ui.js';

const box = $('#results');
const norm = s => String(s || '').replace(/\s+/g, '').toLowerCase();
const DONE_KEY = 'khp-eval-done';
let jobs = null;
let found = [];
const tplCache = new Map();

const doneLocal = () => { try { return new Set(JSON.parse(localStorage.getItem(DONE_KEY) || '[]')); } catch (e) { return new Set(); } };
const markLocal = id => { try { const s = doneLocal(); s.add(id); localStorage.setItem(DONE_KEY, JSON.stringify([...s])); } catch (e) { /* ข้าม */ } };

async function getTpl(id) {
  if (!tplCache.has(id)) tplCache.set(id, db.getTemplate(id).then(async t => t && { tpl: t, bg: await db.getTemplateBg(id) }));
  return tplCache.get(id);
}

const LOCK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';

function actionsHTML(f, i) {
  if (f.locked) {
    const n = (f.j.evalQs || []).length;
    return `<div class="stack" style="gap:10px">
      <div class="warn" style="align-items:center">${LOCK}<span>ทำแบบประเมิน ${n} ข้อก่อน แล้วจึงดาวน์โหลดได้ · ทำครั้งเดียว</span></div>
      <button class="btn btn-p" data-act="open" data-i="${i}">ทำแบบประเมิน</button></div>`;
  }
  return `<div style="display:flex;gap:8px"><button class="btn btn-p" style="flex:1" data-i="${i}" data-f="pdf">ดาวน์โหลด PDF</button>
    <button class="btn" style="flex:1" data-i="${i}" data-f="jpg">บันทึกเป็นรูป</button></div>`;
}

function formHTML(f, i) {
  const qs = f.j.evalQs || [];
  const sc = scaleOf(evalMaxOf(f.j));
  const n = sc.length;
  let no = 0;
  const head = `<div class="lk-head" style="--n:${n}" aria-hidden="true"><span class="lk-q">รายการประเมิน</span>${sc.map(s => `<span><b>${s.v}</b>${s.label ? `<small>${s.label}</small>` : ''}</span>`).join('')}</div>`;
  const rateRow = (q, k) => `<div class="lk-row" role="radiogroup" aria-labelledby="lq${i}_${k}" style="--n:${n}"><div class="lk-q" id="lq${i}_${k}">${++no}. ${esc(q.text)}${q.req ? ' <span class="req">*</span>' : ''}</div>
      ${sc.map(s => `<label class="lk-cell" title="${s.v} ${s.label}"><input type="radio" name="q${k}" value="${s.v}" aria-label="${s.v} คะแนน ${s.label}"><span>${s.v}</span></label>`).join('')}</div>`;
  const textRow = (q, k) => `<div class="lk-textq"><label class="lbl" for="a${i}_${k}">${++no}. ${esc(q.text)}${q.req ? ' <span class="req">*</span>' : ' <span class="hint">(ไม่บังคับ)</span>'}</label>
      <textarea id="a${i}_${k}" class="inp" name="q${k}" rows="3" maxlength="1000"></textarea></div>`;
  return `<form class="stack" data-form="${i}" style="gap:12px;padding:14px;background:#F7F9FC;border-radius:10px">
    <div><b style="font-size:17px">แบบประเมิน: ${esc(f.j.event)}</b><p class="hint" style="margin:2px 0 0">จิ้มช่องคะแนนที่ตรงกับความคิดเห็นในแต่ละข้อ (${n} ระดับ)</p></div>
    <div class="lk">${head}${qs.map((q, k) => q.type === 'text' ? '' : rateRow(q, k)).join('')}</div>
    ${qs.map((q, k) => q.type === 'text' ? textRow(q, k) : '').join('')}
    <div data-msg></div>
    <button class="btn btn-p" style="min-height:52px">ส่งแบบประเมิน</button>
    <button type="button" class="btn" data-act="close" data-i="${i}">ยกเลิก</button>
  </form>`;
}

function setActions(i, html) { const el = $('#act' + i); if (el) el.innerHTML = html; }

async function search(q) {
  const key = norm(q);
  if (key.length < 2) { box.innerHTML = '<p class="hint">พิมพ์ชื่อหรือนามสกุลอย่างน้อย 2 ตัวอักษร</p>'; return; }
  box.innerHTML = '<p class="hint">กำลังค้นหา…</p>';
  try {
    if (!jobs) { await db.init(); jobs = await db.listPublishedJobs(); }
  } catch (e) { box.innerHTML = `<div class="err">เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง</div>`; return; }
  found = [];
  for (const j of jobs) {
    for (const r of buildRows(j.raw || [], j.mapping || {}, j.edits || {}, j.removed || [])) {
      if (norm(r.__name).includes(key)) found.push({ j, r });
    }
  }
  if (!found.length) {
    box.innerHTML = '<p style="margin:0">ไม่พบชื่อนี้ ลองพิมพ์แค่ชื่อหรือแค่นามสกุล<br><span class="hint">ถ้ายังไม่พบ ติดต่อครูผู้รับผิดชอบงานนั้น</span></p>';
    return;
  }
  found = found.slice(0, 30);
  // ตรวจว่าต้องทำแบบประเมินก่อนไหม
  const local = doneLocal();
  await Promise.all(found.map(async f => {
    if (!evalRequired(f.j)) { f.locked = false; return; }
    f.pkey = await personKey(f.r.__name);
    f.evalId = `${f.j.id}__${f.pkey}`;
    f.locked = !(local.has(f.evalId) || await db.evalIsDone(f.j.id, f.pkey));
    if (!f.locked) markLocal(f.evalId);
  }));

  box.innerHTML = `<p class="hint" style="margin:0">พบ ${found.length} รายการ</p>` + found.map((f, i) => `
    <article class="card stack" style="padding:16px;gap:10px">
      <canvas id="pv${i}" class="pv" width="700" height="495" aria-label="ตัวอย่างเกียรติบัตร"></canvas>
      <div><b style="font-size:18px">${esc(f.r.__name)}</b>
        <div style="color:#3D4654">${esc([f.r.__award, f.r.__comp].filter(Boolean).join(' · '))}</div>
        <div class="hint" style="margin:0">${esc(f.j.event)}</div></div>
      <div id="act${i}">${actionsHTML(f, i)}</div>
    </article>`).join('');

  box.onclick = async e => {
    const a = e.target.closest('[data-act]');
    if (a) {
      const i = +a.dataset.i;
      if (a.dataset.act === 'open') { setActions(i, formHTML(found[i], i)); $(`[data-form="${i}"]`).scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      if (a.dataset.act === 'close') setActions(i, actionsHTML(found[i], i));
      return;
    }
    const b = e.target.closest('[data-f]');
    if (!b) return;
    const f = found[+b.dataset.i];
    if (f.locked) return;
    b.disabled = true;
    try {
      const t = await getTpl(f.j.tplId);
      if (!t) throw new Error('ไม่พบแม่แบบของงานนี้');
      await R.ensureFonts();
      await exportOne(t.tpl, await R.loadAssets(t.bg, f.j), f.j, f.r, b.dataset.f);
    } catch (x) { toast('ดาวน์โหลดไม่สำเร็จ: ' + x.message, 6000); }
    b.disabled = false;
  };

  box.onsubmit = async e => {
    e.preventDefault();
    const form = e.target.closest('[data-form]');
    if (!form) return;
    const i = +form.dataset.form;
    const f = found[i];
    const qs = f.j.evalQs || [];
    const fd = new FormData(form);
    const answers = qs.map((q, k) => {
      const v = fd.get('q' + k);
      return q.type === 'text' ? String(v || '').trim().slice(0, 1000) : (v ? +v : 0);
    });
    const miss = qs.map((q, k) => q.req && !answers[k] ? k + 1 : 0).filter(Boolean);
    const msg = form.querySelector('[data-msg]');
    if (miss.length) { msg.innerHTML = `<div class="err">ยังไม่ได้ตอบข้อ ${miss.join(', ')}</div>`; return; }
    const btn = form.querySelector('button:not([type])');
    btn.disabled = true; btn.textContent = 'กำลังส่ง…';
    try {
      await db.submitEval(f.j, f.pkey, { name: f.r.__name, room: f.r.__room || '', answers });
    } catch (x) {
      // ส่งซ้ำ (เคยทำแล้ว) กฎจะไม่ให้เขียนทับ ถือว่าทำแล้ว
      if (!(await db.evalIsDone(f.j.id, f.pkey))) {
        msg.innerHTML = '<div class="err">ส่งไม่สำเร็จ ลองใหม่อีกครั้ง</div>';
        btn.disabled = false; btn.textContent = 'ส่งแบบประเมิน';
        return;
      }
    }
    markLocal(f.evalId);
    found.forEach((g, k) => { if (g.evalId === f.evalId) { g.locked = false; setActions(k, actionsHTML(g, k)); } });
    setActions(i, `<div class="memo" style="margin-bottom:10px">✓ ส่งแล้ว ขอบคุณ! ดาวน์โหลดได้เลย</div>${actionsHTML(f, i)}`);
  };

  await R.ensureFonts();
  for (let i = 0; i < found.length; i++) {
    const f = found[i];
    const t = await getTpl(f.j.tplId).catch(() => null);
    const cv = $('#pv' + i);
    if (!t || !cv) continue;
    R.renderCanvas(t.tpl, await R.loadAssets(t.bg, f.j), f.j, f.r, 700, { canvas: cv });
  }
}

$('#sf').onsubmit = e => { e.preventDefault(); search($('#q').value); };
