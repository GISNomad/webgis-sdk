/// <reference types="vite/client" />

import { ENGINE_MAP, resolveEngineId, saveEngineId } from './engines';
import { mountEngineNav, mountExamplesMenu } from './engine-nav';

const DOC_LOADERS: Record<string, () => Promise<{ default: string }>> = {
  ol: () => import('../docs/sdk-api.md?raw'),
  cesium: () => import('../docs/api/cesium.md?raw'),
  leaflet: () => import('../docs/api/leaflet.md?raw'),
  maplibre: () => import('../docs/api/maplibre.md?raw'),
};

type Heading = { id: string; text: string; level: number; element: HTMLElement; searchText: string };

const root = document.documentElement;
const content = document.querySelector<HTMLElement>('#docs-content')!;
const toc = document.querySelector<HTMLElement>('#docs-toc')!;
const search = document.querySelector<HTMLInputElement>('#docs-search')!;
const sidebar = document.querySelector<HTMLElement>('.docs-sidebar')!;
const headings: Heading[] = [];
const slugCounts = new Map<string, number>();
const savedTheme = localStorage.getItem('webgis-docs-theme');
root.dataset.theme = savedTheme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function inline(value: string): string {
  return escapeHtml(value)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_all, label: string, href: string) => `<a href="${href}" target="_blank" rel="noreferrer">${label}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/\\\|/g, '|');
}

function slug(value: string): string {
  const base = value.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'section';
  const count = slugCounts.get(base) || 0;
  slugCounts.set(base, count + 1);
  return count ? `${base}-${count}` : base;
}

function cells(line: string): string[] {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map(cell => cell.trim());
}

function renderMarkdown(markdown: string): string {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }
    const fence = line.match(/^```(.*)$/);
    if (fence) {
      const language = fence[1].trim();
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]);
      i += 1;
      out.push(`<pre><code>${escapeHtml(code.join('\n'))}</code>${language ? `<span class="code-lang">${escapeHtml(language)}</span>` : ''}<button class="copy-code" type="button">复制</button></pre>`);
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const id = slug(heading[2]);
      out.push(`<h${level} id="${id}">${inline(heading[2])}<a class="anchor" href="#${id}" aria-label="链接到此节">#</a></h${level}>`);
      i += 1;
      continue;
    }
    if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) { out.push('<hr />'); i += 1; continue; }
    if (line.startsWith('>')) {
      const quote: string[] = [];
      while (i < lines.length && lines[i].startsWith('>')) quote.push(lines[i++].replace(/^>\s?/, ''));
      out.push(`<blockquote><p>${inline(quote.join(' '))}</p></blockquote>`);
      continue;
    }
    if (line.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1])) {
      const header = cells(line);
      i += 2;
      const rows: string[] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(`<tr>${cells(lines[i++]).map(cell => `<td>${inline(cell)}</td>`).join('')}</tr>`);
      out.push(`<table><thead><tr>${header.map(cell => `<th>${inline(cell)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`);
      continue;
    }
    const list = line.match(/^\s*([-*+]|\d+\.)\s+(.+)$/);
    if (list) {
      const ordered = /\d/.test(list[1]);
      const tag = ordered ? 'ol' : 'ul';
      const items: string[] = [];
      while (i < lines.length) {
        const item = lines[i].match(/^\s*([-*+]|\d+\.)\s+(.+)$/);
        if (!item || /\d/.test(item[1]) !== ordered) break;
        items.push(`<li>${inline(item[2])}</li>`);
        i += 1;
      }
      out.push(`<${tag}>${items.join('')}</${tag}>`);
      continue;
    }
    const paragraph: string[] = [line];
    i += 1;
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|>\s?|[-*+]\s|\d+\.\s)/.test(lines[i])) paragraph.push(lines[i++]);
    out.push(`<p>${inline(paragraph.join(' '))}</p>`);
  }
  return out.join('\n');
}

function buildToc(): void {
  headings.length = 0;
  slugCounts.clear();
  content.querySelectorAll<HTMLElement>('h2[id], h3[id]').forEach((element, index) => {
    const clone = element.cloneNode(true) as HTMLElement;
    clone.querySelector('.anchor')?.remove();
    const nextHeading = content.querySelectorAll<HTMLElement>('h2[id], h3[id]')[index + 1];
    headings.push({ id: element.id, text: clone.textContent || element.id, level: Number(element.tagName[1]), element, searchText: '' });
    element.dataset.searchEnd = nextHeading?.id || '';
  });
  let sectionText = '';
  let current: Heading | undefined;
  Array.from(content.children).forEach(child => {
    if (child instanceof HTMLElement && /^H[23]$/.test(child.tagName) && child.id) {
      if (current) current.searchText = sectionText.toLowerCase();
      current = headings.find(item => item.id === child.id);
      sectionText = '';
    } else sectionText += `${child.textContent || ''}\n`;
  });
  if (current) current.searchText = sectionText.toLowerCase();
  toc.innerHTML = headings.map(item => `<a href="#${item.id}" data-id="${item.id}" class="${item.level === 3 ? 'sub' : ''}">${escapeHtml(item.text)}</a>`).join('');
  document.querySelector('#toc-count')!.textContent = String(headings.length);
}

function filterToc(): void {
  const query = search.value.trim().toLowerCase();
  toc.querySelectorAll<HTMLAnchorElement>('a').forEach(link => {
    const item = headings.find(heading => heading.id === link.dataset.id)!;
    const match = !query || item.text.toLowerCase().includes(query) || item.searchText.includes(query);
    link.hidden = !match;
  });
  if (!toc.querySelector('a:not([hidden])')) toc.innerHTML = '<div class="empty">没有匹配的章节</div>';
  if (query) {
    const match = headings.find(item => item.text.toLowerCase().includes(query) || item.searchText.includes(query));
    if (match) match.element.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function updateActive(): void {
  let active = headings[0];
  for (const heading of headings) if (heading.element.getBoundingClientRect().top <= 110) active = heading;
  toc.querySelectorAll('a').forEach(link => link.classList.toggle('active', link.dataset.id === active?.id));
}

content.addEventListener('click', async event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('.copy-code');
  if (!button) return;
  const code = button.parentElement?.querySelector('code')?.textContent || '';
  try {
    await navigator.clipboard.writeText(code);
    button.textContent = '已复制';
  } catch {
    button.textContent = '复制失败';
  }
  setTimeout(() => { button.textContent = '复制'; }, 1500);
});
search.addEventListener('input', filterToc);
document.addEventListener('keydown', event => {
  if (event.key === '/' && !(event.target instanceof HTMLInputElement)) { event.preventDefault(); search.focus(); }
  if (event.key === 'Escape') { search.value = ''; filterToc(); search.blur(); sidebar.classList.remove('open'); }
});
document.querySelector('#theme-toggle')!.addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('webgis-docs-theme', root.dataset.theme);
});
document.querySelector('.docs-breadcrumb')!.insertAdjacentHTML('afterbegin', '<button class="docs-mobile-menu" type="button">目录</button>');
document.querySelector('.docs-mobile-menu')!.addEventListener('click', () => sidebar.classList.toggle('open'));
addEventListener('scroll', updateActive, { passive: true });

const breadcrumb = document.querySelector<HTMLElement>('#docs-breadcrumb')!;
const footer = document.querySelector<HTMLElement>('#docs-footer')!;
let activeEngine = resolveEngineId(new URLSearchParams(location.search).get('engine'));
const engineNav = mountEngineNav(document.getElementById('docs-engine-nav')!, {
  title: '文档中心',
  active: activeEngine,
  current: true,
  onSelect: (id) => void loadEngine(id),
});
mountExamplesMenu(document.getElementById('docs-examples-nav')!, activeEngine);

async function loadEngine(id: string): Promise<void> {
  activeEngine = id;
  saveEngineId(id);
  engineNav.setActive(id);
  const url = new URL(location.href);
  url.searchParams.set('engine', id);
  history.replaceState(null, '', url);
  const info = ENGINE_MAP.get(id);
  breadcrumb.textContent = `文档 / ${info?.short ?? id} API 参考`;
  footer.innerHTML = `WebGIS SDK · ${info?.label ?? id} <span>·</span> UTF-8`;
  content.innerHTML = '<p class="loading">正在加载文档…</p>';
  try {
    const loader = DOC_LOADERS[id] ?? DOC_LOADERS.ol;
    const mod = await loader();
    if (activeEngine !== id) return;
    content.innerHTML = renderMarkdown(mod.default);
    buildToc();
    filterToc();
    if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
    updateActive();
  } catch (error) {
    content.innerHTML = `<h1>文档渲染失败</h1><p>请刷新页面重试。</p><pre><code>${escapeHtml(String(error))}</code></pre>`;
  }
}

void loadEngine(activeEngine);
