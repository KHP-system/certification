// จุดเริ่มต้นของฝั่งครู: เข้าสู่ระบบด้วยอีเมล แล้วเปิดเมนูต่างๆ
import { db, isDemo, authMsg } from './db.js';
import { $, esc, ICON, toast } from './ui.js';
import { viewCreate, clearWizard } from './wizard.js';
import { viewTemplates, viewTplEditor } from './templates.js';
import { viewJobs } from './jobs.js';
import { viewHome } from './home.js';
import { viewSignin } from './signin.js';
import { viewEvalResults } from './evalresults.js';
import { viewAdmin } from './admin.js';

const root = $('#app');
let started = false;

const ctx = {
  view: null, templates: [], defaults: null,
  get me() { return db.me; },
  get isAdmin() { return db.isAdmin; },
  go(h) { if (location.hash === h) route(); else location.hash = h; },
  async reloadTemplates() { ctx.templates = await db.listTemplates(); },
  newWizard() { clearWizard(); },
  async refreshBadge() {
    const n = await db.pendingCount();
    const b = $('#pendBadge');
    if (b) { b.textContent = n; b.classList.toggle('hidden', !n); }
  }
};

function shell() {
  const me = db.me;
  root.innerHTML = `
  ${isDemo ? '<div class="demo-bar">โหมดทดลอง: ข้อมูลเก็บในเบราว์เซอร์เครื่องนี้เท่านั้น ใส่ firebaseConfig ใน js/config.js เพื่อใช้งานจริง</div>' : ''}
  <header class="top"><div class="top-in">
    <div class="brand"><div class="brand-ic">${ICON.medal}</div><div><div class="brand-t">ระบบสร้างเกียรติบัตร</div><div class="brand-s" id="schoolName"></div></div></div>
    <nav class="nav" aria-label="เมนูหลัก">
      <a href="#/" data-r="home">หน้ารวม</a>
      <a href="#/create" data-r="create">สร้างเกียรติบัตร</a>
      <a href="#/signin" data-r="signin">ใบลงเวลา</a>
      <a href="#/jobs" data-r="jobs">งานที่บันทึกไว้</a>
      <a href="#/templates" data-r="templates">ตั้งค่าแม่แบบ</a>
      ${db.isAdmin ? '<a href="#/admin" data-r="admin">จัดการครู <span id="pendBadge" class="nbadge hidden">0</span></a>' : ''}
      <div class="umenu">
        <button class="ubtn" id="ubtn" aria-expanded="false" aria-haspopup="true"><span class="uav">${esc((me.name || me.email || '?').replace(/^(นาย|นางสาว|นาง|ครู)/, '').trim().charAt(0) || '?')}</span><span class="uname">${esc(shortName(me.name || me.email))}</span> ▾</button>
        <div class="udrop hidden" id="udrop" role="menu">
          <div style="padding:8px 10px"><b>${esc(me.name || '')}</b><div class="hint" style="margin:0">${esc(me.email)} · ${db.isAdmin ? 'ผู้ดูแล' : 'ครู'}</div></div>
          <button role="menuitem" data-um="name">เปลี่ยนชื่อที่แสดง</button>
          <button role="menuitem" data-um="pw">เปลี่ยนรหัสผ่าน</button>
          <button role="menuitem" data-um="out" style="color:var(--red)">ออกจากระบบ</button>
        </div></div>
    </nav></div></header>
  <main id="view"></main>`;
  ctx.view = $('#view');
  const drop = $('#udrop'), ub = $('#ubtn');
  ub.onclick = e => { e.stopPropagation(); const open = drop.classList.toggle('hidden'); ub.setAttribute('aria-expanded', String(!open)); };
  document.addEventListener('click', () => { drop.classList.add('hidden'); ub.setAttribute('aria-expanded', 'false'); });
  drop.onclick = async e => {
    const b = e.target.closest('[data-um]');
    if (!b) return;
    if (b.dataset.um === 'out') { await db.logout(); location.hash = ''; location.reload(); }
    if (b.dataset.um === 'name') nameDialog();
    if (b.dataset.um === 'pw') pwDialog();
  };
  ctx.refreshBadge();
}
const shortName = s => String(s || '').replace(/^(นาย|นางสาว|นาง|ครู)\s*/, '').split(/\s+/)[0].slice(0, 16);

async function route() {
  const h = location.hash.replace(/^#\/?/, '') || 'home';
  const [page, sub, id] = h.split('/');
  document.querySelectorAll('.nav a[data-r]').forEach(a => a.classList.toggle('on', a.dataset.r === (page === 'eval' ? 'jobs' : page)));
  $('#schoolName').textContent = ctx.defaults?.school || 'โรงเรียนคลองหาดพิทยาคม';
  ctx.view.onclick = ctx.view.oninput = ctx.view.onchange = ctx.view.onkeydown = ctx.view.onsubmit = null;
  try {
    if (page === 'templates' && sub === 'new') await viewTplEditor(ctx, null);
    else if (page === 'templates' && sub === 'edit') await viewTplEditor(ctx, id);
    else if (page === 'templates') await viewTemplates(ctx);
    else if (page === 'jobs') await viewJobs(ctx);
    else if (page === 'eval' && sub) await viewEvalResults(ctx, sub);
    else if (page === 'signin') await viewSignin(ctx, sub);
    else if (page === 'create') await viewCreate(ctx);
    else if (page === 'admin' && ctx.isAdmin) await viewAdmin(ctx);
    else await viewHome(ctx);
    window.scrollTo(0, 0);
  } catch (e) {
    console.error(e);
    ctx.view.innerHTML = `<div class="err">เกิดข้อผิดพลาด: ${esc(e.message)}</div>`;
  }
}

/* ---------- หน้าต่างเล็ก: เปลี่ยนชื่อ / รหัสผ่าน ---------- */
function modal(html, onSubmit) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<form class="modal">${html}<div data-err></div>
    <div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" class="btn" data-x>ยกเลิก</button><button class="btn btn-p">บันทึก</button></div></form>`;
  document.body.appendChild(bg);
  bg.querySelector('input')?.focus();
  bg.querySelector('[data-x]').onclick = () => bg.remove();
  bg.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    const err = bg.querySelector('[data-err]');
    try { const msg = await onSubmit(bg); if (msg) { err.innerHTML = `<div class="err">${esc(msg)}</div>`; return; } bg.remove(); }
    catch (x) { err.innerHTML = `<div class="err">${esc(authMsg(x))}</div>`; }
  };
}
function nameDialog() {
  modal(`<h2 style="margin:0;font-size:20px">เปลี่ยนชื่อที่แสดง</h2>
    <div><label class="lbl" for="nm">ชื่อ-นามสกุล</label><input id="nm" class="inp" value="${esc(db.me.name || '')}"></div>`, async bg => {
    const v = bg.querySelector('#nm').value.trim();
    if (!v) return 'พิมพ์ชื่อก่อน';
    await db.updateMyName(v);
    toast('เปลี่ยนชื่อแล้ว (งานที่บันทึกต่อจากนี้จะใช้ชื่อใหม่)');
    shell(); route();
  });
}
function pwDialog() {
  modal(`<h2 style="margin:0;font-size:20px">เปลี่ยนรหัสผ่าน</h2>
    <div><label class="lbl" for="p0">รหัสผ่านเดิม</label><input id="p0" class="inp" type="password" autocomplete="current-password"></div>
    <div><label class="lbl" for="p1">รหัสผ่านใหม่ (อย่างน้อย 8 ตัว)</label><input id="p1" class="inp" type="password" autocomplete="new-password"></div>
    <div><label class="lbl" for="p2">พิมพ์รหัสผ่านใหม่อีกครั้ง</label><input id="p2" class="inp" type="password" autocomplete="new-password"></div>`, async bg => {
    const [a, b, c] = ['#p0', '#p1', '#p2'].map(s => bg.querySelector(s).value);
    if (b.length < 8) return 'รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัว';
    if (b !== c) return 'รหัสผ่านใหม่สองช่องไม่ตรงกัน';
    await db.changePassword(a, b);
    toast('เปลี่ยนรหัสผ่านแล้ว');
  });
}

/* ---------- หน้าเข้าสู่ระบบ / สมัคร / ลืมรหัส ---------- */
const BRAND = `<div class="brand" style="justify-content:center"><div class="brand-ic">${ICON.medal}</div><div style="text-align:left"><div class="brand-t">ระบบสร้างเกียรติบัตร</div><div class="brand-s">สำหรับครู · โรงเรียนคลองหาดพิทยาคม</div></div></div>`;
function authScreen(mode = 'login', msg = '', email = '') {
  const tab = (m, t) => `<button type="button" role="tab" class="tab ${mode === m ? 'on' : ''}" aria-selected="${mode === m}" data-m="${m}">${t}</button>`;
  const err = msg ? `<div class="err">${esc(msg)}</div>` : '';
  let body;
  if (mode === 'login') body = `
    <div><label class="lbl" for="em">อีเมล</label><input id="em" class="inp" type="email" autocomplete="email" value="${esc(email)}" required></div>
    <div><label class="lbl" for="pw">รหัสผ่าน</label><input id="pw" class="inp" type="password" autocomplete="current-password" required></div>
    ${err}<button class="btn btn-p" style="min-height:52px">เข้าสู่ระบบ</button>
    <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:4px"><button type="button" class="linkbtn" data-m="forgot">ลืมรหัสผ่าน?</button><button type="button" class="linkbtn" data-m="reg">ยังไม่มีบัญชี? สมัคร</button></div>`;
  else if (mode === 'reg') body = `
    <div><label class="lbl" for="nm">ชื่อ-นามสกุล</label><input id="nm" class="inp" autocomplete="name" placeholder="เช่น นางสาวนัทจรินทร์ ชาวสวน" required>
      <p class="hint" style="margin:4px 0 0;text-align:left">ใช้แสดงในระบบ เช่น เจ้าของงาน</p></div>
    <div><label class="lbl" for="em">อีเมล</label><input id="em" class="inp" type="email" autocomplete="email" value="${esc(email)}" required></div>
    <div><label class="lbl" for="pw">รหัสผ่าน (อย่างน้อย 8 ตัว)</label><input id="pw" class="inp" type="password" autocomplete="new-password" required></div>
    <div><label class="lbl" for="pw2">พิมพ์รหัสผ่านอีกครั้ง</label><input id="pw2" class="inp" type="password" autocomplete="new-password" required></div>
    ${err}<button class="btn btn-p" style="min-height:52px">สมัครบัญชี</button>
    <p class="hint" style="margin:0">สมัครแล้วรอผู้ดูแลอนุมัติ จึงจะเริ่มใช้งานได้</p>`;
  else if (mode === 'forgot') body = `
    <h1 style="margin:0;font-size:20px">ลืมรหัสผ่าน</h1><p class="hint" style="margin:0">ระบบจะส่งลิงก์ตั้งรหัสผ่านใหม่ไปที่อีเมลของครู</p>
    <div><label class="lbl" for="em">อีเมลที่ใช้สมัคร</label><input id="em" class="inp" type="email" autocomplete="email" value="${esc(email)}" required></div>
    ${err}<button class="btn btn-p" style="min-height:52px">ส่งลิงก์ตั้งรหัสใหม่</button>
    <button type="button" class="linkbtn" data-m="login">← กลับไปหน้าเข้าสู่ระบบ</button>`;
  else body = `<div class="memo" style="justify-content:center">✓ ส่งลิงก์แล้ว</div>
    <p style="margin:0">เปิดอีเมล <b>${esc(email)}</b> แล้วกดลิงก์เพื่อตั้งรหัสผ่านใหม่ (ถ้าไม่เจอ ดูในโฟลเดอร์จดหมายขยะ)</p>
    <button type="button" class="btn" data-m="login">กลับไปหน้าเข้าสู่ระบบ</button>`;
  root.innerHTML = `<div class="pin-wrap">${isDemo ? '<div class="demo-bar" style="position:fixed;top:0;left:0;right:0">โหมดทดลอง</div>' : ''}<form class="pin-card" id="af" style="max-width:440px;text-align:left">
    ${BRAND}
    ${mode === 'login' || mode === 'reg' ? `<div class="tabs" role="tablist" style="display:grid;grid-template-columns:1fr 1fr">${tab('login', 'เข้าสู่ระบบ')}${tab('reg', 'สมัครบัญชีครู')}</div>` : ''}
    ${body}
    <a href="index.html" class="hint" style="text-align:center">← หน้าแรก (เลือกครู / นักเรียน)</a>
  </form></div>`;
  const f = $('#af');
  (f.querySelector('#nm') || f.querySelector('#em'))?.focus();
  f.onclick = e => { const b = e.target.closest('[data-m]'); if (b) authScreen(b.dataset.m, '', f.querySelector('#em')?.value || email); };
  f.onsubmit = async e => {
    e.preventDefault();
    const btn = f.querySelector('.btn-p');
    const em = f.querySelector('#em')?.value.trim();
    btn.disabled = true; btn.textContent = 'กำลังดำเนินการ…';
    try {
      if (mode === 'login') { await db.login(em, f.querySelector('#pw').value); }
      else if (mode === 'reg') {
        const nm = f.querySelector('#nm').value.trim(), pw = f.querySelector('#pw').value;
        if (!nm) return authScreen('reg', 'พิมพ์ชื่อ-นามสกุลก่อน', em);
        if (pw.length < 8) return authScreen('reg', 'รหัสผ่านต้องมีอย่างน้อย 8 ตัว', em);
        if (pw !== f.querySelector('#pw2').value) return authScreen('reg', 'รหัสผ่านสองช่องไม่ตรงกัน', em);
        pendingName = nm;
        await db.register(nm, em, pw);
        pendingName = '';
        await afterLogin();
      } else if (mode === 'forgot') { await db.resetPassword(em); authScreen('sent', '', em); }
    } catch (x) { authScreen(mode, authMsg(x), em); }
  };
}
let pendingName = '';

function infoScreen(icon, title, text, buttons) {
  root.innerHTML = `<div class="pin-wrap"><div class="pin-card" style="max-width:460px">
    <div style="font-size:44px;line-height:1">${icon}</div>
    <h1 style="margin:0;font-size:22px">${title}</h1><p style="margin:0;color:#3D4654;line-height:1.6">${text}</p>
    <div class="stack" style="gap:8px">${buttons}</div></div></div>`;
  root.onclick = async e => {
    const b = e.target.closest('[data-i]');
    if (!b) return;
    if (b.dataset.i === 'again') { b.disabled = true; await afterLogin(); }
    if (b.dataset.i === 'out') { await db.logout(); }
    if (b.dataset.i === 'create') { b.disabled = true; await db.createProfile(pendingName); await afterLogin(); }
  };
}

async function afterLogin() {
  const me = await db.loadMe();
  if (!me) return authScreen('login');
  root.onclick = null;
  const out = '<button class="btn" data-i="out">ออกจากระบบ</button>';
  if (me.role === 'none') {
    if (pendingName) { await db.createProfile(pendingName); return afterLogin(); }
    return infoScreen('👋', 'ยังไม่ได้ส่งคำขอใช้งาน', `บัญชี ${esc(me.email)} ยังไม่มีข้อมูลครูในระบบ กดส่งคำขอเพื่อให้ผู้ดูแลอนุมัติ`,
      `<button class="btn btn-p" data-i="create">ส่งคำขอใช้งาน</button>${out}`);
  }
  if (me.role === 'pending') return infoScreen('⏳', 'สมัครเรียบร้อย รอผู้ดูแลอนุมัติ',
    `บัญชี <b>${esc(me.name)}</b> (${esc(me.email)}) ส่งไปให้ผู้ดูแลระบบแล้ว<br>เมื่ออนุมัติแล้ว กด "ตรวจอีกครั้ง" เพื่อเข้าใช้งาน`,
    `<button class="btn btn-p" data-i="again">ตรวจอีกครั้ง</button>${out}`);
  if (me.role === 'rejected') return infoScreen('🚫', 'คำขอใช้งานไม่ได้รับอนุมัติ', 'ติดต่อผู้ดูแลระบบของโรงเรียน ถ้าคิดว่าเกิดข้อผิดพลาด', out);
  if (me.disabled) return infoScreen('🔒', 'บัญชีนี้ถูกปิดการใช้งาน', 'งานที่เคยทำไว้ยังอยู่ครบ ติดต่อผู้ดูแลระบบเพื่อเปิดใช้งานอีกครั้ง', out);
  return start();
}

async function start() {
  shell();
  ctx.view.innerHTML = '<p class="hint">กำลังโหลด…</p>';
  [ctx.defaults] = await Promise.all([db.getDefaults(), ctx.reloadTemplates()]);
  if (!started) { window.addEventListener('hashchange', route); started = true; }
  route();
}

(async function boot() {
  root.innerHTML = '<div class="pin-wrap"><p class="hint">กำลังเชื่อมต่อ…</p></div>';
  try {
    await db.init();
    let first = true;
    db.onAuth(async u => {
      if (!u) { if (!first || !started) authScreen('login'); first = false; return; }
      first = false;
      if (pendingName) return;            // กำลังสมัคร: รอสร้างข้อมูลครูก่อน
      await afterLogin();
    });
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="pin-wrap"><div class="pin-card"><h1 style="margin:0;font-size:22px">เชื่อมต่อ Firebase ไม่ได้</h1>
      <div class="err" style="text-align:left">${esc(e.message)}</div>
      <p class="hint" style="text-align:left">ตรวจว่า firebaseConfig ใน js/config.js ถูกต้อง และเปิด Authentication › Email/Password แล้ว</p></div></div>`;
  }
})();
