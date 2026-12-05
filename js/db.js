// ชั้นข้อมูล: ใช้ Firebase (Firestore + Anonymous Auth) ถ้าใส่ config แล้ว
// ถ้ายังไม่ใส่ จะใช้ "โหมดทดลอง" เก็บใน IndexedDB ของเบราว์เซอร์
import { firebaseConfig } from './config.js';

const FB = 'https://www.gstatic.com/firebasejs/10.12.4/';
const CHUNK = 700000;            // ขนาดชิ้นของรูปพื้นหลัง (ตัวอักษร) ให้ไม่เกินขีดจำกัด 1 MB ต่อเอกสาร
const ADMIN_FLAG = 'khp-cert-admin';

export const isDemo = !firebaseConfig.apiKey || !firebaseConfig.projectId;
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const pinKey = pin => sha256('khp-cert:' + String(pin).trim());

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
  return {
    get: path => run('readonly', s => s.get(path)),
    set: (path, data) => run('readwrite', s => s.put(data, path)),
    del: path => run('readwrite', s => s.delete(path)),
    async list(col) {
      const d = await open();
      return new Promise((res, rej) => {
        const out = [];
        const range = IDBKeyRange.bound(col + '/', col + '/￿');
        const req = d.transaction('docs').objectStore('docs').openCursor(range);
        req.onsuccess = () => {
          const c = req.result;
          if (!c) return res(out);
          const rest = c.key.slice(col.length + 1);
          if (!rest.includes('/')) out.push({ id: rest, ...c.value });
          c.continue();
        };
        req.onerror = () => rej(req.error);
      });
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
  await new Promise((res, rej) => {
    const stop = au.onAuthStateChanged(auth, u => {
      if (u) { stop(); res(); } else au.signInAnonymously(auth).catch(e => { stop(); rej(e); });
    });
  });
  const ref = p => fs.doc(fdb, p);
  return {
    uid: () => auth.currentUser.uid,
    get: async p => { const s = await fs.getDoc(ref(p)); return s.exists() ? s.data() : undefined; },
    set: (p, d) => fs.setDoc(ref(p), d),
    del: p => fs.deleteDoc(ref(p)),
    async list(col, whereEq) {
      const q = whereEq ? fs.query(fs.collection(fdb, col), fs.where(whereEq[0], '==', whereEq[1])) : fs.collection(fdb, col);
      const snap = await fs.getDocs(q);
      return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    },
    async batch(ops) {
      const b = fs.writeBatch(fdb);
      ops.forEach(([kind, p, d]) => kind === 'set' ? b.set(ref(p), d) : b.delete(ref(p)));
      await b.commit();
    }
  };
}

/* ---------------- API ที่หน้าจอเรียกใช้ ---------------- */
let S = null;
const bgCache = new Map();

async function batch(ops) {
  if (S.batch) return S.batch(ops);
  for (const [k, p, d] of ops) k === 'set' ? await S.set(p, d) : await S.del(p);
}

export const db = {
  mode: isDemo ? 'demo' : 'firebase',

  async init() {
    if (S) return;
    S = isDemo ? makeDemoStore() : await makeFirebaseStore();
  },

  // ----- PIN -----
  async pinIsSet() { return !!(await S.get('config/public'))?.pinSet; },
  async setupPin(pin) {
    const key = await pinKey(pin);
    await batch([['set', 'config/secret', { key }], ['set', 'config/public', { pinSet: true, at: Date.now() }]]);
    return this.unlock(pin);
  },
  async unlock(pin) {
    const key = await pinKey(pin);
    if (isDemo) {
      const sec = await S.get('config/secret');
      if (!sec || sec.key !== key) return false;
      localStorage.setItem(ADMIN_FLAG, key);
      return true;
    }
    try { await S.set('admins/' + S.uid(), { key, at: Date.now() }); return true; }
    catch (e) { return false; }   // กฎของ Firestore ปฏิเสธ = PIN ไม่ถูก
  },
  async isUnlocked() {
    if (isDemo) {
      const sec = await S.get('config/secret');
      return !!sec && localStorage.getItem(ADMIN_FLAG) === sec.key;
    }
    try { return !!(await S.get('admins/' + S.uid())) && (await S.list('settings')) !== null; }
    catch (e) { return false; }     // อ่าน settings ไม่ได้ = PIN เปลี่ยนไปแล้ว
  },
  async lock() {
    if (isDemo) localStorage.removeItem(ADMIN_FLAG);
    else await S.del('admins/' + S.uid()).catch(() => {});
  },
  async changePin(newPin) {
    const key = await pinKey(newPin);
    await S.set('config/secret', { key });
    if (isDemo) localStorage.setItem(ADMIN_FLAG, key);
    else await S.set('admins/' + S.uid(), { key, at: Date.now() });
  },

  // ----- แม่แบบ -----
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
  async deleteTemplate(id) {
    const t = await S.get('templates/' + id);
    const ops = [];
    for (let i = 0; i < (t?.chunks || 0); i++) ops.push(['del', `templates/${id}/chunks/${i}`]);
    ops.push(['del', 'templates/' + id]);
    await batch(ops);
    bgCache.delete(id);
  },

  // ----- ค่าที่ใช้ล่าสุด -----
  async getDefaults() { return (await S.get('settings/defaults')) || null; },
  async saveDefaults(d) { await S.set('settings/defaults', d); },

  // ----- งานที่บันทึกไว้ -----
  async listJobs() { return (await S.list('jobs')).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)); },
  async getJob(id) { const j = await S.get('jobs/' + id); return j ? { id, ...j } : null; },
  async saveJob(job) {
    const id = job.id || newId();
    const data = { ...job, updatedAt: Date.now() };
    delete data.id;
    const size = JSON.stringify(data).length;
    if (size > 950000) throw new Error('งานนี้มีข้อมูลใหญ่เกินไป (รูปตรา/ลายเซ็นใหญ่เกิน) ลองใช้รูปที่เล็กลง');
    await S.set('jobs/' + id, data);
    return id;
  },
  async deleteJob(id) { await S.del('jobs/' + id); },
  async listPublishedJobs() {
    const all = isDemo ? await S.list('jobs') : await S.list('jobs', ['publish', true]);
    return all.filter(j => j.publish);
  }
};
