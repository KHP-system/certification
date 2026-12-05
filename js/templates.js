// หน้าตั้งค่าแม่แบบ (รายการ + ถังขยะ) และหน้าเพิ่ม/แก้แม่แบบ 3 ขั้น
/* global pdfjsLib */
import { db } from './db.js';
import { DEFAULT_SCHOOL, DEFAULT_SIGNER } from './config.js';
import * as R from './render.js';
import { $, esc, ICON, toast, confirmBox, canvasFromImage, progressHTML, fmtDate } from './ui.js';
import { setWizardTemplate, LINES } from './wizard.js';

const TRASH_DAYS = 30;
const DAY = 86400000;

/* ================= รายการแม่แบบ ================= */
let tab = 'list';
export async function viewTemplates(ctx) {
  // ลบถาวรอัตโนมัติเมื่ออยู่ในถังขยะเกิน 30 วัน
  for (const t of ctx.templates.filter(t => t.deleted && Date.now() - t.deletedAt > TRASH_DAYS * DAY)) {
    await db.deleteTemplate(t.id).catch(() => {});
  }
  await ctx.reloadTemplates();
  const active = ctx.templates.filter(t => !t.deleted);
  const trash = ctx.templates.filter(t => t.deleted);
  ctx.view.innerHTML = `
  <div class="card" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:16px">
    <div><h1 style="margin:0;font-size:26px">แม่แบบเกียรติบัตร</h1><p class="hint">เพิ่มแม่แบบใหม่ได้ใน 3 ขั้น: อัปโหลด → ตรวจตำแหน่ง → ตั้งชื่อ</p></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-act="pin">เปลี่ยน PIN</button>
    <a href="#/templates/new" class="btn btn-p" style="min-height:52px;padding:0 24px">${ICON.plus}เพิ่มแม่แบบใหม่</a></div>
  </div>
  <section class="card stack" style="padding-top:8px">
    <div class="tabs" role="tablist">
      <button role="tab" class="tab ${tab === 'list' ? 'on' : ''}" data-act="tab" data-v="list" aria-selected="${tab === 'list'}">แม่แบบที่ใช้อยู่ (${active.length})</button>
      <button role="tab" class="tab ${tab === 'trash' ? 'on' : ''}" data-act="tab" data-v="trash" aria-selected="${tab === 'trash'}">ถังขยะ (${trash.length})</button>
    </div>
    ${tab === 'list' ? (active.length ? `<div class="tgrid">${active.map(t => `
      <article class="tcard" style="cursor:default">
        <img src="${t.thumb}" alt="">
        <div><b>${esc(t.name)}</b><div class="hint" style="margin:0">${t.orient === 'portrait' ? 'แนวตั้ง' : 'แนวนอน'} · ${t.lastUsed ? 'ใช้ล่าสุด ' + fmtDate(t.lastUsed) : 'ยังไม่เคยใช้'}</div></div>
        <div style="display:flex;gap:8px"><a href="#/templates/edit/${t.id}" class="btn btn-s" style="flex:1">แก้ตำแหน่ง</a>
        <button class="btn btn-s btn-d" data-act="trash" data-v="${t.id}">ย้ายไปถังขยะ</button></div>
      </article>`).join('')}</div>`
      : `<div class="drop" style="cursor:default"><b>ยังไม่มีแม่แบบ</b><a href="#/templates/new" class="btn btn-p">${ICON.plus}เพิ่มแม่แบบแรก</a></div>`)
    : `<p style="margin:0;color:#3D4654">แม่แบบในถังขยะกู้คืนได้ภายใน ${TRASH_DAYS} วัน หลังจากนั้นระบบจะลบถาวรให้อัตโนมัติ</p>
      ${trash.length ? trash.map(t => {
        const left = Math.max(0, Math.ceil((t.deletedAt + TRASH_DAYS * DAY - Date.now()) / DAY));
        return `<div class="item"><img src="${t.thumb}" alt="" style="width:110px;border-radius:4px;opacity:.6">
          <div style="flex:1 1 200px"><b>${esc(t.name)}</b><div class="st-bad" style="font-weight:400">ลบถาวรในอีก ${left} วัน</div></div>
          <button class="btn" data-act="restore" data-v="${t.id}">กู้คืน</button>
          <button class="btn btn-d" data-act="purge" data-v="${t.id}">ลบถาวรเดี๋ยวนี้</button></div>`;
      }).join('') : '<p class="hint">ถังขยะว่าง</p>'}`}
  </section>`;

  ctx.view.onclick = async e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const id = b.dataset.v;
    if (b.dataset.act === 'tab') { tab = id; return viewTemplates(ctx); }
    if (b.dataset.act === 'trash') {
      await db.patchTemplate(id, { deleted: true, deletedAt: Date.now() });
      toast('ย้ายไปถังขยะแล้ว กู้คืนได้ภายใน 30 วัน');
      return viewTemplates(ctx);
    }
    if (b.dataset.act === 'restore') { await db.patchTemplate(id, { deleted: false, deletedAt: null }); toast('กู้คืนแล้ว'); return viewTemplates(ctx); }
    if (b.dataset.act === 'purge') {
      if (await confirmBox('ลบแม่แบบถาวร?', 'ลบแล้วกู้คืนไม่ได้ งานเก่าที่ใช้แม่แบบนี้จะต้องเลือกแม่แบบใหม่', 'ลบถาวร', true)) {
        await db.deleteTemplate(id); toast('ลบถาวรแล้ว'); return viewTemplates(ctx);
      }
    }
    if (b.dataset.act === 'pin') changePinDialog();
  };
}

function changePinDialog() {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<form class="modal"><h2 style="margin:0;font-size:20px">เปลี่ยน PIN</h2>
    <div><label class="lbl" for="np1">PIN ใหม่ (อย่างน้อย 6 ตัว)</label><input id="np1" class="inp" type="password" inputmode="numeric" autocomplete="new-password"></div>
    <div><label class="lbl" for="np2">พิมพ์ PIN ใหม่อีกครั้ง</label><input id="np2" class="inp" type="password" inputmode="numeric" autocomplete="new-password"></div>
    <div id="npErr"></div>
    <div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" class="btn" data-x>ยกเลิก</button><button class="btn btn-p">บันทึก PIN ใหม่</button></div></form>`;
  document.body.appendChild(bg);
  bg.querySelector('#np1').focus();
  bg.querySelector('[data-x]').onclick = () => bg.remove();
  bg.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    const a = bg.querySelector('#np1').value.trim(), b = bg.querySelector('#np2').value.trim();
    const err = bg.querySelector('#npErr');
    if (a.length < 6) return err.innerHTML = '<div class="err">PIN ต้องมีอย่างน้อย 6 ตัว</div>';
    if (a !== b) return err.innerHTML = '<div class="err">PIN สองช่องไม่ตรงกัน</div>';
    try { await db.changePin(a); bg.remove(); toast('เปลี่ยน PIN แล้ว เครื่องอื่นต้องใส่ PIN ใหม่'); }
    catch (x) { err.innerHTML = `<div class="err">เปลี่ยนไม่สำเร็จ: ${esc(x.message)}</div>`; }
  };
}

/* ================= เพิ่ม/แก้แม่แบบ 3 ขั้น ================= */
const STEPS = ['อัปโหลดพื้นหลัง', 'ตรวจตำแหน่ง', 'ตั้งชื่อและบันทึก'];
let T = null, C = null, boxes = [], drag = null, raf = 0;

export async function viewTplEditor(ctx, id) {
  C = ctx;
  if (id) {
    const t = await db.getTemplate(id);
    if (!t) { toast('ไม่พบแม่แบบ'); return ctx.go('#/templates'); }
    T = { id, step: 2, maxStep: 3, bg: await db.getTemplateBg(id), bgChanged: false, orient: t.orient, layout: t.layout ?? 0,
      fields: t.fields, sel: 'name', name: t.name, long: false, info: '', createdAt: t.createdAt, lastUsed: t.lastUsed };
  } else {
    T = { id: null, step: 1, maxStep: 1, bg: null, bgChanged: false, orient: 'landscape', layout: 0, fields: R.LAYOUTS[0].fields(), sel: 'name', name: '', long: false, info: '' };
  }
  await R.ensureFonts();
  draw();
}

function sampleJob() {
  const d = C.defaults || {};
  return {
    school: d.school || DEFAULT_SCHOOL, event: 'งานสัปดาห์วิทยาศาสตร์ ประจำปีการศึกษา 2569', hasDate: true,
    date: new Date().toISOString().slice(0, 10), numFmt: 'thai', line: LINES[0],
    signerName: d.signerName ?? DEFAULT_SIGNER.name, signerTitle: d.signerTitle ?? DEFAULT_SIGNER.title,
    signature: d.signature || '', logos: d.logos || []
  };
}
const sampleRow = () => ({ __name: T.long ? R.SAMPLE_LONG_NAME : 'เด็กหญิงตัวอย่าง ใจดี', __award: 'เหรียญทอง', __comp: 'โครงงานวิทยาศาสตร์ ม.ต้น', __room: 'ม.1/1', __raw: {} });
const tplObj = () => ({ orient: T.orient, layout: T.layout, fields: T.fields });

function draw() {
  const back = T.step > 1 ? `<button class="btn" data-act="back">← ย้อนกลับ</button>` : `<a href="#/templates" class="btn">ยกเลิก</a>`;
  const nextOk = T.step === 1 ? !!T.bg : true;
  const next = T.step < 3 ? `<button class="btn btn-p" data-act="next" ${nextOk ? '' : 'disabled'}>ถัดไป: ${STEPS[T.step]} →</button>`
    : `<button class="btn btn-p" data-act="save" id="saveBtn">บันทึกแม่แบบ</button>`;
  C.view.innerHTML = `
  <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px">
    <div style="display:flex;align-items:center;gap:10px"><a href="#/templates" class="btn" aria-label="กลับไปหน้าแม่แบบ" style="padding:0 14px">←</a>
    <h1 style="margin:0;font-size:24px">${T.id ? 'แก้แม่แบบ: ' + esc(T.name) : 'เพิ่มแม่แบบใหม่'}</h1></div></div>
  ${progressHTML(STEPS, T.step, T.maxStep, 'tstep')}
  ${[t1, t2, t3][T.step - 1]()}
  <div class="wz-foot" style="border:0;padding:0"><div>${back}</div><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">${T.step === 1 && !T.bg ? '<span class="hint" style="margin:0">อัปโหลดพื้นหลังก่อน</span>' : ''}${next}</div></div>`;
  bind();
  if (T.step === 2) redraw();
  if (T.step === 3) drawFinal();
}

function t1() {
  return `<section class="card stack" style="max-width:900px;width:100%;margin:0 auto">
    <div><h2 style="margin:0;font-size:21px">อัปโหลดพื้นหลังเกียรติบัตร</h2><p class="hint">ระบบจะวางข้อความให้อัตโนมัติในขั้นถัดไป</p></div>
    <div id="drop" class="drop" data-act="pick" role="button" tabindex="0">${ICON.upload}<b>ลากไฟล์มาวาง หรือกดเพื่อเลือกไฟล์</b><span class="hint" style="margin:0">PNG · JPG · PDF (หน้าเดียว) · ขนาด A4</span></div>
    <input id="bgFile" type="file" accept="image/png,image/jpeg,application/pdf,.pdf" class="hidden">
    <div id="bgInfo">${T.bg ? `<div class="item" style="border-color:#A9D8BA;background:#F2FAF5">
      <img src="${T.bg}" alt="" style="width:120px;border-radius:4px"><div><b>${esc(T.info || 'พื้นหลังปัจจุบัน')}</b><div class="st-ok" style="font-weight:400">✓ ${T.orient === 'portrait' ? 'A4 แนวตั้ง' : 'A4 แนวนอน'}</div></div></div>` : ''}</div>
    <div class="warn" style="color:#4A3300">${ICON.warn}<div><b>ไฟล์ที่ได้ผลดี:</b> ทำใน Canva หรือ PowerPoint แล้ว export เป็น PNG หรือ PDF ขนาด A4 ·
      <b>ไม่ต้องใส่</b>ชื่อ รางวัล วันที่ ตรา หรือลายเซ็น · ใส่ได้แค่กรอบ ลวดลาย และข้อความที่เหมือนกันทุกใบ · ความละเอียดแนะนำ 3508 × 2480 px</div></div>
  </section>`;
}

function t2() {
  const f = T.fields.find(x => x.key === T.sel) || T.fields[0];
  const pct = v => Math.round(v * 1000) / 10;
  return `<div class="ed">
  <section class="card ed-canvas stack" style="gap:12px">
    <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px">
      <h2 style="margin:0;font-size:19px">ตรวจตำแหน่งข้อความ</h2><span class="pill ok">✓ วางให้อัตโนมัติแล้ว</span></div>
    <p class="hint" style="margin:0">ดูแล้วถูกต้องกด "ถัดไป" ได้เลย · ถ้าอยากขยับ แตะกล่องแล้วลากขึ้น-ลง (ข้อความอยู่กึ่งกลางเสมอ)</p>
    <canvas id="ed" width="1200" height="${T.orient === 'portrait' ? 1697 : 849}" tabindex="0" aria-label="ภาพตัวอย่างแม่แบบ ใช้ลูกศรขึ้นลงเพื่อขยับช่องที่เลือก"></canvas>
    ${T.long ? `<div id="fitMsg" class="st-ok"></div>` : ''}
  </section>
  <aside class="ed-side">
    <section class="card stack" style="padding:18px;gap:10px"><h3 style="margin:0;font-size:17px">รูปแบบการจัดวาง</h3>
      <div class="chips">${R.LAYOUTS.map((l, i) => `<button class="chip ${i === T.layout ? 'on' : ''}" data-act="layout" data-v="${i}" aria-pressed="${i === T.layout}">${esc(l.name)}</button>`).join('')}</div></section>
    <section class="card stack" style="padding:18px;gap:12px"><h3 style="margin:0;font-size:17px">ช่องที่เลือก: ${esc(R.FIELD_LABELS[f.key])}</h3>
      <div style="display:flex;gap:8px"><button class="btn" data-act="nudge" data-v="-1" style="flex:1">↑ ขึ้น</button><button class="btn" data-act="nudge" data-v="1" style="flex:1">↓ ลง</button></div>
      ${f.key === 'intro' ? `<div><label class="lbl" for="fx-text">ข้อความ</label><input id="fx-text" class="inp" data-f="text" value="${esc(f.text ?? '')}"></div>` : ''}
      <div><label class="lbl" for="fx-font">ฟอนต์</label><select id="fx-font" class="inp" data-f="font">${R.FONTS.map(o => `<option value="${o.id}" ${o.id === f.font ? 'selected' : ''}>${o.label}</option>`).join('')}</select></div>
      <div><label class="lbl" for="fx-size">ขนาดตัวอักษร</label><input id="fx-size" type="range" min="1.5" max="12" step="0.1" value="${pct(f.size)}" data-f="size" style="width:100%"></div>
      <div><label class="lbl" for="fx-w">ความกว้างของช่อง</label><input id="fx-w" type="range" min="30" max="95" step="1" value="${Math.round((f.maxW || 0.78) * 100)}" data-f="maxW" style="width:100%"></div>
      <div style="display:flex;gap:16px;flex-wrap:wrap;align-items:center">
        <label style="display:flex;gap:8px;align-items:center">สี <input type="color" data-f="color" value="${f.color || '#1B2330'}" style="width:48px;height:36px;border:1px solid #C9D0DA;border-radius:6px;padding:2px"></label>
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-f="bold" ${f.bold ? 'checked' : ''} style="width:20px;height:20px">ตัวหนา</label>
        ${f.key !== 'name' ? `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-f="visible" ${f.visible ? 'checked' : ''} style="width:20px;height:20px">แสดงช่องนี้</label>` : ''}
      </div>
      <button class="btn" data-act="long">${T.long ? 'กลับไปชื่อปกติ' : 'ทดสอบด้วยชื่อยาวที่สุด'}</button>
    </section>
    <section class="card" style="padding:12px;display:flex;flex-direction:column;gap:2px">
      ${T.fields.map(x => `<button class="frow ${x.key === T.sel ? 'on' : ''}" data-act="sel" data-v="${x.key}">${esc(R.FIELD_LABELS[x.key])}${x.visible ? '' : ' <span class="hint" style="margin:0">(ซ่อน)</span>'}</button>`).join('')}
    </section>
  </aside></div>`;
}

function t3() {
  return `<section class="card" style="max-width:960px;width:100%;margin:0 auto;display:flex;flex-wrap:wrap;gap:24px">
    <div class="stack" style="flex:1 1 300px">
      <h2 style="margin:0;font-size:21px">ตั้งชื่อและบันทึก</h2>
      <div><label class="lbl" for="tn">ชื่อแม่แบบ <span class="req">*</span></label><input id="tn" class="inp" value="${esc(T.name)}" placeholder="เช่น ทองคลาสสิก"></div>
      <ul style="margin:0;padding-left:20px;line-height:1.9;color:#3D4654">
        <li>${T.orient === 'portrait' ? 'A4 แนวตั้ง' : 'A4 แนวนอน'}</li><li>จัดวางแบบ: ${esc(R.LAYOUTS[T.layout]?.name || 'กำหนดเอง')}</li>
        <li>ชื่อยาวจะย่อตัวอักษรให้พอดีกรอบอัตโนมัติ</li></ul>
      <div id="tnErr"></div>
    </div>
    <canvas id="fin" class="pv" width="900" height="${T.orient === 'portrait' ? 1273 : 636}" style="flex:1 1 360px;min-width:0"></canvas>
  </section>`;
}

/* ----- วาด ----- */
let assetsCache = null;
async function getAssets() {
  if (!assetsCache || assetsCache.bgSrc !== T.bg) {
    const a = await R.loadAssets(T.bg, sampleJob());
    assetsCache = { ...a, bgSrc: T.bg };
  }
  return assetsCache;
}
async function redraw() {
  const cv = $('#ed');
  if (!cv) return;
  const a = await getAssets();
  R.renderCanvas(tplObj(), a, sampleJob(), sampleRow(), cv.width, { canvas: cv, guides: true, selected: T.sel, boxesOut: boxes });
  const m = $('#fitMsg');
  if (m) {
    const sc = R.nameFitScale(cv.getContext('2d'), tplObj(), cv.width, cv.height, R.SAMPLE_LONG_NAME);
    m.textContent = sc >= 0.999 ? '✓ ชื่อยาวที่สุดพอดีกรอบ' : `✓ ชื่อยาวพอดีกรอบ (ระบบย่อตัวอักษรเหลือ ${Math.round(sc * 100)}%)`;
  }
}
async function drawFinal() {
  const cv = $('#fin');
  const a = await getAssets();
  R.renderCanvas(tplObj(), a, sampleJob(), sampleRow(), cv.width, { canvas: cv });
}
const queue = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(redraw); };

/* ----- โต้ตอบ ----- */
async function fileToBg(file) {
  let canvas;
  if (/pdf/i.test(file.type) || /\.pdf$/i.test(file.name)) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    const page = await pdf.getPage(1);
    const v1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: 3508 / Math.max(v1.width, v1.height) });
    canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
  } else {
    const url = URL.createObjectURL(file);
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('เปิดไฟล์รูปไม่ได้')); i.src = url; });
    canvas = canvasFromImage(im, 3508);
    URL.revokeObjectURL(url);
  }
  const ratio = Math.max(canvas.width, canvas.height) / Math.min(canvas.width, canvas.height);
  return {
    bg: canvas.toDataURL('image/jpeg', 0.9),
    orient: canvas.width >= canvas.height ? 'landscape' : 'portrait',
    info: `${file.name} · ${canvas.width} × ${canvas.height} px`,
    off: Math.abs(ratio - 1.414) > 0.06
  };
}

async function takeFile(file) {
  if (!file) return;
  $('#bgInfo').innerHTML = '<p class="hint">กำลังเปิดไฟล์…</p>';
  try {
    const r = await fileToBg(file);
    Object.assign(T, { bg: r.bg, orient: r.orient, info: r.info, bgChanged: true });
    if (!T.name) T.name = file.name.replace(/\.[^.]+$/, '');
    draw();
    if (r.off) toast('สัดส่วนรูปไม่ใช่ A4 พอดี ระบบจะยืดให้เต็มหน้า A4', 6000);
  } catch (e) { $('#bgInfo').innerHTML = `<div class="err">เปิดไฟล์ไม่ได้: ${esc(e.message)}</div>`; }
}

function bind() {
  const v = C.view;
  v.onclick = async e => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const a = b.dataset.act;
    if (a === 'tstep') { T.step = +b.dataset.step; return draw(); }
    if (a === 'next') { T.step++; T.maxStep = Math.max(T.maxStep, T.step); return draw(); }
    if (a === 'back') { T.step--; return draw(); }
    if (a === 'pick') return $('#bgFile').click();
    if (a === 'layout') { T.layout = +b.dataset.v; T.fields = R.LAYOUTS[T.layout].fields(); return draw(); }
    if (a === 'sel') { T.sel = b.dataset.v; return draw(); }
    if (a === 'nudge') { const f = T.fields.find(x => x.key === T.sel); f.y = Math.min(0.97, Math.max(0.03, f.y + 0.01 * b.dataset.v)); return queue(); }
    if (a === 'long') { T.long = !T.long; return draw(); }
    if (a === 'save') return saveTpl(b);
  };
  v.onchange = e => { if (e.target.id === 'bgFile') takeFile(e.target.files[0]); };
  v.oninput = e => {
    const el = e.target, k = el.dataset.f;
    if (el.id === 'tn') { T.name = el.value; return; }
    if (!k) return;
    const f = T.fields.find(x => x.key === T.sel);
    if (k === 'size') f.size = +el.value / 100;
    else if (k === 'maxW') f.maxW = +el.value / 100;
    else if (k === 'bold' || k === 'visible') f[k] = el.checked;
    else f[k] = el.value;
    queue();
  };
  const drop = $('#drop');
  if (drop) {
    drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#bgFile').click(); } };
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); takeFile(e.dataTransfer.files[0]); };
  }
  const cv = $('#ed');
  if (cv) {
    const toY = e => { const r = cv.getBoundingClientRect(); return (e.clientY - r.top) / r.height * cv.height; };
    cv.onpointerdown = e => {
      const y = toY(e);
      const hit = boxes.filter(b => y >= b.top && y <= b.bottom).sort((a, b) => (b.key === T.sel) - (a.key === T.sel))[0];
      if (!hit) return;
      const f = T.fields.find(x => x.key === hit.key);
      const changed = T.sel !== hit.key;
      T.sel = hit.key;
      drag = { f, dy: y - f.y * cv.height, changed };
      cv.setPointerCapture(e.pointerId);
      queue();
    };
    cv.onpointermove = e => {
      if (!drag) return;
      drag.f.y = Math.min(0.97, Math.max(0.03, (toY(e) - drag.dy) / cv.height));
      drag.moved = true;
      queue();
    };
    cv.onpointerup = () => { const d = drag; drag = null; if (d?.changed) draw(); };
    cv.onkeydown = e => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      const f = T.fields.find(x => x.key === T.sel);
      f.y = Math.min(0.97, Math.max(0.03, f.y + (e.key === 'ArrowUp' ? -0.005 : 0.005)));
      queue();
    };
  }
}

async function saveTpl(btn) {
  const name = (T.name || '').trim();
  if (!name) { $('#tnErr').innerHTML = '<div class="err">ตั้งชื่อแม่แบบก่อน</div>'; $('#tn').focus(); return; }
  btn.disabled = true; btn.textContent = 'กำลังบันทึก…';
  try {
    const a = await getAssets();
    const th = R.renderCanvas(tplObj(), a, sampleJob(), { __name: 'เด็กหญิงตัวอย่าง ใจดี', __award: 'เหรียญทอง', __comp: 'โครงงานวิทยาศาสตร์', __raw: {} }, 480);
    const data = { name, orient: T.orient, layout: T.layout, fields: T.fields, thumb: th.toDataURL('image/jpeg', 0.8), deleted: false };
    if (T.id) { data.id = T.id; data.createdAt = T.createdAt; data.lastUsed = T.lastUsed || null; }
    const id = await db.saveTemplate(data, T.id && !T.bgChanged ? null : T.bg);
    await C.reloadTemplates();
    toast('บันทึกแม่แบบแล้ว');
    if (sessionStorage.getItem('khp-cert-return') === 'create') {
      sessionStorage.removeItem('khp-cert-return');
      setWizardTemplate(id);
      C.go('#/create');
    } else C.go('#/templates');
  } catch (e) {
    console.error(e);
    btn.disabled = false; btn.textContent = 'บันทึกแม่แบบ';
    $('#tnErr').innerHTML = `<div class="err">บันทึกไม่สำเร็จ: ${esc(e.message)}</div>`;
  }
}
