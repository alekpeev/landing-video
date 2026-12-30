/* Storage for the notes: Supabase behind the small interface the page expects.
   The key below is the public (publishable) one. Rows and files are readable only
   by the owner's signed-in account, enforced by row level security. */
const Mozak = (() => {
  const URL_ = 'https://lgknexqbnrpntyasltxs.supabase.co', KEY = 'sb_publishable_WYQtDIlD8uP16dp3-EYriA_iYlR6XyR';
  const sb = supabase.createClient(URL_, KEY, { auth: { storageKey: 'mozak-auth', detectSessionInUrl: false } });
  const $ = i => document.getElementById(i), T = 'mozak_items';
  const M = { notes: new Map(), projects: new Map(), chats: new Map() }, subs = [];
  let uid = null, busy = 0, epoch = 0, fresh = false, ready;
  const signed = new Promise(ok => ready = ok);
  const code = e => ({ code: e?.code === '53100' ? 'quota_exceeded' : 'unavailable', message: e?.message || '' });
  const ck = () => 'mozak-cache-' + uid;
  const keep = () => { try { localStorage.setItem(ck(), JSON.stringify(Object.fromEntries(Object.entries(M).map(([k, m]) => [k, [...m]])))) } catch {} };
  const snap = c => { const docs = [...M[c]].map(([id, d]) => ({ id, exists: true, data: () => d })); return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: !fresh } } };
  const emit = c => subs.forEach(s => (!c || s.c === c) && s.f(snap(s.c)));

  async function pull() {
    if (!uid || busy) return;
    const at = epoch, rows = [];
    for (let i = 0; ; i += 1000) {
      const { data, error } = await sb.from(T).select('kind,id,data').order('kind').order('id').range(i, i + 999);
      if (error) return; rows.push(...data); if (data.length < 1000) break;
    }
    if (at !== epoch || busy) return;           // something was saved meanwhile: ask again next time
    const next = { notes: new Map(), projects: new Map(), chats: new Map() };
    for (const r of rows) next[r.kind]?.set(r.id, r.data);
    const same = fresh && Object.keys(M).every(k => JSON.stringify([...M[k]]) === JSON.stringify([...next[k]]));
    fresh = true; if (same) return;
    for (const k in M) M[k] = next[k]; keep(); emit();
  }
  async function save(kind, id, now, run) {     // show at once, put back if saving fails
    const old = M[kind].get(id); busy++; epoch++;
    now === null ? M[kind].delete(id) : M[kind].set(id, now); emit(kind);
    try { const { data, error } = await run(); if (error) throw error; if (data === false) throw { message: 'missing' }; keep() }
    catch (e) { old === undefined ? M[kind].delete(id) : M[kind].set(id, old); emit(kind); throw code(e) }
    finally { busy--; epoch++ }
  }
  const clean = d => JSON.parse(JSON.stringify(d));
  const db = {
    doc(path) { const [k, id] = path.split('/'); return {
      set: d => (d = clean(d), save(k, id, d, () => sb.from(T).upsert({ user_id: uid, kind: k, id, data: d, updated_at: new Date().toISOString() }))),
      update: p => (p = clean(p), save(k, id, { ...M[k].get(id), ...p }, () => sb.rpc('mozak_patch', { p_kind: k, p_id: id, p_data: p }))),
      delete: () => save(k, id, null, () => sb.from(T).delete().eq('kind', k).eq('id', id)) } },
    collection: c => ({ onSnapshot(f) { const s = { c, f }; subs.push(s); if (fresh || M[c].size) setTimeout(() => f(snap(c))); return () => subs.splice(subs.indexOf(s), 1) } })
  };

  /* pictures: private bucket, shown through links that expire */
  const links = new Map(), file = i => uid + '/' + i, WEEK = 604800;
  let ask = new Set(), t = 0;
  const url = i => { const l = links.get(i); if (l && l.till > Date.now()) return l.u; ask.add(i); clearTimeout(t); t = setTimeout(sign, 20); return 'data:,' };
  async function sign() {
    const ids = [...ask]; ask = new Set(); if (!ids.length || !uid) return;
    const { data } = await sb.storage.from('mozak').createSignedUrls(ids.map(file), WEEK);
    (data || []).forEach((d, n) => d.signedUrl && links.set(ids[n], { u: d.signedUrl, till: Date.now() + (WEEK - 3600) * 1000 }));
    document.querySelectorAll('[data-b]').forEach(e => { const l = links.get(e.dataset.b); if (l && e.getAttribute('src') !== l.u) { e.classList.remove('bad'); e.src = l.u } });
  }
  const assets = {
    async upload(b) {
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
      const { error } = await sb.storage.from('mozak').upload(file(id), b, { contentType: b.type || 'image/jpeg', cacheControl: '604800' });
      if (error) throw { code: /mime/i.test(error.message) ? 'unsupported_type' : /size|large/i.test(error.message) ? 'too_large' : /quota/i.test(error.message) ? 'quota_or_state' : 'upstream_error' };
      return { id };
    },
    async delete(i) { const { error } = await sb.storage.from('mozak').remove([file(i)]); if (error) throw code(error) }
  };

  function enter(user) {
    uid = user.id; $('login').hidden = true;
    try { const c = JSON.parse(localStorage.getItem(ck()) || '{}'); for (const k in M) M[k] = new Map(c[k] || []) } catch {}
    sb.auth.onAuthStateChange(e => e === 'SIGNED_OUT' && location.reload());
    ready(); pull(); setInterval(() => document.hidden || pull(), 30000);
    document.addEventListener('visibilitychange', () => document.hidden || pull());
  }
  addEventListener('DOMContentLoaded', async () => {
    const { data } = await sb.auth.getSession();
    if (data.session) return enter(data.session.user);
    $('login').hidden = false;
    $('lf').onsubmit = async e => {
      e.preventDefault(); $('lerr').textContent = ''; $('lbtn').disabled = true;
      const { data, error } = await sb.auth.signInWithPassword({ email: $('lem').value.trim(), password: $('lpw').value });
      $('lbtn').disabled = false;
      if (error) { $('lerr').textContent = /invalid/i.test(error.message) ? 'Грешен имейл или парола.' : 'Няма връзка. Опитай пак.'; return }
      $('lpw').value = ''; enter(data.user);
    };
  });
  window.claude = { use: async n => n === 'db' ? (await signed, db) : n === 'assets' ? (await signed, assets) : null };
  /* глас: записът отива до собствената функция mozak-voice, връща се текст */
  async function hear(blob, sec) {
    const { data } = await sb.auth.getSession(); if (!data.session) throw { code: 'login' };
    let r, j; const c = new AbortController(), t = setTimeout(() => c.abort(), 100000);
    try { r = await fetch(`${URL_}/functions/v1/mozak-voice?seconds=${Math.ceil(sec)}`, { method: 'POST', signal: c.signal, headers: { authorization: 'Bearer ' + data.session.access_token, apikey: KEY, 'content-type': blob.type }, body: blob }); j = await r.json() }
    catch { throw { code: 'net' } } finally { clearTimeout(t) }
    if (!r.ok) throw { code: j?.error || 'net' };
    return j.text;
  }
  const file_ = async i => { const { data, error } = await sb.storage.from('mozak').download(file(i)); if (error) throw { code: 'net' }; return data };
  return { url, file: file_, hear, voice: false /* става true, когато mozak-voice е качена */, out: async () => { try { localStorage.removeItem(ck()) } catch {} await sb.auth.signOut({ scope: 'local' }) } };
})();
