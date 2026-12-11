// A clickable picture of the calipers app: tabs, a thumbnail sidebar, 3D and Print.
// Every view is a still image; nothing here measures or renders.

const MODELS = [
  { id: 'machine', name: 'Machine', group: 'Assemblies' },
  { id: 'faucet', name: 'Faucet', group: 'Assemblies', related: 16 },
  { id: 'front-top', name: 'Enclosure front top', group: 'Printed parts', related: 6,
    print: { plan: 'Mark1 print plan', layers: 1090, time: '37:05:56', file: 'enclosure-front-top.3mf' } },
  { id: 'front-bottom', name: 'Enclosure front bottom', group: 'Printed parts',
    print: { plan: 'Mark1 print plan', layers: 754, time: '24:46:28', file: 'enclosure-front-bottom.3mf' } },
  { id: 'back-top', name: 'Enclosure back top', group: 'Printed parts',
    print: { plan: 'Mark1 print plan', layers: 1010, time: '35:08:52', file: 'enclosure-back-top-mark1.3mf' } },
  { id: 'back-bottom', name: 'Enclosure back bottom', group: 'Printed parts',
    print: { plan: 'Mark2 print plan', layers: 765, time: '24:51:56', file: 'enclosure-back-bottom.3mf' } },
  { id: 'foam-shell', name: 'Cold-core insulation shell', group: 'Printed parts',
    print: { plan: 'Mark2 print plan', layers: 1015, time: '33:51:21', file: 'flat-bottom-cold-core-shell.3mf' } },
  { id: 'foam-cap-lid-top', name: 'Cold-core equipment lid', group: 'Printed parts',
    print: { plan: 'Mark2 print plan', layers: 224, time: '8:28:08', file: 'cold-core-equipment-lid-mark2.3mf' } },
  { id: 'funnel-frame', name: 'Funnel frame', group: 'Printed parts',
    print: { plan: 'Mark2 print plan', layers: 230, time: '10:29:02', file: 'funnel-frame.3mf' } },
];

const LINKS = [
  { say: 'The front top is sliced:', id: 'front-top', view: 'print' },
  { say: 'Here is the faucet assembly:', id: 'faucet', view: '3d' },
  { say: 'The equipment lid, ready to print:', id: 'foam-cap-lid-top', view: 'print' },
];

const byId = Object.fromEntries(MODELS.map(m => [m.id, m]));
const $ = id => document.getElementById(id);
const picture = (id, view) => `img/${id}.${view === 'print' ? 'print' : '3d'}.webp`;
const thumb = id => `img/${id}.thumb.webp`;
const CLOSE = '<svg viewBox="0 0 10 10"><path d="m1.5 1.5 7 7m0-7-7 7"/></svg>';
const OUT = '<svg viewBox="0 0 12 12"><path d="M4.5 2.5h5v5M9.5 2.5 2.5 9.5"/></svg>';

let tabs = [{ id: 'front-top', view: 'print' }, { id: 'faucet', view: '3d' }];
let active = 0;
let arrived = -1;
let toastTimer = 0;

function open(id, view) {
  let at = tabs.findIndex(tab => tab.id === id);
  if (at < 0) {
    tabs.push({ id, view: view || '3d' });
    at = tabs.length - 1;
  } else if (view) {
    tabs[at].view = view;
  }
  arrived = at;
  active = at;
  render();
}

// A link names a model and, optionally, a view: #front-top/print
function fromHash() {
  const [id, view] = decodeURIComponent(location.hash.slice(1)).split('/');
  if (byId[id]) open(id, view === 'print' && byId[id].print ? 'print' : view === '3d' ? '3d' : undefined);
}

function close(at) {
  tabs.splice(at, 1);
  if (active > at || active >= tabs.length) active = Math.max(0, active - 1);
  render();
}

function setView(view) {
  const tab = tabs[active];
  if (!tab || (view === 'print' && !byId[tab.id].print)) return;
  tab.view = view;
  render();
}

function render() {
  const tab = tabs[active];
  const model = tab && byId[tab.id];

  $('tabs').replaceChildren(...tabs.map((entry, at) => {
    const item = byId[entry.id];
    const el = document.createElement('div');
    el.className = 'tab' + (at === active ? ' on' : '') + (at === arrived ? ' arrive' : '');
    el.setAttribute('role', 'tab');
    el.setAttribute('aria-selected', at === active);
    el.innerHTML = `<button type="button" class="go"><img src="${thumb(item.id)}" alt=""><span>${item.name}</span></button>
      <button type="button" class="x" aria-label="Close ${item.name}">${CLOSE}</button>`;
    el.querySelector('.go').onclick = () => { active = at; arrived = -1; render(); };
    el.querySelector('.x').onclick = () => { arrived = -1; close(at); };
    return el;
  }));
  arrived = -1;

  for (const tile of document.querySelectorAll('.tile')) {
    const current = Boolean(model && tile.dataset.id === model.id);
    tile.setAttribute('aria-current', current);
    if (current) tile.scrollIntoView({ block: 'nearest' });
  }

  const printing = Boolean(model && tab.view === 'print');
  $('head').style.visibility = model ? 'visible' : 'hidden';
  $('empty').hidden = Boolean(model);
  $('shot').hidden = !model;
  $('ov3d').hidden = !model || printing;
  $('ovprint').hidden = !printing;
  $('dock').hidden = !printing;
  $('toast').classList.remove('show');
  if (!model) return;

  $('title').textContent = model.name;
  $('sub').textContent = printing ? model.print.plan : '';
  $('v3d').setAttribute('aria-pressed', !printing);
  $('vprint').setAttribute('aria-pressed', printing);
  $('vprint').disabled = !model.print;
  $('vprint').title = model.print ? '' : 'An assembly has no print of its own';
  $('related').textContent = model.related ? `Related (${model.related})` : 'Related';

  const shot = $('shot');
  const src = picture(model.id, tab.view);
  if (shot.getAttribute('src') !== src) {
    shot.src = src;
    shot.alt = printing ? `${model.name}, sliced, on the print bed` : `${model.name} in 3D`;
  }

  if (printing) {
    $('layers').textContent = `Layer ${model.print.layers} / ${model.print.layers}`;
    $('laytop').textContent = model.print.layers;
    $('time').textContent = `${model.print.time} / ${model.print.time}`;
  }
}

function build() {
  const side = $('side');
  for (const group of [...new Set(MODELS.map(m => m.group))]) {
    const heading = document.createElement('h2');
    heading.className = 'side-h';
    heading.textContent = group;
    const tiles = document.createElement('div');
    tiles.className = 'tiles';
    for (const model of MODELS.filter(m => m.group === group)) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'tile';
      tile.dataset.id = model.id;
      tile.innerHTML = `<img src="${thumb(model.id)}" alt=""><span>${model.name}</span>`;
      tile.onclick = () => open(model.id);
      tiles.append(tile);
    }
    side.append(heading, tiles);
  }

  $('msgs').replaceChildren(...LINKS.map(link => {
    const el = document.createElement('p');
    el.className = 'msg';
    const label = `${byId[link.id].name} · ${link.view === 'print' ? 'Print' : '3D'}`;
    el.innerHTML = `<span>${link.say}</span><a href="#${link.id}/${link.view}">${label}${OUT}</a>`;
    el.querySelector('a').onclick = event => { event.preventDefault(); open(link.id, link.view); };
    return el;
  }));

  $('v3d').onclick = () => setView('3d');
  $('vprint').onclick = () => setView('print');

  $('print').onclick = () => {
    const model = byId[tabs[active].id];
    const toast = $('toast');
    toast.innerHTML = `<b>Bambu Studio opens with ${model.print.file}</b><small>The plate as previewed. Nothing opens from this mockup.</small>`;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 4200);
  };

  for (const button of document.querySelectorAll('.toggle')) {
    button.onclick = () => button.classList.toggle('on');
  }
  for (const group of [$('selseg'), $('colorseg')]) {
    for (const button of group.children) {
      button.onclick = () => { for (const other of group.children) other.classList.toggle('on', other === button); };
    }
  }

  render();
  fromHash();
  addEventListener('hashchange', fromHash);
  setTimeout(() => {
    for (const model of MODELS) {
      new Image().src = picture(model.id, '3d');
      if (model.print) new Image().src = picture(model.id, 'print');
    }
  }, 600);
}

build();
