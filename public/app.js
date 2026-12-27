import { dropdown, syncDropdowns } from './dropdown.js';

const $ = s => document.querySelector(s);
const form = $('#form');
let data = { items: [], portfolios: {}, sales: [], durable: true };
let tab = location.hash.slice(1) || 'ideation';
let page = 0, editing = null, variant = 0;

// One icon and one line per stop on the journey: a bulb, a sprout, a rocket.
const STOPS = {
  ideation: ['Where sparks are tested', '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z"/>'],
  incubation: ['Being built and piloted', '<path d="M12 21v-9M12 12C12 7 8 5 4 5c0 5 3 7 8 7zM12 14c0-4 3-6 8-6 0 4-3 6-8 6zM7 21h10"/>'],
  ventures: ['Live in the market', '<path d="M5 15c-1 1-2 4-2 6 2 0 5-1 6-2M9 15l-3-3c2-5 7-9 15-9 0 8-4 13-9 15zM15 9h.01"/>'],
};
function icon(key) {
  const span = el('span', { className: 'icon' });
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${STOPS[key]?.[1] || ''}</svg>`;
  return span;
}

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

async function api(path, method = 'GET', body) {
  let res;
  try {
    res = await fetch('/api/' + path, {
      method, body: body && JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' },
    });
  } catch { throw new Error('No connection to the server.'); }
  const json = await res.json().catch(() => ({}));
  if (res.status === 401) { if (!$('#lock').open) $('#lock').showModal(); }
  if (!res.ok) throw Object.assign(new Error(json.error || 'Request failed.'), { status: res.status });
  return json;
}

// The logo is drawn from the name, so the same name always gets the same logo.
function logo(name) {
  const h = [...name].reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) >>> 0, 7);
  const [bg, ink] = [['#6e1423', '#f3e6c9'], ['#0b3d2e', '#f3e6c9'], ['#d8c29a', '#5a101c'], ['#d8c29a', '#0b3d2e']][h % 4];
  const shape = [
    '<circle cx="50" cy="12" r="44"/>', '<path d="M0 62 64 0v30L30 64z"/>', '<circle cx="8" cy="58" r="34"/>',
    '<path d="M32 4 60 32 32 60 4 32z"/>', '<rect x="34" width="30" height="64"/>', '<path d="M0 0h64L0 40z"/>',
  ][(h >>> 3) % 6];
  const letters = (name.match(/[A-Z0-9]/g) || [name[0] || '?']).slice(0, 2).join('').toUpperCase().replace(/[<&>]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${bg}"/><g fill="#fff" opacity=".16">${shape}</g><text x="32" y="41" font-family="system-ui,Segoe UI,sans-serif" font-size="24" font-weight="700" text-anchor="middle" fill="${ink}">${letters}</text></svg>`;
  return el('img', { className: 'logo', alt: '', src: 'data:image/svg+xml,' + encodeURIComponent(svg) });
}

const days = v => Math.floor((Date.now() - new Date(v.history?.at(-1)?.at || v.created)) / 864e5);
const allStages = () => Object.values(data.portfolios).flatMap(p => p.stages);

function insights() {
  const items = data.items, ideas = data.portfolios.ideation.stages;
  const stat = (value, label) => el('div', {}, el('strong', {}, String(value)), el('small', {}, label));
  $('#stats').replaceChildren(
    stat(items.length, 'ventures'),
    stat(items.reduce((n, v) => n + v.customers, 0), 'customers'),
    stat(items.filter(v => v.sales === 'Revenue generating').length, 'earning revenue'),
    stat(items.length ? Math.round(items.reduce((n, v) => n + (v.score || 50), 0) / items.length) : 0, 'average score'));
  const list = (title, rows) => el('section', {}, el('h3', {}, title),
    ...(rows.length ? rows : [['Nothing yet', '']]).map(([a, b]) => el('p', {}, el('span', {}, a), el('b', {}, b))));
  const domains = Object.entries(items.reduce((m, v) => ({ ...m, [v.domain]: (m[v.domain] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  $('#columns').replaceChildren(
    list('Back next', items.filter(v => ideas.includes(v.stage)).sort((a, b) => (b.score || 50) - (a.score || 50)).slice(0, 4).map(v => [v.name, String(v.score || 50)])),
    list('Stuck 30+ days', items.filter(v => v.stage !== 'Scaling' && days(v) >= 30).sort((a, b) => days(b) - days(a)).slice(0, 4).map(v => [v.name, days(v) + 'd'])),
    list('By domain', domains.slice(0, 4).map(([d, n]) => [d, String(n)])));
  $('#board').showModal();
}

// Cards per page come from the space available, so the page never has to scroll.
function layout() {
  const { clientWidth: w, clientHeight: h } = $('#grid');
  const cols = Math.max(1, Math.min(4, Math.floor(w / 320)));
  const rows = Math.max(1, Math.min(3, Math.floor(h / 180)));
  $('#grid').style.gridTemplate = `repeat(${rows}, minmax(0, 1fr)) / repeat(${cols}, minmax(0, 1fr))`;
  return cols * rows;
}

function render() {
  const portfolios = data.portfolios;
  if (!Object.keys(portfolios).length) return; // not loaded yet: keep the portfolio named in the address
  if (!portfolios[tab]) tab = 'ideation';
  const inTab = key => data.items.filter(v => portfolios[key]?.stages.includes(v.stage));
  document.body.dataset.tab = tab;
  $('#title').textContent = portfolios[tab].title;
  $('#subtitle').textContent = STOPS[tab]?.[0] || '';
  $('#tabs').replaceChildren(...Object.entries(portfolios).map(([key, p]) => el('button', {
    className: `stop ${key}${key === tab ? ' on' : ''}`, ariaCurrent: key === tab ? 'page' : 'false',
    onclick: () => { tab = key; page = 0; location.hash = key; render(); },
  }, icon(key), el('span', { className: 'label' }, el('strong', {}, p.title), el('small', {}, STOPS[key]?.[0] || '')),
    el('b', {}, String(inTab(key).length)))));

  const term = $('#search').value.trim().toLowerCase();
  const matches = inTab(tab).filter(v => !term || `${v.name} ${v.domain} ${v.pitch} ${v.addedBy || ''}`.toLowerCase().includes(term));
  if ($('#sort').value === 'score') matches.sort((a, b) => (b.score || 50) - (a.score || 50));
  const items = matches, size = layout(), pages = Math.max(1, Math.ceil(items.length / size));
  page = Math.min(page, pages - 1);
  $('#grid').replaceChildren(...items.slice(page * size, (page + 1) * size).map(card));
  if (!items.length) $('#grid').replaceChildren(el('div', { className: 'empty' },
    el('h2', {}, term ? 'No match' : 'No ventures here yet'), el('p', {}, term ? 'Try another word.' : 'Choose “New venture” and describe your idea in one line.')));
  $('#page').textContent = `Page ${page + 1} of ${pages}`;
  $('#prev').disabled = page === 0;
  $('#next').disabled = page >= pages - 1;
}

function card(v) {
  const stages = data.portfolios[tab].stages;
  return el('button', { className: 'card', onclick: () => open(v) },
    el('span', { className: 'top' }, logo(v.name), el('span', {}, el('strong', {}, v.name), el('small', {}, v.domain))),
    el('span', { className: 'pitch' }, v.pitch, ...(v.next ? [el('span', { className: 'next' }, 'Next: ' + v.next)] : [])),
    el('span', { className: 'steps', title: v.stage }, ...stages.map((_, i) => el('i', { className: i <= stages.indexOf(v.stage) ? 'done' : '' }))),
    el('span', { className: 'tags' },
      el('em', { className: 'stage' }, v.stage),
      el('em', { className: 'score', title: 'ICE score' }, '★ ' + (v.score || 50)),
      el('em', { className: v.sales === 'Revenue generating' ? 'good' : '' }, v.sales),
      el('em', {}, v.customers ? `${v.customers} customer${v.customers > 1 ? 's' : ''}` : 'No customers')),
    ...(v.addedBy ? [el('span', { className: 'by' }, 'Added by ' + v.addedBy)] : []));
}

function preview() {
  const name = form.elements.name.value.trim();
  $('#logo').replaceChildren(logo(name || '?'));
}

function open(v) {
  editing = v || null;
  variant = 0;
  form.reset();
  $('#error').textContent = '';
  $('#heading').textContent = v ? v.name : 'New venture';
  $('#delete').hidden = !v;
  const following = v && allStages()[allStages().indexOf(v.stage) + 1];
  $('#advance').hidden = !following;
  $('#advance').textContent = following ? `Advance to ${following}` : '';
  $('#advance').onclick = () => { form.elements.stage.value = following; form.requestSubmit(); };
  $('#age').textContent = v ? [`${days(v)} day${days(v) === 1 ? '' : 's'} in ${v.stage}`,
    v.addedBy && `added by ${v.addedBy}`, v.updatedBy && `last edited by ${v.updatedBy}`].filter(Boolean).join(' · ') : '';
  const auto = () => el('option', { value: '' }, 'Automatic');
  form.elements.stage.replaceChildren(...(v ? [] : [auto()]), ...Object.values(data.portfolios).map(p =>
    el('optgroup', { label: p.title }, ...p.stages.map(s => el('option', { value: s }, s)))));
  form.elements.sales.replaceChildren(...(v ? [] : [auto()]), ...data.sales.map(s => el('option', { value: s }, s)));
  if (v) for (const key of ['pitch', 'name', 'domain', 'stage', 'sales', 'customers', 'link', 'impact', 'confidence', 'ease', 'next']) form.elements[key].value = v[key] ?? (['impact', 'confidence', 'ease'].includes(key) ? 5 : '');
  preview();
  syncDropdowns();
  showScores();
  $('#editor').showModal();
}

async function load() {
  try {
    data = await api('ventures');
    $('#notice').hidden = data.durable;
    $('#notice').textContent = 'No database connected: entries are lost when the server restarts.';
  } catch (e) {
    if (e.status === 401) return;
    $('#notice').hidden = false;
    $('#notice').textContent = e.message;
  }
  render();
}

const showScores = () => form.querySelectorAll('input[type=range]').forEach(r => { r.previousElementSibling.textContent = r.value; });
form.addEventListener('input', showScores);
document.querySelectorAll('select').forEach(dropdown);
form.elements.name.addEventListener('input', preview);
$('#suggest').onclick = async () => {
  try {
    const { name } = await api('name', 'POST', { pitch: form.elements.pitch.value, variant: variant++ });
    form.elements.name.value = name;
    preview();
  } catch (e) { $('#error').textContent = e.message; }
};
form.onsubmit = async event => {
  event.preventDefault();
  const button = $('#save');
  button.disabled = true;
  try {
    const saved = await api(editing ? 'ventures/' + editing.id : 'ventures', editing ? 'PATCH' : 'POST', Object.fromEntries(new FormData(form)));
    tab = Object.keys(data.portfolios).find(k => data.portfolios[k].stages.includes(saved.stage));
    location.hash = tab;
    if (!editing) page = 0;
    $('#editor').close();
    await load();
  } catch (e) { $('#error').textContent = e.message; }
  button.disabled = false;
};
$('#delete').onclick = async () => {
  if (!confirm(`Delete ${editing.name}?`)) return;
  try { await api('ventures/' + editing.id, 'DELETE'); $('#editor').close(); await load(); }
  catch (e) { $('#error').textContent = e.message; }
};
$('#lock').addEventListener('cancel', e => e.preventDefault());
$('#search').oninput = $('#sort').onchange = () => { page = 0; render(); };
$('#insights').onclick = insights;
$('#close').onclick = () => $('#board').close();
$('#add').onclick = () => open();
$('#cancel').onclick = () => $('#editor').close();

const turn = step => { const b = $(step < 0 ? '#prev' : '#next'); if (!b.disabled) { page += step; render(); } };
$('#prev').onclick = () => turn(-1);
$('#next').onclick = () => turn(1);
addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]')) return;
  if (e.key === 'ArrowLeft') turn(-1);
  if (e.key === 'ArrowRight') turn(1);
});
let startX = null;
$('#grid').addEventListener('touchstart', e => { startX = e.touches[0].clientX; }, { passive: true });
$('#grid').addEventListener('touchend', e => {
  const dx = e.changedTouches[0].clientX - startX;
  if (Math.abs(dx) > 60) turn(dx < 0 ? 1 : -1);
}, { passive: true });
addEventListener('hashchange', () => { if (location.hash.slice(1) !== tab) { tab = location.hash.slice(1); page = 0; render(); } });
new ResizeObserver(() => render()).observe($('#grid'));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
const problem = { denied: 'This account is not allowed here.', failed: 'Sign-in did not finish. Please try again.', setup: 'Sign-in is not set up on the server yet.' };
$('#lockError').textContent = problem[new URLSearchParams(location.search).get('error')] || '';
// Live updates. Loading again on every (re)connect also picks up anything missed while the line was down.
let live;
function connect() {
  live?.close();
  live = new EventSource('/api/events');
  live.onopen = live.onmessage = () => load();
  // The browser gives up after an error page (such as a 502 while the server wakes), so try again ourselves.
  const line = live;
  line.onerror = () => {
    if (line.readyState === EventSource.CLOSED) setTimeout(() => { if (line === live && !$('#lock').open) connect(); }, 5000);
  };
}
// A phone pauses the line in the background, so start a fresh one when the app is opened again.
document.addEventListener('visibilitychange', () => { if (!document.hidden) connect(); });
load();
connect();
