// จุดเริ่มต้นของฝั่งครู: ตรวจ PIN แล้วเปิดเมนูต่างๆ
import { db, isDemo } from './db.js';
import { $, esc, ICON } from './ui.js';
import { viewCreate, clearWizard } from './wizard.js';
import { viewTemplates, viewTplEditor } from './templates.js';
import { viewJobs } from './jobs.js';

const root = $('#app');

const ctx = {
  view: null, templates: [], defaults: null,
  go(h) { if (location.hash === h) route(); else location.hash = h; },
  async reloadTemplates() { ctx.templates = await db.listTemplates(); },
  newWizard() { clearWizard(); }
};

function shell() {
  root.innerHTML = `
  ${isDemo ? '<div class="demo-bar">โหมดทดลอง: ข้อมูลเก็บในเบราว์เซอร์เครื่องนี้เท่านั้น ใส่ firebaseConfig ใน js/config.js เพื่อใช้งานจริง</div>' : ''}
  <header class="top"><div class="top-in">
    <div class="brand"><div class="brand-ic">${ICON.medal}</div><div><div class="brand-t">ระบบสร้างเกียรติบัตร</div><div class="brand-s" id="schoolName"></div></div></div>
    <nav class="nav" aria-label="เมนูหลัก">
      <a href="#/create" data-r="create">สร้างเกียรติบัตร</a>
      <a href="#/templates" data-r="templates">ตั้งค่าแม่แบบ</a>
      <a href="#/jobs" data-r="jobs">งานที่บันทึกไว้</a>
      <a href="search.html" target="_blank" rel="noopener">หน้าค้นหาสำหรับนักเรียน ↗</a>
      <button class="btn btn-s" id="lockBtn" style="margin-left:4px">${ICON.lock} ล็อก</button>
    </nav></div></header>
  <main id="view"></main>`;
  ctx.view = $('#view');
  $('#lockBtn').onclick = async () => { await db.lock(); location.reload(); };
}

async function route() {
  const h = location.hash.replace(/^#\/?/, '') || 'create';
  const [page, sub, id] = h.split('/');
  document.querySelectorAll('.nav a[data-r]').forEach(a => a.classList.toggle('on', a.dataset.r === page));
  $('#schoolName').textContent = ctx.defaults?.school || '';
  ctx.view.onclick = ctx.view.oninput = ctx.view.onchange = ctx.view.onkeydown = null;
  try {
    if (page === 'templates' && sub === 'new') await viewTplEditor(ctx, null);
    else if (page === 'templates' && sub === 'edit') await viewTplEditor(ctx, id);
    else if (page === 'templates') await viewTemplates(ctx);
    else if (page === 'jobs') await viewJobs(ctx);
    else await viewCreate(ctx);
  } catch (e) {
    console.error(e);
    ctx.view.innerHTML = `<div class="err">เกิดข้อผิดพลาด: ${esc(e.message)}</div>`;
  }
}

function pinScreen(setup, msg = '') {
  root.innerHTML = `<div class="pin-wrap"><form class="pin-card" id="pinForm">
    <div class="brand" style="justify-content:center"><div class="brand-ic">${ICON.medal}</div><div class="brand-t">ระบบสร้างเกียรติบัตร</div></div>
    ${setup ? `<h1 style="margin:0;font-size:22px">ตั้ง PIN ผู้ดูแล</h1>
      <p class="hint" style="margin:0">ตั้งครั้งเดียว ครูที่จะสร้างเกียรติบัตรต้องใส่ PIN นี้ · ใช้อย่างน้อย 6 ตัว</p>
      <label class="lbl" for="p1" style="text-align:left;margin:0">PIN</label><input id="p1" class="inp pin-inp" type="password" inputmode="numeric" autocomplete="new-password" required>
      <label class="lbl" for="p2" style="text-align:left;margin:0">พิมพ์ PIN อีกครั้ง</label><input id="p2" class="inp pin-inp" type="password" inputmode="numeric" autocomplete="new-password" required>`
    : `<h1 style="margin:0;font-size:22px">ใส่ PIN เพื่อเข้าใช้งาน</h1>
      <label class="lbl hidden" for="p1">PIN</label><input id="p1" class="inp pin-inp" type="password" inputmode="numeric" autocomplete="current-password" required aria-label="PIN">
      <p class="hint" style="margin:0">ใส่ครั้งเดียว เครื่องนี้จะจำไว้จนกว่าจะกด "ล็อก"</p>`}
    <div id="pinMsg">${msg ? `<div class="err">${esc(msg)}</div>` : ''}</div>
    <button class="btn btn-p" style="min-height:52px">${setup ? 'ตั้ง PIN และเข้าใช้งาน' : 'เข้าใช้งาน'}</button>
    <a href="search.html" class="hint">นักเรียนค้นหาเกียรติบัตร คลิกที่นี่</a>
  </form></div>`;
  $('#p1').focus();
  $('#pinForm').onsubmit = async e => {
    e.preventDefault();
    const p1 = $('#p1').value.trim();
    const btn = e.target.querySelector('button');
    if (setup) {
      if (p1.length < 6) return pinScreen(true, 'PIN ต้องมีอย่างน้อย 6 ตัว');
      if (p1 !== $('#p2').value.trim()) return pinScreen(true, 'PIN สองช่องไม่ตรงกัน');
    }
    btn.disabled = true; btn.textContent = 'กำลังตรวจ…';
    const ok = setup ? await db.setupPin(p1).catch(() => false) : await db.unlock(p1);
    if (ok) start(); else pinScreen(setup, setup ? 'ตั้ง PIN ไม่สำเร็จ (อาจมีคนตั้งไว้แล้ว ลองรีเฟรชหน้า)' : 'PIN ไม่ถูกต้อง');
  };
}

async function start() {
  shell();
  ctx.view.innerHTML = '<p class="hint">กำลังโหลด…</p>';
  [ctx.defaults] = await Promise.all([db.getDefaults(), ctx.reloadTemplates()]);
  window.addEventListener('hashchange', route);
  route();
}

(async function boot() {
  root.innerHTML = '<div class="pin-wrap"><p class="hint">กำลังเชื่อมต่อ…</p></div>';
  try {
    await db.init();
    if (!(await db.pinIsSet())) return pinScreen(true);
    if (!(await db.isUnlocked())) return pinScreen(false);
    start();
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="pin-wrap"><div class="pin-card"><h1 style="margin:0;font-size:22px">เชื่อมต่อ Firebase ไม่ได้</h1>
      <div class="err" style="text-align:left">${esc(e.message)}</div>
      <p class="hint" style="text-align:left">ตรวจว่า firebaseConfig ใน js/config.js ถูกต้อง และเปิด Authentication › Anonymous แล้ว (ดูขั้นตอนใน README)</p></div></div>`;
  }
})();
