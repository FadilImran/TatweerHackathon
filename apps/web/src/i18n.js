import { i18n, ar as lookupData } from '@riwaq/i18n';
export function installLanguage() {
  const lookup = new Map(Object.entries(lookupData));
  const alternatives = [...lookup.keys()]
    .sort((a, b) => b.length - a.length)
    .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = new RegExp('(?<![A-Za-z])(?:' + alternatives.join('|') + ')(?![A-Za-z])', 'gi');
  const originals = new WeakMap();
  let ar = false;
  function translate(text) {
    return text.replace(pattern, (match) => lookup.get(match.toLowerCase()) || match);
  }
  function localize(node) {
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
  function labels(el) {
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
  function visit(root) {
    if (root.nodeType === 3) return localize(root);
    if (root.nodeType !== 1) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) localize(walker.currentNode);
    labels(root);
    root.querySelectorAll('[aria-label],[placeholder],[title],[alt]').forEach(labels);
  }
  const observer = new MutationObserver((mutations) => {
    if (!ar) return;
    for (const m of mutations) {
      if (m.type === 'attributes') labels(m.target);
      else if (m.type === 'characterData') localize(m.target);
      else for (const node of m.addedNodes) visit(node);
    }
  });
  function set(value) {
    ar = value;
    void i18n.changeLanguage(ar ? 'ar' : 'en');
    document.documentElement.lang = ar ? 'ar' : 'en';
    document.documentElement.dir = ar ? 'rtl' : 'ltr';
    document.title = ar ? 'رواق · استوديو التبريد' : 'Riwaq · Cooling studio';
    document.querySelector('.language').textContent = ar ? 'English' : 'العربية';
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
