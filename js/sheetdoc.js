// ใบลงเวลา (บัญชีลงชื่อนักเรียน): สร้างไฟล์ Word / PDF และอ่านรายชื่อจากไฟล์
/* global JSZip, pdfjsLib */
import * as I from './importer.js';

const M = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const MS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const ymd = iso => iso.split('-').map(Number);
export const dateFull = iso => { const [y, m, d] = ymd(iso); return `${d} ${M[m - 1]} พ.ศ. ${y + 543}`; };
export const dateShort = iso => { const [y, m, d] = ymd(iso); return `${d} ${MS[m - 1]} ${y + 543}`; };
export const dateFile = iso => { const [y, m, d] = ymd(iso); return `${d}${MS[m - 1]}${y + 543}`; };
export const isoOf = dt => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
export function daysBetween(a, b) {
  if (!a || !b) return [];
  if (b < a) [a, b] = [b, a];
  const out = [];
  const d = new Date(a + 'T00:00:00'), end = new Date(b + 'T00:00:00');
  while (d <= end && out.length < 60) { out.push(isoOf(d)); d.setDate(d.getDate() + 1); }
  return out;
}

export const PREFIX = 'บัญชีลงชื่อนักเรียนที่เข้าร่วม';
// หัวคอลัมน์ตามแบบของโรงเรียน (ความกว้างเป็น %)
export const COLS = [
  { h: 'ที่', w: 5 }, { h: 'ชื่อ - สกุล', w: 36 }, { h: 'ลงชื่อ', w: 12 }, { h: 'เวลามา', w: 12 },
  { h: 'ลงชื่อ', w: 12 }, { h: 'เวลากลับ', w: 12 }, { h: 'หมายเหตุ', w: 11 }
];

const sortTh = (a, b) => a.localeCompare(b, 'th');
export function orderedNames(s) {
  const list = [...(s.names || [])];
  if (s.sort === 'name') list.sort((a, b) => sortTh(a.name, b.name));
  if (s.sort === 'room') list.sort((a, b) => sortTh(a.room || 'ฮฮ', b.room || 'ฮฮ') || sortTh(a.name, b.name));
  return list;
}
// แถวของตาราง: [ที่, ชื่อ, ลงชื่อ, เวลามา, ลงชื่อ, เวลากลับ, หมายเหตุ]
export function tableRows(s) {
  const tin = s.blankTimes ? '' : (s.timeIn || '');
  const tout = s.blankTimes ? '' : (s.timeOut || '');
  const rows = orderedNames(s).map((p, i) => [String(i + 1), p.name, '', tin, '', tout, '']);
  for (let k = 0; k < (+s.extra || 0); k++) rows.push([String(rows.length + 1), '', '', '', '', '', '']);
  return rows;
}
export const headLines = (s, iso) => [PREFIX + (s.title || '').trim(), 'วันที่ ' + dateFull(iso), 'ณ ' + (s.place || '').trim()];

/* ================= Word (.docx) ================= */
const x = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const FONT = 'TH SarabunPSK';
const run = (t, { bold = false, sz = 32 } = {}) =>
  `<w:r><w:rPr>${bold ? '<w:b/><w:bCs/>' : ''}${sz !== 32 ? `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>` : ''}</w:rPr><w:t xml:space="preserve">${x(t)}</w:t></w:r>`;
const para = (inner, jc = 'center', after = 0) => `<w:p><w:pPr><w:spacing w:before="0" w:after="${after}"/><w:jc w:val="${jc}"/></w:pPr>${inner}</w:p>`;
const visLen = s => String(s).replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, '').length;   // ไม่นับสระบน/ล่าง วรรณยุกต์

const CONTENT_W = 10204;   // ความกว้างพื้นที่พิมพ์ (twip) A4 ขอบซ้าย-ขวา 1.5 ซม.
function docXml(s, iso) {
  const ws = COLS.map(c => Math.round(CONTENT_W * c.w / 100));
  ws[1] += CONTENT_W - ws.reduce((a, b) => a + b, 0);
  const B = 'w:val="single" w:sz="4" w:space="0" w:color="000000"';
  const cell = (t, i, head) => {
    // ชื่อยาวมาก ย่อตัวอักษรลง ไม่ให้ชื่อถูกตัดขึ้นบรรทัดใหม่
    const n = !head && i === 1 ? visLen(t) : 0;
    const sz = n > 32 ? 24 : n > 26 ? 28 : 32;
    return `<w:tc><w:tcPr><w:tcW w:w="${ws[i]}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${para(t ? run(t, { bold: head, sz }) : '', !head && i === 1 ? 'left' : 'center')}</w:tc>`;
  };
  const tr = (cells, head) => `<w:tr><w:trPr><w:cantSplit/>${head ? '<w:tblHeader/>' : ''}<w:trHeight w:val="${head ? 510 : 454}"/></w:trPr>${cells.map((t, i) => cell(t, i, head)).join('')}</w:tr>`;
  const [l1, l2, l3] = headLines(s, iso);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
${para(run(l1, { bold: true }))}${para(run(l2, { bold: true }))}${para(run(l3, { bold: true }), 'center', 160)}
<w:tbl><w:tblPr><w:tblW w:w="${CONTENT_W}" w:type="dxa"/><w:jc w:val="center"/><w:tblLayout w:type="fixed"/>
<w:tblBorders><w:top ${B}/><w:left ${B}/><w:bottom ${B}/><w:right ${B}/><w:insideH ${B}/><w:insideV ${B}/></w:tblBorders>
<w:tblCellMar><w:left w:w="57" w:type="dxa"/><w:right w:w="57" w:type="dxa"/></w:tblCellMar></w:tblPr>
<w:tblGrid>${ws.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>
${tr(COLS.map(c => c.h), true)}${tableRows(s).map(r => tr(r, false)).join('')}
</w:tbl><w:p/>
<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="851" w:bottom="1134" w:left="851" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr>
</w:body></w:document>`;
}
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults>
<w:rPrDefault><w:rPr><w:rFonts w:ascii="${FONT}" w:eastAsia="${FONT}" w:hAnsi="${FONT}" w:cs="${FONT}"/><w:sz w:val="32"/><w:szCs w:val="32"/><w:lang w:val="th-TH" w:eastAsia="en-US" w:bidi="th-TH"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>
</w:styles>`;
export async function buildDocx(s, iso) {
  const z = new JSZip();
  z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>');
  z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  z.file('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  z.file('word/styles.xml', STYLES);
  z.file('word/document.xml', docXml(s, iso));
  return z.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

/* ================= หน้า A4 บน canvas (ใช้ทำ PDF และตัวอย่าง) ================= */
// แบ่งหน้า: หน้าแรกมีหัวเรื่อง 3 บรรทัด หน้าถัดไปมีแค่หัวตาราง
const CM = { top: 2.54, bottom: 2, side: 1.5, head: 0.95, row: 0.8, title: 2.45 };
export function paginate(rows) {
  const first = Math.floor((29.7 - CM.top - CM.bottom - CM.title - CM.head) / CM.row);
  const rest = Math.floor((29.7 - CM.top - CM.bottom - CM.head) / CM.row);
  const pages = [rows.slice(0, first)];
  for (let i = first; i < rows.length; i += rest) pages.push(rows.slice(i, i + rest));
  return pages;
}
export function drawPage(canvas, s, iso, pageRows, pageIdx, pageCount, dpi = 150) {
  const pc = dpi / 2.54;                    // px ต่อ ซม.
  const pt = dpi / 72;                      // px ต่อ pt
  const W = Math.round(21 * pc), H = Math.round(29.7 * pc);
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d');
  c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
  c.fillStyle = '#000'; c.strokeStyle = '#000'; c.lineWidth = Math.max(1, dpi / 110);
  c.textBaseline = 'middle';
  const left = CM.side * pc, tw = W - 2 * left;
  let y = CM.top * pc;
  if (pageIdx === 0) {
    c.textAlign = 'center';
    c.font = `700 ${13.5 * pt}px Sarabun, sans-serif`;
    const lh = 13.5 * pt * 1.55;
    headLines(s, iso).forEach((t, i) => c.fillText(t, W / 2, y + lh * (i + 0.5)));
    y += CM.title * pc;
  }
  const xs = [left];
  COLS.forEach(col => xs.push(xs[xs.length - 1] + tw * col.w / 100));
  const hh = CM.head * pc, rh = CM.row * pc;
  const tableH = hh + pageRows.length * rh;
  // เส้นตาราง
  c.beginPath();
  for (const xx of xs) { c.moveTo(xx, y); c.lineTo(xx, y + tableH); }
  c.moveTo(left, y); c.lineTo(left + tw, y);
  for (let r = 0; r <= pageRows.length; r++) { const yy = y + hh + r * rh; c.moveTo(left, yy); c.lineTo(left + tw, yy); }
  c.stroke();
  // หัวตาราง
  c.textAlign = 'center';
  c.font = `700 ${12.5 * pt}px Sarabun, sans-serif`;
  COLS.forEach((col, i) => c.fillText(col.h, (xs[i] + xs[i + 1]) / 2, y + hh / 2));
  // แถว
  const body = 12 * pt;
  pageRows.forEach((r, k) => {
    const cy = y + hh + k * rh + rh / 2;
    r.forEach((t, i) => {
      if (!t) return;
      if (i === 1) {
        c.textAlign = 'left';
        const maxW = xs[2] - xs[1] - 0.25 * pc;
        let size = body;
        c.font = `400 ${size}px Sarabun, sans-serif`;
        const w = c.measureText(t).width;
        if (w > maxW) { size = body * maxW / w; c.font = `400 ${size}px Sarabun, sans-serif`; }
        c.fillText(t, xs[1] + 0.15 * pc, cy);
      } else {
        c.textAlign = 'center';
        c.font = `400 ${body}px Sarabun, sans-serif`;
        c.fillText(t, (xs[i] + xs[i + 1]) / 2, cy);
      }
    });
  });
  if (pageCount > 1) {
    c.textAlign = 'center';
    c.font = `400 ${10 * pt}px Sarabun, sans-serif`;
    c.fillText(`หน้า ${pageIdx + 1}/${pageCount}`, W / 2, H - 1.1 * pc);
  }
  return canvas;
}
export function buildPdf(s, iso, dpi = 170) {
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4', compress: true });
  const pages = paginate(tableRows(s));
  const cv = document.createElement('canvas');
  pages.forEach((rows, i) => {
    drawPage(cv, s, iso, rows, i, pages.length, dpi);
    if (i) pdf.addPage('a4', 'p');
    pdf.addImage(cv.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
  });
  return pdf.output('blob');
}

/* ================= อ่านรายชื่อจากไฟล์ ================= */
const PFX = '(?:เด็กชาย|เด็กหญิง|ด\\.\\s?ช\\.|ด\\.\\s?ญ\\.|นางสาว|น\\.\\s?ส\\.|นาย|นาง)';
const NAME_RE = new RegExp(PFX + '\\s*[\\u0E00-\\u0E7F]+(?:\\s+[\\u0E00-\\u0E7F]+)?', 'g');
const clean = s => String(s || '').replace(/\u200b/g, '').replace(/\s+/g, ' ').trim();
const uniq = list => { const seen = new Set(); return list.filter(p => p.name && !seen.has(p.name.replace(/\s/g, '')) && seen.add(p.name.replace(/\s/g, ''))); };

function namesFromTable(rows) {
  // rows = [[cell,...],...] หาแถวหัวที่มีคำว่า "ชื่อ"
  const h = rows.findIndex(r => r.some(c => /ชื่อ/.test(c)));
  if (h >= 0) {
    const head = rows[h];
    const ni = head.findIndex(c => /ชื่อ/.test(c) && !/ลง/.test(c));
    const ri = head.findIndex(c => /ชั้น|ห้อง/.test(c));
    if (ni >= 0) {
      return rows.slice(h + 1).map(r => ({ name: clean(r[ni]), room: ri >= 0 ? clean(r[ri]) : '' }))
        .filter(p => p.name && !/^\d+$/.test(p.name));
    }
  }
  return rows.flatMap(r => r.flatMap(c => (clean(c).match(NAME_RE) || []).map(n => ({ name: clean(n), room: '' }))));
}

async function fromDocx(file) {
  const z = await JSZip.loadAsync(await file.arrayBuffer());
  const xml = await z.file('word/document.xml')?.async('string');
  if (!xml) throw new Error('เปิดไฟล์ Word นี้ไม่ได้');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const text = el => [...el.getElementsByTagNameNS(W, 'p')].map(p => [...p.getElementsByTagNameNS(W, 't')].map(t => t.textContent).join('')).join(' ');
  let out = [];
  for (const tbl of doc.getElementsByTagNameNS(W, 'tbl')) {
    const rows = [...tbl.getElementsByTagNameNS(W, 'tr')].map(tr => [...tr.getElementsByTagNameNS(W, 'tc')].map(text));
    out = out.concat(namesFromTable(rows));
  }
  if (!out.length) {
    const lines = [...doc.getElementsByTagNameNS(W, 'p')].map(p => [...p.getElementsByTagNameNS(W, 't')].map(t => t.textContent).join(''));
    out = lines.flatMap(l => (clean(l).match(NAME_RE) || []).map(n => ({ name: clean(n), room: '' })));
  }
  return out;
}

async function fromPdf(file) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  const out = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const tc = await (await pdf.getPage(p)).getTextContent();
    const lines = new Map();
    for (const it of tc.items) {
      if (!it.str) continue;
      const y = Math.round(it.transform[5] / 3);
      if (!lines.has(y)) lines.set(y, []);
      lines.get(y).push(it);
    }
    [...lines.entries()].sort((a, b) => b[0] - a[0]).forEach(([, items]) => {
      items.sort((a, b) => a.transform[4] - b.transform[4]);
      let s = '', lastEnd = null;
      for (const it of items) {
        const x0 = it.transform[4];
        if (lastEnd !== null && x0 - lastEnd > 2) s += ' ';
        s += it.str;
        lastEnd = x0 + (it.width || 0);
      }
      (clean(s).match(NAME_RE) || []).forEach(n => out.push({ name: clean(n), room: '' }));
    });
  }
  const okNames = out.filter(p => !/[\u0000-\u001f\ufffd]/.test(p.name));
  if (out.length && okNames.length < out.length * 0.8) throw new Error('PDF นี้อ่านตัวอักษรไทยไม่ถูกต้อง (ฟอนต์ในไฟล์ไม่รองรับการคัดลอกข้อความ) ลองใช้ไฟล์ Word/Excel ต้นฉบับ หรือคัดลอกรายชื่อมาวางในช่องตรวจรายชื่อ');
  out.splice(0, out.length, ...okNames);
  if (!out.length) throw new Error('อ่านรายชื่อจาก PDF นี้ไม่ได้ (อาจเป็นภาพสแกน) ลองใช้ไฟล์ Excel หรือ Word แทน หรือพิมพ์/วางรายชื่อเอง');
  return out;
}

async function fromSheet(file) {
  const sheets = await I.readFile(file);
  if (!sheets.length) throw new Error('ไม่พบข้อมูลในไฟล์');
  const sh = sheets.reduce((a, b) => (b.rows.length > a.rows.length ? b : a));
  const m = I.guessMapping(sh.headers);
  if (!m.name) {
    const rows = [sh.headers, ...sh.rows.map(r => sh.headers.map(h => r[h]))];
    return namesFromTable(rows);
  }
  return I.buildRows(sh.rows, m).map(r => ({ name: clean(r.__name), room: clean(r.__room) }));
}

export async function namesFromFile(file) {
  const n = file.name.toLowerCase();
  let list;
  if (n.endsWith('.docx')) list = await fromDocx(file);
  else if (n.endsWith('.pdf')) list = await fromPdf(file);
  else if (/\.(xlsx|xls|csv)$/.test(n)) list = await fromSheet(file);
  else throw new Error('รองรับไฟล์ .xlsx .xls .csv .docx .pdf (ไฟล์ .doc แบบเก่า ให้เปิดใน Word แล้วบันทึกเป็น .docx ก่อน)');
  list = uniq(list);
  if (!list.length) throw new Error('ไม่พบรายชื่อในไฟล์ ตรวจว่ามีคอลัมน์ "ชื่อ" หรือชื่อขึ้นต้นด้วยคำนำหน้า');
  return list;
}

export function namesFromJob(job) {
  const rows = I.buildRows(job.raw || [], job.mapping || {}, job.edits || {}, job.removed || []);
  return uniq(rows.map(r => ({ name: clean(r.__name), room: clean(r.__room) })));
}
