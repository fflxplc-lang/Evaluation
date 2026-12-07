/* Admin console: login, Dashboard, Setup */
(function () {
  'use strict';
  const { applyTheme, esc, fmt, api, copyText } = window.RMS;
  const API = '../api/admin.php';
  const $ = (id) => document.getElementById(id);
  const FORM_BASE = window.location.origin + window.location.pathname.replace(/admin\/?(index\.html)?$/, '');

  const state = {
    csrf: null,
    username: '',
    tab: 'dashboard',
    sub: 'questions',
    setup: null,     // { settings, pillars, questions, links }
    dash: null,
  };

  /* ================= Utilities ================= */
  function call(action, opts) {
    opts = opts || {};
    const qs = new URLSearchParams(Object.assign({ action }, opts.query || {}));
    const req = { method: opts.method || (opts.body ? 'POST' : 'GET'), headers: {} };
    if (req.method === 'POST') {
      req.headers['X-CSRF-Token'] = state.csrf || '';
      req.body = opts.body || {};
    }
    return api(API + '?' + qs.toString(), req).catch((err) => {
      if (err.status === 401 && action !== 'login') showLogin('Your session ended. Please sign in again.');
      throw err;
    });
  }

  let toastTimer;
  function toast(msg, type) {
    const t = $('toast');
    t.textContent = msg;
    t.className = 'fixed bottom-5 left-1/2 -translate-x-1/2 z-[60] px-4 py-3 rounded-xl shadow-lg text-sm font-semibold text-white ' + (type === 'error' ? 'bg-red-600' : 'bg-emerald-600');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), 3200);
  }
  const fail = (err) => toast(err.message || 'Something went wrong.', 'error');

  function fmtDate(utc) {
    if (!utc) return '';
    const d = new Date(utc.replace(' ', 'T') + 'Z');
    return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  }

  function debounce(fn, ms) {
    let t;
    return function () {
      clearTimeout(t);
      const args = arguments;
      t = setTimeout(() => fn.apply(null, args), ms);
    };
  }

  /* ================= Modal ================= */
  function openModal(html, wide) {
    const box = $('modal-box');
    box.className = 'fade-in relative w-full ' + (wide ? 'max-w-4xl' : 'max-w-2xl') + ' bg-white rounded-2xl shadow-xl border border-slate-200 my-auto';
    box.innerHTML = html;
    $('modal').classList.remove('hidden');
    document.body.classList.add('overflow-hidden');
    const first = box.querySelector('input, textarea, select');
    if (first) setTimeout(() => first.focus(), 50);
    return box;
  }
  function closeModal() {
    $('modal').classList.add('hidden');
    $('modal-box').innerHTML = '';
    document.body.classList.remove('overflow-hidden');
  }
  $('modal-backdrop').addEventListener('click', closeModal);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('modal').classList.contains('hidden')) closeModal(); });
  document.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeModal(); });

  function modalHeader(title, sub) {
    return `<div class="flex items-start justify-between gap-3 px-5 sm:px-6 pt-5 pb-3 border-b border-slate-100">
      <div><h3 class="text-lg font-extrabold text-brand-teal">${esc(title)}</h3>${sub ? `<p class="text-xs text-slate-500 mt-0.5">${sub}</p>` : ''}</div>
      <button type="button" data-close class="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 text-xl leading-none" aria-label="Close">×</button>
    </div>`;
  }

  function confirmDialog(message, okLabel) {
    return new Promise((resolve) => {
      const box = openModal(`${modalHeader('Please confirm')}
        <div class="px-5 sm:px-6 py-4 text-sm text-slate-700">${esc(message)}</div>
        <div class="px-5 sm:px-6 pb-5 flex justify-end gap-2">
          <button type="button" class="btn-secondary" data-no>Cancel</button>
          <button type="button" class="btn-danger" data-yes>${esc(okLabel || 'Delete')}</button>
        </div>`);
      box.querySelector('[data-yes]').onclick = () => { closeModal(); resolve(true); };
      box.querySelector('[data-no]').onclick = () => { closeModal(); resolve(false); };
    });
  }

  /**
   * Simple form builder. fields: [{name,label,type,value,options,required,help,rows,step,min,max,placeholder}]
   */
  function formModal(cfg) {
    const fieldHtml = cfg.fields.map((f) => {
      const id = 'fm-' + f.name;
      const req = f.required ? ' <span class="text-red-600">*</span>' : '';
      const help = f.help ? `<p class="text-[11px] text-slate-500 mt-1">${f.help}</p>` : '';
      let control;
      if (f.type === 'textarea') {
        control = `<textarea id="${id}" name="${f.name}" rows="${f.rows || 3}" class="input" ${f.required ? 'required' : ''} placeholder="${esc(f.placeholder || '')}">${esc(f.value)}</textarea>`;
      } else if (f.type === 'select') {
        control = `<select id="${id}" name="${f.name}" class="input">${f.options.map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(f.value) ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
      } else if (f.type === 'checkbox') {
        return `<label class="flex items-center gap-2.5 text-sm font-semibold text-slate-700 ${f.span === 2 ? 'sm:col-span-2' : ''}">
          <input type="checkbox" id="${id}" name="${f.name}" class="toggle" ${f.value ? 'checked' : ''} /> ${esc(f.label)}</label>`;
      } else {
        control = `<input id="${id}" name="${f.name}" type="${f.type || 'text'}" class="input" value="${esc(f.value)}" ${f.required ? 'required' : ''}
          ${f.step ? `step="${f.step}"` : ''} ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''} placeholder="${esc(f.placeholder || '')}" />`;
      }
      return `<div class="${f.span === 2 ? 'sm:col-span-2' : ''}"><label class="label" for="${id}">${esc(f.label)}${req}</label>${control}${help}</div>`;
    }).join('');

    const box = openModal(`${modalHeader(cfg.title, cfg.subtitle)}
      <form class="px-5 sm:px-6 py-4 space-y-4" novalidate>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">${fieldHtml}</div>
        <p class="form-error hidden text-xs font-semibold text-red-600"></p>
        <div class="flex justify-end gap-2 pt-1">
          <button type="button" class="btn-secondary" data-close>Cancel</button>
          <button type="submit" class="btn-primary">${esc(cfg.submitLabel || 'Save')}</button>
        </div>
      </form>`);

    const form = box.querySelector('form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const values = {};
      cfg.fields.forEach((f) => {
        const el = form.elements[f.name];
        values[f.name] = f.type === 'checkbox' ? el.checked : el.value;
      });
      const missing = cfg.fields.find((f) => f.required && String(values[f.name]).trim() === '');
      const errEl = form.querySelector('.form-error');
      if (missing) {
        errEl.textContent = `${missing.label} is required.`;
        errEl.classList.remove('hidden');
        return;
      }
      const btn = form.querySelector('[type=submit]');
      btn.disabled = true;
      try {
        await cfg.onSubmit(values);
        closeModal();
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
      } finally {
        btn.disabled = false;
      }
    });
  }

  /* ================= Auth ================= */
  function showLogin(msg) {
    state.csrf = null;
    $('app-view').classList.add('hidden');
    $('login-view').classList.remove('hidden');
    const e = $('login-error');
    e.textContent = msg || '';
    e.classList.toggle('hidden', !msg);
    setTimeout(() => $('login-user').focus(), 50);
  }

  function showApp(defaultPassword) {
    $('login-view').classList.add('hidden');
    $('app-view').classList.remove('hidden');
    $('admin-user').textContent = 'Signed in as ' + state.username;
    $('default-pass-warning').classList.toggle('hidden', !defaultPassword);
    switchTab(state.tab);
  }

  $('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('login-btn');
    btn.disabled = true;
    btn.textContent = 'Signing in…';
    $('login-error').classList.add('hidden');
    try {
      const d = await call('login', { body: { username: $('login-user').value.trim(), password: $('login-pass').value } });
      state.csrf = d.csrf;
      state.username = d.username;
      $('login-pass').value = '';
      showApp(d.defaultPassword);
    } catch (err) {
      $('login-error').textContent = err.message;
      $('login-error').classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Sign In';
    }
  });

  $('logout-btn').addEventListener('click', async () => {
    try { await call('logout', { body: {} }); } catch (e) { /* ignore */ }
    state.setup = null;
    showLogin();
  });

  $('goto-security').addEventListener('click', () => { state.sub = 'general'; switchTab('setup'); });

  /* ================= Tabs ================= */
  function switchTab(tab) {
    state.tab = tab;
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === tab));
    $('tab-dashboard').classList.toggle('hidden', tab !== 'dashboard');
    $('tab-setup').classList.toggle('hidden', tab !== 'setup');
    if (tab === 'dashboard') loadDashboard();
    else loadSetup().then(() => renderSub(state.sub)).catch(fail);
  }
  document.querySelectorAll('.tab-btn').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));

  /* ================= Dashboard ================= */
  function filters() {
    const f = { q: $('f-q').value.trim(), link: $('f-link').value, tier: $('f-tier').value, from: $('f-from').value, to: $('f-to').value };
    Object.keys(f).forEach((k) => { if (!f[k]) delete f[k]; });
    return f;
  }

  async function loadDashboard() {
    try {
      const d = await call('dashboard', { query: filters() });
      state.dash = d;
      renderDashboard();
    } catch (err) {
      fail(err);
    }
  }
  const loadDashboardDebounced = debounce(loadDashboard, 300);

  function fillSelect(sel, options) {
    const cur = sel.value;
    sel.innerHTML = options.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('');
    if (options.some((o) => String(o.value) === cur)) sel.value = cur;
  }

  function tierStyle(name) {
    const settings = state.setup ? state.setup.settings : null;
    const tiers = (state.dash && state.dash.stats.tiers) || (settings ? settings.tiers : []);
    const t = tiers.find((x) => x.name === name);
    return t ? `background:${t.color};color:${t.textColor}` : 'background:#E2E8F0;color:#334155';
  }

  function renderDashboard() {
    const d = state.dash;
    fillSelect($('f-link'), [{ value: '', label: 'All links' }, { value: 'none', label: 'No link (direct)' }]
      .concat(d.links.map((l) => ({ value: l.id, label: l.label + (l.active ? '' : ' (off)') }))));
    fillSelect($('f-tier'), [{ value: '', label: 'All tiers' }].concat(d.tierNames.map((t) => ({ value: t, label: t }))));

    const s = d.stats;
    const stat = (label, value, sub) => `<div class="card p-4"><p class="text-[11px] font-bold uppercase tracking-wider text-slate-400">${label}</p>
      <p class="text-2xl font-extrabold text-brand-teal mt-1">${value}</p>${sub ? `<p class="text-[11px] text-slate-500 mt-0.5">${sub}</p>` : ''}</div>`;
    const tierBars = s.tiers.map((t) => {
      const pct = s.count ? Math.round((t.count / s.count) * 100) : 0;
      return `<div class="flex items-center gap-2 text-[11px]"><span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${esc(t.color)}"></span>
        <span class="truncate flex-1 text-slate-600" title="${esc(t.name)}">${esc(t.name)}</span><span class="font-bold text-slate-800">${t.count}</span><span class="text-slate-400 w-9 text-right">${pct}%</span></div>`;
    }).join('');
    $('stats').innerHTML = stat('Participants', s.count, 'Matching the filters')
      + stat('Average score', s.avgPercent + '%', 'Across all participants')
      + stat('Highest score', Math.round(s.best) + '%', '')
      + `<div class="card p-4 col-span-2 lg:col-span-1"><p class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">Tier split</p><div class="space-y-1.5">${tierBars}</div></div>`;

    const rows = d.submissions;
    $('sub-empty').classList.toggle('hidden', rows.length > 0);
    $('sub-rows').innerHTML = rows.map((r) => `
      <tr class="hover:bg-slate-50 cursor-pointer" data-id="${r.id}">
        <td class="px-4 py-3"><p class="font-bold text-slate-800">${esc(r.name)}</p>${r.commitment ? `<p class="text-[11px] text-slate-500 truncate max-w-xs" title="${esc(r.commitment)}">🎯 ${esc(r.commitment)}</p>` : ''}</td>
        <td class="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">${esc(fmtDate(r.created_at))}</td>
        <td class="px-4 py-3 text-xs text-slate-600 hidden md:table-cell">${esc(r.link_label || (r.link_id ? 'Deleted link' : 'Direct'))}</td>
        <td class="px-4 py-3 whitespace-nowrap"><span class="font-extrabold text-brand-teal">${fmt(r.total_score)}</span><span class="text-slate-400 text-xs"> / ${fmt(r.max_score)}</span>
          <div class="w-20 h-1.5 bg-slate-100 rounded-full mt-1 overflow-hidden"><div class="h-full bg-brand-orange rounded-full" style="width:${Math.min(100, r.percent)}%"></div></div></td>
        <td class="px-4 py-3 hidden sm:table-cell"><span class="inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide" style="${tierStyle(r.tier_name)}">${esc(r.tier_name)}</span></td>
        <td class="px-4 py-3 text-right"><button type="button" class="text-xs font-bold text-brand-orange hover:underline">View →</button></td>
      </tr>`).join('');
  }

  ['f-link', 'f-tier', 'f-from', 'f-to'].forEach((id) => $(id).addEventListener('change', loadDashboard));
  $('f-q').addEventListener('input', loadDashboardDebounced);
  $('refresh-btn').addEventListener('click', () => { loadDashboard(); toast('Dashboard updated'); });
  $('export-btn').addEventListener('click', () => {
    window.location.href = API + '?' + new URLSearchParams(Object.assign({ action: 'export' }, filters())).toString();
  });
  $('sub-rows').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-id]');
    if (tr) openSubmission(parseInt(tr.dataset.id, 10));
  });

  async function openSubmission(id) {
    let s;
    try {
      s = (await call('submission', { query: { id } })).submission;
    } catch (err) {
      return fail(err);
    }
    const pillars = s.pillars.map((p) => `
      <div class="space-y-1">
        <div class="flex justify-between text-xs gap-2"><span class="font-bold text-slate-700">${esc(p.title)}</span><span class="font-extrabold text-brand-teal whitespace-nowrap">${fmt(p.score)} / ${fmt(p.max)} <span class="text-slate-400">(${p.percent}%)</span></span></div>
        <div class="h-2 bg-slate-100 rounded-full overflow-hidden"><div class="h-full ${p.bar_color === 'accent' ? 'bg-brand-orange' : 'bg-brand-teal'} rounded-full" style="width:${p.percent}%"></div></div>
      </div>`).join('');
    const answers = s.answers.map((a) => {
      const ratio = a.rating / a.scale_max;
      const tone = ratio >= 0.8 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : ratio >= 0.6 ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-red-50 text-red-700 border-red-200';
      return `<tr class="align-top">
        <td class="py-2.5 pr-3 text-xs font-extrabold text-brand-teal">Q${a.number}</td>
        <td class="py-2.5 pr-3"><p class="text-xs text-slate-800 leading-relaxed">${esc(a.text)}</p><p class="text-[10px] text-slate-400 mt-0.5">${esc(a.pillar)}</p></td>
        <td class="py-2.5 pr-3 whitespace-nowrap"><span class="inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${tone}">${a.rating}/${a.scale_max} · ${esc(a.label)}</span></td>
        <td class="py-2.5 text-xs font-bold text-slate-700 text-right whitespace-nowrap">${fmt(a.earned)} / ${fmt(a.points)}</td>
      </tr>`;
    }).join('');

    const box = openModal(`${modalHeader(s.name, esc(fmtDate(s.created_at)) + ' · ' + esc(s.link_label || (s.link_id ? 'Deleted link' : 'Direct')))}
      <div class="px-5 sm:px-6 py-4 space-y-5 max-h-[75vh] overflow-y-auto">
        <div class="flex flex-wrap items-center gap-3">
          <div class="px-4 py-2 rounded-xl bg-brand-teal text-white"><span class="text-xl font-extrabold">${fmt(s.total_score)}</span><span class="text-xs text-slate-300"> / ${fmt(s.max_score)} · ${Math.round(s.percent)}%</span></div>
          <span class="inline-block px-3 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wide" style="${tierStyle(s.tier_name)}">${esc(s.tier_name)}</span>
        </div>
        <div><h4 class="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">Pillar scores</h4><div class="space-y-2.5">${pillars}</div></div>
        <div><h4 class="text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">Answers</h4>
          <table class="w-full"><tbody class="divide-y divide-slate-100">${answers}</tbody></table></div>
        <div><h4 class="text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">7-day commitment</h4>
          <p class="text-sm text-slate-700">${s.commitment ? esc(s.commitment) : '<span class="text-slate-400">Not selected</span>'}</p></div>
      </div>
      <div class="px-5 sm:px-6 py-4 border-t border-slate-100 flex justify-between gap-2">
        <button type="button" class="btn-danger" data-del>Delete</button>
        <button type="button" class="btn-secondary" data-close>Close</button>
      </div>`, true);

    box.querySelector('[data-del]').onclick = async () => {
      if (!(await confirmDialog(`Delete ${s.name}'s submission? This cannot be undone.`))) return;
      try {
        await call('delete_submission', { body: { id: s.id } });
        toast('Submission deleted');
        loadDashboard();
      } catch (err) { fail(err); }
    };
  }

  /* ================= Setup ================= */
  async function loadSetup() {
    const d = await call('setup');
    state.setup = d;
    applyBrand(d.settings);
  }

  function applyBrand(settings) {
    applyTheme(settings.general.primaryColor, settings.general.accentColor);
    document.querySelectorAll('.brand-logo').forEach((el) => { el.textContent = settings.general.logoText; });
    document.querySelectorAll('.brand-title').forEach((el) => { el.textContent = settings.general.title; });
  }

  async function saveSettings(mutator, msg) {
    const next = JSON.parse(JSON.stringify(state.setup.settings));
    mutator(next);
    const d = await call('save_settings', { body: { settings: next } });
    state.setup.settings = d.settings;
    applyBrand(d.settings);
    toast(msg || 'Settings saved');
  }

  document.querySelectorAll('.sub-btn').forEach((b) => b.addEventListener('click', () => renderSub(b.dataset.sub)));

  function renderSub(sub) {
    state.sub = sub;
    document.querySelectorAll('.sub-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.sub === sub));
    const panel = $('setup-panel');
    panel.onclick = null; // each panel sets its own delegated handlers
    panel.oninput = null;
    panel.onchange = null;
    ({ questions: renderQuestionsPanel, scoring: renderScoringPanel, result: renderResultPanel, links: renderLinksPanel, general: renderGeneralPanel })[sub](panel);
  }

  function panelHead(title, sub, actions) {
    return `<div class="flex flex-wrap items-end justify-between gap-3 mb-4">
      <div><h2 class="text-xl font-extrabold text-brand-teal">${title}</h2><p class="text-xs text-slate-500 mt-0.5">${sub}</p></div>
      ${actions || ''}</div>`;
  }

  /* ----- Questions & points ----- */
  function renderQuestionsPanel(panel) {
    const { pillars, questions, settings } = state.setup;
    const scaleMax = settings.form.scaleLabels.length;
    const active = questions.filter((q) => q.active);
    const totalPoints = active.reduce((s, q) => s + q.points, 0);

    const pillarBlocks = pillars.map((p, pi) => {
      const qs = questions.filter((q) => q.pillar_id === p.id);
      const pts = qs.filter((q) => q.active).reduce((s, q) => s + q.points, 0);
      const rows = qs.map((q, qi) => `
        <div class="flex items-start gap-3 px-4 py-3 ${q.active ? '' : 'bg-slate-50 opacity-70'}">
          <span class="min-w-7 h-7 px-1 rounded-lg ${q.active ? 'bg-brand-tealSurface text-brand-teal' : 'bg-slate-200 text-slate-500'} font-extrabold text-xs flex items-center justify-center shrink-0">${q.active ? q.number : '–'}</span>
          <div class="flex-1 min-w-0">
            <p class="text-sm font-semibold text-slate-800 leading-relaxed">${esc(q.text)}</p>
            <div class="flex flex-wrap gap-1.5 mt-1.5 text-[10px] font-bold">
              <span class="px-2 py-0.5 rounded bg-brand-orangeSoft text-brand-orange">${fmt(q.points)} pts</span>
              ${q.active ? '<span class="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">Mandatory</span>' : '<span class="px-2 py-0.5 rounded bg-slate-200 text-slate-600">Hidden</span>'}
              ${q.tip || q.script ? '<span class="px-2 py-0.5 rounded bg-slate-100 text-slate-600">Has practical fix</span>' : ''}
            </div>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button type="button" class="icon-btn" title="Move up" data-qmove="${q.id}" data-dir="-1" ${qi === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" class="icon-btn" title="Move down" data-qmove="${q.id}" data-dir="1" ${qi === qs.length - 1 ? 'disabled' : ''}>↓</button>
            <button type="button" class="icon-btn" title="Edit" data-qedit="${q.id}">✎</button>
            <button type="button" class="icon-btn text-red-600" title="Delete" data-qdel="${q.id}">🗑</button>
          </div>
        </div>`).join('');
      return `<div class="card overflow-hidden">
        <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-50 border-b border-slate-100">
          <div class="min-w-0"><p class="text-[10px] font-extrabold uppercase tracking-[0.14em] text-brand-orange">Pillar ${pi + 1}</p>
            <p class="font-bold text-brand-teal">${esc(p.title)} <span class="font-normal text-xs text-slate-500">${esc(p.subtitle)}</span></p></div>
          <div class="flex items-center gap-1">
            <span class="text-xs font-bold text-slate-500 mr-2">${fmt(pts)} pts</span>
            <button type="button" class="icon-btn" title="Move up" data-pmove="${p.id}" data-dir="-1" ${pi === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" class="icon-btn" title="Move down" data-pmove="${p.id}" data-dir="1" ${pi === pillars.length - 1 ? 'disabled' : ''}>↓</button>
            <button type="button" class="icon-btn" title="Edit pillar" data-pedit="${p.id}">✎</button>
            <button type="button" class="icon-btn text-red-600" title="Delete pillar" data-pdel="${p.id}">🗑</button>
          </div>
        </div>
        <div class="divide-y divide-slate-100">${rows || '<p class="px-4 py-4 text-xs text-slate-500">No questions in this pillar yet.</p>'}</div>
        <div class="px-4 py-2.5 border-t border-slate-100"><button type="button" class="text-xs font-bold text-brand-orange hover:underline" data-qadd="${p.id}">+ Add question to this pillar</button></div>
      </div>`;
    }).join('');

    panel.innerHTML = panelHead('Questions & Points',
      `${active.length} mandatory questions · ${fmt(totalPoints)} total points. Participants see them numbered 1–${active.length} in this order, without pillar headings.`,
      `<div class="flex gap-2"><button type="button" class="btn-secondary" data-padd>+ Add pillar</button><button type="button" class="btn-primary" data-qadd="">+ Add question</button></div>`)
      + `<div class="card p-4 mb-4 text-xs text-slate-600 leading-relaxed bg-brand-tealSurface border-brand-teal/15">
          <strong class="text-brand-teal">How points work:</strong> each question earns <em>(rating ÷ ${scaleMax}) × its points</em>.
          With ${scaleMax} rating options and 5 points, a rating of 4 earns ${fmt((4 / scaleMax) * 5)} points. All visible questions are mandatory; hide a question instead of deleting it to keep it out of the form.
        </div>`
      + `<div class="space-y-4">${pillarBlocks || '<div class="card p-8 text-center text-sm text-slate-500">Add a pillar first, then add questions to it.</div>'}</div>`;

    panel.onclick = async (e) => {
      const t = e.target.closest('button');
      if (!t) return;
      try {
        if (t.hasAttribute('data-padd')) pillarForm(null);
        else if (t.dataset.pedit) pillarForm(pillars.find((p) => p.id === +t.dataset.pedit));
        else if (t.dataset.pdel) {
          const p = pillars.find((x) => x.id === +t.dataset.pdel);
          if (await confirmDialog(`Delete pillar "${p.title}"?`)) { await call('delete_pillar', { body: { id: p.id } }); await refreshQuestions('Pillar deleted'); }
        } else if (t.dataset.pmove) await move('pillars', pillars, +t.dataset.pmove, +t.dataset.dir);
        else if (t.hasAttribute('data-qadd')) questionForm(null, t.dataset.qadd ? +t.dataset.qadd : (pillars[0] && pillars[0].id));
        else if (t.dataset.qedit) questionForm(questions.find((q) => q.id === +t.dataset.qedit));
        else if (t.dataset.qdel) {
          const q = questions.find((x) => x.id === +t.dataset.qdel);
          if (await confirmDialog('Delete this question? Past submissions keep their answers, but it will be removed from the form.')) { await call('delete_question', { body: { id: q.id } }); await refreshQuestions('Question deleted'); }
        } else if (t.dataset.qmove) {
          const q = questions.find((x) => x.id === +t.dataset.qmove);
          await move('questions', questions.filter((x) => x.pillar_id === q.pillar_id), q.id, +t.dataset.dir);
        }
      } catch (err) { fail(err); }
    };
  }

  async function refreshQuestions(msg) {
    await loadSetup();
    renderSub('questions');
    if (msg) toast(msg);
  }

  async function move(type, list, id, dir) {
    const ids = list.map((x) => x.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await call('reorder', { body: { type, ids } });
    await refreshQuestions();
  }

  function pillarForm(p) {
    formModal({
      title: p ? 'Edit pillar' : 'Add pillar',
      subtitle: 'Pillars group questions for the score breakdown on the result page.',
      fields: [
        { name: 'title', label: 'Pillar title', value: p ? p.title : '', required: true, span: 2 },
        { name: 'subtitle', label: 'Subtitle', value: p ? p.subtitle : '', span: 2 },
        { name: 'bar_color', label: 'Bar colour on result page', type: 'select', value: p ? p.bar_color : 'primary', options: [{ value: 'primary', label: 'Primary (dark)' }, { value: 'accent', label: 'Accent (bright)' }] },
      ],
      onSubmit: async (v) => {
        await call('save_pillar', { body: Object.assign({ id: p ? p.id : 0 }, v) });
        await refreshQuestions(p ? 'Pillar updated' : 'Pillar added');
      },
    });
  }

  function questionForm(q, pillarId) {
    const { pillars } = state.setup;
    if (!pillars.length) return toast('Add a pillar first.', 'error');
    formModal({
      title: q ? 'Edit question' : 'Add question',
      subtitle: 'Visible questions are always mandatory for participants.',
      fields: [
        { name: 'text', label: 'Question', type: 'textarea', rows: 3, value: q ? q.text : '', required: true, span: 2 },
        { name: 'pillar_id', label: 'Pillar', type: 'select', value: q ? q.pillar_id : pillarId, options: pillars.map((p) => ({ value: p.id, label: p.title })) },
        { name: 'points', label: 'Points (max for this question)', type: 'number', step: '0.5', min: 0.5, value: q ? q.points : 5, required: true },
        { name: 'opportunity_title', label: 'Practical fix – title', value: q ? q.opportunity_title : '', span: 2, help: 'Shown on the result page when this is one of the lowest-rated questions.' },
        { name: 'tip', label: 'Practical fix – advice', type: 'textarea', rows: 3, value: q ? q.tip : '', span: 2 },
        { name: 'script', label: 'Field script (word-for-word)', type: 'textarea', rows: 3, value: q ? q.script : '', span: 2 },
        { name: 'active', label: 'Show this question in the form (mandatory)', type: 'checkbox', value: q ? q.active : true, span: 2 },
      ],
      onSubmit: async (v) => {
        await call('save_question', { body: Object.assign({ id: q ? q.id : 0 }, v, { pillar_id: +v.pillar_id, points: +v.points }) });
        await refreshQuestions(q ? 'Question updated' : 'Question added');
      },
    });
  }

  /* ----- Rating scale & tiers ----- */
  function renderScoringPanel(panel) {
    const s = state.setup.settings;
    const labels = s.form.scaleLabels.slice();
    const tiers = JSON.parse(JSON.stringify(s.tiers));

    function draw() {
      const labelRows = labels.map((l, i) => `
        <div class="flex items-center gap-2">
          <span class="w-8 h-9 rounded-lg bg-brand-tealSurface text-brand-teal font-extrabold text-sm flex items-center justify-center shrink-0">${i + 1}</span>
          <input class="input" data-label="${i}" value="${esc(l)}" maxlength="40" />
          <button type="button" class="icon-btn text-red-600" data-label-del="${i}" ${labels.length <= 2 ? 'disabled' : ''} title="Remove">×</button>
        </div>`).join('');
      const tierRows = tiers.map((t, i) => `
        <div class="card p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="inline-block px-3 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wide" style="background:${esc(t.color)};color:${esc(t.textColor)}">${esc(t.name || 'Tier name')}</span>
            <button type="button" class="text-xs font-bold text-red-600 hover:underline" data-tier-del="${i}" ${tiers.length <= 1 ? 'disabled' : ''}>Remove tier</button>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div><label class="label">Minimum score %</label><input type="number" min="0" max="100" step="1" class="input" data-tier="${i}" data-k="minPercent" value="${t.minPercent}" ${i === tiers.length - 1 ? 'disabled title="The lowest tier always starts at 0%"' : ''} /></div>
            <div class="sm:col-span-3"><label class="label">Tier name (badge)</label><input class="input" data-tier="${i}" data-k="name" value="${esc(t.name)}" /></div>
            <div class="sm:col-span-4"><label class="label">Headline</label><input class="input" data-tier="${i}" data-k="headline" value="${esc(t.headline)}" /></div>
            <div class="sm:col-span-4"><label class="label">Description</label><textarea rows="2" class="input" data-tier="${i}" data-k="description">${esc(t.description)}</textarea></div>
            <div><label class="label">Badge colour</label><input type="color" class="h-10 w-full rounded-lg border border-slate-300 p-1" data-tier="${i}" data-k="color" value="${esc(t.color)}" /></div>
            <div><label class="label">Badge text colour</label><input type="color" class="h-10 w-full rounded-lg border border-slate-300 p-1" data-tier="${i}" data-k="textColor" value="${esc(t.textColor)}" /></div>
          </div>
        </div>`).join('');

      panel.innerHTML = panelHead('Rating Scale & Tiers', 'The answer options participants choose from, and how total scores map to a result tier.',
        '<button type="button" class="btn-primary" data-save>Save changes</button>')
        + `<div class="grid grid-cols-1 xl:grid-cols-5 gap-5">
          <div class="xl:col-span-2 space-y-3">
            <div class="card p-4 space-y-2.5">
              <h3 class="font-bold text-brand-teal">Rating options</h3>
              <p class="text-xs text-slate-500">2–10 options. The last option is the top score.</p>
              ${labelRows}
              <button type="button" class="text-xs font-bold text-brand-orange hover:underline" data-label-add ${labels.length >= 10 ? 'disabled' : ''}>+ Add option</button>
            </div>
          </div>
          <div class="xl:col-span-3 space-y-3">
            <div class="flex items-center justify-between"><h3 class="font-bold text-brand-teal">Result tiers</h3>
              <button type="button" class="text-xs font-bold text-brand-orange hover:underline" data-tier-add>+ Add tier</button></div>
            <p class="text-xs text-slate-500 -mt-1">A participant gets the first tier whose minimum % they reach (highest first).</p>
            ${tierRows}
          </div>
        </div>`;
    }

    draw();
    panel.oninput = (e) => {
      const el = e.target;
      if (el.dataset.label != null) labels[+el.dataset.label] = el.value;
      if (el.dataset.tier != null) {
        const t = tiers[+el.dataset.tier];
        t[el.dataset.k] = el.dataset.k === 'minPercent' ? Number(el.value) : el.value;
        if (el.type === 'color' || el.dataset.k === 'name') {
          const badge = el.closest('.card').querySelector('span');
          badge.style.background = t.color;
          badge.style.color = t.textColor;
          badge.textContent = t.name || 'Tier name';
        }
      }
    };
    panel.onclick = async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-label-add')) { labels.push('Option ' + (labels.length + 1)); draw(); }
      else if (b.dataset.labelDel != null) { labels.splice(+b.dataset.labelDel, 1); draw(); }
      else if (b.hasAttribute('data-tier-add')) { tiers.splice(tiers.length - 1, 0, { minPercent: 50, name: 'New tier', headline: '', description: '', color: '#0EA5E9', textColor: '#FFFFFF' }); draw(); }
      else if (b.dataset.tierDel != null) { tiers.splice(+b.dataset.tierDel, 1); draw(); }
      else if (b.hasAttribute('data-save')) {
        try {
          await saveSettings((st) => { st.form.scaleLabels = labels; st.tiers = tiers; }, 'Scale & tiers saved');
          renderSub('scoring');
        } catch (err) { fail(err); }
      }
    };
  }

  /* ----- Result page ----- */
  function renderResultPanel(panel) {
    const r = state.setup.settings.result;
    const text = (k, label, help) => `<div><label class="label" for="r-${k}">${label}</label><input id="r-${k}" class="input" data-k="${k}" value="${esc(r[k])}" />${help ? `<p class="text-[11px] text-slate-500 mt-1">${help}</p>` : ''}</div>`;
    const area = (k, label) => `<div class="sm:col-span-2"><label class="label" for="r-${k}">${label}</label><textarea id="r-${k}" rows="2" class="input" data-k="${k}">${esc(r[k])}</textarea></div>`;
    const toggle = (k, label) => `<label class="flex items-center gap-2.5 text-sm font-semibold text-slate-700"><input type="checkbox" class="toggle" data-k="${k}" ${r[k] ? 'checked' : ''} /> ${label}</label>`;
    const section = (title, body) => `<div class="card p-4 sm:p-5 space-y-4"><h3 class="font-bold text-brand-teal">${title}</h3>${body}</div>`;

    panel.innerHTML = panelHead('Result Page', 'Choose what participants see after submitting, and change every heading and label.',
      `<div class="flex gap-2"><a href="${esc(FORM_BASE)}" target="_blank" rel="noopener" class="btn-secondary">Preview form ↗</a><button type="button" class="btn-primary" data-save>Save changes</button></div>`)
      + `<div class="space-y-4">`
      + section('Sections to show', `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          ${toggle('showGauge', 'Score ring')}${toggle('showPillars', 'Pillar breakdown')}${toggle('showFixes', 'Practical fixes')}
          ${toggle('showCommitment', '7-day commitment')}${toggle('showDownload', 'Download PDF button')}${toggle('showCopy', 'Copy summary button')}
          ${toggle('showRetake', 'Retake button')}</div>`)
      + section('Score card', `<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">${text('kicker', 'Report label')}${text('scoreLabel', 'Score ring label')}</div>`)
      + section('Pillar breakdown', `<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">${text('pillarsTitle', 'Title')}${text('pillarsSubtitle', 'Subtitle')}</div>`)
      + section('Practical fixes', `<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          ${text('fixesTitle', 'Title')}
          <div><label class="label" for="r-fixesCount">How many fixes to show</label><input id="r-fixesCount" type="number" min="1" max="10" class="input" data-k="fixesCount" value="${r.fixesCount}" />
            <p class="text-[11px] text-slate-500 mt-1">Taken from the participant's lowest-rated questions.</p></div>
          ${area('fixesSubtitle', 'Subtitle')}${text('fixLabel', 'Advice label')}${text('scriptLabel', 'Script label')}</div>`)
      + section('7-day commitment', `<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          ${text('commitmentKicker', 'Small label')}${text('commitmentTitle', 'Title')}${area('commitmentSubtitle', 'Subtitle')}${text('customCommitmentLabel', '"Write your own" label')}
          <div class="sm:col-span-2"><label class="label" for="r-habits">Commitment options (one per line)</label>
            <textarea id="r-habits" rows="5" class="input" data-k="habits">${esc((r.habits || []).join('\n'))}</textarea></div></div>`)
      + section('Copied summary', `<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">${text('summaryTitle', 'Summary heading (WhatsApp)')}</div>`)
      + `</div>`;

    panel.oninput = null;
    panel.onclick = async (e) => {
      if (!e.target.closest('[data-save]')) return;
      try {
        await saveSettings((st) => {
          panel.querySelectorAll('[data-k]').forEach((el) => {
            const k = el.dataset.k;
            if (el.type === 'checkbox') st.result[k] = el.checked;
            else if (k === 'habits') st.result.habits = el.value.split('\n').map((x) => x.trim()).filter(Boolean);
            else if (k === 'fixesCount') st.result.fixesCount = parseInt(el.value, 10) || 3;
            else st.result[k] = el.value;
          });
        }, 'Result page saved');
      } catch (err) { fail(err); }
    };
  }

  /* ----- Form links ----- */
  function renderLinksPanel(panel) {
    const { links, settings } = state.setup;
    const f = settings.form;
    const url = (l) => FORM_BASE + '?f=' + encodeURIComponent(l.token);
    const rows = links.map((l) => `
      <div class="card p-4 space-y-3 ${l.active ? '' : 'opacity-70'}">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="min-w-0"><p class="font-bold text-slate-800">${esc(l.label)}</p>
            <p class="text-[11px] text-slate-500">Created ${esc(fmtDate(l.created_at))} · ${l.submissions} submission${l.submissions === 1 ? '' : 's'}</p></div>
          <div class="flex items-center gap-3">
            <label class="flex items-center gap-2 text-xs font-bold text-slate-600"><input type="checkbox" class="toggle" data-lactive="${l.id}" ${l.active ? 'checked' : ''} /> ${l.active ? 'Active' : 'Off'}</label>
            <button type="button" class="icon-btn" title="Rename" data-ledit="${l.id}">✎</button>
            <button type="button" class="icon-btn text-red-600" title="Delete" data-ldel="${l.id}">🗑</button>
          </div>
        </div>
        <div class="flex flex-col sm:flex-row gap-2">
          <input class="input font-mono text-xs" readonly value="${esc(url(l))}" onclick="this.select()" />
          <div class="flex gap-2 shrink-0">
            <button type="button" class="btn-primary" data-lcopy="${l.id}">Copy link</button>
            <a class="btn-secondary" href="${esc(url(l))}" target="_blank" rel="noopener">Open ↗</a>
          </div>
        </div>
      </div>`).join('');

    panel.innerHTML = panelHead('Form Links', 'Generate a link for each team, branch or batch. Results are tagged with the link, so you can filter the dashboard by it.',
      '<button type="button" class="btn-primary" data-lnew>+ Generate new link</button>')
      + `<div class="card p-4 sm:p-5 space-y-4 mb-4">
          <h3 class="font-bold text-brand-teal">Access</h3>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label class="flex items-center gap-2.5 text-sm font-semibold text-slate-700"><input type="checkbox" class="toggle" id="acc-open" ${f.open ? 'checked' : ''} /> Questionnaire is open</label>
            <label class="flex items-center gap-2.5 text-sm font-semibold text-slate-700"><input type="checkbox" class="toggle" id="acc-require" ${f.requireLink ? 'checked' : ''} /> Only allow access through a generated link</label>
          </div>
          <div><label class="label" for="acc-msg">Message shown when the questionnaire is closed</label><textarea id="acc-msg" rows="2" class="input">${esc(f.closedMessage)}</textarea></div>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p class="text-[11px] text-slate-500">Direct address (no link): <span class="font-mono">${esc(FORM_BASE)}</span></p>
            <button type="button" class="btn-primary" data-acc-save>Save access settings</button>
          </div>
        </div>
        <div class="space-y-3">${rows || '<div class="card p-8 text-center text-sm text-slate-500">No links yet. Generate one to share the questionnaire.</div>'}</div>`;

    const linkForm = (l) => formModal({
      title: l ? 'Rename link' : 'Generate new link',
      fields: [
        { name: 'label', label: 'Link name (only you see this)', value: l ? l.label : '', required: true, span: 2, placeholder: 'e.g. BKC Private Wealth – Dec 2026' },
        { name: 'active', label: 'Active', type: 'checkbox', value: l ? l.active : true, span: 2 },
      ],
      submitLabel: l ? 'Save' : 'Generate link',
      onSubmit: async (v) => {
        const d = await call('save_link', { body: { id: l ? l.id : 0, label: v.label, active: v.active } });
        state.setup.links = d.links;
        renderSub('links');
        toast(l ? 'Link updated' : 'New link generated');
      },
    });

    panel.oninput = null;
    panel.onchange = async (e) => {
      const id = e.target.dataset.lactive;
      if (!id) return;
      const l = links.find((x) => x.id === +id);
      try {
        const d = await call('save_link', { body: { id: l.id, label: l.label, active: e.target.checked } });
        state.setup.links = d.links;
        renderSub('links');
        toast(e.target.checked ? 'Link switched on' : 'Link switched off');
      } catch (err) { fail(err); }
    };
    panel.onclick = async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      try {
        if (b.hasAttribute('data-lnew')) linkForm(null);
        else if (b.dataset.ledit) linkForm(links.find((x) => x.id === +b.dataset.ledit));
        else if (b.dataset.lcopy) {
          await copyText(url(links.find((x) => x.id === +b.dataset.lcopy)));
          toast('Link copied');
        } else if (b.dataset.ldel) {
          const l = links.find((x) => x.id === +b.dataset.ldel);
          if (await confirmDialog(`Delete link "${l.label}"? People with it can no longer open the questionnaire. Its ${l.submissions} submission(s) stay on the dashboard.`)) {
            const d = await call('delete_link', { body: { id: l.id } });
            state.setup.links = d.links;
            renderSub('links');
            toast('Link deleted');
          }
        } else if (b.hasAttribute('data-acc-save')) {
          await saveSettings((st) => {
            st.form.open = $('acc-open').checked;
            st.form.requireLink = $('acc-require').checked;
            st.form.closedMessage = $('acc-msg').value;
          }, 'Access settings saved');
        }
      } catch (err) { fail(err); }
    };
  }

  /* ----- General & security ----- */
  function renderGeneralPanel(panel) {
    const s = state.setup.settings;
    const g = s.general;
    const f = s.form;
    panel.innerHTML = panelHead('General & Security', 'Branding, questionnaire wording and your admin login.', '')
      + `<div class="space-y-4">
        <div class="card p-4 sm:p-5 space-y-4">
          <h3 class="font-bold text-brand-teal">Branding</h3>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div><label class="label" for="g-kicker">Small heading</label><input id="g-kicker" class="input" value="${esc(g.kicker)}" /></div>
            <div><label class="label" for="g-title">Title</label><input id="g-title" class="input" value="${esc(g.title)}" /></div>
            <div><label class="label" for="g-logo">Logo text (max 4 letters)</label><input id="g-logo" class="input" maxlength="4" value="${esc(g.logoText)}" /></div>
            <div class="grid grid-cols-2 gap-3">
              <div><label class="label" for="g-primary">Primary colour</label><input id="g-primary" type="color" class="h-10 w-full rounded-lg border border-slate-300 p-1" value="${esc(g.primaryColor)}" /></div>
              <div><label class="label" for="g-accent">Accent colour</label><input id="g-accent" type="color" class="h-10 w-full rounded-lg border border-slate-300 p-1" value="${esc(g.accentColor)}" /></div>
            </div>
          </div>
        </div>
        <div class="card p-4 sm:p-5 space-y-4">
          <h3 class="font-bold text-brand-teal">Questionnaire wording</h3>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div><label class="label" for="g-submit">Submit button</label><input id="g-submit" class="input" value="${esc(f.submitLabel)}" /></div>
            <div><label class="label" for="g-nameTitle">Name pop-up title</label><input id="g-nameTitle" class="input" value="${esc(f.nameTitle)}" /></div>
            <div><label class="label" for="g-nameHelp">Name pop-up help text</label><input id="g-nameHelp" class="input" value="${esc(f.nameHelp)}" /></div>
            <div><label class="label" for="g-nameButton">Name pop-up button</label><input id="g-nameButton" class="input" value="${esc(f.nameButton)}" /></div>
          </div>
          <div class="flex justify-end"><button type="button" class="btn-primary" data-gsave>Save branding &amp; wording</button></div>
        </div>
        <div class="card p-4 sm:p-5 space-y-4">
          <h3 class="font-bold text-brand-teal">Admin login</h3>
          <form id="cred-form" class="grid grid-cols-1 sm:grid-cols-3 gap-4" novalidate>
            <div><label class="label" for="c-user">User ID</label><input id="c-user" class="input" autocomplete="username" value="${esc(state.username)}" /></div>
            <div><label class="label" for="c-new">New password (min 8)</label><input id="c-new" type="password" class="input" autocomplete="new-password" /></div>
            <div><label class="label" for="c-cur">Current password</label><input id="c-cur" type="password" class="input" autocomplete="current-password" /></div>
            <div class="sm:col-span-3 flex justify-end"><button type="submit" class="btn-primary">Update login</button></div>
          </form>
        </div>
      </div>`;

    panel.oninput = null;
    panel.onchange = null;
    panel.onclick = async (e) => {
      if (!e.target.closest('[data-gsave]')) return;
      try {
        await saveSettings((st) => {
          st.general.kicker = $('g-kicker').value;
          st.general.title = $('g-title').value;
          st.general.logoText = $('g-logo').value;
          st.general.primaryColor = $('g-primary').value;
          st.general.accentColor = $('g-accent').value;
          st.form.submitLabel = $('g-submit').value;
          st.form.nameTitle = $('g-nameTitle').value;
          st.form.nameHelp = $('g-nameHelp').value;
          st.form.nameButton = $('g-nameButton').value;
        }, 'Branding & wording saved');
      } catch (err) { fail(err); }
    };
    $('cred-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const d = await call('change_credentials', { body: { new_username: $('c-user').value, new_password: $('c-new').value, current_password: $('c-cur').value } });
        state.username = d.username;
        $('admin-user').textContent = 'Signed in as ' + d.username;
        $('default-pass-warning').classList.add('hidden');
        $('c-new').value = '';
        $('c-cur').value = '';
        toast('Login updated');
      } catch (err) { fail(err); }
    });
  }

  /* ================= Boot ================= */
  api(API + '?action=me', { credentials: 'same-origin' })
    .then((d) => {
      if (d.loggedIn) {
        state.csrf = d.csrf;
        state.username = d.username;
        showApp(!!d.defaultPassword);
      } else {
        showLogin();
      }
    })
    .catch((err) => showLogin(err.message));

  // Load branding for the login screen (public settings)
  api('../api/public.php?action=config').then((d) => {
    applyTheme(d.settings.general.primaryColor, d.settings.general.accentColor);
    document.querySelectorAll('.brand-logo').forEach((el) => { el.textContent = d.settings.general.logoText; });
    document.querySelectorAll('.brand-title').forEach((el) => { el.textContent = d.settings.general.title; });
  }).catch(() => {});
})();
