// นำเข้าข้อคำถามแบบประเมินจากไฟล์ (Excel / CSV / Word / PDF / ข้อความ)
/* global XLSX, JSZip, pdfjsLib */
import { esc } from './ui.js';

const clean = s => String(s ?? '').replace(/\u200b/g, '').replace(/\s+/g, ' ').trim();
const NUM = /^\s*(?:ข้อ\s*)?([0-9๐-๙]+)\s*[.)\]:-]?\s+/;
const thaiNum = s => String(s).replace(/[๐-๙]/g, d => '๐๑๒๓๔๕๖๗๘๙'.indexOf(d));
const HEAD = /^(ที่|ข้อ|ลำดับ|รายการ(ประเมิน)?|ประเด็น(การประเมิน)?|ข้อคำถาม|คำถาม|หัวข้อ|ระดับ(ความ)?(คิดเห็น|พึงพอใจ|การประเมิน)?|ความคิดเห็น|มากที่สุด|มาก|ปานกลาง|น้อย|น้อยที่สุด|หมายเหตุ)$/;
const isScore = s => /^[0-9๐-๙]{1,2}$/.test(s.trim());
const TEXT_Q = /ข้อเสนอแนะ|ความคิดเห็นเพิ่มเติม|อื่น\s*ๆ|ความประทับใจ|สิ่งที่ควรปรับปรุง/;

// แปลงบรรทัด/ข้อความเป็นคำถาม
function toQuestion(raw) {
  let t = clean(raw).replace(NUM, '');
  t = t.replace(/[.\s…_]+$/, '').trim();
  if (t.length < 4 || HEAD.test(t) || isScore(t)) return null;
  if (/^(ตอนที่|ส่วนที่)\s*[0-9๐-๙]/.test(t)) return null;          // หัวตอน
  if (/^ด้าน/.test(t) && t.length < 40 && !NUM.test(raw)) return null; // หัวข้อด้าน... (ไม่ใช่ข้อคำถาม)
  return { text: t.slice(0, 300), type: TEXT_Q.test(t) ? 'text' : 'rate', req: !TEXT_Q.test(t) };
}

// หาคะแนนสูงสุดจากหัวตาราง เช่น "5 4 3 2 1"
function guessMax(cells) {
  const nums = cells.map(c => clean(c)).filter(isScore).map(c => +thaiNum(c)).filter(n => n >= 2 && n <= 10);
  return nums.length >= 2 ? Math.max(...nums) : 0;
}

const LEVEL = /^(มากที่สุด|มาก|ปานกลาง|น้อย|น้อยที่สุด|ดีมาก|ดี|พอใช้|ปรับปรุง|เห็นด้วยอย่างยิ่ง|เห็นด้วย|ไม่แน่ใจ|ไม่เห็นด้วย|ไม่เห็นด้วยอย่างยิ่ง)$/;
function fromRows(rows) {
  let max = 0;
  const qs = [];
  for (const r of rows) {
    const cells = r.map(clean).filter(Boolean);
    if (!cells.length) continue;
    const lv = cells.filter(c => LEVEL.test(c)).length;
    const m = guessMax(cells) || (lv >= 2 ? lv : 0);
    if (m && cells.filter(c => !isScore(c)).every(c => c.length < 25)) { max = max || m; continue; }   // แถวหัวตาราง
    // ช่องที่ยาวที่สุดที่ไม่ใช่ตัวเลข = ข้อคำถาม
    const text = cells.filter(c => !isScore(c)).sort((a, b) => b.length - a.length)[0];
    const q = text && toQuestion(text);
    if (q) qs.push(q);
  }
  return { qs, max };
}

function fromLines(lines) {
  const numbered = lines.filter(l => NUM.test(l));
  // ถ้ามีบรรทัดที่ขึ้นต้นด้วยเลขข้อ ใช้เฉพาะบรรทัดเหล่านั้น (ข้ามคำอธิบาย/หัวกระดาษ)
  const use = numbered.length >= 2 ? numbered : lines;
  const qs = use.map(toQuestion).filter(Boolean);
  const extra = lines.filter(l => !NUM.test(l) && TEXT_Q.test(l)).map(toQuestion).filter(Boolean);
  for (const q of extra) if (!qs.some(x => x.text === q.text)) qs.push(q);
  let max = 0;
  for (const l of lines) { const m = guessMax(l.split(/\s+/)); if (m && l.replace(/[\s0-9๐-๙]/g, '').length < 30) { max = m; break; } }
  return { qs, max };
}

async function fromDocx(file) {
  const z = await JSZip.loadAsync(await file.arrayBuffer());
  const xml = await z.file('word/document.xml')?.async('string');
  if (!xml) throw new Error('เปิดไฟล์ Word นี้ไม่ได้');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const pText = p => [...p.getElementsByTagNameNS(W, 't')].map(t => t.textContent).join('');
  const tables = [...doc.getElementsByTagNameNS(W, 'tbl')];
  if (tables.length) {
    const rows = tables.flatMap(tbl => [...tbl.getElementsByTagNameNS(W, 'tr')].map(tr =>
      [...tr.getElementsByTagNameNS(W, 'tc')].map(tc => [...tc.getElementsByTagNameNS(W, 'p')].map(pText).join(' '))));
    const r = fromRows(rows);
    // ข้อเสนอแนะที่อยู่นอกตาราง
    const paras = [...doc.getElementsByTagNameNS(W, 'body')[0].children].filter(el => el.localName === 'p').map(pText).map(clean).filter(Boolean);
    for (const l of paras) if (TEXT_Q.test(l)) { const q = toQuestion(l); if (q && !r.qs.some(x => x.text === q.text)) r.qs.push(q); }
    if (r.qs.length) return r;
  }
  return fromLines([...doc.getElementsByTagNameNS(W, 'p')].map(pText).map(clean).filter(Boolean));
}

async function fromPdf(file) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  const lines = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const tc = await (await pdf.getPage(p)).getTextContent();
    const map = new Map();
    for (const it of tc.items) {
      if (!it.str) continue;
      const y = Math.round(it.transform[5] / 3);
      if (!map.has(y)) map.set(y, []);
      map.get(y).push(it);
    }
    [...map.entries()].sort((a, b) => b[0] - a[0]).forEach(([, items]) => {
      items.sort((a, b) => a.transform[4] - b.transform[4]);
      let s = '', end = null;
      for (const it of items) { if (end !== null && it.transform[4] - end > 2) s += ' '; s += it.str; end = it.transform[4] + (it.width || 0); }
      if (clean(s)) lines.push(clean(s));
    });
  }
  const bad = lines.filter(l => /[\u0000-\u001f\ufffd]/.test(l)).length;
  if (bad > lines.length * 0.2) throw new Error('PDF นี้อ่านตัวอักษรไทยไม่ถูกต้อง (ฟอนต์ในไฟล์ไม่รองรับการคัดลอกข้อความ) ลองใช้ไฟล์ Word/Excel ต้นฉบับ หรือกด "วางข้อความ" แทน');
  const r = fromLines(lines.filter(l => !/[\u0000-\u001f\ufffd]/.test(l)));
  if (!r.qs.length) throw new Error('อ่านข้อคำถามจาก PDF นี้ไม่ได้ (อาจเป็นภาพสแกน) ลองใช้ไฟล์ Word/Excel หรือคัดลอกข้อความมาวางแทน');
  return r;
}

async function fromSheet(file) {
  const buf = await file.arrayBuffer();
  const wb = /\.csv$/i.test(file.name) ? XLSX.read(new TextDecoder('utf-8').decode(buf), { type: 'string' }) : XLSX.read(buf, { type: 'array' });
  const rows = wb.SheetNames.flatMap(n => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', raw: false, blankrows: false }));
  return fromRows(rows);
}

export async function questionsFromFile(file) {
  const n = file.name.toLowerCase();
  let r;
  if (n.endsWith('.docx')) r = await fromDocx(file);
  else if (n.endsWith('.pdf')) r = await fromPdf(file);
  else if (/\.(xlsx|xls|csv)$/.test(n)) r = await fromSheet(file);
  else if (n.endsWith('.txt')) r = fromLines((await file.text()).split(/\r?\n/).map(clean).filter(Boolean));
  else throw new Error('รองรับไฟล์ .docx .xlsx .csv .pdf .txt (ไฟล์ .doc แบบเก่า ให้บันทึกเป็น .docx ก่อน)');
  return dedupe(r);
}
export function questionsFromText(text) {
  return dedupe(fromLines(String(text || '').split(/\r?\n/).map(clean).filter(Boolean)));
}
function dedupe(r) {
  const seen = new Set();
  r.qs = r.qs.filter(q => !seen.has(q.text) && seen.add(q.text)).slice(0, 40);
  if (!r.qs.length) throw new Error('ไม่พบข้อคำถามในไฟล์ ตรวจว่ามีข้อคำถามเป็นตาราง หรือเป็นบรรทัดที่ขึ้นต้นด้วยเลขข้อ');
  return r;
}

// หน้าต่างให้ครูตรวจก่อนนำเข้า: คืนค่า 'replace' | 'append' | null
export function reviewImport(r, hasExisting) {
  return new Promise(res => {
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="imt" style="max-width:620px;max-height:88vh;overflow:auto">
      <h2 id="imt" style="margin:0;font-size:20px">พบข้อคำถาม ${r.qs.length} ข้อ</h2>
      ${r.max ? `<p class="memo" style="margin:0">ไฟล์นี้ใช้ ${r.max} ระดับ ระบบจะตั้งระดับการประเมินเป็น ${r.max} ระดับให้</p>` : ''}
      <ol style="margin:0;padding-left:22px;display:flex;flex-direction:column;gap:4px">${r.qs.map(q => `<li>${esc(q.text)}${q.type === 'text' ? ' <span class="pill" style="font-size:12px">พิมพ์ข้อความ</span>' : ''}</li>`).join('')}</ol>
      <p class="hint" style="margin:0">นำเข้าแล้วแก้ไข ลบ หรือสลับรูปแบบคำตอบทีละข้อได้</p>
      <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap">
        <button class="btn" data-r="">ยกเลิก</button>
        ${hasExisting ? '<button class="btn" data-r="append">ต่อท้ายคำถามเดิม</button>' : ''}
        <button class="btn btn-p" data-r="replace">${hasExisting ? 'แทนที่คำถามเดิมทั้งหมด' : 'นำเข้า'}</button></div></div>`;
    bg.addEventListener('click', e => {
      const b = e.target.closest('[data-r]');
      if (b || e.target === bg) { bg.remove(); res(b?.dataset.r || null); }
    });
    document.body.appendChild(bg);
    bg.querySelector('.btn-p').focus();
  });
}

// หน้าต่างวางข้อความ
export function pasteDialog() {
  return new Promise(res => {
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<form class="modal" style="max-width:620px"><h2 style="margin:0;font-size:20px">วางข้อคำถาม</h2>
      <p class="hint" style="margin:0">คัดลอกข้อคำถามจาก Word, Google Docs หรือไลน์ มาวางได้เลย บรรทัดละ 1 ข้อ (มีเลขข้อนำหน้าหรือไม่ก็ได้)</p>
      <textarea class="inp" rows="10" placeholder="1. ได้รับความรู้จากกิจกรรมนี้&#10;2. ระยะเวลาเหมาะสม&#10;ข้อเสนอแนะ"></textarea>
      <div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" class="btn" data-x>ยกเลิก</button><button class="btn btn-p">อ่านข้อคำถาม</button></div></form>`;
    document.body.appendChild(bg);
    const ta = bg.querySelector('textarea');
    ta.focus();
    bg.querySelector('[data-x]').onclick = () => { bg.remove(); res(null); };
    bg.querySelector('form').onsubmit = e => { e.preventDefault(); bg.remove(); res(ta.value); };
  });
}
