// หน้าสร้างใบลงเวลาเข้าร่วมกิจกรรม (บัญชีลงชื่อนักเรียน)
/* global JSZip */
import { db } from './db.js';
import { $, esc, ICON, toast, confirmBox, fmtDate } from './ui.js';
import { download, safeName } from './exporter.js';
import * as D from './sheetdoc.js';

const KEY = 'khp-signin-draft';
let S = null;          // ใบลงเวลาที่กำลังทำ
let C = null;
let jobs = [];
let saved = [];
let busy = false;
let pvDay = 0;

const fresh = () => ({
  id: null, title: '', days: [], place: 'โรงเรียนคลองหาดพิทยาคม', timeIn: '', timeOut: '', blankTimes: false,
  src: '', jobId: '', fileName: '', names: [], sort: 'file', extra: 0, fmt: 'both'
});
const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ข้าม */ } };

export async function viewSignin(ctx, id) {
  C = ctx;
  ctx.view.innerHTML = '<p class="hint">กำลังโหลด…</p>';
  [jobs, saved] = await Promise.all([db.listJobs().catch(() => []), db.listSignins().catch(() => [])]);
  if (id === 'new') { S = fresh(); save(); return ctx.go('#/signin'); }
  if (id) {
    const s = await db.getSignin(id);
    if (!s) { toast('ไม่พบใบลงเวลานี้'); return ctx.go('#/signin'); }
    S = { ...fresh(), ...s };
    save();
  } else if (!S) {
    try { S = JSON.parse(sessionStorage.getItem(KEY)); } catch (e) { S = null; }
    S = { ...fresh(), ...(S || {}) };
  }
  pvDay = 0;
  draw();
}

function files() {
  const exts = S.fmt === 'both' ? ['docx', 'pdf'] : [S.fmt];
  return S.days.flatMap(d => exts.map(e => ({ iso: d, ext: e, name: `บัญชีลงชื่อ_${safeName(S.title || 'กิจกรรม')}_${D.dateFile(d)}.${e}` })));
}
function why() {
  if (!S.title.trim()) return 'พิมพ์ชื่อกิจกรรมก่อน';
  if (!S.days.length) return 'เพิ่มวันที่อย่างน้อย 1 วัน';
  if (!S.place.trim()) return 'ใส่สถานที่ก่อน';
  if (!S.names.length) return 'นำเข้ารายชื่อนักเรียนก่อน';
  return '';
}

function draw() {
  const fl = files();
  const hasRoom = S.names.some(p => p.room);
  const days = S.days.map((d, i) => `<span class="dchip">${D.dateShort(d)}<button data-act="day-del" data-i="${i}" aria-label="ลบวัน ${D.dateShort(d)}">×</button></span>`).join('');
  const pick = (on, v, t, h) => `<button class="pick" data-act="src" data-v="${v}" aria-pressed="${on}" style="${on ? 'border-color:#1E3A8A;background:#E8EDFA' : ''}"><span style="font-size:17px;font-weight:700">${t}</span><span class="hint" style="margin:0">${h}</span></button>`;
  const fchip = (v, t) => `<button class="chip ${S.fmt === v ? 'on' : ''}" data-act="fmt" data-v="${v}" aria-pressed="${S.fmt === v}">${t}</button>`;
  const w = why();
  C.view.innerHTML = `
  <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:12px">
    <div><h1 style="margin:0;font-size:26px">สร้างใบลงเวลาเข้าร่วมกิจกรรม</h1><p class="hint">บัญชีลงชื่อแบบของโรงเรียน · 1 วัน = 1 ไฟล์ · เลือกหลายวัน ระบบแยกไฟล์ให้เอง</p></div>
    <button class="btn" data-act="new">${ICON.plus}เริ่มใบใหม่</button></div>

  <div class="wz">
  <div class="wz-main">
    <section class="card stack">
      <h2 style="margin:0;font-size:20px">1. ข้อมูลกิจกรรม</h2>
      <div><label class="lbl" for="s-title">หัวเรื่อง <span class="req">*</span></label>
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
          <span style="padding:10px 12px;background:#F3F5F8;border-radius:8px;color:#3D4654">${D.PREFIX}</span>
          <input id="s-title" class="inp" data-bind="title" value="${esc(S.title)}" placeholder="กิจกรรมค่ายดาราศาสตร์" style="flex:1 1 260px;width:auto;min-width:0"></div></div>
      <div><span class="lbl">วันที่จัดกิจกรรม <span class="req">*</span></span>
        <div class="chips" style="align-items:center">${days || '<span class="hint" style="margin:0">ยังไม่ได้เลือกวัน</span>'}</div>
        <div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:12px;align-items:flex-end">
          <div><label class="lbl" for="s-d1" style="font-size:14px">เพิ่มทีละวัน</label>
            <div style="display:flex;gap:8px"><input id="s-d1" type="date" class="inp" style="width:180px"><button class="btn" data-act="day-add">เพิ่ม</button></div></div>
          <div><span class="lbl" style="font-size:14px">หรือเพิ่มเป็นช่วง</span>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><input id="s-r1" type="date" class="inp" style="width:170px" aria-label="วันแรก"><span>ถึง</span><input id="s-r2" type="date" class="inp" style="width:170px" aria-label="วันสุดท้าย"><button class="btn" data-act="day-range">เพิ่มทุกวัน</button></div></div>
        </div>
        <p class="hint">ได้ ${S.days.length} วัน = ${S.days.length} ใบลงชื่อ (รายชื่อเหมือนกัน เปลี่ยนแค่วันที่)</p></div>
      <div><label class="lbl" for="s-place">สถานที่ (ณ) <span class="req">*</span></label>
        <input id="s-place" class="inp" data-bind="place" value="${esc(S.place)}"></div>
      <div class="row">
        <div><label class="lbl" for="s-in">เวลามา</label><input id="s-in" class="inp" data-bind="timeIn" value="${esc(S.timeIn)}" placeholder="เช่น 08.00 น." ${S.blankTimes ? 'disabled' : ''}></div>
        <div><label class="lbl" for="s-out">เวลากลับ</label><input id="s-out" class="inp" data-bind="timeOut" value="${esc(S.timeOut)}" placeholder="เช่น 16.00 น." ${S.blankTimes ? 'disabled' : ''}></div></div>
      <label style="display:flex;align-items:center;gap:10px;min-height:44px"><input type="checkbox" data-bind="blankTimes" ${S.blankTimes ? 'checked' : ''} style="width:20px;height:20px;accent-color:#1E3A8A">เว้นช่องเวลาว่าง ให้นักเรียนเขียนเอง</label>
    </section>

    <section class="card stack">
      <h2 style="margin:0;font-size:20px">2. รายชื่อนักเรียน</h2>
      <div style="display:flex;flex-wrap:wrap;gap:14px">
        ${pick(S.src === 'job', 'job', 'ดึงจากงานเกียรติบัตร', 'ใช้รายชื่อชุดเดียวกับที่ทำเกียรติบัตรไว้')}
        ${pick(S.src === 'file', 'file', 'อัปโหลดไฟล์ใหม่', 'Excel · Word · PDF')}</div>
      ${S.src === 'job' ? `<div><label class="lbl" for="s-job">เลือกงาน</label>
        <select id="s-job" class="inp" data-act-change="job"><option value="">— เลือกงานเกียรติบัตร —</option>
        ${jobs.map(j => `<option value="${j.id}" ${j.id === S.jobId ? 'selected' : ''}>${esc(j.event || '(ไม่มีชื่องาน)')} · ${j.count || 0} คน</option>`).join('')}</select>
        ${jobs.length ? '' : '<p class="hint">ยังไม่มีงานเกียรติบัตรที่บันทึกไว้ ใช้วิธีอัปโหลดไฟล์แทน</p>'}</div>` : ''}
      ${S.src === 'file' ? `<div id="sdrop" class="drop" data-act="pick" role="button" tabindex="0">${ICON.upload}<b>ลากไฟล์มาวาง หรือกดเพื่อเลือกไฟล์</b><span class="hint" style="margin:0">.xlsx .csv .docx .pdf</span></div>
        <input id="sfile" type="file" accept=".xlsx,.xls,.csv,.docx,.pdf" class="hidden">
        <p class="hint" style="margin:0">ไฟล์ Word และ PDF: ระบบอ่านตารางรายชื่อให้ ตรวจในช่องด้านล่างอีกครั้งก่อนสร้าง (PDF ที่เป็นภาพสแกนอ่านไม่ได้)</p>` : ''}
      ${S.names.length ? `<div class="memo"><b>✓ พร้อมใช้ ${S.names.length} คน</b><span>${esc(S.fileName || '')}</span></div>` : ''}
      ${S.src || S.names.length ? `<div><label class="lbl" for="s-names">ตรวจ / แก้รายชื่อ (บรรทัดละ 1 คน)</label>
        <textarea id="s-names" class="inp" rows="8" placeholder="วางรายชื่อได้เลย บรรทัดละ 1 คน">${esc(S.names.map(p => p.name).join('\n'))}</textarea></div>` : ''}
      <div class="row">
        <div><label class="lbl" for="s-sort">เรียงรายชื่อ</label><select id="s-sort" class="inp" data-bind="sort">
          <option value="file" ${S.sort === 'file' ? 'selected' : ''}>ตามลำดับเดิม</option>
          <option value="room" ${S.sort === 'room' ? 'selected' : ''} ${hasRoom ? '' : 'disabled'}>ตามชั้น/ห้อง แล้วตามชื่อ${hasRoom ? '' : ' (ไม่มีข้อมูลห้อง)'}</option>
          <option value="name" ${S.sort === 'name' ? 'selected' : ''}>ตามชื่อ ก–ฮ</option></select></div>
        <div><label class="lbl" for="s-extra">แถวว่างท้ายตาราง</label><select id="s-extra" class="inp" data-bind="extra">
          ${[0, 5, 10, 20].map(n => `<option value="${n}" ${+S.extra === n ? 'selected' : ''}>${n ? n + ' แถว (คนมาเพิ่มเขียนเอง)' : 'ไม่เพิ่ม'}</option>`).join('')}</select></div></div>
    </section>

    <section class="card stack">
      <h2 style="margin:0;font-size:20px">3. ไฟล์ที่ได้</h2>
      <div class="chips">${fchip('both', 'Word + PDF')}${fchip('docx', 'Word (.docx) แก้ต่อได้')}${fchip('pdf', 'PDF พร้อมพิมพ์')}</div>
      ${fl.length ? `<div class="flist">${fl.map(f => `<div><span class="fext" style="${f.ext === 'docx' ? 'background:#E3ECFB;color:#1E3A8A' : 'background:#FDECEA;color:#9F1F14'}">${f.ext.toUpperCase()}</span>${esc(f.name)}</div>`).join('')}</div>` : ''}
      <p class="hint" style="margin:0">${fl.length > 1 ? 'หลายไฟล์รวมมาใน ZIP ไฟล์เดียว · ' : ''}ไฟล์ Word ใช้ฟอนต์ TH SarabunPSK 16 แก้ต่อได้ · ไฟล์ PDF ใช้ฟอนต์สารบรรณ</p>
      <div id="sprog" class="hidden stack" style="gap:6px"><div class="progress"><div id="sbar"></div></div><span id="stxt" class="hint" style="margin:0"></span></div>
      <div style="display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:10px">
        <span class="hint" style="margin:0">${esc(w)}</span>
        <button class="btn" data-act="save" ${w ? 'disabled' : ''}>บันทึกไว้ใช้ครั้งหน้า</button>
        <button class="btn btn-p" data-act="make" ${w || busy ? 'disabled' : ''}>${ICON.down}สร้างใบลงเวลา (${fl.length} ไฟล์)</button></div>
    </section>
  </div>

  <aside class="card wz-aside">
    <h2 style="margin:0;font-size:17px">ตัวอย่างหน้าแรก</h2>
    ${S.days.length > 1 ? `<div class="chips">${S.days.map((d, i) => `<button class="chip ${i === pvDay ? 'on' : ''}" data-act="pv" data-i="${i}" style="min-height:38px;font-size:14px">${D.dateShort(d)}</button>`).join('')}</div>` : ''}
    <div class="sheet-pv"><canvas id="spv" aria-label="ตัวอย่างใบลงเวลา"></canvas></div>
    <p class="hint" style="margin:0" id="spvInfo"></p>
  </aside>
  </div>

  ${saved.length ? `<section class="card stack" style="gap:10px">
    <h2 style="margin:0;font-size:20px">ใบลงเวลาที่บันทึกไว้</h2>
    ${saved.map(s => `<div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;padding:10px 0;border-top:1px solid #EEF1F5">
      <div style="flex:1 1 320px;min-width:0"><b>${esc(D.PREFIX + (s.title || ''))}</b>
        <div class="hint" style="margin:0">${(s.days || []).length} วัน · ${(s.names || []).length} คน · บันทึก ${fmtDate(s.updatedAt)}</div></div>
      <a class="btn btn-s" href="#/signin/${s.id}">เปิด</a>
      <button class="btn btn-s btn-d" data-act="del" data-v="${s.id}" aria-label="ลบใบลงเวลา">${ICON.trash}</button></div>`).join('')}
  </section>` : ''}`;
  bind();
  preview();
}

let pvT = null;
function preview() {
  clearTimeout(pvT);
  pvT = setTimeout(async () => {
    const cv = $('#spv');
    if (!cv) return;
    await document.fonts.load('700 20px Sarabun', 'กข').catch(() => {});
    const iso = S.days[Math.min(pvDay, S.days.length - 1)] || D.isoOf(new Date());
    const demo = S.names.length ? S : { ...S, names: [{ name: '[ชื่อ - สกุล]' }, { name: '[ชื่อ - สกุล]' }, { name: '[ชื่อ - สกุล]' }] };
    const pages = D.paginate(D.tableRows(demo));
    D.drawPage(cv, { ...demo, title: S.title || '[ชื่อกิจกรรม]', place: S.place || '[สถานที่]' }, iso, pages[0], 0, pages.length, 60);
    const info = $('#spvInfo');
    if (info) info.textContent = S.names.length ? `${S.names.length + (+S.extra || 0)} แถว = ${pages.length} หน้าต่อวัน` : 'ชื่อจริงจะขึ้นหลังนำเข้ารายชื่อ';
  }, 120);
}

function setNames(list, label) {
  S.names = list;
  S.fileName = label;
  if (S.sort === 'room' && !list.some(p => p.room)) S.sort = 'file';
  save(); draw();
  toast(`ได้รายชื่อ ${list.length} คน`);
}

async function loadFile(file) {
  try { setNames(await D.namesFromFile(file), file.name); }
  catch (e) { toast(e.message, 7000); }
}

function addDays(list) {
  const set = new Set([...S.days, ...list]);
  S.days = [...set].sort();
  save(); draw();
}

function bind() {
  const v = C.view;
  v.onclick = async e => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const a = b.dataset.act;
    if (a === 'new') {
      if (S.names.length || S.title) { if (!await confirmBox('เริ่มใบลงเวลาใหม่?', 'ข้อมูลที่กรอกไว้ในหน้านี้จะหายไป (ใบที่บันทึกไว้แล้วยังอยู่)', 'เริ่มใหม่')) return; }
      S = fresh(); pvDay = 0; save(); draw(); return;
    }
    if (a === 'day-del') { S.days.splice(+b.dataset.i, 1); pvDay = 0; save(); draw(); return; }
    if (a === 'day-add') { const d = $('#s-d1').value; if (!d) return toast('เลือกวันที่ก่อน'); addDays([d]); return; }
    if (a === 'day-range') {
      const list = D.daysBetween($('#s-r1').value, $('#s-r2').value);
      if (!list.length) return toast('เลือกวันแรกและวันสุดท้ายก่อน');
      addDays(list); return;
    }
    if (a === 'src') { S.src = b.dataset.v; save(); draw(); return; }
    if (a === 'pick') { $('#sfile').click(); return; }
    if (a === 'fmt') { S.fmt = b.dataset.v; save(); draw(); return; }
    if (a === 'pv') { pvDay = +b.dataset.i; draw(); return; }
    if (a === 'save') {
      b.disabled = true;
      try { S.id = await db.saveSignin({ ...S }); save(); saved = await db.listSignins(); toast('บันทึกแล้ว'); draw(); }
      catch (x) { toast('บันทึกไม่สำเร็จ: ' + x.message, 6000); b.disabled = false; }
      return;
    }
    if (a === 'del') {
      const s = saved.find(x => x.id === b.dataset.v);
      if (!await confirmBox('ลบใบลงเวลานี้?', D.PREFIX + (s?.title || ''), 'ลบ', true)) return;
      await db.deleteSignin(b.dataset.v);
      if (S.id === b.dataset.v) S.id = null;
      saved = saved.filter(x => x.id !== b.dataset.v);
      toast('ลบแล้ว'); draw(); return;
    }
    if (a === 'make') return make();
  };
  v.onkeydown = e => { if (e.key === 'Enter' && e.target.id === 'sdrop') $('#sfile').click(); };
  v.oninput = e => {
    const el = e.target;
    if (el.dataset.bind && el.type !== 'checkbox' && el.tagName !== 'SELECT') {
      S[el.dataset.bind] = el.value; save(); preview();
      if (el.dataset.bind === 'title') {   // ชื่อไฟล์เปลี่ยนตาม แต่ไม่วาดใหม่ทั้งหน้าระหว่างพิมพ์
        clearTimeout(v._t); v._t = setTimeout(() => { const pos = el.selectionStart; draw(); const t = $('#s-title'); t.focus(); t.setSelectionRange(pos, pos); }, 700);
      }
    }
  };
  v.onchange = async e => {
    const el = e.target;
    if (el.id === 's-names') {
      const rooms = new Map(S.names.map(p => [p.name.replace(/\s/g, ''), p.room]));
      const seen = new Set();
      S.names = el.value.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(l => l && !seen.has(l.replace(/\s/g, '')) && seen.add(l.replace(/\s/g, '')))
        .map(name => ({ name, room: rooms.get(name.replace(/\s/g, '')) || '' }));
      if (!S.src) S.src = 'file';
      save(); draw(); return;
    }
    if (el.dataset.bind === 'blankTimes') { S.blankTimes = el.checked; save(); draw(); return; }
    if (el.dataset.bind === 'sort' || el.dataset.bind === 'extra') { S[el.dataset.bind] = el.dataset.bind === 'extra' ? +el.value : el.value; save(); draw(); return; }
    if (el.dataset.actChange === 'job') {
      S.jobId = el.value;
      const j = jobs.find(x => x.id === el.value);
      if (!j) { S.names = []; save(); draw(); return; }
      if (!S.title && j.event) S.title = j.event;
      setNames(D.namesFromJob(j), 'จากงาน: ' + (j.event || ''));
      return;
    }
    if (el.id === 'sfile' && el.files[0]) await loadFile(el.files[0]);
  };
  const drop = $('#sdrop');
  if (drop) {
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]); };
  }
}

async function make() {
  if (busy || why()) return;
  busy = true;
  const box = $('#sprog'), bar = $('#sbar'), txt = $('#stxt');
  box.classList.remove('hidden');
  $('[data-act="make"]').disabled = true;
  try {
    await document.fonts.load('400 20px Sarabun', 'กข');
    await document.fonts.load('700 20px Sarabun', 'กข');
    const fl = files();
    const out = [];
    for (let i = 0; i < fl.length; i++) {
      const f = fl[i];
      txt.textContent = `กำลังสร้าง ${f.name}`;
      out.push({ name: f.name, blob: f.ext === 'docx' ? await D.buildDocx(S, f.iso) : D.buildPdf(S, f.iso) });
      bar.style.width = Math.round((i + 1) / fl.length * 100) + '%';
      await new Promise(r => setTimeout(r, 0));
    }
    if (out.length === 1) download(out[0].blob, out[0].name);
    else {
      const z = new JSZip();
      out.forEach(f => z.file(f.name, f.blob));
      download(await z.generateAsync({ type: 'blob' }), `บัญชีลงชื่อ_${safeName(S.title)}.zip`);
    }
    txt.textContent = out.length > 1 ? `ได้ ${out.length} ไฟล์ รวมอยู่ในไฟล์ ZIP` : 'ดาวน์โหลดไฟล์เรียบร้อย';
    try { S.id = await db.saveSignin({ ...S }); save(); saved = await db.listSignins(); } catch (x) { /* บันทึกไม่ได้ ไม่เป็นไร */ }
    toast('สร้างใบลงเวลาเรียบร้อย');
  } catch (e) {
    console.error(e);
    txt.textContent = 'สร้างไฟล์ไม่สำเร็จ: ' + e.message;
  }
  busy = false;
  const btn = $('[data-act="make"]');
  if (btn) btn.disabled = false;
}
