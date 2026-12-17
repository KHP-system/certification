// หน้างานที่บันทึกไว้
import { db } from './db.js';
import * as I from './importer.js';
import { esc, toast, confirmBox, fmtDate } from './ui.js';
import { TYPES, loadJobIntoWizard } from './wizard.js';

let query = '';
let showAll = false;
export async function viewJobs(ctx) {
  ctx.view.innerHTML = '<p class="hint">กำลังโหลด…</p>';
  const jobs = await db.listJobs(showAll);
  const me = db.me;
  const draw = () => {
    const list = jobs.filter(j => !query || (j.event || '').includes(query));
    ctx.view.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:12px">
      <div><h1 style="margin:0;font-size:26px">งานที่บันทึกไว้</h1><p class="hint">เปิดงานเดิมเพื่อพิมพ์ซ้ำหรือแก้รายชื่อ โดยไม่ต้องกรอกรายละเอียดงานใหม่</p></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
      ${db.isAdmin ? `<button class="chip ${!showAll ? 'on' : ''}" data-act="scope" data-v="0">งานของฉัน</button><button class="chip ${showAll ? 'on' : ''}" data-act="scope" data-v="1">งานทุกคน</button>` : ''}
      <input id="q" class="inp" placeholder="ค้นหาชื่องาน" value="${esc(query)}" aria-label="ค้นหาชื่องาน" style="width:240px">
      <a href="#/create" class="btn btn-p" data-act="new">+ สร้างงานใหม่</a></div></div>
    ${list.length ? list.map(j => `<article class="card" style="display:flex;flex-wrap:wrap;gap:14px 24px;align-items:center;padding:20px 22px">
      <div style="flex:1 1 360px;min-width:0" class="stack">
        <h2 style="margin:0;font-size:19px">${esc(j.event || '(ไม่มีชื่องาน)')}</h2>
        ${j.ownerUid !== me.uid ? `<div><span class="pill" style="background:#FFF3D6;color:#7A4D00">โดย ${esc(j.ownerName || 'ระบบเดิม (ยังไม่ย้าย)')}</span></div>` : ''}
        <div class="chips" style="gap:6px"><span class="pill">${TYPES[j.type] || ''}</span><span class="pill">${j.count || 0} คน</span>
          <span class="pill">แม่แบบ: ${esc(j.tplName || '-')}</span><span class="pill">${j.method === 'sheet' ? 'Google Sheet' : esc(j.fileName || 'Excel')}</span>
          ${j.evalOn ? '<span class="pill" style="background:#FFF3D6;color:#7A4D00">ต้องทำแบบประเมินก่อนรับ</span>' : ''}</div>
        <div class="hint" style="margin:0">บันทึกล่าสุด ${fmtDate(j.updatedAt)}</div></div>
      <div class="stack" style="gap:10px;align-items:flex-end">
        <label style="display:flex;align-items:center;gap:8px;${j.publish ? 'color:#1F6B3F;font-weight:700' : 'color:#5B6472'}">
          <input type="checkbox" data-pub="${j.id}" ${j.publish ? 'checked' : ''} style="width:20px;height:20px;accent-color:#2F7D4F">${j.publish ? 'นักเรียนค้นหาได้' : 'ยังไม่เปิดให้ค้นหา'}</label>
        <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end">
          <button class="btn btn-p" data-act="print" data-v="${j.id}">พิมพ์ / ดาวน์โหลดอีกครั้ง</button>
          ${j.evalOn ? `<a class="btn" href="#/eval/${j.id}">ผลแบบประเมิน</a>` : ''}
          <button class="btn" data-act="edit" data-v="${j.id}">แก้ไข</button>
          ${j.method === 'sheet' && j.sheetUrl ? `<button class="btn" data-act="refetch" data-v="${j.id}">ดึงรายชื่อใหม่จากชีต</button>` : ''}
          <button class="btn" data-act="copy" data-v="${j.id}">ทำสำเนาเป็นงานใหม่</button>
          <button class="btn btn-d" data-act="del" data-v="${j.id}" aria-label="ลบงาน">ลบ</button></div></div>
    </article>`).join('') : `<div class="card"><p style="margin:0">${query ? 'ไม่พบงานที่ค้นหา' : 'ยังไม่มีงานที่บันทึกไว้ งานจะถูกบันทึกอัตโนมัติตอนดาวน์โหลดเกียรติบัตร'}</p></div>`}`;
  };
  draw();

  ctx.view.oninput = e => { if (e.target.id === 'q') { query = e.target.value.trim(); const pos = e.target.selectionStart; draw(); const q = document.getElementById('q'); q.focus(); q.setSelectionRange(pos, pos); } };
  ctx.view.onchange = async e => {
    const id = e.target.dataset.pub;
    if (!id) return;
    const j = jobs.find(x => x.id === id);
    j.publish = e.target.checked;
    try { await db.saveJob(j); toast(j.publish ? 'เปิดให้นักเรียนค้นหาแล้ว' : 'ปิดการค้นหาแล้ว'); } catch (x) { toast('บันทึกไม่สำเร็จ: ' + x.message); }
    draw();
  };
  ctx.view.onclick = async e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const j = jobs.find(x => x.id === b.dataset.v);
    const a = b.dataset.act;
    if (a === 'scope') { showAll = b.dataset.v === '1'; return viewJobs(ctx); }
    if (a === 'new') { e.preventDefault(); ctx.newWizard(); return ctx.go('#/create'); }
    if (a === 'print') { loadJobIntoWizard(j, 8); return ctx.go('#/create'); }
    if (a === 'edit') { loadJobIntoWizard(j, 1); return ctx.go('#/create'); }
    if (a === 'copy') { loadJobIntoWizard(j, 1, true); return ctx.go('#/create'); }
    if (a === 'refetch') {
      b.disabled = true; b.textContent = 'กำลังดึง…';
      try {
        const t = await I.fetchGoogleSheet(j.sheetUrl);
        Object.assign(j, { raw: t.rows, headers: t.headers, edits: {}, removed: [] });
        const keep = Object.values(j.mapping || {}).every(h => !h || t.headers.includes(h));
        if (!keep) j.mapping = I.guessMapping(t.headers);
        j.count = I.buildRows(j.raw, j.mapping).length;
        await db.saveJob(j);
        toast(`ดึงรายชื่อใหม่แล้ว ${j.count} คน`);
      } catch (x) { toast(x.message, 6000); }
      return draw();
    }
    if (a === 'del' && await confirmBox('ลบงานนี้?', `"${j.event}" จะถูกลบ และนักเรียนจะค้นหาเกียรติบัตรของงานนี้ไม่เจอ`, 'ลบงาน', true)) {
      await db.deleteJob(j.id);
      jobs.splice(jobs.indexOf(j), 1);
      toast('ลบงานแล้ว');
      draw();
    }
  };
}
