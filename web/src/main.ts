import { Interest, type RankingSettings } from './interest';
import './style.css';
import { layoutFoodMarkers, SPREAD_ZOOM, type Cluster, type MapFood, type MapLayout, type Rect } from './map-layout';
import { geoMercator, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { select } from 'd3-selection';
import 'd3-transition';
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';

type Food = MapFood & { map_icon?: string; description: string; image_url: string | null; city: string; lat: number; lng: number; country: string };
type CategoryMatch = { id: number; name: string; categories: string; lat: number; lng: number };
type Shared = { id: number; name: string; lat: number; lng: number; ingredients: string[] };
type Detail = { id: number; name: string; description: string; ingredients: { name: string; role: string }[]; same_category: CategoryMatch[]; shared: Shared[] };
type Collection = { type: 'FeatureCollection'; features: GeoPermissibleObjects[] };

const root = document.querySelector<HTMLElement>('main')!;
const panel = document.querySelector<HTMLElement>('#panel')!;
const panelBody = document.querySelector<HTMLElement>('#panel-body')!;
const sheetToggle = document.querySelector<HTMLButtonElement>('#sheet-toggle')!;
const status = document.querySelector<HTMLElement>('#status')!;
const input = document.querySelector<HTMLInputElement>('#ingredient')!;
const form = document.querySelector<HTMLFormElement>('#search-form')!;
const brand = document.querySelector<HTMLElement>('.brand')!;
const controls = document.querySelector<HTMLElement>('#map-controls')!;
const zoomInButton = document.querySelector<HTMLButtonElement>('#zoom-in')!;
const zoomOutButton = document.querySelector<HTMLButtonElement>('#zoom-out')!;
const container = document.querySelector<HTMLElement>('#map')!;
const ns = 'http://www.w3.org/2000/svg';
const MIN_ZOOM = 5;
const MAX_ZOOM = 80;
const KOREA: [[number, number], [number, number]] = [[125.9, 33.2], [129.6, 38.6]];
const narrow = window.matchMedia('(max-width:650px)');
const projection = geoMercator().scale(155);
let allFoods: Food[] = [];
let visibleFoods: Food[] = [];
let representatives: Food[] = [];
const COUNTRY_DETAIL_ZOOM = 12;
let interest: Interest | undefined;

// Rank only the current matches. The selected food has its own slot.
function setMatches(foods: Food[], selectedId?: number) {
  // Always start from API values so repeated searches cannot compound bonuses.
  visibleFoods = foods.map(food => ({
    ...food, map_priority: food.map_priority + (interest?.bonus(food.id) ?? 0),
  }));
  const best = new Map<string, Food>();
  for (const food of visibleFoods) {
    if (food.id === selectedId) continue;
    const other = best.get(food.country);
    if (!other || food.map_priority > other.map_priority ||
        (food.map_priority === other.map_priority && food.id < other.id)) {
      best.set(food.country, food);
    }
  }
  representatives = visibleFoods.filter(f => f.id === selectedId || best.get(f.country) === f);
}

function overviewMode() {
  return transform.k < COUNTRY_DETAIL_ZOOM &&
    visibleFoods.some(f => f.country !== visibleFoods[0].country);
}

let active: Detail | undefined;
let query = '';
let svg: SVGSVGElement;
let land: SVGGElement;
let lines: SVGGElement;
let markers: SVGGElement;
let behavior: ZoomBehavior<SVGSVGElement, unknown>;
let transform: ZoomTransform = zoomIdentity;
let cameraTarget: ZoomTransform | undefined;
let width = 0;
let height = 0;
let errorMessage = '';
let layout: MapLayout<Food> = { placements: [], clusters: [], offscreen: 0 };
let viewCenter: [number, number] = [0, 0];
// Foods fanned out by pressing a badge; they stay open until the user zooms back out.
let expanded = new Set<number>();
let expandedZoom = 0;
let expandedArmed = false;
let highlighted = new Set<number>();

const element = <K extends keyof SVGElementTagNameMap>(name: K): SVGElementTagNameMap[K] => document.createElementNS(ns, name);
const html = <K extends keyof HTMLElementTagNameMap>(name: K, className = '', text = ''): HTMLElementTagNameMap[K] => {
  const node = document.createElement(name);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const project = (lng: number, lat: number): [number, number] => projection([lng, lat]) ?? [0, 0];
async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`불러오기 실패: ${response.status}`);
  return response.json() as Promise<T>;
}
const measureContext = document.createElement('canvas').getContext('2d');
const measured = new Map<string, number>();
function textWidth(text: string): number {
  let value = measured.get(text);
  if (value === undefined) {
    if (measureContext) measureContext.font = `700 12px ${getComputedStyle(document.documentElement).fontFamily}`;
    value = (measureContext?.measureText(text).width ?? text.length * 12) + 1;
    measured.set(text, value);
  }
  return value;
}

// --- Screen areas -----------------------------------------------------------
function relativeRect(node: Element): Rect {
  const base = container.getBoundingClientRect();
  const box = node.getBoundingClientRect();
  return { left: box.left - base.left, top: box.top - base.top, right: box.right - base.left, bottom: box.bottom - base.top };
}
/** UI drawn on top of the map. Markers are laid out around these. */
function obstacles(): Rect[] {
  return [brand, form, panel, controls, status].map(relativeRect).filter(r => r.right > r.left && r.bottom > r.top);
}
/** The part of the map the panel and the search bar leave uncovered. */
function visibleRect(): Rect {
  const full = { left: 0, top: 0, right: width, bottom: height };
  const top = relativeRect(form).bottom + 8;
  const sheet = relativeRect(panel);
  const rect = narrow.matches
    ? { left: 0, top, right: width, bottom: sheet.top }
    : { left: sheet.right + 12, top, right: width - 8, bottom: height - 8 };
  return rect.right - rect.left < 160 || rect.bottom - rect.top < 160 ? full : rect;
}
const centerOf = (r: Rect): [number, number] => [(r.left + r.right) / 2, (r.top + r.bottom) / 2];

// --- Camera -----------------------------------------------------------------
function moveTo(target: ZoomTransform, animate = true, done?: () => void) {
  const selection = select(svg).interrupt('food').interrupt();
  cameraTarget = target;
  if (!animate) { selection.call(behavior.transform, target); cameraTarget = undefined; done?.(); return; }
  selection.transition().duration(650).call(behavior.transform, target)
    .on('end', () => { cameraTarget = undefined; done?.(); })
    .on('interrupt', () => { done?.(); });
}
/** Zoom so the projected points fill the uncovered map area, centred inside it. */
function fitTransform(points: [number, number][], minK: number, maxK: number, padX: number, padY: number): ZoomTransform {
  const fit = (rect: Rect) => fitInside(rect, points, minK, maxK, padX, padY);
  const fitted = fit(visibleRect());
  // A photo under the zoom buttons cannot be seen or pressed, so then keep that side free as well.
  const box = relativeRect(controls);
  const covered = points.map(p => fitted.apply(p))
    .some(([x, y]) => x > box.left - 34 && x < box.right + 34 && y > box.top - 34 && y < box.bottom + 34);
  return covered ? fit({ ...visibleRect(), right: box.left }) : fitted;
}
function fitInside(rect: Rect, points: [number, number][], minK: number, maxK: number, padX: number, padY: number): ZoomTransform {
  const xs = points.map(p => p[0]); const ys = points.map(p => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const spanX = Math.max(40, rect.right - rect.left - padX * 2);
  const spanY = Math.max(40, rect.bottom - rect.top - padY * 2);
  const k = clamp(Math.min(spanX / Math.max(x1 - x0, 1e-6), spanY / Math.max(y1 - y0, 1e-6)), minK, maxK);
  const [cx, cy] = centerOf(rect);
  return zoomIdentity.translate(cx, cy).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
}
function showFoods(animate = true) {
  expanded = new Set();
  expandedArmed = false;
  const points = visibleFoods.length ? visibleFoods.map(f => project(f.lng, f.lat))
    : KOREA.map(([lng, lat]) => project(lng, lat));
  const fitted = fitTransform(points, MIN_ZOOM, 30, 58, 60);
  // A midpoint between distant countries can leave every photo off screen.
  if (fitted.k === MIN_ZOOM && representatives.length) {
    const anchor = representatives.find(f => f.id === active?.id) ??
      representatives.reduce((best, f) => f.map_priority > best.map_priority ? f : best);
    moveTo(fitTransform([project(anchor.lng, anchor.lat)], MIN_ZOOM, MIN_ZOOM, 0, 0), animate);
  } else moveTo(fitted, animate);
}
function zoomBy(factor: number) {
  const base = cameraTarget ?? transform;
  const [cx, cy] = centerOf(visibleRect());
  const [px, py] = base.invert([cx, cy]);
  const k = clamp(base.k * factor, MIN_ZOOM, MAX_ZOOM);
  moveTo(zoomIdentity.translate(cx, cy).scale(k).translate(-px, -py));
}
function openCluster(cluster: Cluster<Food>) {
  const foods = cluster.foods;
  const points = foods.map(food => project(food.lng, food.lat));
  const needed = clamp(Math.max(SPREAD_ZOOM, ...foods.map(food => food.map_min_zoom ?? 18)), MIN_ZOOM, MAX_ZOOM);
  const fitted = fitTransform(points, MIN_ZOOM, MAX_ZOOM, 90, 80);
  const samePlace = fitted.k >= MAX_ZOOM || Math.hypot(
    Math.max(...points.map(p => p[0])) - Math.min(...points.map(p => p[0])),
    Math.max(...points.map(p => p[1])) - Math.min(...points.map(p => p[1])),
  ) * needed < 60;
  if (!samePlace) {
    // Several places: zoom until they separate; the next badges can be opened in turn.
    const k = clamp(Math.max(Math.min(fitted.k, needed), transform.k * 1.5), MIN_ZOOM, MAX_ZOOM);
    moveTo(fitTransform(points, k, k, 90, 80));
    return;
  }
  const k = Math.max(needed, transform.k);
  if (foods.length <= 12) {
    expanded = new Set(foods.map(food => food.id)); expandedZoom = k; expandedArmed = false;
    moveTo(fitTransform(points, k, k, 0, 0), true, () => { expandedArmed = true; });
    drawOverlay();
  } else {
    // Too many for one spot on the map: list them in the panel instead.
    moveTo(fitTransform(points, k, k, 0, 0));
    renderList(foods, `${cluster.label.replace(/\s*\d+$/, '')} 음식 ${foods.length}개`, '한 곳에 모여 있는 음식이에요. 목록에서 골라 보세요.');
    setSheet(true);
  }
}

// --- Map overlay ------------------------------------------------------------
function position(food: Food): [number, number] {
  return transform.apply(project(food.lng, food.lat));
}
function applyHighlight() {
  document.querySelectorAll<HTMLElement>('.food-row[data-food-id]').forEach(row =>
    row.classList.toggle('linked', highlighted.has(Number(row.dataset.foodId))));
  markers.querySelectorAll<SVGGElement>('g[data-food-ids]').forEach(group =>
    group.classList.toggle('linked', (group.dataset.foodIds ?? '').split(' ').some(id => highlighted.has(Number(id)))));
}
function setHighlight(ids: number[]) {
  highlighted = new Set(ids);
  applyHighlight();
}
function linkHover(node: HTMLElement, ids: number[]) {
  node.addEventListener('mouseenter', () => setHighlight(ids));
  node.addEventListener('mouseleave', () => setHighlight([]));
  node.addEventListener('focus', () => setHighlight(ids));
  node.addEventListener('blur', () => setHighlight([]));
}
function updateStatus() {
  const shown = layout.placements.length;
  const grouped = layout.clusters.reduce((sum, cluster) => sum + cluster.foods.length, 0);
  const total = visibleFoods.length;
  let message: string;
  if (errorMessage) message = errorMessage;
  else if (!svg) message = '지도를 불러오는 중이에요';
  else if (active && !layout.placements.some(p => p.food.id === active?.id)) {
    message = `${active.name} · 화면 밖에 있어요. 드래그하거나 전체 보기를 눌러 보세요`;
  }
  else if (overviewMode() && representatives.length < total) {
    const label = active ? active.name + ' · ' : '';
    message = `${label}나라별 대표 1개 · 확대하면 더 보여요`;
  }
  else if (active && layout.offscreen) message = `${active.name} · 이어지는 음식 중 ${layout.offscreen}개는 화면 밖에 있어요`;
  else if (active) {
    message = `${active.name} · 주황 실선 재료 ${active.shared.length}개 · 초록 점선 카테고리 ${active.same_category.length}개`;
  } else if (!total) message = query ? `‘${query}’ 검색 결과가 없어요` : '표시할 음식이 없어요';
  else if (grouped) message = `음식 ${grouped}개가 묶여 있어요 · 배지를 누르거나 확대해 보세요`;
  else if (!shown) message = `음식 ${total}개가 화면 밖에 있어요 · ‘현재 음식 전체 보기’를 눌러 보세요`;
  else if (layout.offscreen) message = `지도를 옮기면 음식 ${layout.offscreen}개가 더 있어요`;
  else message = `음식 ${total}개 · 사진을 누르면 이어지는 음식이 보여요`;
  if (status.textContent !== message) status.textContent = message;
}
function drawOverlay() {
  if (!svg) return;
  // Markers are rebuilt on every frame, so remember which one had keyboard focus.
  const focused = document.activeElement instanceof HTMLElement && markers.contains(document.activeElement)
    ? Number(document.activeElement.dataset.focusId) : undefined;
  markers.replaceChildren(); lines.replaceChildren();
  viewCenter = centerOf(visibleRect());
  const overview = overviewMode();
  const mapped = overview ? representatives : visibleFoods;
  layout = layoutFoodMarkers(mapped, transform.k, width, height, position, {
    activeId: active?.id,
    forcedIds: active || overview || query ? new Set(mapped.map(food => food.id)) : expanded,
    obstacles: obstacles(),
    textWidth,
    place: food => food.city,
    region: food => food.country,
  });
  updateStatus();
  const { placements, clusters } = layout;
  const byId = new Map(placements.map(p => [p.food.id, p]));
  const appendLine = (x1: number, y1: number, x2: number, y2: number, className?: string) => {
    const line = element('line');
    if (className) line.classList.add(className);
    Object.entries({ x1, y1, x2, y2 }).forEach(([key, value]) => line.setAttribute(key, String(value)));
    if (className === 'category-link') lines.append(line); else lines.prepend(line);
  };
  const ingredientLabels: SVGTextElement[] = [];
  if (active) {
    // Hidden matches remain in the list, without dangling map links.
    const spot = (id: number): [number, number] | undefined => {
      const placed = byId.get(id);
      if (placed) return [placed.x, placed.y];
      const food = mapped.find(item => item.id === id);
      return food && position(food);
    };
    const origin = spot(active.id);
    for (const related of active.same_category) {
      const target = spot(related.id);
      if (origin && target) appendLine(origin[0], origin[1], target[0], target[1], 'category-link');
    }
    const drawnAt: [number, number][] = [];
    for (const food of active.shared) {
      const target = spot(food.id);
      if (!origin || !target) continue;
      appendLine(origin[0], origin[1], target[0], target[1], 'ingredient-link');
      const mid: [number, number] = [(origin[0] + target[0]) / 2, (origin[1] + target[1]) / 2];
      const visible = mid[0] > 0 && mid[0] < width && mid[1] > 0 && mid[1] < height;
      const roomy = Math.hypot(target[0] - origin[0], target[1] - origin[1]) > 150;
      if (!visible || !roomy || drawnAt.some(p => Math.hypot(p[0] - mid[0], p[1] - mid[1]) < 40)) continue;
      drawnAt.push(mid);
      const label = element('text'); label.classList.add('ingredient-label');
      label.setAttribute('x', String(mid[0])); label.setAttribute('y', String(mid[1]));
      label.textContent = food.ingredients.join(' · ');
      ingredientLabels.push(label);
    }
    lines.append(...ingredientLabels);
  }
  const frame = (x: number, y: number, w: number, h: number, ids: number[], className: string) => {
    const group = element('g'); group.classList.add(className);
    group.dataset.foodIds = ids.join(' ');
    group.setAttribute('transform', `translate(${x},${y})`);
    const object = element('foreignObject');
    object.setAttribute('x', String(-w / 2)); object.setAttribute('y', String(-h / 2));
    object.setAttribute('width', String(w)); object.setAttribute('height', String(h));
    group.append(object); markers.append(group);
    return { group, object };
  };
  for (const { food, x, y, anchorX, anchorY, size, width: w, height: h, mode } of placements) {
    if (x !== anchorX || y !== anchorY) appendLine(anchorX, anchorY, x, y, 'anchor-link');
    const { group, object } = frame(x, y, w, h, [food.id], 'food-marker');
    if (food.id === active?.id) group.classList.add('selected');
    const title = element('title'); title.textContent = `${food.name} · ${food.city}`; group.prepend(title);
    const button = html('button', `food-card ${mode}`); button.type = 'button';
    button.title = `${food.name} · ${food.city}`;
    button.setAttribute('aria-label', button.title);
    button.style.setProperty("--marker-size", `${size}px`);
    button.dataset.focusId = String(food.id);
    const image = html('span', 'food-image');
    if (food.image_url) {
      const photo = html('img'); photo.src = food.image_url;
      photo.alt = ''; image.append(photo);
    } else image.textContent = food.map_icon?.trim() || '🍽️';
    button.append(image);
    if (mode === 'card') button.append(html('span', 'food-label', food.name));
    button.addEventListener('click', () => void selectFood(food.id));
    linkHover(button, [food.id]);
    object.append(button);
  }
  for (const cluster of clusters) {
    const ids = cluster.foods.map(food => food.id);
    if (!cluster.attachedTo && Math.hypot(cluster.x - cluster.anchorX, cluster.y - cluster.anchorY) > 1) {
      appendLine(cluster.anchorX, cluster.anchorY, cluster.x, cluster.y, 'anchor-link');
    }
    const { object } = frame(cluster.x, cluster.y, cluster.width, cluster.height, ids, 'food-cluster');
    const button = html('button', cluster.attachedTo ? 'cluster-badge chip' : 'cluster-badge', cluster.label);
    button.type = 'button';
    const names = cluster.foods.slice(0, 5).map(food => food.name).join(', ') + (cluster.foods.length > 5 ? ' 등' : '');
    button.title = `음식 ${cluster.foods.length}개 펼쳐 보기 · ${names}`;
    button.setAttribute('aria-label', button.title);
    button.dataset.focusId = String(ids[0]);
    button.addEventListener('click', () => openCluster(cluster));
    linkHover(button, ids);
    object.append(button);
  }
  applyHighlight();
  if (focused !== undefined) {
    const owner = Array.from(markers.querySelectorAll<SVGGElement>('g[data-food-ids]'))
      .find(group => (group.dataset.foodIds ?? '').split(' ').includes(String(focused)));
    owner?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }
}

// --- Panel ------------------------------------------------------------------
function syncSheet() {
  root.style.setProperty('--sheet-h', `${Math.round(panel.getBoundingClientRect().height)}px`);
}
function setSheet(open: boolean) {
  panel.classList.toggle('collapsed', !open);
  syncSheet();
  sheetToggle.setAttribute('aria-expanded', String(open));
  sheetToggle.setAttribute('aria-label', open ? '음식 패널 접기' : '음식 패널 펼치기');
}
function listButton(food: Food | CategoryMatch | Shared, label = ''): HTMLButtonElement {
  const button = html('button', 'food-row'); button.type = 'button';
  button.dataset.foodId = String(food.id);
  const known = allFoods.find(item => item.id === food.id);
  const thumb = html('span', 'row-thumb');
  if (known?.image_url) {
    const photo = html('img'); photo.src = known.image_url; photo.alt = ''; photo.loading = 'lazy';
    thumb.append(photo);
  } else thumb.textContent = known?.map_icon?.trim() || '🍽️';
  const text = html('span', 'row-text');
  text.append(html('strong', '', food.name));
  if (label) text.append(html('small', '', label));
  button.append(thumb, text);
  button.addEventListener('click', () => void selectFood(food.id));
  linkHover(button, [food.id]);
  return button;
}
const foodTab = document.querySelector<HTMLButtonElement>('#food-tab')!;
const savedTab = document.querySelector<HTMLButtonElement>('#saved-tab')!;
const savedBody = document.querySelector<HTMLElement>('#saved-body')!;
const saveNotice = document.querySelector<HTMLElement>('#save-notice')!;
const storageKey = 'plat.favorites.v1';

function readFavorites(): Set<number> {
  try {
    const ids = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    return new Set(Array.isArray(ids) ? ids.filter(Number.isSafeInteger) : []);
  } catch {
    return new Set();
  }
}
let favorites = readFavorites();

function saveButton(food: Food) {
  const button = html('button', 'save-food');
  button.type = 'button';
  button.dataset.saveId = String(food.id);
  button.setAttribute('aria-label', food.name + ' 즐겨찾기');
  button.addEventListener('click', () => {
    const next = readFavorites();
    if (next.has(food.id)) next.delete(food.id);
    else next.add(food.id);
    try {
      localStorage.setItem(storageKey, JSON.stringify([...next]));
    } catch {
      saveNotice.textContent = '저장할 수 없어요. 브라우저의 사이트 데이터 설정을 확인해 주세요.';
      return;
    }
    saveNotice.textContent = '';
    favorites = next;
    refreshFavorites();
    if (!savedBody.hidden) savedTab.focus({ preventScroll: true });
  });
  return button;
}

function refreshFavorites() {
  const available = new Map(allFoods.map(food => [food.id, food]));
  const saved = [...favorites].reverse().flatMap(id => available.get(id) ?? []);
  savedTab.textContent = `즐겨찾기 · ${saved.length}`;
  if (!savedBody.hidden) {
    savedBody.replaceChildren(html('p', 'saved-note', '이 브라우저에 저장한 음식이에요.'));
    if (!saved.length) savedBody.append(html('p', 'empty', '음식 이름 옆의 ☆을 눌러 여기에 저장하세요.'));
    for (const food of saved) {
      const row = html('div', 'save-row');
      row.append(listButton(food, food.country + ' · ' + food.city), saveButton(food));
      savedBody.append(row);
    }
  }
  panel.querySelectorAll<HTMLButtonElement>('.save-food').forEach(button => {
    const on = favorites.has(Number(button.dataset.saveId));
    button.textContent = on ? '★' : '☆';
    button.title = on ? '즐겨찾기 해제' : '즐겨찾기 추가';
    button.setAttribute('aria-pressed', String(on));
  });
}

function showTab(saved: boolean) {
  panelBody.hidden = saved;
  savedBody.hidden = !saved;
  for (const tab of [foodTab, savedTab]) {
    const selected = saved === (tab === savedTab);
    tab.tabIndex = selected ? 0 : -1;
    tab.setAttribute('aria-selected', String(selected));
  }
  refreshFavorites();
  syncSheet();
}
for (const tab of [foodTab, savedTab]) {
  tab.addEventListener('click', () => showTab(tab === savedTab));
  tab.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? foodTab : event.key === 'End' ? savedTab
      : tab === savedTab ? foodTab : savedTab;
    next.click();
    next.focus();
  });
}
window.addEventListener('storage', event => {
  if (event.key === storageKey || event.key === null) {
    favorites = readFavorites();
    refreshFavorites();
  }
});

function backButton(): HTMLButtonElement {
  const back = html('button', 'back-button', '전체 음식 보기'); back.type = 'button';
  back.addEventListener('click', () => { input.value = ''; void search(''); });
  return back;
}
function renderList(foods: Food[], heading?: string, note?: string) {
  const nodes: HTMLElement[] = [];
  if (heading) {
    nodes.push(html('span', 'eyebrow', 'PLAT · FOOD LIST'), html('h1', '', heading));
    if (note) nodes.push(html('p', '', note));
  } else {
    nodes.push(html('span', 'eyebrow', 'WORLD FOOD ATLAS'), html('h1', '', '한 음식에서 다음 음식으로'),
      html('p', '', '지도 위의 음식 사진을 누르면 관련 음식이 연결됩니다. 나라를 선택해 지도를 확대해 보세요.'));
  }
  if (!heading) {
    const countries = html('div', 'countries');
    for (const country of new Set(foods.map(f => f.country))) {
      const button = html('button', '', country);
      button.addEventListener('click', () => { input.value = country; void search(country, true); });
      countries.append(button);
    }
    nodes.push(countries);
  }
  const items = html('div', 'food-list'); items.id = 'food-list';
  for (const food of foods) {
    const row = html('div', 'save-row');
    row.append(listButton(food, food.city), saveButton(food));
    items.append(row);
  }
  nodes.push(items);
  if (!foods.length) {
    nodes.push(html('p', 'empty', query
      ? `‘${query}’ 검색 결과을 찾지 못했어요. 감자, 김치처럼 다른 재료 이름으로 다시 찾아보세요.`
      : '아직 등록된 음식이 없어요.'));
  }
  if (heading) nodes.push(backButton());
  foodTab.textContent = '음식 목록';
  panelBody.replaceChildren(...nodes);
  showTab(false);
  panelBody.scrollTop = 0;
  syncSheet();
}
function focusFood(food: Food) {
  const [cx, cy] = centerOf(visibleRect());
  const [x, y] = project(food.lng, food.lat);
  const start = transform;
  const k = Math.max(start.k, 45); // 96px photo card, or keep a closer view.
  const target = zoomIdentity.translate(cx, cy).scale(k).translate(-x, -y);
  const [sx, sy] = start.apply([x, y]);
  const selection = select(svg).interrupt('food').interrupt();
  // Avoid flying across continents at city scale.
  if (Math.hypot(sx - cx, sy - cy) > Math.max(width, height) * 1.5 ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    moveTo(target, false);
    return;
  }
  // Keep scale monotone even when the target is far from the current center.
  cameraTarget = target;
  selection.transition('food').duration(500).tween('focus', () => t => {
    const scale = start.k + (k - start.k) * t;
    const view = zoomIdentity.translate(sx + (cx - sx) * t, sy + (cy - sy) * t)
      .scale(scale).translate(-x, -y);
    selection.call(behavior.transform, view);
  }).on('end interrupt', () => { cameraTarget = undefined; });
}

async function selectFood(id: number) {
  try {
    const filter = query ? `?ingredient=${encodeURIComponent(query)}` : '';
    const detail = await getJson<Detail>(`/api/foods/${id}${filter}`);
    errorMessage = '';
    interest?.record(detail);
    active = detail; expanded = new Set(); highlighted = new Set();
    const found = allFoods.find(food => food.id === id);
    const linked = new Set([id, ...detail.same_category.map(f => f.id), ...detail.shared.map(f => f.id)]);
    setMatches(allFoods.filter(food => linked.has(food.id)), id);
    const ingredients = ['주재료', '부재료'].flatMap(role => {
      const names = detail.ingredients.filter(i => i.role === role).map(i => i.name);
      return names.length ? [html('p', 'ingredients', `${role} · ${names.join(', ')}`)] : [];
    });
    const items = html('div', 'related-list');
    detail.same_category.forEach(food => items.append(listButton(food, food.categories)));
    const sharedItems = html('div', 'related-list');
    detail.shared.forEach(food => sharedItems.append(listButton(food, `같은 재료 · ${food.ingredients.join(', ')}`)));
    const photo = html("img", "detail-photo");
    if (found?.image_url) { photo.src = found.image_url; photo.alt = detail.name; }
    const title = html('div', 'save-row');
    title.append(html('h1', '', detail.name));
    if (found) title.append(saveButton(found));
    foodTab.textContent = '음식 설명';
    panelBody.replaceChildren(
      html('span', 'eyebrow', found ? found.country + ' · ' + found.city : 'PLAT'), title,
      ...(found?.image_url ? [photo] : []), html('p', '', detail.description),
      ...ingredients,
      ...(detail.shared.length ? [html('h2', '', '주황 실선 · 같은 재료'), sharedItems] : []),
      ...(detail.same_category.length ? [html('h2', '', '초록 점선 · 같은 카테고리'), items] : []),
      ...(linked.size === 1 ? [html('p', 'empty', '아직 이어진 음식이 없어요.')] : []),
      backButton(),
    );
    showTab(false);
    panelBody.scrollTop = 0;
    syncSheet();
    drawOverlay();
    if (found && svg) focusFood(found);
  } catch (error) { errorMessage = String(error); updateStatus(); }
}
async function search(value: string, fitCountry = false) {
  try {
    const term = value.trim();
    const foods = await getJson<Food[]>(`/api/foods?ingredient=${encodeURIComponent(term)}`);
    errorMessage = '';
    active = undefined; setMatches(foods); query = term; highlighted = new Set();
    renderList(foods, !term ? undefined : foods.length ? `‘${term}’ 검색 결과 ${foods.length}개` : `‘${term}’ 검색 결과가 없어요`);
    if (!foods.length) setSheet(true);
    expanded.clear();
    expandedArmed = false;
    drawOverlay();
    if (fitCountry) showFoods();
  } catch (error) { errorMessage = String(error); updateStatus(); }
}

// --- Setup ------------------------------------------------------------------
async function initializeMap() {
  const [world, korea] = await Promise.all([
    getJson<Collection>('/data/world.geojson'), getJson<Collection>('/data/korea.geojson'),
  ]);
  width = container.clientWidth; height = container.clientHeight;
  projection.translate([width / 2, height / 2]);
  svg = element('svg'); svg.classList.add('atlas');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  land = element('g'); land.classList.add('land');
  lines = element('g'); lines.classList.add('food-links');
  markers = element('g'); markers.classList.add('food-markers');
  for (const feature of world.features) {
    const shape = element('path'); shape.setAttribute('d', geoPath(projection)(feature) ?? ''); land.append(shape);
  }
  for (const feature of korea.features) {
    const shape = element('path'); shape.classList.add('korea-outline');
    shape.setAttribute('d', geoPath(projection)(feature) ?? ''); land.append(shape);
  }
  svg.append(land, lines, markers); container.append(svg);
  behavior = zoom<SVGSVGElement, unknown>().scaleExtent([MIN_ZOOM, MAX_ZOOM])
    // Interpolate viewport width between endpoints without zooming out mid-pan.
    .interpolate((a, b) => t => [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ]).on('zoom', event => {
    transform = event.transform;
    if (event.sourceEvent) {
      select(svg).interrupt('food');
      cameraTarget = undefined;
    }
    // Zooming well back out closes a fanned-out badge again.
    if (expanded.size && expandedArmed && transform.k < expandedZoom * 0.7) expanded = new Set();
    land.setAttribute('transform', transform.toString());
    zoomInButton.setAttribute('aria-disabled', String(transform.k >= MAX_ZOOM));
    zoomOutButton.disabled = transform.k <= MIN_ZOOM;
    zoomOutButton.setAttribute('aria-disabled', String(transform.k <= MIN_ZOOM));
    drawOverlay();
  });
  select(svg).call(behavior);
  showFoods(false);
  window.addEventListener('resize', () => {
    // Keep the same place, zoom and selection: only the frame around them changes.
    const base = cameraTarget ?? transform;
    const centre = projection.invert?.(base.invert(viewCenter));
    width = container.clientWidth; height = container.clientHeight;
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    projection.translate([width / 2, height / 2]);
    const path = geoPath(projection);
    land.querySelectorAll('path').forEach((shape, index) =>
      shape.setAttribute('d', path(index < world.features.length ? world.features[index] : korea.features[index - world.features.length]) ?? ''),
    );
    if (!centre) { drawOverlay(); return; }
    const [cx, cy] = centerOf(visibleRect());
    const [px, py] = project(centre[0], centre[1]);
    moveTo(zoomIdentity.translate(cx, cy).scale(base.k).translate(-px, -py), false);
  });
  // The sheet height drives where the mobile controls and status line sit.
  new ResizeObserver(() => {
    syncSheet();
    drawOverlay();
  }).observe(panel);
  svg.addEventListener('pointermove', event => {
    if (highlighted.size && event.target instanceof Element && !event.target.closest('g[data-food-ids]')) setHighlight([]);
  });
}
form.addEventListener('submit', event => {
  event.preventDefault(); void search(input.value);
});
sheetToggle.addEventListener('click', () => { setSheet(panel.classList.contains('collapsed')); drawOverlay(); });
zoomInButton.addEventListener('click', () => zoomBy(1.6));
zoomOutButton.addEventListener('click', () => zoomBy(1 / 1.6));
document.querySelector<HTMLButtonElement>('#zoom-home')!.addEventListener('click', () => showFoods());
async function start() {
  try {
    updateStatus();
    const [foods, settings] = await Promise.all([
      getJson<Food[]>('/api/foods'),
      getJson<RankingSettings>('/api/ranking').catch(error => {
        console.warn('대표 순위 설정 조회 실패. 음식별 기본 순위만 적용합니다.', error);
        return undefined;
      }),
    ]);
    if (settings) interest = new Interest(settings);
    allFoods = foods;
    setMatches(allFoods);
    renderList(allFoods);
    await initializeMap();
  } catch (error) { errorMessage = String(error); updateStatus(); }
}
window.addEventListener('pageshow', event => {
  if (event.persisted) window.location.reload();
});
void start();
