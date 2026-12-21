import { modelLabel, availableChoices } from './src/model-choices.mjs?v=ee9f1aebd078';
import { supplierEvidence } from './src/supply-performance.mjs?v=ee9f1aebd078';
import { operationalReports, buildOperationalReport, businessUpdates } from './src/operational-reports.mjs?v=ee9f1aebd078';
import { createMessageSounds } from './src/message-sounds.mjs?v=ee9f1aebd078';
import { phaseNames, defaultPhases } from './src/phases.mjs?v=ee9f1aebd078';
import { products, catalog, itemName, productionRecipe, inventoryStatementValues, INVESTMENTS, FEATURES } from './src/engine.mjs?v=ee9f1aebd078';
import { firebaseConfig, classroomBackend } from './firebase-config.mjs?v=ee9f1aebd078';
import { watchSession } from './src/session-updates.mjs?v=ee9f1aebd078';
const root = document.querySelector('#app'), dialog = document.querySelector('#dialog');
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format((n || 0) / 100);
const exactMoney = n => new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' }).format((n || 0) / 100);
const number = n => new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 }).format(n || 0);
const precise = n => new Intl.NumberFormat('en-GB', { maximumFractionDigits: 3 }).format(n || 0);
const total = (list, key) => list.reduce((sum, x) => sum + (x[key] || 0), 0);
const icon = (name, graphic) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">${graphic || ({ overview: '<path d="M3 10 12 3l9 7v11h-7v-7h-4v7H3Z"/>', orders: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>', supply: '<path d="m3 7 9-4 9 4v11l-9 4-9-4ZM3 7l9 5 9-5M12 12v10"/>', production: '<path d="M3 21V10l6 4V8l6 5V3h5v18ZM7 18h1m4 0h1m4 0h1"/>', finance: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 9h18m-6 5h6"/>', energy: '<path d="m13 2-9 12h7l-1 8 10-13h-7Z"/>', reports: '<path d="M4 20V12h4v8m4 0V4h4v16m4 0v-9M2 21h20"/>', messages: '<path d="M4 4h16v12H9l-5 5Z"/><path d="M8 8h8m-8 4h5"/>', admin: '<circle cx="12" cy="12" r="3"/><path d="m9 3 1-1h4l1 3 3 1 3-1 1 5-3 2 1 3 1 2-4 4-3-2-3 1-2 1-4-4 2-3-1-3-1-2 4-4Z"/>' })[name] || '<path d="M12 3v18M3 12h18"/>'}</svg>`;
const brand = `<div class="brand"><img class="brand-mark" src="sscm-circle.svg" width="40" height="40" alt=""><span>Sustainable Supply Chain <small>Management</small></span></div>`;
const localWorkspace = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const storedBackend = localStorage.getItem('studio-backend') || '';
const savedBackend = storedBackend === 'https://stouras-sustainability-2026.web.app' ? classroomBackend : storedBackend;
// Old loopback testing preferences must not strand returning public-site users.
let backend = localWorkspace ? savedBackend : (/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(savedBackend) ? classroomBackend : savedBackend || classroomBackend), token = sessionStorage.getItem('studio-token') || '';
let state, actor, user, sessions = [], sessionId, preview, page = 'overview', channel = 'all', report = 'profit', reportRange = 30, selectedCompanies = new Set(), solo = null, health = null, roster = null, busy = false, online = true, firebaseClient = null;
let testRoom = null, testPending = null;
let testAccessClosed = false;
const connectionMessage = 'Connection interrupted. Displayed classroom data may be out of date. Reconnecting… Pending decisions are never submitted automatically.';
function connectionScope() { return JSON.stringify([backend, sessionId, user?.id, firebaseClient?.user?.uid, !!testRoom, !!solo]); }
function updateConnectionNotice() {
  const notice = document.querySelector('#connection');
  if (!notice) return;
  const show = !online && !!state && !solo && !testRoom;
  notice.hidden = !show;
  notice.textContent = show ? connectionMessage : '';
}
function connectionNotice() {
  return solo || testRoom ? '' : `<div id="connection" class="advice warning" role="status" aria-live="polite" aria-atomic="true" ${online ? 'hidden' : ''}>${online ? '' : connectionMessage}</div>`;
}
function connectionLost() {
  if (!state || solo || testRoom) return;
  ++loadSequence; // A response begun before this event cannot announce recovery.
  online = false; updateConnectionNotice();
}
function connectionRestored() {
  if (!state || solo || testRoom) return;
  // Browser reachability is only a hint. Confirm the classroom with a fresh GET.
  online = false; updateConnectionNotice();
  void refreshInBackground();
}
function showTestAccessClosed() {
  ++loadSequence;
  state = null; actor = null; roster = null; testAccessClosed = true;
  if (dialog.open) dialog.close();
  root.innerHTML = '<main class="welcome" id="content"><h1>Test classroom access is closed</h1><p>Your instructor has closed access to this test round. Decisions are blocked. You can return when access reopens.</p>' + button('test-retry', 'Try again', '', 'primary') + button('test-leave', 'Leave test') + '</main>';
}
let messageSounds;
function sounds() { return messageSounds ||= createMessageSounds(); }
function observeMessageSounds(view) {
  const scope = JSON.stringify([connectionScope(), view.actor?.id, view.actor?.companyId, preview]);
  sounds().observe(scope, view.state.messages, view.actor?.id);
}
function soundControl() { return `<button type="button" class="small" data-action="message-sounds" aria-pressed="${sounds().enabled}" aria-label="Message sounds">Sound: ${sounds().enabled ? 'on' : 'off'}</button>`; }
document.addEventListener('pointerdown', () => sounds().arm(), { passive: true });
document.addEventListener('keydown', () => sounds().arm(), { passive: true });
let liveSession = null;
function stopSessionUpdates() { liveSession?.watch.stop(); liveSession = null; }
function clearClosedSession() {
  stopSessionUpdates(); ++loadSequence;
  state = null; actor = null; sessionId = null; roster = null;
  if (dialog.open) dialog.close();
  renderLobby('This session is closed or no longer available. Further decisions are blocked.');
}
function ensureSessionUpdates() {
  if (testRoom || solo || !sessionId || !state || !health?.sessionUpdates) { stopSessionUpdates(); return; }
  const scope = connectionScope();
  if (liveSession?.id === sessionId && liveSession.scope === scope) return;
  stopSessionUpdates();
  const id = sessionId;
  const current = () => liveSession?.id === id && liveSession.scope === scope && connectionScope() === scope;
  const watch = watchSession({
    url: `${backend}/api/sessions/${encodeURIComponent(id)}/updates`, revision: state.revision,
    token: () => firebaseClient.token(),
    changed: revision => current() ? refreshFromNotification(revision) : undefined,
    closed: () => { if (current()) clearClosedSession(); }
  });
  liveSession = { id, scope, watch };
}
const submittingForms = new Set();
let loadSequence = 0, pendingLoads = 0;
let backgroundRefresh = null, refreshDeferred = false;
const loadWaiters = new Set();
function refreshFromNotification(revision) {
  // A command response or clock poll may already have loaded this update.
  if (online && !refreshDeferred && state && state.revision === revision) return;
  return refreshInBackground();
}
function refreshInBackground() {
  if (solo || !sessionId) return Promise.resolve();
  const matches = job => job.id === sessionId && job.preview === preview && job.backend === backend && job.scope === connectionScope();
  if (backgroundRefresh && matches(backgroundRefresh)) { backgroundRefresh.again = true; return backgroundRefresh.task; }
  const job = {id:sessionId, preview, backend, scope:connectionScope(), again:true};
  backgroundRefresh = job;
  job.task = (async () => {
    // Let callers in the same event turn share this task before starting a read.
    await Promise.resolve();
    try {
      while (job.again && matches(job) && !solo) {
        if (pendingLoads) await new Promise(resolve => loadWaiters.add(resolve));
        if (!matches(job) || solo) break;
        job.again = false;
        await load(false);
      }
    } finally { if (backgroundRefresh === job) backgroundRefresh = null; }
  })();
  return job.task;
}
function needsBackgroundPoll() {
  if (solo || !state || busy || pendingLoads || document.hidden) return false;
  // Running views drive authoritative clock catch-up. A healthy subscription
  // already reports paused changes; offline and deferred drafts need a retry.
  const draftClosed = !submittingForms.size && !dialog.open && !document.activeElement?.closest('form');
  return state.status === 'running' || !online || (refreshDeferred && draftClosed) || liveSession?.id !== sessionId || !liveSession?.watch.healthy;
}
const isTeacher = () => actor?.role === 'instructor';
const company = () => state?.company;
const simDate = hour => { const date = new Date(Date.parse(state?.startDate || '2026-01-01T00:00:00Z') + hour * 3600000); return date.toLocaleString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hourCycle: 'h12' }).replace(/(\d)\s+(am|pm)/i, '$1$2'); };
function shiftIndicator() {
  const shift = Math.floor((state.hour % 24) / 8), c = company();
  const labels = ['Night · 12am–8am', 'Day · 8am–4pm', 'Evening · 4pm–12am'];
  const graphic = shift === 1 ? '<circle cx="12" cy="12" r="4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>' : shift === 0 ? '<path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z"/>' : '<path d="M3 17h18M5 14a7 7 0 0 1 14 0M12 2v3M3 5l2 2m16-2-2 2M5 21h14"/>';
  return `<div class="shift-indicator">${icon('time', graphic)}<span>${labels[shift]}</span></div>${c ? `<small class="shift-status ${c.shifts[shift] ? 'shift-on' : ''}">${c.shifts[shift] ? `Shift on · ${number(c.workers)} workers scheduled` : 'Shift off · workers not scheduled'}</small>` : ''}`;
}
const field = (name, label, value, type = 'number', extra = '') => `<label>${esc(label)}<input name="${esc(name)}" type="${type}" value="${esc(value)}" ${extra} required></label>`;
const check = (name, label, on, disabled = false) => `<label class="check"><input name="${esc(name)}" type="checkbox" ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}>${esc(label)}</label>`;
const select = (name, label, options, value) => `<label>${esc(label)}<select name="${esc(name)}">${options.map(([id, text]) => `<option value="${esc(id)}" ${id === value ? 'selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`;
const button = (action, text, id = '', cls = '', disabled = false) => `<button class="${cls}" data-action="${action}" data-id="${esc(id)}" ${disabled ? 'disabled' : ''}>${text}</button>`;
// Sorting is a view preference. Never reorder simulation arrays or submit a command.
const tableSorts = new Map();
const sortCell = (html, value) => ({ html, value });
const sortText = html => String(html ?? '').replace(/<small\b[\s\S]*$/i, '').replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|#39);/g, (_, entity) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[entity]).trim();
const cellSortValue = cell => cell && typeof cell === 'object' ? cell.value : typeof cell === 'number' ? cell : sortText(cell);
const cellHTML = cell => cell && typeof cell === 'object' ? cell.html : cell;
function compareTableValues(a, b, direction) {
  const missing = value => value == null || value === '' || value === '—' || (typeof value === 'number' && !Number.isFinite(value));
  if (missing(a) || missing(b)) return Number(missing(a)) - Number(missing(b));
  const compared = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'en', { numeric: true, sensitivity: 'base' });
  return direction === 'descending' ? -compared : compared;
}
function nextTableSort(current, column) {
  return current?.column !== column ? { column, direction: 'descending' } : current.direction === 'descending' ? { column, direction: 'ascending' } : null;
}
const tableSortHints = {
  'Order / market': 'order creation time', 'Latest order': 'order creation time',
  'Supplier / item': 'supplier name', 'Amount / capacity': 'stock on hand',
  'Quantity band': 'minimum quantity', 'Lead / payment': 'lead time',
  'Component / freight CO₂e': 'component carbon per unit', 'Available / lot': 'available stock',
  'Transport CO₂e': 'fixed carbon per shipment', '12am–8am / 8am–4pm / 4pm–12am': '00–08 tariff',
  'Switch fee / delay': 'switch fee', 'Simulation / real time': 'simulation time',
  'Postings': 'first listed account name', 'Delivery': 'delivery quantity',
  'Completion': 'actual completion time, or scheduled deposit maturity',
  'Funding / placement': 'actual funding or placement time'
};
function tableSortHelp(label, current, column) {
  const next = nextTableSort(current, column);
  return `${label}${tableSortHints[label] ? ` (sort by ${tableSortHints[label]})` : ''}. ${next ? `Click to sort ${next.direction === 'descending' ? 'decreasing' : 'increasing'}` : 'Click to restore original order'}.`;
}
function tableKey(headers, id = '') {
  return JSON.stringify([backend, state?.id || sessionId, actor?.id, preview || '', id || headers]);
}
function tableCell(content, label, attributes = '') {
  return `<td${attributes}><span class="table-cell-label" aria-hidden="true">${esc(label)}</span><div class="table-cell-value">${content}</div></td>`;
}
function table(headers, rows, empty = 'Nothing here yet.', id = '') {
  if (!rows.length) return `<p class="empty">${empty}</p>`;
  const key = tableKey(headers, id), current = tableSorts.get(key);
  const ordered = rows.map((cells, index) => ({ cells, index }));
  if (current) ordered.sort((a, b) => compareTableValues(cellSortValue(a.cells[current.column]), cellSortValue(b.cells[current.column]), current.direction) || a.index - b.index);
  return `<div class="table-wrap" data-view-key="${esc('table:' + (id || JSON.stringify(headers)))}"><table data-sort-table="${esc(key)}" class="responsive-table" role="table"><thead><tr>${headers.map((h, column) => {
    if (!h) return '<th scope="col"></th>';
    const label = sortText(h), active = current?.column === column;
    return `<th scope="col" class="sortable-heading"${active ? ` aria-sort="${current.direction}"` : ''}><button type="button" class="table-sort" data-view-key="sort-header:${column}" data-table-sort="${column}" data-sort-label="${esc(label)}" title="${esc(tableSortHelp(label, current, column))}" aria-label="${esc(tableSortHelp(label, current, column))}"><span>${h}</span><span class="table-sort-icon" aria-hidden="true">${active ? current.direction === 'descending' ? '▼' : '▲' : ''}</span></button></th>`;
  }).join('')}</tr></thead><tbody>${ordered.map(({ cells, index }) => `<tr data-sort-original="${index}">${cells.map((cell, column) => tableCell(cellHTML(cell), sortText(headers[column] || ''), ` data-sort-value="${esc(JSON.stringify(cellSortValue(cell) ?? null))}"`)).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function sortTable(button) {
  const element = button.closest('table'), key = element.dataset.sortTable;
  const current = nextTableSort(tableSorts.get(key), Number(button.dataset.tableSort));
  if (current) tableSorts.set(key, current); else tableSorts.delete(key);
  if (element.closest?.('[data-operational-report]')) { render(); return; }
  const body = element.tBodies[0], rows = Array.from(body.rows);
  rows.sort((a, b) => (current ? compareTableValues(JSON.parse(a.cells[current.column].dataset.sortValue), JSON.parse(b.cells[current.column].dataset.sortValue), current.direction) : 0) || Number(a.dataset.sortOriginal) - Number(b.dataset.sortOriginal));
  body.append(...rows);
  element.querySelectorAll('[data-table-sort]').forEach(control => {
    const column = Number(control.dataset.tableSort), active = current?.column === column, heading = control.closest('th');
    if (active) heading.setAttribute('aria-sort', current.direction); else heading.removeAttribute('aria-sort');
    control.querySelector('.table-sort-icon').textContent = active ? current.direction === 'descending' ? '▼' : '▲' : '';
    const help = tableSortHelp(control.dataset.sortLabel, current, column);
    control.title = help; control.setAttribute('aria-label', help);
  });
}
const panel = (title, subtitle, body, action = '') => `<section class="panel" data-view-key="${esc('panel:' + title)}">${title || subtitle || action ? `<div class="panel-head"><div>${title ? `<h2>${title}</h2>` : ''}${subtitle ? `<p>${subtitle}</p>` : ''}</div>${action}</div>` : ''}${body}</section>`;
const metric = (label, value, hint, name) => `<article class="metric"><div class="metric-label">${label}${icon(name)}</div><div class="metric-value">${value}</div><small>${hint}</small></article>`;
const permitted = feature => !isTeacher() && !['archived','completed'].includes(state.status) && state.features[feature]?.allowed;
function toast(message) { const el = document.querySelector('#toast'); el.textContent = message; clearTimeout(toast.timeout); toast.timeout = setTimeout(() => { el.textContent = ''; }, 9000); }
function reportFormError(form, error) {
  const target = form.querySelector('.error');
  if (error.status === 400 && form.querySelector('#purchase-context') && /^Supplier has only /.test(error.message)) {
    error = new Error('Order declined. Check the updated supplier stock before trying again.');
  }
  if (form.isConnected && target) { target.textContent = error.message; target.tabIndex = -1; target.focus(); }
  else toast(error.message);
}
async function api(path, body) {
  if (testRoom) {
    const url = new URL(path, 'https://test.invalid');
    if (url.pathname === '/sessions/' + sessionId) return testRoom.call('view',{preview:url.searchParams.get('company')});
    if (url.pathname === '/sessions/' + sessionId + '/command') return testRoom.call('command',body);
    throw new Error('This action is unavailable in a temporary test round.');
  }
  const scope = connectionScope(), requestSequence = loadSequence;
  if (firebaseClient?.user && health?.auth === 'firebase' && path !== '/health') token = await firebaseClient.token();
  let response;
  try { response = await fetch(`${backend}/api${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token && path !== '/health' ? { Authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(path.startsWith('/opponents/') ? 45000 : 15000) }); }
  catch {
    if (scope === connectionScope() && requestSequence === loadSequence) { online = false; updateConnectionNotice(); }
    throw new Error('Connection interrupted. We could not confirm a response from the classroom. Check your connection and try again. If you submitted a decision, retry that same decision to confirm its outcome safely.');
  }
  const result = await response.json().catch(() => { throw Object.assign(new Error('The classroom service returned HTTP ' + response.status + '. Please retry.'), { status: response.status }); }); if (!response.ok) throw Object.assign(new Error(result.error || 'Request failed'), { status: response.status }); return result;
}
async function connectBackend(input) {
  const url = new URL(input);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash || (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))) throw new Error('Use an HTTPS server origin, or HTTP on localhost, without credentials, a path, or query parameters.');
  const previous = backend; backend = url.origin;
  try {
    const result = await api('/health');
    if (result.ok !== true || (result.auth === 'firebase' && result.projectId !== firebaseConfig.projectId)) throw new Error('This is not a compatible Sustainable Supply Chain Management server.');
    health = result; localStorage.setItem('studio-backend', backend); token = ''; sessionStorage.removeItem('studio-token');
  } catch (e) { backend = previous; throw e; }
  if (firebaseClient?.user && health.auth === 'firebase') await enterFirebase(); else renderWelcome();
}
async function load(force = true, afterCommand = false) {
  if (solo) { ({ state, actor } = solo.view(preview)); if (force) render(); return; }
  if (!sessionId) return;
  if (!force && !afterCommand && busy) { refreshDeferred = true; return; }
  const loadingSession = sessionId, loadingPreview = preview, loadingScope = connectionScope(), sequence = ++loadSequence;
  const current = () => sessionId === loadingSession && preview === loadingPreview && sequence === loadSequence && connectionScope() === loadingScope && !solo;
  pendingLoads++;
  try {
    const data = await api(`/sessions/${sessionId}${preview ? `?company=${encodeURIComponent(preview)}` : ''}`);
    if (!current()) return;
    observeMessageSounds(data);
    const changed = !state || data.state.revision !== state.revision || !online;
    const completedNow = data.state.status === 'completed' && state?.status !== 'completed';
    // Preserve reviewed drafts during play, but completion must retire decision forms.
    // Keep a pressed action button attached until the click is delivered.
    const pressingAction = root.querySelector?.('[data-action]:active');
    if (!force && !afterCommand && !completedNow && (pressingAction || busy || submittingForms.size || dialog.open || expandedWorkspaceMenu || activePaneResize || draggingPanel || document.activeElement?.closest('form'))) { refreshDeferred = changed; online = true; updateConnectionNotice(); return; }
    state = data.state; actor = data.actor; testAccessClosed = false; refreshDeferred = false; online = true; updateConnectionNotice(); ensureSessionUpdates();
    if (completedNow && dialog.open) dialog.close();
    if (dialog.open) dialog.querySelector?.('form')?.refreshContext?.();
    if ((force || changed) && !dialog.open && (completedNow || (!expandedWorkspaceMenu && !activePaneResize && !draggingPanel)) && (force || completedNow || (!submittingForms.size && !document.activeElement?.closest('form')))) render();
  } catch (e) {
    if (!current()) return;
    if (testRoom && e.status === 410) { endTestView(); return; }
    if (testRoom && e.status === 403) { showTestAccessClosed(); return; }
    if (!testRoom && [403, 404].includes(e.status)) { clearClosedSession(); return; }
    online = false; updateConnectionNotice(); if (force) throw e;
  } finally { pendingLoads--; if (!pendingLoads) { for (const resolve of loadWaiters) resolve(); loadWaiters.clear(); } }
}
function showPendingDecision(form) {
  if (busy || solo || testRoom || !actor || !sessionId || document.querySelector('#pending-decision')) return;
  if (!sessionStorage.getItem(`studio-pending:${backend}:${actor.id}:${sessionId}`)) return;
  const notice = '<div id="pending-decision" class="advice warning" role="status"><strong>Decision awaiting confirmation</strong> ' +
    'The response was interrupted. Retry to confirm or submit the original decision once. ' +
    '<button type="button" class="small" data-action="retry-decision">Retry pending decision</button></div>';
  // Keep the focused form and its current draft intact after a lost response.
  if (form?.isConnected) form.querySelector('.error')?.insertAdjacentHTML?.('beforebegin', notice);
  else root.querySelector?.('#content')?.insertAdjacentHTML?.('afterbegin', notice);
}
// Native Escape dismisses a dialog without going through the Cancel action.
dialog.addEventListener?.('close', () => showPendingDecision());
function clearPendingDecision(storageKey) {
  sessionStorage.removeItem(storageKey);
  // Resolving an old request may leave the view revision unchanged. Remove
  // only its notice, without replacing another draft, dialog, or workspace.
  if (storageKey === `studio-pending:${backend}:${actor?.id}:${sessionId}`) document.querySelector('#pending-decision')?.remove?.();
}
async function command(cmd) {
  if (busy) throw new Error('Another decision is still being submitted. Please wait and try again.'); busy = true;
  const storageKey = `studio-pending:${backend}:${actor.id}:${sessionId}`;
  let request, interrupted = false, retrying = false;
  try {
    if (testRoom) {
      if (testPending && JSON.stringify(testPending.command) !== JSON.stringify(cmd)) throw new Error('Retry the previous test decision before submitting another.');
      testPending ||= {key:crypto.randomUUID(),revision:state.revision,...(state.course?.teamVersion && {teamVersion:state.course.teamVersion}),command:cmd};
      try { const response = await testRoom.call('command',testPending); testPending = null; toast(response.message); await load(false,true); return true; }
      catch(e) { if(e.status >= 400 && e.status < 500 && ![408,429].includes(e.status)) testPending = null; if([403,409,410].includes(e.status) || (e.status === 400 && cmd.type === 'purchase')) await load(false,true); throw e; }
    }
    if (!solo) {
      request = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
      retrying = !!request;
      if (request && JSON.stringify(request.command) !== JSON.stringify(cmd)) throw new Error('An earlier decision has an unknown response. Retry that same decision before starting another.');
      request ||= { key: crypto.randomUUID(), revision: state.revision, ...(state.course?.teamVersion && {teamVersion:state.course.teamVersion}), command: cmd };
      sessionStorage.setItem(storageKey, JSON.stringify(request));
    }
    const response = solo ? solo.command(cmd) : await api(`/sessions/${sessionId}/command`, request);
    clearPendingDecision(storageKey);
    toast(response.message); await load(false, true); return true;
  } catch (e) {
    // A retry may refer to an already committed decision whose response was
    // lost. An auth/access/not-found rejection cannot disprove that commit.
    // A first-attempt rejection is definitive and must not block new decisions.
    const uncertainRetry = retrying && [401, 403, 404].includes(e.status);
    if (e.status >= 400 && e.status < 500 && ![408, 429].includes(e.status) && !uncertainRetry) clearPendingDecision(storageKey);
    // A competing firm can exhaust stock without changing this team's
    // version. Refresh the quote after a rejected purchase as well as a conflict.
    if (e.status === 409 || (e.status === 400 && cmd.type === 'purchase')) await load(false, true);
    interrupted = request && sessionStorage.getItem(storageKey) && !dialog.open && !submittingForms.size;
    throw e;
  } finally { busy = false; if (interrupted) render(); }
}
async function signIn(result) {
  token = result.token; user = result.user; sessionStorage.setItem('studio-token', token); await enter();
}
function sessionLink(id) { const url = new URL(location.href); url.searchParams.delete('session'); if (id) url.searchParams.set('session', id); url.hash = ''; return url.href; }
function selectSession(id) { sounds().reset(); history.replaceState(null, '', sessionLink(id)); sessionId = id || null; }
// Only navigation preferences are kept, scoped to this tab, account and classroom.
// Simulation data and authorization always come from the server after refresh.
function workspaceViewKey() {
  if (solo || !user?.id || !sessionId) return null;
  if (!testRoom && user.role === 'instructor') return 'studio-view:' + JSON.stringify([backend, user.id, sessionId]);
  return 'studio-workspace:' + JSON.stringify([testRoom ? 'test' : backend, user.role, user.id, sessionId]);
}
function restoreWorkspaceView() {
  panelLayouts.clear();
  const key = workspaceViewKey();
  if (!key) return;
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (!saved || saved.version !== 1) return;
    if ((Object.hasOwn(pages, saved.page) && (!['admin','debrief'].includes(saved.page) || user.role === 'instructor')) ||
        (saved.page === 'workspace' && user.role === 'student')) page = saved.page;
    if (Array.isArray(saved.openPanels)) {
      openPanels.clear();
      for (const id of saved.openPanels) if (Object.hasOwn(studentPanels, id)) openPanels.add(id);
    }
    selectedPanel = openPanels.has(saved.selectedPanel) ? saved.selectedPanel : null;
    for (const [id, layout] of Object.entries(saved.panelLayouts || {})) {
      if (!Object.hasOwn(studentPanels, id) || !layout || typeof layout !== 'object') continue;
      const size = {};
      if (Number.isFinite(layout.width) && layout.width >= 1 && layout.width <= 10000) size.width = layout.width;
      if (Number.isFinite(layout.height) && layout.height >= 180 && layout.height <= 1600) size.height = layout.height;
      if (layout.full === true) size.full = true;
      if (layout.half === true) size.half = true;
      if (layout.rowStart === true) size.rowStart = true;
      panelLayouts.set(id, size);
    }
    if (Array.isArray(saved.inventoryCategories)) {
      inventoryCategories.clear();
      for (const id of saved.inventoryCategories) if (['finished', 'component'].includes(id)) inventoryCategories.add(id);
    }
    if (user.role === 'instructor' && typeof saved.preview === 'string' && /^[A-Za-z0-9-]{1,100}$/.test(saved.preview)) preview = saved.preview;
    if (user.role === 'instructor' && typeof saved.discussionPhase === 'string') discussionPhase = saved.discussionPhase;
    if (typeof saved.channel === 'string') channel = saved.channel;
    if (Object.hasOwn(reportTypes, saved.report)) report = saved.report;
    if ([7, 30, 180].includes(saved.reportRange)) reportRange = saved.reportRange;
    if (Array.isArray(saved.selectedCompanies)) selectedCompanies = new Set(saved.selectedCompanies.filter(id => typeof id === 'string'));
  } catch { /* A blocked or malformed storage entry must not prevent sign-in. */ }
}
function rememberWorkspaceView() {
  const key = workspaceViewKey();
  if (!key) return;
  try {
    sessionStorage.setItem(key, JSON.stringify({ version: 1, page, preview: preview || null,
      channel, report, reportRange, discussionPhase, selectedCompanies: [...selectedCompanies],
      openPanels: [...openPanels], selectedPanel, panelLayouts: Object.fromEntries(panelLayouts), inventoryCategories: [...inventoryCategories] }));
  } catch { /* Navigation still works when browser storage is unavailable. */ }
}
function renderWorkspaceUnavailable() {
  root.innerHTML = `<main class="welcome entry" id="content"><header class="welcome-nav">${brand}</header><section class="panel" role="alert"><h1>Workspace temporarily unavailable</h1><p>We could not restore your workspace. Your sign-in has been kept. Check your connection and try again.</p>${button('retry-start', 'Try again', '', 'primary')}</section></main>`;
}
async function enter() {
  sessionId = null; state = null; actor = null; root.innerHTML = '<main class="welcome"><p role="status">Loading your classroom…</p></main>';
  let me;
  try { me = await api('/me'); }
  catch (error) { renderWorkspaceUnavailable(); throw error; }
  user = me.user; sessions = me.sessions; aiSettings = me.aiSettings || {defaultProvider:'',models:{}};
  const requested = new URL(location.href).searchParams.get('session')?.trim().toLowerCase();
  state = null; actor = null; preview = undefined; roster = null;
  if (!requested) { sessionId = null; if (user.role === 'instructor') { page = 'sessions'; renderAdminHome(); } else renderLobby(); return; }
  if (!/^[A-Za-z0-9-]{1,100}$/.test(requested)) { renderLobby('Enter a valid session ID.', requested); return; }
  selectSession(requested);
  if (user.role !== 'instructor') {
    try { const entry = await api('/enter', { sessionId: requested }); if (entry.requiresCompanyCode) { renderLobby('', requested, true); return; } }
    catch (error) { sessionId = null; renderLobby(error.message, requested); return; }
  }
  try {
    page = user.role === 'instructor' ? 'admin' : 'overview';
    discussionPhase = undefined; channel = 'all'; selectedPanel = null; report = 'profit'; reportRange = 30; selectedCompanies.clear();
    openPanels.clear(); purchaseItem = tariffShift = shiftDraft = heldMessage = undefined; showOrderHistory = reachableOnly = false; shipmentFilter = 'all'; routeExample = 10; inventoryCategories.clear(); inventoryCategories.add('finished'); inventoryCategories.add('component');
    restoreWorkspaceView();
    await load();
  }
  catch (error) { sessionId = null; state = null; renderLobby(error.message, requested); }
}
function renderLocalWelcome() {
  const currentYear = new Date().getFullYear();
  const footerYear = currentYear > 2026 ? '2026–' + currentYear : '2026';
  root.innerHTML = `<main class="welcome studio-landing" id="content"><header class="welcome-nav">${brand}</header><div class="welcome-layout"><section class="studio-intro" aria-labelledby="studio-title"><p class="kicker">Supply chain simulation</p><h1 id="studio-title">Good business.<br><span>A better footprint.</span></h1><p class="lead">Run a company. Balance profit, delivery promises and carbon emissions.</p>${landscape()}</section><section class="panel studio-access"><p class="eyebrow">Classroom workspace</p><h2>${health ? 'Join your simulation' : 'Connect your classroom'}</h2>${health?.demo ? `<p class="form-note">Local demonstration · independent roles, one shared simulation.</p><div class="demo-choices">${button('demo', 'Open instructor workspace', 'demo-instructor', 'primary')}${[1, 2, 3].map(i => button('demo', `Student · ${['Helio', 'Northstar', 'Verdant'][i - 1]}`, `demo-student-${i}`)).join('')}</div><hr>` : ''}${health ? `<form id="login-form">${field('username', 'Username', '', 'text', 'autocomplete="username"')}${field('password', 'Password', '', 'password', 'autocomplete="current-password"')}${button('submit', 'Sign in', '', 'primary')}<div class="error" role="alert"></div></form><details><summary>New student? Join with a company code</summary><form id="register-form">${field('name', 'Display name', '', 'text', 'maxlength="80"')}${field('username', 'Username', '', 'text', 'autocomplete="username"')}${field('password', 'Password (at least 10 characters)', '', 'password', 'minlength="10" autocomplete="new-password"')}${field('code', 'Company join code', '', 'text')}${button('submit', 'Create student account', '', 'primary')}<div class="error" role="alert"></div></form></details>` : `<p class="muted">To play with a class, connect the address of a running Sustainable Supply Chain Management server.</p><p class="form-note">For local shared play, run <code>npm run demo</code> in the project and open <a href="http://127.0.0.1:3000">the local workspace</a>.</p>`}<details ${health ? '' : 'open'}><summary>Server connection</summary><form id="backend-form">${field('backend', 'Server URL', backend || location.origin, 'url', 'placeholder="https://your-classroom.example"')}${button('submit', 'Connect server')}<div class="error" role="alert"></div></form></details></section></div><footer class="welcome-foot"><span><a href="https://www.stouras.com/">Konstantinos Stouras</a> · ${footerYear}</span></footer></main>`;
}
function firebaseForm() {
  return `<h2>Sign in</h2>
    <p class="studio-access-note">For students and instructors</p>
    <form id="firebase-login-form">
      ${field('email', 'Email', '', 'email', 'autocomplete="username"')}
      ${field('password', 'Password', '', 'password', 'autocomplete="current-password"')}
      ${button('submit', 'Sign in', '', 'primary studio-signin')}
      <div class="error" role="alert"></div>
    </form>
    <div class="studio-divider">or</div>
    ${button('google-signin', '<img src="google-g.png" width="18" height="18" alt="">Continue with Google', '', 'studio-google')}
    <div class="studio-account-options">
      <details><summary>Create an account</summary>
        <form id="firebase-register-form">
          ${field('name', 'Display name', '', 'text', 'maxlength="80" autocomplete="name"')}
          ${field('email', 'Email', '', 'email', 'autocomplete="username"')}
          ${field('password', 'Password (10 characters minimum)', '', 'password', 'minlength="10" autocomplete="new-password"')}
          ${button('submit', 'Create account', '', 'primary studio-signin')}
          <div class="error" role="alert"></div>
        </form>
      </details>
      ${button('reset-password', 'Forgot your password?', '', 'studio-reset')}
    </div>`;
}
function renderWelcome() {
  sounds().reset();
  stopSessionUpdates();
  renderLocalWelcome();
  if (!health || health.auth === 'firebase') {
    const panel = root.querySelector('.welcome-layout > .panel');
    panel.innerHTML = firebaseForm();
  }
}
async function getFirebase() {
  if (!firebaseClient) firebaseClient = (await import('./src/firebase-client.mjs?v=ee9f1aebd078')).firebase;
  return firebaseClient;
}
async function enterFirebase() {
  const auth = await getFirebase(); token = await auth.token();
  if (!auth.user) return renderWelcome();
  if (!auth.user.emailVerified) {
    root.innerHTML = `<main class="welcome entry" id="content"><header class="welcome-nav">${brand}</header><h1>Check your inbox.</h1><p>Verify your email to join your classroom. Then return here and continue.</p><div class="toolbar">${button('firebase-refresh', 'I’ve verified my email', '', 'primary')}${button('firebase-verify', 'Resend verification')}${button('logout', 'Sign out')}</div><p class="form-note">Google sign-in verifies supported accounts automatically.</p></main>`;
    return;
  }
  if (health?.auth === 'firebase') return enter();
  user = { name: auth.user.displayName || 'Student', role: 'student' };
  root.innerHTML = `<main class="welcome entry" id="content"><header class="welcome-nav">${brand}</header><h1>Welcome, ${esc(user.name.split(' ')[0])}.</h1><p>You are signed in securely with Firebase. Your classroom server connects you to your instructor’s shared session.</p><section class="panel"><h2>Connect your classroom</h2><form id="backend-form">${field('backend', 'Classroom server URL', backend || 'http://127.0.0.1:3000', 'url')}${button('submit', 'Connect server', '', 'primary')}<div class="error" role="alert"></div></form></section><div class="toolbar">${button('logout', 'Sign out')}</div></main>`;
  if (localStorage.getItem('studio-backend')) root.querySelector('main').insertAdjacentHTML('beforeend', button('forget-server', 'Reset server connection', '', 'small'));
}
async function lifecycleRequest(id, type) {
  const storageKey = 'studio-lifecycle:' + backend + ':' + user.id + ':' + id + ':' + type;
  let request = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
  if (!request) { const current = await api('/sessions/' + encodeURIComponent(id)); request = {key:crypto.randomUUID(),revision:current.state.revision,command:{type}}; sessionStorage.setItem(storageKey,JSON.stringify(request)); }
  try { const response = await api('/sessions/' + encodeURIComponent(id) + '/command', request); sessionStorage.removeItem(storageKey); return response; }
  catch(e) { if(e.status >= 400 && e.status < 500 && ![408,429].includes(e.status)) sessionStorage.removeItem(storageKey); throw e; }
}
function testTabUrl(key) {
  const url = new URL(location.href); url.search = '';
  url.hash = new URLSearchParams({test: testRoom.credentials.roomId, key}).toString(); return url.href;
}
function endTestView() {
  ++loadSequence; // An in-flight view must never restore a discarded classroom.
  state = null; actor = null; sessionId = null; testPending = null; roster = null; testAccessClosed = false;
  if (dialog.open) dialog.close();
  testRoom?.close();
  root.innerHTML = '<main class="welcome"><h1>Test round ended</h1><p>This test session is deleted or unavailable in this browser profile.</p>' + button('test-leave','Return to classroom') + '</main>';
}
async function enterTest(client) {
  stopSessionUpdates();
  let view;
  try { view = await client.call('view'); } catch (error) { client.close(); throw error; }
  testRoom = client; solo = null; testAccessClosed = false;
  state = view.state; actor = view.actor; user = actor; sessionId = state.id; preview = undefined;
  sessions = []; page = actor.role === 'instructor' ? 'admin' : 'overview';
  discussionPhase = undefined; channel = 'all'; selectedPanel = null; report = 'profit'; reportRange = 30; selectedCompanies.clear();
  openPanels.clear(); purchaseItem = tariffShift = shiftDraft = heldMessage = undefined; showOrderHistory = reachableOnly = false; shipmentFilter = 'all'; routeExample = 10; inventoryCategories.clear(); inventoryCategories.add('finished'); inventoryCategories.add('component');
  restoreWorkspaceView();
  // Fetch an authorized test instructor preview before the first render.
  if (preview) state = (await client.call('view', { preview })).state;
  observeMessageSounds({state, actor});
  history.replaceState(null, '', testTabUrl(client.credentials.key));
  render();
  client.subscribe(event => {
    if (testRoom !== client || !sessionId) return;
    if (event === 'ended') endTestView();
    else if (event === 'changed') void refreshInBackground();
    else if (event === 'save-error') { toast('Test progress could not be saved. The clock has paused. Free browser storage before continuing.'); void refreshInBackground(); }
  });
  // Cover changes between the initial view and registering the listener.
  await load(false);
}
function leaveTest() {
  testRoom?.close(); const url = new URL(location.href); url.hash = ''; url.search = ''; location.replace(url.href);
}
async function testStudents() {
  const people = await testRoom.call('roster');
  modal('Test students', '<p>Each link opens a separate simulated student in this browser profile. No registration or sign-in is needed. Students in the same company share its decisions and results.</p>' + table(['Student', 'Company', ''], people.filter(p => p.role === 'student').map(p => [esc(p.name), esc(state.companies.find(c => c.id === p.companyId)?.name), `<a class="button" href="${esc(testTabUrl(p.key))}" target="_blank" rel="noopener">Open student tab ↗</a>`])));
}
function testOwner() { return JSON.stringify([backend, firebaseClient?.user?.uid || user.id]); }
async function savedTests(source) {
  const client = (await import('./src/test-client.mjs?v=ee9f1aebd078')).testClient();
  let saved;
  try { saved = await client.call('list',{owner:testOwner(),source}); } finally { client.close(); }
  modal('Saved test sessions', '<p>Saved on this device in this browser profile. Clearing site data removes these tests. Each session retains its students, decisions and results. Open a session to resume or delete it.</p>' + (saved.length ? table(['Session','Hour','Students',''],saved.map(s => {
    const url = new URL(location.href); url.search = ''; url.hash = new URLSearchParams({test:s.roomId,key:s.key}).toString();
    return [esc(s.name),number(s.hour),s.students,'<a class="button" href="'+esc(url.href)+'">Resume test</a>'];
  })) : '<p>No saved test sessions yet.</p>') + (source ? button('new-test','Create another test session',source) : ''));
}
async function startTestSetup(id) {
  if (!health?.testClassroom) throw new Error('Refresh after the classroom server update to start multi-tab test rounds.');
  if (!globalThis.SharedWorker) throw new Error('This browser does not support shared test tabs. Use a current desktop browser.');
  const template = await api('/sessions/' + encodeURIComponent(id) + '/test-template');
  modal('Set up a test round', '<p>Choose 1–12 companies, then assign simulated students to each. The session, students and decisions are saved in this browser profile until you delete the test session. Return using Saved test sessions. Reopened sessions pause the clock; nothing is saved to Firebase.</p>' + field('companyCount', 'Number of competing companies', template.companyNames.length, 'number', 'min="1" max="12"'), async f => {
    const count = value(f,'companyCount'); if (!Number.isInteger(count) || count < 1 || count > 12) throw new Error('Choose 1–12 companies.');
    // The first modal closes before its next form is opened.
    setTimeout(() => modal('Assign test students', '<p>Each student belongs to exactly one company. Choose 1–20 students per company (60 total maximum).</p>' + Array.from({length:count}, (_,i) => `<div class="form-grid">${field('company-'+i,'Company '+(i+1),template.companyNames[i] || 'Company '+(i+1),'text','maxlength="60"')}${field('students-'+i,'Test students', i === 0 ? 2 : 1,'number','min="1" max="20"')}</div>`).join(''), async f => {
      const groups = Array.from({length:count},(_,i) => ({name:f.get('company-'+i),students:value(f,'students-'+i)}));
      const client = (await import('./src/test-client.mjs?v=ee9f1aebd078')).testClient();
      try { await navigator.storage?.persist?.().catch(() => false); await client.create(template,groups,{owner:testOwner(),source:id}); await enterTest(client); } catch(e) {client.close();throw e;}
    }, 'Start test round'), 0);
  }, 'Choose students');
}

function accountControls(person = user || actor) {
  const name = person.name?.trim() || 'Your account';
  const words = name.split(/\s+/);
  const initials = (words[0][0] + (words.length > 1 ? words.at(-1)[0] : '')).toUpperCase();
  const role = person.role === 'instructor' ? 'Instructor' : 'Student';
  const actions = testRoom
    ? (person.role === 'instructor' ? button('test-students', 'Test students') : '')
    : `${button('profile', 'My profile & statistics')}${button('sessions', 'My sessions')}${person.role === 'instructor' ? button('create', 'Create a session', '', '', !!solo) : button('join', 'Join a company', '', '', !!solo)}${person.role === 'instructor' && state ? button('nav', 'Session settings', 'admin') + button('roster', 'Student directory', '', '', !!solo) : ''}`;
  return `<div class="account-controls"><span data-theme-slot></span><details class="account-menu" data-view-key="account-menu"><summary aria-label="Account options for ${esc(name)}"><span class="avatar" aria-hidden="true">${esc(initials)}</span><span class="account-name">${esc(name)}</span><svg class="account-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></summary><div class="account-dropdown"><div class="account-heading"><strong>${esc(name)}</strong><small>${testRoom ? 'Practice · ' : ''}${role}</small></div><div class="account-links">${actions}</div><div class="account-footer">${testRoom ? button('test-leave', 'Leave test', '', 'danger') : button('logout', 'Log out', '', 'danger')}</div></div></details></div>`;
}
const sessionCities = ["athens", "berlin", "cairo", "dubai", "lima", "lisbon", "london", "madrid", "miami", "oslo", "paris", "rome", "seoul", "sydney", "tokyo"];
const optionalCostField = (name, label, min, placeholder) => `<label>${esc(label)}<input name="${name}" type="number" min="${min}" max="10000" step="0.01" placeholder="${placeholder}"></label>`;
const priceFields = [['local', 'Regional starting price (€)'], ['export', 'International starting price (€)']];
const inventoryCostFields = [['cell'], ['frame'], ['controller'], ['panel']];
function pricingInventoryFields(productId = 'earbuds') {
  const opening = catalog(productId);
  const costs = Object.fromEntries(opening.suppliers.filter(s => s.id.endsWith('-circular')).map(s => [s.item, s.price]));
  const keys = Object.keys(costs);
  costs.panel = productId === 'earbuds' ? 13000 : keys.reduce((total, key, i) => total + costs[key] * products[productId].components[i].quantity, 0);

  return `<div class="form-grid">${priceFields.map(([id, label]) => optionalCostField('price-' + id, label, 50, opening.markets.find(m => m.id === id).referencePrice / 100)).join('')}${select('inventoryStatement', 'Inventory statement format', [['cogs', 'Cost of goods sold'], ['inventory-change', 'Purchases and change in inventory']], 'cogs')}</div><div class="form-grid">${inventoryCostFields.map(([id]) => optionalCostField('cost-' + id, 'Opening unit cost (€) · ' + itemName({productId}, id), 0, costs[id] / 100)).join('')}</div><p class="form-note">Blank amounts keep the simulation defaults. Opening costs value starting stock only. Both statement formats use the same weighted-average ledger and report the same profit.</p>`;
}
function costOverrides(form, prefix, fields) {
  return Object.fromEntries(fields.map(([id]) => [id, form.get(prefix + id)]).filter(([, raw]) => raw != null && raw !== '').map(([id, raw]) => [id, Math.round(Number(raw) * 100)]));
}
let aiSettings = {defaultProvider:'',models:{}};
const providers = [['','Built-in practice opponent'],['openai','OpenAI'],['anthropic','Anthropic'],['google','Google Gemini'],['mistral','Mistral AI'],['xai','xAI'],['deepseek','DeepSeek'],['cohere','Cohere'],['moonshot','Moonshot AI'],['alibaba','Alibaba Cloud Qwen (US)'],['openrouter','OpenRouter · additional labs']];
function providerFields(account = false) {
  const provider = aiSettings.defaultProvider || (account ? 'openai' : '');
  const model = aiSettings.models[provider];
  const label = model && modelLabel(provider,model);
  return select('provider','AI provider',account ? providers.slice(1) : providers,provider) +
    '<div data-provider-settings '+(provider?'':'hidden')+'><label>Provider API key<input name="providerKey" type="password" autocomplete="off" placeholder="'+(model?'Saved for your account':'Enter API key')+'"></label><button type="button" data-load-models>Load available models</button><label>Text-generation model<select name="providerModel">'+(label?'<option value="'+esc(model)+'">'+esc(label)+'</option>':'')+'</select></label><p data-model-status role="status"></p></div>';
}
function aiSettingsPanel() {
  if (health?.auth !== 'firebase') return '';
  return '<details class="panel"><summary>Account AI settings</summary><form id="ai-settings-form"><p>Save one key per provider. Saving a provider and model makes them the default for your new sessions.</p>'+providerFields(true)+button('submit','Save as default','','primary')+'<button type="button" data-remove-provider>Remove selected saved key</button><div class="error" role="alert"></div></form></details>';
}
function phaseFields() {
  const modes = [['team','Independent team vs AI'],['class','Class competition with shared clock']];

  return '<fieldset><legend>Play mode</legend><p>Teams control independent play. You run the shared class clock.</p>' +
    defaultPhases.map(p => '<div class="form-grid">' + check('include-'+p.id,phaseNames[p.id],true) + select('mode-'+p.id,phaseNames[p.id]+' play mode',modes,p.mode) + '</div>').join('') +
    field('trainingHours','Training allowance (simulation hours)',48,'number','min="1" max="720"') +
    check('benchmark','Add a shared benchmark for non-training phases',false) +
    '<details><summary>Practice opponent model</summary><p>The built-in opponent acts every 8–16 simulation hours. A provider model can design the team profiles at setup. During play, each rival uses its assigned policy. Your key is used only for these setup requests.</p>' +
    providerFields() + '</details></fieldset>';
}
function updateAllocation(form) {
  const output = form?.querySelector('[data-phase-allocation]');
  if (!output) return;
  const count = defaultPhases.filter(p => p.id !== 'training' && form.elements['include-'+p.id]?.checked).length;
  const total = Number(form.elements.days.value) * 24;
  const lo = Math.floor(total/count), hi = Math.ceil(total/count);
  if (!form.elements.days.validity.valid) { output.textContent = 'Enter 1 to 180 simulation days.'; return; }
  const training = form.elements['include-training'].checked ? form.elements.trainingHours.value + ' hours of training' : '';
  const play = count ? count + (count === 1 ? ' phase of ' : ' phases of ') + lo + (hi !== lo ? '–' + hi : '') +
    (count === 1 ? ' hours' : ' hours each') + ' (about ' + Math.round(hi * 40 / 60) + ' minutes per phase at default speed)' : '';
  output.textContent = [training, play].filter(Boolean).join(', then ') || 'Choose at least one phase below.';
}
document.addEventListener('input', e => {
  const form = e.target.form;
  if (!form?.querySelector('[data-provider-settings]')) return;
  updateAllocation(form);
  if (e.target.name === 'provider') {
    const summary = form.querySelector('.setup-choices > summary');
    if (summary) summary.textContent = 'Phases & opponents' + (e.target.value ? ' · AI provider selected' : '');
  }
  if (e.target.name === 'provider' || e.target.name === 'providerKey') {
    form.querySelector('[data-provider-settings]').hidden = !form.elements.provider.value;
    if (e.target.name === 'provider') form.elements.providerKey.value = '';
    const saved = aiSettings.models[form.elements.provider.value];
    form.elements.providerKey.placeholder = saved ? 'Saved for your account' : 'Enter API key';
    form.elements.providerModel.replaceChildren(...(saved && modelLabel(form.elements.provider.value,saved) ? [new Option(modelLabel(form.elements.provider.value,saved),saved)] : []));
    form.querySelector('[data-model-status]').textContent = '';
  }
});
async function loadProviderModels(e) {
  const remove = e.target.closest('[data-remove-provider]');
  if (remove) {
    const provider=remove.form.elements.provider.value;
    if (!aiSettings.models[provider] || !confirm('Remove this provider key from your account?')) return;
    try { aiSettings=await api('/opponents/settings',{provider,remove:true});renderAdminHome();toast('Saved key removed.'); } catch(error){reportFormError(remove.form,error);}
    return;
  }
  const button = e.target.closest('[data-load-models]');
  if (!button) return;
  const form = button.form, provider = form.elements.provider.value, key = form.elements.providerKey.value;
  const status = form.querySelector('[data-model-status]');
  button.disabled = true; status.textContent = 'Loading provider catalog…';
  try {
    const data = await api('/opponents/models', { provider, key });
    if (provider !== form.elements.provider.value || key !== form.elements.providerKey.value) return;
    const options=availableChoices(provider,data.models);
    form.elements.providerModel.replaceChildren(...options.map(id => new Option(modelLabel(provider,id),id)));
    if (options.includes(aiSettings.models[provider])) form.elements.providerModel.value=aiSettings.models[provider];
    status.textContent = options.length ? 'Cost labels indicate relative text-generation prices.' : 'This key has no available shortlisted models. Choose another provider or the built-in opponent.';
  } catch (err) { status.textContent = err.message; } finally { button.disabled = false; }
}
document.addEventListener('click', loadProviderModels);
function coursePanel(admin) {
  if (!state.course) return '';
  const course = state.course, phase = course.plan[course.index], team = phase.mode === 'team';
  // Finishing the course resets the next-phase counter. Saved rounds also
  // have that reset, so use the recorded close for a completed shared phase.
  const sharedElapsed = !team && state.status === 'completed' &&
    course.results.some(r => r.phase === phase.id && !r.partial) ? phase.hours : course.elapsed;
  const conditions = { training:'Try pricing, sourcing and dispatch before the assessed phases.', main:'Manage your supply chain under baseline conditions.', supply:'New supplier orders face 70% on-time reliability and enabled carriers face 50%.', carbon:'Customers put greater weight on the carbon footprint of finished goods.', tariffs:'The classroom’s 5 April US tariff scenario increases eligible input quotes for new purchases.' };
  const actions = state.status === 'completed' ? '' : team ? admin ? button('finish-team-block','End independent play for the class') : button('team-step','Advance 1 hour','1') + button('team-step','Advance 8 hours','8') + button('team-step','Advance 24 hours','24') : '';
  const progress = admin && team ? `<details data-view-key="team-progress"><summary>Team progress</summary>
    ${table(['Company', 'Phase', 'Hours'], course.progress.map(p => [esc(p.name),
      p.index >= course.plan.length ? 'Finished' : esc(phaseNames[course.plan[p.index].id]), number(p.hour)]))}</details>` : '';
  const schedule = '<details data-view-key="phase-schedule"><summary>Phase schedule and results</summary>' +
    (course.practice ? table(['Company','Current profit','Units received'],course.practice.map(c=>[esc(c.name),money(c.profit),c.received])) : '')+
    '<ol>'+course.plan.map(p=>'<li>'+esc(phaseNames[p.id])+' · '+p.hours+' h · '+(p.mode==='team'?'Team vs AI':'Class competition')+'</li>').join('')+'</ol>'+
    (course.benchmark?'<p>The shared benchmark updates its prices hourly to maximize expected one-period contribution given competitors’ current offers. During independent play, one class benchmark faces all teams’ offers for each simulation hour once every team reaches it. Each team can continue at its own pace.</p>':'') +
    (course.reference || []).map(r => '<p>Shared benchmark · '+esc(phaseNames[r.phase])+' · hour '+r.hour+' · cumulative profit '+money(r.profit)+'</p>').join('') +
    (course.results.length ? table(['Phase','Company','Cumulative profit','Units received','CO₂e (kg)'],course.results.map(r=>[esc(phaseNames[r.phase])+(r.partial?' (partial)':''),esc(r.name),money(r.profit),r.received,number(r.emissions)])) : '')+'</details>';
  const waiting = !admin && course.waiting;
  return `<section class="phase-strip"><div><strong>${esc(phaseNames[phase.id])}</strong> · ${admin && team && !preview ? 'Independent clocks · ' + phase.hours + ' hours per team' : (team ? 'Team' : 'Class') + ' clock · ' + (team ? course.elapsed : sharedElapsed) + ' / ' + phase.hours + ' hours'}
    <p>${waiting ? 'Your team has finished. Waiting for the class to move on.' : conditions[phase.id]}</p></div>
    ${waiting ? '' : actions}${progress}${schedule}</section>`;
}
// Let the browser focus the first invalid field, even inside optional settings.
document.addEventListener('invalid', event => {
  if (!event.target.closest?.('.session-setup')) return;
  for (let node = event.target.parentElement; node; node = node.parentElement) {
    if (node.tagName === 'DETAILS') node.open = true;
  }
}, true);
function createSessionFields() {
  const knownIds = new Set(sessions.map(s => s.id.toLowerCase()));
  const city = sessionCities.find(id => !knownIds.has(id)) || 'custom';
  return `<div class="session-setup">
    <fieldset class="session-details"><legend>Classroom</legend>
      ${field('name', 'Session name', 'Sustainability challenge', 'text', 'maxlength="120"')}
      ${select('sessionCity', 'Session ID', [...sessionCities.map(city => [city, city]), ['custom', 'Choose my own ID…']], city)}
      <label data-custom-session${city === 'custom' ? '' : ' hidden'}>Custom session ID<input name="customSessionId" ${city === 'custom' ? 'required' : 'disabled'} minlength="3" maxlength="32" pattern="[A-Za-z0-9]+(-[A-Za-z0-9]+)*" placeholder="e.g. london-2026" autocapitalize="none" spellcheck="false">Use 3–32 letters, numbers or hyphens.</label>
      <p class="form-note">Share a unique class ID and a separate code for each team.</p>
      ${select('productId', 'Product', Object.entries(products).map(([id, p]) => [id, p.name]), 'earbuds')}
      <details><summary>View product components</summary><img data-product-preview src="earbuds.png" alt="Wireless Earbuds component guide"></details>
    </fieldset>
    <fieldset><legend>Teams &amp; timing</legend>
      <label>Company names (one per line)<textarea name="companies" required rows="3">Helio Works
Northstar Works
Verdant Energy</textarea></label>
      ${field('days', 'Simulation days excluding training', 12, 'number', 'min="1" max="180"')}
      <p class="form-note" data-phase-allocation aria-live="polite">48 hours of training, then 4 phases of 72 hours each (48 minutes per phase at default speed).</p>
    </fieldset>
    <details class="setup-choices"><summary>Phases &amp; opponents${aiSettings.defaultProvider ? ' · Saved AI provider selected' : ''}</summary>${phaseFields()}</details>
    <details class="session-advanced"><summary>Advanced settings</summary>${field('seed', 'Random seed', 42, 'number', 'min="0" max="4294967295"')}<p class="form-note">Use the same seed to repeat the starting conditions.</p>${health?.classroomAccounting ? `<div class="form-grid">${select('revenueAt', 'Recognize sales revenue at', [['receipt', 'Customer receipt'], ['dispatch', 'Dispatch']], 'receipt')}${field('corporateOverhead', 'Daily corporate overhead (€ per company)', 0, 'number', 'min="0" max="1000000" step="0.01"')}</div><p class="form-note">Customer payment is due after receipt. Corporate overhead is charged at each daily close.</p>` : ''}${health?.operatingCostSettings ? `<div class="form-grid">${field('energyOverhead', 'Additional daily energy overhead (€ per company)', 0, 'number', 'min="0" max="1000000" step="0.01"')}<label>Fixed daily depreciation (€ per company)<input name="depreciation" type="number" min="0" max="1000000" step="0.01" placeholder="20% annual default"></label></div><p class="form-note">Energy overhead adds to electricity charges. Leave depreciation blank for the 20% annual declining-balance method. A fixed charge is capped by the remaining asset value.</p>` : ''}${health?.pricingInventorySettings ? '<div data-pricing-inventory>' + pricingInventoryFields() + '</div>' : ''}</details></div>`; }
async function createClassroom(f) {
  const phases = defaultPhases.filter(p => f.has('include-'+p.id)).map(p => ({id:p.id, mode:f.get('mode-'+p.id)}));
  if (!phases.length) throw new Error('Select at least one phase under Phases & opponents.');
  const courseSettings = { phases, benchmark:f.has('benchmark'), trainingHours:value(f,'trainingHours') };
  if (f.get('provider')) {
    if (!f.get('providerModel')) throw new Error('Load the provider catalog and select a text-generation model.');
    courseSettings.policy = await api('/opponents/profiles',{ provider:f.get('provider'), key:f.get('providerKey'), model:f.get('providerModel'), productId:f.get('productId'), count:f.get('companies').split('\n').filter(s=>s.trim()).length });
  }
  const depreciation = f.get('depreciation');
  const operatingCosts = health?.operatingCostSettings ? {
    dailyEnergyOverhead: Math.round(value(f, 'energyOverhead') * 100),
    dailyDepreciation: depreciation == null || depreciation === '' ? null : Math.round(Number(depreciation) * 100)
  } : {};
  const pricingInventory = health?.pricingInventorySettings ? {
    startingPrices: costOverrides(f, 'price-', priceFields),
    openingUnitCosts: costOverrides(f, 'cost-', inventoryCostFields),
    inventoryStatement: f.get('inventoryStatement')
  } : {};
  const r = await api('/sessions', { courseSettings, productId: f.get('productId'), ...pricingInventory, ...operatingCosts, ...(health?.classroomAccounting ? { revenueAt: f.get('revenueAt'), dailyCorporateOverhead: Math.round(value(f, 'corporateOverhead') * 100) } : {}), id: f.get('sessionCity') === 'custom' ? f.get('customSessionId') : f.get('sessionCity'), name: f.get('name'), seed: value(f, 'seed'), days: value(f, 'days'), companyNames: f.get('companies').split('\n').map(x => x.trim()).filter(Boolean) }); selectSession(r.id); page = 'admin'; await enter(); }
const sessionHints = {
  'open-session': 'Open session controls, company previews and reports. Effect on students: opening a session does not change their access or decisions.',
  'copy-session': 'Copy a link to this session. Effect on students: they still need to sign in and belong to a company; the link does not grant access.',
  'session-export': 'Download the session replay and results. Effect on students: their session is unchanged. The export may contain participant names; keep it private.',
  'session-test': 'Create or resume a saved practice round with simulated students, each assigned to one company, in separate browser tabs. Effect on students: real accounts and assessed results are unchanged. No test decisions are saved to Firebase.',
  'session-close': 'Stop play and move the session to Past sessions, retaining results. Effect on students: students can no longer open the session or submit decisions. Instructors retain access to results.',
  'session-delete': 'Archive the session and remove it from session lists. Stored records are retained. Effect on students: they lose access to this session; their accounts remain.',
  'session-codes': 'View company join codes and the student directory. Effect on students: sharing a company code lets a signed-in student join that company.',
  'sessions-delete': 'Archive all active sessions and remove them from session lists, retaining stored records. Effect on students: they lose access to those sessions; their accounts remain.'
};
function sessionButton(action, label, id = '', cls = '') {
  const hintId = 'hint-' + action + '-' + id;
  return '<span class="session-action-hint">' + button(action,label,id,cls).replace('<button ', '<button aria-describedby="' + esc(hintId) + '" ') + '<span class="session-tooltip" role="tooltip" id="' + esc(hintId) + '">' + esc(sessionHints[action]) + '</span></span>';
}
function renderAdminHome() {
  stopSessionUpdates();
  const past = sessions.filter(s => ['completed', 'archived'].includes(s.status)), active = sessions.filter(s => !past.includes(s));
  const cards = list => list.map(s => `<article class="session-card">
    <div class="session-identity">
      <div class="session-card-heading"><h3>${esc(s.name)}</h3><span class="badge session-status" data-status="${esc(s.status)}">${esc(s.status === 'completed' ? 'Closed' : s.status)}</span></div>
      <p class="session-meta">ID <strong>${esc(s.id)}</strong> &nbsp; · &nbsp; Hour ${number(s.hour)}</p>
    </div>
    <div class="session-actions" role="group" aria-label="Actions for ${esc(s.name)}">
      ${sessionButton('open-session', 'Open', s.id, 'session-open')}
      ${past.includes(s) ? sessionButton('session-export', 'Export data', s.id, 'session-export') :
        sessionButton('copy-session', 'Copy link', s.id) + sessionButton('session-codes', 'Join codes', s.id)}
    </div>
    <details class="session-more"><summary>More<span class="sr-only"> for ${esc(s.name)}</span></summary>
      <div class="session-extra">
        ${past.includes(s) ? sessionButton('copy-session', 'Copy link', s.id) + sessionButton('session-codes', 'Join codes', s.id) : sessionButton('session-export', 'Export data', s.id, 'session-export')}
        ${sessionButton('session-test', 'Test', s.id)}
        ${s.status !== 'completed' ? sessionButton('session-close', 'Close', s.id) : ''}
        ${sessionButton('session-delete', 'Delete', s.id, 'session-danger')}
      </div>
    </details>
  </article>`).join('') || '<p class="empty">No sessions here yet.</p>';
  const running = active.filter(s => s.status === 'running').length;
  const paused = active.filter(s => s.status === 'paused').length;
  root.innerHTML = `<div class="admin-home"><header class="admin-header">${brand}${accountControls(user)}</header>
    <main id="content">
      <section class="brief faculty-hero"><div><div class="kicker">Instructor workspace</div>
        <h1>My sessions</h1>
        <p>${active.length ? running + ' running · ' + paused + ' paused · ' + past.length + ' past' : 'Create a session to invite your class.'}</p>
        ${button('create', '+ Create session', '', 'brief-action')}
      </div>${landscape()}</section>
      <div class="session-heading"><h2>Active sessions <span>${active.length}</span></h2>${button('saved-tests', 'Saved test sessions')}</div>
      ${cards(active)}
      <details class="faculty-section"><summary>Past sessions (${past.length})</summary>${cards(past)}</details>
      ${aiSettingsPanel()}
      ${active.length ? `<details class="faculty-section"><summary>Manage all active sessions</summary>${sessionButton('sessions-delete', 'Delete all active sessions', '', 'session-danger session-bulk')}</details>` : ''}
    </main></div>`;
}

function renderLobby(error = '', requested = '', needsCompany = false) {
  stopSessionUpdates();
  state = null; actor = null;
  root.innerHTML = '<main class="welcome entry" id="content"><header class="welcome-nav">' + brand + '</header><h1>Enter your session ID</h1><p>Use the ID your instructor shared.</p><section class="panel"><form id="session-entry-form">' + field('sessionId', 'Session ID', requested, 'text', 'maxlength="100" autocomplete="off"') + (needsCompany ? field('code', 'Company join code', '', 'text', 'autocomplete="off"') + '<p>Use your team’s code.</p>' : '') + button('submit', 'Enter session', '', 'primary') + '<div class="error" role="alert">' + esc(error) + '</div></form></section>' + (user?.role === 'instructor' ? button('sessions', 'All sessions') : '') + button('logout', 'Sign out') + '</main>';
}
const pages = { overview: 'Overview', orders: 'Sales & dispatch', supply: 'Supply & inventory', production: 'Production', finance: 'Finance', energy: 'Energy & growth', reports: 'Reports', messages: 'Messages', help: 'Help & guide', admin: 'Session control', debrief:'Debrief' };
const studentPanels = {
  events: ['Forthcoming events', 'overview', forthcomingEventsPanel],
  banking: ['Banking', 'finance', bankingPanel],
  energySuppliers: ['Energy suppliers', 'energy', () => energyPage('suppliers')],
  investments: ['Investments & growth', 'energy', () => energyPage('investments')],
  inventory: ['Inventory', 'supply', () => inventoryPanel(true)],
  suppliers: ['Purchasing', 'supply', () => suppliersPanel(true)],
  purchases: ['Purchase history', 'supply', () => purchasesPanel(true)],
  shipments: ['Deliveries', 'orders', () => shipmentsPanel(true) + decisionDetails('tracking-notes', 'Delivery notes', businessUpdatesPanel(true))],
  replenishment: ['Replenishment', 'supply', () => replenishmentPanel(true)],
  logistics: ['Logistics', 'supply', () => logisticsPanel(true)],
  orders: ['Customer orders', 'orders', deliveryWorkspace],
  offers: ['Sales offers', 'orders', () => offersPanel(true)],
  production: ['Production', 'production', productionPage],
  finance: ['Finance', 'finance', financePage],
  energy: ['Energy & growth', 'energy', energyPage],
  messages: ['Messages', 'messages', messagesPage]
};
for (const [id, [, title]] of Object.entries(operationalReports)) studentPanels['report-' + id] = [title, 'reports', () => operationalReportPanel(id)];
const operationalFilters = new Map();
const openPanels = new Set();
const panelLayouts = new Map();
let activePaneResize = null, draggingPanel = null;
let selectedPanel = null;
const inventoryCategories = new Set(['finished', 'component']);
const workspaceTools = [
  { id: 'operations', title: 'Operations', label: 'Ops', icon: 'admin', description: 'Purchases, events, stock, production and deliveries.', student: ['suppliers', 'events', 'inventory', 'production', 'offers', 'logistics', 'orders', 'shipments', 'report-history', 'replenishment'] },
  { id: 'finance', title: 'Finance & energy', label: 'Funding', icon: 'coins', description: 'Forecast cash, use banking and compare energy contracts.', student: ['finance', 'report-cashflow', 'energySuppliers', 'investments'] },
  { id: 'sales', title: 'Report library', label: 'Reports', icon: 'edit', description: 'Browse financial, operational, sales and market reports.', categories: true },
  { id: 'logistics', title: 'Deliver', label: 'Deliver', icon: 'truck', description: 'Review incoming orders and dispatch finished products.', student: ['orders'] },
  { id: 'messages', title: 'Messages', label: 'Messages', icon: 'messages', description: 'Read announcements, team messages and instructor conversations together.', channel: 'all' },
  { id: 'reports', title: 'Trends', label: 'Trends', icon: 'reports', description: 'Compare daily results and export data.', page: 'reports' },
  { id: 'help', title: 'Help & guide', label: 'Help', icon: 'book', description: 'Learn how to play, compare decisions and understand your results.', page: 'help' }
];
const workspaceIcons = {
  coins: '<ellipse cx="9" cy="8" rx="6" ry="3"/><path d="M3 8v8c0 4 12 4 12 0V8M3 12c0 4 12 4 12 0m3-9c2 0 3 1 3 3v7c0 2-1 3-3 3"/>',
  edit: '<path d="M13 5H4v15h15v-8M8 15l1-4L19 1l4 4-10 10-5 1Z"/>',
  truck: '<path d="M4 17H2V5h13v4h4l3 4v4h-3M8 17h7m0-8v5"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  mail: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>',
  book: '<path d="M12 5c-3-3-6-3-10-2v16c4-1 7-1 10 2 3-3 6-3 10-2V3c-4-1-7-1-10 2v16"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3h.01"/>'
};

function workspaceDestinations(tool, admin, visible) {
  return (tool.student || []).filter(id => studentPanelVisible(id, visible));
}

function selectedWorkspaceTool(admin, visible) {
  const panels = [...openPanels].filter(id => studentPanelVisible(id, visible));
  const destination = page === 'workspace' ? (panels.includes(selectedPanel) ? selectedPanel : panels.at(-1)) : page;
  if (destination === 'orders' || destination === 'shipments') return 'logistics';
  if (destination?.startsWith('report-') && destination !== 'report-cashflow' && destination !== 'report-history') return 'sales';
  if (destination === 'finance' || destination === 'banking') return 'finance';
  return workspaceTools.find(tool => tool.page === destination || (tool.channel && destination === 'messages') || tool.student?.includes(destination))?.id;
}
function selectWorkspacePanel(id) {
  if (page !== 'workspace' || !openPanels.has(id) || selectedPanel === id) return;
  selectedPanel = id;
  const active = selectedWorkspaceTool(false, workspaceFeatureVisible);
  root.querySelectorAll('.workspace-tools > button').forEach(button => {
    const selected = button.dataset.id === active;
    button.classList.toggle('active', selected);
    if (selected) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current');
  });
  rememberWorkspaceView();
}
for (const type of ['click', 'focusin']) document.addEventListener(type, event => {
  const pane = event.target.closest?.('.student-pane');
  if (pane) selectWorkspacePanel(pane.getAttribute('aria-labelledby')?.replace(/^pane-/, ''));
});

function workspaceNavigation(admin, visible) {
  const waiting = visible('orders') ? (company()?.orders || []).filter(order => order.remaining > 0).length : 0;
  const selected = selectedWorkspaceTool(admin, visible);
  const buttons = workspaceTools.map(tool => {
    const { id, title, label, description, href } = tool;
    const destinations = workspaceDestinations(tool, admin, visible);
    const unavailable = (tool.channel && !visible('messages')) || (tool.student && !destinations.length);
    const current = !unavailable && id === selected;
    const active = current;
    const showBadge = id === 'logistics' && waiting > 0;
    const waitingLabel = showBadge ? `${number(waiting)} ${waiting === 1 ? 'order' : 'orders'} waiting to be dispatched` : '';
    const graphic = icon(tool.icon, workspaceIcons[tool.icon]);
    const body = `${showBadge ? `<span class="workspace-tool-icon">${graphic}<span class="dispatch-count" aria-hidden="true">${number(waiting)}</span></span>` : graphic}<span class="workspace-tool-desktop" aria-hidden="true">${title}</span><span class="workspace-tool-short" aria-hidden="true">${label}</span>
      <span class="workspace-tool-label"><strong aria-hidden="true">${title}</strong><span id="tool-${id}-hint">${showBadge ? waitingLabel + '. ' : ''}${description}</span></span>`;
    const accessibility = `aria-label="${title}" aria-describedby="tool-${id}-hint"`;
    return href ? `<a href="${href}" target="_blank" rel="noopener" ${accessibility}>${body}</a>` :
      `<button type="button" data-action="workspace-tool" data-id="${id}" ${accessibility}${current ? ` aria-current="${page === 'workspace' ? 'true' : 'page'}"` : ''}${active ? ' class="active"' : ''}${unavailable ? ' aria-disabled="true"' : ''}${destinations.length > 1 || tool.categories ? ` aria-haspopup="true" aria-expanded="false" aria-controls="menu-${id}"` : ''}>${body}</button>`;
  });
  return `<header class="workspace-nav" data-view-key="workspace-nav"><button type="button" class="mobile-menu-toggle" data-action="toggle-mobile-menu" aria-expanded="false" aria-controls="workspace-sections"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg><span>Menu</span></button><nav id="workspace-sections" class="workspace-tools" aria-label="Workspace">${admin ? '' : `<button data-action="nav" data-id="overview" aria-label="Overview" ${page === 'overview' ? 'class="active" aria-current="page"' : ''}>${icon('overview')}<span class="workspace-tool-desktop">Overview</span><span class="workspace-tool-short">Home</span></button>`}${buttons.join('')}</nav>${workspaceFlyouts(admin, visible)}</header>`;
}

function studentPanelVisible(id, visible) {
  return Object.hasOwn(studentPanels, id) && visible(studentPanels[id][1]);
}

let expandedWorkspaceMenu = null;
const reportCategories = [...new Set(Object.values(operationalReports).map(([category]) => category))];
function workspaceFlyouts(admin, visible) {
  const labels = { suppliers: 'Purchasing', orders: 'Customer orders', logistics: 'Logistics services' };
  const entry = id => button('open-workspace-panel', labels[id] || studentPanels[id][0], id, 'menu-entry');
  const menus = workspaceTools.filter(tool => tool.student?.length > 1).map(tool => `<div id="menu-${tool.id}" class="workspace-flyout" aria-label="${tool.title}" hidden><div class="menu-heading">${tool.title}</div>${workspaceDestinations(tool, admin, visible).map(entry).join('')}</div>`);
  menus.push(`<div id="menu-sales" class="workspace-flyout" aria-label="Reporting" hidden><input type="search" class="report-search" aria-label="Find a report" placeholder="Find a report"><div class="report-matches" hidden></div><div class="report-index"><div class="menu-heading">Start here</div>${['servicePerformance','income','energy'].map(id => entry('report-' + id)).join('')}<div class="menu-heading">All reports by topic</div>${reportCategories.map((category, i) => `<button type="button" class="menu-entry menu-category" data-action="report-category" data-id="${i}" aria-expanded="false" aria-controls="menu-category-${i}">${esc(category)}<span aria-hidden="true">›</span></button>`).join('')}</div></div>`);
  reportCategories.forEach((category, i) => menus.push(`<div id="menu-category-${i}" class="workspace-submenu" aria-label="${esc(category)} reports" hidden><button type="button" class="menu-entry menu-back" data-action="report-back" data-id="${i}">‹ Reporting categories</button><div class="menu-heading">${esc(category)}</div>${Object.entries(operationalReports).filter(([, [group]]) => group === category).map(([id]) => entry('report-' + id)).join('')}</div>`));
  return menus.join('');
}
function closeWorkspaceMenus(focus = false) {
  expandedWorkspaceMenu = null;
  const trigger = root.querySelector('.workspace-tools [aria-expanded="true"]');
  root.querySelectorAll('.workspace-flyout, .workspace-submenu').forEach(menu => { menu.hidden = true; });
  root.querySelectorAll('.workspace-tools [aria-expanded], .menu-category').forEach(button => button.setAttribute('aria-expanded', 'false'));
  if (focus) trigger?.focus();
}
function placeWorkspaceMenu(menu, trigger) {
  menu.hidden = false;
  const bounds = trigger.getBoundingClientRect(), width = menu.getBoundingClientRect().width;
  const viewport = document.documentElement;
  const left = bounds.right + width + 8 <= viewport.clientWidth ? bounds.right : Math.max(8, viewport.clientWidth - width - 8);
  menu.style.left = left + 'px';
  menu.style.top = Math.max(8, Math.min(bounds.top, viewport.clientHeight - menu.getBoundingClientRect().height - 8)) + 'px';
}
function openWorkspaceMenu(id, focus = false, toggle = false) {
  const trigger = root.querySelector(`.workspace-tools [data-id="${id}"]`), menu = root.querySelector('#menu-' + id);
  if (!trigger || !menu || trigger.getAttribute('aria-disabled') === 'true') return;
  const wasOpen = !menu.hidden;
  if (id === 'sales' && !wasOpen) {
    menu.querySelector('.report-search').value = '';
    menu.querySelector('.report-matches').replaceChildren();
    menu.querySelector('.report-matches').hidden = true;
    menu.querySelector('.report-index').hidden = false;
  }
  closeWorkspaceMenus();
  if (wasOpen && toggle) return;
  placeWorkspaceMenu(menu, trigger); trigger.setAttribute('aria-expanded', 'true'); expandedWorkspaceMenu = id;
  if (focus) menu.querySelector('input,button')?.focus();
}
function openReportCategory(id, focus = false) {
  const trigger = root.querySelector(`.menu-category[data-id="${id}"]`), menu = root.querySelector('#menu-category-' + id);
  if (!trigger || !menu) return;
  root.querySelectorAll('.workspace-submenu').forEach(menu => { menu.hidden = true; });
  root.querySelectorAll('.menu-category').forEach(button => button.setAttribute('aria-expanded', 'false'));
  root.querySelector('#menu-sales').hidden = true;
  placeWorkspaceMenu(menu, root.querySelector('.workspace-tools [data-id="sales"]'));
  trigger.setAttribute('aria-expanded', 'true');
  if (focus) menu.querySelector('button')?.focus();
}
document.addEventListener('focusin', event => {
  if (!event.target.closest?.('.workspace-nav')) closeWorkspaceMenus();
});
document.addEventListener('keydown', event => {
  const tool = event.target.closest?.('.workspace-tools [aria-haspopup]');
  const category = event.target.closest?.('.menu-category');
  const menu = event.target.closest?.('.workspace-flyout, .workspace-submenu');
  if (event.key === 'Escape') { closeWorkspaceMenus(true); return; }
  if (tool && ['ArrowRight', 'ArrowDown'].includes(event.key)) { event.preventDefault(); openWorkspaceMenu(tool.dataset.id, true); return; }
  if (category && event.key === 'ArrowRight') { event.preventDefault(); openReportCategory(category.dataset.id, true); return; }
  if (event.target.matches?.('.report-search') && !['ArrowDown','ArrowUp'].includes(event.key)) return;
  if (menu && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
    event.preventDefault(); const buttons = [...menu.querySelectorAll('button')].filter(b => !b.closest('[hidden]')), current = buttons.indexOf(document.activeElement);
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[index]?.focus();
  }
  if (menu && event.key === 'ArrowLeft') {
    event.preventDefault();
    if (menu.classList.contains('workspace-submenu')) { menu.hidden = true; root.querySelector('#menu-sales').hidden = false; const owner = root.querySelector(`[aria-controls="${menu.id}"]`); owner?.setAttribute('aria-expanded', 'false'); owner?.focus(); }
    else closeWorkspaceMenus(true);
  }
});

function forthcomingEventsPanel() {
  const events = state.events.filter(e => e.status === 'pending' && e.companyId === company()?.id).sort((a, b) => a.at - b.at);
  const names = { purchaseReceipt: 'Components arrive', purchasePayment: 'Supplier payment', customerReceipt: 'Customer delivery', customerPayment: 'Customer payment', freightPayment: 'Freight payment', energy: 'Energy contract activation', shifts: 'Shift change', staff: 'Staffing change', investment: 'Investment activation', loanFunding: 'Loan funding', loanRepayment: 'Loan repayment', depositMaturity: 'Deposit maturity' };
  return decisionBrief('reports', 'Scheduled activity', number(events.length) + ' pending events', events.length ? 'Next scheduled event · ' + simDate(events[0].at) + '. Check whether it falls before the session ends.' : 'Future deliveries, payments and changes will appear here.') + panel('', 'Includes commitments beyond the session end.', table(['Time', 'Event', 'Description', 'Status'], events.map(e => [sortCell(simDate(e.at), e.at), esc(names[e.type] || e.type), esc(unitText(e.description)), esc(e.blocked || (e.at > state.endHour ? 'Beyond session end' : 'Scheduled'))]), 'No forthcoming events.'));
}
const businessFeeds = new Map();
function businessFeedState() {
  const key = JSON.stringify([backend, sessionId, actor?.id, company()?.id, page === 'workspace' ? 'delivery' : 'business']);
  if (!businessFeeds.has(key)) businessFeeds.set(key, { page: 0, selected: null });
  return businessFeeds.get(key);
}
function businessUpdatesPanel(deliveryOnly = false) {
  const updates = businessUpdates(state, deliveryOnly), feed = businessFeedState(), pages = Math.max(1, Math.ceil(updates.length / 20));
  feed.page = Math.min(feed.page, pages - 1);
  const selected = updates.find(n => n.id === feed.selected) || updates[feed.page * 20];
  const list = table(['Simulation time', 'Title', 'Type'], updates.slice(feed.page * 20, (feed.page + 1) * 20).map(n => [sortCell(simDate(n.hour), n.hour), button('business-note', esc(n.title), n.id, 'small'), esc(n.severity === 'warning' ? 'Attention' : n.severity === 'success' ? 'Confirmed' : 'Information')]), 'No business updates yet.', deliveryOnly ? 'delivery-notes' : 'business-updates');
  const detail = selected ? `<article class="advice ${selected.severity === 'warning' ? 'warning' : ''}" aria-live="polite"><h3>${esc(selected.title)}</h3><p>${esc(unitText(selected.text))}</p><small>${simDate(selected.hour)} · Simulation event${selected.shipmentId ? ` · ${esc(selected.shipmentId)} · ${esc(selected.orderId)}<br>Promised: ${simDate(selected.dueAt)} · Expected: ${simDate(selected.expectedAt)} · Actual arrival: ${selected.receivedAt == null ? 'Not arrived yet' : simDate(selected.receivedAt)}` : ''}</small></article>` : '';
  return panel(deliveryOnly ? 'Delivery notes' : 'Business updates', 'Automatic simulation notices. Expected arrivals are estimates; confirmed receipts use the actual arrival time.', list + `<div class="toolbar"><span class="form-note">${updates.length} notes${pages > 1 ? ` · Page ${feed.page + 1} of ${pages}` : ''}</span>${pages > 1 ? button('business-prev', 'Previous notes', '', 'small', feed.page === 0) + button('business-next', 'Next notes', '', 'small', feed.page === pages - 1) : ''}</div>` + detail);
}
// Older saved layouts can still reference the former Banking pane.
function bankingPanel() { return financePage(); }
function reportFilters(id) {
  const key = JSON.stringify([backend, sessionId, actor?.id, company()?.id, id]);
  if (!operationalFilters.has(key)) operationalFilters.set(key, { days: '0', market: '', type: 'orders', page: 0 });
  return operationalFilters.get(key);
}
function orderedOperationalRows(data, id) {
  const current = tableSorts.get(tableKey(data.columns.map(c => esc(c.label)), 'operational-' + id));
  return current ? data.rows.map((row, i) => ({row, i})).sort((a, b) => compareTableValues(a.row[current.column], b.row[current.column], current.direction) || a.i - b.i).map(x => x.row) : data.rows;
}
function supplierAuditGuide() {
  return '<details><summary>How to assess supplier ESG evidence</summary>' +
    '<p><a href="https://www.cfainstitute.org/programs/sustainable-investing-certificate/curriculum">CFA Institute · Sustainable Investing Certificate</a> — Which issue could affect your business? For example, excessive overtime could interrupt supply and put delivery promises at risk.</p>' +
    '<p><a href="https://mneguidelines.oecd.org/OECD-Due-Diligence-Guidance-for-Responsible-Business-Conduct.pdf">OECD · Due Diligence Guidance</a> — Who might be harmed, what evidence supports the finding, and did the remedy work? Compare an overtime policy with time records and confidential worker interviews. Follow up to check whether hours and pay actually changed.</p>' +
    '<p><a href="https://www.globalreporting.org/publications/documents/english/gri-414-supplier-social-assessment-2016/">GRI 414 · Supplier Social Assessment</a> — What can you report? Count new suppliers screened, identify significant impacts and record actions taken. The game reports spending against fixed teaching case files. It does not record completed student audits.</p></details>';
}
function reportLesson(id, data) {
  const [topic] = operationalReports[id];
  if (!company()) return decisionBrief('reports', esc(topic), 'Choose a company', esc(data.note));
  const questions = {
    Sales: 'How much of the demand you won actually reached customers?',
    Finances: 'Which costs changed your margin? Check when the cash moved, too.',
    Purchases: 'Would a lower unit price cover the extra fees or a longer wait?',
    Inventory: 'Which item ties up cash, and which one limits your next production run?',
    Production: 'Did extra hours produce more units or just add wages?',
    'Carbon/Energy efficiency': 'Did emissions change because of volume or the way you produced and shipped?',
    'Markets/Competitors': 'Where did demand translate into deliveries? Compare volumes with market share.'
  };
  if (id === 'servicePerformance') {
    const [onTime, filled, , cycle] = data.rows.map(row => row[1]);
    return decisionBrief('orders', 'Customer service', onTime == null ? 'No orders due in this selection' : number(onTime) + '% of due orders arrived on time and in full',
      'Every unit in an order must arrive within its promised window. A partial delivery still counts toward demand fulfilled.') +
      `<div class="decision-stats"><div>Demand fulfilled · units due<strong>${filled == null ? '—' : number(filled) + '%'}</strong></div><div>Average time to complete an order<strong>${cycle == null ? '—' : number(cycle) + ' hours'}</strong></div></div>`;
  }
  if (id === 'income') {
    const revenue = data.rows[0][1], profit = data.rows.at(-1)[1];
    return decisionBrief('finance', 'Net profit · session to date', exactMoney(profit),
      revenue > 0 ? 'Net margin was ' + number(100 * profit / revenue) + '%. Which expense would you tackle first without slowing deliveries?' : 'Compare costs incurred so far with the revenue recorded when sales are recognised.');
  }
  if (id === 'energy' || id === 'production') {
    const units = data.rows.reduce((n, r) => n + r[1], 0);
    const power = data.rows.reduce((n, r) => n + r[2], 0);
    return decisionBrief('energy', 'Selected daily closes', units ? precise(power / units) + ' kWh per unit produced' : 'No output in this period',
      number(units) + ' units produced · ' + number(power) + ' kWh used. Compare the cost per unit across days with different shifts.');
  }
  return decisionBrief('reports', esc(topic), data.rows.length ? questions[topic] || 'What changed across the records below?' : 'No matching records yet',
    data.rows.length ? 'Use the column headings to sort the figures. Export CSV includes every matching row.' : 'Check the selected filters and the timing of the activity.');
}

function operationalReportPanel(id) {
  const filters = reportFilters(id), data = buildOperationalReport(state, id, filters);
  const format = (value, column) => value == null ? '—' : column.type === 'time' ? simDate(value) : column.type === 'money' ? exactMoney(value) : column.type === 'number' ? precise(value) : String(value);
  const live = ['income', 'profitability', 'companyIncome', 'balance', 'cashflow', 'payables', 'receivables', 'stock', 'quality', 'marketVolumes', 'marketShares', 'openOrders', 'supplierInfo', 'capacity', 'componentUsage', 'productionCost', 'carbonDemand'].includes(id);
  const fixedDays = /(?:7|14)$/.test(id) ? (id.endsWith('7') ? 7 : 14) : 0;
  const marketFilter = ['Sales', 'Markets/Competitors'].includes(operationalReports[id][0]) && !['marketVolumes', 'marketShares', 'quality', 'componentPurchases'].includes(id);
  const controls = '<div class="toolbar operational-filters" data-report-id="' + id + '">' +
    (!live && !fixedDays ? select('operational-days', 'Period', [['0', 'From beginning'], ['7', 'Last 7 days'], ['14', 'Last 14 days'], ['30', 'Last 30 days']], filters.days) : '') +
    (marketFilter ? select('operational-market', 'Market', [['', 'All markets'], ...state.catalog.markets.map(m => [m.id, m.name])], filters.market) : '') +
    (id === 'history' ? select('operational-type', 'Activity', [['orders', 'Orders'], ['dispatches', 'Dispatches'], ['arrivals', 'Customer arrivals']], filters.type) : '') +
    button('operational-csv', 'Export CSV', id, 'small') + button('refresh-report', 'Refresh', id, 'small') + '</div>';
  const peak = data.chart ? data.rows.reduce((max, row) => Math.max(max, row[1]), 1) : 1;
  const chart = data.chart && data.rows.length ? `<div class="history-bars" role="img" aria-label="${esc(data.title)} · exact values below">
    ${data.rows.map(row => `<div class="history-bar"><svg width="80%" height="140" aria-hidden="true">
      <title>${esc(simDate(row[0]))} · ${number(row[1])}</title>
      <rect y="${140 - row[1] / peak * 140}" width="100%" height="${row[1] / peak * 140}" rx="3" fill="currentColor"/></svg>
      <small>${esc(simDate(row[0]).split(',')[0])}</small></div>`).join('')}</div>` : '';
  const rows = orderedOperationalRows(data, id), pageCount = Math.max(1, Math.ceil(rows.length / 100));
  filters.page = Math.min(filters.page || 0, pageCount - 1);
  const shown = rows.slice(filters.page * 100, (filters.page + 1) * 100);
  const totalIndex = data.columns.findIndex(c => c.type === 'money' && ['Value', 'Order value', 'Committed cost'].includes(c.label));
  const totals = totalIndex < 0 ? '' : ' · Total value: ' + exactMoney(data.rows.reduce((n, row) => n + row[totalIndex], 0));
  const paging = '<div class="toolbar"><span class="form-note">' + number(rows.length) + ' rows' + totals + (pageCount > 1 ? ' · Page ' + (filters.page + 1) + ' of ' + pageCount : '') + '</span>' + (pageCount > 1 ? button('report-prev', 'Previous', id, 'small', filters.page === 0) + button('report-next', 'Next', id, 'small', filters.page === pageCount - 1) : '') + '</div>';
  return '<div data-operational-report="' + id + '">' + reportLesson(id, data) + controls + (fixedDays ? '<p class="form-note">Last ' + fixedDays + ' days.</p>' : '') + decisionDetails('basis-' + id, 'How to read this report', '<p>' + esc(data.note) + ' · View at ' + simDate(state.hour) + '</p>') + chart + table(data.columns.map(c => esc(c.label)), shown.map(row => row.map((value, i) => sortCell(esc(format(value, data.columns[i])), value))), 'No matching records yet.', 'operational-' + id) + paging + (id === 'esgEvidence' ? supplierAuditGuide() : '') + '</div>';
}

function workspaceFeatureVisible(key) {
  const feature = { orders: 'offers', supply: 'purchasing', production: 'production', finance: 'finance', energy: 'energy', messages: 'messaging' }[key];
  return isTeacher() || !feature || state.features[feature].visible;
}
function simulationDay() {
  // At midnight the final close belongs to the day just completed.
  const finished = ['completed','archived'].includes(state.status);
  return finished ? Math.max(1, Math.ceil(state.hour / 24)) : Math.floor(state.hour / 24) + 1;
}
function studentHeader() {
  const done = ['completed','archived'].includes(state.status);
  const heading = { overview: done ? 'Your results' : 'Overview', workspace: 'Workspace', reports: 'Trends', help: 'Play guide' }[page] || pages[page];
  return `<div class="page-heading student-heading"><h1 tabindex="-1">${esc(heading)}</h1>
    <div class="sim-clock"><strong>${done ? 'Session complete' : esc(state.status)}</strong> · ${simDate(state.hour)}
    <details><summary>Clock details</summary><div>Day ${simulationDay()} · Ends ${simDate(state.endHour)}
    ${shiftIndicator()}<p>${number(state.events.filter(e => e.status === 'pending').length)} scheduled events pending</p></div></details></div></div>
    ${done && page !== 'overview' ? '<p class="muted">Read only · Final reports and CSV downloads are available.</p>' : ''}
    ${coursePanel(false)}`;
}

// Match the visible tools and derive each prompt from this company's current view.
function closingLessons(c, orders, stock, visible, link) {
  const transit = c.dispatched - c.received;
  const waiting = orders ? total(c.orders, 'remaining') : 0;
  const days = (state.snapshots || []).map(s => ({ hour:s.hour, received:s.companies.find(x => x.id === c.id)?.received }));
  let best;
  if (orders) days.forEach((day, i) => {
    const previous = i ? days[i - 1].received : days[i].hour === 24 ? 0 : null;
    if (previous == null || day.received == null) return;
    const gain = day.received - previous;
    if (gain > (best?.gain || 0)) best = { gain, hour:day.hour };
  });
  const segments = [c.received, transit, waiting];
  const length = Math.max(1, c.received + transit + waiting);
  const challenge = transit > 0 && orders ? 'Try dispatching one shift earlier. Would the extra time justify a slower, cheaper route?' :
    waiting && stock && c.inventory.panel.qty ? 'You finished with stock and open orders. When could you have dispatched those units?' :
    waiting ? 'Trace one open order back to the first delay. Would more materials or another shift have helped?' :
    visible('energy') ? 'Compare two electricity contracts for the same shift. What would it cost to reduce emissions?' :
    'Which decision would you repeat? Pick one measure to test your reasoning.';
  return `<div class="closing-grid">
    ${orders ? `<section class="trend-plot"><h2>Where your orders ended up</h2>
      <svg class="finish-track" viewBox="0 0 ${length} 12" preserveAspectRatio="none" aria-hidden="true">
        ${segments.map((n,i) => `<rect x="${segments.slice(0,i).reduce((a,b) => a+b,0)}" y="0" width="${n}" height="12"/>`).join('')}</svg>
      <div class="finish-key">${[['Received', c.received], ['In transit', transit], ['Awaiting dispatch', waiting]].map(([label,n]) => `<div><strong>${number(n)}</strong>${label}</div>`).join('')}</div>
      <p>${best ? 'Your busiest full day for arrivals ended ' + simDate(best.hour) + '. Customers received ' + number(best.gain) + (best.gain === 1 ? ' unit.' : ' units.') : 'Only arrivals count toward customer service. Check the promised window for each order.'}</p>
      </section>` : ''}
    <section class="lesson"><div class="kicker">Next round</div><h2>Change one decision</h2><p>${challenge}</p>
    ${link('reports','Compare daily results →','text-link')}</section></div>
    <p class="muted">Decisions are closed. Trends and their CSV exports use midnight closes. These results include activity through the final hour.</p>`;
}

function studentBrief(visible) {
  const c = company(), done = ['completed','archived'].includes(state.status), orders = visible('orders'), stock = visible('supply');
  const ready = stock ? c.inventory.panel.qty : 0, open = orders ? total(c.orders, 'remaining') : 0;
  let title = 'Explore your supply chain', prompt = 'Follow a customer order from the first offer to final payment.', target = 'help', label = 'Read the guide';
  if (done) {
    title = orders && c.demandUnits ? number(c.received) + ' of ' + number(c.demandUnits) + ' units reached customers' : 'Review your final results';
    prompt = orders && c.demandUnits ? number(100 * c.received / c.demandUnits) + '% of ordered units arrived by the finish. Check delivery performance to see how many orders met their promise.' : orders && c.dispatched > c.received
      ? number(c.dispatched - c.received) + ' units were still in transit. How would an earlier dispatch have changed service and cost?'
      : 'Compare profit with emissions. Which decision would you change next time?';
    target = orders ? 'report-servicePerformance' : 'reports'; label = orders ? 'Review delivery performance' : 'Explore results';
  } else if (state.course?.waiting) {
    title = 'Your team has finished this phase';
    prompt = 'While the class catches up, compare your profit and carbon footprint.';
    target = 'reports'; label = 'Review trends';
  } else if (orders && open && (!stock || ready)) {
    title = stock ? number(Math.min(open, ready)) + ' units available to dispatch' : number(open) + ' units awaiting dispatch';
    prompt = (stock ? number(open) + ' units on open orders. ' : '') + 'Check due dates, then compare delivery cost and carbon before you ship.';
    target = 'orders'; label = 'Review orders';
  } else if (orders && open && stock) {
    title = 'No finished stock left';
    prompt = number(open) + ' units still need to ship. Check which components limit your next production run.';
    target = 'inventory'; label = 'Check inventory';
  } else if (orders) {
    title = 'Review your sales offers';
    prompt = 'No orders are waiting for dispatch. Can you promise a shorter delivery time without raising shipping costs?';
    target = 'offers'; label = 'Compare offers';
  } else if (stock) {
    title = 'Check your production inputs';
    prompt = 'Which component will run out first? Compare your stock with incoming deliveries.';
    target = 'inventory'; label = 'Check inventory';
  }
  const link = (id, text, cls = '') => button(Object.hasOwn(studentPanels, id) ? 'open-workspace-panel' : 'nav', text, id, cls);
  const measures = [
    visible('finance') && ['Net profit', money(c.profit), 'report-income', 'finance'],
    stock && ['Ready to ship', number(ready) + ' units', 'inventory', 'supply'],
    !done && orders && ['Received by customers', number(c.received) + ' units', 'report-servicePerformance', 'truck'],
    visible('energy') && ['Carbon footprint', number(c.emissions) + ' kg CO₂e', 'report-energy', 'energy']
  ].filter(Boolean);
  const gap = c.dispatched - c.received;
  const panes = [...openPanels].filter(id => studentPanelVisible(id, visible));
  return `<section class="brief"><div><div class="kicker">${done ? 'Final reflection' : 'Next decision'}</div>
    <h2>${title}</h2><p>${prompt}</p>${link(target, label + ' &nbsp; →', 'brief-action')}</div>${landscape()}</section>
    ${!done && page === 'overview' && panes.length ? link('workspace', 'Return to open panels (' + panes.length + ') →', 'text-link resume') : ''}
    <div class="pulse">${measures.map(([name, value, id, glyph]) => link(id, `<span>${icon(glyph, workspaceIcons[glyph])}${name}</span><strong>${value}</strong>`, 'measure')).join('')}</div>
    ${done ? closingLessons(c, orders, stock, visible, link) : orders ? `<section class="journey"><div><h2>Order journey</h2><div class="stages">${[['Ordered', c.demandUnits], ['Dispatched', c.dispatched], ['Received', c.received]].map(([name, value]) => `<div>${name}<strong>${number(value)}</strong></div>`).join('')}</div></div>
    <div class="lesson"><div class="kicker">Service insight</div><p>${gap > 0 ? number(gap) + ' units in transit. Dispatch moves stock, but only arrival counts toward customer service.' : open ? 'A dispatch clears your queue. An order counts as on time only if every unit arrives in the promised window.' : 'A faster delivery promise can attract orders. Can your production and transport plans keep up?'}</p>
    ${link('report-servicePerformance', 'Check delivery performance →', 'text-link')}</div></section>` : ''}
    ${c.notices.length ? `<details class="feedback"><summary>Recent feedback</summary>${c.notices.slice(-4).reverse().map(n => `<p><small>${simDate(n.hour)}</small> &nbsp; ${esc(unitText(n.text))}</p>`).join('')}</details>` : ''}`;
}

function landscape() {
  const turbine = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})" fill="#fcffef"><path d="M-1 0h2l3 112h-8Z"/>${[0,120,240].map(a => `<path transform="rotate(${a + 14})" d="M0 0Q-7-22 0-60L2-13Z"/>`).join('')}<circle r="4"/></g>`;
  return `<svg class="landscape" viewBox="0 0 490 260" aria-hidden="true">
    <circle cx="340" cy="104" r="77" fill="#ffce77"/>
    <path fill="#8ad6be" d="M0 205Q85 142 201 161T490 107V260H0Z"/>
    ${turbine(180,108,.68)}${turbine(249,82,1.02)}${turbine(428,96,.8)}
    <path fill="#42ae91" d="M10 250Q130 127 306 162T490 154V260H10Z"/>
    <path fill="#167663" d="M0 260Q140 178 261 194T490 175V260Z"/>
    <path fill="#114945" d="M55 260Q190 208 490 221V260Z"/>
    <path d="M152 260Q300 220 490 233" stroke="#abdacc" stroke-width="2" stroke-dasharray="16 14" fill="none"/>
    <g transform="translate(293 162)"><rect width="91" height="46" rx="4" fill="#fff9df"/><path fill="#ffc058" d="M94 11h20l15 19v18H94Z"/><path fill="#155350" d="M99 16h13l10 14H99Z"/><path stroke="#103f40" stroke-width="6" d="M0 49h130"/><path stroke="#d6e7d8" stroke-width="3" d="M9 7v32m8-32v32m8-32v32m8-32v32m8-32v32m8-32v32m8-32v32m8-32v32m8-32v32m8-32v32"/>
    ${[16,38,108].map(x => `<circle cx="${x}" cy="51" r="10" fill="#102f35"/><circle cx="${x}" cy="51" r="4" fill="#ddd"/>`).join('')}</g></svg>`;
}


function studentWorkspace(visible) {
  const panels = [...openPanels].filter(id => studentPanelVisible(id, visible));
  if (!panels.length) return '<p class="empty">Choose a tool from the menu to open its panel here.</p>';
  return '<div class="student-panels" data-view-key="student-panels">' + panels.map(id => {
    const [label, , renderPanel] = studentPanels[id];
    return '<section class="student-pane" data-pane-id="' + id + '" data-view-key="pane-' + id + '" aria-labelledby="pane-' + id + '"><div class="pane-title" title="Drag onto the left or right side to compare, or the top or bottom to stack"><h2 id="pane-' + id + '" tabindex="-1">' + label + '</h2><div class="pane-controls">' +
      '<button type="button" data-action="pane-earlier" data-id="' + id + '" aria-label="Move ' + label + ' earlier" title="Move earlier">←</button>' +
      '<button type="button" data-action="pane-later" data-id="' + id + '" aria-label="Move ' + label + ' later" title="Move later">→</button>' +
      '<button type="button" data-action="pane-wide" data-id="' + id + '" aria-label="Expand ' + label + ' to full width" title="Full width">↔</button>' +
      '<button type="button" data-action="pane-reset" data-id="' + id + '" aria-label="Reset ' + label + ' size" title="Reset size">↺</button>' +
      '<button type="button" data-action="close-panel" data-id="' + id + '" aria-label="Close ' + label + '">×</button></div>' +
      '</div><div class="pane-content" data-view-key="pane-content">' + renderPanel() + '</div>' +
      '<div class="pane-resize pane-resize-right" data-pane-resize="width" role="separator" aria-orientation="vertical" tabindex="0" aria-label="Resize ' + label + ' width with left and right arrows"></div>' +
      '<div class="pane-resize pane-resize-bottom" data-pane-resize="height" role="separator" aria-orientation="horizontal" tabindex="0" aria-label="Resize ' + label + ' height with up and down arrows"></div>' +
      '<div class="pane-resize pane-resize-corner" data-pane-resize="both" role="button" tabindex="0" aria-label="Resize ' + label + ' with arrow keys" title="Drag to resize">◢</div></section>';
  }).join('') + '</div>';
}
function paneLayoutStyle(id) {
  const layout = panelLayouts.get(id) || {};
  if (layout.half && !layout.full) return '--pane-width:max(280px, calc(50% - 8px));' + (layout.height ? 'height:' + layout.height + 'px;' : '');
  const full = layout.full || (!layout.width && ['orders', 'shipments', 'logistics', 'offers', 'events', 'replenishment', 'production', 'finance', 'energy', 'messages', 'suppliers', 'inventory', 'banking', 'energySuppliers', 'investments'].includes(id)) || (!layout.width && id.startsWith('report-'));
  return '--pane-width:' + (full ? '100%' : (layout.width || 560) + 'px') + ';' + (layout.height ? 'height:' + layout.height + 'px;' : '');
}
function applyPaneLayout(pane) {
  // Apply through CSSOM so strict style-src CSP also permits restored sizes.
  pane.style.cssText = paneLayoutStyle(pane.dataset.paneId);
}
function constrainPaneSize(width, height, available) {
  const maxWidth = Math.max(1, available);
  return { width: Math.round(Math.min(maxWidth, Math.max(Math.min(280, maxWidth), width))), height: Math.round(Math.max(180, Math.min(1600, height))) };
}
function updatePaneSize(pane, width, height, dimensions) {
  const id = pane.dataset.paneId, size = constrainPaneSize(width, height, pane.parentElement.clientWidth), saved = panelLayouts.get(id) || {};
  if (dimensions !== 'height') { saved.width = size.width; saved.full = false; saved.half = false; pane.style.setProperty('--pane-width', size.width + 'px'); }
  if (dimensions !== 'width') { saved.height = size.height; pane.style.height = size.height + 'px'; }
  panelLayouts.set(id, saved);
}
function reorderWorkspacePanel(id, target, after = false) {
  const order = [...openPanels];
  if (id === target || !order.includes(id) || !order.includes(target)) return;
  order.splice(order.indexOf(id), 1); order.splice(order.indexOf(target) + (after ? 1 : 0), 0, id);
  openPanels.clear(); order.forEach(id => openPanels.add(id));
  const container = root.querySelector('.student-panels');
  // Move existing nodes, preserving in-progress form values and focus.
  order.forEach(id => { const pane = root.querySelector('[data-pane-id="' + id + '"]'); if (pane) container.append(pane); });
  refreshPanelRows(container);
  rememberWorkspaceView();
}
document.addEventListener('pointerdown', event => {
  const handle = event.target.closest?.('[data-pane-resize]');
  if (!handle || event.button !== 0) return;
  const pane = handle.closest('.student-pane'), bounds = pane.getBoundingClientRect();
  activePaneResize = { pane, handle, pointerId: event.pointerId, x: event.clientX, y: event.clientY, width: bounds.width, height: bounds.height, dimensions: handle.dataset.paneResize };
  handle.setPointerCapture(event.pointerId); pane.classList.add('pane-resizing'); event.preventDefault();
});
document.addEventListener('pointermove', event => {
  const resize = activePaneResize;
  if (!resize || event.pointerId !== resize.pointerId) return;
  updatePaneSize(resize.pane, resize.width + event.clientX - resize.x, resize.height + event.clientY - resize.y, resize.dimensions);
});
for (const eventName of ['pointerup', 'pointercancel']) document.addEventListener(eventName, event => {
  if (!activePaneResize || event.pointerId !== activePaneResize.pointerId) return;
  activePaneResize.pane.classList.remove('pane-resizing'); activePaneResize = null; rememberWorkspaceView();
});
document.addEventListener('keydown', event => {
  const handle = event.target.closest?.('[data-pane-resize]');
  if (!handle || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  const pane = handle.closest('.student-pane'), bounds = pane.getBoundingClientRect(), step = event.shiftKey ? 80 : 20;
  updatePaneSize(pane, bounds.width + (event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0), bounds.height + (event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0), handle.dataset.paneResize);
  rememberWorkspaceView();
});
function panelDropEdge(rect, x, y, available) {
  const band = Math.min(60, rect.height / 4);
  if (y <= rect.top + band) return 'above';
  if (y >= rect.bottom - band) return 'below';
  const fraction = (x - rect.left) / rect.width;
  if (available >= 576 && (fraction < .33 || fraction > .67)) return fraction < .5 ? 'left' : 'right';
  return y < rect.top + rect.height / 2 ? 'above' : 'below';
}
function dockPanel(source, target, edge) {
  const side = edge === 'left' || edge === 'right';
  const after = edge === 'right' || edge === 'below';
  for (const pane of [source, target]) {
    const id = pane.dataset.paneId, layout = panelLayouts.get(id) || {};
    layout.rowStart = !side || pane === (after ? target : source);
    if (side) { layout.half = true; layout.full = false; delete layout.width; }
    panelLayouts.set(id, layout);
    applyPaneLayout(pane);
  }
  reorderWorkspacePanel(source.dataset.paneId, target.dataset.paneId, after);
}
function refreshPanelRows(container) {
  if (!container?.querySelectorAll) return;
  for (const separator of container.querySelectorAll('.pane-row-break')) separator.remove();
  for (const pane of container.querySelectorAll('.student-pane')) {
    if (pane.previousElementSibling && panelLayouts.get(pane.dataset.paneId)?.rowStart) {
      const separator = document.createElement('div');
      separator.className = 'pane-row-break';
      pane.before(separator);
    }
  }
}
function previewPanelDrop(drag) {
  if (drag.target) delete drag.target.dataset.drop;
  drag.target = null;
  let distance = Infinity;
  for (const pane of drag.pane.parentElement.querySelectorAll('.student-pane')) {
    if (pane === drag.pane) continue;
    const rect = pane.getBoundingClientRect();
    const gap = Math.hypot(Math.max(0, rect.left - drag.x, drag.x - rect.right),
      Math.max(0, rect.top - drag.y, drag.y - rect.bottom));
    if (gap >= distance) continue;
    distance = gap;
    drag.target = pane;
    drag.edge = panelDropEdge(rect, drag.x, drag.y, pane.parentElement.clientWidth);
  }
  if (drag.target) drag.target.dataset.drop = drag.edge;
}
function scrollPanelDrag() {
  const drag = draggingPanel;
  if (!drag?.moving || !drag.pane.isConnected) return;
  const delta = drag.y < 48 ? -14 : drag.y > window.innerHeight - 48 ? 14 : 0;
  if (delta) {
    window.scrollBy(0, delta);
    previewPanelDrop(drag);
  }
  drag.frame = requestAnimationFrame(scrollPanelDrag);
}
function finishPanelDrag(commit) {
  const drag = draggingPanel;
  if (!drag) return;
  draggingPanel = null;
  if (drag.frame) cancelAnimationFrame(drag.frame);
  drag.pane.classList.remove('pane-dragging');
  if (drag.target) delete drag.target.dataset.drop;
  if (commit && drag.moving && drag.pane.isConnected && drag.target?.isConnected) {
    dockPanel(drag.pane, drag.target, drag.edge);
  }
}
document.addEventListener('pointerdown', event => {
  const title = event.target.closest?.('.pane-title');
  if (!title || event.button !== 0 || !event.isPrimary || activePaneResize || draggingPanel || event.target.closest('.pane-controls')) return;
  const pane = title.closest('.student-pane');
  if (!pane || pane.parentElement.querySelectorAll('.student-pane').length < 2) return;
  draggingPanel = { pane, pointerId: event.pointerId, x: event.clientX, y: event.clientY };
  title.setPointerCapture(event.pointerId);
  event.preventDefault();
});
document.addEventListener('pointermove', event => {
  const drag = draggingPanel;
  if (!drag || drag.pointerId !== event.pointerId) return;
  if (!drag.moving && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
  drag.x = event.clientX; drag.y = event.clientY;
  if (!drag.moving) {
    drag.moving = true;
    drag.pane.classList.add('pane-dragging');
    drag.frame = requestAnimationFrame(scrollPanelDrag);
  }
  previewPanelDrop(drag);
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) document.addEventListener(type, event => {
  if (draggingPanel?.pointerId === event.pointerId) finishPanelDrag(type === 'pointerup');
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') finishPanelDrag(false);
});
// Preserve only ephemeral reading position, never simulation/authentication data
// or form values. Identity comes from explicit keys, not changing row indexes.
let renderedInteractionScope = null, renderedInteractionRoot = null;
function interactionScope() {
  return JSON.stringify([backend, sessionId, !!solo, !!testRoom, actor?.id, actor?.role,
    actor?.companyId, preview, company()?.id, page, channel, report, reportRange,
    [...selectedCompanies].sort(), [...openPanels].sort()]);
}
function interactionNodes() {
  const nodes = new Map();
  for (const element of root.querySelectorAll('[data-view-key], [id], [name], [data-action], summary')) {
    const parts = [];
    for (let node = element; node && node !== root; node = node.parentElement) {
      const key = node.getAttribute('data-view-key'), id = node.getAttribute('id');
      if (key !== null) parts.push(['key', key]);
      else if (id) parts.push(['id', id]);
      else if (node === element) {
        const action = node.getAttribute('data-action'), name = node.getAttribute('name');
        if (action) parts.push(['action', action, node.getAttribute('data-id') || '']);
        else if (name) parts.push(['control', node.tagName, name]);
        else if (node.tagName === 'SUMMARY' && node.parentElement?.hasAttribute('data-view-key')) parts.push(['summary']);
        else break;
      }
    }
    if (!parts.length) continue;
    const key = JSON.stringify(parts);
    // An ambiguous control is safer to leave unfocused than to target a peer.
    nodes.set(key, nodes.has(key) ? null : element);
  }
  return nodes;
}
function captureInteraction(scope) {
  if (!root.querySelectorAll || scope !== renderedInteractionScope || root.firstElementChild !== renderedInteractionRoot) return null;
  const snapshot = { scope, details: [], scroll: [], focus: null, documentScroll: null };
  for (const [key, element] of interactionNodes()) {
    if (!element) continue;
    if (element.tagName === 'DETAILS') snapshot.details.push([key, element.open]);
    if (element.scrollLeft || element.scrollTop) snapshot.scroll.push([key, element.scrollLeft, element.scrollTop]);
    // A successful inline submission replaces its form. Refocusing the new
    // form would make the draft guard defer subsequent live updates forever.
    if (element === document.activeElement && !element.closest('form')) snapshot.focus = key;
  }
  if (document.scrollingElement) snapshot.documentScroll = [document.scrollingElement.scrollLeft, document.scrollingElement.scrollTop];
  return snapshot;
}
function restoreInteraction(snapshot, scope) {
  if (!snapshot || snapshot.scope !== scope) return;
  const nodes = interactionNodes();
  for (const [key, open] of snapshot.details) { const element = nodes.get(key); if (element?.tagName === 'DETAILS') element.open = open; }
  const focus = nodes.get(snapshot.focus);
  if (focus && !focus.disabled && !focus.closest('form')) focus.focus?.({ preventScroll: true });
  for (const [key, left, top] of snapshot.scroll) { const element = nodes.get(key); if (element) { element.scrollLeft = left; element.scrollTop = top; } }
  if (snapshot.documentScroll && document.scrollingElement) {
    [document.scrollingElement.scrollLeft, document.scrollingElement.scrollTop] = snapshot.documentScroll;
  }
}
function render() {
  expandedWorkspaceMenu = null;
  if (testRoom && testAccessClosed) return showTestAccessClosed();
  if (!state) return user?.role === 'instructor' && page === 'sessions' ? renderAdminHome() : user ? renderLobby() : renderWelcome();
  if (isTeacher()) {
    if (preview && !state.companies.some(c => c.id === preview)) preview = undefined;
    selectedCompanies = new Set([...selectedCompanies].filter(id => state.companies.some(c => c.id === id)));
  }
  const c = company(), admin = isTeacher();
  const visible = workspaceFeatureVisible;
  if ((!admin && ['admin','debrief'].includes(page)) || !visible(page) || (!admin && page === 'workspace' && ![...openPanels].some(id => studentPanelVisible(id, visible)))) page = 'overview';
  const scope = interactionScope(), interaction = captureInteraction(scope);
  const student = !admin && c;
  const instructorLinks = admin ? ['admin','overview','reports','debrief','messages'].map(id =>
    button('nav', id === 'overview' ? 'Monitor' : pages[id], id, page === id && !preview ? 'small primary' : 'small')
  ).join('') : '';
  const heading = admin ? teachingHeader() : studentHeader();
  const access = `${!admin && !solo && !testRoom ? `<div class="toolbar" aria-label="Classroom access">${button('join', 'Join another class', '', 'small')}${button('sessions', 'Switch session', '', 'small')}</div>` : ''}`;
  root.innerHTML = `<div class="layout${student ? ' student-view' : ' faculty-view'}">${!admin || preview ? workspaceNavigation(admin, visible) : ''}<div class="workspace"><header class="topbar"><div class="breadcrumb">${student ? `<strong>${esc(c.name)}</strong> &nbsp; / &nbsp; ${esc(state.name)}` : `Workspace &nbsp; / &nbsp; <strong>${pages[page] || "Decision workspace"}</strong>`}</div><div class="top-actions">${user?.role === 'instructor' ? button('sessions', 'All sessions', '', 'small') : ''}${accountControls(actor)}</div></header>${testRoom ? `<div class="mode-banner"><span><strong>Saved test session</strong> · ${esc(actor.name)} · Saved in this browser profile. Close tabs and return later; delete only when finished.</span>${admin ? button('test-students', 'Open test student tabs') + button('test-end', 'Delete test session') : ''}${button('test-leave', 'Leave test')}</div>` : solo ? `<div class="mode-banner"><span><strong>Solo sandbox</strong> · ${solo.isTest ? 'Private test round · changes are discarded when you leave.' : 'Saved on this device.'}</span>${button('switch-solo', admin ? 'Play a company' : 'Instructor view')}</div>` : health?.demo ? '<div class="mode-banner"><span><strong>Local classroom demo</strong> · Synthetic accounts share durable server state. Demo sign-in is enabled on this computer.</span></div>' : ''}<main id="content" class="content">${connectionNotice()}${heading}${admin ? `<div class="toolbar instructor-toolbar control-toolbar" aria-label="Instructor controls"><nav class="instructor-links" aria-label="Instructor pages">${instructorLinks}</nav>${page === 'debrief' ? '' : select('preview', 'Read-only preview', [['', 'All companies'], ...state.companies.map(x => [x.id, x.name])], preview || '')}</div>` : ''}${page === "workspace" ? studentWorkspace(visible) : pageBody()}<div class="footer-note">${access}${button('nav', 'Help & guide', 'help', 'small')}<p>All amounts are simulated EUR · Emissions in kg CO₂e · Simulation dates use UTC · Live state at ${simDate(state.hour)} · Model v${state.schema}</p></div></main></div></div>`;
  for (const pane of root.querySelectorAll?.('.student-pane') || []) applyPaneLayout(pane);
  refreshPanelRows(root.querySelector?.('.student-panels'));
  rememberWorkspaceView();
  showPendingDecision();
  restoreInteraction(interaction, scope);
  renderedInteractionScope = scope; renderedInteractionRoot = root.firstElementChild;
}
function pageBody() {
  if (page === 'help') return helpPage();
  if (page === 'admin') return adminPage();
  if (page === 'debrief') return debriefPage();
  if (page === 'reports') return reportsPage();
  if (page === 'messages') return messagesPage();
  if (!company()) return instructorOverview();
  if (!isTeacher() && page === 'overview') return studentBrief(workspaceFeatureVisible);
  return ({ overview: overviewPage, orders: ordersPage, supply: supplyPage, production: productionPage, finance: financePage, energy: energyPage })[page]();
}
function chart(metricName, unit, { selected = false, range = 30 } = {}) {
  const snaps = reportSnapshots(range);
  if (!snaps.length) return '<p class="empty">The first chart point appears at the next daily close. Live operations are already available.</p>';
  const companies = state.companies.filter(c => !selected || !selectedCompanies.size || selectedCompanies.has(c.id));
  const series = companies.map(c => ({ ...c, color: state.companies.findIndex(x => x.id === c.id) % 12, values: snaps.map((snap, index) => {
    const row = snap.companies.find(x => x.id === c.id), prior = state.snapshots.find(x => x.hour === snap.hour - 24)?.companies.find(x => x.id === c.id);
    if (metricName === 'dailySales') return (row?.revenue || 0) - (prior?.revenue || 0);
    if (metricName === 'dailyProduction') return (row?.production || 0) - (prior?.production || 0);
    return row?.[metricName] || 0;
  }) }));
  const raw = series.flatMap(x => x.values), scale = unit === 'EUR' ? 100 : 1;
  let min = Math.min(0, ...raw) / scale, max = Math.max(1, ...raw) / scale; if (max === min) max++;
  const x = i => 62 + i * 520 / Math.max(1, snaps.length - 1), y = val => 204 - (val / scale - min) / (max - min) * 174;
  const grid = Array.from({ length: 5 }, (_, i) => { const val = min + (max - min) * i / 4, at = 204 - i * 43.5; return `<line class="gridline" x1="62" x2="590" y1="${at}" y2="${at}"/><text text-anchor="end" x="52" y="${at + 4}">${Math.abs(val) >= 1000 ? `${(val / 1000).toFixed(1)}k` : number(val)}</text>`; }).join('');
  return `<div class="chart-scroll" data-view-key="${esc('chart:' + metricName)}" role="region" aria-label="Time series chart"><svg class="chart" viewBox="-20 -6 660 252" role="group" aria-label="${esc(metricName)} in ${unit}, daily snapshots. Hover, tap, or focus a point for its value. Exact values are available in Reports data tables."><text x="10" y="13">${unit}</text>${grid}${series.map(serie => `<polyline class="chart-line color-${serie.color}" points="${serie.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"/>${serie.values.map((v, i) => `<circle class="chart-point c${serie.color}" data-view-key="${esc('point:' + serie.id + ':' + snaps[i].hour)}" tabindex="0" role="img" aria-label="${esc(serie.name)} · ${simDate(snaps[i].hour)} · ${unit === 'EUR' ? exactMoney(v) : number(v / scale) + ' ' + esc(unit)}" r="3" cx="${x(i)}" cy="${y(v)}"></circle>`).join('')}`).join('')}${[...new Set([0, Math.floor((snaps.length - 1) / 2), snaps.length - 1])].map(i => `<text text-anchor="middle" x="${x(i)}" y="230">${simDate(snaps[i].hour).split(',')[0]}</text>`).join('')}</svg><div class="chart-tooltip" role="status" hidden></div></div><div class="chart-legend">${series.map(c => `<span><i class="legend-dot c${c.color}"></i>${esc(c.name)}</span>`).join('')}</div>`;
}

function hideChartTooltip(chart) {
  chart.querySelector('.chart-tooltip').hidden = true;
  chart.querySelectorAll('.chart-point.is-highlighted').forEach(point => point.classList.remove('is-highlighted'));
}
function showChartTooltip(point) {
  const chart = point.closest('.chart-scroll'), tooltip = chart.querySelector('.chart-tooltip');
  chart.querySelectorAll('.chart-point.is-highlighted').forEach(other => other.classList.remove('is-highlighted'));
  point.classList.add('is-highlighted');
  tooltip.textContent = point.getAttribute('aria-label');
  tooltip.hidden = false;
}
function chartPointAt(event) {
  const chart = event.target.closest?.('.chart-scroll');
  if (!chart) return;
  let nearest, distance = Infinity;
  chart.querySelectorAll('.chart-point').forEach(point => {
    const box = point.getBoundingClientRect();
    const d = Math.hypot(event.clientX - box.x - box.width / 2, event.clientY - box.y - box.height / 2);
    if (d < distance) { nearest = point; distance = d; }
  });
  if (nearest && distance <= 28) showChartTooltip(nearest);
  else hideChartTooltip(chart);
}
document.addEventListener('pointermove', event => { if (event.pointerType !== 'touch') chartPointAt(event); });
document.addEventListener('click', chartPointAt);
document.addEventListener('pointerout', event => {
  const chart = event.target.closest?.('.chart-scroll');
  if (chart && !chart.contains(event.relatedTarget)) hideChartTooltip(chart);
});
document.addEventListener('focusin', event => {
  if (event.target.matches?.('.chart-point')) showChartTooltip(event.target);
});
document.addEventListener('focusout', event => {
  const chart = event.target.closest?.('.chart-scroll');
  if (chart && !chart.contains(event.relatedTarget)) hideChartTooltip(chart);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') document.querySelectorAll('.chart-scroll').forEach(hideChartTooltip);
});

function pendingEvents(limit = 6) {
  const events = state.events.filter(e => e.status === 'pending' && (!company() || e.companyId === company().id)).sort((a, b) => a.at - b.at).slice(0, limit);
  return events.length ? `<div class="timeline">${events.map(e => `<div class="timeline-item"><strong>${esc(unitText(e.description))}</strong><small>${simDate(e.at)} · ${e.blocked ? esc(e.blocked) : 'Scheduled'}</small></div>`).join('')}</div>` : '<p class="empty">No pending events. Your next decision starts here.</p>';
}
function overviewPage() {
  const c = company(), open = total(c.orders, 'remaining'), inbound = total(c.purchases.filter(p => p.receivedAt === null), 'qty');
  return `<div class="metrics">${metric('Available cash', money(c.accounts.cash), 'Live · excludes locked deposits', 'finance')}${metric('Cumulative net profit', money(c.profit), 'Recognised revenue plus interest income, less costs', 'reports')}${metric('Ready to ship', number(c.inventory.panel.qty), `${number(open)} units in open orders`, 'supply')}${metric('Carbon footprint', `${number(c.emissions / 1000)} t`, 'Cumulative operational kg CO₂e / 1,000', 'energy')}</div><div class="split">${panel('Business performance', `Cumulative net profit · EUR · daily closes through ${state.snapshots.length ? simDate(state.snapshots.at(-1).hour) : 'no completed day'}`, chart('profit', 'EUR'), button('nav', 'All reports ↗', 'reports', 'small'))}${panel('Up next', 'Accepted decisions, scheduled outcomes', pendingEvents(4), button('events', 'View all', '', 'small'))}</div><div class="advice"><strong>${open > c.inventory.panel.qty ? 'Demand is ahead of your available stock.' : 'Your next move matters.'}</strong>${open > c.inventory.panel.qty ? `You have ${number(open)} units still to dispatch and ${number(c.inventory.panel.qty)} ready. Check material availability and production capacity before promising faster delivery.` : `Production is currently limited by: ${esc(c.lastBottleneck)}. Review your open orders, then compare the cost and carbon of your next shipment.`}</div><div class="grid2">${panel('Order journey', 'Cumulative units · dispatch is not customer receipt', `<div class="flow"><div><strong>${number(c.demandUnits)}</strong><span>Ordered</span></div><div><strong>${number(c.dispatched)}</strong><span>Dispatched</span></div><div><strong>${number(c.received)}</strong><span>Received</span></div></div>${table(['Latest order', 'Remaining', 'Promised'], c.orders.filter(o => o.remaining).slice(-3).reverse().map(o => [sortCell(esc(o.id), o.createdAt), sortCell(`${o.remaining} units`, o.remaining), sortCell(simDate(o.dueAt), o.dueAt)]), 'No open orders yet.')}`, button('nav', 'Manage orders ↗', 'orders', 'small'))}${panel('Decision feedback', 'The cause, the consequence, and when it happened', `<div class="timeline">${c.notices.slice(-3).reverse().map(n => `<div class="timeline-item"><strong>${esc(unitText(n.text))}</strong><small>${simDate(n.hour)} · ${esc(n.kind)}</small></div>`).join('') || '<p class="empty">Make a decision to see its feedback here.</p>'}</div>`)}</div>`;
}
function independentClock() {
  return state.course?.plan[state.course.index]?.mode === 'team';
}
function classTeams() {
  return state.companies.filter(c => c.id !== 'benchmark' && !c.id.startsWith('opponent-'));
}
function classActivity() {
  const teams = classTeams(), activity = new Map(teams.map(c => [c.id, { count:0, people:new Set() }]));
  for (const event of state.audit || []) {
    const row = activity.get(event.companyId);
    if (!row || event.role !== 'student' || !studentDecisionTypes.has(event.command?.type)) continue;
    row.count++;
    if (event.actorId) row.people.add(event.actorId);
  }
  return teams.map(c => ({...c, ...activity.get(c.id)}));
}
function teachingHeader() {
  const done = ['completed','archived'].includes(state.status);
  const title = {admin:'Session control', overview:'Student monitoring', reports:'Class reports', debrief:'Class debrief', messages:'Messages'};
  const name = preview && company() ? company().name + ' · Read-only preview' : title[page] || pages[page] || 'Workspace';
  const phase = state.course?.plan[state.course.index];
  const clock = (phase && page !== 'admin' && page !== 'debrief' ? esc(phaseNames[phase.id]) + ' · ' : '') +
    (independentClock() && !preview ? 'Independent clocks' : simDate(state.hour) + ' UTC');
  return `<div class="teaching-title"><div><div class="eyebrow">${esc(state.name)}</div><h1 tabindex="-1">${esc(name)}</h1></div>
    <div class="teaching-status"><strong>${done ? 'Session complete' : independentClock() && !preview ? 'Team play' : esc(state.status)}</strong> · ${clock}</div></div>
    ${page === 'admin' ? coursePanel(true) : ''}`;
}
function teachingSummary() {
  const teams = classActivity(), done = ['completed','archived'].includes(state.status);
  const active = teams.filter(c => c.count).length;
  const pending = state.events.filter(e => e.status === 'pending').length;
  const short = teams.filter(c => c.openUnits > c.inventory).length;
  const topic = done ? 'Session complete' : 'Class check-in';
  const heading = done ? 'Review the outcomes' : active + ' of ' + teams.length + ' teams have recorded decisions';
  const note = independentClock() ? 'Teams advance separately. Review their progress before ending independent play.' :
    done ? number(pending) + ' events remained at the cutoff. Compare results before discussing what teams would change.' :
    short ? short + (short === 1 ? ' team has' : ' teams have') + ' more units to dispatch than finished stock. Check the deadlines before intervening.' :
    'Finished stock covers current open units. Check whether routes can meet the promised delivery times.';
  return `<section class="class-brief">${decisionBrief('reports',topic,heading,note)}
    ${button('nav',done ? 'Open debrief →' : 'Monitor teams →',done ? 'debrief' : 'overview','brief-action')}</section>`;
}
function instructorOverview() {
  if (!isTeacher()) return '';
  const teams = classActivity(), teamMode = independentClock();
  const closed = ['completed','archived'].includes(state.status);
  const progress = state.course?.progress || [];
  const short = teams.filter(c => c.openUnits > c.inventory);
  const people = new Set(teams.flatMap(c => [...c.people]));
  const activity = teams.map((c,index) => {
    const gap = Math.max(0, c.openUnits - c.inventory);
    const lane = progress[index];
    const phase = lane && state.course.plan[lane.index];
    const label = teamMode ? !lane ? 'No progress yet' : phase?.mode === 'team' ? esc(phaseNames[phase.id]) + ' · ' + number(lane.hour) + ' / ' + number(phase.hours) + ' h' : 'Block finished' :
      gap ? number(gap) + ' units short' : c.openUnits ? 'Stock covers orders' : 'No open units';
    return [esc(c.name), c.people.size, c.count, sortCell(`<span class="team-signal${!teamMode && gap ? ' attention' : ''}">${label}</span>`,teamMode ? label : gap), button('preview','Preview',c.id,'small')];
  });
  const title = teamMode ? 'Compare team progress' : short.length ? short.length + (short.length === 1 ? ' team has a stock gap' : ' teams have a stock gap') : 'No finished stock gaps';
  const note = teamMode && closed ? 'Use Debrief for recorded outcomes. Teams may have stopped at different hours.' : teamMode ? 'Each team controls its own clock. Open a preview to inspect its current decisions.' : 'A gap means open units exceed finished stock. Ask when the next batch will be ready and which orders are due first.';
  return decisionBrief('orders','Teaching prompt',title,note) +
    `<div class="decision-stats"><div>Student companies<strong>${teams.length}</strong></div><div>Students with decisions<strong>${people.size}</strong></div><div>Accepted decisions<strong>${number(total(teams,'count'))}</strong></div></div>
    <section class="trend-plot team-table"><div class="trend-head"><h2>Team activity</h2>${button('roster','Companies & join codes','','small',!!solo)}</div>
    <p class="form-note">Session totals count accepted student decisions. Reading, discussion and automatic actions do not appear here.</p>
    ${table(['Company','Contributors','Decisions',teamMode ? 'Phase progress' : 'Open units vs stock',''], activity)}
    </section>
    ${teamMode ? '' : decisionDetails('class-balances','Company finances and stock',table(['Company','Cash','Net profit','Ready stock','Open units','CO₂e (kg)'], state.companies.map(c => [esc(c.name),sortCell(money(c.cash),c.cash),sortCell(money(c.profit),c.profit),c.inventory,c.openUnits,sortCell(number(c.emissions),c.emissions)])))}
    ${decisionDetails('student-timing','Individual decisions and timestamps',studentActivityTable())}`;
}
function studentActivityTable() {
  if (!isTeacher()) return '';
  const people = decisionTiming();
  return panel('Student decisions','Students appear after their first accepted business decision. Times are UTC.',
    table(['Student','Latest company','Decisions','Last decision',''], people.map(p => [
      esc(p.name || p.id),esc(state.companies.find(c => c.id === p.companyId)?.name || '—'),p.entries.length,
      sortCell(p.latest == null ? 'Unknown' : new Date(p.latest).toISOString().replace('T',' ').slice(0,19),p.latest),
      button('decision-timing','View decisions',p.id,'small')
    ]),'No accepted student decisions yet.'),
    button('decision-timing-csv','Export decision timestamps','','small',!people.length));
}
let discussionPhase;
function discussionData() {
  const course = state.course;
  const phases = course?.plan.filter(p => course.results.some(r => r.phase === p.id)) || [];
  const phase = phases.find(p => p.id === discussionPhase) || phases.at(-1);
  const rows = phase ? course.results.filter(r => r.phase === phase.id && r.companyId !== 'benchmark' && !r.companyId.startsWith('opponent-')) :
    course ? [] : classTeams();
  return { phases, phase, rows };
}
function debriefPage() {
  if (!isTeacher()) return '';
  const { phases, phase, rows } = discussionData();
  const finished = ['completed','archived'].includes(state.status);
  const label = phase ? phaseNames[phase.id] : finished ? 'Final results' : 'Live results';
  if (!rows.length) return decisionBrief('reports','Discussion guide','Start with a prediction',
    'No team results have been recorded yet. Which decision could improve delivery service while increasing emissions? Revisit the prediction after the phase closes.') +
    button('nav','Check team progress','overview','small');
  const complete = rows.filter(r => !r.partial);
  const byProfit = [...complete].sort((a,b) => b.profit - a.profit);
  const high = byProfit[0], low = byProfit.at(-1);
  const contrast = high && high.profit !== low.profit;
  const headline = contrast ? exactMoney(high.profit - low.profit) + ' separates the highest and lowest profits' : 'Trace a decision to its outcome';
  const prompt = contrast ? 'Compare ' + esc(high.name) + ' with ' + esc(low.name) + '. Which decisions might explain the difference? Check volumes and costs before drawing conclusions.' :
    'Ask each team to name a decision, the result they expected and the evidence they found.';
  const carbon = contrast && high.emissions !== low.emissions ?
    esc(high.name) + ' recorded ' + precise(Math.abs(high.emissions - low.emissions)) + ' kg CO₂e ' + (high.emissions > low.emissions ? 'more' : 'less') + ' than ' + esc(low.name) + '. How much could output volume explain?' :
    'Which shipment or sourcing decision would you revisit to reduce emissions?';
  return `${phase ? '<div class="toolbar discussion-scope">' + select('discussion-phase','Recorded phase',phases.map(p => [p.id,phaseNames[p.id]]),phase.id) + '</div>' : ''}
    ${decisionBrief('reports',esc(label) + ' · Student companies',headline,prompt)}
    <div class="discussion-prompts"><article><div class="kicker">01 · Explain</div><h2>Follow the money</h2><p>Which cost changed your margin most? Find a figure that supports your answer.</p></article>
    <article><div class="kicker">02 · Compare</div><h2>Consider carbon</h2><p>${carbon}</p></article>
    <article><div class="kicker">03 · Retry</div><h2>Change one decision</h2><p>What would you change first? Predict how it would affect profit, delivery and emissions.</p></article></div>
    <section class="trend-plot team-table"><div class="trend-head"><h2>${esc(label)} · Company outcomes</h2>${button('discussion-csv','Export results CSV','','small')}</div>
    <p class="form-note">${phase ? 'Cumulative figures at each recorded cutoff. Partial results are excluded from comparisons.' : 'Figures through ' + simDate(state.hour) + ' UTC. Daily reports stop at the last midnight close.'}</p>
    ${table(['Company','Net profit',phase ? 'Units received' : 'Open units','CO₂e (kg)'],rows.map(r => [esc(r.name) + (r.partial ? ' (partial)' : ''),sortCell(exactMoney(r.profit),r.profit),phase ? r.received : r.openUnits,sortCell(precise(r.emissions),r.emissions)]))}
    </section>`;
}
function exportDiscussion() {
  if (!isTeacher()) return;
  const { phase, rows } = discussionData();
  csv('class-results.csv', [['Phase','Simulation hour','Company','Status','Net profit (EUR)',phase ? 'Units received' : 'Open units','Emissions (kg CO2e)'],
    ...rows.map(r => [phase ? phaseNames[phase.id] : 'Session', phase ? r.hour : state.hour, r.name, r.partial ? 'Partial' : phase ? 'Recorded' : state.status, r.profit / 100, phase ? r.received : r.openUnits, r.emissions])]);
}
function orderSummary(waiting) {
  const stock = company().inventory?.panel?.qty;
  const routes = state.catalog?.routes?.filter(r => r.enabled) || [];
  const minHours = Math.min(...routes.map(r => r.hours));
  const missed = waiting.filter(o => o.dueAt < state.hour).length;
  const due = waiting.filter(o => o.dueAt >= state.hour && o.dueAt <= state.hour + 24).length;
  const advice = !waiting.length ? 'Check deliveries to see which shipments have reached customers.' :
    ['completed','archived'].includes(state.status) ? 'These orders still had units awaiting dispatch at the end of the session.' :
    !routes.length ? 'No routes are enabled. Ask your instructor about transport options.' :
    stock === 0 ? 'No finished stock is available. Check which materials are limiting production.' :
    'The fastest route takes ' + number(minHours) + ' h before delays. Aim to arrive within the last 24 hours before the deadline.';
  return decisionBrief('orders', 'Customer orders', number(waiting.length) + (waiting.length === 1 ? ' order awaiting dispatch' : ' orders awaiting dispatch'), advice) +
    `<div class="decision-stats"><div>Finished stock<strong>${stock == null ? '—' : number(stock) + ' units'}</strong></div><div>Due within 24 h<strong>${number(due)}</strong></div><div>Past deadline<strong>${number(missed)}</strong></div></div>`;
}
function deliverySummary(c) {
  const moving = c.shipments.filter(s => s.receivedAt == null);
  const received = c.shipments.filter(s => s.receivedAt != null);
  const unpaid = received.filter(s => s.paidAt == null);
  const next = moving.reduce((a,b) => !a || a.expectedAt > b.expectedAt ? b : a, null);
  const note = next && ['completed','archived'].includes(state.status) ? 'These shipments had not reached customers when the session ended.' : !next ? 'Follow each shipment from dispatch to receipt and payment.' :
    next.expectedAt <= state.hour ? 'A shipment has reached its estimated arrival time. Check delivery notes for delays.' :
    'Next estimated arrival · ' + simDate(next.expectedAt) + '. Carrier delays can change this time.';
  return decisionBrief('orders', 'Delivery tracking', number(total(moving, 'qty')) + (total(moving, 'qty') === 1 ? ' unit in transit' : ' units in transit'), note) +
    `<div class="decision-stats"><div>Received by customers<strong>${number(total(received, 'qty'))} units</strong></div><div>Received, awaiting payment<strong>${number(unpaid.length)} ${unpaid.length === 1 ? 'shipment' : 'shipments'}</strong></div><div>Paid shipments<strong>${number(received.length - unpaid.length)}</strong></div></div>`;
}
function deliveryWorkspace() {
  return ordersPanel(true) + decisionDetails('assistant', 'Dispatch assistant', dispatchAssistantPanel()) +
    decisionDetails('delivery-notes', 'Delivery notes', businessUpdatesPanel(true));
}
function saleTiming() { return state.accounting?.revenueAt === 'dispatch' ? 'dispatch' : 'customer receipt'; }
function offersPanel(embedded = false) {
  const c = company();
  const headline = embedded ? decisionBrief('orders', 'Market offers', number(c.offers.filter(o => o.enabled).length) + ' of ' + c.offers.length + ' offers active', 'Shorter promises can attract customers. Check the travel time you can afford before changing a promise.') : '';
  return headline + `${panel(embedded ? '' : 'Sales offers', 'One transparent offer per market. Editing affects future orders.', table(['Market', 'Price / unit', 'Quantity band', 'Delivery promise', 'Payment after receipt', ''], c.offers.map(o => [esc(state.catalog.markets.find(m => m.id === o.marketId)?.name), sortCell(exactMoney(o.price), o.price), sortCell(`${o.min}–${o.max}`, o.min), sortCell(`${o.delivery} h`, o.delivery), sortCell(`${o.payment} h`, o.payment), `<div class="table-actions">${o.enabled ? '<span class="badge">Active</span>' : '<span class="badge amber">Off</span>'}${button('offer', 'Edit', o.id, 'small', !permitted('offers'))}</div>`])))}`;
}
let showOrderHistory = false, reachableOnly = false, shipmentFilter = 'all', routeExample = 10;
function canArriveNow(order, routes) {
  return routes.some(r => r.enabled && state.hour + r.hours <= order.dueAt && state.hour + r.hours >= order.dueAt - 24);
}
function ordersPanel(embedded = false) {
  const c = company();
  const waiting = c.orders.filter(o => o.remaining).sort((a, b) => a.dueAt - b.dueAt);
  const canFocus = embedded && waiting.length > 0 && (waiting.length > 6 || waiting.length < c.orders.length) && permitted('offers');
  const focus = canFocus && !showOrderHistory;
  const eligible = focus && reachableOnly;
  const queue = eligible ? waiting.filter(o => canArriveNow(o, state.catalog.routes)) : waiting;
  const orders = focus ? queue.slice(0, 6) : c.orders.slice().reverse();
  const toggle = canFocus
    ? button('order-history', focus ? 'All orders (' + number(c.orders.length) + ')' : 'Earliest due', '', 'small') : '';

  const lead = embedded ? orderSummary(waiting) + '<div class="toolbar order-switch">' +
    '<strong>' + (eligible ? 'Within reach' : focus ? 'Earliest due' : 'Order history') + '</strong>' +
    (focus && state.catalog?.routes ? button('reachable-orders', eligible ? 'Earliest due' : 'Within reach', '', 'small') : '') + toggle +
    button('open-workspace-panel', 'Track deliveries →', 'shipments', 'small') + '</div>' : '';
  return lead + `${panel(embedded ? '' : 'Customer orders', eligible ? 'Up to six orders with a route estimated to arrive in the promised window if sent now. Check stock and delay risk.' : focus ? 'Showing up to six open orders. Each split shipment has its own freight fee.' : 'Split shipments keep the original price and promise.', table(['Order / market', 'Original', 'To dispatch', 'Received', 'Promised arrival', ''], orders.map(o => [sortCell(`<strong>${esc(o.id)}</strong><small>${esc(o.customer)} · ${exactMoney(o.price)} / unit</small>`, o.createdAt), o.originalQty, o.remaining, o.received, sortCell(`${simDate(o.dueAt)}${o.remaining && o.dueAt < state.hour ? '<small class="danger">Overdue</small>' : ''}`, o.dueAt), button('dispatch', 'Dispatch', o.id, 'small', !permitted('offers') || !o.remaining)]), eligible ? 'No routes currently meet the arrival window. Check the earliest due orders.' : 'No orders yet.'))}`;
}
function shipmentsPanel(embedded = false) {
  const c = company();
  const options = [['all','All shipments'],['moving','In transit'],['unpaid','Awaiting payment'],['paid','Paid']];
  const shipments = c.shipments.filter(sh => !embedded || shipmentFilter === 'all' ||
    (sh.receivedAt == null ? 'moving' : sh.paidAt == null ? 'unpaid' : 'paid') === shipmentFilter);
  const lead = embedded ? deliverySummary(c) + '<div class="toolbar order-switch">' +
    select('shipment-filter', 'Show deliveries', options, shipmentFilter) + button('open-workspace-panel','Customer orders →','orders','small') + '</div>' : '';
  const terms = saleTiming() === 'dispatch' ? 'Sales are recorded at dispatch. Payment terms start at customer receipt.' :
    'Sales are recorded when the customer receives the goods. Payment follows the agreed terms.';
  return lead + `${panel(embedded ? '' : 'Shipment history', terms, table(['Shipment', 'Quantity', 'Route', 'Dispatched', 'Customer receipt', 'Paid'], shipments.reverse().map(s => [`${esc(s.id)}<small>${esc(s.orderId)}</small>`, s.qty, esc(s.route), sortCell(simDate(s.dispatchedAt), s.dispatchedAt), sortCell(s.receivedAt === null ? `In transit<small>Estimate ${simDate(s.expectedAt)}</small>` : simDate(s.receivedAt), s.receivedAt), sortCell(s.paidAt === null ? 'Pending' : simDate(s.paidAt), s.paidAt)])))}`;
}
function dispatchAssistantPanel() {
  const c = company();
  return `${panel('Dispatch assistant', 'FIFO · cheapest feasible route, with a buffer for delay', `<p class="form-note">${esc(unitText(c.autoStatus.delivery || 'Not installed.'))}</p>`)}`;
}
function ordersPage() {
  return offersPanel() + ordersPanel() + shipmentsPanel() + dispatchAssistantPanel() + businessUpdatesPanel(true);
}
// Lead with the decision. Keep comparable numbers and the full records close by.
function decisionBrief(glyph, topic, headline, note) {
  return `<div class="decision-brief"><div class="decision-icon">${icon(glyph)}</div>
    <div><div class="kicker">${topic}</div><h3>${headline}</h3><p>${note}</p></div></div>`;
}
function decisionDetails(key, title, body) {
  return `<details class="decision-details" data-view-key="decision-${key}"><summary>${title}</summary>${body}</details>`;
}
function choiceCard(title, value, unit, facts, action, tag = '') {
  return `<section class="choice-card"><div class="choice-title"><h3>${title}</h3>${tag}</div>
    <div class="choice-number">${value} <small>${unit}</small></div>
    <dl>${facts.map(([label, fact]) => `<div><dt>${label}</dt><dd>${fact}</dd></div>`).join('')}</dl>
    ${action}</section>`;
}

let purchaseItem, tariffShift;
function supplierChoices() {
  const c = company(), recipe = productionRecipe(state);
  const items = Object.keys(recipe);
  const units = key => Math.floor(c.inventory[key].qty / recipe[key]);
  const item = items.includes(purchaseItem) ? purchaseItem : items.reduce((a, b) => units(b) < units(a) ? b : a);
  purchaseItem = item;
  const incoming = total(c.purchases.filter(p => p.item === item && p.receivedAt === null), 'qty');
  const tabs = items.map(key => `<button type="button" data-action="choose-component" data-id="${esc(key)}" aria-pressed="${key === item}">${esc(itemName(state, key))}</button>`).join('');
  const options = state.catalog.suppliers.filter(s => s.enabled && s.item === item);
  const cards = options.map(s => {
    const minimum = Math.ceil(s.min / s.lot) * s.lot;
    const available = s.stock >= minimum;
    return choiceCard(esc(s.name), exactMoney(s.price), 'per unit', [
      ['Order fee', exactMoney(s.fee)],
      ['Delivery', `${s.lead} h · ${s.reliability}% on time`],
      ['Carbon per unit', precise(s.carbon + s.freight) + ' kg CO₂e'],
      ['Minimum order', number(minimum) + (minimum === 1 ? ' unit' : ' units')],
      ['Supplier stock', number(s.stock)]
    ], button('purchase', available ? 'Review order →' : 'Below minimum', s.id, 'primary', !permitted('purchasing') || !available));
  }).join('');
  return `<div class="component-picker" role="group" aria-label="Component">${tabs}</div>
    ${decisionBrief('supply', 'Material supply', number(c.inventory[item].qty) + ' in stock · ' + number(incoming) + ' on order',
      'You need ' + recipe[item] + ' per finished unit. ' + (options.length > 1 ? 'Compare delivery time and emissions alongside the price.' : 'Check delivery time before you commit.'))}
    <div class="choice-grid">${cards || '<p>No suppliers are available for this component.</p>'}</div>`;
}

function inventoryPanel(embedded = false) {
  const c = company();
  const recipe = productionRecipe(state);
  const product = itemName(state, 'panel').toLowerCase();
  const incoming = new Map();
  const pending = c.purchases.filter(purchase => purchase.receivedAt === null)
    .sort((a, b) => a.expectedAt - b.expectedAt);
  const materialCapacity = () => {
    const limits = Object.entries(recipe).map(([key, needed]) => {
      const available = (c.inventory[key]?.qty ?? 0) + (incoming.get(key) ?? 0);
      return [key, Math.floor(available / needed)];
    });
    const buildable = Math.min(...limits.map(([, count]) => count));
    return { buildable, limiting: limits.filter(([, count]) => count === buildable).map(([key]) => key) };
  };
  const { buildable, limiting } = materialCapacity();
  const limitingNames = keys => keys.map(key => itemName(state, key)).join(', ');
  let forecast = { buildable, limiting };
  const deliveries = pending.map(purchase => {
    incoming.set(purchase.item, (incoming.get(purchase.item) ?? 0) + purchase.qty);
    const previous = forecast.buildable;
    forecast = materialCapacity();
    const extra = forecast.buildable - previous;
    const eta = purchase.expectedAt < state.hour ? '<small class="danger">Overdue</small>' : '';
    return [
      `${esc(purchase.id)}<small>${esc(purchase.supplier)}</small>`,
      sortCell(`${number(purchase.qty)} × ${itemName(state, purchase.item)}`, purchase.qty),
      sortCell(simDate(purchase.expectedAt) + eta, purchase.expectedAt),
      sortCell(extra ? '+' + number(extra) : '0', extra),
      sortCell(number(forecast.buildable), forecast.buildable),
      limitingNames(forecast.limiting)
    ];
  });
  const extra = forecast.buildable - buildable;
  const productCount = count => number(count) + ' ' + (count === 1 ? product : product.replace(/^pair of /, 'pairs of ') + (product.startsWith('pair of ') ? '' : 's'));
  const demand = state.features?.offers?.visible && c.orders ? total(c.orders, 'remaining') : null;
  const stockNote = demand === null ? 'Check which components limit the next production run.' :
    demand > c.inventory.panel.qty ? number(demand) + ' units await dispatch. You need ' + number(demand - c.inventory.panel.qty) + ' more to cover them.' :
    demand ? 'Current stock covers all ' + number(demand) + ' units waiting for dispatch.' : 'No orders are waiting for dispatch.';
  const buildSummary = decisionBrief('supply', 'Finished stock', number(c.inventory.panel.qty) + ' units ready to ship',
    stockNote) +
    `<div class="build-summary"><p class="inventory-build"><strong>${productCount(buildable)} from stock on hand</strong><span>Limiting: ${limitingNames(limiting)}</span></p>
    <p class="inventory-build"><strong>After incoming orders: ${productCount(forecast.buildable)} (${number(extra)} more)</strong><span>Limiting after receipt: ${limitingNames(forecast.limiting)}</span></p></div>`;
  const timeline = deliveries.length ? panel('Incoming deliveries', 'Expected times use the simulation clock. Orders with the same estimate are listed in purchase order.', table(['Purchase', 'Delivery', 'Expected arrival', 'Extra from delivery', 'Total buildable', 'Limiting components'], deliveries)) : '';
  const category = key => key === 'panel' ? 'finished' : 'component';
  const categories = [['finished', 'Finished'], ['component', 'Components']];
  const filters = embedded ? `<fieldset class="inventory-filters"><legend>Show stock</legend>${categories.map(([id, label]) => check('stock-' + id, label, inventoryCategories.has(id))).join('')}</fieldset>` : '';
  const rows = Object.keys(c.inventory).sort((a, b) => Number(b === 'panel') - Number(a === 'panel'))
    .filter(key => !embedded || inventoryCategories.has(category(key))).map(key => {
      const stock = c.inventory[key];
      const ordered = incoming.get(key);
      const type = category(key);
      return [
        sortCell(`<span class="stock-kind ${type}" aria-label="${type === 'finished' ? 'Finished' : 'Component'}">${type === 'finished' ? 'F' : 'C'}</span> ${itemName(state, key)}`, itemName(state, key)),
        sortCell(`<span class="nowrap"><strong>${number(stock.qty)}</strong> / ${number(stock.capacity)}</span>`, stock.qty),
        sortCell(Object.hasOwn(recipe, key) ? `<span class="quantity-status"><span>${number(recipe[key])}</span>${limiting.includes(key) ? '<span class="badge amber">Limiting</span>' : ''}</span>` : '—', recipe[key] ?? null),
        sortCell(stock.qty ? exactMoney(stock.value / stock.qty) : '—', stock.qty ? stock.value / stock.qty : null),
        sortCell(ordered ? number(ordered) : '—', ordered || 0),
        sortCell(stock.qty ? precise(stock.carbon / stock.qty) : '—', stock.qty ? stock.carbon / stock.qty : null)
      ];
    });
  const wasteAction = (solo || testRoom || health?.inventoryWriteOff) ? button('inventory-write-off', 'Write off stock', '', 'small', !permitted('purchasing') || !Object.values(c.inventory).some(stock => stock.qty > 0)) : '';
  return panel(embedded ? '' : 'Inventory', '', `${buildSummary}${filters}<div class="inventory-table">${table(['Item', 'Amount / capacity', `Needed / ${product}`, 'Avg cost / unit', 'Ordered', 'kg CO₂e / unit'], rows, 'Select Finished or Components to show stock.')}</div><p class="form-note inventory-note">Material estimates assume no stock is used before delivery. Excess storage costs €0.05 per unit per day.</p>`) +
    (timeline ? decisionDetails('incoming', 'Incoming deliveries (' + deliveries.length + ')', timeline) : '') +
    (wasteAction ? decisionDetails('write-off', 'Stock adjustments', wasteAction) : '');
}
function suppliersPanel(embedded = false) {
  const comparison = table(['Supplier / item', 'Unit price', 'Order fee', 'Lead / payment', 'Delivery accuracy', 'Component / freight CO₂e', 'Available / lot', 'Simulated ESG follow-up', ''], state.catalog.suppliers.filter(s => s.enabled).map(s => [`<strong>${esc(s.name)}</strong><small>${itemName(state, s.item)} · Origin: ${esc(sourcingOrigins[s.id] || "Unspecified")}</small>`, sortCell(exactMoney(s.price), s.price), sortCell(exactMoney(s.fee), s.fee), sortCell(`${s.lead} h / ${s.term} h<small>Payment after receipt</small>`, s.lead), sortCell(`${s.reliability}% on time<small>Up to ${s.maxDelay} h extra</small>`, s.reliability), sortCell(`${precise(s.carbon)} / ${precise(s.freight)} kg per unit<small>${precise(s.carbon + s.freight)} kg total per unit</small>`, s.carbon), sortCell(`${number(s.stock)}<small>Minimum ${s.min} · lot ${s.lot}</small>`, s.stock), esc(supplierEvidence(s)[3]), button('purchase', 'Order', s.id, 'small', !permitted('purchasing'))]));
  return '<div data-supplier-choices>' + supplierChoices() + '</div>' +
    decisionDetails('suppliers', 'All suppliers, payment terms & ESG evidence', '<p>Supplier stock is shared across companies.</p>' + comparison);
}
function routeCosts(qty) {
  const routes = state.catalog.routes.filter(r => r.enabled);
  if (!routes.length) return '<p class="empty">No transport routes are enabled.</p>';
  if (!Number.isSafeInteger(qty) || qty < 1 || qty > 1000000) return '<p role="status">Enter a whole number from 1 to 1,000,000 to compare routes.</p>';
  return '<div class="choice-grid">' + routes.map(r => choiceCard(esc(r.name), exactMoney(r.fixed + r.unit * qty), 'total freight', [
    ['Travel time', number(r.hours) + ' h'],
    ['With maximum delay', number(r.hours + r.maxDelay) + ' h'],
    ['Carrier reliability', number(r.reliability) + '%'],
    ['Transport emissions', precise(r.carbonFixed + r.carbonUnit * qty) + ' kg CO₂e'],
    ['Freight payment', r.term ? 'In ' + number(r.term) + ' h' : 'At dispatch']
  ], '')).join('') + '</div>';
}
function routePlanner() {
  const example = routeExample;
  return decisionBrief('orders', 'Transport options', 'Compare one shipment', 'A faster route can protect a deadline. Larger shipments spread the fixed fee across more units.') +
    `<div class="toolbar route-example"><label>Units in this example<input name="route-example" type="number" min="1" max="1000000" step="1" value="${example}"></label>
    <span class="form-note">Changing this quantity does not dispatch an order.</span></div>
    <div data-route-costs aria-live="polite">${routeCosts(example)}</div>` +
    decisionDetails('rates','Fixed fees, unit costs and emissions',logisticsPanel(false)) +
    (workspaceFeatureVisible('orders') ? button('open-workspace-panel','View customer orders →','orders','text-link') : '');
}
function logisticsPanel(embedded = false) {
  if (embedded) return routePlanner();
  return `${panel(embedded ? '' : 'Logistics services', 'Compare the enabled routes before dispatching a customer order.', table(['Route', 'Duration', 'Cost / shipment', 'Cost / unit', 'Delivery accuracy', 'Transport CO₂e'], state.catalog.routes.filter(r => r.enabled).map(r => [esc(r.name), sortCell(`${r.hours} h`, r.hours), sortCell(exactMoney(r.fixed), r.fixed), sortCell(exactMoney(r.unit), r.unit), sortCell(`${r.reliability}% on time<small>Up to ${r.maxDelay} h extra</small>`, r.reliability), sortCell(`${precise(r.carbonFixed)} kg / shipment<small>${precise(r.carbonUnit)} kg / unit</small>`, r.carbonFixed)]), 'No transport routes are enabled.'))}`;
}
function purchasesPanel(embedded = false) {
  const c = company();
  return `${panel(embedded ? '' : 'Purchase history', 'Committed → received → paid', table(['Purchase', 'Quantity', 'Landed cost', 'Expected', 'Receipt', 'Payment'], c.purchases.slice().reverse().map(p => [`${esc(p.id)}<small>${itemName(state, p.item)} · ${esc(p.supplier)}</small>`, p.qty, sortCell(exactMoney(p.cost), p.cost), sortCell(simDate(p.expectedAt), p.expectedAt), sortCell(p.receivedAt === null ? 'In transit' : simDate(p.receivedAt), p.receivedAt), sortCell(p.paidAt === null ? 'Pending' : simDate(p.paidAt), p.paidAt)])))}`;
}
function replenishmentPanel(embedded = false) {
  const c = company();
  const lead = embedded ? decisionBrief('supply','Automatic purchasing','When should you reorder?', 'Compare the stock you use during delivery time with the quantity you keep in reserve.') : '';
  return lead + `${panel(embedded ? '' : 'Replenishment policies', 'A policy includes available + incoming stock to avoid duplicate orders.', `<p class="form-note">${esc(c.autoStatus.purchasing || 'Install the replenishment assistant to automate your policies.')}</p>${table(['Item', 'Reorder at or below', 'Order quantity', 'State', ''], ['cell', 'frame', 'controller'].map(key => [itemName(state, key), c.reorder[key]?.point ?? '—', c.reorder[key]?.qty ?? '—', c.reorder[key]?.enabled ? 'Enabled' : 'Off', button('reorder', 'Set policy', key, 'small', !permitted('investments'))]))}`)}`;
}
function supplyPage() {
  return inventoryPanel() + suppliersPanel() + logisticsPanel() + purchasesPanel() + replenishmentPanel();
}
function shiftEstimate(workers, count) {
  const hours = count * 8;
  return `${hours} scheduled hours · ${exactMoney(workers * 1350 * hours)} in daily wages`;
}
let shiftDraft;
function scheduleKey(c) {
  return JSON.stringify([connectionScope(), actor?.id, c.id, state.course?.index, c.shifts]);
}
function updateSchedule(form) {
  const c = company();
  const shifts = [0, 1, 2].map(i => form.elements['shift' + i].checked);
  shiftDraft = shifts.some((on, i) => on !== c.shifts[i]) ? { key: scheduleKey(c), shifts } : undefined;
  form.querySelector('output').textContent = (shiftDraft ? 'Unsaved · ' : '') + shiftEstimate(c.workers, shifts.filter(Boolean).length);
}

function productionPage() {
  const c = company(), pending = state.events.find(e => e.companyId === c.id && e.type === 'shifts' && e.status === 'pending');
  const labels = ['12:00am–8:00am', '8:00am–4:00pm', '4:00pm–12:00am'];
  const describe = shifts => labels.filter((_, i) => shifts[i]).join(', ') || 'No shifts';
  if (pending || !permitted('production') || shiftDraft?.key !== scheduleKey(c)) shiftDraft = undefined;
  const selected = pending ? pending.data.shifts : shiftDraft?.shifts ?? c.shifts;
  const ceiling = Math.min(c.machines * 6, c.workers * 2);
  const recipe = Object.entries(productionRecipe(state)).map(([item, qty]) => qty + ' × ' + itemName(state, item)).join(', ');
  const schedule = `<section class="choice-card"><h3>Shift schedule</h3>
    <p class="form-note"><strong>Active schedule:</strong> ${describe(c.shifts)} UTC.</p>
    ${pending ? `<div class="pending-choice"><strong>Saved schedule pending: ${describe(selected)} UTC.</strong> Effective ${simDate(pending.at)}.</div>` : ''}
    <form id="shifts-form">${labels.map((time, i) => check('shift' + i, time, selected[i], !!pending || !permitted('production'))).join('')}
      <output aria-live="polite">${shiftDraft ? 'Unsaved · ' : ''}${shiftEstimate(c.workers, selected.filter(Boolean).length)}</output>
      ${button('submit', pending ? 'Shift change pending' : 'Save shift schedule', '', 'primary', !permitted('production') || !!pending)}
      <div class="error" role="alert"></div>
    </form></section>`;
  return decisionBrief('production', 'Last production hour', esc(c.lastBottleneck || 'Awaiting the first shift'),
    'Active shifts cost €13.50 per worker each hour, even when materials run out. Changes start at the next 8-hour boundary.') +
    `<div class="choice-grid">${schedule}${choiceCard('People & equipment', number(ceiling), 'units / hour at most', [
      [number(c.workers) + ' workers', number(c.workers * 2) + ' units / h'],
      [number(c.machines) + ' assembly lines', number(c.machines * 6) + ' units / h'],
      ['Output to date', number(c.production) + ' units'],
      ['Electricity per unit', precise(3 * c.efficiency) + ' kWh']
    ], `<p class="form-note">Staff changes take 48 h. New lines take 72 h.</p><div class="decision-actions">
      ${button('staff', 'Change staffing', '', '', !permitted('production'))}
      ${button('invest', 'Add assembly line', 'machine', '', !permitted('investments'))}</div>`)}
    </div>` +
    decisionDetails('recipe', 'Materials & output limits', `<p>Each ${itemName(state, 'panel').toLowerCase()} needs ${recipe}. Materials, storage space and cash can lower output below the staffing and machine limit.</p><p>Electricity used so far · ${number(c.energyKwh)} kWh</p>`) +
    decisionDetails('production', 'Daily production trend', chart('dailyProduction', 'units'));
}
function expenseBreakdown(ledger) {
  const totals = new Map();
  for (const entry of ledger) {
    if (!entry.lines.expense) continue;
    const category = entry.description.replace(/ [a-z]+-\d+$/, '');
    totals.set(category, (totals.get(category) ?? 0) + entry.lines.expense);
  }
  return [...totals].sort((a, b) => b[1] - a[1]).map(([category, amount]) =>
    `<div><span>${esc(category)}</span><strong>${exactMoney(amount)}</strong></div>`).join('');
}
function inventoryStatementLines(company) {
  if (state.accounting?.inventoryStatement !== 'inventory-change') return `<div><span>Cost of goods sold</span><strong>${exactMoney(company.accounts.cogs)}</strong></div>`;
  const { purchases, inventoryChange } = inventoryStatementValues(company);
  const waste = (company.writeOffs || []).reduce((total, row) => total + row.value, 0);
  const adjustment = waste ? '<div><span>Write-offs already charged to operating expenses (add back)</span><strong>' + exactMoney(waste) + '</strong></div>' : '';
  return `<div><span>Received material purchases</span><strong>${exactMoney(-purchases)}</strong></div><div><span>Change in inventory (including goods in transit to customers)</span><strong>${exactMoney(inventoryChange)}</strong></div>${adjustment}`;
}
function fundingChoices() {
  const locked = !permitted('finance');
  return `<div class="choice-grid">${choiceCard('Bullet loan', '9%', 'annual interest', [
    ['Funds arrive', '24 h'], ['Repay', 'At maturity'], ['Term', '7–90 days']
  ], button('loan', 'Request bullet loan', '', '', locked))}
  ${choiceCard('Annuity loan', '8%', 'annual interest', [
    ['Funds arrive', '48 h'], ['Repay', 'Weekly'], ['Term', '1–20 weeks']
  ], button('annuity', 'Request annuity loan', '', '', locked))}
  ${choiceCard('Term deposit', '4%', 'annual interest', [
    ['Cash locked', 'Immediately'], ['Return', 'At maturity'], ['Term', '1–26 weeks']
  ], button('deposit', 'Place deposit', '', '', locked))}</div>`;
}

function financePage() {
  const c = company(), a = c.accounts;
  const upcoming = c.forecast.filter(f => !f.blocked && f.hour > state.hour && f.hour <= state.hour + 24);
  const overdue = c.forecast.filter(f => f.blocked || f.hour <= state.hour).length;
  const receipts = total(upcoming.filter(f => f.amount > 0), 'amount');
  const payments = -total(upcoming.filter(f => f.amount < 0), 'amount');
  const debt = -(a.debt || 0) - (a.payable || 0) - (a.interestPayable || 0) - (a.overheadPayable || 0);
  const brief = decisionBrief('finance', 'Available cash', money(a.cash) + ' in the bank',
    `Next 24 hours · ${money(receipts)} scheduled in, ${money(payments || 0)} scheduled out. ${overdue ? number(overdue) + ' overdue or blocked movements excluded. Check the schedule below.' : 'Set aside cash for wages and recurring costs.'}`);
  const balances = `<div class="decision-stats">
    <div>Net profit<strong>${money(c.profit)}</strong></div>
    <div>Receivables<strong>${money(a.receivable)}</strong></div>
    <div>Debt &amp; payables<strong>${money(debt)}</strong></div>
    <div>Locked deposits<strong>${money(a.deposits)}</strong></div>
  </div>`;
  const assets = `<div class="value-list"><div><span>Inventory at cost</span><strong>${money(a.inventory)}</strong></div>
    <div><span>Purchased goods in transit</span><strong>${money(a.inbound)}</strong></div>
    <div><span>Inventory in transit to customers</span><strong>${money(a.transit)}</strong></div>
    <div><span>Loan principal</span><strong>${money(-(a.debt || 0))}</strong></div></div>`;
  const income = panel('Income statement', `Cumulative · live through ${simDate(state.hour)}`, `<div class="value-list"><div><span>Revenue earned at ${state.accounting?.revenueAt === 'dispatch' ? 'dispatch' : 'customer receipt'}</span><strong>${money(-a.revenue)}</strong></div>${inventoryStatementLines(c)}<div><span>Operating costs & depreciation</span><strong>${money(a.expense)}</strong></div>${expenseBreakdown(c.ledger)}<div><span>Interest income</span><strong>${money(-a.interestIncome)}</strong></div><div><span>Net profit</span><strong>${money(c.profit)}</strong></div></div>`);
  const movements = panel('Scheduled cash movements', 'Committed events only. Excludes future trading, recurring costs, and payments not yet scheduled by receipt.', table(['Simulation time', 'Event', 'Cash movement', 'Status'], c.forecast.map(f => [sortCell(simDate(f.hour), f.hour), esc(unitText(f.description)), sortCell(exactMoney(f.amount), f.amount), f.blocked ? esc(f.blocked) : 'Scheduled'])));
  const contracts = panel('Finance contracts', 'Outstanding loans and locked deposits remain visible at the session end.', table(['Contract', 'Principal', 'Interest', 'Funding / placement', 'Completion'], [...c.loans.map(l => [esc(l.id), sortCell(money(l.amount), l.amount), sortCell(exactMoney(l.interest), l.interest), sortCell(l.fundedAt === null ? 'Pending funding' : simDate(l.fundedAt), l.fundedAt), sortCell(l.paidAt === null ? 'Repayment pending' : simDate(l.paidAt), l.paidAt)]), ...c.deposits.map(d => [esc(d.id), sortCell(money(d.amount), d.amount), sortCell(exactMoney(d.interest), d.interest), sortCell(simDate(d.placedAt), d.placedAt), sortCell(d.maturedAt === null ? `Due ${simDate(d.placedAt + d.term)}` : simDate(d.maturedAt), d.maturedAt ?? d.placedAt + d.term)])]));
  const journal = panel('Transaction journal', 'Double-entry ledger · debits positive, credits negative · all values EUR', `<details data-view-key="ledger-entries"><summary>Show latest 100 entries (${c.ledger.length} total)</summary>${table(['Time', 'Description', 'Postings'], c.ledger.slice(-100).reverse().map(l => [sortCell(simDate(l.hour), l.hour), esc(l.description), sortCell(Object.entries(l.lines).map(([k, v]) => `${esc(k)}: ${exactMoney(v)}`).join('<br>'), Object.keys(l.lines)[0])]))}</details>`, button('ledger-csv', 'Export ledger', '', 'small'));
  return brief + balances + fundingChoices() +
    decisionDetails('movements', 'Scheduled cash movements (' + c.forecast.length + ')', movements) +
    decisionDetails('income', 'Income statement & inventory values', income + assets) +
    decisionDetails('contracts', 'Loans & deposits (' + (c.loans.length + c.deposits.length) + ')', contracts) +
    decisionDetails('journal', 'Transactions & ledger export', journal);
}
function energyPage(mode = 'all') {
  const c = company(), pendingEnergy = state.events.find(e => e.companyId === c.id && e.type === 'energy' && e.status === 'pending');
  const pendingProvider = pendingEnergy && (pendingEnergy.data.terms || state.catalog.energy.find(e => e.id === pendingEnergy.data.energyId));
  const energyOptions = state.catalog.energy.filter(e => e.enabled || e.id === c.energy || e.id === pendingEnergy?.data.energyId)
    .map(e => e.id === c.energy && c.energyTerms ? { ...e, ...c.energyTerms } : e.id === pendingEnergy?.data.energyId && pendingEnergy.data.terms ? { ...e, ...pendingEnergy.data.terms } : e);
  const active = energyOptions.find(e => e.id === c.energy);
  const shift = tariffShift ?? Math.floor((state.hour % 24) / 8);
  const kWh = 3 * (c.efficiency ?? 1);
  const period = ['Night', 'Day', 'Evening'][shift];
  const pending = pendingEnergy ? `<div class="pending-choice"><strong>Switch to ${esc(pendingProvider?.name || pendingEnergy.data.energyId)} pending.</strong> Effective ${simDate(pendingEnergy.at)}. Your current contract stays active until then.</div>` : '';
  const choices = energyOptions.map(e => {
    const current = e.id === c.energy, switching = e.id === pendingEnergy?.data.energyId;
    const tag = current ? '<span class="badge">Current contract</span>' : switching ? '<span class="badge amber">Switch pending</span>' : '';
    return choiceCard(esc(e.name), exactMoney(Math.round(kWh * e.rates[shift])), 'per unit produced', [
      ['CO₂e per unit', precise(kWh * e.carbon) + ' kg'],
      ['Standing charge', exactMoney(e.daily) + ' / day'],
      [period + ' tariff', exactMoney(e.rates[shift]) + ' / kWh'],
      ['Switch fee', current ? '—' : exactMoney(e.fee)],
      ['Activation', current ? 'Active' : switching ? simDate(pendingEnergy.at) : e.delay + ' h']
    ], current || switching ? '' : button('energy-switch', 'Review switch →', e.id, '', !permitted('energy') || !!pendingEnergy), tag);
  }).join('');
  const picker = ['Night · 00–08', 'Day · 08–16', 'Evening · 16–24'].map((name, i) =>
    `<button type="button" data-action="compare-shift" data-id="${i}" aria-pressed="${i === shift}">${name}</button>`).join('');
  const comparison = `<div class="component-picker" role="group" aria-label="Compare tariffs by shift in UTC">${picker}</div>` +
    decisionBrief('energy', period + ' shift · UTC',
    active ? esc(active.name) : 'Compare electricity contracts',
    `Each unit uses ${precise(kWh)} kWh. Compare shift costs before daily charges and switching fees. A switch affects future output only.`) +
    pending + `<div class="choice-grid">${choices}</div>`;
  if (mode === 'comparison') return comparison;
  const electricity = '<div data-energy-comparison>' + comparison + '</div>' +
    decisionDetails('rates', 'All shift tariffs & contract terms', panel('', 'Tariffs are EUR/kWh by 8-hour shift. Standing charge is EUR/day.', table(['Provider', '12am–8am / 8am–4pm / 4pm–12am', 'Standing charge', 'Switch fee / delay', 'kg CO₂e/kWh', ''], energyOptions.map(e => [esc(e.name), sortCell(e.rates.map(r => exactMoney(r)).join(' / '), e.rates[0]), sortCell(exactMoney(e.daily), e.daily), sortCell(`${money(e.fee)} / ${e.delay} h`, e.fee), sortCell(precise(e.carbon), e.carbon), e.id === c.energy ? '<span class="badge">Current contract</span>' : e.id === pendingEnergy?.data.energyId ? '<span class="badge amber">Switch pending</span>' : button('energy-switch', 'Switch', e.id, 'small', !permitted('energy') || !!pendingEnergy)])))) +
    `<p class="form-note">Customer preference for lower carbon is ${state.effects.carbonDemand ? 'enabled' : 'disabled'}. Existing stock keeps its original footprint.</p>`;
  if (mode === 'suppliers') return electricity;
  const investments = `<div class="grid3">${Object.entries(INVESTMENTS).map(([key, inv]) => { const contract = c.investments.filter(x => x.kind === key).at(-1), active = contract?.activeAt !== null && contract?.activeAt !== undefined; return `<section class="panel investment"><div class="invest-icon">${icon(key === 'efficiency' ? 'energy' : 'production')}</div><h2>${esc(unitText(inv.name))}</h2><p>${({ delivery: 'Dispatch oldest orders using the cheapest route that can meet the promise, with a delay buffer.', purchasing: 'Reorder components hourly when stock plus incoming supply reaches your policy threshold.', machine: 'Add six units per hour of machine capacity. Materials and staff still limit output.', warehouse: 'Expand every stock location by 50%. Reduce pressure on storage space.', efficiency: 'Reduce production electricity per unit by 25% after commissioning.' })[key]}</p><div class="price">${money(inv.cost)}</div><p>${inv.delay} h to activate · prepaid<br>${contract ? (active ? `Active since ${simDate(contract.activeAt)}` : 'Installation pending') : 'Not installed'}</p>${button('invest', contract && !active ? 'Pending' : active && !['machine', 'warehouse'].includes(key) ? 'Active' : 'Invest', key, 'small', !permitted('investments') || (contract && (!active || !['machine', 'warehouse'].includes(key))))}</section>`; }).join('')}</div>${panel('Research & market presence', 'Daily recurring budgets · diminishing quality and marketing effects.', `<div class="value-list"><div><span>Quality multiplier</span><strong>${c.quality.toFixed(3)}</strong></div><div><span>Daily research</span><strong>${money(c.research)}</strong></div><div><span>Daily marketing</span><strong>${money(c.marketing)}</strong></div></div>${button('budget', 'Edit daily budgets', '', '', !permitted('investments'))}`)}`;
  return mode === 'investments' ? investments : electricity + decisionDetails('growth', 'Investments & growth', investments);
}

const reportTypes = { profit: ['Cumulative net profit', 'EUR'], dailySales: ['Daily revenue earned', 'EUR'], dailyProduction: ['Daily production', 'units'], cash: ['Cash balance', 'EUR'], inventory: ['Finished inventory', 'units'], energyCost: ['Cumulative energy cost', 'EUR'], energyKwh: ['Cumulative electricity', 'kWh'], emissions: ['Cumulative carbon', 'kg CO₂e'], marketShare: ['Cumulative delivered market share', '%'], dispatched: ['Cumulative dispatches', 'units'], received: ['Cumulative customer receipts', 'units'] };
function reportSnapshots(range) {
  const lastClose = state.snapshots.at(-1)?.hour ?? 0;
  return state.snapshots.filter(s => s.hour > lastClose - range * 24);
}
function reportValue(value, unit) {
  return new Intl.NumberFormat('en-GB', unit === 'EUR'
    ? {minimumFractionDigits:2,maximumFractionDigits:2}
    : {maximumFractionDigits:4}).format(value);
}
// Keep historical command records intact while presenting product-neutral messages.
function unitText(text) {
  return typeof text === 'string' ? text.replace(/\bmodules\b/g, 'units') : text;
}
function reorderDefaults(id) {
  const supplier = state.catalog.suppliers.find(s => s.item === id && s.enabled);
  const perUnit = productionRecipe(state)[id], lot = supplier?.lot || 1;
  return { point: 250 * perUnit, qty: Math.max(supplier?.min || 1, Math.ceil(300 * perUnit / lot) * lot) };
}
function helpPage() {
  const recipe = Object.entries(productionRecipe(state)).map(([key, qty]) => `${number(qty)} × ${esc(itemName(state, key))}`).join(' + ');
  const section = (id, title, body) => `<details class="help-section" data-view-key="help-${id}"><summary>${title}</summary><div class="help-section-body">${body}</div></details>`;
  const steps = [
    ['orders','Check promises','Which orders are due first?', 'Open orders','orders'],
    ['supply','Check stock','Which component limits output?', 'View inventory','supply'],
    ['production','Plan a shift','Can you cover the gap before dispatch?', 'Plan production','production'],
    ['reports','Review results','Did deliveries improve without eroding profit?', 'View trends','reports']
  ];
  const guide = steps.filter(([key]) => !state.features || workspaceFeatureVisible(key));
  const finished = ['archived','completed'].includes(state.status);
  return `<div class="help-guide">
    ${decisionBrief('reports', 'Play guide', finished ? 'Trace a decision to its outcome' : 'Follow one order from promise to payment',
      'A delivery counts as on time when the whole order arrives in the promised window. Leave room for carrier delays.')}
    <ol class="guide-path">${guide.map(([key,title,question,label,id],i) =>
      `<li><span class="guide-step">${i+1}</span><h2>${title}</h2><p>${question}</p>${button('nav',label,id,'small')}</li>`).join('')}</ol>
    <div class="lesson guide-example"><div class="kicker">Try this calculation</div>
      <h2>Could you make ten more units?</h2>
      <p>For ten finished units, you need ${Object.entries(productionRecipe(state)).map(([key,qty]) => number(qty * 10) + ' × ' + esc(itemName(state,key))).join(' + ')}. Compare those amounts with stock on hand before adding a shift.</p></div>
    <h2 class="help-topics-heading">Look up a rule</h2><div class="help-topics">
    ${section('team', 'Team responsibilities and planning', '<p>Coordinate purchasing, inventory, production, deliveries and sales around one shared demand plan. Agree who checks each area, share changes in Messages and review the consequences together.</p><ul><li><strong>Purchasing:</strong> plan component orders from expected sales, current stock and supplier lead times.</li><li><strong>Inventory:</strong> monitor shortages and keep a sensible safety stock without tying up excessive cash.</li><li><strong>Production:</strong> choose shifts and capacity that match available materials and delivery commitments.</li><li><strong>Deliveries:</strong> prioritize customer deadlines and compare feasible transport routes.</li><li><strong>Sales:</strong> offer prices, quantities and promises the company can fulfil in each market.</li><li><strong>Analysis and planning:</strong> compare demand, competitor results, cash and profit; review funding needs and revise the plan before advancing time.</li></ul>')}
    ${section('clock', 'The clock, decisions and pending outcomes', '<p>The date at the top of the workspace is simulation time (UTC). While paused, you can still submit decisions, but production, deliveries and scheduled changes wait for the clock to advance.</p><p>A confirmation tells you whether a decision takes effect now or creates a future event. Check activation dates before relying on a new shift, worker, machine or energy contract. Accepted contracts retain their terms; there is no cancellation of committed contracts.</p><p>Open several panels to compare information. The highlighted sidebar button follows the selected panel. Use the × in a panel header to close it.</p>')}
    ${section('orders', 'Sales offers, orders and transport', '<p><strong>Sales offers:</strong> set price, minimum/maximum order quantity, delivery promise, payment terms and whether to accept new orders. Edits affect future orders; they do not rewrite existing promises. Demand is allocated every six simulation hours, influenced by price, delivery, payment, satisfaction, quality, marketing and enabled carbon preferences.</p><p><strong>Dispatch:</strong> choose an order, quantity and transport route. Partial shipments are allowed, and each shipment pays its own fixed freight fee. Dispatch reduces finished stock; customer receipt happens later.</p><p>The form shows hours remaining and each route’s arrival margin. Green means before the deadline; red means after it. Also check the margin with the full carrier delay. Arrival more than 24 hours early can incur a small satisfaction penalty, so green does not always mean ideal. Compare freight cost and carbon after checking feasibility.</p><p>Click a table heading for decreasing ▼, then increasing ▲, then original order. Sort <strong>Order / market</strong> increasing for the oldest order; sort <strong>Promised arrival</strong> increasing for the earliest deadline.</p>')}
    ${section('supply', 'Inventory, suppliers and replenishment', `<p><strong>This session’s recipe:</strong> ${recipe} per ${esc(itemName(state, 'panel'))}.</p><p>Inventory shows stock, capacity, material requirements and incoming purchases. The limiting component determines how much you can assemble. Buying more of another component does not remove that bottleneck.</p><p>Compare unit price, fixed order fee, lead time, reliability, carbon, minimum quantity, lot size and payment terms. Supplier stock is shared across companies. A purchase commits you to a payable; components become usable on receipt and payment follows the accepted term.</p><p>After installing the replenishment assistant, set a supplier, reorder point and order quantity for each component. It checks stock plus incoming supply hourly. Review its status when credit, stock, capacity or permissions block a purchase.</p>`)}
    ${section('production', 'Production, staffing and investments', '<p>Each assembly line supports 6 units/hour; each worker supports 2 units/hour. Actual output is constrained by machines, workers, materials, warehouse space and available cash.</p><p>Choose the 00–08, 08–16 and 16–24 shifts. Schedule changes take effect at the next eight-hour boundary. Active-shift wages are paid even if materials run out. Staffing changes take 48 hours; a new assembly line takes 72 hours.</p><p>Investments can add capacity, warehouse space, energy efficiency or automation. They cost cash now and become usable after installation. Adding a machine will not help if materials or workers remain the bottleneck.</p><p>The dispatch assistant works on the oldest open order and selects a low-cost route that can meet the promise with a delay buffer. Check its next-action explanation rather than assuming installation means immediate dispatch.</p>')}
    ${section('energy', 'Energy, carbon, research and marketing', '<p>Compare electricity tariffs by shift, daily standing charges, switching fees, activation delays and carbon intensity. A new energy contract changes future production. Existing stock retains its embodied carbon.</p><p>Operational carbon includes received components and inbound transport, production electricity and outbound freight. Lower-carbon choices can affect customer demand when the instructor enables that preference.</p><p>Daily research gradually improves quality; daily marketing influences demand. Both create recurring costs. Review capacity before increasing demand, and compare the benefit with the cash commitment.</p>')}
    ${section('finance', 'Cash, profit, payments and financing', `<p><strong>Cash and profit are different.</strong> This session recognizes sales at ${state.accounting?.revenueAt === 'dispatch' ? 'dispatch' : 'customer receipt'}. Customer payment still follows actual receipt plus the accepted payment term. A shipped order can therefore be unpaid.</p><p>Finance separates receivables, supplier payables, debt, stock and locked deposits. Scheduled cash movements include committed events only, not all future wages, overhead or new trading. The transaction journal explains each posting.</p><p>Bullet loans fund after 24 hours; annuity loans after 48 hours. Review repayment dates and interest before borrowing. Term deposits lock cash until maturity with no early withdrawal. Keep enough liquidity for wages, freight, materials and scheduled obligations.</p><p>Daily rent, energy standing charges, budgets and depreciation affect profit. Depreciation is not a cash payment. If a due payment lacks cash, the obligation remains and is retried.</p>`)}
    ${section('kpi-guide', 'Where to find company KPIs', table(['Management area', 'KPI', 'Open report'], [
      ['Procurement and cost management', 'Average purchase price and ordering costs', 'procurementCosts'],
      ['Inventory and warehousing', 'Inventory levels', 'stock'],
      ['Inventory and warehousing', 'Warehousing costs', 'warehouseCosts'],
      ['Inventory and warehousing', 'Waste from inventories', 'waste'],
      ['Customer service and delivery', 'Open order backlog', 'openOrders'],
      ['Customer service and delivery', 'Delivery accuracy (arrivals within the promised window)', 'reliability'],
      ['Customer service and delivery', 'Transportation costs', 'transportCosts'],
      ['Production and workforce management', 'Production shift work salaries and capacity utilization', 'utilization'],
      ['Financial and performance metrics', 'Income statement', 'income'],
      ['Financial and performance metrics', 'Gross profit, net profit and margins', 'profitability']
    ].map(([area, measure, id]) => [area, measure, company() && studentPanelVisible('report-' + id, workspaceFeatureVisible) ? button('open-workspace-panel', operationalReports[id][1], 'report-' + id, 'small') : esc(operationalReports[id][1])])))}
    ${section('reports', 'Reports and performance', '<p>Operational reports show live state or the period shown. Trends show frozen snapshots taken at each midnight close, so today’s decisions may not appear in the chart yet.</p><p>Choose a measure and time window, select companies to compare, and open the exact-values table when you need precise numbers. Export CSV uses the selected report and time window. Daily sales and production are changes between closes; cash, inventory and cumulative measures describe each close.</p><p>Judge decisions across profit, cash, delivery service and carbon together. A high cash balance alone does not show whether customer promises are being met.</p>')}
    ${section('messages', 'Messages, announcements and teamwork', '<p>Open <strong>Messages</strong> for one feed of instructor announcements, your team’s messages and conversations with the instructor. Each item names its conversation and sender.</p><p><strong>Show messages</strong> filters what you read. <strong>Send to</strong> chooses who receives your next message. Team messages stay inside your company; instructor conversations include your company and the instructor. Only instructors post class announcements.</p>')}
    ${section('data', 'About the supplier data', '<p>The supplier data used in this simulation corresponds to real data collected from several suppliers.</p>')}
    ${section('troubleshooting', 'When an action does not work', '<ul><li><strong>Disabled control:</strong> check stock, feature permissions, pending changes and whether the session has ended.</li><li><strong>Production stopped:</strong> check the active shift, limiting component, staffing, machine capacity, storage and cash.</li><li><strong>State changed:</strong> review the refreshed quote before retrying. A confirmation is required before treating a decision as accepted.</li><li><strong>Connection interrupted:</strong> keep the draft and use the pending-decision retry to avoid duplicating a commitment.</li><li><strong>Temporary test round:</strong> keep a test tab open. Test decisions are not saved as permanent classroom records.</li></ul>')}
    ${isTeacher() ? section('instructor', 'Instructor controls and decision timing', '<p>Session control manages the clock, feature visibility, decision permissions and future catalogue conditions. Company previews are read-only. Use announcements for class-wide guidance and instructor conversations for company-specific discussion.</p><p><strong>Student decision timing</strong> lists accepted decisions with real UTC timestamps and simulation times. Open a student’s history or export CSV. A rapid pattern is flagged for review at 4 decisions within 2 seconds or 6 within 10 seconds. Timing alone does not prove AI use; the indicator never changes grades or access.</p>') : ''}
    </div></div>`;
}
function trendValue(value, unit) {
  return unit === 'EUR' ? exactMoney(value) : reportValue(value, unit) + (unit === '%' ? '%' : ' ' + unit);
}
function trendLesson(snaps, unit) {
  const included = state.companies.filter(c => !selectedCompanies.size || selectedCompanies.has(c.id));
  const focus = included.find(c => c.id === company()?.id) || included[0];
  const last = snaps.at(-1);
  if (!focus || !last) return '';
  if (isTeacher() && included.length > 1) {
    const values = reportRows([last], true).map(row => row[2]).filter(Number.isFinite);
    if (!values.length) return '';
    const format = n => unit === 'EUR' ? exactMoney(Math.round(100*n)) : trendValue(n,unit);
    const low = Math.min(...values), high = Math.max(...values);
    return decisionBrief('reports', values.length + ' companies · ' + esc(reportTypes[report][0]),
      low === high ? 'All at ' + format(low) : format(low) + ' to ' + format(high),
      'Range at the latest midnight close. Select two companies and ask what changed on the day their results diverged.');
  }
  const value = snap => {
    const row = snap?.companies.find(c => c.id === focus.id);
    if (!row) return null;
    const field = { dailySales:'revenue', dailyProduction:'production' }[report];
    if (!field) return row[report];
    const prior = state.snapshots.find(s => s.hour === snap.hour - 24)?.companies.find(c => c.id === focus.id);
    return row[field] - (prior?.[field] ?? 0);
  };
  const now = value(last), before = value(snaps.at(-2));
  if (now == null) return '';
  const delta = before == null ? 0 : Number((now - before).toFixed(4));
  const change = before == null ? 'First close in view' : !delta ? 'Unchanged since the previous close' :
    (delta > 0 ? 'Up ' : 'Down ') + (unit === '%' ? reportValue(Math.abs(delta), unit) + ' percentage points' : trendValue(Math.abs(delta), unit)) + ' since the previous close';
  const prompts = {
    profit:'Compare with cash. Did earnings and available funds move together?',
    cash:'Check the cash flow events for receipts and repayments around this close.',
    dailyProduction:'Compare the output with finished stock. Did the extra units ship?',
    dailySales:'Compare revenue with profit. How much did it cost to earn those sales?',
    inventory:'Compare production with dispatches to explain the stock change.',
    energyCost:'Compare electricity use with cost. Did the price per kWh change?',
    energyKwh:'Check production on the same day. Did each unit use less electricity?',
    emissions:'Compare output and shipments. More activity can raise total emissions even when each unit gets cleaner.',
    marketShare:'Compare customer receipts. Share can fall even when your deliveries rise.',
    dispatched:'Compare receipts to see how many dispatched units were still travelling.',
    received:'Compare dispatches to see how long it took shipments to reach customers.'
  };
  return decisionBrief('reports', esc(focus.name) + ' · ' + esc(reportTypes[report][0]), trendValue(now, unit), change + '. ' + prompts[report]);
}
function reportsPage() {
  const [title, unit] = reportTypes[report];
  const snaps = reportSnapshots(reportRange);
  const own = state.companies.find(c => c.id === company()?.id);
  const count = selectedCompanies.size || state.companies.length;
  const context = isTeacher() && independentClock() && !preview ? decisionBrief('reports','Independent play','Team clocks are separate',
    'This chart covers shared class history only. Open Debrief for recorded team outcomes, or preview a company to inspect its own clock.') : trendLesson(snaps, unit);
  return `<section class="trend-view">
    <div class="toolbar control-toolbar">${select('report', 'Measure', Object.entries(reportTypes).map(([k, [n]]) => [k, n]), report)}${select('range', 'Time window', [['7', 'Last 7 days'], ['30', 'Last 30 days'], ['180', 'Full session']], String(reportRange))}${button('report-csv', 'Export CSV', '', 'small')}</div>
    ${context}
    <div class="trend-plot"><div class="trend-head"><h2>${esc(title)} · ${unit}</h2><span>Midnight closes · ${snaps.length ? 'Latest ' + simDate(snaps.at(-1).hour) : 'Awaiting the first close'}</span></div>
    ${chart(report, unit, { selected: true, range: reportRange })}
    <div class="toolbar">${own && !isTeacher() ? button('trend-scope','My company','mine','small', count === 1 && selectedCompanies.has(own.id)) : ''}${button('trend-scope','All companies','all','small',count === state.companies.length)}
    <details data-view-key="trend-companies"><summary>Choose companies (${count})</summary><div class="toolbar">${state.companies.map(c => check(`series-${c.id}`, c.name, !selectedCompanies.size || selectedCompanies.has(c.id))).join('')}</div></details></div>
    <details data-view-key="report-values"><summary>Exact daily values</summary>${table(['As of (simulation)', 'Company', `${esc(title)} (${unit})`], reportRows(snaps, true).map(row => [sortCell(simDate(row[0]), row[0]), esc(row[1]), sortCell(reportValue(row[2], unit), row[2])]))}</details>
    <details data-view-key="trend-timing"><summary>Why can these figures differ from my overview?</summary><p>Each midnight close includes arrivals, production, demand, automation, costs and depreciation through that hour. The overview includes later activity up to the current or final hour. Daily revenue and production show changes between closes.</p></details></div></section>`;
}
function reportRows(snaps = state.snapshots, rawTime = false) { return snaps.flatMap(s => s.companies.filter(c => !selectedCompanies.size || selectedCompanies.has(c.id)).map(c => { const prev = state.snapshots.find(x => x.hour === s.hour - 24)?.companies.find(x => x.id === c.id); let n = report === 'dailySales' ? c.revenue - (prev?.revenue || 0) : report === 'dailyProduction' ? c.production - (prev?.production || 0) : c[report]; if (reportTypes[report][1] === 'EUR') n /= 100; return [rawTime ? s.hour : simDate(s.hour), c.name, n]; })); }
function channelOptions() { return [['announcements', 'Instructor announcements'], ...(isTeacher() ? state.companies.map(c => [`teacher:${c.id}`, `Teacher ↔ ${c.name}`]) : [[`team:${actor.companyId}`, 'My team'], [`teacher:${actor.companyId}`, 'Ask the instructor']])]; }
function messageStyle(message) {
  if (message.channel === 'announcements') return 'message-announcement';
  if (message.channel.startsWith('team:')) return message.senderId === actor.id ? 'message-sent' : 'message-received';
  return 'message-conversation';
}
let typingJob = null, typingInputAt = 0;
function setTypingIndicator(notice, active) {
  if (!notice || notice.dataset.typing === String(active)) return;
  // Keep existing dots between polls so their animation never restarts.
  notice.dataset.typing = String(active);
  notice.innerHTML = active ? '<span class="typing-bubble" aria-hidden="true"><span></span><span></span><span></span></span><span class="typing-accessible">A teammate is typing</span>' : '';
}
function typingContext() {
  if (!state || !sessionId || solo || preview || actor?.role !== 'student' || document.hidden
      || state.status === 'completed' || state.studentAccess === false
      || !state.features.messaging?.allowed || !state.features.messaging?.visible
      || (!testRoom && !health?.typingPresence) || !root.querySelector('[data-team-typing]')) return null;
  const textarea = root.querySelector('#message-form textarea');
  const teamRecipient = root.querySelector('#message-form [name=recipient]')?.value === `team:${actor.companyId}`;
  return { scope: JSON.stringify([connectionScope(), actor.id, actor.companyId, channel]),
    active: !!(teamRecipient && textarea?.value.trim() && document.activeElement === textarea && Date.now() - typingInputAt < 4000) };
}
function stopTypingJob() {
  const old = typingJob; typingJob = null; typingInputAt = 0;
  if (old?.sent) void (old.pending || Promise.resolve()).then(() => old.request(false)).catch(() => {});
}
async function syncTyping(fromInput = false) {
  const context = typingContext();
  if (typingJob && typingJob.scope !== context?.scope) stopTypingJob();
  if (!context) return;
  if (!typingJob) {
    const client = testRoom, path = `${backend}/api/sessions/${encodeURIComponent(sessionId)}/typing`;
    const auth = firebaseClient, localToken = token;
    typingJob = { scope: context.scope, active: false, sent: false, lastPost: 0, pending: null,
      request: async active => {
        if (client) return client.call('typing', active === undefined ? undefined : { active });
        const authorization = auth?.user ? await auth.token() : localToken;
        const response = await fetch(path, { method: active === undefined ? 'GET' : 'POST', cache: 'no-store',
          headers: { Authorization: `Bearer ${authorization}`, ...(active === undefined ? {} : { 'Content-Type': 'application/json' }) },
          ...(active === undefined ? {} : { body: JSON.stringify({ active }) }), signal: AbortSignal.timeout(5000) });
        if (!response.ok) throw new Error('Typing status unavailable');
        return response.json();
      } };
  }
  const job = typingJob;
  if (job.pending) return;
  if (fromInput && context.active === job.active && (!context.active || Date.now() - job.lastPost < 2000)) return;
  const update = context.active ? true : job.active ? false : undefined;
  if (update !== undefined) { job.sent = true; job.active = update; job.lastPost = Date.now(); }
  job.pending = (async () => {
    try {
      const result = await job.request(update);
      if (typingJob === job && typingContext()?.scope === job.scope) {
        const notice = root.querySelector('[data-team-typing]');
        setTypingIndicator(notice, !!result.typing);
      }
    } catch {
      if (typingJob === job) {
        const notice = root.querySelector('[data-team-typing]');
        setTypingIndicator(notice, false);
      }
    } finally { job.pending = null; }
  })();
  await job.pending;
}
document.addEventListener('input', event => {
  if (event.target.name === 'route-example') {
    if (event.target.validity.valid && Number.isSafeInteger(event.target.valueAsNumber)) routeExample = event.target.valueAsNumber;
    event.target.closest('.pane-content').querySelector('[data-route-costs]').innerHTML = routeCosts(event.target.valueAsNumber);
    return;
  }
  if (event.target.matches?.('.report-search')) {
    const menu = event.target.closest('#menu-sales'), query = event.target.value.trim().toLowerCase();
    const matches = menu.querySelector('.report-matches');
    menu.querySelector('.report-index').hidden = !!query;
    matches.hidden = !query;
    matches.innerHTML = query ? Object.entries(operationalReports)
      .filter(([, labels]) => labels.join(' ').toLowerCase().includes(query))
      .map(([id, [group,title]]) => button('open-workspace-panel', esc(title) + '<small>' + esc(group) + '</small>', 'report-' + id, 'menu-entry')).join('') || '<p>No matching reports</p>' : '';
    root.querySelectorAll('.workspace-submenu').forEach(el => { el.hidden = true; });
    menu.querySelectorAll('.menu-category').forEach(el => el.setAttribute('aria-expanded','false'));
    placeWorkspaceMenu(menu, root.querySelector('.workspace-tools [data-id="sales"]'));
    return;
  }
  if (event.target.matches?.('#message-form textarea')) { rememberMessage(event.target.form); refreshMessagePreview(event.target.closest('form')); typingInputAt = Date.now(); void syncTyping(true); }
});
document.addEventListener('focusout', event => {
  if (event.target.matches?.('#message-form textarea')) { typingInputAt = 0; void syncTyping(true); }
});
// Message formatting is a small, HTML-free Markdown subset. Stored messages stay
// plain text so existing servers, exports and replay keep the same wire format.
const readyMessages = ['Clock is stopped', 'Clock will be stopped in 10 minutes', 'Clock will be stopped in 5 minutes', 'Please come to the video meeting'];
function messageInline(text, depth = 0) {
  if (depth > 4) return esc(text);
  const token = /(!?\[([^\]\n]*)\]\(([^\s)]+)\)|\*\*([^\n]+?)\*\*(?!\*)|\*([^*\n]+)\*|~~([^~\n]+)~~)/g;
  let html = '', offset = 0;
  for (const match of text.matchAll(token)) {
    html += esc(text.slice(offset, match.index));
    const [raw, , label, url, bold, italic, strike] = match;
    if (url) {
      let safe = false;
      try { const parsed = new URL(url); safe = /^https?:$/.test(parsed.protocol) && !parsed.username && !parsed.password; } catch {}
      html += !safe ? esc(raw) : raw.startsWith('!')
        ? `<img src="${esc(url)}" alt="${esc(label)}" loading="lazy" referrerpolicy="no-referrer">`
        : `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
    } else {
      const tag = bold !== undefined ? 'strong' : italic !== undefined ? 'em' : 's';
      html += `<${tag}>${messageInline(bold ?? italic ?? strike, depth + 1)}</${tag}>`;
    }
    offset = match.index + raw.length;
  }
  return html + esc(text.slice(offset));
}
function renderMessageText(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n'), blocks = [];
  const cells = line => line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    if (line.includes('|') && lines[i + 1]?.includes('|') && cells(lines[i + 1]).every(cell => /^:?-{3,}:?$/.test(cell))) {
      const header = cells(line); i += 2;
      let rows = '';
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        const row = cells(lines[i++]);
        rows += `<tr>${header.map((label, n) => tableCell(messageInline(row[n] || ''), sortText(messageInline(label)))).join('')}</tr>`;
      }
      i--;
      blocks.push(`<div class="table-wrap"><table class="responsive-table" role="table"><thead><tr>${header.map(cell => `<th scope="col">${messageInline(cell)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`);
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) { blocks.push(`<h${heading[1].length + 2}>${messageInline(heading[2])}</h${heading[1].length + 2}>`); continue; }
    if (/^>\s?/.test(line)) {
      const quote = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) quote.push(messageInline(lines[i++].replace(/^>\s?/, '')));
      i--; blocks.push(`<blockquote>${quote.join('<br>')}</blockquote>`); continue;
    }
    const list = /^(?:[-*]|\d+\.)\s+/.exec(line);
    if (list) {
      const ordered = /^\d/.test(line), pattern = ordered ? /^\d+\.\s+/ : /^[-*]\s+/;
      const items = [];
      while (i < lines.length && pattern.test(lines[i])) items.push(`<li>${messageInline(lines[i++].replace(pattern, ''))}</li>`);
      i--; const tag = ordered ? 'ol' : 'ul'; blocks.push(`<${tag}>${items.join('')}</${tag}>`); continue;
    }
    const paragraph = [messageInline(line)];
    while (i + 1 < lines.length && lines[i + 1].trim() && !/^(?:#{1,3}\s|>\s?|[-*]\s|\d+\.\s)/.test(lines[i + 1]) && !(lines[i + 1].includes('|') && lines[i + 2]?.includes('|'))) paragraph.push(messageInline(lines[++i]));
    blocks.push(`<p>${paragraph.join('<br>')}</p>`);
  }
  return blocks.join('');
}
function messageComposer(draft = '') {
  const tools = [['bold', '<b>B</b>', 'Bold'], ['italic', '<i>I</i>', 'Italic'], ['strike', '<s>S</s>', 'Strikethrough'], ['h1', 'H₁', 'Heading 1'], ['h2', 'H₂', 'Heading 2'], ['h3', 'H₃', 'Heading 3'], ['quote', '❝', 'Quote'], ['bullet', '• List', 'Bulleted list'], ['number', '1. List', 'Numbered list'], ['link', 'Link', 'Insert link'], ['image', 'Image', 'Insert image URL'], ['table', 'Table', 'Insert table']];
  const toolbar = `<div class="message-format-toolbar" role="group" aria-label="Message formatting">${tools.map(([id, label, title]) => `<button type="button" class="small" data-message-tool="${id}" title="${title}" aria-label="${title}">${label}</button>`).join('')}<button type="button" class="small" data-message-tool="preview" aria-expanded="false" aria-controls="message-preview">Preview</button></div>`;
  return `<div class="message-compose-layout${isTeacher() ? ' with-ready-messages' : ''}"><div class="message-editor"><label for="message-text">Your message</label>${isTeacher() ? toolbar : ''}<textarea id="message-text" name="text" rows="5" maxlength="2000" placeholder="Share a decision, ask a question, or coordinate a next step…" required aria-describedby="message-writing-help">\n${esc(draft)}</textarea><p class="form-note" id="message-writing-help">${isTeacher() ? 'Select text and choose formatting, or write Markdown. Preview shows how students will see it. ' : ''}Up to 2,000 characters.</p>${isTeacher() ? '<div id="message-preview" class="message-body message-preview" hidden></div><details class="message-format-help" data-view-key="message-format-help"><summary>Formatting help</summary><p>Use **bold**, *italic*, ~~strikethrough~~, # headings, &gt; quotes, - bullet lists, or 1. numbered lists. Link and Image insert examples: replace the selected URL with an https:// address. Tables use | between columns and --- below the header. HTML is displayed as text.</p></details>' : ''}</div>${isTeacher() ? `<details class="ready-messages" data-view-key="ready-messages"><summary>Ready messages</summary><p class="form-note">Add to your draft, then send when ready.</p>${readyMessages.map((text, i) => `<button type="button" data-ready-message="${i}">${esc(text)}</button>`).join('')}</details>` : ''}</div>`;
}
function refreshMessagePreview(form) {
  const preview = form.querySelector('#message-preview');
  if (preview && !preview.hidden) preview.innerHTML = renderMessageText(form.querySelector('textarea').value) || '<p class="muted">Your preview will appear here.</p>';
}
function editMessage(control) {
  const form = control.closest('#message-form'), input = form?.querySelector('textarea');
  if (!input || !isTeacher()) return;
  const tool = control.dataset.messageTool;
  if (tool === 'preview') {
    const preview = form.querySelector('#message-preview'); preview.hidden = !preview.hidden;
    control.setAttribute('aria-expanded', String(!preview.hidden)); refreshMessagePreview(form); return;
  }
  let start = input.selectionStart, end = input.selectionEnd, selected = input.value.slice(start, end), insert, selection;
  if (control.dataset.readyMessage !== undefined) {
    const ready = readyMessages[Number(control.dataset.readyMessage)]; if (!ready) return;
    start = end = input.value.length; insert = (input.value.trim() ? '\n\n' : '') + ready;
  } else if (['bold', 'italic', 'strike'].includes(tool)) {
    const marker = { bold: '**', italic: '*', strike: '~~' }[tool];
    const body = selected || 'text'; insert = marker + body + marker; selection = [start + marker.length, start + marker.length + body.length];
  } else if (['h1', 'h2', 'h3', 'quote', 'bullet', 'number'].includes(tool)) {
    start = start === 0 ? 0 : input.value.lastIndexOf('\n', start - 1) + 1;
    const newline = input.value.indexOf('\n', end); end = newline === -1 ? input.value.length : newline;
    selected = input.value.slice(start, end) || 'text';
    const prefix = { h1: '# ', h2: '## ', h3: '### ', quote: '> ', bullet: '- ', number: '1. ' }[tool];
    insert = selected.split('\n').map((line, i) => (tool === 'number' ? `${i + 1}. ` : prefix) + line).join('\n');
  } else if (tool === 'link' || tool === 'image') {
    const label = (selected || (tool === 'image' ? 'Image description' : 'Link text')).replace(/[\[\]\n]/g, ' ');
    const url = 'https://example.com/' + (tool === 'image' ? 'image.png' : '');
    insert = `${tool === 'image' ? '!' : ''}[${label}](${url})`;
    selection = [start + insert.indexOf(url), start + insert.indexOf(url) + url.length];
  } else if (tool === 'table') {
    insert = `${start && input.value[start - 1] !== '\n' ? '\n' : ''}| Topic | Details |\n| --- | --- |\n| Decision | Next step |\n`;
  } else return;
  if (input.value.length - (end - start) + insert.length > input.maxLength) {
    form.querySelector('.error').textContent = 'This addition would exceed the 2,000-character message limit.'; return;
  }
  input.setRangeText(insert, start, end, 'end');
  if (selection) input.setSelectionRange(...selection);
  form.querySelector('.error').textContent = ''; input.focus(); input.dispatchEvent(new Event('input', { bubbles: true }));
}
// End message formatting helpers.

let heldMessage;
function conversationKey() {
  return JSON.stringify([connectionScope(), actor?.id, actor?.role, actor?.companyId, preview]);
}
function rememberMessage(form) {
  if (form?.id !== 'message-form') return;
  heldMessage = { key:conversationKey(), draft:form.elements.text.value, recipient:form.elements.recipient.value };
}
function sendLabel(recipient) {
  return recipient === 'announcements' ? 'Send announcement' : 'Send message';
}
function messagesPage() {
  if (heldMessage && (heldMessage.key !== conversationKey() || !state.features.messaging.allowed || (!isTeacher() && ['completed','archived'].includes(state.status)))) heldMessage = undefined;
  const conversations = channelOptions(), options = [['all', 'All messages'], ...(company() ? [['business', 'Business updates']] : []), ...conversations];
  if (!options.some(x => x[0] === channel)) channel = 'all';
  if (channel === 'business') return `<div class="toolbar">${select('channel', 'Show messages', options, channel)}${soundControl()}</div>${heldMessage?.draft ? '<p class="form-note">Your draft is waiting. Switch back to a conversation to continue.</p>' : ''}${businessUpdatesPanel()}`;
  const labels = new Map(conversations);
  // The server already filters membership; also limit the feed to this role's channels.
  const messages = state.messages.filter(m => labels.has(m.channel) && (channel === 'all' || m.channel === channel));
  const recipients = conversations.filter(([id]) => isTeacher() || id !== 'announcements');
  if (heldMessage && !recipients.some(([id]) => id === heldMessage.recipient)) heldMessage = undefined;
  const recipient = heldMessage?.recipient ?? (recipients.some(([id]) => id === channel) ? channel : recipients[0]?.[0]);
  const canSend = (!['completed','archived'].includes(state.status) || isTeacher()) && state.features.messaging.allowed && !!recipient;
  const feed = `<div class="messages" data-view-key="messages">${messages.map(m => `<article class="message ${messageStyle(m)}"><div class="message-header">${m.channel === 'announcements' ? '<span>Instructor announcement</span>' : m.channel.startsWith('teacher:') ? `<span>${esc(labels.get(m.channel))}</span>` : ''}<span>${esc(m.senderName)}</span></div><div class="message-body">${m.role === 'instructor' ? renderMessageText(m.text) : `<p>${esc(m.text)}</p>`}</div><small>Real time: ${new Date(m.realAt).toLocaleString('en-GB')} · Simulation: ${simDate(m.hour)}</small></article>`).join('') || '<p class="empty">No messages in this view yet.</p>'}</div>${actor.role === 'student' && (channel === 'all' || channel === `team:${actor.companyId}`) ? '<p class="team-typing" data-team-typing role="status" aria-live="polite" aria-label="Team typing status"></p>' : ''}`;
  const composer = `${canSend ? `<form id="message-form">${select('recipient', 'Send to', recipients, recipient)}<p class="form-note">Changing the feed keeps your draft and its recipient.</p>${messageComposer(heldMessage?.draft)}${button('submit', sendLabel(recipient), '', 'primary')}<div class="error" role="alert"></div></form>` : '<p class="form-note">Messaging is read-only for your role or disabled.</p>'}`;
  return `<div class="student-chat${isTeacher() ? ' teacher-chat' : ''}">
    <div class="chat-feed"><div class="toolbar">${select('channel', 'Show messages', options, channel)}${soundControl()}</div>
    ${feed}</div>
    <aside class="chat-draft"><h3>${canSend ? 'New message' : 'Read only'}</h3>${composer}</aside></div>`;
}
const studentDecisionTypes = new Set(['offer', 'purchase', 'writeOff', 'dispatch', 'shifts', 'staff', 'loan', 'deposit', 'energy', 'invest', 'reorder', 'budget']);
function decisionTiming(audit = state?.audit || []) {
  const players = new Map();
  for (const entry of audit) {
    if (entry.role !== 'student' || !entry.actorId || !studentDecisionTypes.has(entry.command?.type)) continue;
    if (!players.has(entry.actorId)) players.set(entry.actorId, { id: entry.actorId, name: entry.actorName, companyId: entry.companyId, entries: [] });
    const player = players.get(entry.actorId);
    player.name = entry.actorName; player.companyId = entry.companyId;
    player.entries.push({ ...entry, timestamp: Date.parse(entry.realAt) });
  }
  return [...players.values()].map(player => {
    const timed = player.entries.filter(entry => Number.isFinite(entry.timestamp)).sort((a, b) => a.timestamp - b.timestamp);
    let previous = null, minimumGap = null, rapidPairs = 0, peak2 = 0, peak10 = 0, start2 = 0, start10 = 0;
    for (let i = 0; i < timed.length; i++) {
      const entry = timed[i]; entry.gap = previous === null ? null : entry.timestamp - previous;
      if (entry.gap !== null) { minimumGap = minimumGap === null ? entry.gap : Math.min(minimumGap, entry.gap); if (entry.gap < 1000) rapidPairs++; }
      previous = entry.timestamp;
      while (entry.timestamp - timed[start2].timestamp > 2000) start2++;
      while (entry.timestamp - timed[start10].timestamp > 10000) start10++;
      peak2 = Math.max(peak2, i - start2 + 1); peak10 = Math.max(peak10, i - start10 + 1);
    }
    return { ...player, timed, minimumGap, rapidPairs, peak2, peak10, review: peak2 >= 4 || peak10 >= 6, missing: player.entries.length - timed.length, latest: timed.at(-1)?.timestamp ?? null };
  });
}
const timingSeconds = ms => ms == null ? '—' : `${new Intl.NumberFormat('en-GB', { maximumFractionDigits: 3 }).format(ms / 1000)} s`;
function decisionTimingPanel() {
  if (!isTeacher()) return '';
  const players = decisionTiming();
  return panel('Student decision timing', 'Potential automation indicator · instructor review only', `<p class="form-note">Accepted business decisions are recorded with the student identity, real date/time (UTC, including milliseconds), and simulation time. Menu clicks, messages, automatic production and deliveries are excluded.</p><div class="advice"><strong>Rapid timing is a review signal, not proof of AI use.</strong>Flagged when one student submits at least 4 accepted decisions within 2 seconds, or 6 within 10 seconds. Rapid manual entry, accessibility tools, shared accounts and network timing can also explain a burst. No flag does not rule out automation. These thresholds are heuristics, not a validated AI detector; no grades or access change.</div>${health?.demo || solo || testRoom ? '<p class="form-note">This is a demo or test round: timing may reflect generated setup data or agent-assisted testing.</p>' : ''}${table(['Student', 'Company', 'Decisions', 'Fastest gap', 'Gaps under 1 s', 'Most in 10 s', 'Potential automation', 'Latest decision (UTC)', ''], players.map(p => [esc(p.name || p.id), esc(state.companies.find(c => c.id === p.companyId)?.name || '—'), p.entries.length, sortCell(timingSeconds(p.minimumGap), p.minimumGap), p.rapidPairs, p.peak10, p.review ? '<span class="badge amber">Rapid pattern — review</span>' : p.timed.length < 4 ? 'Limited data' : 'No rapid pattern detected', sortCell(p.latest === null ? 'Unknown timestamp' : new Date(p.latest).toISOString(), p.latest), button('decision-timing', 'View decisions', p.id, 'small')]), 'No accepted student decisions yet. Students appear after their first business decision.')}${players.some(p => p.missing) ? '<p class="form-note">Some historical decisions have missing or invalid timestamps; they are listed but excluded from timing calculations.</p>' : ''}`, button('decision-timing-csv', 'Export decision timestamps', '', 'small', !players.length));
}
function decisionTimingRows(player) {
  const entries = [...player.timed, ...player.entries.filter(entry => !Number.isFinite(entry.timestamp))];
  return entries.map(entry => [entry.timestamp !== undefined && Number.isFinite(entry.timestamp) ? new Date(entry.timestamp).toISOString() : 'Unknown timestamp', simDate(entry.hour), entry.command.type, timingSeconds(entry.gap), entry.result]);
}
// Seconds per simulation hour: smaller values mean a faster clock.
// Teaching presets cover 6–45 s/h; other supported rates remain custom.
// Half-second midpoints round up to the engine's whole-second precision.
const clockSpeedBands = [
  { id: 'very-slow', label: 'Very slow', min: 35, max: 45 },
  { id: 'slow', label: 'Slow', min: 25, max: 34 },
  { id: 'medium', label: 'Medium', min: 16, max: 24 },
  { id: 'brisk', label: 'Brisk', min: 12, max: 15 },
  { id: 'fast', label: 'Fast', min: 9, max: 11 },
  { id: 'very-fast', label: 'Very fast', min: 6, max: 8 }
];
const clockSpeedBand = speed => clockSpeedBands.find(band => speed >= band.min && speed <= band.max);
const clockBandMidpoint = band => Math.round((band.min + band.max) / 2);
function adminClock() {
  if (independentClock() && state.status === 'completed') return '<p>Independent play has ended. Review the recorded outcomes for each phase.</p>' + button('nav','Review results','debrief','small');
  if (independentClock()) return '<p>Teams advance their own clocks. Open Team progress above to see where each team is.</p>' + button('settings', 'Session settings', '', 'small');
  const date = new Date(Date.parse(state.startDate) + state.hour * 3600000);
  const dateLabel = date.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
  const timeLabel = date.toLocaleTimeString('en-GB', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit', hourCycle: 'h12' }).replace(/(\d)\s+(am|pm)/i, '$1$2');
  const band = clockSpeedBand(state.secondsPerHour), disabled = ['completed','archived'].includes(state.status) || !!solo;
  const ticks = Array.from({ length: 12 }, (_, i) => `<line x1="130" y1="7" x2="130" y2="22" transform="rotate(${i * 30} 130 130)"/>`).join('');
  return `<div class="admin-clock">
    <div class="clock-face">
      <svg class="clock-dial" viewBox="0 0 260 260" fill="none" aria-hidden="true"><circle cx="130" cy="130" r="123"/>${ticks}</svg>
      <div class="clock-face-content"><span class="clock-date">${dateLabel}</span><time class="clock-time" datetime="${date.toISOString()}" aria-label="Simulation time: ${dateLabel}, ${timeLabel} UTC">${timeLabel}</time>
      ${button('clock', state.status === 'completed' ? 'Session complete' : state.status === 'running' ? 'Pause clock' : 'Start clock', state.status === 'running' ? 'paused' : 'running', 'clock-toggle', disabled)}
      <strong class="clock-rate" aria-label="${state.secondsPerHour} real seconds per simulation hour">${state.secondsPerHour} s/h</strong></div>
    </div>
    <p class="clock-status"><span class="badge ${state.status === 'running' ? '' : 'amber'}">● ${esc(state.status)}</span><span>Day ${simulationDay()} · ends ${simDate(state.endHour)}</span></p>
    <details class="speed-options" data-view-key="speed-options"><summary>Adjust clock speed</summary>
    <p class="clock-speed-label" id="clock-speed-label">Clock speed: <strong>${solo ? 'Manual' : band?.label || 'Custom'}</strong></p>
    <div class="clock-speed-bands" role="group" aria-labelledby="clock-speed-label">${clockSpeedBands.map(b => {
      const description = `${b.label}: ${b.min}–${b.max} real seconds per simulation hour. Set to ${clockBandMidpoint(b)} s/h.`;
      return `<button class="small${!solo && b === band ? ' primary' : ''}" data-action="clock-speed" data-id="${b.id}" aria-pressed="${!solo && b === band}" aria-label="${description}" title="${description}" ${disabled ? 'disabled' : ''}>${b.label}</button>`;
    }).join('')}</div>
    <p class="clock-speed-hint">${solo ? 'Solo mode advances with manual steps.' : 'Seconds per simulation hour. Lower is faster.'}</p></details>
  </div>
  <details class="clock-step-options" data-view-key="clock-step-options"><summary>Manual steps</summary><div class="clock-controls">${button('step', '+ 1 hour', '1', 'small', state.status !== 'paused')}${button('step', '+ 1 day', '24', 'small', state.status !== 'paused')}${button('step', 'Custom step', 'custom', 'small', state.status !== 'paused')}</div><p class="form-note">Pause the clock before stepping forward.</p></details>
  <div class="clock-footer">${button('settings', 'Session settings', '', 'small')}<small>No time is skipped during server downtime.</small></div>`;
}
let disruptionTab = 'supply';
const disruptionTabs = { supply: 'Supply and logistics', carbon: 'Carbon and regulation',  };


// Origins describe the manufacturing plant for each offer in the US-import exercise.
const sourcingOrigins = {
  'cell-circular': 'China', 'cell-express': 'Malaysia',
  'frame-circular': 'Canada', 'frame-express': 'United Kingdom',
  'controller-circular': 'South Africa', 'controller-express': 'United States'
};
// Percentages are selected additional duties, in country-of-origin order below.
const tariffHistory = {
  baseline: { label: 'Pre-shock baseline', rates: [0, 0, 0, 0, 0, 0] },
  feb04: { label: '4 February 2025', rates: [10, 0, 0, 0, 0, 0] },
  mar04: { label: '4 March 2025', rates: [20, 0, 0, 0, 0, 0] },
  mar12: { label: '12 March 2025', rates: [20, 0, 25, 25, 0, 0] },
  apr05: { label: '5 April 2025', rates: [30, 10, 25, 25, 10, 0] },
  apr09: { label: '9 April 2025', rates: [104, 24, 25, 25, 30, 0] },
  apr10: { label: '10 April 2025', rates: [145, 10, 25, 25, 10, 0] },
  may14: { label: '14 May 2025', rates: [30, 10, 25, 25, 10, 0] },
  jun04: { label: '4 June 2025', rates: [30, 10, 50, 25, 10, 0] },
  aug07: { label: '7 August 2025', rates: [30, 19, 50, 25, 30, 0] }
};
const tariffOrigins = ['China', 'Malaysia', 'Canada', 'United Kingdom', 'South Africa', 'United States'];
let previewTariff = 'apr10';
function tariffQuote(stage, row, opening) {
  const index = tariffOrigins.indexOf(sourcingOrigins[row.id]);
  if (index < 0) return null;
  const rate = tariffHistory[stage].rates[index];
  return { rate, price: Math.round(opening.price * (100 + rate) / 100) };
}
function disruptionChanges(preset) {
  const openingCatalog = catalog(state.productId);
  if (preset === 'carbon-on' || preset === 'carbon-off') {
    const carbonDemand = preset === 'carbon-on';
    return state.effects.carbonDemand === carbonDemand ? [] : [{ type: 'configure', carbonDemand }];
  }
  const routes = preset.startsWith('routes');
  const tariff = preset.startsWith('tariff');
  const collection = routes ? 'routes' : 'suppliers';
  const changes = [];
  for (const row of state.catalog[collection]) {
    const opening = openingCatalog[collection].find(x => x.id === row.id);
    if (!opening || (!routes && !tariff && !row.enabled)) continue;
    let patch;
    if (tariff) {
      const quote = tariffQuote(preset.slice(7), row, opening);
      if (!quote) continue;
      patch = { price: quote.price };
    } else if (routes) {
      patch = preset === 'routes-shock' ? { enabled: true, reliability: 50 } : { enabled: opening.enabled, reliability: opening.reliability };
    } else {
      patch = { reliability: preset === 'suppliers-shock' ? 70 : opening.reliability };
    }
    if (Object.entries(patch).some(([key, value]) => row[key] !== value)) changes.push({ type: 'catalog', collection, id: row.id, patch });
  }
  return changes;
}
function disruptionPanel() {
  const tabs = Object.entries(disruptionTabs).map(([key, label]) => button('disruption-tab', label, key, key === disruptionTab ? 'primary' : '')).join('');
  const preset = (key, label) => button('disruption-preset', label, key, 'small', state.status !== 'paused' || !disruptionChanges(key).length);
  let body;
  if (disruptionTab === 'supply') {
    const suppliers = state.catalog.suppliers.filter(x => x.enabled);
    body = '<h3>Inbound supply</h3><p>Set the probability of an on-time arrival for new component orders.</p>' +
      table(['Supplier', 'Component', 'On time'], suppliers.map(x => [esc(x.name), itemName(state, x.item), x.reliability + '%'])) +
      preset('suppliers-shock', 'Set active suppliers to 70%') + preset('suppliers-normal', 'Restore standard supplier accuracy') +
      '<h3>Outbound logistics</h3>' + table(['Provider', 'Enabled', 'On time'], state.catalog.routes.map(x => [esc(x.name), x.enabled ? 'Yes' : 'No', x.reliability + '%'])) +
      preset('routes-shock', 'Enable all routes at 50%') + preset('routes-normal', 'Restore standard routes');
  } else if (disruptionTab === 'carbon') {
    body = '<h3>Carbon-conscious procurement</h3><p>Customers favour products with a lower footprint per finished unit when the next orders are allocated. Carbon is measured throughout play. For a compliance exercise, announce a footprint ceiling and assess it from inventory and reports. Compliance is assessed by the instructor.</p>' +
      table(['Demand preference', 'Market weights'], [[state.effects.carbonDemand ? 'On' : 'Off', state.catalog.markets.filter(x => x.enabled).map(x => esc(x.name) + ' · ' + x.greenWeight).join('<br>')]]) +
      preset('carbon-on', 'Enable carbon-conscious demand') + preset('carbon-off', 'Turn preference off');
  } else {
    const openingCatalog = catalog(state.productId);
    const stage = tariffHistory[previewTariff];
    const options = Object.entries(tariffHistory).map(([id, entry]) => button('tariff-preview', entry.label, id, id === previewTariff ? 'primary small' : 'small')).join('');
    const rows = state.catalog.suppliers.filter(x => Object.hasOwn(sourcingOrigins, x.id)).map(row => {
      const opening = openingCatalog.suppliers.find(x => x.id === row.id);
      const quote = tariffQuote(previewTariff, row, opening);
      return [itemName(state, row.item), sourcingOrigins[row.id], exactMoney(opening.price), quote.rate + '%', exactMoney(quote.price), exactMoney(row.price)];
    });
    body = '<h3>US import tariffs in 2025</h3><p>Teams assemble ' + esc(products[state.productId]?.name || 'finished goods') + ' in the United States. Select a historical date to preview the duties on each manufacturing origin, then apply the quotes to future orders.</p>' +
      '<div class="toolbar" aria-label="Historical policy dates">' + options + '</div><h3>' + stage.label + '</h3>' +
      table(['Component', 'Manufacturing origin', 'Base unit value', 'Modelled duty', 'Preview quote', 'Live quote'], rows) +
      preset('tariff-' + previewTariff, 'Apply ' + stage.label + ' quotes') +
      '<p class="form-note">This classroom exercise applies illustrative rates by supplier origin. Rates do not represent actual customs classifications for these components. Prices assume full pass-through at order acceptance. <a href="notes/model.md#us-import-tariffs-in-2025" target="_blank" rel="noopener">Coverage and official sources ↗</a></p>';

  }
  return panel('External Disruptions', 'Pause the clock to change conditions. Check each resulting value before resuming play.', '<nav class="toolbar" aria-label="Disruption scenarios">' + tabs + '</nav>' + body);
}
async function applyDisruption(preset) {
  if (!isTeacher() || state.status !== 'paused') throw new Error('Pause the classroom clock before applying a disruption.');
  for (const change of disruptionChanges(preset)) {
    if (state.status !== 'paused') throw new Error('The clock resumed. Pause and reapply to finish the remaining changes.');
    await command(change);
  }
  render();
}

function adminPage() {
  if (!isTeacher()) return '';
  return teachingSummary() + `<div class="grid2 control-grid">${panel('Simulation clock', '', adminClock())}<div class="control-tools">${panel('Classroom access', 'Share one join code per company.', `<div class="toolbar">${button('roster', 'Companies & join codes', '', 'primary', !!solo)}${button('create', 'New session', '', '', !!solo || !!testRoom)}</div>`)}
    <details class="faculty-section" data-view-key="scenario-tools"><summary>Scenarios, disruptions &amp; student permissions</summary>${disruptionPanel()}${panel('Teaching capabilities', 'Visibility controls navigation. Permission controls new decisions. Model effects are separate.', `<div class="toggle-row"><span>Feature</span><span>Visibility &nbsp; / &nbsp; Permission</span></div>${FEATURES.map(f => `<form class="toggle-row" data-feature="${f}"><span>${esc(f.charAt(0).toUpperCase() + f.slice(1))}</span><div class="toolbar">${check('visible', 'Show', state.features[f].visible)}${check('allowed', 'Allow decisions', state.features[f].allowed)}${button('submit', 'Apply', '', 'small')}</div><div class="error" role="alert"></div></form>`).join('')}<form id="effects-form" class="toggle-row"><span>Model effect</span><div class="toolbar">${check('carbonDemand', 'Customer preference for lower carbon', state.effects.carbonDemand)}${button('submit', 'Apply', '', 'small')}</div><div class="error" role="alert"></div></form>`)}${panel('Scenario catalogues', 'Change future supply, transport, demand, and energy conditions. Accepted contracts keep their terms.', `<div class="toolbar">${['suppliers', 'routes', 'markets', 'energy'].map(k => button('catalog-list', k.charAt(0).toUpperCase() + k.slice(1), k)).join('')}</div>`)}</details>
    <details class="faculty-section" data-view-key="class-activity"><summary>Upcoming events &amp; decision timing</summary>${panel('Upcoming outcomes across the class', 'Pending obligations remain visible beyond the configured end.', pendingEvents(10), button('events', 'All events', '', 'small'))}${decisionTimingPanel()}</details>
    <details class="faculty-section" data-view-key="audit-history"><summary>Audit trail &amp; replay</summary>${panel('Audit trail', 'Accepted commands identify the actor and both clocks.', table(['Simulation / real time', 'Actor', 'Action', 'Result'], state.audit.slice(-30).reverse().map(a => [sortCell(`${simDate(a.hour)}<small>${new Date(a.realAt).toLocaleString('en-GB')}</small>`, a.hour), `${esc(a.actorName)}<small>${esc(a.role)}</small>`, esc(a.command.type), esc(unitText(a.result))])), button('replay', 'Export replay', '', 'small', !!solo || !!testRoom))}</details></div></div>`;
}
function modal(title, content, onSubmit, submitLabel = 'Confirm') {
  dialog.innerHTML = `<div class="dialog-toolbar"><span data-dialog-theme-slot></span><button class="close" data-action="close" aria-label="Close dialog">×</button></div><h2 id="dialog-title">${esc(title)}</h2>${onSubmit ? `<form id="modal-form">${content}<div class="error" role="alert"></div><div class="form-actions">${button('close', 'Cancel')}${button('submit', submitLabel, '', 'primary')}</div></form>` : content}`;
  dialog.querySelectorAll('button:not([data-action="submit"])').forEach(b => b.type = 'button');
  const form = dialog.querySelector('form');
  if (form) form.onsubmit = async event => { event.preventDefault(); const b = form.querySelector('[data-action="submit"]'); b.disabled = true; try { await onSubmit(new FormData(form)); dialog.close(); render(); } catch (e) { reportFormError(form, e); b.disabled = false; } };
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
// Keep download sources alive for the page lifetime: browser save prompts and
// security checks can outlast an arbitrary cleanup timer.
const downloadSources = new Set();
globalThis.addEventListener?.('pagehide', event => {
  if (event.persisted) return;
  for (const url of downloadSources) URL.revokeObjectURL(url);
  downloadSources.clear();
});
function download(name, data, type = 'application/json') {
  const blob = new Blob([typeof data === 'string' ? data : JSON.stringify(data, null, 2)], { type });
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = name; link.hidden = true;
  downloadSources.add(url);
  document.body.append(link);
  try { link.click(); }
  catch (error) { URL.revokeObjectURL(url); downloadSources.delete(url); throw error; }
  finally { link.remove(); }
}
function csv(name, rows) {
  const cell = value => {
    // Engine amounts are numbers, including negative credits and losses. Escape
    // formula-like user text without changing those amounts into spreadsheet text.
    const text = typeof value === 'number' && Number.isFinite(value) ? String(value) : String(value).replace(/^[=+@-]/, "'$&");
    return `"${text.replace(/"/g, '""')}"`;
  };
  download(name, rows.map(row => row.map(cell).join(',')).join('\r\n'), 'text/csv');
}
const value = (data, key) => Number(data.get(key));
function arrivalTiming(buffer) {
  return buffer > 0 ? `Arriving ${number(buffer)}h before the deadline` : buffer < 0 ? `Arriving ${number(-buffer)}h after the deadline` : 'Arriving exactly at the deadline';
}
function arrivalTimingHTML(buffer) {
  return `<span class="deadline-${buffer > 0 ? 'early' : buffer < 0 ? 'late' : 'exact'}">(${arrivalTiming(buffer)})</span>`;
}
function dispatchRouteTiming(order, route) {
  const buffer = order.dueAt - state.hour - route.hours;
  return `<li><strong>${esc(route.name)}</strong> ${arrivalTimingHTML(buffer)}<small>With the full ${number(route.maxDelay)}h carrier delay: ${arrivalTimingHTML(buffer - route.maxDelay)}</small></li>`;
}
function openDispatch(id) {
  const o = company().orders.find(x => x.id === id), routes = state.catalog.routes.filter(r => r.enabled);
  if (!o || o.remaining === 0) { modal('No open quantity to dispatch', '<p>This order has already been dispatched or is no longer available. Review your current orders.</p>'); return; }
  if (!routes.length) { modal('No transport routes available', '<p>The instructor has disabled all transport routes. Your order remains open. Ask the instructor to enable a route before dispatching.</p>'); return; }
  if (company().inventory.panel.qty < 1) { modal('No units available to dispatch', '<p>Your finished-goods inventory is empty. The order remains open. Receive any needed components and produce units, then return to dispatch.</p>'); return; }
  modal(`Dispatch ${id}`, `<p id="dispatch-context" class="form-note"></p><p id="dispatch-deadline" class="dispatch-deadline"></p><div class="form-grid">${field('qty', 'Units to dispatch', Math.min(o.remaining, company().inventory.panel.qty), 'number', `min="1" max="${Math.min(o.remaining, company().inventory.panel.qty)}"`)}${select('routeId', 'Transport route', routes.map(r => [r.id, `${r.name} · ${r.hours} h`]), routes[0]?.id)}</div><div id="dispatch-quote" class="advice" aria-live="polite"></div><details class="dispatch-comparison"><summary>Compare arrival times if dispatched now</summary><p class="form-note">Estimates use the simulation time shown above. If the clock is running, reopen this form for the latest estimate. Carrier delays can change the arrival time.</p><ul id="dispatch-route-timing"></ul></details><p id="dispatch-terms" class="form-note"></p>`, data => command({ type: 'dispatch', orderId: id, qty: value(data, 'qty'), routeId: data.get('routeId') }), 'Confirm dispatch');
  const form = dialog.querySelector('form');
  form.refreshContext = () => updateDispatchContext(id, form, true);
  form.addEventListener('input', () => updateDispatchContext(id, form)); form.refreshContext();
}
function updateDispatchContext(id, form, refreshRoutes = false) {
  const c = company(), order = c?.orders.find(o => o.id === id), stock = c?.inventory.panel.qty || 0;
  const quantity = form.querySelector('[name=qty]'), choice = form.querySelector('[name=routeId]'), quote = form.querySelector('#dispatch-quote');
  // Keep the draft controls and their values. Refresh only authoritative facts,
  // validation bounds and route labels after a reviewed conflict response.
  quantity.max = String(Math.min(order?.remaining || 0, stock));
  quantity.setCustomValidity(!order || !order.remaining ? 'This order has no remaining quantity to dispatch.' : !stock ? 'No units are currently available to dispatch.' : '');
  form.querySelector('#dispatch-context').textContent = order ? `Original order: ${order.originalQty} units. Still to dispatch: ${order.remaining}. Stock available: ${stock}. Promised arrival: ${simDate(order.dueAt)}.` : 'This order is no longer available. Review your current orders.';
  const remaining = order ? order.dueAt - state.hour : null;
  form.querySelector('#dispatch-deadline').textContent = order ? `As of simulation time ${simDate(state.hour)}. ${remaining > 0 ? `${number(remaining)}h remaining until the deadline` : remaining < 0 ? `Deadline passed ${number(-remaining)}h ago` : 'Deadline is now'}.` : '';
  form.querySelector('#dispatch-route-timing').innerHTML = order ? state.catalog.routes.filter(r => r.enabled).map(r => dispatchRouteTiming(order, r)).join('') : '';
  form.querySelector('#dispatch-terms').textContent = order ? `Each split shipment pays its own fixed fee. Sales are recorded at ${saleTiming()}. Payment follows customer receipt by ${order.payment} h.` : '';
  if (refreshRoutes) {
    const selected = choice.value, routes = state.catalog.routes.filter(r => r.enabled);
    if (selected && !routes.some(r => r.id === selected)) routes.push({ id: selected, name: 'Previously selected route unavailable', enabled: false });
    choice.innerHTML = routes.map(r => {
      const timing = order && r.enabled ? ' (' + arrivalTiming(order.dueAt - state.hour - r.hours) + ')' : '';
      const label = esc(r.name) + (r.enabled ? ' · ' + r.hours + ' h' : '');
      return `<option value="${esc(r.id)}" title="${label}${esc(timing)}" ${r.id === selected ? 'selected' : ''} ${r.enabled ? '' : 'disabled'}>${label}</option>`;
    }).join('');
    choice.value = selected;
  }
  const route = state.catalog.routes.find(r => r.id === choice.value && r.enabled), qty = Number(quantity.value);
  choice.setCustomValidity(route ? '' : 'Choose an available transport route.');
  if (!route || !order || !order.remaining || !stock) { quote.textContent = !route ? 'The selected route is unavailable. Choose an enabled route before submitting.' : 'Dispatch is currently unavailable. Your quantity and route draft have been preserved.'; return; }
  if (!Number.isSafeInteger(qty) || qty < 1 || qty > Math.min(order.remaining, stock)) {
    quote.textContent = 'Enter a whole quantity from 1 to ' + number(Math.min(order.remaining, stock)) + ' to see the freight quote.'; return;
  }
  quote.innerHTML = `<strong>${exactMoney(route.fixed + route.unit * qty)} freight ${route.term ? 'due ' + simDate(state.hour + route.term) : 'paid now'} · ${number(route.carbonFixed + route.carbonUnit * qty)} kg CO₂e</strong>Estimated arrival · ${simDate(state.hour + route.hours)} ${arrivalTimingHTML(order.dueAt - state.hour - route.hours)}.<br>Carrier reliability ${route.reliability}% · up to ${route.maxDelay} h extra travel time.${qty < order.remaining ? '<br>The remaining units stay on order.' : ''}${state.hour + route.hours > order.dueAt ? '<br>Expected late. This reduces customer satisfaction.' : state.hour + route.hours < order.dueAt - 24 ? '<br>More than 24 h early: small satisfaction penalty at receipt.' : ''}`;
}
// Escape must refresh the supplier cards just like the Cancel button
// when a rejected purchase updated stock behind the open dialog.
dialog.addEventListener?.('cancel', event => {
  if (!state || !dialog.querySelector('#purchase-context')) return;
  event.preventDefault();
  dialog.close();
  render();
});
function openPurchase(id) {
  const supplier = state.catalog.suppliers.find(s => s.id === id);
  if (!supplier) return;
  modal(`Order ${itemName(state, supplier.item)}`, `<p id="purchase-context" class="form-note"></p>${field('qty', 'Quantity', Math.ceil(supplier.min / supplier.lot) * supplier.lot, 'number', `min="${Math.ceil(supplier.min / supplier.lot) * supplier.lot}" max="${supplier.stock}" step="${supplier.lot}"`)}<div id="purchase-quote" class="advice" aria-live="polite"></div>${decisionDetails('evidence', 'Supplier history & ESG evidence', supplierDecisionEvidence(supplier))}`, f => command({ type: 'purchase', supplierId: id, qty: value(f, 'qty') }), 'Place purchase');
  const form = dialog.querySelector('form');
  // Compare with the orders actually reviewed when the dialog opened.
  // Concurrent orders may use another supplier for the same component.
  const reviewed = new Set(company().purchases.map(p => p.id));
  form.refreshContext = () => updatePurchaseContext(id, form, reviewed);
  form.addEventListener('input', form.refreshContext); form.refreshContext();
}
function supplierDecisionEvidence(supplier) {
  const [environment, social, governance, action] = supplierEvidence(supplier);
  const due = company().purchases.filter(p => p.supplier === supplier.name && p.item === supplier.item && p.expectedAt <= state.hour);
  const onTime = due.filter(p => p.receivedAt != null && p.receivedAt <= p.expectedAt).length;
  return '<p class="form-note">' + (due.length ? onTime + ' of ' + due.length + ' orders arrived on time.' : 'No orders due yet.') + ' Delivery can take up to ' + supplier.maxDelay + ' extra hours.</p><p class="form-note"><strong>Simulated supplier evidence</strong> · Environment: ' + esc(environment) + ' · Social: ' + esc(social) + ' · Governance: ' + esc(governance) + '. Follow-up: ' + esc(action) + '.</p>';
}
function updatePurchaseContext(id, form, reviewed) {
  const supplier = state.catalog.suppliers.find(s => s.id === id), quantity = form.querySelector('[name=qty]'), context = form.querySelector('#purchase-context'), quote = form.querySelector('#purchase-quote');
  quantity.setCustomValidity(supplier?.enabled ? '' : 'This supplier is currently unavailable.');
  if (!supplier) { context.textContent = 'This supplier is no longer available.'; quote.textContent = ''; return; }
  quantity.min = String(Math.ceil(supplier.min / supplier.lot) * supplier.lot); quantity.max = String(supplier.stock); quantity.step = String(supplier.lot);
  context.textContent = `${supplier.name} · ${sourcingOrigins[supplier.id] || "Unspecified origin"}
${exactMoney(supplier.price)} per unit + ${exactMoney(supplier.fee)} per order
Estimated arrival ${simDate(state.hour + supplier.lead)} · Pay ${supplier.term} h after receipt
Supplier stock available: ${supplier.stock} · Minimum ${quantity.min} · Lot size ${supplier.lot}.${supplier.enabled ? '' : ' This supplier is currently disabled.'}`;
  const added = company().purchases.reduce((units, p) =>
    p.item === supplier.item && !reviewed.has(p.id) ? units + p.qty : units, 0);
  if (added) {
    context.textContent = `Your firm ordered ${added} more ${added === 1 ? 'unit' : 'units'} of this component while this form was open. Check the quantity before ordering again.\n` + context.textContent;
  }
  const evidence = form.querySelector('[data-view-key="decision-evidence"]');
  if (evidence && evidence.dataset.revision !== String(state.revision)) {
    evidence.dataset.revision = String(state.revision);
    evidence.innerHTML = '<summary>Supplier history & ESG evidence</summary>' + supplierDecisionEvidence(supplier);
  }
  const qty = Number(quantity.value);
  if (supplier.enabled && supplier.stock < Number(quantity.min)) {
    const message = 'Stock is below the minimum order. Choose another supplier or wait for replenishment.';
    quantity.setCustomValidity(message);
    quote.textContent = message;
    return;
  }
  const cost = qty * supplier.price + supplier.fee;
  quote.textContent = Number.isSafeInteger(qty) && qty > 0
    ? `${exactMoney(cost)} total · ${exactMoney(cost / qty)} per unit including the fee · ${precise(qty * (supplier.carbon + supplier.freight))} kg CO₂e.`
    : 'Enter a positive whole number for a quote.';
}
function sessionSettingsCommand(current, form) {
  const hours = Number(form.get('days')) * 24, rounded = Math.round(hours);
  if (!Number.isFinite(hours) || Math.abs(hours - rounded) > 1e-8) throw new Error('Duration must be a whole number of simulation hours.');
  const speed = Number(form.get('speed'));
  if (!Number.isInteger(speed) || speed < 1 || speed > 120) throw new Error('Choose a clock speed from 1 to 120 seconds per simulation hour.');
  const command = { type: 'configure', studentAccess: form.has('studentAccess'), name: form.get('name'), secondsPerHour: speed };
  // A closed session can end before day one or between days. Saving unrelated
  // settings must preserve that exact end and must not reopen the session.
  if (rounded !== current.endHour) {
    if (rounded < Math.max(24, current.hour) || rounded > 4320) throw new Error('Choose a duration of at least one day, no earlier than the current simulation hour, and at most 180 days.');
    command.endHour = rounded;
  }
  return command;
}
function focusWorkspacePane(id) {
  const title = root.querySelector('#pane-' + id);
  if (!title) return root.querySelector('.page-heading h1')?.focus();
  title.focus({ preventScroll:true });
  const bounds = title.getBoundingClientRect?.();
  if (bounds && (bounds.top < 60 || bounds.bottom > innerHeight / 2)) {
    title.closest('.student-pane')?.scrollIntoView({ block:'start' });
  }
}
function closeMobileMenu() {
  const toggle = root.querySelector('.mobile-menu-toggle');
  if (!toggle) return;
  toggle.setAttribute('aria-expanded', 'false');
  toggle.closest('.workspace-nav').classList.remove('mobile-menu-open');
}

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && root.querySelector('.mobile-menu-open')) {
    closeMobileMenu();
    root.querySelector('.mobile-menu-toggle')?.focus();
  }
});

async function action(name, id) {
  if (name === 'discussion-csv') return exportDiscussion();
  if (name === 'nav' && id === 'debrief' && !isTeacher()) return;
  if (name === 'team-step') return command({type:'teamStep',hours:Number(id)});
  if (name === 'finish-team-block') return modal('End independent play?', '<p>This closes the current block of independent phases for all teams and records unfinished results as partial.</p>', () => command({type:'finishTeamBlock'}), 'End independent play');
  if (name === 'tariff-preview' && Object.hasOwn(tariffHistory, id)) { previewTariff = id; render(); return; }
  if (name === 'disruption-tab' && Object.hasOwn(disruptionTabs, id)) { disruptionTab = id; render(); return; }
  if (name === 'disruption-preset') { await applyDisruption(id); return; }
  if (name === 'pane-wide' || name === 'pane-reset') {
    if (!Object.hasOwn(studentPanels, id)) return;
    if (name === 'pane-wide') panelLayouts.set(id, { ...panelLayouts.get(id), full: true }); else panelLayouts.delete(id);
    const pane = root.querySelector('[data-pane-id="' + id + '"]');
    if (pane) { applyPaneLayout(pane); refreshPanelRows(pane.parentElement); }
    rememberWorkspaceView(); return;
  }
  if (name === 'pane-earlier' || name === 'pane-later') {
    const visible = [...openPanels].filter(id => studentPanelVisible(id, workspaceFeatureVisible)), index = visible.indexOf(id);
    const target = visible[index + (name === 'pane-later' ? 1 : -1)];
    if (target) reorderWorkspacePanel(id, target, name === 'pane-later'); return;
  }
  if (name === 'business-updates') { channel = 'business'; return action('nav', 'messages'); }
  if (name === 'business-note') { const feed = businessFeedState(); feed.selected = id; render(); return; }
  if (name === 'business-prev' || name === 'business-next') { const feed = businessFeedState(); feed.page = Math.max(0, feed.page + (name === 'business-next' ? 1 : -1)); render(); return; }
  if (name === 'message-sounds') {
    sounds().setEnabled(!sounds().enabled);
    const control = root.querySelector('[data-action=message-sounds]');
    if (control) { control.textContent = `Sound: ${sounds().enabled ? 'on' : 'off'}`; control.setAttribute('aria-pressed', String(sounds().enabled)); }
    return;
  }
  if (name === 'toggle-mobile-menu') {
    const toggle = root.querySelector('.mobile-menu-toggle');
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(open));
    if (!open) closeWorkspaceMenus();
    toggle.closest('.workspace-nav').classList.toggle('mobile-menu-open', open);
    return;
  }
  if (name === 'workspace-tool') {
    const tool = workspaceTools.find(tool => tool.id === id);
    if (!tool) return;
    if (tool.categories || workspaceDestinations(tool, isTeacher(), workspaceFeatureVisible).length > 1) {
      openWorkspaceMenu(id, !globalThis.matchMedia?.('(pointer:coarse)').matches, true); return;
    }
    closeWorkspaceMenus(); closeMobileMenu();
    if (tool.channel) {
      if (page === 'workspace' && openPanels.has('messages')) { focusWorkspacePane('messages'); return; }
      if (!heldMessage) channel = 'all';
      return action('nav', 'messages');
    }
    if (tool.page === 'reports' && isTeacher() && preview) {
      selectedCompanies = new Set([preview]); page = 'reports'; render(); return;
    }
    if (tool.page) return action('nav', tool.page);
    const destination = workspaceDestinations(tool, isTeacher(), workspaceFeatureVisible)[0];
    if (destination) return action('open-workspace-panel', destination);
    return;
  }
  if (name === 'reachable-orders') {
    reachableOnly = !reachableOnly;
    render(); root.querySelector('[data-action="reachable-orders"]')?.focus(); return;
  }
  if (name === 'order-history') { reachableOnly = false; showOrderHistory = !showOrderHistory; render(); root.querySelector('[data-action="order-history"]')?.focus(); return; }
  if (name === 'report-back') { root.querySelector('#menu-sales').hidden = false; root.querySelector('#menu-category-' + id).hidden = true; const owner = root.querySelector('.menu-category[data-id="' + id + '"]'); owner.setAttribute('aria-expanded', 'false'); owner.focus(); return; }
  if (name === 'trend-scope') {
    selectedCompanies = new Set(id === 'mine' && company() ? [company().id] : []);
    render(); root.querySelector('[data-action="trend-scope"]:enabled')?.focus({ preventScroll:true }); return;
  }
  if (name === 'report-category') { openReportCategory(id, true); return; }
  if (name === 'open-workspace-panel') {
    if (!studentPanelVisible(id, workspaceFeatureVisible)) return;
    closeWorkspaceMenus(); closeMobileMenu();
    openPanels.add(id); selectedPanel = id; page = 'workspace'; render();
    focusWorkspacePane(id); return;
  }
  if (name === 'report-prev' || name === 'report-next') { const filters = reportFilters(id); filters.page = Math.max(0, filters.page + (name === 'report-next' ? 1 : -1)); render(); return; }
  if (name === 'operational-csv') {
    const data = buildOperationalReport(state, id, reportFilters(id));
    csv(id + '.csv', [data.columns.map(c => c.label + (c.type === 'money' ? ' (EUR)' : c.type === 'time' ? ' (simulation UTC)' : '')), ...orderedOperationalRows(data, id).map(row => row.map((value, i) => value == null ? '' : data.columns[i].type === 'money' ? value / 100 : data.columns[i].type === 'time' ? simDate(value) : value))]); return;
  }
  if (name === 'refresh-report') { await load(); return; }
  const c = company();
  if (name === 'submit') return;
  if (name === 'decision-timing' || name === 'decision-timing-csv') {
    if (!isTeacher()) return;
    const players = decisionTiming();
    if (name === 'decision-timing-csv') {
      csv('student-decision-timestamps.csv', [['Student ID', 'Student', 'Company', 'Real time (UTC)', 'Simulation time (UTC)', 'Decision', 'Gap since previous decision', 'Result'], ...players.flatMap(p => decisionTimingRows(p).map(row => [p.id, p.name, state.companies.find(c => c.id === p.companyId)?.name || '', ...row]))]);
    } else {
      const player = players.find(p => p.id === id); if (!player) return;
      const entries = [...player.timed, ...player.entries.filter(entry => !Number.isFinite(entry.timestamp))];
      modal(`Decision history · ${esc(player.name || player.id)}`, `<p class="form-note">Real timestamps are recorded when decisions are accepted. Gaps compare this student's accepted business decisions only. Review the decisions in context before drawing conclusions about automation.</p>${table(['Real time (UTC)', 'Simulation time', 'Decision', 'Gap since previous', 'Result'], decisionTimingRows(player).map((row, i) => [sortCell(esc(row[0]), Number.isFinite(entries[i].timestamp) ? entries[i].timestamp : null), sortCell(esc(row[1]), entries[i].hour), esc(row[2]), sortCell(esc(row[3]), entries[i].gap ?? null), esc(row[4])]), 'No decisions.', `timing-${player.id}`)}`);
    }
    return;
  }
  if (name === 'profile') { modal('My profile & statistics', '<p><strong>' + esc((user || actor).name) + '</strong></p><p>' + esc((user || actor).role) + '</p><p>' + sessions.length + ' classroom sessions · ' + sessions.filter(s => s.status === 'completed').length + ' completed</p>'); return; }
  if (name === 'copy-session') { const link = new URL(location.href); link.search = ''; link.hash = ''; link.searchParams.set('session', id); try { await navigator.clipboard.writeText(link.href); toast('Session link copied. Sign-in and membership are still required.'); } catch { modal('Copy session link', field('link', 'Select and copy this link', link.href, 'url', 'readonly')); } return; }
  if (name === 'test-leave') { leaveTest(); return; }
  if (name === 'test-retry') { await load(); return; }
  if (testRoom && ['sessions','logout','test-leave'].includes(name)) { leaveTest(); return; }
  if (name === 'saved-tests') { await savedTests(); return; }
  if (name === 'new-test') { await startTestSetup(id); return; }
  if (name === 'test-students' || (testRoom && name === 'roster')) { await testStudents(); return; }
  if (name === 'test-end') { modal('Delete this test session?', '<p>This permanently deletes the test students and all their decisions and disconnects every test tab.</p>', async () => { await testRoom.call('end'); leaveTest(); }, 'Delete test session'); return; }
  if (testRoom && ['create','join','replay','assign'].includes(name)) throw new Error('This action is unavailable in a temporary test round.');
  if (name === 'session-test') { await savedTests(id); return; }
  if (['session-close', 'session-delete', 'sessions-delete'].includes(name)) {
    if (!health?.sessionLifecycle) { modal('Server update needed', '<p>This classroom server needs the session-management update before sessions can be closed or deleted.</p>'); return; }
    const deleting = name !== 'session-close', targets = name === 'sessions-delete' ? sessions.filter(s => s.status !== 'completed') : sessions.filter(s => s.id === id);
    const completed = new Set();
    modal(deleting ? 'Delete sessions?' : 'Close session?', '<p>' + (deleting ? 'Remove these sessions from everyone’s list and revoke access. Stored records are retained on the server; this does not permanently erase data. Export anything you need first.' : 'Stop the clock and move this session to Past sessions. Students lose access to this session. Results remain available to instructors. Extend its duration in settings to resume.') + '</p><ul>' + targets.map(s => '<li>' + esc(s.name) + '</li>').join('') + '</ul>' + (deleting ? field('confirmation', 'Type DELETE to confirm', '', 'text', 'pattern="DELETE" autocomplete="off"') : ''), async f => {
      if (deleting && f.get('confirmation') !== 'DELETE') throw new Error('Type DELETE to confirm.');
      try { for (const target of targets) { if (completed.has(target.id)) continue; await lifecycleRequest(target.id, deleting ? 'deleteSession' : 'closeSession'); completed.add(target.id); } }
      catch (error) { await enter(); throw new Error(completed.size + ' of ' + targets.length + ' sessions updated. ' + error.message + ' Retry to update only the remaining sessions.'); }
      await enter(); toast(completed.size + (deleting ? ' sessions deleted.' : ' session closed.'));
    }, deleting ? 'Delete sessions' : 'Close session'); return;
  }
  if (name === 'session-export') {
    const data = await api('/sessions/' + encodeURIComponent(id) + '/replay');
    download('session-' + id + '.json', data);
    toast('JSON download requested.');
    return;
  }
  if (name === 'open-session' || name === 'session-codes') { selectSession(id); page = 'admin'; await enter(); if (name === 'session-codes') await action('roster'); return; }
  if (name === 'sessions') { solo = null; selectSession(null); await enter(); return; }
  if (name === 'retry-start') { await startWorkspace(); return; }
  if (name === 'forget-server') { backend = localWorkspace ? '' : classroomBackend; localStorage.removeItem('studio-backend'); health = null; state = null; try { health = await api('/health'); } catch {} if (firebaseClient?.user) await enterFirebase(); else renderWelcome(); return; }
  if (name === 'retry-decision') {
    const pending = JSON.parse(sessionStorage.getItem(`studio-pending:${backend}:${actor.id}:${sessionId}`) || 'null');
    if (!pending) return;
    const original = pending.command;
    const sent = heldMessage;
    await command(original);
    // Only retire the recovered message. The user may already be writing another.
    if (original.type === 'message' && sent && sent === heldMessage && sent.key === conversationKey() &&
        sent.recipient === original.channel && sent.draft === original.text) {
      heldMessage = { ...sent, draft:'' };
    }
    render(); return;
  }
  if (name === 'close') { dialog.close(); if (state) render(); return; }
  const shortcut = name === 'nav' && !isTeacher() && (id === 'supply' ? 'inventory' : Object.hasOwn(studentPanels, id) && id);
  if (shortcut) id = shortcut;
  if (shortcut || name === 'panel' || name === 'close-panel') {
    if (!studentPanelVisible(id, workspaceFeatureVisible)) return;
    if (name === 'close-panel' || (name === 'panel' && page === 'workspace' && openPanels.has(id) && selectedPanel === id)) {
      openPanels.delete(id);
      if (id === 'production') shiftDraft = undefined;
      if (id === 'messages') heldMessage = undefined;
      if (id === 'shipments') shipmentFilter = 'all';
      if (id === 'orders') showOrderHistory = reachableOnly = false;
      if (id === 'logistics') routeExample = 10;
      if (id === 'suppliers') purchaseItem = undefined;
      if (!openPanels.has('energy') && !openPanels.has('energySuppliers')) tariffShift = undefined;
      if (selectedPanel === id) selectedPanel = [...openPanels].filter(key => studentPanelVisible(key, workspaceFeatureVisible)).at(-1) || null;
    } else { openPanels.add(id); selectedPanel = id; }
    page = 'workspace';
    render();
    focusWorkspacePane(id);
    return;
  }
  if (name === 'nav') { page = id; if (['admin','overview','debrief','reports'].includes(id) && preview && isTeacher()) { if (id === 'reports') selectedCompanies.clear(); preview = undefined; await load(); } else render(); return; }
  if (name === 'solo') { solo = (await import('./src/solo.mjs?v=ee9f1aebd078')).soloAdapter(); sessionId = 'solo'; page = 'overview'; preview = undefined; await load(); return; }
  if (name === 'switch-solo') { solo.switchRole(isTeacher() ? 'student' : 'instructor'); preview = undefined; page = isTeacher() ? 'overview' : 'admin'; await load(); return; }
  if (name === 'demo') { await signIn(await api('/demo', { username: id })); return; }
  if (name === 'logout') { if (!solo && token) { try { await api('/logout', {}); } catch {} } if (firebaseClient?.user) await firebaseClient.logout(); solo = null; state = null; actor = null; user = null; token = ''; sessionId = null; sessionStorage.removeItem('studio-token'); selectSession(null); renderWelcome(); return; }
  if (name === 'google-signin') { const auth = await getFirebase(); await auth.google(); await enterFirebase(); return; }
  if (name === 'firebase-refresh') { await firebaseClient.refresh(); await enterFirebase(); return; }
  if (name === 'firebase-verify') { await firebaseClient.verify(); toast('Verification email sent.'); return; }
  if (name === 'reset-password') { modal('Reset your password', field('email', 'Account email', '', 'email'), async f => { await (await getFirebase()).reset(f.get('email')); toast('If the account exists, Firebase will email password-reset instructions.'); }, 'Send reset email'); return; }
  if (name === 'preview') { preview = id; page = 'overview'; await load(); return; }
  if (name === 'offer') {
    const o = c.offers.find(x => x.id === id);
    modal('Edit sales offer', `<div class="form-grid">${field('price', 'Price per unit (EUR)', o.price / 100, 'number', 'min="50" max="10000" step="0.01"')}${field('delivery', 'Delivery promise (hours)', o.delivery, 'number', 'min="6" max="720"')}${field('min', 'Minimum quantity', o.min, 'number', 'min="1"')}${field('max', 'Maximum quantity', o.max, 'number', 'min="1"')}${field('payment', 'Payment after receipt (hours)', o.payment, 'number', 'min="0" max="720"')}${check('enabled', 'Offer active', o.enabled)}</div>`, f => command({ type: 'offer', offerId: id, price: Math.round(value(f, 'price') * 100), delivery: value(f, 'delivery'), min: value(f, 'min'), max: value(f, 'max'), payment: value(f, 'payment'), enabled: f.has('enabled') }), 'Save offer');
  }
  if (name === 'dispatch') openDispatch(id);
  if (name === 'inventory-write-off') {
    const choices = Object.entries(company().inventory).filter(([, stock]) => stock.qty > 0)
      .map(([item, stock]) => [item, itemName(state, item) + ' (' + number(stock.qty) + ' available)']);
    if (choices.length) modal('Write off inventory', '<p>Discard damaged or obsolete stock. This permanently removes the units and charges their carrying value to operating expenses. Previously incurred emissions remain in the company footprint.</p>' +
      select('item', 'Inventory item', choices, choices[0][0]) + field('qty', 'Units to write off', 1, 'number', 'min="1" step="1" required'),
      data => command({ type: 'writeOff', item: data.get('item'), qty: value(data, 'qty') }), 'Confirm write-off');
  }
  if (name === 'compare-shift') {
    if (!['0', '1', '2'].includes(id)) return;
    tariffShift = Number(id);
    for (const target of root.querySelectorAll('[data-energy-comparison]')) {
      const focused = target.contains(document.activeElement);
      target.innerHTML = energyPage('comparison');
      if (focused) target.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    }
    return;
  }
  if (name === 'choose-component') {
    const target = root.querySelector('[data-supplier-choices]');
    if (!target || !Object.hasOwn(productionRecipe(state), id)) return;
    purchaseItem = id;
    target.innerHTML = supplierChoices();
    target.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    return;
  }
  if (name === 'purchase') openPurchase(id);
  if (name === 'staff') modal('Change staffing', `<p class="form-note">${c.workers} current workers. Enter a positive number to recruit or negative to reduce. Recruitment costs €250 per worker; severance €500. Effective in 48 h.</p>${field('delta', 'Change in workers', 1, 'number', 'min="-20" max="20"')}`, f => command({ type: 'staff', delta: value(f, 'delta') }));
  if (name === 'annuity') modal('Request annuity loan', '<p class="form-note">Funding in 48 simulation hours. The first weekly payment is due one week after the request. Annual interest is 8%.</p>' + field('amount', 'Principal (EUR)', 10000, 'number', 'min="1000" max="150000" step="0.01"') + field('weeks', 'Term (weeks)', 2, 'number', 'min="1" max="20"'), f => command({ type: 'loan', plan: 'annuity', repaymentAnchor: 'request', amount: Math.round(value(f, 'amount') * 100), weeks: value(f, 'weeks') }));
  if (name === 'loan') modal('Request bullet loan', '<p class="form-note">Funds arrive in 24 simulation hours. Principal and 9% simple annual interest are repaid at maturity.</p>' + field('amount', 'Principal (EUR)', 10000, 'number', 'min="1000" max="150000" step="0.01"') + field('days', 'Term (days)', 7, 'number', 'min="7" max="90"'), f => command({ type: 'loan', amount: Math.round(value(f, 'amount') * 100), term: value(f, 'days') * 24 }));
  if (name === 'deposit') modal('Place term deposit', '<p class="form-note">Cash is deducted immediately. Principal and 4% simple annual interest return at maturity.</p>' + field('amount', 'Principal (EUR)', 1000, 'number', 'min="100" max="100000" step="0.01"') + field('weeks', 'Term (weeks)', 1, 'number', 'min="1" max="26"'), f => command({ type: 'deposit', amount: Math.round(value(f, 'amount') * 100), weeks: value(f, 'weeks') }));
  if (name === 'invest') { const inv = INVESTMENTS[id]; modal(unitText(inv.name), `<p>${money(inv.cost)} is prepaid now. The investment becomes operational after ${inv.delay} simulation hours, at ${simDate(state.hour + inv.delay)}.</p><p class="form-note">This accepted contract will remain pending if the session ends before activation.</p>`, () => command({ type: 'invest', kind: id }), 'Confirm investment'); }
  if (name === 'energy-switch') { const e = state.catalog.energy.find(x => x.id === id); modal(`Switch to ${esc(e.name)}`, `<p>Agreement fee ${money(e.fee)} paid now. Switch effective at ${simDate(state.hour + e.delay)}. Standing charge ${exactMoney(e.daily)} per day. Existing inventory retains its original footprint.</p>`, () => command({ type: 'energy', energyId: id }), 'Confirm switch'); }
  if (name === 'budget') modal('Daily research & marketing', `<div class="form-grid">${field('research', 'Research (EUR per day)', c.research / 100, 'number', 'min="0" max="1000" step="0.01"')}${field('marketing', 'Marketing (EUR per day)', c.marketing / 100, 'number', 'min="0" max="1000" step="0.01"')}</div><p class="form-note">Costs recur at every daily close. Quality grows with the square root of research spending; marketing changes the demand score.</p>`, f => command({ type: 'budget', research: Math.round(value(f, 'research') * 100), marketing: Math.round(value(f, 'marketing') * 100) }));
  if (name === 'reorder') { const policy = c.reorder[id], defaults = reorderDefaults(id); modal(`Replenishment · ${itemName(state, id)}`, `${select('supplierId', 'Preferred supplier', state.catalog.suppliers.filter(s => s.item === id && s.enabled).map(s => [s.id, `${s.name} · lot ${s.lot}`]), policy?.supplierId)}<div class="form-grid">${field('point', 'Reorder point (stock + incoming)', policy?.point ?? defaults.point, 'number', 'min="0"')}${field('qty', 'Quantity per order', policy?.qty ?? defaults.qty, 'number', 'min="1"')}</div>${check('enabled', 'Enable this policy', policy?.enabled ?? true)}<p class="form-note">Only runs after the replenishment investment is active. The assistant reports blocked orders and retries hourly.</p>`, f => command({ type: 'reorder', supplierId: f.get('supplierId'), point: value(f, 'point'), qty: value(f, 'qty'), enabled: f.has('enabled') })); }
  if (name === 'step') { if (id === 'custom') modal('Advance the simulation', field('hours', 'Hours to advance (1–168)', 24, 'number', 'min="1" max="168"'), f => command({ type: 'step', hours: value(f, 'hours') }), 'Advance'); else { await command({ type: 'step', hours: Number(id) }); render(); } }
  if (name === 'clock') { await command({ type: 'clock', status: id }); render(); }
  if (name === 'clock-speed') {
    const band = clockSpeedBands.find(b => b.id === id);
    if (!band || !isTeacher() || solo || ['completed','archived'].includes(state.status)) return;
    await command({ type: 'clock', status: state.status, secondsPerHour: clockBandMidpoint(band) });
    render();
  }
  if (name === 'settings') modal('Session settings', `${check('studentAccess', 'Open session to students', state.studentAccess !== false)}${field('name', 'Session name', state.name, 'text', 'maxlength="120"')}<div class="form-grid">${field('days', 'Total duration from start (days)', state.endHour / 24, 'number', `min="${Math.min(state.endHour, Math.max(24, state.hour)) / 24}" max="180" step="any" ${state.course ? 'readonly title="Phase durations are fixed at creation"' : ''}`)}${field('speed', 'Real seconds per simulation hour', state.secondsPerHour, 'number', 'min="1" max="120"')}</div>`, async f => { if (!solo && !testRoom && !health?.atomicSessionSettings) throw new Error('The classroom backend needs the Settings update before changes can be saved.'); await command(sessionSettingsCommand(state, f)); }, 'Save settings');
  if (name === 'events') modal('Pending & completed outcomes', table(['Company', 'Outcome', 'Scheduled time', 'State'], state.events.filter(e => !c || e.companyId === c.id).slice().sort((a, b) => a.at - b.at).map(e => [esc(state.companies.find(c => c.id === e.companyId)?.name), esc(unitText(e.description)), sortCell(simDate(e.at), e.at), esc(e.blocked || e.status)])));
  if (name === 'create') modal('Create a classroom session', createSessionFields(), createClassroom, 'Create session');
  if (name === 'join') { selectSession(null); renderLobby(); return; }
  if (name === 'roster') { roster = await api(`/sessions/${sessionId}/roster`); modal('Companies & join codes', `<p class="form-note">Share each code with that company’s students. Codes do not grant instructor access.</p>${table(['Company', 'Student join code', ''], roster.invites.map(i => [esc(state.companies.find(c => c.id === i.companyId)?.name), `<code>${esc(i.code)}</code>`, button('rename', 'Rename', i.companyId, 'small')]))}${table(['Participant', 'Company', ''], roster.members.filter(u => u.role === 'student').map(u => [esc(u.name), esc(state.companies.find(c => c.id === u.companyId)?.name), button('assign', 'Reassign', u.id, 'small')]))}`); }
  if (name === 'rename') modal('Rename company', field('name', 'Company name', state.companies.find(c => c.id === id).name, 'text', 'maxlength="60"'), f => command({ type: 'renameCompany', companyId: id, name: f.get('name') }));
  if (name === 'assign') modal('Assign student to a company', `<p class="form-note">Previous team and peer channels will no longer be accessible. Membership is checked on each request.</p>${select('companyId', 'Company', state.companies.filter(c => c.id !== 'benchmark' && !c.id.startsWith('opponent-')).map(c => [c.id, c.name]), roster.members.find(u => u.id === id)?.companyId)}`, async f => { await api(`/sessions/${sessionId}/assign`, { userId: id, companyId: f.get('companyId') }); await load(false); });
  if (name === 'catalog-list') {
    const markets = id === 'markets';
    modal(`${id.charAt(0).toUpperCase() + id.slice(1)} catalogue`,
      (markets ? '<p class="form-note">All teams compete for one shared demand pool per market. Poisson arrivals are sampled each simulation hour. Edit λ before or during play.</p>' : '') +
      table(['Name', ...(markets ? ['Demand model'] : []), 'State', ''], state.catalog[id].map(x => [esc(x.name), ...(markets ? [x.lambda === undefined ? `Legacy · ${number(x.volume)} units / 6 h` : `Poisson · λ ${precise(x.lambda)} units / h`] : []), x.enabled ? 'Enabled' : 'Disabled', button('catalog-edit', 'Edit', `${id}:${x.id}`, 'small')]), 'Nothing here yet.', `catalog-${id}`));
  }
  if (name === 'catalog-edit') {
    const [collection, rowId] = id.split(':'), row = state.catalog[collection].find(x => x.id === rowId);
    const markets = collection === 'markets';
    const fields = { suppliers: ['price', 'stock', 'replenish', 'lead', 'term', 'reliability'], routes: ['hours', 'fixed', 'unit', 'term', 'reliability'], markets: ['lambda', 'referencePrice', 'greenWeight'], energy: ['fee', 'daily', 'delay'] }[collection];
    const help = markets
      ? `Demand follows a Poisson distribution: λ is the expected number of unit arrivals per simulation hour across all teams, not a guaranteed quantity. For example, λ = 20 means an average of 480 units per day. Changes apply from the next simulation hour. Zero or Disabled stops new demand; accepted orders remain.${row.lambda === undefined ? ' This saved market still uses the legacy six-hour model. Saving this form switches it to hourly Poisson demand; the suggested λ preserves its average demand per day.' : ''}`
      : 'Money fields are integer cents; time fields are hours; reliability is percent; stock is units. Changes affect future contracts.';
    const labels = { price: 'Unit price (cents)', fixed: 'Fixed freight (cents)', unit: 'Freight / unit (cents)', referencePrice: 'Reference price (cents)', fee: 'Switch fee (cents)', daily: 'Standing charge (cents/day)', lambda: 'Demand rate λ (units / simulation hour)', greenWeight: 'Carbon preference (%)', stock: 'Available stock', replenish: 'Daily replenishment', lead: 'Lead time (hours)', term: 'Payment term (hours)', hours: 'Transit (hours)', delay: 'Switch delay (hours)', reliability: 'On-time probability (%)' };
    modal(row.name, `<p class="form-note">${help}</p><div class="form-grid">${fields.map(k => field(k, labels[k], k === 'lambda' ? (row.lambda ?? row.volume / 6) : (row[k] ?? 0), 'number', k === 'lambda' ? 'min="0" max="1000" step="any" required' : 'min="0"')).join('')}${check('enabled', 'Enabled', row.enabled)}</div>`, f => command({ type: 'catalog', collection, id: rowId, patch: { ...Object.fromEntries(fields.map(k => [k, value(f, k)])), enabled: f.has('enabled') } }));
  }
  if (name === 'replay') download('simulation-replay.json', await api(`/sessions/${sessionId}/replay`));
  if (name === 'report-csv') csv('daily-report.csv', [['Simulation time (UTC)', 'Company', `${reportTypes[report][0]} (${reportTypes[report][1]})`], ...reportRows(reportSnapshots(reportRange))]);
  if (name === 'ledger-csv') csv('transaction-journal.csv', [['Hour', 'Simulation time (UTC)', 'Transaction', 'Account', 'Debit positive / credit negative (EUR)'], ...c.ledger.flatMap(l => Object.entries(l.lines).map(([a, n]) => [l.hour, simDate(l.hour), l.description, a, n / 100]))]);
}
// Native disclosure supports Enter/Space and Tab; arrows add a quick shortcut.
document.addEventListener('keydown', event => {
  const menu = event.target.closest?.('.account-menu');
  if (!menu) return;
  const summary = menu.querySelector('summary');
  if (event.key === 'Escape' && menu.open) {
    event.preventDefault(); menu.open = false; summary.focus(); return;
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  if (!menu.open && event.target !== summary) return;
  event.preventDefault(); menu.open = true;
  const items = [...menu.querySelectorAll('button:not(:disabled)')];
  if (!items.length) return;
  const index = items.indexOf(document.activeElement);
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
    : event.key === 'ArrowDown' ? (index + 1) % items.length
    : (index < 0 ? items.length - 1 : (index - 1 + items.length) % items.length);
  items[next].focus();
});
document.addEventListener('focusin', event => {
  document.querySelectorAll('.account-menu[open]').forEach(menu => {
    if (!menu.contains(event.target)) menu.open = false;
  });
});
document.addEventListener('click', event => {
  document.querySelectorAll('.account-menu[open]').forEach(menu => {
    const action = event.target.closest('button');
    if (!menu.contains(event.target)) menu.open = false;
    else if (action && !action.disabled) { menu.open = false; menu.querySelector('summary').focus(); }
  });
});
document.addEventListener('click', async event => {
  const messageControl = event.target.closest('[data-message-tool], [data-ready-message]');
  if (messageControl) { event.preventDefault(); editMessage(messageControl); return; }
  if (!event.target.closest('.workspace-nav')) {
    closeWorkspaceMenus();
    if (root.querySelector('.mobile-menu-open')) closeMobileMenu();
  }
  const sortButton = event.target.closest('[data-table-sort]');
  if (sortButton) { event.preventDefault(); sortTable(sortButton); return; }
  const b = event.target.closest('[data-action]'); if (!b || b.disabled || b.dataset.action === 'submit') return;
  event.preventDefault();
  if (b.getAttribute('aria-disabled') === 'true') return;
  if (['nav','workspace-tool','toggle-mobile-menu','open-workspace-panel','close-panel'].includes(b.dataset.action)) {
    const notice = document.querySelector('#toast');
    if (notice) notice.textContent = '';
  }
  const workspaceChoice = b.closest('.workspace-tool-choices');
  if (workspaceChoice) dialog.close();
  b.disabled = true; b.setAttribute('aria-busy', 'true');
  try {
    await action(b.dataset.action, b.dataset.id);
    if (!['toggle-mobile-menu', 'workspace-tool', 'report-category'].includes(b.dataset.action) && !dialog.open && page !== 'workspace' && (workspaceChoice || b.closest('.workspace-nav'))) root.querySelector('.page-heading h1')?.focus();
  } catch (e) { toast(e.message); } finally { b.disabled = false; b.removeAttribute('aria-busy'); }
});
document.addEventListener('submit', async event => {
  const form = event.target; if (form.id === 'modal-form') return;
  event.preventDefault(); submittingForms.add(form); const f = new FormData(form), submit = form.querySelector('[data-action="submit"]'); if (submit) submit.disabled = true;
  try {
    if (form.id === 'session-entry-form') {
      const requested = String(f.get('sessionId') || '').trim();
      const result = await api('/enter', { sessionId: requested, code: f.get('code') || undefined });
      if (result.requiresCompanyCode) { renderLobby('', requested, true); return; }
      selectSession(result.sessionId); await enter();
    }
    if (form.id === 'ai-settings-form') {
      aiSettings=await api('/opponents/settings',{provider:f.get('provider'),model:f.get('providerModel'),key:f.get('providerKey')});
      renderAdminHome();toast('Account AI settings saved.');
    }
    if (form.id === 'create-session-form') await createClassroom(f);
    if (form.id === 'login-form') await signIn(await api('/login', Object.fromEntries(f)));
    if (form.id === 'register-form') await signIn(await api('/register', Object.fromEntries(f)));
    if (form.id === 'firebase-login-form') { await (await getFirebase()).login(f.get('email'), f.get('password')); await enterFirebase(); }
    if (form.id === 'firebase-register-form') { await (await getFirebase()).register(f.get('name'), f.get('email'), f.get('password')); await enterFirebase(); }
    if (form.id === 'backend-form') await connectBackend(f.get('backend'));
    if (form.id === 'shifts-form') { await command({ type: 'shifts', shifts: [0, 1, 2].map(i => f.has(`shift${i}`)) }); shiftDraft = undefined; render(); }
    if (form.id === 'effects-form') { await command({ type: 'configure', carbonDemand: f.has('carbonDemand') }); render(); }
    if (form.dataset.feature) { await command({ type: 'configure', feature: form.dataset.feature, visible: f.has('visible'), allowed: f.has('allowed') }); render(); }
    if (form.id === 'message-form') {
      const sent = heldMessage;
      typingInputAt = 0; void syncTyping(true);
      await command({ type: 'message', channel: f.get('recipient') || channel, text: f.get('text') });
      if (heldMessage === sent && sent) heldMessage = { ...sent, draft:'' };
      sounds().play('sent'); render();
    }
  } catch (e) {
    reportFormError(form, e);
    if (form.id === 'message-form' || form.id === 'shifts-form' || form.id === 'effects-form' || form.dataset.feature) showPendingDecision(form);
  }
  finally { submittingForms.delete(form); if (submit) submit.disabled = false; }
});
document.addEventListener('change', async event => {
  const target = event.target;
  if (target.name === 'shipment-filter') {
    shipmentFilter = target.value;
    render(); root.querySelector('[name=shipment-filter]')?.focus({ preventScroll:true }); return;
  }
  if (target.form?.id === 'shifts-form') return updateSchedule(target.form);
  if (target.name?.startsWith('operational-')) {
    const id = target.closest('[data-report-id]').dataset.reportId;
    reportFilters(id)[target.name.slice(12)] = target.value; reportFilters(id).page = 0; render();
    root.querySelector('[data-report-id="' + id + '"] [name="' + target.name + '"]')?.focus(); return;
  }
  if (target.name === 'recipient') {
    rememberMessage(target.form);
    const send = target.form?.querySelector('[data-action="submit"]');
    if (send) send.textContent = sendLabel(target.value);
    typingInputAt = 0; void syncTyping(true);
  }
  if (target.name === 'productId') { const img = target.form.querySelector('[data-product-preview]'); img.src = target.value + '.png'; img.alt = products[target.value].name + ' component guide';
    const pricing = target.form.querySelector('[data-pricing-inventory]');
    if (pricing) {
      const format = target.form.elements.inventoryStatement.value;
      pricing.innerHTML = pricingInventoryFields(target.value);
      target.form.elements.inventoryStatement.value = format;
    }
  }
  if (target.name === 'sessionCity') {
    const label = target.form.querySelector('[data-custom-session]');
    const input = label.querySelector('input'), custom = target.value === 'custom';
    label.hidden = !custom; input.disabled = !custom; input.required = custom;
    if (custom) input.focus();
    return;
  }
  try {
    if (target.name === 'stock-finished' || target.name === 'stock-component') {
      const category = target.name.slice(6);
      if (target.checked) inventoryCategories.add(category);
      else inventoryCategories.delete(category);
      render();
      root.querySelector('[name="' + target.name + '"]')?.focus();
    }
    if (target.name === 'discussion-phase' && isTeacher()) {
      discussionPhase = target.value; render();
      root.querySelector('[name=discussion-phase]')?.focus({preventScroll:true}); return;
    }
    if (target.name === 'preview') { preview = target.value || undefined; page = 'overview'; await load(); }
    if (target.name === 'report') { report = target.value; render(); }
    if (target.name === 'range') { reportRange = Number(target.value); render(); }
    if (target.name === 'channel') {
      if (!heldMessage?.draft) heldMessage = undefined;
      channel = target.value; render();
      root.querySelector('[name=channel]')?.focus();
    }
    if (target.name?.startsWith('series-')) { if (!selectedCompanies.size) selectedCompanies = new Set(state.companies.map(c => c.id)); if (target.checked) selectedCompanies.add(target.name.slice(7)); else selectedCompanies.delete(target.name.slice(7)); if (!selectedCompanies.size) { selectedCompanies.add(target.name.slice(7)); toast('Keep at least one company selected to display the report.'); } render(); }
  } catch (e) { toast(e.message); }
});
async function startWorkspace() {
  if (location.hash?.startsWith('#test=')) {
    const testLink = new URLSearchParams(location.hash.slice(1));
    try { const client = (await import('./src/test-client.mjs?v=ee9f1aebd078')).testClient({roomId:testLink.get('test'),key:testLink.get('key')}); await enterTest(client); }
    catch(e) { root.innerHTML = '<main class="welcome"><h1>Test round unavailable</h1><p>' + esc(e.message) + '</p><div class="toolbar">' + (e.status === 403 ? button('retry-start', 'Try again', '', 'primary') : '') + button('test-leave','Return to classroom') + '</div></main>'; }
    return;
  }
  // Restore authentication alongside discovery; never paint a speculative login.
  const authReady = localWorkspace ? null : getFirebase().then(value => ({ value }), error => ({ error }));
  try {
    try { health = await api('/health'); } catch (error) {
      if (token || !localWorkspace) throw error;
      health = null;
    }
    if (!health || health.auth === 'firebase') {
      const restored = authReady ? await authReady : { value: await getFirebase() };
      if (restored.error) throw restored.error;
      if (restored.value.user) await enterFirebase();
      else renderWelcome();
    } else if (token) {
      try { await enter(); } catch (error) {
        if (error.status !== 401) throw error;
        token = ''; sessionStorage.removeItem('studio-token'); renderWelcome();
      }
    } else renderWelcome();
  } catch (error) {
    renderWorkspaceUnavailable();
  }
}
await startWorkspace();
setInterval(() => { void syncTyping(); }, 2000);
setInterval(() => { if (needsBackgroundPoll()) void refreshInBackground(); }, 3000);

window.addEventListener('popstate', () => { if (user && !solo) enter().catch(e => toast(e.message)); });
window.addEventListener('offline', connectionLost);
window.addEventListener('online', connectionRestored);

// Suspended browser tabs resync as soon as they become visible again.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopTypingJob(); else void syncTyping();
  if (!solo && sessionId && !document.hidden) void refreshInBackground();
});

window.addEventListener('pagehide', stopTypingJob);
window.addEventListener('pagehide', event => { if (!event.persisted) testRoom?.close(); });
