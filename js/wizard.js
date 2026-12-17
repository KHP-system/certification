// หน้าสร้างเกียรติบัตร: พาทำทีละขั้น 8 ขั้น
import { db } from './db.js';
import { DEFAULT_SCHOOL, DEFAULT_SIGNER, SAMPLE_SHEET_URL } from './config.js';
import * as R from './render.js';
import * as I from './importer.js';
import * as X from './exporter.js';
import { $, esc, ICON, toast, confirmBox, imageFileToDataUrl, progressHTML } from './ui.js';

export const TYPES = ['ได้รับรางวัล', 'เข้าร่วมกิจกรรม', 'ครูผู้ฝึกสอน', 'กรรมการ', 'อื่นๆ'];
export const LINES = [
  'ได้รับรางวัล{รางวัล} การแข่งขัน{รายการแข่งขัน}',
  'ได้เข้าร่วมกิจกรรม{รายการแข่งขัน}',
  'เป็นครูผู้ฝึกสอนนักเรียนที่ได้รับรางวัล{รางวัล} การแข่งขัน{รายการแข่งขัน}',
  'ได้ปฏิบัติหน้าที่กรรมการตัดสินการแข่งขัน{รายการแข่งขัน}',
  ''
];
const STEPS = ['ข้อมูลงาน', 'เลือกแม่แบบ', 'ประเภท', 'ผู้ลงนาม', 'ตราและโลโก้', 'นำเข้ารายชื่อ', 'ตรวจข้อมูล', 'ดาวน์โหลด'];
const KEY = 'khp-cert-wizard';

let W = null;          // สถานะของงานที่กำลังทำ
let C = null;          // บริบทของแอป (view, templates, defaults, go)
let rowsCache = null;
let pvTimer = null;
let busy = false;

export function freshWizard(d) {
  return {
    step: 1, maxStep: 1, jobId: null, fromDefaults: !!d,
    school: d?.school || DEFAULT_SCHOOL, event: '', hasDate: false, dateMode: 'single', date: '', dateEnd: '', numFmt: 'thai',
    tplId: d?.lastTplId || null, type: 0, line: LINES[0], editLine: false,
    signerName: d?.signerName ?? DEFAULT_SIGNER.name, signerTitle: d?.signerTitle ?? DEFAULT_SIGNER.title,
    signature: d?.signature || '', logos: d?.logos || [],
    method: '', fileName: '', sheets: null, sheetIdx: 0, sheetUrl: '', headers: [], raw: [],
    mapping: {}, edits: {}, removed: [],
    split: '', group: 'all', fmt: 'pdf', dpi: 200, publish: true, pvIndex: 0, longPreview: false
  };
}
const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(W)); } catch (e) { /* เต็ม: ข้าม */ } };
export function clearWizard() { W = null; rowsCache = null; sessionStorage.removeItem(KEY); }
export function setWizardTemplate(id) {
  try { W = W || JSON.parse(sessionStorage.getItem(KEY)); } catch (e) {}
  if (W) { W.tplId = id; save(); }
}
export function loadJobIntoWizard(job, step, asCopy) {
  const base = freshWizard(null);
  W = { ...base };
  for (const k of Object.keys(base)) if (k in job) W[k] = job[k];
  W.jobId = asCopy ? null : job.id;
  W.done = false; askResume = false;
  if (asCopy) { W.event = (job.event || '') + ' (สำเนา)'; W.publish = false; }
  W.step = step; W.maxStep = asCopy ?
