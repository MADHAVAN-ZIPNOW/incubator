const $ = s => document.querySelector(s);
const form = $('#form');
let data = { items: [], portfolios: {}, sales: [], durable: true };
let tab = location.hash.slice(1) || 'ideation';
let page = 0, editing = null, variant = 0;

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
      headers: { 'x-passcode': encodeURIComponent(localStorage.passcode || ''), 'Content-Type': 'application/json' },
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
  const [bg, ink] = [['#9b1b30', '#f6e7c8'], ['#0f5d46', '#f6e7c8'], ['#d9bc8c', '#7a1426'], ['#d9bc8c', '#0b4936']][h % 4];
  const shape = [
    '<circle cx="50" cy="12" r="44"/>', '<path d="M0 62 64 0v30L30 64z"/>', '<circle cx="8" cy="58" r="34"/>',
    '<path d="M32 4 60 32 32 60 4 32z"/>', '<rect x="34" width="30" height="64"/>', '<path d="M0 0h64L0 40z"/>',
  ][(h >>> 3) % 6];
  const letters = (name.match(/[A-Z0-9]/g) || [name[0] || '?']).slice(0, 2).join('').toUpperCase().replace(/[<&>]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${bg}"/><g fill="#fff" opacity=".16">${shape}</g><text x="32" y="41" font-family="Georgia,serif" font-size="26" font-weight="700" text-anchor="middle" fill="${ink}">${letters}</text></svg>`;
  return el('img', { className: 'logo', alt: '', src: 'data:image/svg+xml,' + encodeURIComponent(svg) });
}

// Cards per page come from the space available, so the page never has to scroll.
function layout() {
  const { clientWidth: w, clientHeight: h } = $('#grid');
  const cols = Math.max(1, Math.min(4, Math.floor(w / 270)));
  const rows = Math.max(1, Math.min(3, Math.floor(h / 180)));
  $('#grid').style.gridTemplate = `repeat(${rows}, minmax(0, 1fr)) / repeat(${cols}, minmax(0, 1fr))`;
  return cols * rows;
}

function render() {
  const portfolios = data.portfolios;
  if (!portfolios[tab]) tab = 'ideation';
  const inTab = key => data.items.filter(v => portfolios[key]?.stages.includes(v.stage));
  $('#tabs').replaceChildren(...Object.entries(portfolios).map(([key, p]) => el('button', {
    className: key === tab ? 'on' : '', onclick: () => { tab = key; page = 0; location.hash = key; render(); },
  }, p.title, el('b', {}, String(inTab(key).length)))));

  const items = inTab(tab), size = layout(), pages = Math.max(1, Math.ceil(items.length / size));
  page = Math.min(page, pages - 1);
  $('#grid').replaceChildren(...items.slice(page * size, (page + 1) * size).map(card));
  if (!items.length) $('#grid').replaceChildren(el('div', { className: 'empty' },
    el('h2', {}, 'No ventures here yet'), el('p', {}, 'Choose “New venture” and describe your idea in one line.')));
  $('#page').textContent = `Page ${page + 1} of ${pages}`;
  $('#prev').disabled = page === 0;
  $('#next').disabled = page >= pages - 1;
}

function card(v) {
  const stages = data.portfolios[tab].stages;
  return el('button', { className: 'card', onclick: () => open(v) },
    el('span', { className: 'top' }, logo(v.name), el('span', {}, el('strong', {}, v.name), el('small', {}, v.domain))),
    el('span', { className: 'pitch' }, v.pitch),
    el('span', { className: 'steps', title: v.stage }, ...stages.map((_, i) => el('i', { className: i <= stages.indexOf(v.stage) ? 'done' : '' }))),
    el('span', { className: 'tags' },
      el('em', { className: 'stage' }, v.stage),
      el('em', { className: v.sales === 'Revenue generating' ? 'good' : '' }, v.sales),
      el('em', {}, v.customers ? `${v.customers} customer${v.customers > 1 ? 's' : ''}` : 'No customers')));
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
  const auto = () => el('option', { value: '' }, 'Automatic');
  form.elements.stage.replaceChildren(...(v ? [] : [auto()]), ...Object.values(data.portfolios).map(p =>
    el('optgroup', { label: p.title }, ...p.stages.map(s => el('option', { value: s }, s)))));
  form.elements.sales.replaceChildren(...(v ? [] : [auto()]), ...data.sales.map(s => el('option', { value: s }, s)));
  if (v) for (const key of ['pitch', 'name', 'domain', 'stage', 'sales', 'customers', 'link']) form.elements[key].value = v[key];
  preview();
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
  const button = form.querySelector('.primary');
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
$('#unlock').onsubmit = async event => {
  event.preventDefault();
  localStorage.passcode = event.target.elements.passcode.value.trim();
  try {
    data = await api('ventures');
    $('#lock').close();
    await load();
  } catch (e) { $('#lockError').textContent = e.message; }
};
$('#lock').addEventListener('cancel', e => e.preventDefault());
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
load();
