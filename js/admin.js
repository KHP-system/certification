// หน้าจัดการครู (เฉพาะผู้ดูแล): อนุมัติ · บทบาท · ปิดการใช้งาน · ย้ายงานเดิม · สำรองข้อมูล
import { db } from './db.js';
import { esc, toast, confirmBox, fmtDate } from './ui.js';
import { download } from './exporter.js';

export async function viewAdmin(ctx) {
  ctx.view.innerHTML = '<p class="hint">กำลังโหลด…</p>';
  const [users, un] = await Promise.all([db.listUsers(), db.unclaimed()]);
  const jobs = await db.listJobs(true).catch(() => []);
  const count = uid => jobs.filter(j => j.ownerUid === uid).length;
  const pending = users.filter(u => u.role === 'pending');
  const active = users.filter(u => u.role === 'teacher' || u.role === 'admin');
  const rejected = users.filter(u => u.role === 'rejected');
  const nUn = un.jobs.length + un.signins.length + un.templates.length;
  const me = db.me;

  ctx.view.innerHTML = `
  <div><h1 style="margin:0;font-size:26px">จัดการครู</h1><p class="hint">เฉพาะผู้ดูแลเห็นหน้านี้ · อนุมัติครูที่สมัครเข้ามา และกำหนดว่าใครเป็นผู้ดูแล</p></div>

  ${nUn || un.defaults ? `<section class="card stack" style="gap:10px;border-color:#9DB2EA;background:#F5F8FF">
    <h2 style="margin:0;font-size:19px">ย้ายงานจากระบบเดิม (PIN) มาเป็นของบัญชีนี้</h2>
    <p style="margin:0">พบงานเดิมที่ยังไม่มีเจ้าของ: งานเกียรติบัตร ${un.jobs.length} งาน · ใบลงเวลา ${un.signins.length} ใบ · แม่แบบ ${un.templates.length} แบบ${un.defaults ? ' · ค่าผู้ลงนาม/โลโก้ล่าสุด' : ''}</p>
    <p class="hint" style="margin:0">กดครั้งเดียว ทั้งหมดจะเป็นของ ${esc(me.name)} ข้อมูลไม่หาย นักเรียนยังค้นหาได้เหมือนเดิม · แนะนำให้กด "สำรองข้อมูล" ด้านล่างก่อน</p>
    <div id="mprog" class="hidden progress"><div id="mbar"></div></div>
    <div><button class="btn btn-p" data-act="claim">ย้ายมาเป็นของฉัน</button></div>
  </section>` : ''}

  <section class="card stack" style="gap:12px;${pending.length ? 'border-color:#F0C36D;background:#FFFBF2' : ''}">
    <h2 style="margin:0;font-size:19px">รออนุมัติ (${pending.length})</h2>
    ${pending.length ? pending.map(u => `<div class="hub-row" style="background:#fff;border:1px solid var(--line);border-radius:10px;padding:12px 16px">
      <div style="flex:1 1 280px;min-width:0"><b>${esc(u.name)}</b><div class="hint" style="margin:0">${esc(u.email)} · สมัครเมื่อ ${fmtDate(u.createdAt)}</div></div>
      <button class="btn btn-p" data-act="approve" data-v="${u.id}">อนุมัติ</button>
      <button class="btn btn-d" data-act="reject" data-v="${u.id}">ไม่อนุมัติ</button></div>`).join('') : '<p class="hint" style="margin:0">ไม่มีครูรออนุมัติ</p>'}
  </section>

  <section class="card stack" style="gap:12px">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><h2 style="margin:0;font-size:19px">ครูในระบบ (${active.length})</h2>
      <p class="hint" style="margin:0">ผู้ดูแลเห็นและแก้งานของครูทุกคนได้ · มีผู้ดูแลได้หลายคน</p></div>
    <div style="overflow-x:auto"><table class="res-t" style="min-width:720px">
      <thead><tr><th scope="col">ชื่อ</th><th scope="col">อีเมล</th><th scope="col" style="width:80px">งาน</th><th scope="col" style="width:150px">บทบาท</th><th scope="col" style="width:150px">การใช้งาน</th></tr></thead>
      <tbody>${active.map(u => {
        const self = u.id === me.uid;
        return `<tr><td><b>${esc(u.name)}</b>${self ? ' <span class="hint">(ฉัน)</span>' : ''}${u.disabled ? ' <span class="pill bad" style="font-size:12px">ปิดอยู่</span>' : ''}</td>
          <td>${esc(u.email)}</td><td>${count(u.id)}</td>
          <td>${self ? '<span class="pill" style="background:#E8EDFA;color:#1E3A8A">ผู้ดูแล</span>'
            : `<button class="btn btn-s" data-act="role" data-v="${u.id}" style="${u.role === 'admin' ? 'background:#E8EDFA;border-color:#1E3A8A;color:#1E3A8A' : ''}">${u.role === 'admin' ? 'ผู้ดูแล' : 'ครู'} ⇄</button>`}</td>
          <td>${self ? '' : `<button class="btn btn-s ${u.disabled ? '' : 'btn-d'}" data-act="off" data-v="${u.id}">${u.disabled ? 'เปิดใช้งาน' : 'ปิดการใช้งาน'}</button>`}</td></tr>`;
      }).join('')}</tbody></table></div>
    <p class="hint" style="margin:0">กดปุ่มบทบาทเพื่อสลับ ครู ⇄ ผู้ดูแล · ปิดการใช้งาน = เข้าระบบไม่ได้ แต่งานและเกียรติบัตรที่เคยทำยังอยู่ นักเรียนยังค้นหาได้</p>
    ${rejected.length ? `<details><summary class="hint" style="cursor:pointer">ไม่อนุมัติไปแล้ว (${rejected.length})</summary>
      <div class="stack" style="gap:6px;margin-top:8px">${rejected.map(u => `<div class="hub-row" style="padding:8px 0"><span style="flex:1">${esc(u.name)} · ${esc(u.email)}</span><button class="btn btn-s" data-act="approve" data-v="${u.id}">อนุมัติ</button></div>`).join('')}</div></details>` : ''}
  </section>

  <section class="card stack" style="gap:10px">
    <h2 style="margin:0;font-size:19px">สำรองข้อมูล</h2>
    <p style="margin:0">ดาวน์โหลดข้อมูลทั้งหมด (งาน ใบลงเวลา แม่แบบ ผลแบบประเมิน รายชื่อครู) เก็บไว้เป็นไฟล์ในเครื่อง</p>
    <p class="hint" style="margin:0">ไฟล์นี้มีรายชื่อนักเรียนและครู เก็บไว้ในที่ปลอดภัย อย่าแชร์ต่อ</p>
    <div id="bprog" class="hidden progress"><div id="bbar"></div></div>
    <div><button class="btn" data-act="backup">ดาวน์โหลดไฟล์สำรอง (.json)</button></div>
  </section>`;

  ctx.view.onclick = async e => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const u = users.find(x => x.id === b.dataset.v);
    const a = b.dataset.act;
    b.disabled = true;
    try {
      if (a === 'approve') { await db.setUser(u.id, { role: 'teacher' }); toast(`อนุมัติ ${u.name} แล้ว`); }
      if (a === 'reject') {
        if (!await confirmBox('ไม่อนุมัติ?', `${u.name} (${u.email}) จะเข้าใช้งานไม่ได้`, 'ไม่อนุมัติ', true)) { b.disabled = false; return; }
        await db.setUser(u.id, { role: 'rejected' }); toast('ไม่อนุมัติแล้ว');
      }
      if (a === 'role') {
        const toAdmin = u.role !== 'admin';
        if (!await confirmBox(toAdmin ? 'ตั้งเป็นผู้ดูแล?' : 'เปลี่ยนเป็นครูทั่วไป?', toAdmin ? `${u.name} จะเห็นและแก้งานของครูทุกคนได้ และอนุมัติครูคนอื่นได้` : `${u.name} จะเห็นเฉพาะงานของตัวเอง`, 'ยืนยัน')) { b.disabled = false; return; }
        await db.setUser(u.id, { role: toAdmin ? 'admin' : 'teacher' }); toast('เปลี่ยนบทบาทแล้ว');
      }
      if (a === 'off') {
        if (!u.disabled && !await confirmBox('ปิดการใช้งาน?', `${u.name} จะเข้าระบบไม่ได้ งานที่เคยทำยังอยู่ครบ`, 'ปิดการใช้งาน', true)) { b.disabled = false; return; }
        await db.setUser(u.id, { disabled: !u.disabled }); toast(u.disabled ? 'เปิดใช้งานแล้ว' : 'ปิดการใช้งานแล้ว');
      }
      if (a === 'claim') {
        const box = document.getElementById('mprog'), bar = document.getElementById('mbar');
        box.classList.remove('hidden');
        await db.claimAll(un, p => { bar.style.width = Math.round(p * 100) + '%'; });
        ctx.defaults = await db.getDefaults();
        await ctx.reloadTemplates();
        toast('ย้ายงานเดิมเรียบร้อย');
      }
      if (a === 'backup') {
        const box = document.getElementById('bprog'), bar = document.getElementById('bbar');
        box.classList.remove('hidden');
        const blob = await db.backup(p => { bar.style.width = Math.round(p * 100) + '%'; });
        const d = new Date();
        download(blob, `สำรองข้อมูลเกียรติบัตร_${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`);
        toast('ดาวน์โหลดไฟล์สำรองแล้ว');
        b.disabled = false;
        return;
      }
    } catch (x) { console.error(x); toast('ทำรายการไม่สำเร็จ: ' + x.message, 6000); }
    ctx.refreshBadge();
    viewAdmin(ctx);
  };
}
