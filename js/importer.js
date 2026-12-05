// นำเข้ารายชื่อจาก Excel / CSV / Google Sheet แล้วจับคู่คอลัมน์และตรวจข้อมูล
/* global XLSX */

export const MAP_FIELDS = [
  { key: 'prefix', label: 'คำนำหน้า' },
  { key: 'name', label: 'ชื่อ (หรือชื่อ-สกุล)' },
  { key: 'surname', label: 'นามสกุล' },
  { key: 'comp', label: 'รายการแข่งขัน' },
  { key: 'award', label: 'รางวัล' },
  { key: 'room', label: 'ชั้น/ห้อง' }
];

function tableFromSheet(ws) {
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false, blankrows: false });
  let h = aoa.findIndex(r => r.filter(c => String(c).trim()).length >= 2);
  if (h < 0) h = 0;
  const seen = {};
  const headers = (aoa[h] || []).map((c, i) => {
    let name = String(c).trim() || `คอลัมน์ ${i + 1}`;
    if (seen[name]) name = `${name} (${++seen[name]})`; else seen[name] = 1;
    return name;
  });
  const rows = aoa.slice(h + 1)
    .filter(r => r.some(c => String(c).trim()))
    .map(r => Object.fromEntries(headers.map((k, i) => [k, String(r[i] ?? '').trim()])));
  return { headers, rows };
}

export async function readFile(file) {
  const buf = await file.arrayBuffer();
  const isCsv = /\.csv$/i.test(file.name);
  const wb = isCsv
    ? XLSX.read(new TextDecoder('utf-8').decode(buf), { type: 'string' })
    : XLSX.read(buf, { type: 'array' });
  return wb.SheetNames.map(name => ({ name, ...tableFromSheet(wb.Sheets[name]) })).filter(s => s.headers.length);
}

export function parseSheetUrl(url) {
  const id = (String(url).match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/) || [])[1];
  const gid = (String(url).match(/[#&?]gid=(\d+)/) || [])[1] || '0';
  return id ? { id, gid } : null;
}

export async function fetchGoogleSheet(url) {
  const p = parseSheetUrl(url);
  if (!p) throw new Error('ลิงก์ไม่ใช่ลิงก์ Google Sheet — คัดลอกลิงก์จากแถบที่อยู่ของเบราว์เซอร์ตอนเปิดชีต');
  const shareMsg = 'ดึงข้อมูลไม่ได้ ตรวจว่าตั้งค่าแชร์ชีตเป็น "ทุกคนที่มีลิงก์" สิทธิ์ "ผู้มีสิทธิ์อ่าน" แล้ว';
  let text;
  try {
    const r = await fetch(`https://docs.google.com/spreadsheets/d/${p.id}/gviz/tq?tqx=out:csv&headers=1&gid=${p.gid}`);
    if (!r.ok) throw new Error();
    text = await r.text();
  } catch (e) { throw new Error(shareMsg); }
  if (/^\s*</.test(text)) throw new Error(shareMsg);
  const wb = XLSX.read(text, { type: 'string' });
  const t = tableFromSheet(wb.Sheets[wb.SheetNames[0]]);
  if (!t.rows.length) throw new Error('ชีตนี้ยังไม่มีข้อมูล หรือแท็บที่เปิดอยู่ตอนคัดลอกลิงก์ไม่ใช่แท็บรายชื่อ');
  return { name: 'Google Sheet', ...t };
}

export function guessMapping(headers) {
  const m = { prefix: '', name: '', surname: '', comp: '', award: '', room: '' };
  const used = new Set();
  const take = (key, re, not) => {
    const h = headers.find(x => !used.has(x) && re.test(x) && !(not && not.test(x)));
    if (h) { m[key] = h; used.add(h); }
  };
  take('comp', /รายการ|แข่งขัน|กิจกรรม|competition|event/i);
  take('award', /รางวัล|ผลการ|เหรียญ|award/i);
  take('prefix', /คำนำหน้า|prefix/i);
  take('surname', /^\s*(นามสกุล|สกุล)\s*$|surname|last\s*name/i);
  take('room', /ห้อง|ชั้น|class|room|ระดับ/i);
  take('name', /ชื่อ|name/i, /โรงเรียน|ครู|ทีม/);
  return m;
}

export function requiredKeys(line) {
  const k = ['name'];
  if (/\{รางวัล\}/.test(line)) k.push('award');
  if (/\{รายการ(แข่งขัน)?\}/.test(line)) k.push('comp');
  if (/\{(ชั้น\/ห้อง|ห้อง|ชั้น)\}/.test(line)) k.push('room');
  return k;
}

function fullName(prefix, name, surname) {
  prefix = (prefix || '').trim(); name = (name || '').trim(); surname = (surname || '').trim();
  let s = name;
  if (prefix && !name.startsWith(prefix)) s = prefix + name;
  if (surname) s += ' ' + surname;
  return s.replace(/\s{2,}/g, ' ').trim();
}

// edits = { [index]: {name, comp, award, room} } ที่ครูแก้ในตาราง, removed = Set ของแถวที่ลบ
export function buildRows(raw, mapping, edits = {}, removed = []) {
  const rm = new Set(removed);
  const out = [];
  raw.forEach((r, i) => {
    if (rm.has(i)) return;
    const g = k => (mapping[k] ? r[mapping[k]] || '' : '');
    const e = edits[i] || {};
    out.push({
      __i: i,
      __name: e.name ?? fullName(g('prefix'), g('name'), g('surname')),
      __comp: e.comp ?? g('comp'),
      __award: e.award ?? g('award'),
      __room: e.room ?? g('room'),
      __raw: r
    });
  });
  return out;
}

export function validate(rows, required) {
  const count = {};
  rows.forEach(r => { const k = r.__name + '|' + r.__comp; count[k] = (count[k] || 0) + 1; });
  let bad = 0, dup = 0;
  for (const r of rows) {
    const miss = required.filter(k => !String(r['__' + k] || '').trim());
    r.__missing = miss;
    r.__dup = count[r.__name + '|' + r.__comp] > 1;
    if (miss.length) bad++; else if (r.__dup) dup++;
  }
  return { total: rows.length, bad, dup, ok: rows.length - bad - dup };
}

export function downloadSampleExcel() {
  const aoa = [
    ['คำนำหน้า', 'ชื่อ', 'นามสกุล', 'ชั้น/ห้อง', 'รายการแข่งขัน', 'รางวัล'],
    ['เด็กหญิง', 'ตัวอย่าง', 'ใจดี', 'ม.1/1', 'โครงงานวิทยาศาสตร์ ม.ต้น', 'เหรียญทอง'],
    ['เด็กชาย', 'ตัวอย่าง', 'มีสุข', 'ม.1/3', 'โครงงานวิทยาศาสตร์ ม.ต้น', 'เหรียญเงิน'],
    ['นางสาว', 'ตัวอย่าง', 'รักเรียน', 'ม.4/1', 'ตอบปัญหาชีววิทยา', 'ชมเชย']
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [{ wch: 10 }, { wch: 16 }, { wch: 16 }, { wch: 10 }, { wch: 28 }, { wch: 14 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'รายชื่อ');
  XLSX.writeFile(wb, 'ตัวอย่างรายชื่อเกียรติบัตร.xlsx');
}
