/**
 * 轻量 XML 字符串 → 命名空间 DOM Element 解析
 * 仅在宿主 DOMParser 不支持 application/xml（如 happy-dom / Node SSR）且 OL 原生解析为空时兜底
 */

function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

export function parseXmlElement(xml: string, namespaceURI: string, rootLocalName: string): Element | null {
  const cleaned = xml.replace(/<\?xml[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, '');
  const tokens = cleaned.match(/<[^>]+>|[^<]+/g) ?? [];
  const stack: Element[] = [];
  let root: Element | null = null;

  for (const token of tokens) {
    if (token.startsWith('</')) {
      stack.pop();
      continue;
    }
    if (!token.startsWith('<')) {
      if (stack.length && token.trim()) {
        stack[stack.length - 1].appendChild(document.createTextNode(decodeEntities(token)));
      }
      continue;
    }
    const selfClosing = token.endsWith('/>');
    const inner = token.replace(/^</, '').replace(/\/?>$/, '').trim();
    const qName = inner.split(/\s/)[0];
    if (!qName) continue;
    const localName = qName.includes(':') ? qName.split(':')[1] : qName;
    const el = document.createElementNS(namespaceURI, localName);
    const attrRe = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    for (const m of inner.slice(qName.length).matchAll(attrRe)) {
      el.setAttribute(m[1], decodeEntities(m[2] ?? m[3] ?? ''));
    }
    if (stack.length) stack[stack.length - 1].appendChild(el);
    else if (!root) root = el;
    if (!selfClosing) stack.push(el);
  }

  return root?.localName === rootLocalName ? root : null;
}

/** 解析任意 XML 为轻量 DOM（保留 localName 查询能力） */
export function xmlDocument(xml: string): Element {
  const cleaned = xml.replace(/<\?xml[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, '');
  const rootTag = cleaned.match(/^\s*<([\w:-]+)/)?.[1];
  const ns = (cleaned.match(/xmlns(?::[\w]+)?\s*=\s*["']([^"']+)["']/)?.[1]) ?? '';
  const local = rootTag?.includes(':') ? rootTag.split(':')[1] : rootTag;
  if (!local) throw new Error('XML 缺少根元素');
  return parseXmlElement(xml, ns, local) ?? document.createElement(local);
}

function localOf(el: Element): string {
  return el.localName ?? el.nodeName.split(':').pop() ?? '';
}

/** 在元素子树中按 localName 匹配全部后代（不依赖浏览器 getElementsByTagNameNS 实现） */
export function findAll(root: Element, names: readonly string[]): Element[] {
  const target = new Set(names.map((n) => n.includes(':') ? n.split(':')[1] : n));
  const out: Element[] = [];
  const walk = (node: Element) => {
    for (const child of Array.from(node.children ?? [])) {
      if (target.has(localOf(child))) out.push(child);
      walk(child);
    }
  };
  walk(root);
  return out;
}

export function findText(node: Element, names: readonly string[]): string | null {
  const target = new Set(names.map((n) => n.includes(':') ? n.split(':')[1] : n));
  for (const child of Array.from(node.children ?? [])) {
    if (target.has(localOf(child))) {
      const text = child.textContent?.trim();
      if (text) return text;
    }
  }
  return null;
}
