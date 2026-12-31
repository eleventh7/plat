import messages from './messages.json';

// Korean is the canonical catalog key. Columns follow this order.
const languages = ['en', 'ja', 'zh', 'fr', 'ko'];
const dictionary = new Map<string, string[]>(Object.entries(messages));
const selector = document.querySelector<HTMLSelectElement>('#language')!;
const key = 'plat.language';
try {
  const saved = localStorage.getItem(key);
  if (saved && languages.includes(saved)) selector.value = saved;
} catch { /* Storage may be disabled. */ }

export let locale = 'ko';
export function t(key: string) {
  return dictionary.get(key)?.[languages.indexOf(locale)] ?? key;
}
export function label(text: string) {
  if (locale === 'ko') return text;
  if (dictionary.has(text)) return t(text);
  return text.split(' · ').map(part => part.split(', ').map(item => item.split(' › ').map(t).join(' › ')).join(', ')).join(' · ');
}
const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/œ/g, 'oe').replace(/’/g, "'").trim();
const aliases = new Map<string, string>();
for (const [ko, translations] of dictionary) {
  for (const word of translations) if (!aliases.has(normalize(word))) aliases.set(normalize(word), ko);
}
export const searchKey = (term: string) => aliases.get(normalize(term))
  ?? term.split(/\s+/).map(word => aliases.get(normalize(word)) ?? word).join(' ');
/** A search key in the chosen language, word by word when the whole phrase has no translation. */
export const searchName = (term: string) => dictionary.has(term) ? t(term) : term.split(' ').map(t).join(' ');
export const matchesName = (name: string, term: string) =>
  Boolean(term && normalize(t(name)).includes(normalize(term)));

const attrs = Array.from(document.querySelectorAll('[title],[aria-label],[placeholder]')).flatMap(node =>
  ['title','aria-label','placeholder'].filter(a => node.hasAttribute(a))
    .map(a => ({node, a, value: node.getAttribute(a)!})));
const labels = Array.from(document.querySelectorAll('#all-foods, #search-form button, #recipe button, #food-tab, #saved-tab'))
  .map(node => ({node, value: node.textContent!}));
export function setupLanguage(refresh: () => void) {
  function apply() {
    const preferred = navigator.languages.length ? navigator.languages : [navigator.language];
    locale = selector.value || preferred.map(code => code.toLowerCase().split('-')[0])
      .find(code => languages.includes(code)) || 'en';
    document.documentElement.lang = locale;
    selector.options[0].textContent = t('자동') + ' · ' + locale.toUpperCase();
    document.title = locale === 'ko' ? '플라 | 세계 음식 지도' : 'PLAT | ' + t('세계 음식 지도');
    document.querySelector('.brand small')!.textContent = t('음식이라는 작은 힐링을 위해.');
    for (const {node,a,value} of attrs) node.setAttribute(a, t(value));
    for (const {node,value} of labels) node.textContent = t(value);
  }
  apply();
  selector.addEventListener('change', () => {
    try {
      if (selector.value) localStorage.setItem(key, selector.value);
      else localStorage.removeItem(key);
    } catch { /* Keep the selection for this visit. */ }
    apply();
    refresh();
  });
  window.addEventListener('languagechange', () => {
    if (!selector.value) { apply(); refresh(); }
  });
}
