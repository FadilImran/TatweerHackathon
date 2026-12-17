import { i18n, ar as lookupData } from '@riwaq/i18n';
/** English and Arabic text of a node, so it can be restored when switching back. */
interface Original {
  en: string;
  arabic: string;
}
export interface Language {
  toggle: () => void;
  translate: (text: string) => string;
}
export function installLanguage(): Language {
  const lookup = new Map(Object.entries(lookupData));
  const alternatives = [...lookup.keys()]
    .sort((a, b) => b.length - a.length)
    .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = new RegExp('(?<![A-Za-z])(?:' + alternatives.join('|') + ')(?![A-Za-z])', 'gi');
  const originals = new WeakMap<CharacterData | Attr, Original>();
  let ar = false;
  function translate(text: string) {
    return text.replace(pattern, (match: string) => lookup.get(match.toLowerCase()) || match);
  }
  function localize(node: CharacterData) {
    if (
      !node.isConnected ||
      !node.parentElement ||
      node.parentElement.closest('[translate=no],script,style,noscript,textarea,.leaflet-tile-pane')
    )
      return;
    const original = originals.get(node);
    if (!ar) {
      if (original && node.data === original.arabic) node.data = original.en;
      return;
    }
    if (!/[a-z]/i.test(node.data) || original?.arabic === node.data) return;
    const arabic = translate(node.data);
    if (node.data !== arabic) {
      originals.set(node, { en: node.data, arabic });
      node.data = arabic;
    }
  }
  function labels(el: Element) {
    if (!el.hasAttribute || el.hasAttribute('translate')) return;
    for (const k of ['aria-label', 'placeholder', 'title', 'alt']) {
      const attr = el.getAttributeNode(k);
      if (!attr) continue;
      const last = originals.get(attr);
      if (!ar) {
        if (last && attr.value === last.arabic) attr.value = last.en;
        continue;
      }
      if (attr.value === last?.arabic) continue;
      const arabic = translate(attr.value);
      if (arabic !== attr.value) {
        originals.set(attr, { en: attr.value, arabic });
        attr.value = arabic;
      }
    }
  }
  function visit(root: Node) {
    if (root.nodeType === 3) return localize(root as Text);
    if (root.nodeType !== 1) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) localize(walker.currentNode as Text);
    labels(root as Element);
    (root as Element).querySelectorAll('[aria-label],[placeholder],[title],[alt]').forEach(labels);
  }
  const observer = new MutationObserver((mutations) => {
    if (!ar) return;
    for (const m of mutations) {
      if (m.type === 'attributes') labels(m.target as Element);
      else if (m.type === 'characterData') localize(m.target as CharacterData);
      else for (const node of m.addedNodes) visit(node);
    }
  });
  function set(value: boolean) {
    ar = value;
    void i18n.changeLanguage(ar ? 'ar' : 'en');
    document.documentElement.lang = ar ? 'ar' : 'en';
    document.documentElement.dir = ar ? 'rtl' : 'ltr';
    document.title = ar ? 'رواق · استوديو التبريد' : 'Riwaq · Cooling studio';
    document.querySelector('.language')!.textContent = ar ? 'English' : 'العربية';
    visit(document.body);
  }
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['aria-label', 'title', 'placeholder', 'alt'],
  });

  set(i18n.language === 'ar');
  return { toggle: () => set(!ar), translate };
}
