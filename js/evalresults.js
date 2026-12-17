// หน้าผลแบบประเมินของงาน
/* global XLSX */
import { db, personKey, evalMaxOf, scaleOf, levelOf, criteriaText } from './db.js';
import { buildRows } from './importer.js';
import { esc, toast, fmtDate } from './ui.js';
import { safeName } from './exporter.js';

const thDate = iso => iso ? new Date(iso + 'T00:00:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

export async function viewEvalResults(ctx, id) {
  ctx.view.innerHTML = '<p class="hint">กำลังโหลด…</p>';
  const job = await db.getJob(id);
  if (!job) { ctx.view.innerHTML = '<div class="err">ไม่พบงานนี้</div>'; return; }
  const qs = job.evalQs || [];
  const max = evalMaxOf(job);
  const sc = scaleOf(max);
  const level = m => levelOf(m, max);
  const showFreq = max <= 5;
  const evals = await db.listEvals(job);

  // รายชื่อในงาน (คนละ 1 ครั้ง แม้มีหลายรายการแข่งขัน)
  const people = new Map();
  for (const r of buildRows(job.raw || [], job.mapping || {}, job.edits || {}, job.removed || [])) {
    if (!r.__name) continue;
    const k = await personKey(r.__name);
    if (!people.has(k)) people.set(k, { name: r.__name, room: r.__room || '' });
  }
  const doneKeys = new Set(evals.map(e => e.rowKey));
  const notDone = [...people.entries()].filter(([k]) => !doneKeys.has(k)).map(([, p]) => p)
    .sort((a, b) => (a.room || '').localeCompare(b.room || '', 'th') || a.name.localeCompare(b.name, 'th'));
  const total = people.size;
  const done = evals.length;

  const stats = qs.map((q, k) => {
    if (q.type === 'text') return { q, comments: evals.map(e => String(e.answers?.[k] || '').trim()).filter(Boolean) };
    const vals = evals.map(e => +e.answers?.[k]).filter(v => v >= 1 && v <= max);
    const n = vals.length;
    const mean = n ? vals.reduce((a, b) => a + b, 0) / n : 0;
    const sd = n > 1 ? Math.sqrt(vals.reduce((a, v) => a + (v - mean) ** 2, 0) / (n - 1)) : 0;
    const freq = sc.map(x => vals.filter(v => v === x.v).length);
    return { q, n, mean, sd, freq, pct: mean / max * 100 };
  });
  const rates = stats.filter(s => s.n);
  // ค่าเฉลี่ยรวม: เฉลี่ยจากคำตอบทุกข้อของทุกคน
  const allVals = qs.flatMap((q, k) => q.type === 'text' ? [] : evals.map(e => +e.answers?.[k]).filter(v => v >= 1 && v <= max));
  const overall = allVals.length ? allVals.reduce((a, b) => a + b, 0) / allVals.length : 0;
  const overallSd = allVals.length > 1 ? Math.sqrt(allVals.reduce((a, v) => a + (v - overall) ** 2, 0) / (allVals.length - 1)) : 0;
  const comments = stats.filter(s => s.comments).flatMap(s => s.comments);

  ctx.view.innerHTML = `
  <a href="#/jobs" class="no-print" style="text-decoration:none">← งานที่บันทึกไว้</a>
  <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:12px">
    <div><h1 style="margin:0;font-size:26px">ผลแบบประเมิน · ${esc(job.event)}</h1>
      <p class="hint">ข้อมูล ณ ${fmtDate(Date.now())} · ${qs.length} ข้อ · มาตราส่วน ${max} ระดับ</p></div>
    <div class="no-print" style="display:flex;flex-wrap:wrap;gap:8px">
      <button class="btn" data-act="print">พิมพ์สรุปผล</button>
      <button class="btn btn-p" data-act="xlsx" ${done ? '' : 'disabled'}>ดาวน์โหลดคำตอบทั้งหมด (Excel)</button></div></div>

  <div class="grid3" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">
    <div class="tile"><span class="hint" style="margin:0">ทำแล้ว</span><b>${done} <span style="font-size:16px;font-weight:400;color:#5B6472">/ ${total} คน</span></b><span class="hint" style="margin:0">${total ? Math.round(done / total * 100) : 0}%</span></div>
    <div class="tile"><span class="hint" style="margin:0">ยังไม่ทำ</span><b>${notDone.length} <span style="font-size:16px;font-weight:400;color:#5B6472">คน</span></b><span class="hint" style="margin:0">ยังดาวน์โหลดไม่ได้</span></div>
    <div class="tile"><span class="hint" style="margin:0">ค่าเฉลี่ยรวม</span><b>${rates.length && done ? overall.toFixed(2) : '–'} <span style="font-size:16px;font-weight:400;color:#5B6472">/ ${max}</span></b><span class="hint" style="margin:0">${rates.length && done ? 'ระดับ' + level(overall) : 'ยังไม่มีคำตอบ'}</span></div>
    <div class="tile"><span class="hint" style="margin:0">ปิดรับแบบประเมิน</span><b style="font-size:20px;padding:5px 0">${job.evalClose ? thDate(job.evalClose) : 'ไม่กำหนด'}</b><span class="hint" style="margin:0">${job.evalClose ? 'เลยวันนี้ รับเกียรติบัตรได้เลย' : 'แก้ได้ในขั้นที่ 8'}</span></div>
  </div>

  ${rates.length ? `<section class="card stack" style="gap:12px">
    <h2 style="margin:0;font-size:19px">ผลรายข้อ</h2>
    <div style="overflow-x:auto"><table class="res-t" style="min-width:${showFreq ? 860 : 640}px">
      <thead><tr><th scope="col" style="width:5%">ข้อ</th><th scope="col">คำถาม</th>
        ${showFreq ? sc.map(x => `<th scope="col" style="width:7%;text-align:center" title="จำนวนคนที่ให้ ${x.v} คะแนน">${x.v}${x.label ? `<br><span style="font-weight:400;font-size:12px">${x.label}</span>` : ''}</th>`).join('') : ''}
        <th scope="col" style="width:7%;text-align:center">n</th><th scope="col" style="width:8%;text-align:right">x̄</th><th scope="col" style="width:7%;text-align:right">S.D.</th><th scope="col" style="width:8%;text-align:right">ร้อยละ</th><th scope="col" style="width:18%">ระดับ</th></tr></thead>
      <tbody>${stats.map((s, k) => s.q.type === 'text' ? '' : `<tr><td>${k + 1}</td><td>${esc(s.q.text)}</td>
        ${showFreq ? s.freq.map(f => `<td style="text-align:center">${f}<br><span class="hint" style="font-size:12px;margin:0">${s.n ? (f / s.n * 100).toFixed(1) + '%' : ''}</span></td>`).join('') : ''}
        <td style="text-align:center">${s.n}</td>
        <td style="text-align:right;font-weight:700">${s.n ? s.mean.toFixed(2) : '–'}</td><td style="text-align:right">${s.n > 1 ? s.sd.toFixed(2) : '–'}</td>
        <td style="text-align:right">${s.n ? s.pct.toFixed(2) : '–'}</td>
        <td><div style="display:flex;align-items:center;gap:8px"><div class="bar" style="flex:1;min-width:40px"><div style="width:${s.n ? s.pct : 0}%"></div></div><span style="font-size:14px;min-width:64px">${s.n ? level(s.mean) : ''}</span></div></td></tr>`).join('')}
        ${rates.length > 1 && done ? `<tr style="background:#F7F9FC"><td></td><td><b>รวมทุกข้อ</b></td>${showFreq ? sc.map(() => '<td></td>').join('') : ''}<td></td>
          <td style="text-align:right;font-weight:700">${overall.toFixed(2)}</td><td style="text-align:right">${overallSd.toFixed(2)}</td><td style="text-align:right">${(overall / max * 100).toFixed(2)}</td><td><b style="font-size:14px">${level(overall)}</b></td></tr>` : ''}</tbody>
    </table></div>
    <p class="hint" style="margin:0">x̄ = ค่าเฉลี่ย · S.D. = ส่วนเบี่ยงเบนมาตรฐาน · ร้อยละ = x̄ ÷ ${max} × 100 · ช่องคะแนน = จำนวนคน (ร้อยละ)<br>เกณฑ์แปลผล: ${criteriaText(max)}</p>
  </section>` : ''}

  <div class="grid2">
    <section class="card stack" style="gap:10px">
      <h2 style="margin:0;font-size:19px">ข้อเสนอแนะ (${comments.length})</h2>
      ${comments.length ? comments.map(c => `<p style="margin:0;padding:10px 14px;background:#F7F9FC;border-radius:8px;white-space:pre-wrap">${esc(c)}</p>`).join('') : '<p class="hint" style="margin:0">ยังไม่มีข้อเสนอแนะ</p>'}
      ${comments.length ? '<p class="hint" style="margin:0">ไม่แสดงชื่อคนเขียน · ดูชื่อได้ในไฟล์ Excel</p>' : ''}
    </section>
    <section class="card stack" style="gap:10px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><h2 style="margin:0;font-size:19px">ยังไม่ทำแบบประเมิน (${notDone.length})</h2>
        ${notDone.length ? '<button class="btn btn-s no-print" data-act="copy">คัดลอกรายชื่อ</button>' : ''}</div>
      ${notDone.length ? `<div class="chips">${notDone.map(p => `<span class="pill">${p.room ? esc(p.room) + ' · ' : ''}${esc(p.name)}</span>`).join('')}</div>
        <p class="hint" style="margin:0">คัดลอกไปส่งในกลุ่มไลน์ห้องเพื่อตามให้ทำได้</p>` : '<p class="memo" style="margin:0">✓ ทุกคนทำแบบประเมินแล้ว</p>'}
    </section>
  </div>`;

  ctx.view.onclick = async e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'print') window.print();
    if (b.dataset.act === 'copy') {
      const text = `รายชื่อที่ยังไม่ทำแบบประเมิน "${job.event}" (${notDone.length} คน)\n` + notDone.map((p, i) => `${i + 1}. ${p.name}${p.room ? ' ' + p.room : ''}`).join('\n');
      try { await navigator.clipboard.writeText(text); toast('คัดลอกรายชื่อแล้ว'); } catch (x) { toast('คัดลอกไม่ได้ในเบราว์เซอร์นี้'); }
    }
    if (b.dataset.act === 'xlsx') {
      const head = ['ที่', 'ชื่อ-สกุล', 'ชั้น/ห้อง', 'วันที่ส่ง', ...qs.map((q, k) => `ข้อ ${k + 1} ${q.text}`)];
      const rows = [...evals].sort((a, b) => (a.at || 0) - (b.at || 0))
        .map((e, i) => [i + 1, e.name, e.room || '', e.at ? new Date(e.at).toLocaleString('th-TH') : '', ...qs.map((q, k) => e.answers?.[k] ?? '')]);
      const ws = XLSX.utils.aoa_to_sheet([head, ...rows]);
      ws['!cols'] = [{ wch: 5 }, { wch: 30 }, { wch: 10 }, { wch: 20 }, ...qs.map(() => ({ wch: 14 }))];
      const sum = [[`มาตราส่วน ${max} ระดับ`],
        ['ข้อ', 'คำถาม', ...sc.map(x => `${x.v} ${x.label}`.trim()), 'จำนวนคนตอบ', 'ค่าเฉลี่ย', 'S.D.', 'ร้อยละ', 'ระดับ'],
        ...stats.map((s, k) => s.q.type === 'text' ? [k + 1, s.q.text, ...sc.map(() => ''), s.comments.length, '', '', '', 'ข้อความ']
          : [k + 1, s.q.text, ...s.freq, s.n, s.n ? +s.mean.toFixed(2) : '', s.n > 1 ? +s.sd.toFixed(2) : '', s.n ? +s.pct.toFixed(2) : '', s.n ? level(s.mean) : '']),
        ['', 'รวมทุกข้อ', ...sc.map(() => ''), '', allVals.length ? +overall.toFixed(2) : '', allVals.length > 1 ? +overallSd.toFixed(2) : '', allVals.length ? +(overall / max * 100).toFixed(2) : '', allVals.length ? level(overall) : ''],
        [], ['', 'ทำแล้ว', done], ['', 'ทั้งหมด', total], ['', 'เกณฑ์แปลผล', criteriaText(max)]];
      const ws2 = XLSX.utils.aoa_to_sheet(sum);
      ws2['!cols'] = [{ wch: 5 }, { wch: 44 }, ...sc.map(() => ({ wch: 11 })), { wch: 11 }, { wch: 9 }, { wch: 7 }, { wch: 8 }, { wch: 12 }];
      const ws3 = XLSX.utils.aoa_to_sheet([['ที่', 'ชื่อ-สกุล', 'ชั้น/ห้อง'], ...notDone.map((p, i) => [i + 1, p.name, p.room])]);
      ws3['!cols'] = [{ wch: 5 }, { wch: 30 }, { wch: 10 }];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws2, 'สรุปผล');
      XLSX.utils.book_append_sheet(wb, ws, 'คำตอบทั้งหมด');
      XLSX.utils.book_append_sheet(wb, ws3, 'ยังไม่ทำ');
      XLSX.writeFile(wb, `ผลแบบประเมิน_${safeName(job.event)}.xlsx`);
    }
  };
}
