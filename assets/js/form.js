/* Questionnaire page: loads questions & settings from the server, saves answers, shows the result. */
(function () {
  'use strict';
  const { applyTheme, esc, fmt, api, copyText } = window.RMS;
  const API = 'api/public.php';
  const CIRC = 169.65; // 2πr for r = 27
  const $ = (id) => document.getElementById(id);

  const params = new URLSearchParams(window.location.search);
  const linkToken = (params.get('f') || '').trim();

  const state = {
    settings: null,
    questions: [],
    answers: {},        // { questionId: rating }
    name: '',
    submission: null,   // { id, token }
    result: null,
    createdAt: null,
    selectedHabit: '',
  };

  /* ---------------- Views ---------------- */
  function showView(name) {
    ['loading', 'message', 'quiz', 'results'].forEach((v) => $('view-' + v).classList.toggle('hidden', v !== name));
    const quiz = name === 'quiz';
    $('header-progress-badge').classList.toggle('hidden', !quiz);
    $('progress-container').classList.toggle('hidden', !quiz);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function showMessage(title, text, retry) {
    $('message-title').textContent = title;
    $('message-text').textContent = text;
    $('message-retry').classList.toggle('hidden', !retry);
    showView('message');
  }

  /* ---------------- Settings → page text ---------------- */
  function applySettings(s) {
    applyTheme(s.general.primaryColor, s.general.accentColor);
    $('logo-text').textContent = s.general.logoText || '';
    $('app-kicker').textContent = s.general.kicker;
    $('app-title').textContent = s.general.title;
    document.title = s.general.title;
    $('submit-label').textContent = s.form.submitLabel;
    $('name-modal-title').textContent = s.form.nameTitle;
    $('name-modal-help').textContent = s.form.nameHelp;
    $('name-submit-btn').textContent = s.form.nameButton;

    const r = s.result;
    $('result-kicker').textContent = r.kicker;
    $('score-label').textContent = r.scoreLabel;
    $('pillars-title').textContent = r.pillarsTitle;
    $('pillars-subtitle').textContent = r.pillarsSubtitle;
    $('fixes-title').textContent = r.fixesTitle;
    $('fixes-subtitle').textContent = r.fixesSubtitle;
    $('commitment-kicker').textContent = r.commitmentKicker;
    $('commitment-title').textContent = r.commitmentTitle;
    $('commitment-subtitle').textContent = r.commitmentSubtitle;
    $('custom-habit-label').textContent = r.customCommitmentLabel;

    $('gauge-wrap').classList.toggle('hidden', !r.showGauge);
    $('pillars-card').classList.toggle('hidden', !r.showPillars);
    $('fixes-card').classList.toggle('hidden', !r.showFixes);
    $('commitment-card').classList.toggle('hidden', !r.showCommitment);
    $('download-report-btn').classList.toggle('hidden', !r.showDownload);
    $('copy-summary-btn').classList.toggle('hidden', !r.showCopy);
    $('retake-btn').classList.toggle('hidden', !r.showRetake);

    renderHabits();
  }

  /* ---------------- Questions ---------------- */
  const BTN_BASE = 'rating-btn flex flex-col items-center justify-center py-2.5 px-1 rounded-xl border text-center transition-all duration-150 select-none active:scale-95 ';
  const BTN_ON = BTN_BASE + 'bg-brand-orange border-brand-orange text-white shadow-sm font-bold';
  const BTN_OFF = BTN_BASE + 'bg-slate-50 hover:bg-brand-orangeSoft border-slate-200 text-slate-700 font-semibold';
  const SUB_ON = 'text-[9.5px] sm:text-[10px] mt-1 leading-tight text-white/95';
  const SUB_OFF = 'text-[9.5px] sm:text-[10px] mt-1 leading-tight text-slate-500';
  const GRID_COLS = { 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-4', 5: 'grid-cols-5', 6: 'grid-cols-6', 7: 'grid-cols-7', 8: 'grid-cols-8', 9: 'grid-cols-9', 10: 'grid-cols-10' };

  function renderQuestions() {
    const labels = state.settings.form.scaleLabels;
    const cols = GRID_COLS[labels.length] || 'grid-cols-5';
    const box = $('questions-container');
    box.innerHTML = state.questions.map((q) => {
      const cur = state.answers[q.id] || null;
      const buttons = labels.map((label, i) => {
        const score = i + 1;
        const on = cur === score;
        return `<button type="button" data-qid="${q.id}" data-score="${score}" aria-pressed="${on}" aria-label="Rate ${score} - ${esc(label)}" class="${on ? BTN_ON : BTN_OFF}">
            <span class="text-base leading-none">${score}</span>
            <span class="${on ? SUB_ON : SUB_OFF}">${esc(label)}</span>
          </button>`;
      }).join('');
      return `<div id="q-card-${q.id}" class="bg-white rounded-2xl p-4 sm:p-5 shadow-sm border transition-all duration-200 ${cur ? 'border-brand-teal/35' : 'border-slate-200'}">
          <div class="flex items-start gap-3">
            <span class="min-w-6 h-6 px-1 rounded-lg bg-brand-tealSurface text-brand-teal font-extrabold text-xs flex items-center justify-center shrink-0 mt-0.5">${q.number}</span>
            <p class="text-sm sm:text-[15px] font-semibold text-slate-800 leading-relaxed">${esc(q.text)} <span class="text-red-600" aria-label="required">*</span></p>
          </div>
          <div class="grid ${cols} gap-1.5 sm:gap-2 mt-4" role="group" aria-label="Question ${q.number} rating">${buttons}</div>
        </div>`;
    }).join('');
    $('question-total').textContent = state.questions.length;
    updateProgress();
  }

  $('questions-container').addEventListener('click', (e) => {
    const btn = e.target.closest('.rating-btn');
    if (!btn) return;
    const qId = parseInt(btn.dataset.qid, 10);
    const score = parseInt(btn.dataset.score, 10);
    state.answers[qId] = score;

    const card = $('q-card-' + qId);
    card.classList.remove('border-red-400', 'ring-2', 'ring-red-200', 'border-slate-200');
    card.classList.add('border-brand-teal/35');
    card.querySelectorAll('.rating-btn').forEach((b) => {
      const on = parseInt(b.dataset.score, 10) === score;
      b.className = on ? BTN_ON : BTN_OFF;
      b.setAttribute('aria-pressed', String(on));
      b.querySelector('span:last-child').className = on ? SUB_ON : SUB_OFF;
    });
    updateProgress();
    if (missingNumbers().length === 0) $('validation-banner').classList.add('hidden');
  });

  function updateProgress() {
    const total = state.questions.length || 1;
    const answered = state.questions.filter((q) => state.answers[q.id]).length;
    $('answered-count').textContent = answered;
    $('progress-bar').style.width = (answered / total) * 100 + '%';
  }

  function missingQuestions() {
    return state.questions.filter((q) => !state.answers[q.id]);
  }
  function missingNumbers() {
    return missingQuestions().map((q) => q.number);
  }

  function flagMissing(numbers) {
    const missing = state.questions.filter((q) => numbers.includes(q.number));
    if (!missing.length) return false;
    $('validation-banner').classList.remove('hidden');
    $('validation-detail').textContent = `Please answer question${missing.length > 1 ? 's' : ''} #${missing.map((q) => q.number).join(', #')} to continue.`;
    missing.forEach((q) => $('q-card-' + q.id).classList.add('border-red-400', 'ring-2', 'ring-red-200'));
    $('q-card-' + missing[0].id).scrollIntoView({ behavior: 'smooth', block: 'center' });
    return true;
  }

  $('submit-btn').addEventListener('click', () => {
    if (flagMissing(missingNumbers())) return; // every question is mandatory
    openNameModal();
  });

  /* ---------------- Name pop-up (mandatory) ---------------- */
  function setNameError(msg) {
    const el = $('full-name-error');
    el.textContent = msg || 'Please enter your full name to continue.';
    el.classList.toggle('hidden', !msg);
    $('full-name').classList.toggle('border-red-400', !!msg);
    $('full-name').classList.toggle('border-slate-300', !msg);
  }
  function openNameModal() {
    $('full-name').value = state.name;
    setNameError('');
    $('name-modal').classList.remove('hidden');
    document.body.classList.add('overflow-hidden');
    setTimeout(() => $('full-name').focus(), 50);
  }
  function closeNameModal() {
    $('name-modal').classList.add('hidden');
    document.body.classList.remove('overflow-hidden');
  }

  $('name-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('full-name').value.replace(/\s+/g, ' ').trim();
    if ((name.match(/\p{L}/gu) || []).length < 2) {
      setNameError('Please enter your full name to continue.');
      $('full-name').focus();
      return;
    }
    const btn = $('name-submit-btn');
    btn.disabled = true;
    btn.textContent = 'Saving…';
    try {
      const data = await api(API + '?action=submit', {
        method: 'POST',
        body: { f: linkToken, name, answers: state.answers },
      });
      state.name = data.name;
      state.submission = { id: data.id, token: data.token };
      state.result = data.result;
      state.createdAt = new Date();
      closeNameModal();
      renderResults();
      showView('results');
    } catch (err) {
      if (err.data && err.data.missing) {
        closeNameModal();
        // Questions changed since the page loaded – reload them.
        await loadConfig(true);
        flagMissing(err.data.missing);
      } else if (err.data && err.data.field === 'name') {
        setNameError(err.message);
      } else {
        setNameError(err.message);
      }
    } finally {
      btn.disabled = false;
      btn.textContent = state.settings.form.nameButton;
    }
  });
  $('full-name').addEventListener('input', () => setNameError(''));
  $('name-cancel-btn').addEventListener('click', closeNameModal);
  $('name-modal-backdrop').addEventListener('click', closeNameModal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('name-modal').classList.contains('hidden')) closeNameModal();
  });

  /* ---------------- Results ---------------- */
  function renderResults() {
    const res = state.result;
    const s = state.settings.result;
    const tier = res.tier;

    $('result-identity').textContent = state.name;
    $('result-date').textContent = state.createdAt.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    const badge = $('tier-badge');
    badge.textContent = tier.name;
    badge.style.backgroundColor = tier.color;
    badge.style.color = tier.textColor;
    $('tier-headline').textContent = tier.headline;
    $('tier-description').textContent = tier.description;

    $('total-score').textContent = fmt(res.total);
    $('max-score').textContent = '/ ' + fmt(res.max);
    $('score-percent').textContent = Math.round(res.percent) + '%';
    const ring = $('score-ring');
    ring.style.strokeDashoffset = CIRC;
    setTimeout(() => { ring.style.strokeDashoffset = CIRC - (res.percent / 100) * CIRC; }, 120);

    // Pillars
    $('pillars-list').innerHTML = res.pillars.map((p, i) => `
      <div class="space-y-1.5">
        <div class="flex justify-between items-start gap-3 text-xs">
          <span class="font-bold text-slate-800">${i + 1}. ${esc(p.title)} ${p.subtitle ? `<span class="font-normal text-slate-500">(${esc(p.subtitle)})</span>` : ''}</span>
          <span class="font-extrabold text-brand-teal whitespace-nowrap">${fmt(p.score)} / ${fmt(p.max)} <span class="text-slate-400 font-semibold">(${p.percent}%)</span></span>
        </div>
        <div class="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
          <div class="pillar-bar h-full ${p.bar_color === 'accent' ? 'bg-brand-orange' : 'bg-brand-teal'} rounded-full transition-all duration-700" style="width:0%" data-w="${p.percent}"></div>
        </div>
      </div>`).join('');
    setTimeout(() => document.querySelectorAll('.pillar-bar').forEach((b) => { b.style.width = b.dataset.w + '%'; }), 140);

    // Lowest-rated questions → practical fixes
    const byId = {};
    state.questions.forEach((q) => { byId[q.id] = q; });
    const lowest = res.answers
      .map((a) => Object.assign({}, a, { ratio: a.rating / a.scale_max, q: byId[a.question_id] }))
      .filter((a) => a.q && (a.q.tip || a.q.script))
      .sort((a, b) => a.ratio - b.ratio || a.number - b.number)
      .slice(0, s.fixesCount);

    $('fixes-list').innerHTML = lowest.length ? lowest.map((a) => `
      <div class="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-extrabold text-brand-teal">Q${a.number}: ${esc(a.q.opportunityTitle || 'Improvement area')}</span>
          <span class="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-brand-orangeSoft text-brand-orange shrink-0">Rated ${a.rating}/${a.scale_max}</span>
        </div>
        <p class="text-xs text-slate-600">"${esc(a.text)}"</p>
        <div class="bg-white rounded-lg p-3 border border-slate-200/80 space-y-2 text-xs leading-relaxed">
          ${a.q.tip ? `<p class="text-slate-800"><span class="font-bold text-brand-teal">${esc(s.fixLabel)}:</span> ${esc(a.q.tip)}</p>` : ''}
          ${a.q.script ? `<div class="bg-brand-tealSurface/70 border-l-[3px] border-brand-orange pl-2.5 py-1.5 rounded-r text-slate-800 font-medium">
            <span class="text-[10px] font-extrabold uppercase tracking-wider text-brand-orange block mb-0.5">${esc(s.scriptLabel)}</span>${esc(a.q.script)}</div>` : ''}
        </div>
      </div>`).join('') : '<p class="text-xs text-slate-500">No practical fixes are set up for these questions.</p>';
  }

  /* ---------------- 7-day commitment ---------------- */
  function renderHabits() {
    const habits = state.settings.result.habits || [];
    $('habit-presets').innerHTML = habits.map((h, i) => `
      <button type="button" data-index="${i}" class="habit-chip w-full text-left text-xs font-medium p-3 rounded-xl bg-white border border-slate-200 hover:border-brand-orange text-slate-800 transition flex items-start gap-2.5">
        <span class="chip-radio w-4 h-4 rounded-full border-2 border-slate-300 shrink-0 mt-0.5 flex items-center justify-center"></span>
        <span>${esc(h)}</span>
      </button>`).join('');
  }

  function paintChips(selectedIndex) {
    document.querySelectorAll('.habit-chip').forEach((c) => {
      const on = parseInt(c.dataset.index, 10) === selectedIndex;
      const radio = c.querySelector('.chip-radio');
      c.classList.toggle('bg-white', !on);
      c.classList.toggle('border-slate-200', !on);
      c.classList.toggle('bg-brand-orangeSoft', on);
      c.classList.toggle('border-brand-orange', on);
      c.classList.toggle('font-semibold', on);
      radio.classList.toggle('border-slate-300', !on);
      radio.classList.toggle('border-brand-orange', on);
      radio.classList.toggle('bg-brand-orange', on);
      radio.innerHTML = on ? '<span class="w-1.5 h-1.5 rounded-full bg-white"></span>' : '';
    });
  }

  let saveTimer = null;
  function saveCommitment() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (!state.submission) return;
      api(API + '?action=commitment', {
        method: 'POST',
        body: { id: state.submission.id, token: state.submission.token, commitment: state.selectedHabit },
      }).catch(() => { /* not critical */ });
    }, 700);
  }

  $('habit-presets').addEventListener('click', (e) => {
    const chip = e.target.closest('.habit-chip');
    if (!chip) return;
    const i = parseInt(chip.dataset.index, 10);
    state.selectedHabit = state.settings.result.habits[i];
    $('custom-habit').value = '';
    paintChips(i);
    saveCommitment();
  });

  $('custom-habit').addEventListener('input', (e) => {
    const val = e.target.value.trim();
    if (val) {
      state.selectedHabit = val;
      paintChips(-1);
      saveCommitment();
    }
  });

  /* ---------------- Copy summary ---------------- */
  $('copy-summary-btn').addEventListener('click', () => {
    const res = state.result;
    const lines = [
      `*${state.settings.result.summaryTitle}*`,
      `👤 *Advisor:* ${state.name}`,
      `🏆 *Score:* ${fmt(res.total)}/${fmt(res.max)} (${Math.round(res.percent)}%) — *${res.tier.name}*`,
      '',
      `📊 *${state.settings.result.pillarsTitle}:*`,
    ].concat(res.pillars.map((p) => `• ${p.title}: ${fmt(p.score)}/${fmt(p.max)}`));
    if (state.settings.result.showCommitment && state.selectedHabit) {
      lines.push('', `🎯 *${state.settings.result.commitmentTitle}:*`, `"${state.selectedHabit}"`);
    }
    copyText(lines.join('\n')).then(() => {
      const t = $('copy-toast');
      t.classList.remove('hidden');
      setTimeout(() => t.classList.add('hidden'), 3500);
    });
  });

  /* ---------------- Download PDF ---------------- */
  $('download-report-btn').addEventListener('click', async () => {
    if (!(window.html2canvas && window.jspdf && window.jspdf.jsPDF)) {
      window.print();
      return;
    }
    const btn = $('download-report-btn');
    const label = $('download-report-label');
    btn.disabled = true;
    label.textContent = 'Preparing report…';
    try {
      await new Promise((r) => setTimeout(r, 400));
      const scale = 2;
      const shot = await window.html2canvas($('view-results'), {
        scale,
        backgroundColor: '#F8FAFC',
        useCORS: true,
        scrollX: 0,
        scrollY: -window.scrollY,
        windowWidth: document.documentElement.clientWidth,
        onclone: (doc) => {
          const st = doc.createElement('style');
          st.textContent = '*{transition:none!important;animation:none!important;}';
          doc.head.appendChild(st);
        },
      });
      const margin = 24 * scale;
      const canvas = document.createElement('canvas');
      canvas.width = shot.width + margin * 2;
      canvas.height = shot.height + margin * 2;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(shot, margin, margin);

      const w = canvas.width / scale;
      const h = canvas.height / scale;
      const pdf = new window.jspdf.jsPDF({ orientation: h >= w ? 'portrait' : 'landscape', unit: 'px', format: [w, h], hotfixes: ['px_scaling'] });
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, w, h);
      const safeName = (state.name || 'Report').replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '');
      pdf.save(`Scorecard_${safeName}_${new Date().toISOString().slice(0, 10)}.pdf`);
    } catch (err) {
      console.error('Report download failed:', err);
      window.print();
    } finally {
      btn.disabled = false;
      label.textContent = 'Download Report (PDF)';
    }
  });

  /* ---------------- Retake ---------------- */
  $('retake-btn').addEventListener('click', () => {
    state.answers = {};
    state.submission = null;
    state.result = null;
    state.selectedHabit = '';
    $('custom-habit').value = '';
    paintChips(-1);
    $('validation-banner').classList.add('hidden');
    renderQuestions();
    showView('quiz');
  });

  /* ---------------- Boot ---------------- */
  async function loadConfig(keepAnswers) {
    const data = await api(API + '?action=config' + (linkToken ? '&f=' + encodeURIComponent(linkToken) : ''));
    state.settings = data.settings;
    applySettings(data.settings);
    if (data.status !== 'ok') {
      const titles = { closed: 'Assessment closed', invalid_link: 'Link not active', link_required: 'Link required' };
      showMessage(titles[data.status] || 'Assessment unavailable', data.message || '', false);
      return false;
    }
    state.questions = data.questions;
    if (!keepAnswers) state.answers = {};
    // Drop answers for questions that no longer exist
    const ids = new Set(state.questions.map((q) => q.id));
    Object.keys(state.answers).forEach((k) => { if (!ids.has(Number(k))) delete state.answers[k]; });
    if (!state.questions.length) {
      showMessage('No questions yet', 'This assessment has no questions set up yet. Please check back later.', false);
      return false;
    }
    renderQuestions();
    showView('quiz');
    return true;
  }

  $('message-retry').addEventListener('click', () => { showView('loading'); boot(); });

  function boot() {
    loadConfig(false).catch((err) => showMessage('Could not load the assessment', err.message, true));
  }
  boot();
})();
