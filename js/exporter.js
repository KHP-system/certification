// ส่งออกเกียรติบัตรเป็น PDF / PNG / JPEG และรวมเป็น ZIP
/* global JSZip */
import { drawCertificate, pixelSize } from './render.js';

export const safeName = s => String(s || '').replace(/[\\/:*?"<>|#%&{}$!'@+`=]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'ไม่มีชื่อ';

export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

const toBlob = (c, type, q) => new Promise(res => c.toBlob(res, type, q));
const tick = () => new Promise(r => setTimeout(r, 0));

function newPdf(tpl) {
  const { jsPDF } = window.jspdf;
  return new jsPDF({ orientation: tpl.orient === 'portrait' ? 'p' : 'l', unit: 'mm', format: 'a4', compress: true });
}
function addPage(pdf, tpl, canvas, first) {
  const [pw, ph] = tpl.orient === 'portrait' ? [210, 297] : [297, 210];
  if (!first) pdf.addPage('a4', tpl.orient === 'portrait' ? 'p' : 'l');
  pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, pw, ph, undefined, 'FAST');
}

export function groupKey(row, group) {
  if (group === 'room') return row.__room || 'ไม่ระบุห้อง';
  if (group === 'comp') return row.__comp || 'ไม่ระบุรายการ';
  return 'ทั้งหมด';
}

export function plannedName(job, opts, row) {
  const ext = opts.fmt === 'jpg' ? 'jpg' : opts.fmt;
  if (opts.split === 'one') return `${safeName(row.__name)}_${safeName(row.__comp || job.event)}.${ext}`;
  const g = opts.group !== 'all' ? '_' + safeName(groupKey(row, opts.group)) : '';
  return opts.fmt === 'pdf' ? `เกียรติบัตร_${safeName(job.event)}${g}.pdf` : `เกียรติบัตร_${safeName(job.event)}${g}.zip`;
}

// opts: { split:'one'|'all', group:'all'|'room'|'comp', fmt:'pdf'|'png'|'jpg', dpi:300|200 }
export async function exportCertificates(tpl, assets, job, rows, opts, onProgress) {
  const [W, H] = pixelSize(tpl, opts.dpi);
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const draw = row => drawCertificate(ctx, W, H, tpl, assets, job, row);
  const files = [];              // { path, blob }
  const used = new Set();
  const uniq = p => { let n = p, i = 2; while (used.has(n)) n = p.replace(/(\.[a-z]+)$/, ` (${i++})$1`); used.add(n); return n; };
  const imgType = opts.fmt === 'png' ? 'image/png' : 'image/jpeg';
  const ext = opts.fmt === 'png' ? 'png' : 'jpg';

  if (opts.split === 'one') {
    for (let i = 0; i < rows.length; i++) {
      draw(rows[i]);
      let blob;
      if (opts.fmt === 'pdf') { const pdf = newPdf(tpl); addPage(pdf, tpl, canvas, true); blob = pdf.output('blob'); }
      else blob = await toBlob(canvas, imgType, 0.92);
      files.push({ path: uniq(plannedName(job, opts, rows[i])), blob });
      onProgress?.((i + 1) / rows.length);
      await tick();
    }
  } else {
    const groups = new Map();
    rows.forEach(r => { const k = groupKey(r, opts.group); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); });
    let done = 0;
    for (const [k, list] of groups) {
      const gname = opts.group === 'all' ? '' : '_' + safeName(k);
      if (opts.fmt === 'pdf') {
        const pdf = newPdf(tpl);
        for (let i = 0; i < list.length; i++) {
          draw(list[i]); addPage(pdf, tpl, canvas, i === 0);
          onProgress?.(++done / rows.length); await tick();
        }
        files.push({ path: uniq(`เกียรติบัตร_${safeName(job.event)}${gname}.pdf`), blob: pdf.output('blob') });
      } else {
        for (const r of list) {
          draw(r);
          const folder = opts.group === 'all' ? '' : safeName(k) + '/';
          files.push({ path: folder + uniq(`${safeName(r.__name)}_${safeName(r.__comp || job.event)}.${ext}`), blob: await toBlob(canvas, imgType, 0.92) });
          onProgress?.(++done / rows.length); await tick();
        }
      }
    }
  }

  if (files.length === 1) { download(files[0].blob, files[0].path); return 1; }
  const zip = new JSZip();
  files.forEach(f => zip.file(f.path, f.blob));
  const blob = await zip.generateAsync({ type: 'blob' });
  download(blob, `เกียรติบัตร_${safeName(job.event)}.zip`);
  return files.length;
}

// ไฟล์ใบเดียว (ใช้ในหน้าค้นหาของนักเรียน)
export async function exportOne(tpl, assets, job, row, fmt) {
  const [W, H] = pixelSize(tpl, 200);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  drawCertificate(c.getContext('2d'), W, H, tpl, assets, job, row);
  const base = `เกียรติบัตร_${safeName(row.__name)}`;
  if (fmt === 'pdf') { const pdf = newPdf(tpl); addPage(pdf, tpl, c, true); download(pdf.output('blob'), base + '.pdf'); }
  else download(await toBlob(c, 'image/jpeg', 0.92), base + '.jpg');
}
