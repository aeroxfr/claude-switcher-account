'use strict';
/* Interface de Claude Switcher. Aucune donnée n'est insérée via innerHTML :
   tout passe par textContent (pas d'injection possible via un nom de compte). */
(() => {
  const api = window.api;
  let state = null;
  let menuEl = null;
  let modalStack = [];

  /* ----------------------------- outils ----------------------------- */

  const $ = (sel) => document.querySelector(sel);
  const t = (key, vars) => window.I18N.translate(state ? state.lang : 'fr', key, vars);
  const locale = () => (state && state.lang === 'en' ? 'en-GB' : 'fr-FR');

  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'style') Object.assign(el.style, v);
      else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
    for (const c of children.flat(Infinity)) {
      if (c === null || c === undefined || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }

  const ICONS = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    back: '<path d="m15 18-6-6 6-6"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
    gaugeLow: '<path d="M12 14l3-3"/><path d="M3.3 17a9 9 0 1 1 17.4 0"/>',
    more: '<circle cx="12" cy="5" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="12" cy="19" r="1.3"/>',
    star: '<path d="m12 2.8 2.8 5.7 6.3.9-4.55 4.43 1.07 6.27L12 17.1l-5.62 2.96 1.07-6.27L2.9 9.4l6.3-.9Z"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z"/>',
    up: '<path d="m18 15-6-6-6 6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.07 0l2.83-2.83a5 5 0 0 0-7.07-7.07L11.5 4.4"/><path d="M14 11a5 5 0 0 0-7.07 0L4.1 13.83a5 5 0 0 0 7.07 7.07l1.33-1.3"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
    restore: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    share: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M4 16V5a1 1 0 0 1 1-1h11"/>',
  };

  function icon(name, cls) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    if (cls) svg.setAttribute('class', cls);
    svg.innerHTML = ICONS[name]; // chaînes statiques ci-dessus uniquement
    return svg;
  }

  async function call(fn, ...args) {
    const r = await fn(...args);
    if (!r || !r.ok) throw new Error(r && r.error ? r.error : t('Erreur inconnue.'));
    return r.data;
  }

  async function run(fn, okMessage) {
    try {
      const r = await fn();
      if (okMessage) toast(okMessage);
      return r;
    } catch (e) {
      toast(e.message, 'error');
      return undefined;
    }
  }

  function toast(message, kind) {
    const el = h('div', { class: `toast${kind === 'error' ? ' error' : ''}`, role: 'status', text: message });
    $('#toasts').append(el);
    setTimeout(() => el.remove(), kind === 'error' ? 7000 : 4000);
  }

  const initials = (name) =>
    (name || '?')
      .split(/[\s@._\-–—/|()]+/)
      .filter((w) => /^[\p{L}\p{N}]/u.test(w))
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join('') || '?';

  const PLAN_LABELS = { free: 'Free', pro: 'Pro', max5: 'Max 5x', max20: 'Max 20x', team: 'Team', enterprise: 'Enterprise' };

  function relTime(ms) {
    const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
    const s = Math.round((ms - Date.now()) / 1000);
    const abs = Math.abs(s);
    if (abs < 60) return t('à l’instant');
    if (abs < 3600) return rtf.format(Math.round(s / 60), 'minute');
    if (abs < 86400) return rtf.format(Math.round(s / 3600), 'hour');
    return rtf.format(Math.round(s / 86400), 'day');
  }

  /** « 16:20 » aujourd'hui, sinon « sam. 22:20 ». */
  function whenShort(ms) {
    const d = new Date(ms);
    const sameDay = d.toDateString() === new Date().toDateString();
    const time = new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' }).format(d);
    return sameDay ? time : `${new Intl.DateTimeFormat(locale(), { weekday: 'short' }).format(d)} ${time}`;
  }

  const fmtDateTime = (ms) => new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' }).format(ms);
  const fmtDate = (ms) => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long' }).format(ms);
  function fmtSize(b) {
    if (!b) return '0 B';
    const u = state.lang === 'en' ? ['B', 'KB', 'MB', 'GB'] : ['o', 'Ko', 'Mo', 'Go'];
    const i = Math.min(u.length - 1, Math.floor(Math.log(b) / Math.log(1024)));
    return `${(b / 1024 ** i).toFixed(i ? 1 : 0)} ${u[i]}`;
  }

  const isMac = () => state && state.platform === 'darwin';
  const isWin = () => state && state.platform === 'win32';

  /* ----------------------------- liste ------------------------------ */

  /** Ligne d'état : ouvert, état de la session, e-mail. Retour à la ligne autorisé. */
  function subLine(a) {
    const parts = [];
    if (a.busy) parts.push(h('span', { text: t('Patience…') }));
    else if (a.running) parts.push(h('span', { class: 'live', text: t('Ouvert') }));
    if (!a.profileExists) parts.push(h('span', { class: 'warn', text: t('Jamais ouvert') }));
    else if (a.sessionExpiresAt === null || (typeof a.sessionExpiresAt === 'number' && a.sessionExpiresAt < Date.now())) {
      parts.push(h('span', { class: 'warn', text: a.everSignedIn ? t('Session expirée') : t('Pas encore connecté') }));
    } else if (typeof a.sessionExpiresAt === 'number' && a.sessionExpiresAt - Date.now() < 5 * 86400000) {
      parts.push(h('span', { class: 'warn', text: t('Session : {n} j', { n: Math.ceil((a.sessionExpiresAt - Date.now()) / 86400000) }) }));
    }
    if (a.sameAccountAs.length) parts.push(h('span', { class: 'warn', text: t('Même compte que « {name} »', { name: a.sameAccountAs[0] }) }));
    if (a.email) parts.push(h('span', { text: a.email }));
    else if (a.kind === 'principal') parts.push(h('span', { text: t('Profil Claude standard') }));
    return h('div', { class: 'who-sub' }, parts.map((p, i) => (i ? [h('span', { class: 'sep', 'aria-hidden': 'true' }), p] : p)));
  }

  function needsSignIn(a) {
    return !a.profileExists || (!a.everSignedIn && !(typeof a.sessionExpiresAt === 'number' && a.sessionExpiresAt > Date.now()));
  }

  function meter(label, v, note) {
    if (v === null || v === undefined) return null;
    return h(
      'div',
      { class: 'meter' },
      h('div', { class: 'meter-head' }, h('span', { class: 'meter-label', text: label }), h('span', { class: `meter-value${v >= 90 ? ' hot' : v >= 70 ? ' warm' : ''}`, text: `${v} %` })),
      h('div', { class: 'meter-track' }, h('span', { class: `meter-fill${v >= 90 ? ' hot' : v >= 70 ? ' warm' : ''}`, style: { width: `${Math.max(v, 1)}%` } })),
      h('div', { class: 'meter-note', text: note }),
    );
  }

  function usageBlock(a) {
    const u = a.usage;
    if (!u || (u.fiveHour === null && u.weekly === null)) {
      return h('div', { class: 'usage-empty', text: t('Limites pas encore connues : elles s’affichent après une utilisation de ce compte dans Claude.') });
    }
    const stale = Date.now() - u.at > 6 * 3600 * 1000;
    const note5 = u.fiveHourResetAt ? t('Réinitialisation vers {when}', { when: whenShort(u.fiveHourResetAt) }) : t('Aucune session en cours');
    const noteW = u.weeklyResetAt ? t('Réinitialisation vers {when}', { when: whenShort(u.weeklyResetAt) }) : t('Réinitialisation inconnue');
    return h(
      'div',
      { class: 'usage' },
      h('div', { class: 'meters' }, meter(t('Session (5 h)'), u.fiveHour, note5), meter(t('Semaine'), u.weekly, noteW)),
      h('div', { class: `usage-at${stale ? ' stale' : ''}`, text: stale ? t('Mesuré {when} — rouvrez ce compte pour actualiser', { when: relTime(u.at) }) : t('Mesuré {when}', { when: relTime(u.at) }) }),
    );
  }

  function actionLabel(a) {
    if (a.running) return t('Afficher');
    if (needsSignIn(a)) return t('Se connecter');
    const other = state.accounts.some((x) => x.running && x.id !== a.id);
    return other && state.settings.closeOthersOnSwitch ? t('Basculer') : t('Ouvrir');
  }

  function renderRow(a) {
    const more = h('button', { class: 'icon-btn', title: t('Plus d’actions'), 'aria-label': t('Actions pour {name}', { name: a.name }) }, icon('more'));
    more.addEventListener('click', (e) => {
      e.stopPropagation();
      showMenu(more, a);
    });
    return h(
      'li',
      {
        class: `card${a.running ? ' running' : ''}`,
        ondblclick: (e) => {
          if (!e.target.closest('button')) openAccount(a);
        },
      },
      h(
        'div',
        { class: 'card-head' },
        h('div', { class: `avatar${a.emoji ? ' emoji' : ''}`, style: { background: a.color }, 'aria-hidden': 'true' }, a.emoji || initials(a.name)),
        h(
          'div',
          { class: 'who', title: a.lastOpenedAt ? t('Dernière ouverture {when}', { when: relTime(a.lastOpenedAt) }) : undefined },
          h(
            'div',
            { class: 'who-top' },
            h('span', { class: 'name', text: a.name }),
            a.isDefault ? h('span', { class: 'default', title: t('Compte par défaut') }, icon('star', 'star')) : null,
            a.plan ? h('span', { class: 'pill', text: PLAN_LABELS[a.plan] || a.plan }) : null,
            a.shortcut ? h('span', { class: 'kbd', text: state.shortcutLabel + a.shortcut, title: t('Raccourci global') }) : null,
          ),
          subLine(a),
        ),
        h(
          'div',
          { class: 'actions' },
          h(
            'button',
            { class: `btn${a.running ? '' : ' primary'}`, disabled: a.busy, onclick: () => openAccount(a) },
            a.busy ? h('span', { class: 'spinner', 'aria-hidden': 'true' }) : actionLabel(a),
          ),
          more,
        ),
      ),
      usageBlock(a),
    );
  }

  function banner(kind, strong, text, button) {
    return h('div', { class: `banner${kind ? ` ${kind}` : ''}` }, h('div', { class: 'grow' }, strong ? h('strong', { text: `${strong} ` }) : null, text || ''), button || null);
  }

  function renderBanners() {
    const root = $('#banners');
    root.replaceChildren();
    if (!state.claude.found) {
      root.append(
        banner(
          'warn',
          t('Claude Desktop introuvable.'),
          isWin() ? t('Installez-le depuis claude.ai/download, puis cliquez sur « Détecter ».') : t('Installez-le depuis claude.ai/download ou indiquez son emplacement.'),
          h('button', { class: 'btn', onclick: () => run(() => call(api.detectClaude)) }, t('Détecter')),
        ),
      );
    }
    const up = state.update || {};
    if (up.updating) {
      root.append(banner('', t('Mise à jour de Claude en cours d’installation.'), t('Le compte s’ouvrira dès qu’elle sera terminée.')));
    } else if (up.pending && up.openCount > 0) {
      root.append(
        banner(
          '',
          t('Mise à jour de Claude prête{version}.', { version: up.version ? ` (${up.version})` : '' }),
          isWin()
            ? t('Elle sera utilisée au prochain démarrage de Claude.')
            : up.openCount > 1
              ? t('Plusieurs comptes sont ouverts : elle s’installera une fois toutes les fenêtres Claude fermées.')
              : t('Elle s’installera à la fermeture de Claude.'),
          h('button', { class: 'btn', onclick: () => installUpdateDialog() }, t('Installer')),
        ),
      );
    }
    const su = state.selfUpdate || {};
    if (su.status === 'ready') {
      root.append(
        banner(
          '',
          t('Claude Switcher {version} est prêt.', { version: su.version }),
          t('Claude reste ouvert.'),
          h('button', { class: 'btn primary', onclick: () => run(() => call(api.installSelfUpdate)) }, t('Redémarrer')),
        ),
      );
    } else if (su.status === 'available' && su.mode && su.mode.kind === 'manual') {
      root.append(
        banner(
          '',
          t('Claude Switcher {version} est disponible.', { version: su.version }),
          '',
          su.releaseUrl ? h('button', { class: 'btn', onclick: () => run(() => call(api.openSelfUpdatePage)) }, t('Télécharger')) : null,
        ),
      );
    }
    if (state.shortcutFailures.length) {
      root.append(banner('warn', t('Raccourcis indisponibles :'), state.shortcutFailures.join(', ')));
    }
    if (state.loadReport && state.loadReport.startsWith('recovered') && !renderBanners.shownRecovery) {
      renderBanners.shownRecovery = true;
      toast(t('La liste des comptes a été restaurée depuis une sauvegarde.'));
    }
  }

  function renderHeader() {
    document.documentElement.lang = state.lang;
    $('#title').textContent = view === 'settings' ? t('Réglages') : t('Comptes');
    $('#btn-back').replaceChildren(icon('back'), h('span', { text: t('Comptes') }));
    $('#btn-back').title = t('Retour aux comptes');
    const least = state.accounts.find((a) => a.id === state.leastUsedId);
    const btn = $('#btn-least');
    btn.replaceChildren(icon('gaugeLow'));
    btn.disabled = !least;
    btn.title = least ? t('Ouvrir le compte le plus loin de ses limites : {name}', { name: least.name }) : t('Pas encore de mesure d’utilisation');
    $('#btn-settings').replaceChildren(icon('gear'));
    $('#btn-settings').title = t('Réglages');
    $('#btn-add').replaceChildren(icon('plus'));
    $('#btn-add').title = t('Ajouter un compte');
  }

  function renderStatus() {
    const bar = $('#statusbar');
    const open = state.accounts.filter((a) => a.running).length;
    const left = open ? t('{n} ouvert(s)', { n: open }) : t('Aucun compte ouvert');
    const right = state.settings.shortcutsEnabled
      ? t('{key}1–9 ouvrir · {key}0 cette fenêtre', { key: state.shortcutLabel })
      : t('Double-clic pour ouvrir · N pour ajouter');
    bar.replaceChildren(h('span', { text: left }), h('span', { text: right }));
  }

  function render() {
    if (!state) return;
    document.body.classList.toggle('mac', isMac());
    document.body.classList.toggle('view-settings', view === 'settings');
    renderHeader();
    if (view === 'settings') {
      // Pas de reconstruction pendant une confirmation ouverte depuis les réglages.
      if (!modalStack.length) renderSettings();
      return;
    }
    renderBanners();
    $('#accounts').replaceChildren(...state.accounts.map(renderRow));
    renderStatus();
  }

  /* ---------------------------- actions ---------------------------- */

  async function openAccount(a) {
    const r = await run(() => call(api.openAccount, a.id));
    if (r) for (const w of r.warnings || []) toast(w);
  }

  async function openLeastUsed() {
    const r = await run(() => call(api.openLeastUsed));
    if (r) {
      toast(t('Ouverture de « {name} », le moins utilisé.', { name: r.name }));
      for (const w of r.warnings || []) toast(w);
    }
  }

  async function installUpdateDialog() {
    const open = state.accounts.filter((a) => a.running).map((a) => `« ${a.name} »`);
    const ok = await confirmDialog({
      title: t('Installer la mise à jour de Claude ?'),
      body: [
        t('Claude Switcher ferme proprement les comptes ouverts ({list}), laisse l’installateur officiel de Claude faire la mise à jour, puis rouvre votre compte.', {
          list: open.join(', ') || 'Claude',
        }),
        t('Les tâches Claude Code en cours dans ces fenêtres seront interrompues.'),
      ],
      confirmLabel: t('Installer'),
    });
    if (!ok) return;
    const r = await run(() => call(api.installUpdate));
    if (r) for (const w of r.warnings || []) toast(w);
  }

  async function shortcutFor(a) {
    const r = await run(() => call(api.createShortcut, a.id));
    if (!r) return;
    toast(r.kind === 'file' ? t('Raccourci créé sur le Bureau.') : t('Commande copiée : collez-la dans Raycast, Alfred, Automator…'));
  }

  /* ----------------------------- menu ------------------------------ */

  function closeMenu() {
    if (menuEl) menuEl.remove();
    menuEl = null;
  }

  function showMenu(anchor, a) {
    closeMenu();
    const idx = state.accounts.findIndex((x) => x.id === a.id);
    const item = (label, ic, fn, opts = {}) =>
      h(
        'button',
        {
          role: 'menuitem',
          class: opts.danger ? 'danger' : undefined,
          disabled: opts.disabled,
          onclick: () => {
            closeMenu();
            fn();
          },
        },
        icon(ic),
        label,
      );
    menuEl = h(
      'div',
      { class: 'menu', role: 'menu' },
      item(t('Modifier…'), 'edit', () => accountForm(a)),
      item(t('Définir par défaut'), 'star', () => run(() => call(api.setDefault, a.id)), { disabled: a.isDefault }),
      item(t('Monter'), 'up', () => run(() => call(api.moveAccount, a.id, -1)), { disabled: idx === 0 }),
      item(t('Descendre'), 'down', () => run(() => call(api.moveAccount, a.id, 1)), { disabled: idx === state.accounts.length - 1 }),
      h('hr'),
      item(t('Historique d’utilisation…'), 'chart', () => historyDialog(a)),
      item(t('Partager la configuration…'), 'share', () => shareConfigDialog(a), { disabled: state.accounts.length < 2 }),
      h('hr'),
      item(t('Sauvegardes…'), 'archive', () => backupsDialog(a)),
      item(t('Ouvrir le dossier du profil'), 'folder', () => run(() => call(api.reveal, a.id))),
      item(isWin() ? t('Raccourci sur le Bureau') : t('Copier la commande de lancement'), 'link', () => shortcutFor(a)),
      a.kind === 'principal' ? null : h('hr'),
      a.kind === 'principal' ? null : item(t('Retirer le compte…'), 'trash', () => removeDialog(a), { danger: true }),
    );
    document.body.append(menuEl);
    const r = anchor.getBoundingClientRect();
    const mw = menuEl.offsetWidth;
    const mh = menuEl.offsetHeight;
    let top = r.bottom + 4;
    if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 4);
    menuEl.style.top = `${top}px`;
    menuEl.style.left = `${Math.max(8, Math.min(r.right - mw, window.innerWidth - mw - 8))}px`;
    const first = menuEl.querySelector('button:not(:disabled)');
    if (first) first.focus();
  }

  document.addEventListener('click', (e) => {
    if (menuEl && !menuEl.contains(e.target)) closeMenu();
  });
  window.addEventListener('blur', closeMenu);
  window.addEventListener('resize', closeMenu);

  /* ---------------------------- modales ---------------------------- */

  function openModal(build) {
    closeMenu();
    const modal = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dlg-title' });
    const overlay = h('div', { class: 'overlay' }, modal);
    const ctx = {
      modal,
      close: () => {
        overlay.remove();
        modalStack = modalStack.filter((m) => m !== ctx);
        if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
      },
    };
    overlay.addEventListener('mousedown', (e) => {
      if (e.target === overlay) ctx.close();
    });
    build(modal, ctx);
    $('#modal-root').append(overlay);
    modalStack.push(ctx);
    const focusable = modal.querySelector('input, select, button.primary, button');
    if (focusable) focusable.focus();
    return ctx;
  }

  function confirmDialog({ title, body, confirmLabel, danger }) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (v, c) => {
        if (done) return;
        done = true;
        c.close();
        resolve(v);
      };
      const ctx = openModal((m, c) => {
        m.append(
          h('h2', { id: 'dlg-title', text: title }),
          ...[].concat(body).map((p) => h('p', { class: 'lead', text: p })),
          h(
            'div',
            { class: 'modal-actions' },
            h('button', { class: 'btn', onclick: () => finish(false, c) }, t('Annuler')),
            h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, onclick: () => finish(true, c) }, confirmLabel),
          ),
        );
      });
      const orig = ctx.close;
      ctx.close = () => {
        orig();
        if (!done) {
          done = true;
          resolve(false);
        }
      };
    });
  }

  function colorPicker(selected, onPick) {
    const wrap = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': t('Couleur') });
    const draw = (current) =>
      wrap.replaceChildren(
        ...state.colors.map((c) =>
          h('button', {
            type: 'button',
            class: 'swatch',
            role: 'radio',
            'aria-checked': c === current ? 'true' : 'false',
            'aria-label': c,
            style: { background: c },
            onclick: () => {
              onPick(c);
              draw(c);
            },
          }),
        ),
      );
    draw(selected);
    return wrap;
  }

  function accountForm(a) {
    const editing = !!a;
    let color = editing ? a.color : state.colors.find((c) => !state.accounts.some((x) => x.color === c)) || state.colors[0];
    openModal((m, ctx) => {
      const name = h('input', { type: 'text', id: 'f-name', maxlength: 60, required: true, placeholder: t('ex. Pro, Perso, Client X'), value: editing ? a.name : '' });
      const email = h('input', { type: 'email', id: 'f-email', maxlength: 120, placeholder: 'vous@exemple.com', value: editing ? a.email : '' });
      const plan = h(
        'select',
        { id: 'f-plan' },
        h('option', { value: '' }, t('Non précisé')),
        state.plans.map((p) => h('option', { value: p, selected: editing && a.plan === p }, PLAN_LABELS[p] || p)),
      );
      const emoji = h('input', { type: 'text', id: 'f-emoji', maxlength: 16, class: 'emoji-input', placeholder: '🙂', value: editing ? a.emoji : '', autocomplete: 'off' });
      const copyMcp = h('input', { type: 'checkbox', checked: true });
      const closeOthers = h('input', { type: 'checkbox', checked: isMac() });
      const err = h('p', { class: 'error', role: 'alert' });
      const submit = h('button', { class: 'btn primary', type: 'submit' }, editing ? t('Enregistrer') : t('Créer et se connecter'));
      m.append(
        h(
          'form',
          {
            onsubmit: async (e) => {
              e.preventDefault();
              err.textContent = '';
              submit.disabled = true;
              try {
                if (editing) {
                  await call(api.updateAccount, a.id, { name: name.value, email: email.value, color, plan: plan.value, emoji: emoji.value });
                  ctx.close();
                } else {
                  const r = await call(api.addAccount, {
                    name: name.value,
                    email: email.value,
                    color,
                    plan: plan.value,
                    emoji: emoji.value,
                    copyMcp: copyMcp.checked,
                    closeOthersForLogin: closeOthers.checked,
                  });
                  ctx.close();
                  for (const w of r.warnings || []) toast(w);
                  firstLoginDialog(name.value.trim(), email.value.trim());
                }
              } catch (ex) {
                err.textContent = ex.message;
                submit.disabled = false;
              }
            },
          },
          h('h2', { id: 'dlg-title', text: editing ? t('Modifier le compte') : t('Ajouter un compte') }),
          h('p', {
            class: 'lead',
            text: editing ? t('Ces informations servent uniquement à l’affichage.') : t('Un profil Claude vierge et isolé est créé. Vous vous y connecterez une seule fois.'),
          }),
          h('div', { class: 'field' }, h('label', { for: 'f-name', text: t('Nom') }), name),
          h(
            'div',
            { class: 'two' },
            h('div', { class: 'field' }, h('label', { for: 'f-email', text: t('E-mail') }), email),
            h('div', { class: 'field' }, h('label', { for: 'f-plan', text: t('Abonnement') }), plan),
          ),
          h(
            'div',
            { class: 'two narrow-last' },
            h('div', { class: 'field' }, h('span', { class: 'label', text: t('Couleur') }), colorPicker(color, (c) => (color = c))),
            h(
              'div',
              { class: 'field' },
              h('label', { for: 'f-emoji', text: t('Emoji') }),
              emoji,
              h('small', { class: 'help', text: isMac() ? t('Facultatif · ⌃⌘Espace') : t('Facultatif · Win+.') }),
            ),
          ),
          editing
            ? null
            : [
                h(
                  'label',
                  { class: 'check' },
                  copyMcp,
                  h('span', null, t('Copier la configuration du compte principal'), h('small', { text: t('Serveurs MCP et extensions. Aucune session n’est copiée.') })),
                ),
                isMac()
                  ? h(
                      'label',
                      { class: 'check' },
                      closeOthers,
                      h('span', null, t('Fermer les autres comptes pendant la connexion'), h('small', { text: t('Recommandé pour une connexion Google ou SSO.') })),
                    )
                  : h('p', { class: 'help', text: t('Windows : pour la première connexion, préférez « Continuer avec l’e-mail » (code par e-mail).') }),
              ],
          err,
          h('div', { class: 'modal-actions' }, h('button', { class: 'btn', type: 'button', onclick: () => ctx.close() }, t('Annuler')), submit),
        ),
      );
    });
  }

  function firstLoginDialog(name, email) {
    openModal((m, ctx) => {
      m.append(
        h('h2', { id: 'dlg-title', text: t('Première connexion : {name}', { name }) }),
        h(
          'ol',
          { class: 'steps' },
          h('li', { text: t('Une fenêtre Claude vierge vient de s’ouvrir sur ce profil.') }),
          h('li', { text: email ? t('Connectez-vous avec {email}, normalement (code, Google ou SSO, 2FA comprise).', { email }) : t('Connectez-vous normalement (code, Google ou SSO, 2FA comprise).') }),
          h('li', { text: t('Ensuite, ce compte s’ouvrira directement, déjà connecté.') }),
        ),
        h('p', { class: 'help', text: t('La session reste dans le profil, chiffrée par Claude. Claude Switcher ne la lit ni ne la copie.') }),
        h('div', { class: 'modal-actions' }, h('button', { class: 'btn primary', onclick: () => ctx.close() }, t('Compris'))),
      );
    });
  }

  async function removeDialog(a) {
    const ok = await confirmDialog({
      title: t('Retirer « {name} » ?', { name: a.name }),
      body: [t('Le profil sera déplacé dans la corbeille de Claude Switcher ; rien n’est supprimé définitivement.'), t('Vos conversations restent sur votre compte claude.ai.')],
      confirmLabel: t('Retirer'),
      danger: true,
    });
    if (!ok) return;
    await run(() => call(api.removeAccount, a.id), t('« {name} » a été retiré.', { name: a.name }));
  }

  function backupsDialog(a) {
    openModal((m, ctx) => {
      const list = h('ul', { class: 'backup-list' });
      const err = h('p', { class: 'error', role: 'alert' });
      const createBtn = h('button', { class: 'btn primary' }, t('Sauvegarder maintenant'));
      const refresh = async () => {
        list.replaceChildren(h('li', null, h('span', { text: t('Chargement…') })));
        try {
          const items = await call(api.listBackups, a.id);
          if (!items.length) {
            list.replaceChildren(h('li', null, h('span', { text: t('Aucune sauvegarde pour ce compte.') })));
            return;
          }
          list.replaceChildren(
            ...items.map((b) =>
              h(
                'li',
                null,
                h('span', { text: `${fmtDateTime(b.createdAt)} · ${fmtSize(b.sizeBytes)}` }),
                h(
                  'button',
                  {
                    class: 'btn',
                    onclick: async () => {
                      const ok = await confirmDialog({
                        title: t('Restaurer cette sauvegarde ?'),
                        body: [t('« {name} » reviendra à son état du {date}. Les fichiers remplacés vont dans la corbeille. Le compte doit être fermé.', { name: a.name, date: fmtDateTime(b.createdAt) })],
                        confirmLabel: t('Restaurer'),
                      });
                      if (ok) await run(() => call(api.restore, a.id, b.name), t('Sauvegarde restaurée.'));
                    },
                  },
                  icon('restore'),
                  t('Restaurer'),
                ),
              ),
            ),
          );
        } catch (e) {
          list.replaceChildren();
          err.textContent = e.message;
        }
      };
      createBtn.addEventListener('click', async () => {
        err.textContent = '';
        createBtn.disabled = true;
        createBtn.replaceChildren(h('span', { class: 'spinner' }), t('Sauvegarde…'));
        try {
          const info = await call(api.backup, a.id);
          toast(t('Sauvegarde créée ({size}).', { size: fmtSize(info.sizeBytes) }));
          await refresh();
        } catch (e) {
          err.textContent = e.message;
        } finally {
          createBtn.disabled = false;
          createBtn.replaceChildren(t('Sauvegarder maintenant'));
        }
      });
      m.append(
        h('h2', { id: 'dlg-title', text: t('Sauvegardes — {name}', { name: a.name }) }),
        h('p', { class: 'lead', text: t('Copie du profil (session, réglages, sessions Claude Code et Cowork), sans les caches ni les fichiers retéléchargeables. Le compte doit être fermé.') }),
        list,
        err,
        h(
          'div',
          { class: 'modal-actions' },
          h('button', { class: 'btn', onclick: () => run(() => call(api.revealData, 'backups')) }, t('Dossier')),
          h('button', { class: 'btn', onclick: () => ctx.close() }, t('Fermer')),
          createBtn,
        ),
      );
      refresh();
    });
  }

  /* -------------------------- historique ---------------------------- */

  const SVG_NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, String(v));
    return el;
  }

  /** Barres quotidiennes (une seule série, 0–100 %), avec info-bulle au survol. */
  function dayBars(days, key, title, tooltip) {
    const W = 440;
    const H = 120;
    const padL = 30;
    const padB = 18;
    const plotH = H - padB - 6;
    const n = days.length;
    const slot = (W - padL) / n;
    const bw = Math.max(2, slot - 2);
    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': title });
    for (const v of [0, 50, 100]) {
      const y = 6 + plotH - (v / 100) * plotH;
      svg.append(svgEl('line', { x1: padL, x2: W, y1: y, y2: y, class: v ? 'grid' : 'axis' }));
      const tx = svgEl('text', { x: padL - 6, y: y + 3, class: 'tick', 'text-anchor': 'end' });
      tx.textContent = `${v}`;
      svg.append(tx);
    }
    const fmt = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' });
    days.forEach((d, i) => {
      const x = padL + i * slot + 1;
      const v = d[key];
      const label = `${fmt.format(d.day)} · ${v === null ? t('pas de mesure') : `${v} %`}`;
      if (v !== null && v > 0) {
        const bh = Math.max(2, (v / 100) * plotH);
        const y = 6 + plotH - bh;
        const r = Math.min(4, bw / 2, bh);
        // Barre ancrée en bas, coins arrondis en haut uniquement.
        const path = `M${x},${6 + plotH} V${y + r} Q${x},${y} ${x + r},${y} H${x + bw - r} Q${x + bw},${y} ${x + bw},${y + r} V${6 + plotH} Z`;
        svg.append(svgEl('path', { d: path, class: 'bar' }));
      }
      const hit = svgEl('rect', { x: x - 1, y: 0, width: slot, height: H - padB, class: 'hit' });
      hit.addEventListener('mouseenter', (e) => tooltip.show(e, label));
      hit.addEventListener('mousemove', (e) => tooltip.move(e));
      hit.addEventListener('mouseleave', () => tooltip.hide());
      svg.append(hit);
      if (i === 0 || i === n - 1 || (n > 7 && i === Math.floor(n / 2))) {
        const tx = svgEl('text', { x: x + bw / 2, y: H - 4, class: 'tick', 'text-anchor': i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle' });
        tx.textContent = fmt.format(d.day);
        svg.append(tx);
      }
    });
    return h('figure', { class: 'chart-fig' }, h('figcaption', { text: title }), svg);
  }

  function historyDialog(a) {
    openModal((m, ctx) => {
      let days = 30;
      const body = h('div', { class: 'history' });
      const tip = h('div', { class: 'chart-tip', role: 'tooltip' });
      const tooltip = {
        show: (e, text) => {
          tip.textContent = text;
          tip.classList.add('on');
          tooltip.move(e);
        },
        move: (e) => {
          const r = m.getBoundingClientRect();
          tip.style.left = `${Math.min(e.clientX - r.left + 10, r.width - tip.offsetWidth - 8)}px`;
          tip.style.top = `${e.clientY - r.top - 34}px`;
        },
        hide: () => tip.classList.remove('on'),
      };
      const seg = h('div', { class: 'seg', role: 'group', 'aria-label': t('Période') });
      const tile = (value, label) => h('div', { class: 'tile' }, h('div', { class: 'tile-value', text: value }), h('div', { class: 'tile-label', text: label }));
      const load = async () => {
        seg.replaceChildren(
          ...[7, 30].map((n) =>
            h('button', { type: 'button', class: `btn${n === days ? ' on' : ''}`, 'aria-pressed': n === days ? 'true' : 'false', onclick: () => ((days = n), load()) }, t('{n} jours', { n })),
          ),
        );
        let r;
        try {
          r = await call(api.history, a.id, days);
        } catch (e) {
          body.replaceChildren(h('p', { class: 'error', text: e.message }));
          return;
        }
        if (!r.days.some((d) => d.fiveHour !== null || d.weekly !== null)) {
          body.replaceChildren(h('p', { class: 'help', text: t('Aucune mesure sur cette période. Claude enregistre l’utilisation tant qu’il est ouvert sur ce compte.') }));
          return;
        }
        const st = r.stats;
        const fmt = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' });
        body.replaceChildren(
          h(
            'div',
            { class: 'tiles' },
            tile(`${st.activeDays}/${days}`, t('jours actifs')),
            tile(st.avgPeak === null ? '—' : `${st.avgPeak} %`, t('pic moyen (5 h)')),
            tile(`${st.limitDays}`, t('jours à la limite')),
          ),
          dayBars(r.days, 'fiveHour', t('Pic de la session de 5 h, par jour'), tooltip),
          dayBars(r.days, 'weekly', t('Limite hebdomadaire, maximum du jour'), tooltip),
          h(
            'details',
            { class: 'table-view' },
            h('summary', { text: t('Voir le tableau') }),
            h(
              'table',
              null,
              h('thead', null, h('tr', null, h('th', { text: t('Jour') }), h('th', { text: t('Session (5 h)') }), h('th', { text: t('Semaine') }))),
              h(
                'tbody',
                null,
                [...r.days].reverse().map((d) =>
                  h('tr', null, h('td', { text: fmt.format(d.day) }), h('td', { text: d.fiveHour === null ? '—' : `${d.fiveHour} %` }), h('td', { text: d.weekly === null ? '—' : `${d.weekly} %` })),
                ),
              ),
            ),
          ),
          r.first ? h('p', { class: 'help', text: t('Mesures disponibles depuis le {date}, enregistrées par Claude.', { date: fmtDateTime(r.first) }) }) : null,
        );
      };
      m.classList.add('wide');
      m.append(
        h('div', { class: 'dlg-head' }, h('h2', { id: 'dlg-title', text: t('Historique — {name}', { name: a.name }) }), seg),
        body,
        tip,
        h('div', { class: 'modal-actions' }, h('button', { class: 'btn primary', onclick: () => ctx.close() }, t('Fermer'))),
      );
      load();
      setTimeout(() => m.querySelector('.modal-actions .btn').focus());
    });
  }

  /* ---------------------- configuration partagée -------------------- */

  function shareConfigDialog(a) {
    openModal(async (m, ctx) => {
      const err = h('p', { class: 'error', role: 'alert' });
      const what = h('div', { class: 'checks' });
      const targets = h('div', { class: 'checks' });
      const submit = h('button', { class: 'btn primary', disabled: true }, t('Copier'));
      const labels = { mcp: [t('Serveurs MCP'), 'claude_desktop_config.json'], extensions: [t('Extensions'), t('extensions installées et leurs réglages (clés API saisies comprises)')] };
      const others = state.accounts.filter((x) => x.id !== a.id);
      const boxes = { what: [], to: [] };
      const sync = () => (submit.disabled = !boxes.what.some((b) => b.el.checked) || !boxes.to.some((b) => b.el.checked));
      targets.append(
        ...others.map((x) => {
          const el = h('input', { type: 'checkbox', checked: !x.running, disabled: x.running, onchange: sync });
          boxes.to.push({ el, id: x.id });
          return h('label', { class: 'check' }, el, h('span', null, x.emoji ? `${x.emoji} ${x.name}` : x.name, x.running ? h('small', { text: t('Ouvert : fermez-le pour pouvoir copier.') }) : null));
        }),
      );
      m.append(
        h('h2', { id: 'dlg-title', text: t('Partager la configuration de « {name} »', { name: a.name }) }),
        h('p', { class: 'lead', text: t('Copie la configuration vers les comptes choisis. Ce qu’elle remplace part dans la corbeille de Claude Switcher. Aucune session n’est copiée.') }),
        h('div', { class: 'label', text: t('À copier') }),
        what,
        h('div', { class: 'label', text: t('Vers') }),
        targets,
        err,
        h('div', { class: 'modal-actions' }, h('button', { class: 'btn', onclick: () => ctx.close() }, t('Annuler')), submit),
      );
      let items = [];
      try {
        items = await call(api.configItems, a.id);
      } catch (e) {
        err.textContent = e.message;
      }
      if (!items.length) what.append(h('p', { class: 'help', text: t('Ce compte n’a encore ni serveur MCP ni extension.') }));
      what.append(
        ...items.map((k) => {
          const el = h('input', { type: 'checkbox', checked: true, onchange: sync });
          boxes.what.push({ el, key: k });
          return h('label', { class: 'check' }, el, h('span', null, labels[k][0], h('small', { text: labels[k][1] })));
        }),
      );
      sync();
      submit.addEventListener('click', async () => {
        err.textContent = '';
        submit.disabled = true;
        try {
          const r = await call(
            api.shareConfig,
            a.id,
            boxes.to.filter((b) => b.el.checked).map((b) => b.id),
            boxes.what.filter((b) => b.el.checked).map((b) => b.key),
          );
          ctx.close();
          toast(t('Configuration copiée vers {n} compte(s). Elle s’applique à leur prochaine ouverture.', { n: r.copied }));
        } catch (e) {
          err.textContent = e.message;
          sync();
        }
      });
    });
  }

  /* ------------------------ export / import ------------------------ */

  async function exportAccounts() {
    const r = await run(() => call(api.exportAccounts));
    if (r) toast(t('{n} compte(s) exporté(s).', { n: r.count }));
  }

  async function importAccounts() {
    const p = await run(() => call(api.importPreview));
    if (!p) return;
    if (!p.add.length && !p.principal && !p.hasSettings) {
      toast(t('Rien à importer : ces comptes existent déjà.'));
      return;
    }
    openModal((m, ctx) => {
      const withSettings = h('input', { type: 'checkbox', checked: true });
      const list = (title, names) => (names.length ? [h('div', { class: 'label', text: title }), h('ul', { class: 'names' }, names.map((n) => h('li', { text: n })))] : null);
      m.append(
        h('h2', { id: 'dlg-title', text: t('Importer des comptes') }),
        h('p', { class: 'lead', text: t('Les comptes ajoutés sont vides : connectez-vous une fois sur chacun dans Claude.') }),
        list(t('Ajoutés'), p.add),
        p.principal ? list(t('Compte principal mis à jour'), [p.principal]) : null,
        list(t('Déjà présents, ignorés'), p.skipped),
        p.hasSettings ? h('label', { class: 'check' }, withSettings, h('span', null, t('Importer aussi les réglages'), h('small', { text: t('Sauf l’emplacement de Claude et le lancement à l’ouverture de session.') }))) : null,
        h(
          'div',
          { class: 'modal-actions' },
          h('button', { class: 'btn', onclick: () => ctx.close() }, t('Annuler')),
          h(
            'button',
            {
              class: 'btn primary',
              onclick: async () => {
                ctx.close();
                const r = await run(() => call(api.importApply, { settings: withSettings.checked }));
                if (r) toast(t('{n} compte(s) importé(s).', { n: r.added }));
              },
            },
            t('Importer'),
          ),
        ),
      );
    });
  }

  /* ---------------------------- réglages --------------------------- */

  function selfUpdateText(su) {
    switch (su.status) {
      case 'checking':
        return t('Recherche en cours…');
      case 'up-to-date':
        return t('À jour (vérifié {when}).', { when: su.lastCheck ? relTime(su.lastCheck) : '' });
      case 'available':
        return t('Version {version} disponible.', { version: su.version });
      case 'downloading':
        return t('Téléchargement de la version {version}… {p} %', { version: su.version, p: Math.round((su.progress || 0) * 100) });
      case 'ready':
        return t('Version {version} prête à installer.', { version: su.version });
      case 'error':
        return t('Échec : {error}', { error: su.error });
      default:
        return t('Pas encore vérifié.');
    }
  }

  /** Panneau des réglages : occupe la fenêtre, enregistrement immédiat, retour par ‹ ou Échap. */
  function renderSettings() {
    {
      const root = $('#settings-view');
      const s = state.settings;
      const su = state.selfUpdate || {};
      const save = (patch) => run(() => call(api.updateSettings, patch));
      const sw = (key, opts = {}) => {
        const input = h('input', { type: 'checkbox', checked: !!s[key], disabled: opts.disabled, 'aria-label': opts.label });
        input.addEventListener('change', async () => {
          if (opts.confirmOff && !input.checked) {
            const ok = await confirmDialog({
              title: t('Autoriser plusieurs comptes ouverts ?'),
              body: [t('Tant que plusieurs comptes sont ouverts, Claude ne peut pas installer ses mises à jour, et chaque instance peut relancer leur téléchargement dans le même dossier.')],
              confirmLabel: t('Autoriser'),
            });
            if (!ok) {
              input.checked = true;
              return;
            }
          }
          save({ [key]: input.checked });
        });
        return h('label', { class: 'switch' }, input, h('span'));
      };
      const row = (title, help, control) =>
        h('div', { class: 'setting' }, h('div', { class: 'grow' }, title, help ? h('small', { text: help }) : null), control);
      const select = (key, options) => {
        const el = h('select', null, options.map(([v, label]) => h('option', { value: v, selected: s[key] === v }, label)));
        el.addEventListener('change', () => save({ [key]: el.value }));
        return el;
      };
      const checkBtn = h('button', { class: 'btn' }, t('Rechercher'));
      const suText = h('small', { text: su.configured ? `${su.currentVersion} · ${selfUpdateText(su)}` : t('Source de mise à jour non configurée.') });
      checkBtn.addEventListener('click', async () => {
        checkBtn.disabled = true;
        const r = await run(() => call(api.checkSelfUpdate));
        checkBtn.disabled = false;
        if (r) suText.textContent = `${r.currentVersion} · ${selfUpdateText(r)}`;
      });

      root.replaceChildren(
        h('div', { class: 'section', text: t('Général') }),
        h(
          'div',
          { class: 'group' },
          row(t('Langue'), null, select('language', [['auto', t('Automatique')], ['fr', 'Français'], ['en', 'English']])),
          row(t('Un seul compte ouvert à la fois'), t('Recommandé : nécessaire aux mises à jour de Claude.'), sw('closeOthersOnSwitch', { confirmOff: true, label: t('Un seul compte ouvert à la fois') })),
          row(t('Masquer cette fenêtre après l’ouverture'), null, sw('hideAfterOpen', { label: t('Masquer cette fenêtre après l’ouverture') })),
          row(t('Alertes de limite'), t('Notification à 80 % et 95 % (session de 5 h et semaine).'), sw('usageAlerts', { label: t('Alertes de limite') })),
          row(
            t('Compte de nouveau disponible'),
            t('Notification quand un compte qui a dépassé 80 % est réinitialisé (heure estimée).'),
            sw('resetAlerts', { label: t('Compte de nouveau disponible') }),
          ),
          isMac()
            ? row(t('Utilisation dans la barre de menus'), t('Pourcentage du compte ouvert à côté de l’icône.'), sw('trayUsage', { label: t('Utilisation dans la barre de menus') }))
            : null,
        ),

        h('div', { class: 'section', text: t('Raccourcis clavier globaux') }),
        h(
          'div',
          { class: 'group' },
          row(t('Activer'), t('Ces combinaisons sont réservées dans toutes les applications tant que l’option est active.'), sw('shortcutsEnabled', { label: t('Activer les raccourcis') })),
          row(t('Combinaison'), t('{key}1–9 : comptes · {key}0 : cette fenêtre', { key: state.shortcutLabel }), select('shortcutPrefix', state.prefixes.map((p) => [p.value, `${p.label} + 1…9`]))),
        ),

        h('div', { class: 'section', text: t('Démarrage') }),
        h(
          'div',
          { class: 'group' },
          row(
            t('Lancer à l’ouverture de session'),
            state.packaged ? null : t('Disponible dans la version installée.'),
            sw('launchAtLogin', { disabled: !state.packaged, label: t('Lancer à l’ouverture de session') }),
          ),
          row(t('Ouvrir le compte par défaut au lancement'), null, sw('openDefaultOnLaunch', { label: t('Ouvrir le compte par défaut au lancement') })),
        ),

        h('div', { class: 'section', text: 'Claude Desktop' }),
        h(
          'div',
          { class: 'group' },
          row(
            h('span', { class: 'mono', text: state.claude.label || state.claude.path || t('Introuvable') }),
            isWin() ? t('MSIX : dossier protégé de Windows, utilisez « Détecter ».') : null,
            h(
              'div',
              { class: 'actions' },
              h('button', { class: 'btn', onclick: () => run(() => call(api.detectClaude), t('Détection terminée.')) }, t('Détecter')),
              h('button', { class: 'btn', onclick: () => run(() => call(api.browseClaude)) }, t('Choisir…')),
            ),
          ),
        ),

        h('div', { class: 'section', text: t('Mises à jour de Claude Switcher') }),
        h(
          'div',
          { class: 'group' },
          su.configured ? row(t('Automatiques'), t('Vérifiées par signature Ed25519 et SHA-512.'), sw('autoUpdate', { label: t('Mises à jour automatiques') })) : null,
          h(
            'div',
            { class: 'setting' },
            h('div', { class: 'grow' }, t('Version'), suText),
            su.status === 'ready' ? h('button', { class: 'btn primary', onclick: () => run(() => call(api.installSelfUpdate)) }, t('Redémarrer')) : checkBtn,
          ),
        ),

        h('div', { class: 'section', text: t('Données') }),
        h(
          'div',
          { class: 'group' },
          row(
            h('span', { class: 'mono', text: state.dataRoot }),
            null,
            h(
              'div',
              { class: 'actions' },
              h('button', { class: 'btn', onclick: () => run(() => call(api.revealData, 'root')) }, t('Ouvrir')),
              h('button', { class: 'btn', onclick: () => run(() => call(api.revealData, 'trash')) }, t('Corbeille')),
            ),
          ),
          row(
            t('Liste des comptes'),
            t('Pour un autre ordinateur : noms, e-mails, couleurs, abonnements et réglages. Aucune session.'),
            h(
              'div',
              { class: 'actions' },
              h('button', { class: 'btn', onclick: () => exportAccounts() }, t('Exporter…')),
              h('button', { class: 'btn', onclick: () => importAccounts() }, t('Importer…')),
            ),
          ),
        ),
      );
    }
  }

  let view = 'list';
  function openSettings() {
    closeMenu();
    view = 'settings';
    render();
    $('#settings-view').scrollTop = 0;
  }
  function closeSettings() {
    view = 'list';
    render();
  }

  /* ---------------------------- clavier ---------------------------- */

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (menuEl) return closeMenu();
      const top = modalStack[modalStack.length - 1];
      if (top) return top.close();
      if (view === 'settings') return closeSettings();
      api.hideWindow();
      return undefined;
    }
    if (modalStack.length || menuEl || !state || view !== 'list') return undefined;
    if (e.metaKey || e.ctrlKey || e.altKey) return undefined;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return undefined;
    if (/^[1-9]$/.test(e.key)) {
      const a = state.accounts[Number(e.key) - 1];
      if (a) openAccount(a);
    } else if (e.key === 'n' || e.key === 'N') {
      e.preventDefault();
      accountForm(null);
    } else if (e.key === 'l' || e.key === 'L') {
      openLeastUsed();
    } else if (e.key === ',') {
      openSettings();
    }
    return undefined;
  });

  /* ----------------------------- départ ---------------------------- */

  $('#btn-add').addEventListener('click', () => accountForm(null));
  $('#btn-settings').addEventListener('click', () => openSettings());
  $('#btn-back').addEventListener('click', () => closeSettings());
  $('#btn-least').addEventListener('click', () => openLeastUsed());

  api.onState((s) => {
    state = s;
    render();
  });
  call(api.getState)
    .then((s) => {
      state = s;
      render();
    })
    .catch((e) => toast(e.message, 'error'));

  setInterval(() => {
    if (!modalStack.length) render();
  }, 60000);

  // Pour les aperçus et le débogage (outils de développement uniquement).
  window.__cs = { settingsDialog: openSettings, accountForm: () => accountForm(state.accounts[0]), showMenu: () => showMenu($('.row .icon-btn'), state.accounts[0]) };
  void fmtDate;
})();
