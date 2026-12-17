// หน้ารวมของครู (หน้าแรกหลังเข้าสู่ระบบ)
import { db, personKey } from './db.js';
import { buildRows } from './importer.js';
import { esc, fmtDate } from './ui.js';
import { PREFIX } from './sheetdoc.js';

const IC = {
  medal: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="9" r="6"/><path d="M8.5 14 7 22l5-3 5 3-1.5-8"/></svg>',
  sheet: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3v2h6V3M8.5 10h7M8.5 14h7M8.5 18h4"/></svg>',
  folder: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  pic: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 16 5-5 4 4 3-3 6 6"/></svg>',
  search: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>'
};

export async function viewHome(ctx) {
  ctx.view.innerHTML = '<p class="hint">กำลังโหลด…</p>';
  const [jobs, signins] = await Promise.all([db.listJobs().catch(() => []), db.listSignins().catch(() => [])]);
  const recent = [
    ...jobs.map(j => ({ kind: 'job', at: j.updatedAt || 0, j })),
    ...signins.map(s => ({ kind: 'sign', at: s.updatedAt || 0, s }))
  ].sort((a, b) => b.at - a.at).slice(0, 6);

  // จำนวนคนที่ทำแบบประเมินแล้ว (เฉพาะงานที่แสดง)
  await Promise.all(recent.filter(r => r.kind === 'job' && r.j.evalOn).map(async r => {
    try {
      const people = new Set();
      for (const row of buildRows(r.j.raw || [], r.j.mapping || {}, r.j.edits || {}, r.j.removed || [])) if (row.__name) people.add(await personKey(row.__name));
      r.total = people.size;
      r.done = (await db.listEvals(r.j)).length;
    } catch (e) { r.total = 0; }
  }));

  const row = r => {
    if (r.kind === 'sign') {
      const s = r.s;
      return `<div class="hub-row"><div class="stack" style="flex:1 1 360px;min-width:0;gap:6px"><b style="font-size:17px">${esc(PREFIX + (s.title || ''))}</b>
        <div class="chips" style="gap:6px"><span class="pill">ใบลงเวลา ${(s.days || []).length} วัน</span><span class="pill">${(s.names || []).length} คน</span><span class="pill">บันทึก ${fmtDate(s.updatedAt)}</span></div></div>
        <a class="btn" href="#/signin/${s.id}">เปิด</a></div>`;
    }
    const j = r.j;
    const pct = r.total ? Math.round(r.done / r.total * 100) : 0;
    const status = j.evalOn
      ? `<div class="stack" style="flex:0 1 240px;min-width:180px;gap:4px"><span style="font-size:14px;color:#7A4D00;font-weight:700">ต้องทำแบบประเมิน · ทำแล้ว ${r.done ?? 0}/${r.total ?? 0}</span><div class="bar"><div style="width:${pct}%"></div></div></div>`
      : `<div style="flex:0 1 240px;min-width:180px;font-size:14px;font-weight:700;color:${j.publish ? '#1F6B3F' : '#5B6472'}">${j.publish ? 'รับได้เลย · นักเรียนค้นหาได้' : 'ยังไม่เปิดให้นักเรียนค้นหา'}</div>`;
    return `<div class="hub-row"><div style="flex:1 1 360px;min-width:0"><b style="font-size:17px">${esc(j.event || '(ไม่มีชื่องาน)')}</b>
      <div class="chips" style="gap:6px;margin-top:6px"><span class="pill">เกียรติบัตร ${j.count || 0} คน</span><span class="pill">บันทึก ${fmtDate(j.updatedAt)}</span></div></div>
      ${status}
      ${j.evalOn ? `<a class="btn" href="#/eval/${j.id}">ดูผลแบบประเมิน</a>` : '<a class="btn" href="#/jobs">เปิดงาน</a>'}</div>`;
  };

  let notice = '';
  if (db.isAdmin) {
    const [pend, un] = await Promise.all([db.pendingCount(), db.unclaimed().catch(() => null)]);
    const nUn = un ? un.jobs.length + un.signins.length + un.templates.length : 0;
    if (pend || nUn) notice = `<div class="warn" style="align-items:center;flex-wrap:wrap;justify-content:space-between">
      <span>${pend ? `<b>มีครูรออนุมัติ ${pend} คน</b>` : ''}${pend && nUn ? ' · ' : ''}${nUn ? `<b>มีงานจากระบบเดิม ${nUn} รายการ</b> ยังไม่ได้ย้ายมาเป็นของบัญชีนี้` : ''}</span>
      <a class="btn btn-s" href="#/admin">ไปที่จัดการครู</a></div>`;
  }
  const first = (db.me.name || '').replace(/^(นาย|นางสาว|นาง)\s*/, '').split(/\s+/)[0];
  ctx.view.innerHTML = `${notice}
  <div><h1 style="margin:0;font-size:28px">สวัสดีค่ะ ${first ? 'ครู' + esc(first) : 'คุณครู'}</h1><p class="hint" style="font-size:16px">วันนี้อยากทำอะไร เลือกได้เลย</p></div>
  <div class="grid2">
    <a href="#/create" class="hub-big main"><span class="hub-ic" style="background:rgba(255,255,255,.16)">${IC.medal}</span>
      <span class="stack" style="gap:6px"><span style="font-size:22px;font-weight:700">สร้างเกียรติบัตร</span>
      <span style="opacity:.92">พาทำทีละขั้น 8 ขั้น · ตั้งให้นักเรียนทำแบบประเมินก่อนรับได้</span></span></a>
    <a href="#/signin" class="hub-big"><span class="hub-ic" style="background:#E7F5EC;color:#2F7D4F">${IC.sheet}</span>
      <span class="stack" style="gap:6px"><span style="font-size:22px;font-weight:700">สร้างใบลงเวลา</span>
      <span style="color:#3D4654">บัญชีลงชื่อนักเรียน · เลือกหลายวัน ได้วันละไฟล์ · Word และ PDF</span></span></a>
  </div>
  <div class="grid3">
    <a href="#/jobs" class="hub-sm"><span class="hub-ic" style="width:48px;height:48px;background:#E8EDFA;color:#1E3A8A">${IC.folder}</span>
      <span><b style="font-size:17px">งานที่บันทึกไว้</b><br><span class="hint" style="margin:0">${jobs.length} งาน · เปิดงานเดิม · ดูผลแบบประเมิน</span></span></a>
    <a href="#/templates" class="hub-sm"><span class="hub-ic" style="width:48px;height:48px;background:#FFF3D6;color:#7A4D00">${IC.pic}</span>
      <span><b style="font-size:17px">ตั้งค่าแม่แบบ</b><br><span class="hint" style="margin:0">${ctx.templates.filter(t => !t.deleted).length} แม่แบบ · ใช้ร่วมกันทั้งโรงเรียน</span></span></a>
    <a href="search.html" target="_blank" rel="noopener" class="hub-sm"><span class="hub-ic" style="width:48px;height:48px;background:#F3F5F8;color:#3D4654">${IC.search}</span>
      <span><b style="font-size:17px">หน้าค้นหาของนักเรียน ↗</b><br><span class="hint" style="margin:0">ดูหน้าที่นักเรียนเห็น</span></span></a>
  </div>
  <section class="card stack" style="gap:4px">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px"><h2 style="margin:0;font-size:20px">งานล่าสุด</h2><a href="#/jobs">ดูทั้งหมด →</a></div>
    ${recent.length ? recent.map(row).join('') : '<p class="hint" style="margin:0">ยังไม่มีงาน เริ่มจากสร้างเกียรติบัตรหรือใบลงเวลาได้เลย</p>'}
  </section>
  <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px">
    <a href="index.html">← หน้าแรก (เลือกครู / นักเรียน)</a>
  </div>`;
}
