/** 示例中心：左侧分类导航 + 右侧示例卡片，点击卡片进入独立示例运行页 */

import { CATEGORIES_BY_ENGINE, EXAMPLES, type ExampleItem } from './catalog';
import { ENGINE_MAP, resolveEngineId } from './engines';
import { mountDocsMenu, mountEngineNav } from './engine-nav';
import { getTiandituKey, saveTiandituKey } from '../src/shared/basemap-presets';

const keyInput = document.getElementById('g-key') as HTMLInputElement;
const keyState = document.getElementById('g-key-state')!;
const savedKey = getTiandituKey();
keyInput.value = savedKey;
keyState.textContent = savedKey ? '已保存' : '';
function saveKey(): void {
  saveTiandituKey(keyInput.value);
  keyState.textContent = keyInput.value.trim() ? '已保存' : '已清空';
  setTimeout(() => { keyState.textContent = keyInput.value.trim() ? '已保存' : ''; }, 2200);
}
keyInput.addEventListener('input', saveKey);
document.getElementById('g-key-save')!.addEventListener('click', saveKey);

let activeEngine = resolveEngineId(new URLSearchParams(location.search).get('engine'));
let activeCategory = 'all';
let keyword = '';

mountEngineNav(document.getElementById('g-engine-nav')!, {
  active: activeEngine,
  current: true,
  meta: (id) => `${EXAMPLES.filter((e) => e.engine === id).length} 个示例`,
  onSelect: (id) => {
    activeEngine = id;
    activeCategory = 'all';
    const url = new URL(location.href);
    url.searchParams.set('engine', activeEngine);
    history.replaceState(null, '', url);
    renderAll();
  },
});
mountDocsMenu(document.getElementById('g-docs-nav')!, activeEngine);

function engineExamples() {
  return EXAMPLES.filter((e) => e.engine === activeEngine);
}

function renderHeader(): void {
  const info = ENGINE_MAP.get(activeEngine);
  document.getElementById('g-hero-title')!.textContent = `${info?.label ?? activeEngine}功能示例`;
  document.getElementById('g-hero-desc')!.textContent =
    `${info?.desc ?? ''} 每个示例独立成页运行，可编辑源码重跑；右上角填写天地图 Key 后默认加载在线天地图底图。`;
}

function renderAll(): void {
  renderHeader();
  renderCategories();
  renderContent();
}

const CARD_SVG: Record<string, string> = {
  start: '<svg viewBox="0 0 80 80" fill="none"><rect x="10" y="14" width="60" height="48" rx="6" fill="#fff" stroke="#2468F2" stroke-width="2"/><path d="M10 24h60" stroke="#2468F2" stroke-width="2"/><circle cx="17" cy="19" r="2" fill="#93C5FD"/><circle cx="24" cy="19" r="2" fill="#93C5FD"/><path d="M19 34h18M19 42h26M19 50h14" stroke="#BFD4FF" stroke-width="3" stroke-linecap="round"/><rect x="50" y="33" width="14" height="23" rx="3" fill="#DBEAFE" stroke="#60A5FA"/></svg>',
  data: '<svg viewBox="0 0 80 80" fill="none"><path d="M14 56 30 30l16 14 20-24" stroke="#2468F2" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="30" cy="30" r="4.5" fill="#2468F2"/><circle cx="66" cy="20" r="4.5" fill="#F97316"/><circle cx="46" cy="44" r="4.5" fill="#10B981"/><rect x="12" y="60" width="56" height="6" rx="3" fill="#DBEAFE"/></svg>',
  analysis: '<svg viewBox="0 0 80 80" fill="none"><polygon points="16,54 34,24 62,32 56,60" fill="#FED7AA" stroke="#EA580C" stroke-width="2"/><circle cx="40" cy="42" r="20" fill="#F97316" fill-opacity=".16" stroke="#F97316" stroke-width="2" stroke-dasharray="4 3"/><circle cx="40" cy="42" r="4" fill="#EA580C"/></svg>',
  layers: '<svg viewBox="0 0 80 80" fill="none"><path d="M40 14 68 28 40 42 12 28Z" fill="#BBF7D0" stroke="#059669" stroke-width="2"/><path d="M12 40 40 54 68 40" stroke="#059669" stroke-width="2"/><path d="M12 52 40 66 68 52" stroke="#059669" stroke-width="2" stroke-opacity=".6"/></svg>',
  composition: '<svg viewBox="0 0 80 80" fill="none"><rect x="12" y="16" width="56" height="48" rx="5" fill="#EDE9FE" stroke="#7C3AED" stroke-width="2"/><rect x="40" y="18" width="26" height="44" rx="3" fill="#DDD6FE"/><path d="M40 12v56" stroke="#7C3AED" stroke-width="3"/><circle cx="40" cy="40" r="5" fill="#7C3AED"/></svg>',
  'time-view': '<svg viewBox="0 0 80 80" fill="none"><circle cx="40" cy="40" r="25" fill="#E0F2FE" stroke="#0284C7" stroke-width="2"/><path d="M40 24v17l12 7" stroke="#0284C7" stroke-width="2.5" stroke-linecap="round"/><path d="M20 66h40" stroke="#7DD3FC" stroke-width="3" stroke-linecap="round"/></svg>',
  services: '<svg viewBox="0 0 80 80" fill="none"><circle cx="22" cy="24" r="7" fill="#0D9488"/><circle cx="58" cy="24" r="7" fill="#14B8A6"/><circle cx="40" cy="58" r="7" fill="#0F766E"/><path d="M27 29 36 52M53 29 44 52M29 24h22" stroke="#0D9488" stroke-width="2"/></svg>',
  effects: '<svg viewBox="0 0 80 80" fill="none"><path d="M12 56c12-22 24 10 36-12s16 6 20-4" stroke="#EC4899" stroke-width="3" stroke-linecap="round"/><circle cx="28" cy="40" r="8" fill="#FBCFE8" stroke="#EC4899" stroke-width="2"/><circle cx="60" cy="26" r="4" fill="#EC4899"/></svg>',
  extensions: '<svg viewBox="0 0 80 80" fill="none"><rect x="16" y="16" width="30" height="30" rx="5" fill="#DBEAFE" stroke="#4F46E5" stroke-width="2"/><path d="M44 44 64 64" stroke="#4F46E5" stroke-width="3" stroke-linecap="round"/><circle cx="58" cy="24" r="8" fill="#E0E7FF" stroke="#4F46E5" stroke-width="2"/><path d="M26 46h14" stroke="#4F46E5" stroke-width="2"/></svg>',
};
CARD_SVG['cesium-start'] = CARD_SVG.start;
CARD_SVG['cesium-data'] = CARD_SVG.data;
CARD_SVG['cesium-layers'] = CARD_SVG.layers;
CARD_SVG['cesium-analysis'] = CARD_SVG.analysis;
CARD_SVG['cesium-composition'] = CARD_SVG.composition;
CARD_SVG['cesium-time-view'] = CARD_SVG['time-view'];
CARD_SVG['cesium-services'] = CARD_SVG.services;
CARD_SVG['cesium-effects'] = CARD_SVG.effects;
CARD_SVG['cesium-extensions'] = CARD_SVG.extensions;

function renderCategories(): void {
  const box = document.getElementById('g-cats')!;
  box.innerHTML = '';
  const allBtn = document.createElement('div');
  allBtn.className = 'g-cat-item';
  allBtn.innerHTML = `<button class="g-cat-btn ${activeCategory === 'all' ? 'active' : ''}" data-cat="all">
    <span class="g-cat-icon">全</span><span>全部示例</span><span class="g-cat-count">${engineExamples().length}</span></button>`;
  box.appendChild(allBtn);

  for (const cat of CATEGORIES_BY_ENGINE[activeEngine] ?? []) {
    const items = engineExamples().filter((e) => e.category === cat.id);
    const el = document.createElement('div');
    el.className = `g-cat-item ${activeCategory === cat.id ? 'open' : ''}`;
    const sub = items.map((e) => `<a href="/example.html?demo=${e.id}" title="${e.title}">${e.code} · ${e.title}</a>`).join('');
    el.innerHTML = `<button class="g-cat-btn ${activeCategory === cat.id ? 'active' : ''}" data-cat="${cat.id}">
      <span class="g-cat-icon">${cat.icon}</span><span>${cat.name}</span><span class="g-cat-count">${items.length}</span></button>
      <div class="g-sub">${sub}</div>`;
    box.appendChild(el);
  }

  box.querySelectorAll<HTMLButtonElement>('.g-cat-btn').forEach((btn) => {
    btn.onclick = () => {
      activeCategory = btn.dataset.cat ?? 'all';
      renderCategories();
      renderContent();
    };
  });
}

function cardHtml(item: ExampleItem): string {
  const tags = item.tags.map((t, i) => `<span class="g-tag ${i === item.tags.length - 1 && /实测|无需 key/.test(t) ? 'green' : ''}">${t}</span>`).join('');
  return `<a class="g-card" href="/example.html?demo=${item.id}" data-id="${item.id}">
    <div class="g-cover" data-cat="${item.category}">
      <span class="g-card-code">${item.code}</span>
      <span class="g-card-badge">独立示例</span>
      ${CARD_SVG[item.category] ?? CARD_SVG.start}
    </div>
    <div class="g-card-body">
      <h3>${item.title}</h3>
      <p>${item.desc}</p>
      <div class="g-tags">${tags}</div>
      <div class="g-card-foot"><span>运行示例 →</span><span>编辑源码 / 日志</span></div>
    </div>
  </a>`;
}

function renderContent(): void {
  const root = document.getElementById('g-content')!;
  const kw = keyword.trim().toLowerCase();
  const list = engineExamples().filter((e) => {
    if (activeCategory !== 'all' && e.category !== activeCategory) return false;
    if (!kw) return true;
    return [e.title, e.desc, e.code, ...e.tags].join(' ').toLowerCase().includes(kw);
  });

  document.getElementById('g-stat')!.innerHTML = `共 <strong>${list.length}</strong> / ${engineExamples().length} 个示例`;

  if (!list.length) {
    root.innerHTML = '<div class="g-empty">没有匹配的示例，试试其他关键词。</div>';
    return;
  }

  const allCats = CATEGORIES_BY_ENGINE[activeEngine] ?? [];
  const cats = activeCategory === 'all' ? allCats : allCats.filter((c) => c.id === activeCategory);
  root.innerHTML = cats.map((cat) => {
    const group = list.filter((e) => e.category === cat.id);
    if (!group.length) return '';
    return `<div class="g-section-head"><h2>${cat.name}</h2><span>${cat.desc}</span></div>
      <div class="g-grid">${group.map(cardHtml).join('')}</div>`;
  }).join('');
}

document.getElementById('g-search')!.addEventListener('input', (e) => {
  keyword = (e.target as HTMLInputElement).value;
  renderContent();
});

renderAll();
