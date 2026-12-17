// หน้าสร้างเกียรติบัตร: พาทำทีละขั้น 8 ขั้น
import { db, STANDARD_EVAL, scaleOf } from './db.js';
import { DEFAULT_SCHOOL, DEFAULT_SIGNER, SAMPLE_SHEET_URL } from './config.js';
import * as R from './render.js';
import * as I from './importer.js';
import * as X from './exporter.js';
import * as EI from './evalimport.js';
import { $, esc, ICON, toast, confirmBox, imageFileToDataUrl, progressHTML } from './ui.js';

export const TYPES = ['ได้รับรางวัล', 'เข้าร่วมกิจกรรม', 'ครูผู้ฝึกสอน', 'กรรมการ', 'อื่นๆ'];
export const LINES = [
  'ได้รับรางวัล{รางวัล} การแข่งขัน{รายการแข่งขัน}',
  'ได้เข้าร่วมกิจกรรม{รายการแข่งขัน}',
  'เป็นครูผู้ฝึกสอนนักเรียนที่ได้รับรางวัล{รางวัล} การแข่งขัน{รายการแข่งขัน}',
  'ได้ปฏิบัติหน้าที่กรรมการตัดสินการแข่งขัน{รายการแข่งขัน}',
  ''
];
const STEPS = ['ข้อมูลงาน', 'เลือกแม่แบบ', 'ประเภท', 'ผู้ลงนาม', 'ตราและโลโก้', 'นำเข้ารายชื่อ', 'ตรวจข้อมูล', 'ดาวน์โหลด'];
const KEY = 'khp-cert-wizard';

let W = null;          // สถานะของงานที่กำลังทำ
let C = null;          // บริบทของแอป (view, templates, defaults, go)
let rowsCache = null;
let pvTimer = null;
let busy = false;

export function freshWizard(d) {
  return {
    step: 1, maxStep: 1, jobId: null, fromDefaults: !!d,
    school: d?.school || DEFAULT_SCHOOL, event: '', hasDate: false, dateMode: 'single', date: '', dateEnd: '', numFmt: 'thai',
    tplId: d?.lastTplId || null, type: 0, line: LINES[0], editLine: false,
    signerName: d?.signerName ?? DEFAULT_SIGNER.name, signerTitle: d?.signerTitle ?? DEFAULT_SIGNER.title,
    signature: d?.signature || '', logos: d?.logos || [],
    method: '', fileName: '', sheets: null, sheetIdx: 0, sheetUrl: '', headers: [], raw: [],
    mapping: {}, edits: {}, removed: [],
    split: '', group: 'all', fmt: 'pdf', dpi: 200, publish: true, pvIndex: 0, longPreview: false,
    evalOn: false, evalQs: STANDARD_EVAL.map(q => ({ ...q })), evalClose: '', evalMax: 5,
    ownerUid: '', ownerName: ''
  };
}
const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(W)); } catch (e) { /* เต็ม: ข้าม */ } };
export function clearWizard() { W = null; rowsCache = null; sessionStorage.removeItem(KEY); }
export function setWizardTemplate(id) {
  try { W = W || JSON.parse(sessionStorage.getItem(KEY)); } catch (e) {}
  if (W) { W.tplId = id; save(); }
}
export function loadJobIntoWizard(job, step, asCopy) {
  const base = freshWizard(null);
  W = { ...base };
  for (const k of Object.keys(base)) if (k in job) W[k] = job[k];
  W.jobId = asCopy ? null : job.id;
  W.done = false; askResume = false;
  if (asCopy) { W.event = (job.event || '') + ' (สำเนา)'; W.publish = false; W.ownerUid = ''; W.ownerName = ''; }
  W.step = step; W.maxStep = asCopy ? 1 : 8; W.fromDefaults = false; W.sheets = null; W.pvIndex = 0; W.longPreview = false;
  if (!W.split) W.split = 'all';
  rowsCache = null;
  save();
}

/* ---------- ข้อมูลที่คำนวณ ---------- */
function getRows() {
  if (!rowsCache) {
    const rows = I.buildRows(W.raw, W.mapping, W.edits, W.removed);
    rowsCache = { rows, stats: I.validate(rows, I.requiredKeys(W.line)) };
  }
  return rowsCache;
}
const tplOf = id => C.templates.find(t => t.id === id && !t.deleted);
const jobFromW = () => ({
  school: W.school, event: W.event, hasDate: W.hasDate, dateMode: W.dateMode, date: W.date, dateEnd: W.dateEnd, numFmt: W.numFmt, line: W.line,
  signerName: W.signerName, signerTitle: W.signerTitle, signature: W.signature, logos: W.logos, tplId: W.tplId
});

function canNext(step) {
  switch (step) {
    case 1:
      if (!W.school.trim() || !W.event.trim()) return [false, 'กรอกชื่อโรงเรียนและชื่องานก่อน'];
      if (W.hasDate && !W.date) return [false, W.dateMode === 'range' ? 'เลือกวันเริ่มต้นก่อน' : 'เลือกวันที่ก่อน'];
      if (W.hasDate && W.dateMode === 'range' && !W.dateEnd) return [false, 'เลือกวันสิ้นสุดก่อน'];
      if (W.hasDate && W.dateMode === 'range' && W.dateEnd < W.date) return [false, 'วันสิ้นสุดต้องไม่ก่อนวันเริ่มต้น'];
      return [true];
    case 2: return tplOf(W.tplId) ? [true] : [false, C.templates.some(t => !t.deleted) ? 'เลือกแม่แบบก่อน' : 'ยังไม่มีแม่แบบ เพิ่มแม่แบบใหม่ก่อน'];
    case 3: return W.line.trim() ? [true] : [false, 'พิมพ์ข้อความบนเกียรติบัตรก่อน'];
    case 6: return W.raw.length ? [true] : [false, W.method ? 'นำเข้ารายชื่อก่อน' : 'เลือกวิธีนำเข้ารายชื่อก่อน'];
    case 7: {
      if (!W.mapping.name) return [false, 'เลือกคอลัมน์ชื่อก่อน'];
      const s = getRows().stats;
      if (!s.total) return [false, 'ไม่มีรายชื่อ'];
      return s.bad ? [false, `ยังมี ${s.bad} แถวที่ข้อมูลไม่ครบ แก้หรือลบแถวนั้นก่อน`] : [true];
    }
    case 8:
      if (!W.split) return [false, 'เลือกรูปแบบไฟล์ก่อน'];
      if (W.evalOn && !(W.evalQs || []).some(q => q.text.trim())) return [false, 'ใส่คำถามแบบประเมินอย่างน้อย 1 ข้อ'];
      return [true];
    default: return [true];
  }
}

/* ---------- วาดหน้าจอ ---------- */
let askResume = false;
export async function viewCreate(ctx) {
  C = ctx;
  if (!W) {
    try { W = JSON.parse(sessionStorage.getItem(KEY)); } catch (e) {}
    if (W && !W.done && (W.step > 1 || W.event)) askResume = true;
  }
  if (!W || W.done) { W = freshWizard(ctx.defaults); askResume = false; save(); }
  rowsCache = null;
  draw();
}

function draw() {
  const step = W.step;
  const steps = [s1, s2, s3, s4, s5, s6, s7, s8];
  const aside = step !== 2;
  const resume = askResume ? `<div class="warn" style="align-items:center;flex-wrap:wrap;justify-content:space-between">
    <div><b>มีงานที่ทำค้างไว้:</b> ${esc(W.event || 'ยังไม่ได้ตั้งชื่องาน')} (ถึงขั้นที่ ${W.step})</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-s" data-act="resume">ทำต่อ</button><button class="btn btn-s btn-p" data-act="restart-now">เริ่มงานใหม่</button></div></div>` : '';
  C.view.innerHTML = `${resume}${progressHTML(STEPS, step, W.maxStep, 'wstep')}
  <div class="wz">
    <section class="card wz-main" aria-live="polite">${steps[step - 1]()}${foot()}</section>
    ${aside ? `<aside class="card wz-aside" aria-label="ตัวอย่างเกียรติบัตร">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <h2 style="margin:0;font-size:17px">ตัวอย่างเกียรติบัตร</h2><span class="hint" style="margin:0">${esc(tplOf(W.tplId)?.name || '')}</span></div>
      <canvas id="pv" class="pv" width="1000" height="707"></canvas>
      <p id="pvEmpty" class="hint hidden" style="margin:0">เลือกแม่แบบในขั้นที่ 2 แล้วตัวอย่างจะขึ้นที่นี่</p>
      <div id="pvNav">${pvNav()}</div>
      <p class="hint" style="margin:0">${W.raw.length ? 'แสดงด้วยรายชื่อจริง' : 'ชื่อจริงจะขึ้นหลังนำเข้ารายชื่อ'}</p>
    </aside>` : ''}
  </div>`;
  bind();
  refreshNext();
  schedulePreview(0);
}

function pvNav() {
  if (!W.raw.length) return '';
  const n = getRows().rows.length;
  if (W.longPreview) return `<div class="memo" style="justify-content:space-between"><span>กำลังแสดงชื่อที่ยาวที่สุด</span><button class="btn btn-s" data-act="long">กลับไปดูทีละใบ</button></div>`;
  return `<div style="display:flex;justify-content:center;align-items:center;gap:8px">
    <button class="btn btn-s" data-act="pv" data-d="-1" aria-label="ใบก่อนหน้า">‹</button>
    <span style="font-weight:700;min-width:120px;text-align:center">ใบที่ ${Math.min(W.pvIndex, n - 1) + 1} จาก ${n}</span>
    <button class="btn btn-s" data-act="pv" data-d="1" aria-label="ใบถัดไป">›</button></div>`;
}

function foot() {
  const back = W.step > 1 ? `<button class="btn" data-act="back">← ย้อนกลับ</button>`
    : `<button class="btn" data-act="restart">ล้างแล้วเริ่มใหม่</button>`;
  const right = W.step < 8
    ? `<button class="btn btn-p" id="nextBtn" data-act="next">ถัดไป: ${STEPS[W.step]} →</button>`
    : `<button class="btn" data-act="save-job">บันทึกงาน</button><button class="btn btn-p" id="nextBtn" data-act="export">${ICON.down}ดาวน์โหลด</button>`;
  return `<div class="wz-foot"><div>${back}</div>
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:flex-end"><span id="why" class="hint" style="margin:0"></span>${right}</div></div>`;
}

function refreshNext() {
  const [ok, why] = canNext(W.step);
  const b = $('#nextBtn');
  if (b) b.disabled = !ok || busy;
  const w = $('#why');
  if (w) w.textContent = ok ? '' : why;
}

const chip = (on, act, v, label, extra = '') => `<button class="chip ${on ? 'on' : ''}" data-act="${act}" data-v="${v}" aria-pressed="${on}" ${extra}>${esc(label)}</button>`;
const head = (t, h) => `<div><h1 style="margin:0;font-size:24px">${t}</h1>${h ? `<p class="hint">${h}</p>` : ''}</div>`;

function s1() {
  return `<div class="stack">${head('ข้อมูลงาน', 'พิมพ์แล้วดูผลในตัวอย่างด้านข้างได้ทันที')}
  <div><label class="lbl" for="f-school">ชื่อโรงเรียน <span class="req">*</span></label>
    <input id="f-school" class="inp" data-bind="school" value="${esc(W.school)}">
    ${W.fromDefaults ? '<p class="hint">ดึงจากงานล่าสุดให้แล้ว</p>' : ''}</div>
  <div><label class="lbl" for="f-event">ชื่องาน / กิจกรรม <span class="req">*</span></label>
    <input id="f-event" class="inp" data-bind="event" value="${esc(W.event)}" placeholder="เช่น งานสัปดาห์วิทยาศาสตร์ ประจำปีการศึกษา 2569"></div>
  <div><span class="lbl">วันที่บนเกียรติบัตร</span>
    <div class="chips">${chip(!W.hasDate, 'date', 0, 'ไม่ใส่วันที่')}${chip(W.hasDate && W.dateMode !== 'range', 'date', 1, 'วันเดียว')}${chip(W.hasDate && W.dateMode === 'range', 'date', 2, 'ช่วงวันที่ (หลายวัน)')}</div></div>
  ${W.hasDate ? `<div class="row" style="padding:16px;background:#F7F9FC;border-radius:10px">
    ${W.dateMode === 'range'
      ? `<div><label class="lbl" for="f-date">วันเริ่มต้น</label><input id="f-date" type="date" class="inp" data-bind="date" value="${esc(W.date)}"></div>
    <div><label class="lbl" for="f-date2">วันสิ้นสุด</label><input id="f-date2" type="date" class="inp" data-bind="dateEnd" value="${esc(W.dateEnd)}" min="${esc(W.date)}"></div>`
      : `<div><label class="lbl" for="f-date">วันที่ให้ไว้</label><input id="f-date" type="date" class="inp" data-bind="date" value="${esc(W.date)}"></div>`}
    <div><label class="lbl" for="f-num">รูปแบบตัวเลข</label><select id="f-num" class="inp" data-bind="numFmt">
      <option value="thai" ${W.numFmt !== 'arabic' ? 'selected' : ''}>เลขไทย (๑๕ ธันวาคม พ.ศ. ๒๕๖๙)</option>
      <option value="arabic" ${W.numFmt === 'arabic' ? 'selected' : ''}>เลขอารบิก (15 ธันวาคม พ.ศ. 2569)</option></select></div>
    ${W.dateMode === 'range' ? `<p class="hint" style="margin:0;flex-basis:100%">บนเกียรติบัตรจะขึ้นว่า “ระหว่างวันที่ ๑ – ๕ ธันวาคม พ.ศ. ๒๕๖๙” · ถ้าข้ามเดือนจะใส่ชื่อเดือนทั้งสองฝั่งให้เอง</p>` : ''}</div>` : ''}
  </div>`;
}

function s2() {
  const list = C.templates.filter(t => !t.deleted);
  const lastId = C.defaults?.lastTplId;
  return `<div class="stack">
  <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:10px">
    ${head('เลือกแม่แบบ', 'เลือกไว้ก่อน ขั้นต่อจากนี้จะเห็นเกียรติบัตรจริงอยู่ด้านข้างตลอด')}
    <button class="btn" data-act="new-tpl">${ICON.plus}เพิ่มแม่แบบใหม่</button></div>
  ${list.length ? `<div class="tgrid">${list.map(t => `
    <button class="tcard ${t.id === W.tplId ? 'on' : ''}" data-act="tpl" data-v="${t.id}" aria-pressed="${t.id === W.tplId}">
      <img src="${t.thumb}" alt="">
      <span style="display:flex;justify-content:space-between;align-items:center;gap:6px;width:100%">
        <b>${esc(t.name)}</b>${t.id === lastId ? '<span class="badge">ใช้ล่าสุด</span>' : ''}</span>
    </button>`).join('')}</div>`
    : `<div class="drop" style="cursor:default"><b>ยังไม่มีแม่แบบเกียรติบัตร</b><span class="hint">เพิ่มแม่แบบแรกได้ใน 3 ขั้น แล้วระบบจะพากลับมาที่งานนี้</span>
       <button class="btn btn-p" data-act="new-tpl">${ICON.plus}เพิ่มแม่แบบใหม่</button></div>`}
  </div>`;
}

function s3() {
  const other = W.type === 4;
  return `<div class="stack">${head('ประเภทเกียรติบัตร', 'ประเภทจะกำหนดประโยคบนเกียรติบัตร')}
  <div class="chips">${TYPES.map((t, i) => chip(i === W.type, 'type', i, t)).join('')}</div>
  ${other || W.editLine ? `<div><label class="lbl" for="f-line">${other ? 'พิมพ์ข้อความเอง' : 'แก้ประโยค'}</label>
      <input id="f-line" class="inp" data-bind="line" value="${esc(W.line)}" placeholder="เช่น ผ่านการอบรม{รายการแข่งขัน}">
      <p class="hint">ใส่ {ชื่อคอลัมน์} ตรงที่อยากให้ระบบเติมจากรายชื่อ เช่น {รางวัล} {รายการแข่งขัน} {ชั้น/ห้อง}
      ${!other ? ` · <a href="#" data-act="reset-line">ใช้ประโยคมาตรฐาน</a>` : ''}</p></div>`
    : `<div style="padding:16px 18px;background:#F7F9FC;border-radius:10px">
      <div class="hint" style="margin:0 0 4px">ประโยคบนเกียรติบัตร</div>
      <div style="font-size:20px">${esc(W.line)}</div>
      <p class="hint">คำใน { } ระบบเติมจากรายชื่อให้เอง · <a href="#" data-act="edit-line">แก้ประโยค</a></p></div>`}
  </div>`;
}

function s4() {
  return `<div class="stack">${head('ผู้ลงนาม')}
  ${W.fromDefaults ? '<div class="memo"><b>✓ ใช้ค่าจากงานล่าสุด</b><span>ถ้าถูกต้องแล้วกด "ถัดไป" ได้เลย</span></div>' : ''}
  <div class="row">
    <div><label class="lbl" for="f-sn">ชื่อผู้ลงนาม</label><input id="f-sn" class="inp" data-bind="signerName" value="${esc(W.signerName)}"></div>
    <div><label class="lbl" for="f-st">ตำแหน่ง</label><input id="f-st" class="inp" data-bind="signerTitle" value="${esc(W.signerTitle)}"></div></div>
  <div class="item" style="border-style:dashed">
    ${W.signature ? `<img src="${W.signature}" alt="ลายเซ็น" style="width:140px;height:60px;object-fit:contain;background:#F7F8FA;border-radius:6px">`
      : '<div style="width:140px;height:60px;border-radius:6px;background:#F3F5F8;display:flex;align-items:center;justify-content:center;color:#5B6472">ยังไม่มีลายเซ็น</div>'}
    <div style="flex:1 1 160px"><b>รูปลายเซ็น</b><p class="hint" style="margin:2px 0 0">ใช้ไฟล์ PNG พื้นใสจะสวยที่สุด</p></div>
    <button class="btn" data-act="sig-pick">${W.signature ? 'เปลี่ยนไฟล์' : 'อัปโหลดลายเซ็น'}</button>
    ${W.signature ? `<button class="btn btn-d" data-act="sig-del" aria-label="ลบลายเซ็น">${ICON.trash}</button>` : ''}
    <input id="sigFile" type="file" accept="image/*" class="hidden">
  </div></div>`;
}

function s5() {
  return `<div class="stack">${head('ตราและโลโก้', 'กดช่องในกรอบเล็กเพื่อเลือกตำแหน่งบนเกียรติบัตร')}
  ${W.fromDefaults && W.logos.length ? '<div class="memo"><b>✓ ใช้ค่าจากงานล่าสุด</b><span>เพิ่ม ลบ หรือย้ายได้ถ้าต้องการ</span></div>' : ''}
  ${W.logos.map((l, i) => `<div class="item">
    <img class="thumb" src="${l.img}" alt="">
    <div style="flex:1 1 140px"><input class="inp" data-logo-name="${i}" value="${esc(l.name)}" aria-label="ชื่อรูป" style="min-height:40px">
      <div class="hint" style="margin:4px 0 0">${R.LOGO_SLOT_NAMES[l.pos ?? 1]}</div></div>
    <div class="posgrid" role="group" aria-label="ตำแหน่ง">${R.LOGO_SLOT_NAMES.map((n, p) =>
      `<button class="pos ${p === (l.pos ?? 1) ? 'on' : ''}" data-act="logo-pos" data-i="${i}" data-p="${p}" aria-label="${n}" aria-pressed="${p === (l.pos ?? 1)}"></button>`).join('')}</div>
    <select class="inp" data-logo-size="${i}" aria-label="ขนาด" style="width:120px">
      ${[['s', 'เล็ก'], ['m', 'กลาง'], ['l', 'ใหญ่']].map(([v, t]) => `<option value="${v}" ${l.size === v ? 'selected' : ''}>ขนาด${t}</option>`).join('')}</select>
    <button class="btn btn-d" data-act="logo-del" data-i="${i}" aria-label="ลบรูป">${ICON.trash}</button>
  </div>`).join('')}
  ${W.logos.length ? '' : '<p class="hint" style="margin:0">ยังไม่มีรูป ถ้าแม่แบบมีตราอยู่แล้ว ข้ามขั้นนี้ได้เลย</p>'}
  <div><button class="btn" data-act="logo-add">${ICON.plus}เพิ่มรูป</button><input id="logoFile" type="file" accept="image/*" multiple class="hidden"></div>
  </div>`;
}

function s6() {
  const loaded = W.raw.length ? `<div class="memo"><b>✓ ${esc(W.fileName || 'Google Sheet')}</b><span>${W.raw.length} แถว</span></div>` : '';
  const sheetTabs = W.sheets && W.sheets.length > 1
    ? `<div><span class="lbl">ไฟล์นี้มีหลายแผ่นงาน เลือกแผ่นที่เป็นรายชื่อ</span><div class="chips">${W.sheets.map((s, i) => chip(i === W.sheetIdx, 'sheet-tab', i, s.name)).join('')}</div></div>` : '';
  let body;
  if (!W.method) {
    body = `<div style="font-weight:700">รายชื่ออยู่ในไฟล์แบบไหน</div>
    <div style="display:flex;flex-wrap:wrap;gap:14px">
      <button class="pick" data-act="method" data-v="excel"><span style="font-size:18px;font-weight:700">ไฟล์ Excel / CSV</span><span class="hint" style="margin:0">อัปโหลดไฟล์จากเครื่อง</span></button>
      <button class="pick" data-act="method" data-v="sheet"><span style="font-size:18px;font-weight:700">ลิงก์ Google Sheet</span><span class="hint" style="margin:0">แก้ชีตแล้วดึงข้อมูลใหม่ได้</span></button></div>`;
  } else if (W.method === 'excel') {
    body = `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><b>วิธีที่เลือก: ไฟล์ Excel / CSV</b><button class="btn btn-s" data-act="method-clear">เปลี่ยนวิธี</button></div>
    <div id="drop" class="drop" data-act="pick-file" role="button" tabindex="0">${ICON.upload}<b>ลากไฟล์มาวาง หรือกดเพื่อเลือกไฟล์</b><span class="hint" style="margin:0">.xlsx .xls .csv</span></div>
    <input id="listFile" type="file" accept=".xlsx,.xls,.csv" class="hidden">
    ${loaded}${sheetTabs}
    <div>ยังไม่มีไฟล์? <a href="#" data-act="sample-xlsx">ดาวน์โหลดไฟล์ตัวอย่าง Excel</a></div>`;
  } else {
    body = `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><b>วิธีที่เลือก: ลิงก์ Google Sheet</b><button class="btn btn-s" data-act="method-clear">เปลี่ยนวิธี</button></div>
    <div class="warn">${ICON.warn}<div>ก่อนวางลิงก์ ตั้งค่าการแชร์ชีตเป็น <b>"ทุกคนที่มีลิงก์"</b> สิทธิ์ <b>"ผู้มีสิทธิ์อ่าน"</b> ไม่อย่างนั้นระบบดึงข้อมูลไม่ได้<br>เปิดแท็บรายชื่อค้างไว้ตอนคัดลอกลิงก์ ระบบจะดึงแท็บนั้น</div></div>
    <div><label class="lbl" for="f-gs">ลิงก์ Google Sheet</label>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><input id="f-gs" class="inp" data-bind="sheetUrl" value="${esc(W.sheetUrl)}" placeholder="https://docs.google.com/spreadsheets/d/…" style="flex:1 1 260px">
      <button class="btn btn-p" data-act="fetch-sheet">ดึงข้อมูล</button></div></div>
    <div id="gsMsg"></div>${loaded}
    ${SAMPLE_SHEET_URL ? `<div>ยังไม่มีชีต? <a href="${esc(SAMPLE_SHEET_URL.replace(/\/edit.*$/, '') + '/copy')}" target="_blank" rel="noopener">ทำสำเนา Google Sheet ตัวอย่าง</a></div>` : ''}`;
  }
  return `<div class="stack">${head('นำเข้ารายชื่อ', 'ต้องมีชื่อ-สกุล รายการแข่งขัน และรางวัลที่ได้รับให้ครบ · ชั้น/ห้อง ใส่หรือไม่ก็ได้')}${body}</div>`;
}

function s7() {
  const { rows, stats } = getRows();
  const req = I.requiredKeys(W.line);
  const opt = h => `<option value="${esc(h)}">${esc(h)}</option>`;
  const sel = f => `<div><label class="lbl" for="m-${f.key}">${f.label}${req.includes(f.key) ? ' <span class="req">*</span>' : ''}</label>
    <select id="m-${f.key}" class="inp" data-map="${f.key}"><option value="">— ไม่มี —</option>${W.headers.map(opt).join('')}</select></div>`;
  const ordered = [...rows].sort((a, b) => (b.__missing.length ? 2 : b.__dup ? 1 : 0) - (a.__missing.length ? 2 : a.__dup ? 1 : 0));
  const shown = ordered.slice(0, 300);
  const cell = (r, k) => `<td class="c-${k}"><input data-edit="${r.__i}:${k}" value="${esc(r['__' + k])}" aria-label="${k}" ${r.__missing.includes(k) ? 'placeholder="ต้องใส่" style="border-color:#E5A39C;background:#fff"' : ''}></td>`;
  const long = longestRow(rows);
  let fit = '';
  if (long) {
    const sc = fitScale(long.__name);
    fit = `<div class="item" style="justify-content:space-between">
      <div><div class="hint" style="margin:0">ชื่อที่ยาวที่สุดในรายชื่อ</div><b>${esc(long.__name)}</b>
      ${sc >= 0.999 ? '<span class="st-ok"> ✓ พอดีกรอบ</span>' : sc >= 0.6 ? `<span class="st-ok"> ✓ พอดีกรอบ (ย่อตัวอักษรเหลือ ${Math.round(sc * 100)}%)</span>`
        : `<span class="st-bad"> ⚠ ตัวอักษรจะเล็กลงเหลือ ${Math.round(sc * 100)}% ลองขยายความกว้างช่องชื่อในแม่แบบ</span>`}</div>
      <button class="btn btn-s" data-act="long">${W.longPreview ? 'กลับไปดูทีละใบ' : 'ดูในตัวอย่าง'}</button></div>`;
  }
  return `<div class="stack">${head('ตรวจข้อมูล', 'ระบบจับคู่คอลัมน์ให้แล้ว ถ้าไม่ตรงเลือกใหม่ได้ · คลิกในตารางเพื่อแก้คำผิด')}
  <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px">${I.MAP_FIELDS.map(sel).join('')}</div>
  <div class="chips"><span class="pill">ทั้งหมด ${stats.total} คน</span><span class="pill ok">พร้อม ${stats.ok}</span>
    ${stats.dup ? `<span class="pill" style="background:#FFF3D6;color:#7A4D00">ชื่อซ้ำ ${stats.dup}</span>` : ''}
    ${stats.bad ? `<span class="pill bad">ต้องแก้ ${stats.bad}</span>` : ''}</div>
  <div class="tbl-wrap"><table><thead><tr><th>ชื่อ-สกุล</th><th>ชั้น/ห้อง</th><th>รายการแข่งขัน</th><th>รางวัล</th><th>สถานะ</th><th><span class="hidden">ลบ</span></th></tr></thead><tbody>
  ${shown.map(r => `<tr class="${r.__missing.length ? 'bad' : r.__dup ? 'dup' : ''}">${cell(r, 'name')}${cell(r, 'room')}${cell(r, 'comp')}${cell(r, 'award')}
    <td>${r.__missing.length ? `<span class="st-bad">⚠ ขาด${r.__missing.map(k => ({ name: 'ชื่อ', comp: 'รายการ', award: 'รางวัล', room: 'ห้อง' })[k]).join(', ')}</span>`
      : r.__dup ? '<span class="st-dup">⚠ ชื่อซ้ำ</span>' : '<span class="st-ok">✓ พร้อม</span>'}</td>
    <td><button class="btn btn-s btn-d" data-act="row-del" data-i="${r.__i}" aria-label="ลบแถวนี้">${ICON.trash}</button></td></tr>`).join('')}
  </tbody></table></div>
  ${rows.length > 300 ? `<p class="hint" style="margin:0">แสดง 300 แถวแรก (เรียงแถวที่ต้องแก้ไว้ก่อน)</p>` : ''}
  ${W.removed.length ? `<p class="hint" style="margin:0">ลบไปแล้ว ${W.removed.length} แถว · <a href="#" data-act="undo-del">นำกลับมาทั้งหมด</a></p>` : ''}
  ${fit}</div>`;
}

function s8() {
  const { rows } = getRows();
  const hasRoom = rows.some(r => r.__room);
  const sample = rows[0] ? X.plannedName(W, { split: W.split, group: W.group, fmt: W.fmt }, rows[0]) : '';
  const many = W.split === 'one' ? rows.length > 1 : (W.group !== 'all' || W.fmt !== 'pdf');
  return `<div class="stack">${head('ดาวน์โหลด', `ทั้งหมด ${rows.length} ใบ · เลื่อนดูทุกใบได้ในตัวอย่างด้านข้าง`)}
  <div><span class="lbl">ต้องการไฟล์แบบไหน</span><div class="chips">
    ${chip(W.split === 'one', 'split', 'one', 'แยก 1 คน 1 ไฟล์')}${chip(W.split === 'all', 'split', 'all', 'รวมเป็นไฟล์เดียว')}</div></div>
  ${W.split === 'all' ? `<div style="padding-left:14px;border-left:3px solid #DCE4F7"><span class="lbl">รวมแบบไหน</span><div class="chips">
    ${chip(W.group === 'all', 'group', 'all', 'รวมทั้งหมด')}${chip(W.group === 'room', 'group', 'room', 'แยกตามห้อง', hasRoom ? '' : 'disabled title="รายชื่อไม่มีข้อมูลชั้น/ห้อง"')}${chip(W.group === 'comp', 'group', 'comp', 'แยกตามรายการแข่งขัน')}</div>
    ${hasRoom ? '' : '<p class="hint">แยกตามห้องใช้ได้เมื่อรายชื่อมีคอลัมน์ชั้น/ห้อง</p>'}</div>` : ''}
  ${W.split ? `<div><span class="lbl">ชนิดไฟล์</span><div class="chips">${chip(W.fmt === 'pdf', 'fmt', 'pdf', 'PDF')}${chip(W.fmt === 'png', 'fmt', 'png', 'PNG')}${chip(W.fmt === 'jpg', 'fmt', 'jpg', 'JPEG')}</div></div>
  <div><label class="lbl" for="f-dpi">ความคมชัด</label><select id="f-dpi" class="inp" data-bind="dpi" style="max-width:360px">
    <option value="200" ${W.dpi != 300 ? 'selected' : ''}>มาตรฐาน 200 dpi (ไฟล์เล็ก พิมพ์ได้สวย)</option>
    <option value="300" ${W.dpi == 300 ? 'selected' : ''}>คมชัดสูง 300 dpi (ไฟล์ใหญ่ ใช้เวลานานขึ้น)</option></select></div>
  <div style="font-size:14px;color:#3D4654;background:#F3F5F8;padding:10px 12px;border-radius:8px;word-break:break-all">ชื่อไฟล์: ${esc(sample)}${many ? ' <span class="hint">(หลายไฟล์ รวมมาใน ZIP)</span>' : ''}</div>
  ${evalSection()}
  <label style="display:flex;gap:10px;align-items:flex-start"><input type="checkbox" data-bind="publish" ${W.publish ? 'checked' : ''} style="width:20px;height:20px;margin-top:3px;accent-color:#2F7D4F">
    <span>เปิดให้นักเรียนค้นชื่อแล้วดาวน์โหลดเองได้<br><span class="hint" style="margin:0">ระบบจะบันทึกงานนี้ให้อัตโนมัติตอนดาวน์โหลด</span></span></label>
  <div id="exp" class="hidden stack" style="gap:6px"><div class="progress"><div id="expBar"></div></div><span id="expTxt" class="hint" style="margin:0"></span></div>` : ''}
  </div>`;
}

function evalSection() {
  const pick = (on, v, title, text) => `<button class="pick" data-act="eval-on" data-v="${v}" aria-pressed="${on}" style="${on ? 'border-color:#1E3A8A;background:#E8EDFA' : ''}">
    <span style="font-size:18px;font-weight:700">${title}</span><span class="hint" style="margin:0">${text}</span></button>`;
  const qs = W.evalQs || [];
  const qRow = (q, i) => `<div class="item" style="gap:10px;padding:10px 12px;background:#fff">
    <span class="pill" style="font-weight:700;min-width:32px;justify-content:center">${i + 1}</span>
    <input class="inp" data-q="${i}" data-qk="text" value="${esc(q.text)}" placeholder="พิมพ์คำถาม" aria-label="คำถามข้อ ${i + 1}" style="flex:1 1 320px;min-width:0">
    <div class="chips" role="group" aria-label="รูปแบบคำตอบข้อ ${i + 1}" style="gap:6px">
      <button class="chip ${q.type !== 'text' ? 'on' : ''}" data-act="q-type" data-i="${i}" data-v="rate" style="min-height:40px">ให้คะแนน</button>
      <button class="chip ${q.type === 'text' ? 'on' : ''}" data-act="q-type" data-i="${i}" data-v="text" style="min-height:40px">พิมพ์ข้อความ</button></div>
    <label style="display:flex;align-items:center;gap:6px;min-height:44px"><input type="checkbox" data-q="${i}" data-qk="req" ${q.req ? 'checked' : ''} style="width:18px;height:18px;accent-color:#1E3A8A">ต้องตอบ</label>
    <button class="btn btn-d" data-act="q-del" data-i="${i}" aria-label="ลบข้อ ${i + 1}">${ICON.trash}</button>
    ${q.type === 'text' ? '<div class="lk-prev" aria-hidden="true"><span class="lk-text">นักเรียนพิมพ์คำตอบ</span></div>'
      : `<div class="lk-prev" aria-hidden="true">${scaleOf(W.evalMax || 5).map(s => `<span><b>${s.v}</b>${s.label ? `<small>${s.label}</small>` : ''}</span>`).join('')}</div>`}</div>`;
  return `<div class="stack" style="gap:12px;padding:18px;border:2px solid #DCE4F7;border-radius:12px">
    <div><span class="lbl" style="margin:0">นักเรียนรับเกียรติบัตรอย่างไร</span><p class="hint" style="margin:2px 0 0">ใช้กับหน้าค้นหาของนักเรียน</p></div>
    <div style="display:flex;flex-wrap:wrap;gap:12px">
      ${pick(!W.evalOn, 0, 'รับได้เลย', 'ค้นชื่อแล้วดาวน์โหลดได้ทันที')}
      ${pick(W.evalOn, 1, 'ต้องทำแบบประเมินก่อน', 'ทำแบบประเมินเสร็จจึงดาวน์โหลดได้ · ทำครั้งเดียวต่อคน')}</div>
    ${W.evalOn ? `<div class="stack" style="gap:10px;padding:14px;background:#F7F9FC;border-radius:10px">
      <div><span class="lbl">ระดับการประเมิน (คะแนนสูงสุด)</span><div class="chips">
        ${[2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<button class="chip ${(W.evalMax || 5) === n ? 'on' : ''}" data-act="eval-max" data-v="${n}" aria-pressed="${(W.evalMax || 5) === n}" style="min-width:64px">${n} ระดับ</button>`).join('')}</div>
        <p class="hint">ทุกข้อจะมีช่องให้นักเรียนจิ้มเลือก ${W.evalMax || 5} ช่อง ตามตัวอย่างใต้คำถามแต่ละข้อ</p></div>
      <div><span class="lbl">ชุดคำถาม</span><div class="chips">
        <button class="chip" data-act="eval-set" data-v="std">ใช้ชุดมาตรฐาน</button>
        ${C.defaults?.lastEvalQs?.length ? '<button class="chip" data-act="eval-set" data-v="last">ใช้ชุดจากงานก่อน</button>' : ''}
        <button class="chip" data-act="eval-set" data-v="blank">เริ่มจากว่าง</button></div></div>
      <div class="item" style="background:#fff;border-style:dashed;gap:10px">
        <div style="flex:1 1 260px"><b>มีแบบประเมินอยู่แล้ว?</b><p class="hint" style="margin:2px 0 0">อัปไฟล์ Word, Excel, PDF ระบบดึงข้อคำถามมาให้ ไม่ต้องพิมพ์ทีละข้อ</p></div>
        <button class="btn" data-act="q-file">${ICON.upload.replace('34', '20').replace('34', '20')}อัปไฟล์แบบประเมิน</button>
        <button class="btn" data-act="q-paste">วางข้อความ</button>
        <input id="qFile" type="file" accept=".docx,.xlsx,.xls,.csv,.pdf,.txt" class="hidden"></div>
      ${qs.map(qRow).join('')}
      <div><button class="btn" data-act="q-add">${ICON.plus}เพิ่มคำถาม</button></div>
      <div style="max-width:320px"><label class="lbl" for="f-eclose">ปิดรับแบบประเมินวันที่ (ไม่บังคับ)</label>
        <input id="f-eclose" type="date" class="inp" data-bind="evalClose" value="${esc(W.evalClose || '')}">
        <p class="hint">เลยวันนี้แล้ว นักเรียนดาวน์โหลดได้เลยโดยไม่ต้องประเมิน</p></div>
      <p class="hint" style="margin:0">ดูผลได้ที่ "งานที่บันทึกไว้" › ผลแบบประเมิน · ต้องเปิดให้นักเรียนค้นหาด้วย นักเรียนจึงเข้ามาทำได้</p>
    </div>` : ''}
  </div>`;
}

/* ---------- ตัวอย่างด้านข้าง ---------- */
const measureCtx = document.createElement('canvas').getContext('2d');
function longestRow(rows) {
  const tpl = tplOf(W.tplId);
  const f = tpl?.fields.find(x => x.key === 'name') || { font: 'Sarabun', bold: true };
  measureCtx.font = `${f.bold ? 700 : 400} 40px ${f.font || 'Sarabun'}, Sarabun`;
  let best = null, bw = -1;
  for (const r of rows) { const w = measureCtx.measureText(r.__name || '').width; if (w > bw) { bw = w; best = r; } }
  return best;
}
function fitScale(name) {
  const tpl = tplOf(W.tplId);
  if (!tpl) return 1;
  const W0 = 1000, H0 = tpl.orient === 'portrait' ? 1414 : 707;
  return R.nameFitScale(measureCtx, tpl, W0, H0, name);
}

function schedulePreview(ms = 180) {
  clearTimeout(pvTimer);
  pvTimer = setTimeout(drawPreview, ms);
}
async function drawPreview() {
  const cv = $('#pv');
  if (!cv) return;
  const tpl = tplOf(W.tplId);
  if (!tpl) { cv.classList.add('hidden'); $('#pvEmpty')?.classList.remove('hidden'); return; }
  try {
    const [bg] = await Promise.all([db.getTemplateBg(tpl.id), R.ensureFonts()]);
    const job = jobFromW();
    const assets = await R.loadAssets(bg, job);
    let row = null;
    if (W.raw.length) {
      const { rows } = getRows();
      row = W.longPreview ? longestRow(rows) : rows[Math.min(W.pvIndex, rows.length - 1)];
    }
    if ($('#pv') !== cv) return;
    R.renderCanvas(tpl, assets, job, row || null, 1000, { canvas: cv });
  } catch (e) { console.error(e); }
}

/* ---------- การกดปุ่มและการพิมพ์ ---------- */
function go(step) {
  W.step = step;
  W.maxStep = Math.max(W.maxStep, step);
  W.longPreview = false;
  save();
  draw();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

const ACT = {
  wstep: b => go(+b.dataset.step),
  next: () => { if (canNext(W.step)[0]) go(W.step + 1); },
  back: () => go(W.step - 1),
  async restart() {
    if (await confirmBox('ล้างงานนี้แล้วเริ่มใหม่?', 'ข้อมูลที่กรอกไว้ในงานนี้จะหายไป (งานที่บันทึกไว้แล้วยังอยู่)', 'ล้างแล้วเริ่มใหม่', true)) {
      W = freshWizard(C.defaults); rowsCache = null; save(); draw();
    }
  },
  'restart-now': () => { W = freshWizard(C.defaults); rowsCache = null; askResume = false; save(); draw(); window.scrollTo({ top: 0 }); },
  resume: () => { askResume = false; draw(); },
  date: b => {
    const v = b.dataset.v;
    W.hasDate = v !== '0';
    if (W.hasDate) {
      W.dateMode = v === '2' ? 'range' : 'single';
      if (!W.date) W.date = new Date().toISOString().slice(0, 10);
      if (W.dateMode === 'range' && (!W.dateEnd || W.dateEnd < W.date)) W.dateEnd = W.date;
    }
    draw();
  },
  tpl: b => { W.tplId = b.dataset.v; draw(); },
  'new-tpl': () => { sessionStorage.setItem('khp-cert-return', 'create'); C.go('#/templates/new'); },
  type: b => {
    W.type = +b.dataset.v; W.editLine = false;
    W.line = LINES[W.type] || (W.type === 4 ? '' : W.line);
    rowsCache = null; draw();
  },
  'edit-line': () => { W.editLine = true; draw(); $('#f-line')?.focus(); },
  'reset-line': () => { W.line = LINES[W.type]; W.editLine = false; rowsCache = null; draw(); },
  'sig-pick': () => $('#sigFile').click(),
  'sig-del': () => { W.signature = ''; draw(); },
  'logo-add': () => $('#logoFile').click(),
  'logo-pos': b => { W.logos[+b.dataset.i].pos = +b.dataset.p; draw(); },
  'logo-del': b => { W.logos.splice(+b.dataset.i, 1); draw(); },
  method: b => { W.method = b.dataset.v; draw(); },
  'method-clear': () => { Object.assign(W, { method: '', raw: [], headers: [], sheets: null, fileName: '', mapping: {}, edits: {}, removed: [] }); rowsCache = null; draw(); },
  'pick-file': () => $('#listFile').click(),
  'sheet-tab': b => { useSheet(W.sheets[+b.dataset.v], +b.dataset.v); draw(); },
  'sample-xlsx': () => I.downloadSampleExcel(),
  async 'fetch-sheet'(b) {
    const msg = $('#gsMsg');
    b.disabled = true; b.textContent = 'กำลังดึง…';
    try {
      const t = await I.fetchGoogleSheet(W.sheetUrl);
      W.sheets = null; W.fileName = 'Google Sheet';
      useSheet(t, 0);
      draw();
      toast(`ดึงข้อมูลแล้ว ${W.raw.length} แถว`);
    } catch (e) {
      msg.innerHTML = `<div class="err">${esc(e.message)}</div>`;
      b.disabled = false; b.textContent = 'ดึงข้อมูล';
    }
  },
  'row-del': b => { W.removed.push(+b.dataset.i); rowsCache = null; draw(); },
  'undo-del': () => { W.removed = []; rowsCache = null; draw(); },
  long: () => { W.longPreview = !W.longPreview; draw(); },
  pv: b => {
    const n = getRows().rows.length;
    W.pvIndex = (Math.min(W.pvIndex, n - 1) + (+b.dataset.d) + n) % n;
    const nav = $('#pvNav');
    if (nav) nav.innerHTML = pvNav();
    schedulePreview(0); save();
  },
  split: b => { W.split = b.dataset.v; draw(); },
  group: b => { W.group = b.dataset.v; draw(); },
  fmt: b => { W.fmt = b.dataset.v; draw(); },
  async 'save-job'(b) {
    b.disabled = true;
    try { await persistJob(); toast('บันทึกงานแล้ว ดูได้ที่เมนู "งานที่บันทึกไว้"'); }
    catch (e) { toast('บันทึกไม่สำเร็จ: ' + e.message, 6000); }
    b.disabled = false;
  },
  export: () => doExport(),
  'eval-on': b => { W.evalOn = b.dataset.v === '1'; if (W.evalOn && !(W.evalQs || []).length) W.evalQs = STANDARD_EVAL.map(q => ({ ...q })); draw(); },
  'eval-set': b => {
    const v = b.dataset.v;
    if (v === 'last' && C.defaults?.lastEvalMax) W.evalMax = C.defaults.lastEvalMax;
    W.evalQs = v === 'std' ? STANDARD_EVAL.map(q => ({ ...q })) : v === 'last' ? (C.defaults?.lastEvalQs || []).map(q => ({ ...q })) : [{ text: '', type: 'rate', req: true }];
    draw();
  },
  'eval-max': b => { W.evalMax = +b.dataset.v; draw(); },
  'q-type': b => { W.evalQs[+b.dataset.i].type = b.dataset.v; draw(); },
  'q-file': () => $('#qFile').click(),
  async 'q-paste'() {
    const text = await EI.pasteDialog();
    if (text == null) return;
    try { await applyImport(EI.questionsFromText(text)); } catch (e) { toast(e.message, 6000); }
  },
  'q-add': () => { W.evalQs = [...(W.evalQs || []), { text: '', type: 'rate', req: true }]; draw(); $(`[data-q="${W.evalQs.length - 1}"][data-qk="text"]`)?.focus(); },
  'q-del': b => { W.evalQs.splice(+b.dataset.i, 1); draw(); }
};

function useSheet(t, idx) {
  W.sheetIdx = idx;
  W.headers = t.headers;
  W.raw = t.rows;
  W.mapping = I.guessMapping(t.headers);
  W.edits = {}; W.removed = []; W.pvIndex = 0;
  rowsCache = null;
  save();
}

function bind() {
  const v = C.view;
  v.onclick = e => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    if (b.tagName === 'A') e.preventDefault();
    const fn = ACT[b.dataset.act];
    if (fn) { if (b.dataset.act !== 'restart-now') askResume = false; fn(b, e); save(); }
  };
  v.onkeydown = e => { if (e.key === 'Enter' && e.target.id === 'drop') $('#listFile').click(); };
  v.oninput = e => {
    const el = e.target;
    if (el.dataset.bind) {
      const k = el.dataset.bind;
      W[k] = el.type === 'checkbox' ? el.checked : (k === 'dpi' ? +el.value : el.value);
      if (k === 'line') rowsCache = null;
      save(); refreshNext();
      if (k === 'dpi' || k === 'numFmt') return schedulePreview();
      schedulePreview();
    } else if (el.dataset.logoName) { W.logos[+el.dataset.logoName].name = el.value; save(); }
    else if (el.dataset.q !== undefined && el.dataset.qk === 'text') { W.evalQs[+el.dataset.q].text = el.value; save(); refreshNext(); }
  };
  v.onchange = async e => {
    const el = e.target;
    if (el.dataset.map) { W.mapping[el.dataset.map] = el.value; rowsCache = null; save(); draw(); return; }
    if (el.dataset.logoSize) { W.logos[+el.dataset.logoSize].size = el.value; save(); schedulePreview(); return; }
    if (el.dataset.actMax !== undefined) { if (el.value) { W.evalMax = +el.value; save(); draw(); } return; }
    if (el.dataset.q !== undefined && el.dataset.qk !== 'text') {
      const q = W.evalQs[+el.dataset.q];
      if (el.dataset.qk === 'type') q.type = el.value; else q.req = el.checked;
      save(); return;
    }
    if (el.dataset.edit) {
      const [i, k] = el.dataset.edit.split(':');
      W.edits[i] = { ...(W.edits[i] || {}), [k]: el.value.trim() };
      rowsCache = null; save(); draw(); return;
    }
    if (el.id === 'sigFile' && el.files[0]) { W.signature = await imageFileToDataUrl(el.files[0], 700); save(); draw(); }
    if (el.id === 'logoFile') {
      for (const f of el.files) W.logos.push({ name: f.name.replace(/\.[^.]+$/, ''), img: await imageFileToDataUrl(f, 500), pos: W.logos.length ? 2 : 1, size: 'm' });
      save(); draw();
    }
    if (el.id === 'listFile' && el.files[0]) await loadListFile(el.files[0]);
    if (el.id === 'qFile' && el.files[0]) {
      try { await applyImport(await EI.questionsFromFile(el.files[0])); } catch (e) { toast(e.message, 7000); }
      el.value = '';
    }
  };
  // ค่าของ select ที่ใส่ด้วย HTML
  for (const f of I.MAP_FIELDS) { const s = $('#m-' + f.key); if (s) s.value = W.mapping[f.key] || ''; }
  const drop = $('#drop');
  if (drop) {
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) loadListFile(e.dataTransfer.files[0]); };
  }
}

async function applyImport(r) {
  const has = (W.evalQs || []).some(q => q.text.trim());
  const how = await EI.reviewImport(r, has);
  if (!how) return;
  W.evalQs = how === 'append' ? [...(W.evalQs || []).filter(q => q.text.trim()), ...r.qs] : r.qs;
  if (r.max) W.evalMax = r.max;
  save(); draw();
  toast(`นำเข้าแล้ว ${r.qs.length} ข้อ`);
}

async function loadListFile(file) {
  try {
    const sheets = await I.readFile(file);
    if (!sheets.length) throw new Error('ไม่พบข้อมูลในไฟล์');
    W.fileName = file.name;
    W.sheets = sheets.length > 1 ? sheets : null;
    const best = Math.max(0, sheets.findIndex(s => s.rows.length));
    useSheet(sheets[best], best);
    save(); draw();
    toast(`อ่านไฟล์แล้ว ${W.raw.length} แถว`);
  } catch (e) { toast('อ่านไฟล์ไม่ได้: ' + e.message, 6000); }
}

/* ---------- บันทึกและส่งออก ---------- */
async function persistJob() {
  const { rows } = getRows();
  const tpl = tplOf(W.tplId);
  // เก็บเฉพาะคอลัมน์ที่ใช้จริง (กันข้อมูลอื่นในไฟล์ เช่น เลขประจำตัว เบอร์โทร หลุดไปหน้าค้นหา)
  const used = new Set(Object.values(W.mapping).filter(Boolean));
  for (const m of W.line.matchAll(/\{([^}]+)\}/g)) if (W.headers.includes(m[1].trim())) used.add(m[1].trim());
  const headers = W.headers.filter(h => used.has(h));
  const raw = W.raw.map(r => Object.fromEntries(headers.map(h => [h, r[h] ?? ''])));
  const job = {
    ...jobFromW(), type: W.type, tplName: tpl?.name || '', count: rows.length,
    raw, headers, mapping: W.mapping, edits: W.edits, removed: W.removed,
    method: W.method, sheetUrl: W.sheetUrl, fileName: W.fileName, publish: !!W.publish,
    split: W.split, group: W.group, fmt: W.fmt, dpi: W.dpi,
    evalOn: !!W.evalOn, evalQs: W.evalOn ? (W.evalQs || []).filter(q => q.text.trim()) : (W.evalQs || []), evalClose: W.evalClose || '', evalMax: W.evalMax || 5
  };
  if (W.ownerUid) { job.ownerUid = W.ownerUid; job.ownerName = W.ownerName || ''; }
  if (W.jobId) job.id = W.jobId;
  W.jobId = await db.saveJob(job);
  const d = { ...(C.defaults || {}), school: W.school, signerName: W.signerName, signerTitle: W.signerTitle, signature: W.signature, logos: W.logos, lastTplId: W.tplId };
  if (W.evalOn) { d.lastEvalQs = job.evalQs; d.lastEvalMax = job.evalMax; }
  await db.saveDefaults(d);
  C.defaults = d;
  if (tpl) { await db.touchTemplate(tpl.id); tpl.lastUsed = Date.now(); }
  save();
}

async function doExport() {
  if (busy || !canNext(8)[0]) return;
  busy = true; refreshNext();
  const box = $('#exp');
  box.innerHTML = '<div class="progress"><div id="expBar"></div></div><span id="expTxt" class="hint" style="margin:0"></span>';
  const bar = $('#expBar'), txt = $('#expTxt');
  box.classList.remove('hidden');
  try {
    const { rows } = getRows();
    const tpl = tplOf(W.tplId);
    txt.textContent = 'กำลังเตรียมแม่แบบ…';
    const [bg] = await Promise.all([db.getTemplateBg(tpl.id), R.ensureFonts()]);
    const job = jobFromW();
    const assets = await R.loadAssets(bg, job);
    const n = await X.exportCertificates(tpl, assets, job, rows, { split: W.split, group: W.group, fmt: W.fmt, dpi: W.dpi || 200 }, p => {
      bar.style.width = Math.round(p * 100) + '%';
      txt.textContent = `กำลังสร้าง ${Math.round(p * rows.length)} / ${rows.length} ใบ`;
    });
    txt.textContent = n > 1 ? `ได้ ${n} ไฟล์ รวมอยู่ในไฟล์ ZIP` : 'ดาวน์โหลดไฟล์เรียบร้อย';
    let saved = true;
    W.done = true;
    try { await persistJob(); } catch (e) { saved = false; toast('ดาวน์โหลดแล้ว แต่บันทึกงานไม่สำเร็จ: ' + e.message, 6000); }
    box.innerHTML = `<div class="memo" style="flex-direction:column;align-items:stretch;gap:12px;padding:18px">
      <b style="font-size:18px">✓ สร้างเกียรติบัตรเสร็จแล้ว</b>
      <span>${esc(txt.textContent)}${saved ? ' · บันทึกงานไว้แล้ว' : ''}${W.publish ? ' · นักเรียนค้นหาได้แล้ว' : ''}</span>
      <div style="display:flex;flex-wrap:wrap;gap:8px">
        <a href="#/" class="btn btn-p">🏠 กลับหน้ารวม</a>
        <button class="btn" data-act="restart-now">สร้างงานใหม่</button>
        <a href="#/jobs" class="btn">ดูงานที่บันทึกไว้</a>
        <button class="btn" data-act="export">ดาวน์โหลดอีกครั้ง</button>
      </div></div>`;
  } catch (e) {
    console.error(e);
    txt.textContent = 'สร้างไฟล์ไม่สำเร็จ: ' + e.message;
  }
  busy = false; refreshNext();
}
