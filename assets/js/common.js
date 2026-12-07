/* Shared helpers for the questionnaire and admin pages */
(function (w) {
  'use strict';

  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function mix(rgb, target, amount) {
    return rgb.map((c, i) => Math.round(c + (target[i] - c) * amount));
  }

  /** Apply brand colours from Setup as CSS variables used by the Tailwind classes. */
  function applyTheme(primaryHex, accentHex) {
    const p = hexToRgb(primaryHex) || [4, 47, 55];
    const a = hexToRgb(accentHex) || [249, 77, 0];
    const vars = {
      '--c-primary': p,
      '--c-primary-light': mix(p, [255, 255, 255], 0.09),
      '--c-primary-surface': mix(p, [255, 255, 255], 0.93),
      '--c-accent': a,
      '--c-accent-hover': mix(a, [0, 0, 0], 0.1),
      '--c-accent-soft': mix(a, [255, 255, 255], 0.93),
    };
    const root = document.documentElement.style;
    Object.keys(vars).forEach((k) => root.setProperty(k, vars[k].join(' ')));
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /** 12 → "12", 12.5 → "12.5", 12.333 → "12.33" */
  function fmt(n) {
    const v = Math.round(Number(n || 0) * 100) / 100;
    return String(v);
  }

  async function api(url, options) {
    const opts = Object.assign({ credentials: 'same-origin', headers: {} }, options || {});
    if (opts.body && typeof opts.body !== 'string') {
      opts.body = JSON.stringify(opts.body);
      opts.headers['Content-Type'] = 'application/json';
    }
    let res;
    try {
      res = await fetch(url, opts);
    } catch (e) {
      const err = new Error('Network error. Check your internet connection and try again.');
      err.status = 0;
      throw err;
    }
    let data = null;
    try {
      data = await res.json();
    } catch (e) {
      data = null;
    }
    if (!res.ok || !data || data.ok === false) {
      const err = new Error((data && data.error) || 'Something went wrong (HTTP ' + res.status + ').');
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function copyText(text) {
    if (navigator.clipboard && w.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(() => legacyCopy(text));
    }
    legacyCopy(text);
    return Promise.resolve();
  }

  function legacyCopy(text) {
    const t = document.createElement('textarea');
    t.value = text;
    t.setAttribute('readonly', '');
    t.style.position = 'fixed';
    t.style.opacity = '0';
    document.body.appendChild(t);
    t.select();
    t.setSelectionRange(0, 999999);
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    document.body.removeChild(t);
  }

  w.RMS = { applyTheme, esc, fmt, api, copyText };
})(window);
