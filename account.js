// account.js: optional user accounts for MRM 2026, backed by Supabase.
// Talks to Supabase's Auth and REST APIs with fetch, so no external library is needed.
// Progress lives in localStorage while the site runs (as before); when a user is logged in,
// it is also saved to their own row in the `progress` table (see supabase/setup.sql).
// Must be loaded BEFORE the main script, so email links are handled before the router runs.
(function () {
  const SB_URL = 'https://kdpylzpjfouglvrywjjb.supabase.co';
  const SB_KEY = 'sb_publishable_z2BcO3BOQXzztv5RkX7KMw_KSi2iDKN'; // public key; data is protected by row level security
  const AUTH_KEY = 'mrm_auth';
  const K = { answered: 'answered_mcq_ids', flags: 'question_flags', session: 'mcq_session' };

  const read = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const write = (k, v) => { try { if (v === null || v === undefined) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const siteUrl = () => location.origin + location.pathname;

  let auth = read(AUTH_KEY, null);          // { access_token, refresh_token, expires_at, user }
  let status = { state: 'idle', at: null, error: '' }; // idle | saving | saved | offline | error
  let mode = 'signin';                       // signin | signup | forgot | sent | confirm
  let recovery = false, needsLogin = false, busy = false;
  let msg = { text: '', kind: '' };          // kind: '' | 'ok' | 'bad'
  const notify = () => { updateNav(); if (document.body && document.body.dataset.route === 'account') renderAccount(); };

  // ---------- Links from emails (confirm sign-up / reset password) ----------
  // Supabase redirects back with tokens in the URL hash. Read them before the router sees the hash.
  (function captureRedirect() {
    const h = location.hash.replace(/^#\/?/, '');
    if (!/(^|&)(access_token|error|error_description)=/.test(h)) return;
    const p = new URLSearchParams(h);
    if (p.get('error') || p.get('error_description')) {
      msg = { text: (p.get('error_description') || p.get('error')).replace(/\+/g, ' ') + '. Please try again.', kind: 'bad' };
    } else if (p.get('access_token')) {
      auth = { access_token: p.get('access_token'), refresh_token: p.get('refresh_token'),
        expires_at: Number(p.get('expires_at')) || Math.floor(Date.now() / 1000) + Number(p.get('expires_in') || 3600), user: null };
      write(AUTH_KEY, auth);
      needsLogin = true;
      if (p.get('type') === 'recovery') recovery = true;
      else msg = { text: 'Your email is confirmed and you are logged in.', kind: 'ok' };
    }
    history.replaceState(null, '', location.pathname + location.search + '#/account');
  })();

  // ---------- API ----------
  async function api(path, opts) {
    const { method = 'GET', body, token, headers = {} } = opts || {};
    const h = Object.assign({ apikey: SB_KEY }, headers);
    if (body !== undefined) h['Content-Type'] = 'application/json';
    if (token) h.Authorization = 'Bearer ' + token;
    let res;
    try { res = await fetch(SB_URL + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); }
    catch (e) { const err = new Error('You seem to be offline. Check your connection and try again.'); err.offline = true; throw err; }
    const text = await res.text();
    let data = null; try { data = text ? JSON.parse(text) : null; } catch (e) { /* not JSON */ }
    if (!res.ok) { const err = new Error(friendly(data, res.status)); err.status = res.status; throw err; }
    return data;
  }
  function friendly(d, s) {
    const m = (d && (d.msg || d.error_description || d.message || d.error)) || '';
    if (/invalid login credentials/i.test(m)) return 'Wrong email or password.';
    if (/already (been )?registered|already exists/i.test(m)) return 'An account with this email already exists. Try logging in instead.';
    if (/email not confirmed/i.test(m)) return 'Please confirm your email first. Check your inbox (and spam folder) for the link.';
    if (/rate limit|too many/i.test(m) || s === 429) return 'Too many attempts. Please wait a few minutes and try again.';
    if (/signups? not allowed|signup.*disabled/i.test(m)) return 'New sign-ups are currently closed.';
    if (/relation .* does not exist|could not find the table/i.test(m)) return 'The progress database has not been set up yet.';
    return m || ('Something went wrong (error ' + s + '). Please try again.');
  }

  // ---------- Session tokens ----------
  function setAuth(d) {
    auth = { access_token: d.access_token, refresh_token: d.refresh_token,
      expires_at: d.expires_at || Math.floor(Date.now() / 1000) + (d.expires_in || 3600),
      user: d.user || (auth && auth.user) || null };
    write(AUTH_KEY, auth);
  }
  let refreshing = null;
  function token() {
    if (!auth) return Promise.reject(new Error('Not logged in.'));
    if (auth.expires_at - 60 > Date.now() / 1000) return Promise.resolve(auth.access_token);
    if (!refreshing) {
      refreshing = api('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: auth.refresh_token } })
        .then(d => { setAuth(d); return auth.access_token; })
        .catch(e => {
          if (!e.offline && e.status >= 400 && e.status < 500) { endLocal(); msg = { text: 'Your login has expired. Please log in again.', kind: 'bad' }; notify(); }
          throw e;
        })
        .finally(() => { refreshing = null; });
    }
    return refreshing;
  }
  const uid = () => auth && auth.user && auth.user.id;
  const displayName = () => {
    const u = auth && auth.user; if (!u) return '';
    return ((u.user_metadata && u.user_metadata.full_name) || u.email || '').trim();
  };

  // ---------- Progress sync ----------
  const union = (a, b) => [...new Set([...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])])];
  const flagKey = f => (f.ts || '') + '|' + (f.question_text || '');
  function unionFlags(a, b) {
    const m = new Map();
    [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])].forEach(f => { if (f && typeof f === 'object') m.set(flagKey(f), f); });
    return [...m.values()].sort((x, y) => String(x.ts).localeCompare(String(y.ts)));
  }
  const newer = (a, b) => (!a ? (b || null) : !b ? a : ((b.savedAt || b.start || 0) > (a.savedAt || a.start || 0) ? b : a));
  const replace = { answered: false, flags: false }; // set when the user deliberately resets/clears, so old items are not merged back
  const same = (x, y) => JSON.stringify(x === undefined ? null : x) === JSON.stringify(y === undefined ? null : y);

  let timer = null, running = null, again = false;
  function changed(kind) {
    if (kind === 'answered' || kind === 'flags') replace[kind] = true;
    if (!uid()) return;
    status = { state: 'saving', at: status.at, error: '' }; notify();
    clearTimeout(timer); timer = setTimeout(() => { sync().catch(() => {}); }, 1200);
  }
  async function sync() {
    if (!uid()) return;
    if (running) { again = true; return running; }
    clearTimeout(timer);
    running = (async () => {
      const rep = { answered: replace.answered, flags: replace.flags };
      status = { state: 'saving', at: status.at, error: '' }; notify();
      try {
        const t = await token();
        const rows = await api('/rest/v1/progress?select=answered_ids,flags,session&user_id=eq.' + encodeURIComponent(uid()), { token: t });
        const remote = (rows && rows[0]) || {};
        const local = { answered: read(K.answered, []), flags: read(K.flags, []), session: read(K.session, null) };
        const merged = {
          answered_ids: rep.answered ? union(local.answered, []) : union(local.answered, remote.answered_ids),
          flags: rep.flags ? unionFlags(local.flags, []) : unionFlags(local.flags, remote.flags),
          session: newer(local.session, remote.session),
        };
        await api('/rest/v1/progress?on_conflict=user_id', { method: 'POST', token: await token(),
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: Object.assign({ user_id: uid(), updated_at: new Date().toISOString() }, merged) });
        if (rep.answered) replace.answered = false;
        if (rep.flags) replace.flags = false;
        // Re-read local storage: the user may have answered more while we were saving.
        const now = { answered: read(K.answered, []), flags: read(K.flags, []), session: read(K.session, null) };
        const fin = { answered: union(now.answered, merged.answered_ids), flags: unionFlags(now.flags, merged.flags), session: newer(now.session, merged.session) };
        const localChanged = !same(fin.answered, now.answered) || !same(fin.flags, now.flags) || !same(fin.session, now.session);
        if (localChanged) {
          write(K.answered, fin.answered); write(K.flags, fin.flags); write(K.session, fin.session);
          if (typeof window.onAccountDataChanged === 'function') window.onAccountDataChanged();
        }
        if (!same(fin.answered, merged.answered_ids) || !same(fin.flags, merged.flags) || !same(fin.session, merged.session)) again = true;
        status = { state: 'saved', at: Date.now(), error: '' };
      } catch (e) {
        status = { state: e.offline ? 'offline' : 'error', at: status.at, error: e.message };
        if (uid()) { clearTimeout(timer); timer = setTimeout(() => { sync().catch(() => {}); }, 30000); }
      }
      notify();
    })();
    try { await running; } finally { running = null; }
    if (again) { again = false; return sync(); }
    if (status.state === 'error' || status.state === 'offline') throw new Error(status.error);
  }

  // ---------- Auth actions ----------
  async function afterLogin() {
    if (!auth.user) auth.user = await api('/auth/v1/user', { token: await token() });
    write(AUTH_KEY, auth);
    needsLogin = false;
    notify();
    try { await sync(); } catch (e) { /* status line shows the problem; retries automatically */ }
    if (typeof window.onAccountDataChanged === 'function') window.onAccountDataChanged();
  }
  async function signIn(email, password) {
    setAuth(await api('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } }));
    await afterLogin();
  }
  async function signUp(name, email, password) {
    const d = await api('/auth/v1/signup?redirect_to=' + encodeURIComponent(siteUrl()), { method: 'POST', body: { email, password, data: { full_name: name } } });
    if (d && d.access_token) { setAuth(d); await afterLogin(); return 'in'; }
    return 'confirm';
  }
  function endLocal() {
    clearTimeout(timer);
    auth = null; write(AUTH_KEY, null);
    [K.answered, K.flags, K.session].forEach(k => write(k, null)); // keep the next person on this device from seeing this user's progress
    status = { state: 'idle', at: null, error: '' };
    if (typeof window.onAccountDataChanged === 'function') window.onAccountDataChanged();
  }
  async function signOut(force) {
    if (!force && status.state !== 'saved' && status.state !== 'idle') {
      try { await sync(); } catch (e) { throw Object.assign(new Error('Your latest progress could not be saved to your account yet (' + e.message + '). If you log out now, it will be lost from this device.'), { unsaved: true }); }
    }
    try { await api('/auth/v1/logout', { method: 'POST', token: await token() }); } catch (e) { /* token already invalid or offline: still log out here */ }
    endLocal();
  }

  // ---------- Navigation label ----------
  function updateNav() {
    const name = displayName();
    const label = uid() ? (name.split(/[\s@]/)[0] || 'Account') : 'Log in';
    document.querySelectorAll('[data-account-label]').forEach(el => { el.textContent = label; });
  }

  // ---------- Account screen ----------
  function stats() {
    const ids = new Set(read(K.answered, []));
    const count = qs => (Array.isArray(qs) ? qs.filter(q => ids.has(q.id)).length : 0);
    const main = typeof questionsBank !== 'undefined' ? questionsBank : [];
    const cpg = typeof cpgQuestions !== 'undefined' ? cpgQuestions : [];
    return [
      { n: count(main), of: main.length, label: 'Question Bank answered' },
      { n: count(cpg), of: cpg.length, label: 'CPG-MCQs answered' },
      { n: read(K.flags, []).length, of: null, label: 'Questions reported' },
    ];
  }
  function statusLine() {
    const s = status.state;
    if (s === 'saving') return { t: 'Saving to your account…', c: '' };
    if (s === 'offline') return { t: 'Offline. Your progress is kept on this device and will be saved when you are back online.', c: 'bad' };
    if (s === 'error') return { t: 'Could not save to your account: ' + status.error + ' Retrying automatically.', c: 'bad' };
    if (s === 'saved') return { t: 'All progress saved to your account.', c: 'ok' };
    return { t: '', c: '' };
  }
  const field = (id, label, type, ac, extra) =>
    `<label class="acct-field" for="${id}"><span>${label}</span><input class="input" id="${id}" name="${id}" type="${type}" autocomplete="${ac}" required ${extra || ''}></label>`;
  const msgHtml = () => msg.text ? `<p class="acct-msg ${msg.kind}" role="${msg.kind === 'bad' ? 'alert' : 'status'}">${esc(msg.text)}</p>` : '';

  function renderAccount() {
    const box = document.getElementById('account-body'), head = document.getElementById('account-title'), sub = document.getElementById('account-sub');
    if (!box) return;
    let h = '';
    if (recovery && auth) {
      head.textContent = 'Set a new password'; sub.textContent = 'Choose a new password for your account.';
      h = `<form class="acct-form" data-form="newpw">${field('acct-pw', 'New password', 'password', 'new-password', 'minlength="6"')}${field('acct-pw2', 'Confirm new password', 'password', 'new-password', 'minlength="6"')}
        ${msgHtml()}<button class="btn btn-primary btn-block" type="submit" ${busy ? 'disabled' : ''}>Save new password</button></form>`;
    } else if (needsLogin) {
      head.textContent = 'Logging you in'; sub.textContent = '';
      h = `<p class="acct-note">One moment…</p>${msgHtml()}`;
    } else if (uid()) {
      const u = auth.user, name = displayName(), st = statusLine();
      head.textContent = 'Your account';
      sub.textContent = 'Your answered questions, reports and quiz in progress are saved to your account, so they follow you to any device.';
      h = `<div class="acct-who"><span class="acct-avatar" aria-hidden="true">${esc((name || '?').charAt(0).toUpperCase())}</span>
          <div><strong>${esc((u.user_metadata && u.user_metadata.full_name) || 'Logged in')}</strong><span>${esc(u.email || '')}</span></div></div>
        <div class="acct-stats">${stats().map(s => `<div class="acct-stat"><b>${s.n.toLocaleString()}</b><span>${s.of !== null ? 'of ' + s.of.toLocaleString() + ' · ' : ''}${esc(s.label)}</span></div>`).join('')}</div>
        <p class="acct-sync ${st.c}" aria-live="polite">${esc(st.t)}</p>
        ${msgHtml()}
        <details class="acct-more"><summary>Change password</summary>
          <form class="acct-form" data-form="changepw">${field('acct-pw', 'New password', 'password', 'new-password', 'minlength="6"')}${field('acct-pw2', 'Confirm new password', 'password', 'new-password', 'minlength="6"')}
          <button class="btn btn-ghost btn-block" type="submit" ${busy ? 'disabled' : ''}>Update password</button></form></details>
        <div class="acct-actions"><button class="btn btn-ghost" type="button" data-act="${msg.unsaved ? 'logout-force' : 'logout'}" ${busy ? 'disabled' : ''}>${msg.unsaved ? 'Log out anyway' : 'Log out'}</button></div>`;
    } else if (mode === 'signup') {
      head.textContent = 'Create an account'; sub.textContent = 'Save your progress and pick up where you left off on any device.';
      h = `<form class="acct-form" data-form="signup">${field('acct-name', 'Name', 'text', 'name', 'maxlength="60"')}${field('acct-email', 'Email', 'email', 'username')}${field('acct-pw', 'Password', 'password', 'new-password', 'minlength="6"')}
        <p class="acct-note">At least 6 characters. Progress you have already made on this device as a guest will be added to your new account.</p>
        ${msgHtml()}<button class="btn btn-primary btn-block" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'Creating account…' : 'Create account'}</button></form>
        <p class="acct-switch">Already have an account? <button class="acct-link" type="button" data-mode="signin">Log in</button></p>`;
    } else if (mode === 'forgot') {
      head.textContent = 'Reset your password'; sub.textContent = 'We will email you a link to set a new password.';
      h = `<form class="acct-form" data-form="forgot">${field('acct-email', 'Email', 'email', 'username')}${msgHtml()}
        <button class="btn btn-primary btn-block" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'Sending…' : 'Send reset link'}</button></form>
        <p class="acct-switch"><button class="acct-link" type="button" data-mode="signin">Back to log in</button></p>`;
    } else if (mode === 'sent' || mode === 'confirm') {
      head.textContent = 'Check your email';
      sub.textContent = mode === 'sent' ? 'If an account exists for that email, a password reset link is on its way.' : 'We sent you a link to confirm your email address. Open it on this device to finish creating your account.';
      h = `<p class="acct-note">Can't find it? Check your spam or junk folder. The link expires after a while, so use it soon.</p>
        <p class="acct-switch"><button class="acct-link" type="button" data-mode="signin">Back to log in</button></p>`;
    } else {
      head.textContent = 'Log in'; sub.textContent = 'Log in to save your progress to your account. You can keep using the site without one.';
      h = `<form class="acct-form" data-form="signin">${field('acct-email', 'Email', 'email', 'username')}${field('acct-pw', 'Password', 'password', 'current-password')}
        ${msgHtml()}<button class="btn btn-primary btn-block" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'Logging in…' : 'Log in'}</button></form>
        <p class="acct-switch"><button class="acct-link" type="button" data-mode="forgot">Forgot password?</button></p>
        <p class="acct-switch">New here? <button class="acct-link" type="button" data-mode="signup">Create an account</button></p>`;
    }
    // Keep what the user already typed if we re-render the same form.
    const kept = {}; box.querySelectorAll('input').forEach(i => { if (i.type !== 'password') kept[i.id] = i.value; });
    box.innerHTML = h;
    box.querySelectorAll('input').forEach(i => { if (kept[i.id]) i.value = kept[i.id]; });
  }

  async function run(fn) {
    busy = true; msg = { text: '', kind: '' }; renderAccount();
    try { await fn(); }
    catch (e) { msg = { text: e.message, kind: 'bad', unsaved: !!e.unsaved }; }
    busy = false; renderAccount(); updateNav();
  }
  function bindAccountScreen() {
    const box = document.getElementById('account-body');
    if (!box || box.dataset.bound) return;
    box.dataset.bound = '1';
    box.addEventListener('click', e => {
      const m = e.target.closest('[data-mode]');
      if (m) { mode = m.dataset.mode; msg = { text: '', kind: '' }; renderAccount(); const f = box.querySelector('input'); if (f) f.focus(); return; }
      const a = e.target.closest('[data-act]');
      if (a) run(async () => { await signOut(a.dataset.act === 'logout-force'); mode = 'signin'; msg = { text: 'You have logged out. Progress on this device was cleared.', kind: 'ok' }; });
    });
    box.addEventListener('submit', e => {
      e.preventDefault();
      const f = e.target, v = id => { const el = f.querySelector('#' + id); return el ? el.value.trim() : ''; };
      const raw = id => { const el = f.querySelector('#' + id); return el ? el.value : ''; };
      const kind = f.dataset.form;
      if (kind === 'signin') run(() => signIn(v('acct-email'), raw('acct-pw')));
      if (kind === 'signup') run(async () => {
        if (!v('acct-name')) throw new Error('Please enter your name.');
        const r = await signUp(v('acct-name'), v('acct-email'), raw('acct-pw'));
        if (r === 'confirm') mode = 'confirm';
      });
      if (kind === 'forgot') run(async () => {
        await api('/auth/v1/recover?redirect_to=' + encodeURIComponent(siteUrl()), { method: 'POST', body: { email: v('acct-email') } });
        mode = 'sent';
      });
      if (kind === 'newpw' || kind === 'changepw') run(async () => {
        if (raw('acct-pw') !== raw('acct-pw2')) throw new Error('The two passwords do not match.');
        auth.user = await api('/auth/v1/user', { method: 'PUT', token: await token(), body: { password: raw('acct-pw') } });
        write(AUTH_KEY, auth);
        if (kind === 'newpw') { recovery = false; if (needsLogin) await afterLogin(); }
        msg = { text: 'Your password has been updated.', kind: 'ok' };
      });
    });
  }

  // ---------- Public interface ----------
  window.Account = {
    name: displayName,
    isLoggedIn: () => !!uid(),
    setMode(m) { if (!uid()) { mode = m; msg = { text: '', kind: '' }; } },
    changed,
    render() { bindAccountScreen(); renderAccount(); },
    init() {
      updateNav();
      if (auth && (needsLogin || !auth.user)) {
        // After a password-reset link, wait until the new password is set before loading anything.
        if (!recovery) afterLogin().catch(e => { needsLogin = false; endLocal(); msg = { text: e.message, kind: 'bad' }; notify(); });
      } else if (uid()) sync().catch(() => {});
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && uid() && !recovery) sync().catch(() => {}); else if (document.visibilityState === 'hidden' && uid() && status.state === 'saving') sync().catch(() => {}); });
      window.addEventListener('online', () => { if (uid()) sync().catch(() => {}); });
    },
  };
})();
