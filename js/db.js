// ชั้นข้อมูล: Firebase (Firestore + Email/Password Auth) ถ้าใส่ config แล้ว
// ถ้ายังไม่ใส่ จะใช้ "โหมดทดลอง" เก็บใน IndexedDB ของเบราว์เซอร์
import { firebaseConfig } from './config.js';

const FB = 'https://www.gstatic.com/firebasejs/10.12.4/';
const CHUNK = 700000;            // ขนาดชิ้นของรูปพื้นหลัง (ตัวอักษร) ให้ไม่เกินขีดจำกัด 1 MB ต่อเอกสาร

export const isDemo = !firebaseConfig.apiKey || !firebaseConfig.projectId;
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const match = (doc, wheres = []) => wheres.every(([k, v]) => doc[k] === v);

/* ---------------- ที่เก็บแบบทดลอง (IndexedDB) ---------------- */
function makeDemoStore() {
  let dbp;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('khp-cert-demo', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('docs');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const run = async (mode, fn) => {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction('docs', mode);
      const req = fn(t.objectStore('docs'));
      t.oncomplete = () => res(req ? req.result : undefined);
      t.onerror = () => rej(t.error);
    });
  };
  // บัญชีจำลอง (โหมดทดลองเท่านั้น)
  const AK = 'khp-demo-accounts', CK = 'khp-demo-current';
  const accts = () => JSON.parse(localStorage.getItem(AK) || '{}');
  let listeners = [];
  const cur = () => { const e = localStorage.getItem(CK); const a = accts()[e]; return a ? { uid: a.uid, email: e } : null; };
  const fire = () => listeners.forEach(f => f(cur()));
  const err = code => Object.assign(new Error(code), { code });
  return {
    get: path => run('readonly', s => s.get(path)),
    set: (path, data) => run('readwrite', s => s.put(data, path)),
    del: path => run('readwrite', s => s.delete(path)),
    async list(col, wheres) {
      const d = await open();
      return new Promise((res, rej) => {
        const out = [];
        const range = IDBKeyRange.bound(col + '/', col + '/\uffff');
        const req = d.transaction('docs').objectStore('docs').openCursor(range);
        req.onsuccess = () => {
          const c = req.result;
          if (!c) return res(out.filter(x => match(x, wheres)));
          const rest = c.key.slice(col.length + 1);
          if (!rest.includes('/')) out.push({ id: rest, ...c.value });
          c.continue();
        };
        req.onerror = () => rej(req.error);
      });
    },
    auth: {
      current: cur,
      onChange(f) { listeners.push(f); setTimeout(() => f(cur()), 0); },
      async register(email, pw) {
        const a = accts();
        if (a[email]) throw err('auth/email-already-in-use');
        if (pw.length < 8) throw err('auth/weak-password');
        a[email] = { uid: 'u' + newId(), pw };
        localStorage.setItem(AK, JSON.stringify(a)); localStorage.setItem(CK, email); fire();
      },
      async login(email, pw) {
        const a = accts()[email];
        if (!a || a.pw !== pw) throw err('auth/invalid-credential');
        localStorage.setItem(CK, email); fire();
      },
      async reset() { /* โหมดทดลองไม่ส่งอีเมล */ },
      async logout() { localStorage.removeItem(CK); fire(); },
      async changePw(oldPw, newPw) {
        const c = cur(); const a = accts();
        if (a[c.email].pw !== oldPw) throw err('auth/invalid-credential');
        a[c.email].pw = newPw; localStorage.setItem(AK, JSON.stringify(a));
      }
    }
  };
}

/* ---------------- ที่เก็บจริง (Firebase) ---------------- */
async function makeFirebaseStore() {
  const [{ initializeApp }, fs, au] = await Promise.all([
    import(FB + 'firebase-app.js'), import(FB + 'firebase-firestore.js'), import(FB + 'firebase-auth.js')
  ]);
  const app = initializeApp(firebaseConfig);
  const fdb = fs.getFirestore(app);
  const auth = au.getAuth(app);
  auth.languageCode = 'th';
  const ref = p => fs.doc(fdb, p);
  return {
    get: async p => { const s = await fs.getDoc(ref(p)); return s.exists() ? s.data() : undefined; },
    set: (p, d) => fs.setDoc(ref(p), d),
    del: p => fs.deleteDoc(ref(p)),
    async list(col, wheres = []) {
      const q = wheres.length ? fs.query(fs.collection(fdb, col), ...wheres.map(([k, v]) => fs.where(k, '==', v))) : fs.collection(fdb, col);
      const snap = await fs.getDocs(q);
      return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    },
    async batch(ops) {
      const b = fs.writeBatch(fdb);
      ops.forEach(([kind, p, d]) => kind === 'set' ? b.set(ref(p), d) : b.delete(ref(p)));
      await b.commit();
    },
    auth: {
      current: () => auth.currentUser && { uid: auth.currentUser.uid, email: auth.currentUser.email },
      onChange: f => au.onAuthStateChanged(auth, u => f(u && { uid: u.uid, email: u.email })),
      register: (email, pw) => au.createUserWithEmailAndPassword(auth, email, pw),
      login: (email, pw) => au.signInWithEmailAndPassword(auth, email, pw),
      reset: email => au.sendPasswordResetEmail(auth, email),
      logout: () => au.signOut(auth),
      async changePw(oldPw, newPw) {
        const u = auth.currentUser;
        await au.reauthenticateWithCredential(u, au.EmailAuthProvider.credential(u.email, oldPw));
        await au.updatePassword(u, newPw);
      }
    }
  };
}

// ข้อความผิดพลาดตอนเข้าสู่ระบบ เป็นภาษาไทย
export function authMsg(e) {
  const c = e?.code || '';
  if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(c)) return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง';
  if (/email-already-in-use/.test(c)) return 'อีเมลนี้สมัครไว้แล้ว ลองเข้าสู่ระบบ หรือกด "ลืมรหัสผ่าน"';
  if (/weak-password/.test(c)) return 'รหัสผ่านสั้นเกินไป ใช้อย่างน้อย 8 ตัว';
  if (/invalid-email/.test(c)) return 'รูปแบบอีเมลไม่ถูกต้อง';
  if (/too-many-requests/.test(c)) return 'ลองผิดหลายครั้งเกินไป รอสักครู่แล้วลองใหม่';
  if (/network/.test(c)) return 'เชื่อมต่ออินเทอร์เน็ตไม่ได้';
  if (/operation-not-allowed/.test(c)) return 'ยังไม่ได้เปิดการเข้าระบบด้วยอีเมลใน Firebase (Authentication › Sign-in method › Email/Password)';
  if (/requires-recent-login/.test(c)) return 'ออกจากระบบแล้วเข้าใหม่ก่อน แล้วลองอีกครั้ง';
  return 'ทำรายการไม่สำเร็จ: ' + (e?.message || c);
}

/* ---------------- API ที่หน้าจอเรียกใช้ ---------------- */
let S = null;
let ME = null;                  // { uid, email, name, role, disabled }
const bgCache = new Map();

async function batch(ops) {
  if (S.batch) return S.batch(ops);
  for (const [k, p, d] of ops) k === 'set' ? await S.set(p, d) : await S.del(p);
}
const sortNew = list => list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
const isAdm = () => ME?.role === 'admin';
const owner = () => ({ ownerUid: ME.uid, ownerName: ME.name || ME.email });

export const db = {
  mode: isDemo ? 'demo' : 'firebase',
  get me() { return ME; },
  get isAdmin() { return isAdm(); },

  async init() {
    if (S) return;
    S = isDemo ? makeDemoStore() : await makeFirebaseStore();
  },

  // ----- บัญชีครู -----
  onAuth(cb) { S.auth.onChange(cb); },
  login: (email, pw) => S.auth.login(email.trim(), pw),
  resetPassword: email => S.auth.reset(email.trim()),
  async logout() { ME = null; await S.auth.logout(); },
  changePassword: (oldPw, newPw) => S.auth.changePw(oldPw, newPw),
  async register(name, email, pw) {
    await S.auth.register(email.trim(), pw);
    await this.createProfile(name);
  },
  // สร้างข้อมูลครู: คนแรกของระบบเป็นผู้ดูแลอัตโนมัติ คนต่อไปรออนุมัติ
  async createProfile(name) {
    const u = S.auth.current();
    const base = { name: String(name || '').trim() || u.email, email: u.email, createdAt: Date.now() };
    const first = !(await S.get('config/bootstrap'));
    if (first) {
      try {
        await batch([['set', 'users/' + u.uid, { ...base, role: 'admin' }], ['set', 'config/bootstrap', { uid: u.uid, at: Date.now() }]]);
        return;
      } catch (e) { /* มีคนตั้งผู้ดูแลไปก่อนแล้ว */ }
    }
    await S.set('users/' + u.uid, { ...base, role: 'pending' });
  },
  async loadMe() {
    const u = S.auth.current();
    if (!u) { ME = null; return null; }
    const p = await S.get('users/' + u.uid).catch(() => null);
    ME = p ? { uid: u.uid, ...p, email: p.email || u.email } : { uid: u.uid, email: u.email, role: 'none' };
    return ME;
  },
  async updateMyName(name) {
    const p = await S.get('users/' + ME.uid);
    await S.set('users/' + ME.uid, { ...p, name: name.trim() });
    ME.name = name.trim();
  },
  // ผู้ดูแล
  async listUsers() { return (await S.list('users')).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)); },
  async setUser(uid, patch) {
    const p = await S.get('users/' + uid);
    await S.set('users/' + uid, { ...p, ...patch, ...(patch.role && patch.role !== 'pending' && !p.approvedAt ? { approvedAt: Date.now() } : {}) });
  },
  async pendingCount() {
    if (!isAdm()) return 0;
    try { return (await S.list('users', [['role', 'pending']])).length; } catch (e) { return 0; }
  },

  // ----- แม่แบบ (ใช้ร่วมกัน · แก้ได้เฉพาะเจ้าของและผู้ดูแล) -----
  canEditTemplate: t => isAdm() || (!!t.ownerUid && t.ownerUid === ME?.uid),
  async listTemplates() {
    const all = await S.list('templates');
    return all.sort((a, b) => (b.lastUsed || b.createdAt || 0) - (a.lastUsed || a.createdAt || 0));
  },
  async getTemplate(id) { const t = await S.get('templates/' + id); return t ? { id, ...t } : null; },
  async getTemplateBg(id) {
    if (bgCache.has(id)) return bgCache.get(id);
    const t = await S.get('templates/' + id);
    if (!t) throw new Error('ไม่พบแม่แบบ');
    const parts = [];
    for (let i = 0; i < (t.chunks || 0); i++) parts.push((await S.get(`templates/${id}/chunks/${i}`))?.data || '');
    const url = parts.join('');
    bgCache.set(id, url);
    return url;
  },
  async saveTemplate(tpl, bgDataUrl) {
    const id = tpl.id || newId();
    const old = tpl.id ? await S.get('templates/' + id) : null;
    const data = { ...tpl };
    delete data.id;
    data.updatedAt = Date.now();
    data.createdAt = data.createdAt || Date.now();
    if (old?.ownerUid) { data.ownerUid = old.ownerUid; data.ownerName = old.ownerName || ''; }
    else if (!old) Object.assign(data, owner());
    if (!old) await S.set('templates/' + id, { ...data, chunks: 0 });     // สร้างเอกสารก่อน กฎจะได้รู้ว่าใครเป็นเจ้าของ
    if (bgDataUrl) {
      const n = Math.ceil(bgDataUrl.length / CHUNK);
      const ops = [];
      for (let i = 0; i < n; i++) ops.push(['set', `templates/${id}/chunks/${i}`, { data: bgDataUrl.slice(i * CHUNK, (i + 1) * CHUNK) }]);
      for (let i = n; i < (old?.chunks || 0); i++) ops.push(['del', `templates/${id}/chunks/${i}`]);
      for (let i = 0; i < ops.length; i += 4) await batch(ops.slice(i, i + 4));
      data.chunks = n;
      bgCache.set(id, bgDataUrl);
    } else if (old) data.chunks = old.chunks;
    await S.set('templates/' + id, data);
    return id;
  },
  async patchTemplate(id, patch) {
    const t = await S.get('templates/' + id);
    if (t) await S.set('templates/' + id, { ...t, ...patch });
  },
  async touchTemplate(id) { await this.patchTemplate(id, { lastUsed: Date.now() }).catch(() => {}); },
  async deleteTemplate(id) {
    const t = await S.get('templates/' + id);
    const ops = [];
    for (let i = 0; i < (t?.chunks || 0); i++) ops.push(['del', `templates/${id}/chunks/${i}`]);
    ops.push(['del', 'templates/' + id]);
    await batch(ops);
    bgCache.delete(id);
  },

  // ----- ค่าที่ใช้ล่าสุด (แยกของแต่ละคน) -----
  async getDefaults() { return (await S.get('userSettings/' + ME.uid).catch(() => null)) || null; },
  async saveDefaults(d) { await S.set('userSettings/' + ME.uid, d); },

  // ----- งานเกียรติบัตร -----
  // all=true: ผู้ดูแลเห็นงานทุกคน · ครูเห็นเฉพาะของตัวเอง
  async listJobs(all = false) {
    const list = isAdm() && all ? await S.list('jobs') : await S.list('jobs', [['ownerUid', ME.uid]]);
    return sortNew(list);
  },
  async getJob(id) { const j = await S.get('jobs/' + id); return j ? { id, ...j } : null; },
  async saveJob(job) {
    const id = job.id || newId();
    const data = { ...job, updatedAt: Date.now() };
    delete data.id;
    if (!data.ownerUid) Object.assign(data, owner());
    const size = JSON.stringify(data).length;
    if (size > 950000) throw new Error('งานนี้มีข้อมูลใหญ่เกินไป (รูปตรา/ลายเซ็นใหญ่เกิน) ลองใช้รูปที่เล็กลง');
    await S.set('jobs/' + id, data);
    return id;
  },
  async deleteJob(id) { await S.del('jobs/' + id); },
  async listPublishedJobs() { return S.list('jobs', [['publish', true]]); },

  // ----- แบบประเมินก่อนรับเกียรติบัตร -----
  // evals/{jobId}__{key} = คำตอบ (เจ้าของงานและผู้ดูแลอ่านได้) · evalDone/{jobId}__{key} = ทำแล้ว (ใครก็อ่านได้ ไม่มีคำตอบ)
  async evalIsDone(jobId, key) {
    try { return !!(await S.get(`evalDone/${jobId}__${key}`)); } catch (e) { return false; }
  },
  async submitEval(job, key, data) {
    const id = `${job.id}__${key}`;
    const at = Date.now();
    await batch([
      ['set', 'evals/' + id, { jobId: job.id, ownerUid: job.ownerUid || '', rowKey: key, name: data.name, room: data.room || '', answers: data.answers, at }],
      ['set', 'evalDone/' + id, { jobId: job.id, at }]
    ]);
  },
  async listEvals(job) {
    if (isAdm()) return S.list('evals', [['jobId', job.id]]);
    return S.list('evals', [['jobId', job.id], ['ownerUid', ME.uid]]);
  },

  // ----- ใบลงเวลา -----
  async listSignins(all = false) {
    const list = isAdm() && all ? await S.list('signins') : await S.list('signins', [['ownerUid', ME.uid]]);
    return sortNew(list);
  },
  async getSignin(id) { const s = await S.get('signins/' + id); return s ? { id, ...s } : null; },
  async saveSignin(s) {
    const id = s.id || newId();
    const data = { ...s, updatedAt: Date.now() };
    delete data.id;
    if (!data.ownerUid) Object.assign(data, owner());
    await S.set('signins/' + id, data);
    return id;
  },
  async deleteSignin(id) { await S.del('signins/' + id); },

  // ----- ย้ายข้อมูลจากระบบ PIN เดิม (ผู้ดูแล) -----
  async unclaimed() {
    if (!isAdm()) return { jobs: [], signins: [], templates: [], defaults: null };
    const [jobs, signins, templates, defaults, mine] = await Promise.all([
      S.list('jobs'), S.list('signins'), S.list('templates'),
      S.get('settings/defaults').catch(() => null), S.get('userSettings/' + ME.uid).catch(() => null)
    ]);
    return {
      jobs: jobs.filter(x => !x.ownerUid), signins: signins.filter(x => !x.ownerUid), templates: templates.filter(x => !x.ownerUid),
      defaults: !mine && defaults ? defaults : null
    };
  },
  async claimAll(u, onProgress) {
    const items = [...u.jobs.map(x => ['jobs', x]), ...u.signins.map(x => ['signins', x]), ...u.templates.map(x => ['templates', x])];
    let done = 0;
    for (const [col, x] of items) {
      const { id, ...data } = x;
      await S.set(`${col}/${id}`, { ...data, ...owner() });
      onProgress?.(++done / items.length);
    }
    if (u.defaults) await S.set('userSettings/' + ME.uid, u.defaults);
  },

  // ----- สำรองข้อมูลทั้งหมด (ผู้ดูแล) -----
  async backup(onProgress) {
    const out = { app: 'khp-certificate', at: new Date().toISOString(), by: ME.email };
    for (const col of ['users', 'jobs', 'signins', 'evals', 'userSettings']) out[col] = await S.list(col).catch(() => []);
    const tpls = await S.list('templates');
    out.templates = [];
    for (let i = 0; i < tpls.length; i++) {
      const t = tpls[i];
      out.templates.push({ ...t, background: await this.getTemplateBg(t.id).catch(() => '') });
      onProgress?.((i + 1) / tpls.length);
    }
    return new Blob([JSON.stringify(out)], { type: 'application/json' });
  }
};

// รหัสประจำนักเรียนในงาน (ใช้ชื่อ ไม่ใช้ลำดับแถว เพื่อให้ยังตรงกันแม้ดึงรายชื่อใหม่)
export async function personKey(name) {
  return (await sha256('khp-eval:' + String(name || '').replace(/\s+/g, ''))).slice(0, 20);
}

// ชุดคำถามมาตรฐาน
export const STANDARD_EVAL = [
  { text: 'ได้รับความรู้หรือประสบการณ์ใหม่จากกิจกรรมนี้', type: 'rate', req: true },
  { text: 'ระยะเวลาในการจัดกิจกรรมเหมาะสม', type: 'rate', req: true },
  { text: 'สถานที่และสิ่งอำนวยความสะดวกเหมาะสม', type: 'rate', req: true },
  { text: 'ครูหรือวิทยากรอธิบายได้ชัดเจน', type: 'rate', req: true },
  { text: 'ความพึงพอใจต่อกิจกรรมโดยรวม', type: 'rate', req: true },
  { text: 'ข้อเสนอแนะเพิ่มเติม', type: 'text', req: false }
];

// ระดับการประเมิน: คำอธิบายของคะแนนแต่ละค่า (ลำดับจากคะแนนสูงสุดลงมา)
const LABELS = {
  2: ['มาก', 'น้อย'],
  3: ['มาก', 'ปานกลาง', 'น้อย'],
  4: ['มากที่สุด', 'มาก', 'น้อย', 'น้อยที่สุด'],
  5: ['มากที่สุด', 'มาก', 'ปานกลาง', 'น้อย', 'น้อยที่สุด']
};
export const evalMaxOf = job => Math.min(10, Math.max(2, +job?.evalMax || 5));
// คืนค่า [{v, label}] จากคะแนนสูงสุด → 1
export function scaleOf(max) {
  const L = LABELS[max];
  return Array.from({ length: max }, (_, i) => {
    const v = max - i;
    return { v, label: L ? L[i] : v === max ? 'มากที่สุด' : v === 1 ? 'น้อยที่สุด' : '' };
  });
}
// แปลผลค่าเฉลี่ย: ช่วงละ 1 คะแนน (เช่น 5 ระดับ: 4.51–5.00 มากที่สุด … 1.00–1.50 น้อยที่สุด)
export function levelOf(mean, max) {
  const v = Math.min(max, Math.max(1, Math.ceil(mean - 0.5)));
  return scaleOf(max).find(s => s.v === v)?.label || ('ระดับ ' + v);
}
export function criteriaText(max) {
  return scaleOf(max).map(({ v, label }) => {
    const lo = v === 1 ? 1 : v - 0.49, hi = v === max ? max : v + 0.5;
    return `${lo.toFixed(2)}–${hi.toFixed(2)} ${label || 'ระดับ ' + v}`;
  }).join(' · ');
}

// งานนี้ต้องประเมินก่อนรับไหม (ปิดรับแล้ว = รับได้เลย)
export function evalRequired(job) {
  if (!job.evalOn || !(job.evalQs || []).length) return false;
  if (job.evalClose) {
    const today = new Date();
    const t = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    if (t > job.evalClose) return false;
  }
  return true;
}
