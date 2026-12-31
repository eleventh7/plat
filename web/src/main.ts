import { t, locale, label as translate, searchKey, searchName, matchesName, setupLanguage } from './language';
import { Interest, type RankingSettings } from './interest';
import './style.css';
import { layoutFoodMarkers, CAPTION_GAP, CAPTION_HEIGHT, SPREAD_ZOOM, type Caption, type Cluster, type MapFood, type MapLayout, type Rect, type Slot } from './map-layout';
import { describePlace, referencePlaces, type Place } from './places';
import { canInstall, install, startPwa } from './pwa';
import { geoMercator, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { select } from 'd3-selection';
import 'd3-transition';
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';

type Food = MapFood & { classification?: string; map_icon?: string; description: string; image_url: string | null; city: string; lat: number; lng: number; country: string };
type CategoryMatch = { id: number; name: string; categories: string; lat: number; lng: number };
type Shared = { id: number; name: string; lat: number; lng: number; ingredients: string[] };
type RecipeStep = { title: string; materials: string; instruction: string };
type StepImage = { step_no: number; image_url: string; source_name: string; source_url: string };
type Translation = (RecipeStep & { description: string })[];
type Detail = { recipe: RecipeStep[]; english?: Translation; french?: Translation; step_images?: StepImage[]; id: number; name: string; description: string; ingredients: { name: string; role: string }[]; same_category: CategoryMatch[]; shared: Shared[] };
type Collection = { type: 'FeatureCollection'; features: GeoPermissibleObjects[] };

const root = document.querySelector<HTMLElement>('main')!;
const panel = document.querySelector<HTMLElement>('#panel')!;
const panelBody = document.querySelector<HTMLElement>('#panel-body')!;
const openPanel = document.querySelector<HTMLButtonElement>('#open-panel')!;
const sheetToggle = document.querySelector<HTMLButtonElement>('#sheet-toggle')!;
const sheetGrab = document.querySelector<HTMLButtonElement>('#sheet-grab')!;
const quick = document.querySelector<HTMLElement>('#quick')!;
const context = document.querySelector<HTMLElement>('#context')!;
const contextOpen = document.querySelector<HTMLButtonElement>('#context-open')!;
const resetButton = document.querySelector<HTMLButtonElement>('#all-foods')!;
const announcer = document.querySelector<HTMLElement>('#announce')!;
const status = document.querySelector<HTMLElement>('#status')!;
const input = document.querySelector<HTMLInputElement>('#ingredient')!;
const form = document.querySelector<HTMLFormElement>('#search-form')!;
const brand = document.querySelector<HTMLElement>('.brand')!;
const controls = document.querySelector<HTMLElement>('#map-controls')!;
const zoomInButton = document.querySelector<HTMLButtonElement>('#zoom-in')!;
const zoomOutButton = document.querySelector<HTMLButtonElement>('#zoom-out')!;
const locateButton = document.querySelector<HTMLButtonElement>('#locate')!;
const container = document.querySelector<HTMLElement>('#map')!;
const placeHint = document.querySelector<HTMLElement>('#place-hint')!;
const ns = 'http://www.w3.org/2000/svg';
const MAX_ZOOM = 300;
// The whole world is about 974 units wide. Small screens may zoom out further to fit it.
const WORLD = 974;
let minZoom = 1;
// Below this the countries are so close together that their photos drift onto other continents.
const HOME_ZOOM = 0.8;
// The finer outlines are fetched on the first zoom in, and take over from the simple ones here.
const DETAIL_ZOOM = 10;
const DETAIL_FETCH_ZOOM = 5.25;
const KOREA: [[number, number], [number, number]] = [[125.9, 33.2], [129.6, 38.6]];
const narrow = window.matchMedia('(max-width:650px)');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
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

function overviewMode(k = transform.k) {
  // A selected food always shows every food it is linked to.
  return !active && k < COUNTRY_DETAIL_ZOOM &&
    visibleFoods.some(f => f.country !== visibleFoods[0].country);
}

let active: Detail | undefined;
let query = '';
/** What the search found, before the quick filters narrow it down. */
let base: Food[] = [];
let kind = '';
let country = '';
let svg: SVGSVGElement;
let land: SVGGElement;
let placeLabels: SVGGElement;
let lines: SVGGElement;
let markers: SVGGElement;
let hereMark: SVGGElement;
/** Where the user is, once they asked for it. It stays in this page and is never sent anywhere. */
let here: { lng: number; lat: number } | undefined;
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
  if (text) node.textContent = translate(text);
  return node;
};
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const project = (lng: number, lat: number): [number, number] => projection([lng, lat]) ?? [0, 0];
async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(path).catch(() => {
    throw t('인터넷에 연결되지 않아 불러오지 못했어요');
  });
  if (!response.ok) throw new Error(locale === 'ko' ? `불러오기 실패: ${response.status}` : `Unable to load data (HTTP ${response.status})`);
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
// Reading a rect right after writing markers forces a page layout, so keep them until the UI changes.
const uiRects = new Map<Element, Rect>();
function uiRect(node: Element): Rect {
  let rect = uiRects.get(node);
  if (!rect) uiRects.set(node, rect = relativeRect(node));
  return rect;
}
/** UI drawn on top of the map. Markers are laid out around these. */
function obstacles(): Rect[] {
  const rects = [brand, form, quick, panel, context, ...Array.from(controls.children), status, placeHint].map(uiRect).filter(r => r.right > r.left && r.bottom > r.top);
  // On phones a photo beside the logo would be cut off from the map by the search bar.
  if (narrow.matches) rects.push({ left: 0, top: 0, right: width, bottom: uiRect(form).bottom });
  return rects;
}
/** The part of the map the panel and the search bar leave uncovered. */
function visibleRect(): Rect {
  const full = { left: 0, top: 0, right: width, bottom: height };
  const top = Math.max(uiRect(form).bottom, uiRect(quick).bottom) + 8;
  if (panel.hidden) return { ...full, top };
  const sheet = uiRect(panel);
  const rect = narrow.matches
    ? { left: 0, top, right: width, bottom: sheet.top }
    : { left: sheet.right + 12, top, right: width - 8, bottom: height - 8 };
  return rect.right - rect.left < 160 || rect.bottom - rect.top < 160 ? full : rect;
}
const centerOf = (r: Rect): [number, number] => [(r.left + r.right) / 2, (r.top + r.bottom) / 2];

// --- Camera -----------------------------------------------------------------
type View = [number, number, number]; // centre x, centre y and visible width, in map units
/** How far apart two views are, in screens. */
const screensApart = (a: View, b: View) => Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.max(a[2], b[2]);
/**
 * Camera path between two views. Nearby views zoom at an even pace around the point they share and
 * never zoom out on the way. Views more than a screen apart rise, travel and descend instead.
 */
function cameraPath(a: View, b: View): (t: number) => View {
  const from = Math.log(a[2]); const to = Math.log(b[2]);
  if (screensApart(a, b) < 1.2) {
    return t => {
      const w = Math.exp(from + (to - from) * t);
      const p = Math.abs(to - from) < 1e-4 ? t : (w - a[2]) / (b[2] - a[2]);
      return [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, w];
    };
  }
  const widest = Math.max(width, height) / minZoom;
  const peak = Math.min(widest, Math.max(a[2], b[2], Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.9));
  const rise = Math.max(0, Math.log(peak) - (from + to) / 2);
  const widthAt = (t: number) =>
    Math.min(Math.max(widest, a[2], b[2]), Math.exp(from + (to - from) * t + rise * Math.sin(Math.PI * t) ** 2));
  // Travel in proportion to the visible width, so the ground passes by at an even speed.
  const steps = 60;
  const passed = [0];
  for (let i = 1; i <= steps; i++) passed.push(passed[i - 1] + widthAt((i - 0.5) / steps));
  return t => {
    const i = Math.min(steps - 1, Math.floor(t * steps));
    const p = (passed[i] + (passed[i + 1] - passed[i]) * (t * steps - i)) / passed[steps];
    return [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, widthAt(t)];
  };
}
const viewOf = (t: ZoomTransform): View => [...t.invert([width / 2, height / 2]), Math.max(width, height) / t.k];
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;
function moveTo(target: ZoomTransform, animate = true, done?: () => void, quick = false) {
  stopWheel();
  const selection = select(svg).interrupt();
  if (!animate || reducedMotion.matches) { selection.call(behavior.transform, target); done?.(); return; }
  cameraTarget = target;
  planned = new Map(arrange(target, new Map()).placements.map(p => [p.food.id, p.slot]));
  const from = viewOf(transform); const to = viewOf(target);
  const far = screensApart(from, to);
  const duration = quick ? 320 : far < 1.2 ? 420 + 110 * Math.abs(Math.log(to[2] / from[2])) : Math.min(1900, 1100 + 250 * Math.log(far));
  selection.transition().duration(duration).ease(quick ? easeOut : easeInOut).call(behavior.transform, target)
    .on('end interrupt cancel', () => { cameraTarget = undefined; done?.(); });
}
// A mouse wheel arrives in coarse steps, so glide towards the zoom it asks for around the pointer.
let wheel: { k: number; x: number; y: number; time: number; frame: number } | undefined;
function stopWheel() {
  if (wheel) cancelAnimationFrame(wheel.frame);
  wheel = undefined;
}
function onWheel(event: WheelEvent) {
  event.preventDefault();
  const unit = event.deltaMode === 1 ? 0.05 : event.deltaMode ? 1 : 0.002;
  const delta = -event.deltaY * unit * (event.ctrlKey ? 10 : 1);
  const k = clamp((wheel?.k ?? transform.k) * 2 ** delta, minZoom, MAX_ZOOM);
  const base = container.getBoundingClientRect();
  const [x, y] = [event.clientX - base.left, event.clientY - base.top];
  select(svg).interrupt();
  if (wheel) Object.assign(wheel, { k, x, y });
  else wheel = { k, x, y, time: performance.now(), frame: requestAnimationFrame(glide) };
}
function glide() {
  if (!wheel) return;
  const now = performance.now();
  const part = reducedMotion.matches ? 1 : 1 - Math.exp(-Math.min(50, now - wheel.time) / 65);
  const { x, y } = wheel;
  let k = transform.k * (wheel.k / transform.k) ** part;
  const last = Math.abs(Math.log(wheel.k / k)) < 0.002;
  if (last) k = wheel.k;
  const [px, py] = transform.invert([x, y]);
  select(svg).call(behavior.transform, zoomIdentity.translate(x, y).scale(k).translate(-px, -py));
  if (last) wheel = undefined;
  else { wheel.time = now; wheel.frame = requestAnimationFrame(glide); }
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
  if (active && visibleFoods.length === 1) { focusFood(visibleFoods[0], animate); return; }
  const points = visibleFoods.length ? visibleFoods.map(f => project(f.lng, f.lat))
    : KOREA.map(([lng, lat]) => project(lng, lat));
  const lowest = active || searchLabel() ? minZoom : Math.max(minZoom, HOME_ZOOM);
  const fit = () => fitTransform(points, lowest, active ? 45 : 30, narrow.matches ? 44 : 70, 60);
  const area = visibleRect();
  const missing = (view: ZoomTransform) => points.map(p => view.apply(p))
    .some(([x, y]) => x < area.left || x > area.right || y < area.top || y > area.bottom);
  let fitted = fit();
  // Where not everything fits, a midpoint between distant countries could show nothing at all.
  // Stay with the main food and leave out the places farthest from it.
  if (representatives.length) {
    const anchor = representatives.find(f => f.id === active?.id) ??
      representatives.reduce((best, f) => f.map_priority > best.map_priority ? f : best);
    const [x, y] = project(anchor.lng, anchor.lat);
    points.sort((a, b) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y));
    while (points.length > 1 && missing(fitted)) { points.pop(); fitted = fit(); }
  }
  moveTo(fitted, animate);
}
function zoomBy(factor: number) {
  const base = cameraTarget ?? transform;
  const [cx, cy] = centerOf(visibleRect());
  const [px, py] = base.invert([cx, cy]);
  const k = clamp(base.k * factor, minZoom, MAX_ZOOM);
  moveTo(zoomIdentity.translate(cx, cy).scale(k).translate(-px, -py), true, undefined, true);
}
// Close enough to name the city in the middle, far enough out to show the dishes around it.
const HERE_ZOOM = 20;
let locateId = 0;
function locate() {
  if (!svg) return;
  const attempt = ++locateId;
  const ticket = requestId;
  const fail = (text: string) => {
    locateButton.removeAttribute('aria-busy');
    const message = errorMessage = t(text);
    updateStatus();
    window.setTimeout(() => { if (errorMessage === message) { errorMessage = ''; updateStatus(); } }, 7000);
  };
  if (!navigator.geolocation || !window.isSecureContext) { fail('이 브라우저에서는 현재 위치를 쓸 수 없어요'); return; }
  locateButton.setAttribute('aria-busy', 'true');
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    if (attempt !== locateId) return;
    locateButton.removeAttribute('aria-busy');
    here = { lng: coords.longitude, lat: coords.latitude };
    errorMessage = '';
    // A dish or search chosen while waiting keeps the map; the dot is drawn all the same.
    if (ticket === requestId) {
      const [cx, cy] = centerOf(visibleRect());
      const [x, y] = project(here.lng, here.lat);
      moveTo(zoomIdentity.translate(cx, cy).scale(Math.max(transform.k, HERE_ZOOM)).translate(-x, -y));
    }
    drawOverlay();
    announce(`${t('현재 위치')} · ${describePlace(places, here.lng, here.lat, locale, t)}`);
  }, error => {
    if (attempt !== locateId) return;
    fail(error.code === error.PERMISSION_DENIED ? '위치 권한이 꺼져 있어요. 브라우저 설정에서 허용해 주세요'
      : '현재 위치를 찾지 못했어요. 잠시 후 다시 눌러 주세요');
  }, { timeout: 10000, maximumAge: 60000 });
}
function openCluster(cluster: Cluster<Food>) {
  if (cluster.country) { applyFilter(kind, cluster.foods[0].country); return; }
  const foods = cluster.foods;
  const points = foods.map(food => project(food.lng, food.lat));
  const needed = clamp(Math.max(SPREAD_ZOOM, ...foods.map(food => food.map_min_zoom ?? 18)), minZoom, MAX_ZOOM);
  const fitted = fitTransform(points, minZoom, MAX_ZOOM, 90, 80);
  const samePlace = fitted.k >= MAX_ZOOM || Math.hypot(
    Math.max(...points.map(p => p[0])) - Math.min(...points.map(p => p[0])),
    Math.max(...points.map(p => p[1])) - Math.min(...points.map(p => p[1])),
  ) * needed < 60;
  if (!samePlace) {
    // Several places: zoom until they separate; the next badges can be opened in turn.
    const k = clamp(Math.max(Math.min(fitted.k, needed), transform.k * 1.5), minZoom, MAX_ZOOM);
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
    renderList(foods, () => locale === 'ko' ? `${cluster.label.replace(/\s*\d+$/, '')} 음식 ${foods.length}개`
      : t('음식 목록') + ' · ' + foods.length, '한 곳에 모여 있는 음식이에요. 목록에서 골라 보세요.');
    setSheet(true);
  }
}

// --- Map overlay ------------------------------------------------------------
function position(food: Food): [number, number] {
  return transform.apply(project(food.lng, food.lat));
}
function applyHighlight() {
  document.querySelectorAll<HTMLElement>('.food-row[data-food-id], .related-card').forEach(row =>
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
  else if (!svg) message = t('지도를 불러오는 중이에요');
  else if (active && cameraTarget && !layout.placements.some(p => p.food.id === active?.id)) message = `${active.name} · 지도를 옮기는 중이에요`;
  else if (active && !layout.placements.some(p => p.food.id === active?.id)) {
    message = `${active.name} · 화면 밖에 있어요. 드래그하거나 지도 맞추기를 눌러 보세요`;
  }
  else if (overviewMode() && representatives.length < total) {
    message = '나라별 대표 음식이에요 · 나라 이름을 누르면 모두 보여요';
  }
  else if (active && layout.offscreen) message = `${active.name} · 이어지는 음식 중 ${layout.offscreen}개는 화면 밖에 있어요`;
  else if (active) {
    message = `${active.name} · 주황 실선 재료 ${active.shared.length}개 · 초록 점선 카테고리 ${active.same_category.length}개`;
  } else if (!total) message = query ? `‘${query}’ 검색 결과가 없어요` : '표시할 음식이 없어요';
  else if (grouped) message = `음식 ${grouped}개가 묶여 있어요 · 배지를 누르거나 확대해 보세요`;
  else if (!shown) message = `음식 ${total}개가 화면 밖에 있어요 · ‘현재 음식에 지도 맞추기’를 눌러 보세요`;
  else if (layout.offscreen) message = `지도를 옮기면 음식 ${layout.offscreen}개가 더 있어요`;
  else message = `음식 ${total}개 · 사진을 누르면 이어지는 음식이 보여요`;
  status.classList.toggle("error", Boolean(errorMessage));
  status.classList.toggle('busy', !svg && !errorMessage);
  if (errorMessage) announce(errorMessage);
  if (locale !== 'ko' && !errorMessage && svg) {
    message = active ? [t(active.name), t('같은 재료') + ' ' + active.shared.length,
      t('음식 목록') + ' ' + total].join(' · ') : t('음식 목록') + ' · ' + total;
  }
  if (!navigator.onLine) message = `${t('오프라인')} · ${message}`;
  if (status.textContent !== message) status.textContent = message;
}
/** Read out by screen readers. The hint above changes too often while the map moves. */
function announce(message: string) {
  if (announcer.textContent !== message) announcer.textContent = message;
}
// Markers live as long as their food stays on the map. Removing one ends the touch that started on
// it, so a rebuilt marker would break a pinch, and its photo would blink.
type MapNode = {
  group: SVGGElement; object: SVGForeignObjectElement; button: HTMLButtonElement;
  /** The place it belongs to, or the marker it is pinned to. */
  food: Food; host?: string; ids: number[]; cluster?: Cluster<Food>;
  /** Offset from that place: where it is drawn now, and where it is heading. */
  dx: number; dy: number; toX: number; toY: number;
  w: number; h: number; toW: number; toH: number;
  x: number; y: number; leaving: number;
};
type PlaceNode = { place: Place; group: SVGGElement; dx: number; dy: number; toX: number; toY: number; spot: number; shown: boolean };
const nodes = new Map<string, MapNode>();
const placeNodes = new Map<string, PlaceNode>();
let places: Place[] = referencePlaces;
let slots = new Map<number, Slot>();
// Where markers will sit when the current camera move ends, so they head there from the start.
let planned = new Map<number, Slot>();
let touches = 0;
let frameRequest = 0;
let layoutDue = false;
let paintedAt = 0;
let statusTimer = 0;
const FADE = 160;
const FAN_OUT_LIMIT = 24;
let layoutCost = 0;
let layoutAt = 0;

function createNode(key: string, food: Food, isCluster: boolean): MapNode {
  const group = element('g'); group.classList.add(isCluster ? 'food-cluster' : 'food-marker');
  const object = element('foreignObject');
  const button = html('button'); button.type = 'button';
  const node: MapNode = { group, object, button, food, ids: [], dx: NaN, dy: 0, toX: 0, toY: 0, w: 0, h: 0, toW: 0, toH: 0, x: 0, y: 0, leaving: 0 };
  if (!isCluster) {
    const image = html('span', 'food-image');
    if (food.image_url) {
      const photo = html('img'); photo.src = food.image_url;
      photo.alt = ''; photo.draggable = false; image.append(photo);
    } else image.textContent = food.map_icon?.trim() || '🍽️';
    button.append(image, html('span', 'food-label', food.name));
    const title = element('title'); title.textContent = `${t(food.name)} · ${t(food.city)}`; group.append(title);
    button.title = `${t(food.name)} · ${t(food.city)}`;
    button.setAttribute('aria-label', button.title);
  }
  button.addEventListener('click', () => {
    if (node.leaving) return;
    if (node.cluster) openCluster(node.cluster); else void selectFood(food.id);
  });
  button.addEventListener('mouseenter', () => setHighlight(node.ids));
  button.addEventListener('mouseleave', () => setHighlight([]));
  button.addEventListener('focus', () => setHighlight(node.ids));
  button.addEventListener('blur', () => setHighlight([]));
  object.append(button); group.append(object);
  // Badges stay above photos without reordering elements that may be under a finger.
  if (isCluster) markers.append(group); else markers.insertBefore(group, markers.querySelector('.food-cluster'));
  nodes.set(key, node);
  return node;
}
/** What to write under the round photos: countries in the overview, names while there is room for them. */
function captions(overview: boolean, mapped: Food[], fanned: boolean): ((food: Food) => Caption<Food> | undefined) | undefined {
  if (overview) {
    return food => {
      const foods = visibleFoods.filter(other => other.country === food.country);
      return { width: textWidth(`${t(food.country)} ${foods.length}`) + 20, label: `${food.country} ${foods.length}`, foods };
    };
  }
  const { left, right, top, bottom } = visibleRect();
  if (!fanned || mapped.length * 20000 > (right - left) * (bottom - top)) return undefined;
  return food => ({ width: nameWidth(food) });
}
function arrange(view: ZoomTransform, previous: ReadonlyMap<number, Slot>): MapLayout<Food> {
  const overview = overviewMode(view.k);
  const mapped = overview ? representatives : visibleFoods;
  const fanned = Boolean(active || overview || ((query || kind || country) && mapped.length <= FAN_OUT_LIMIT));
  return layoutFoodMarkers(mapped, view.k, width, height, food => view.apply(project(food.lng, food.lat)), {
    activeId: active?.id,
    // Fanning out a long result list only piles photos up; beyond this, badges read better.
    forcedIds: fanned ? new Set(mapped.map(food => food.id)) : expanded,
    obstacles: obstacles(),
    textWidth,
    previous,
    place: food => food.city,
    region: food => food.country,
    caption: captions(overview, mapped, fanned),
  });
}
/** Decide what is on the map and where it should sit; paint() moves it there. */
function layoutOverlay() {
  layoutDue = false;
  layoutAt = performance.now();
  viewCenter = centerOf(visibleRect());
  layout = arrange(transform, cameraTarget ? planned : slots);
  slots = new Map(layout.placements.map(p => [p.food.id, p.slot]));
  const focusedKey = [...nodes].find(([, node]) => node.button === document.activeElement)?.[0];
  const seen = new Set<string>();
  const keep = (key: string, food: Food, isCluster: boolean, ids: number[]) => {
    const node = nodes.get(key) ?? createNode(key, food, isCluster);
    seen.add(key);
    if (node.leaving) {
      // Reappear in place rather than gliding in from an old spot.
      if (performance.now() - node.leaving > FADE / 2) node.dx = NaN;
      node.leaving = 0; node.group.classList.remove('leaving'); node.button.tabIndex = 0;
    }
    node.food = food;
    if (node.ids.join(' ') !== ids.join(' ')) node.group.dataset.foodIds = ids.join(' ');
    node.ids = ids;
    return node;
  };
  for (const p of layout.placements) {
    const node = keep(`f${p.food.id}`, p.food, false, [p.food.id]);
    [node.toX, node.toY, node.toW, node.toH] = [p.x - p.anchorX, p.y - p.anchorY, p.width, p.height];
    node.group.classList.toggle('selected', p.food.id === active?.id);
    const look = `food-card ${p.mode}${p.named ? ' named' : ''}`;
    if (node.button.className !== look) node.button.className = look;
    node.button.style.setProperty('--marker-size', `${p.size.toFixed(1)}px`);
  }
  for (const cluster of layout.clusters) {
    const pinned = cluster.attachedTo !== undefined;
    const ids = cluster.foods.map(food => food.id);
    const node = keep(pinned ? `${cluster.country ? 'n' : 'h'}${cluster.attachedTo}` : `c${ids[0]}`, cluster.foods[0], true, ids);
    node.cluster = cluster;
    node.host = pinned ? `f${cluster.attachedTo}` : undefined;
    [node.toX, node.toY, node.toW, node.toH] = [cluster.x - cluster.anchorX, cluster.y - cluster.anchorY, cluster.width, cluster.height];
    const badge = cluster.label.replace(/^(.+?)(?= \d+$)/, name => t(name));
    if (node.button.textContent !== badge) {
      node.button.textContent = badge;
      node.button.className = `cluster-badge${cluster.country ? ' country' : pinned ? ' chip' : ''}`;
    }
    const names = cluster.foods.slice(0, 5).map(food => t(food.name)).join(', ') + (ids.length > 5 ? '…' : '');
    const title = cluster.country ? `${badge} · ${names}` : locale !== 'ko' ? t('음식 목록') + ' · ' + names : `음식 ${ids.length}개 펼쳐 보기 · ${names}`;
    if (node.button.title !== title) { node.button.title = title; node.button.setAttribute('aria-label', title); }
  }
  for (const [key, node] of nodes) {
    if (seen.has(key) || node.leaving) continue;
    node.leaving = performance.now(); node.group.classList.add('leaving'); node.button.tabIndex = -1;
  }
  // Keyboard focus follows a food that moved into, or out of, a badge.
  const lost = focusedKey !== undefined && nodes.get(focusedKey);
  if (lost && lost.leaving) {
    [...nodes.values()].find(node => !node.leaving && node.ids.includes(lost.ids[0]))?.button.focus({ preventScroll: true });
  }
  layoutPlaces();
  applyHighlight();
  layoutCost = performance.now() - layoutAt;
}
/** Markers follow the map on every frame; where layout is slow, new positions are worked out less often. */
const layoutReady = () => layoutCost < 5 || performance.now() - layoutAt > layoutCost * 5;
const nameWidth = (food: Food) => Math.min(110, textWidth(t(food.name)) + 12);
/** Where the photos, their names and the badges are heading. */
function markerBoxes(): Rect[] {
  return [...layout.placements, ...layout.clusters].map(p => {
    const named = 'named' in p && p.named;
    const w = named ? Math.max(p.width, nameWidth(p.food)) : p.width;
    return { left: p.x - w / 2, right: p.x + w / 2, top: p.y - p.height / 2,
      bottom: p.y + p.height / 2 + (named ? CAPTION_GAP + CAPTION_HEIGHT : 0) };
  });
}
function layoutPlaces() {
  const centre = projection.invert?.(transform.invert(viewCenter));
  const hint = transform.k >= COUNTRY_DETAIL_ZOOM && centre ? describePlace(places, centre[0], centre[1], locale, t) : '';
  if (placeHint.textContent !== hint) {
    if (!placeHint.textContent !== !hint) uiRects.delete(placeHint);
    placeHint.textContent = hint;
  }
  const boxes = markerBoxes();
  const taken = [...boxes, ...obstacles()];
  const badges = layout.clusters.map(cluster => cluster.label);
  for (const place of places) {
    const [ax, ay] = transform.apply(project(place.lng, place.lat));
    let node = placeNodes.get(place.name);
    const wanted = transform.k >= place.minZoom && ax > 0 && ax < width && ay > 0 && ay < height
      && !badges.some(label => label.startsWith(`${place.name} `));
    let spot = -1; let to: [number, number] = [0, 0];
    if (wanted) {
      const w = textWidth(t(place.name)) + 6;
      const cover = boxes.find(r => ax >= r.left - 4 && ax <= r.right + 4 && ay >= r.top - 4 && ay <= r.bottom + 4);
      // Beside the dot, or along the edge of the photo that covers it.
      const options: [number, number][] = cover
        ? [[(cover.left + cover.right) / 2 - ax, cover.bottom + 11 - ay], [(cover.left + cover.right) / 2 - ax, cover.top - 11 - ay],
          [cover.right + w / 2 + 3 - ax, (cover.top + cover.bottom) / 2 - ay], [cover.left - w / 2 - 3 - ax, (cover.top + cover.bottom) / 2 - ay]]
        : [[0, 13], [0, -13], [w / 2 + 6, 0], [-w / 2 - 6, 0]];
      const fits = ([dx, dy]: [number, number]) => {
        const r = { left: ax + dx - w / 2, right: ax + dx + w / 2, top: ay + dy - 8, bottom: ay + dy + 8 };
        return r.left > 0 && r.right < width && r.top > 0 && r.bottom < height
          && !taken.some(o => r.left < o.right && r.right > o.left && r.top < o.bottom && r.bottom > o.top);
      };
      spot = node?.shown && node.spot >= 0 && fits(options[node.spot]) ? node.spot : options.findIndex(fits);
      if (spot >= 0) {
        to = options[spot];
        taken.push({ left: ax + to[0] - w / 2, right: ax + to[0] + w / 2, top: ay + to[1] - 8, bottom: ay + to[1] + 8 });
      }
    }
    if (spot < 0 && !node) continue;
    if (!node) {
      const group = element('g'); group.classList.add('place');
      const dot = element('circle'); dot.setAttribute('r', '2.5');
      const text = element('text'); text.textContent = t(place.name);
      group.append(dot, text); placeLabels.append(group);
      node = { place, group, dx: NaN, dy: 0, toX: 0, toY: 0, spot, shown: false };
      placeNodes.set(place.name, node);
    }
    if (spot >= 0) {
      if (!node.shown) node.dx = NaN;
      [node.toX, node.toY, node.spot] = [to[0], to[1], spot];
    }
    node.shown = spot >= 0;
    node.group.classList.toggle('shown', node.shown);
  }
}
/** Draw the current frame. Returns true while something is still gliding into place. */
function paint(): boolean {
  const now = performance.now();
  const part = reducedMotion.matches ? 1 : 1 - Math.exp(-Math.min(50, Math.max(8, now - paintedAt)) / 85);
  paintedAt = now;
  let moving = false;
  const approach = (value: number, target: number) => {
    if (Math.abs(target - value) < 0.3) return target;
    moving = true;
    return value + (target - value) * part;
  };
  // Photos first: "+N" chips are pinned to them.
  for (const [key, node] of [...nodes].sort((a, b) => Number(!!a[1].host) - Number(!!b[1].host))) {
    // Never drop an element that may be under a finger.
    if (node.leaving && now - node.leaving > FADE && !touches) { node.group.remove(); nodes.delete(key); continue; }
    if (node.leaving) moving = true;
    const host = node.host ? nodes.get(node.host) : undefined;
    const [ax, ay] = host ? [host.x, host.y] : position(node.food);
    if (Number.isNaN(node.dx)) [node.dx, node.dy, node.w, node.h] = [node.toX, node.toY, node.toW, node.toH];
    node.dx = approach(node.dx, node.toX); node.dy = approach(node.dy, node.toY);
    const w = approach(node.w, node.toW); const h = approach(node.h, node.toH);
    node.x = ax + node.dx; node.y = ay + node.dy;
    node.group.setAttribute('transform', `translate(${node.x.toFixed(2)},${node.y.toFixed(2)})`);
    if (w !== node.w || h !== node.h || !node.object.hasAttribute('width')) {
      [node.w, node.h] = [w, h];
      Object.entries({ x: -w / 2, y: -h / 2, width: w, height: h }).forEach(([name, value]) => node.object.setAttribute(name, value.toFixed(2)));
    }
  }
  for (const node of placeNodes.values()) {
    const [ax, ay] = transform.apply(project(node.place.lng, node.place.lat));
    if (!node.shown && (ax < -200 || ax > width + 200 || ay < -200 || ay > height + 200)) continue;
    if (Number.isNaN(node.dx)) [node.dx, node.dy] = [node.toX, node.toY];
    node.dx = approach(node.dx, node.toX); node.dy = approach(node.dy, node.toY);
    node.group.setAttribute('transform', `translate(${ax.toFixed(2)},${ay.toFixed(2)})`);
    const text = node.group.lastElementChild!;
    text.setAttribute('x', node.dx.toFixed(1)); text.setAttribute('y', node.dy.toFixed(1));
  }
  if (here) hereMark.setAttribute('transform', `translate(${transform.apply(project(here.lng, here.lat)).map(v => v.toFixed(2)).join()})`);
  drawLines();
  return moving;
}
function drawLines() {
  type Line = { className: string; from: [number, number]; to: [number, number] };
  const wanted: Line[] = []; const links: Line[] = []; const categories: Line[] = [];
  const labels: { x: number; y: number; text: string }[] = [];
  for (const node of nodes.values()) {
    if (node.leaving || node.host || Math.hypot(node.dx, node.dy) <= 1) continue;
    wanted.push({ className: 'anchor-link', from: position(node.food), to: [node.x, node.y] });
  }
  if (active) {
    const mapped = overviewMode() ? representatives : visibleFoods;
    // Hidden matches remain in the list, without dangling map links.
    const spot = (id: number): [number, number] | undefined => {
      const node = nodes.get(`f${id}`);
      if (node && !node.leaving) return [node.x, node.y];
      const food = mapped.find(item => item.id === id);
      return food && position(food);
    };
    const origin = spot(active.id);
    const boxes = markerBoxes();
    if (origin) {
      for (const related of active.same_category) {
        const target = spot(related.id);
        if (target) categories.push({ className: 'category-link', from: origin, to: target });
      }
      for (const food of active.shared) {
        const target = spot(food.id);
        if (!target) continue;
        links.push({ className: 'ingredient-link', from: origin, to: target });
        const [x, y] = [(origin[0] + target[0]) / 2, (origin[1] + target[1]) / 2];
        const visible = x > 0 && x < width && y > 0 && y < height;
        const half = textWidth(translate(food.ingredients.join(' · '))) / 2 + 4;
        const roomy = Math.hypot(target[0] - origin[0], target[1] - origin[1]) > 150
          && !boxes.some(r => x + half > r.left && x - half < r.right && y + 9 > r.top && y - 9 < r.bottom);
        if (visible && roomy && !labels.some(p => Math.hypot(p.x - x, p.y - y) < 40)) labels.push({ x, y, text: food.ingredients.join(' · ') });
      }
    }
  }
  wanted.push(...links, ...categories);
  const pool = lines.querySelectorAll('line');
  wanted.forEach(({ className, from, to }, index) => {
    const line = pool[index] ?? lines.insertBefore(element('line'), lines.querySelector('text'));
    if (line.getAttribute('class') !== className) line.setAttribute('class', className);
    // At city zoom a link can run for thousands of pixels; draw only a little past the screen.
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const reach = Math.hypot(width, height) + Math.hypot(from[0] - width / 2, from[1] - height / 2);
    const cut = length > reach ? reach / length : 1;
    line.setAttribute('x1', from[0].toFixed(1)); line.setAttribute('y1', from[1].toFixed(1));
    line.setAttribute('x2', (from[0] + (to[0] - from[0]) * cut).toFixed(1));
    line.setAttribute('y2', (from[1] + (to[1] - from[1]) * cut).toFixed(1));
  });
  for (let i = wanted.length; i < pool.length; i++) pool[i].remove();
  const texts = lines.querySelectorAll('text');
  labels.forEach(({ x, y, text }, index) => {
    let label = texts[index];
    if (!label) { label = element('text'); label.classList.add('ingredient-label'); lines.append(label); }
    label.setAttribute('x', x.toFixed(1)); label.setAttribute('y', y.toFixed(1));
    if (label.textContent !== translate(text)) label.textContent = translate(text);
  });
  for (let i = labels.length; i < texts.length; i++) texts[i].remove();
}
function requestFrame() {
  frameRequest ||= requestAnimationFrame(() => {
    frameRequest = 0;
    if (layoutDue && layoutReady()) layoutOverlay();
    if (paint() || layoutDue) requestFrame();
  });
}
/** Redraw after the content or the UI around the map changed. */
function drawOverlay() {
  if (!svg) return;
  updateContext();
  layoutOverlay();
  updateStatus();
  if (paint()) requestFrame();
}
/** Redraw while the camera moves. The hint waits until the map rests, so it does not flicker. */
function followCamera(now: boolean) {
  layoutDue = true;
  if (now) {
    if (layoutReady()) layoutOverlay();
    if (paint() || layoutDue) requestFrame();
  } else requestFrame();
  window.clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => {
    // Slots are kept while moving. At rest, let photos that drifted return to the nearest free spot.
    if (!touches && !cameraTarget && !wheel) { slots = new Map(); drawOverlay(); } else updateStatus();
  }, 140);
}

// --- Panel ------------------------------------------------------------------
function syncSheet() {
  uiRects.clear();
  root.style.setProperty('--sheet-h', `${Math.round(panel.getBoundingClientRect().height)}px`);
}
function setSheet(open: boolean) {
  panel.classList.remove('settling');
  setFull(false);
  panel.hidden = !open;
  openPanel.hidden = open;
  openPanel.setAttribute('aria-expanded', String(open));
  updateContext();
  syncSheet();
}
/** On phones the sheet is either half open, with the map above it, or covers the map. */
function setFull(full: boolean) {
  root.classList.toggle('sheet-full', full);
  sheetGrab.setAttribute('aria-expanded', String(full));
  sheetGrab.setAttribute('aria-label', t(full ? '패널 줄이기' : '패널 펼치기'));
}
const isFull = () => root.classList.contains('sheet-full');
function settleSheet(full: boolean) {
  panel.classList.add('settling');
  setFull(full);
}
panel.addEventListener('transitionend', event => {
  if (event.target === panel) panel.classList.remove('settling');
});
let drag: { y: number; height: number; moved: boolean; lastY: number; lastTime: number; speed: number } | undefined;
let dragged = false;
sheetGrab.addEventListener('pointerdown', event => {
  dragged = false;
  if (!narrow.matches || event.button) return;
  sheetGrab.setPointerCapture(event.pointerId);
  drag = { y: event.clientY, height: panel.getBoundingClientRect().height, moved: false,
    lastY: event.clientY, lastTime: event.timeStamp, speed: 0 };
});
sheetGrab.addEventListener('pointermove', event => {
  if (!drag) return;
  const up = drag.y - event.clientY;
  if (!drag.moved && Math.abs(up) < 6) return;
  drag.moved = dragged = true;
  const passed = event.timeStamp - drag.lastTime;
  if (passed > 0) drag.speed = drag.speed * 0.4 + (drag.lastY - event.clientY) / passed * 0.6;
  drag.lastY = event.clientY; drag.lastTime = event.timeStamp;
  panel.classList.remove('settling');
  panel.style.maxHeight = `${Math.round(clamp(drag.height + up, 0, root.clientHeight - uiRect(form).bottom - 8))}px`;
});
function endDrag(event: PointerEvent) {
  if (!drag) return;
  const { moved, height: from, lastTime } = drag;
  // A finger that rested before letting go does not throw the sheet.
  const speed = event.timeStamp - lastTime > 100 ? 0 : drag.speed;
  drag = undefined;
  if (!moved) return;
  const now = panel.getBoundingClientRect().height;
  const half = root.clientHeight * 0.45;
  const wasFull = isFull();
  panel.classList.add('settling');
  void panel.offsetHeight;
  panel.style.maxHeight = '';
  if (event.type === 'pointercancel') setFull(wasFull);
  else if (now < Math.min(half, from) * 0.6 || (speed < -0.5 && !wasFull)) closePanel();
  else if (speed > 0.5) setFull(true);
  else if (speed < -0.5) setFull(false);
  else setFull(now > (half + root.clientHeight) / 2 - 60);
  syncSheet();
  drawOverlay();
}
sheetGrab.addEventListener('pointerup', endDrag);
sheetGrab.addEventListener('pointercancel', endDrag);
// Tapping the handle, or pressing Enter on it, does the same as dragging it.
sheetGrab.addEventListener('click', () => {
  if (dragged) { dragged = false; return; }
  settleSheet(!isFull());
});
/** Say what the map shows and how to leave it, also while the panel is closed. */
const searchLabel = () => [query && searchName(query), country && t(country), kind && kindName(kind)].filter(Boolean).join(' · ');
function updateContext() {
  const label = active ? t(active.name) : searchLabel();
  context.hidden = !label || !panel.hidden;
  resetButton.hidden = !label || panel.hidden;
  // Phones need the room above the sheet for the linked foods.
  root.classList.toggle('detail', Boolean(active) && !panel.hidden);
  const count = locale === 'ko' ? `${visibleFoods.length}개` : visibleFoods.length;
  const [name, action] = [contextOpen.children[0], contextOpen.children[1]];
  const text = active ? label : `${label} · ${count}`;
  if (name.textContent !== text) name.textContent = text;
  action.textContent = t(active ? '음식 설명' : '목록 보기');
  uiRects.clear();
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
/** A linked dish: its photo, its name and the ingredients or categories both share. */
function relatedCard(food: CategoryMatch | Shared, ingredients: string[], categories: string[]) {
  const card = listButton(food);
  card.className = 'related-card';
  const reasons = html('span', 'reasons');
  if (ingredients.length) reasons.append(html('small', 'by-ingredient', ingredients.join(', ')));
  if (categories.length) reasons.append(html('small', 'by-category', categories.join(', ')));
  card.append(reasons);
  return card;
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
  button.setAttribute('aria-label', t(food.name) + ' · ' + t('즐겨찾기'));
  button.addEventListener('click', () => {
    const next = readFavorites();
    if (next.has(food.id)) next.delete(food.id);
    else next.add(food.id);
    try {
      localStorage.setItem(storageKey, JSON.stringify([...next]));
    } catch {
      saveNotice.textContent = t('저장할 수 없어요. 브라우저의 사이트 데이터 설정을 확인해 주세요.');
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
  savedTab.textContent = `${t('즐겨찾기')} · ${saved.length}`;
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
    button.title = t(on ? '즐겨찾기 해제' : '즐겨찾기 추가');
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

const recipeDialog = document.querySelector<HTMLDialogElement>('#recipe')!;
recipeDialog.querySelector('button')!.addEventListener('click', () => recipeDialog.close());

function translatedRecipe(detail: Detail) {
  const steps = locale === 'fr' ? detail.french : locale === 'en' ? detail.english : undefined;
  if (steps?.length && steps.length === detail.recipe.length) return steps;
}

function stepPhoto(photo: StepImage, alt: string) {
  const figure = html('figure');
  const image = html('img');
  image.width = 720;
  image.height = 480;
  image.loading = 'lazy';
  image.alt = alt;
  image.src = photo.image_url;
  image.addEventListener('error', () => figure.remove());
  const caption = html('figcaption', '', '참고 사진');
  const source = html('a');
  source.lang = locale;
  source.href = photo.source_url;
  source.target = '_blank';
  source.rel = 'noopener';
  source.textContent = t(photo.source_name);
  caption.lang = locale;
  caption.append(' · ', source);
  figure.append(image, caption);
  return figure;
}

function recipeButton(detail: Detail, food?: Food) {
  const translation = translatedRecipe(detail);
  const button = html('button', 'recipe-button', '레시피 보기');
  button.type = 'button';
  button.setAttribute('aria-haspopup', 'dialog');
  button.addEventListener('click', () => {
    const steps = translation ?? detail.recipe;
    recipeDialog.querySelector('h2')!.textContent = locale === 'ko' || translation ? steps[0].title : t(detail.name) + ' · 한국어';
    const article = recipeDialog.querySelector('article')!;
    const prep = html('section');
    if (food?.image_url) {
      const image = html('img');
      image.src = food.image_url;
      image.alt = t(food.name);
      prep.append(image);
    }
    const materials = html('div');
    materials.append(html('h3', '', '준비 재료 · 2인분'));
    // Recipe prose is already localized. Do not translate individual words again.
    function recipeLine(tag: 'p' | 'li', body: string) {
      const line = document.createElement(tag);
      line.lang = translation ? locale : 'ko';
      const divider = body.indexOf(' · ');
      if (divider > 0) {
        const heading = document.createElement('strong');
        heading.textContent = body.slice(0, divider);
        line.append(heading, body.slice(divider + 3));
      } else line.textContent = body;
      return line;
    }
    for (const row of steps[0].materials.split('\n')) materials.append(recipeLine('p', row));
    prep.append(materials);
    const list = html('ol');
    // Older cached details have no step photos.
    const photos = new Map((detail.step_images ?? []).map(photo => [photo.step_no, photo]));
    steps.forEach((step, index) => {
      const line = recipeLine('li', step.instruction);
      const photo = photos.get(index + 1);
      if (photo) line.append(stepPhoto(photo, line.querySelector('strong')?.textContent ?? ''));
      list.append(line);
    });
    article.replaceChildren(prep, html('h3', '', '조리 순서'), list);
    recipeDialog.showModal();
    article.scrollTop = 0;
  });
  return button;
}

let requestId = 0;
function reset() {
  requestId++;
  stopWheel();
  if (svg) select(svg).interrupt();
  active = undefined;
  query = kind = country = input.value = errorMessage = '';
  base = allFoods;
  expanded.clear();
  expandedArmed = false;
  highlighted.clear();
  setMatches(allFoods);
  renderList(allFoods);
  renderQuick();
  setSheet(false);
  drawOverlay();
}
resetButton.addEventListener('click', () => { reset(); openPanel.focus({ preventScroll: true }); });
document.querySelector('#context-clear')!.addEventListener('click', () => {
  // From a dish back to the results it was picked from, then back to every food.
  if (active && (query || kind || country)) applyFilter(kind, country); else reset();
  (context.hidden ? openPanel : contextOpen).focus({ preventScroll: true });
});

// --- Quick filters ----------------------------------------------------------
const MIN_KIND = 3;
/** 구이 and 구이류 › 케밥 are both 구이 here. */
const kindsOf = (food: Food) => new Set((food.classification ?? '').split(', ').filter(Boolean)
  .map(name => name.split(' › ')[0].replace(/(.)류$/, '$1')));
function kindName(name: string) {
  if (locale === 'ko') return name;
  const family = t(name + '류');
  return family === name + '류' ? t(name) : family;
}
const matchesFilter = (food: Food, wantedKind: string, wantedCountry: string) =>
  (!wantedKind || kindsOf(food).has(wantedKind)) && (!wantedCountry || food.country === wantedCountry);
function applyFilter(nextKind: string, nextCountry: string) {
  requestId++;
  errorMessage = '';
  // After a search without results the filters start again from every food.
  if (!base.length) { base = allFoods; query = input.value = ''; }
  active = undefined;
  [kind, country] = [nextKind, nextCountry];
  highlighted = new Set();
  const foods = base.filter(food => matchesFilter(food, kind, country));
  setMatches(foods);
  renderList(foods, searchLabel() ? () => `${searchLabel()} · ${foods.length}` : undefined);
  renderQuick();
  if (svg) showFoods();
  drawOverlay();
  announce(searchLabel() ? `${searchLabel()} · ${foods.length}` : t('초기화'));
}
/** Kinds only. A country is chosen by its name on the map or by searching for it. */
function renderQuick() {
  const count = (foods: Food[]) => {
    const totals = new Map<string, number>();
    for (const food of foods) for (const name of kindsOf(food)) totals.set(name, (totals.get(name) ?? 0) + 1);
    return totals;
  };
  // The most common kinds of the catalogue keep their place, whatever is counted.
  const kinds = [...count(allFoods)].filter(([, total]) => total >= MIN_KIND).sort((a, b) => b[1] - a[1]);
  const totals = count((base.length ? base : allFoods).filter(food => matchesFilter(food, '', country)));
  const focused = quick.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.kind : undefined;
  const { scrollLeft } = quick;
  const buttons = kinds.filter(([name]) => name === kind || totals.has(name)).map(([name]) => {
    const on = name === kind;
    const button = html('button');
    button.type = 'button';
    button.dataset.kind = name;
    button.setAttribute('aria-pressed', String(on));
    const total = html('small'); total.textContent = String(totals.get(name) ?? 0);
    button.append(kindName(name), total);
    button.addEventListener('click', () => applyFilter(on ? '' : name, country));
    return button;
  });
  quick.replaceChildren(...buttons);
  quick.hidden = !buttons.length;
  quick.scrollLeft = scrollLeft;
  if (focused) buttons.find(button => button.dataset.kind === focused)?.focus({ preventScroll: true });
  uiRects.clear();
}
quick.addEventListener('wheel', event => {
  if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
  event.preventDefault();
  quick.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 16 : 1);
}, { passive: false });

function renderList(foods: Food[], heading?: () => string, note?: string) {
  refreshContent = () => renderList(foods, heading, note);
  const nodes: HTMLElement[] = [];
  if (heading) {
    nodes.push(html('span', 'eyebrow', 'PLAT · FOOD LIST'), html('h1', '', heading()));
    if (note) nodes.push(html('p', '', note));
  } else {
    nodes.push(html('span', 'eyebrow', 'WORLD FOOD ATLAS'), html('h1', '', '오늘은 무엇을 먹을까.'),
      html('p', 'atlas-intro', '그 작은 고민이 설레는 여행이 되도록.'),
      html('p', '', '지도 위의 음식 사진을 누르면 관련 음식이 연결됩니다. 나라 이름을 누르면 그 나라 음식만 볼 수 있어요.'));
  }
  if (!heading && canInstall()) nodes.push(installButton());
  const items = html('div', 'food-list'); items.id = 'food-list';
  for (const food of foods) {
    const row = html('div', 'save-row');
    row.append(listButton(food, food.city), saveButton(food));
    items.append(row);
  }
  nodes.push(items);
  if (!foods.length) {
    nodes.push(html('p', 'empty', locale !== 'ko' ? t('검색 결과가 없어요') : query
      ? `‘${query}’ 검색 결과를 찾지 못했어요. 감자, 김치처럼 다른 재료 이름으로 다시 찾아보세요.`
      : '아직 등록된 음식이 없어요.'));
  }
  foodTab.textContent = t('음식 목록');
  panelBody.replaceChildren(...nodes);
  showTab(false);
  panelBody.scrollTop = 0;
  syncSheet();
}
function focusFood(food: Food, animate = true) {
  const [cx, cy] = centerOf(visibleRect());
  const [x, y] = project(food.lng, food.lat);
  const k = Math.max(transform.k, 45); // 96px photo card, or keep a closer view.
  moveTo(zoomIdentity.translate(cx, cy).scale(k).translate(-x, -y), animate);
}

let refreshContent = () => {};
function renderDetail(detail: Detail, found: Food | undefined, count: number) {
  refreshContent = () => renderDetail(detail, found, count);
  const ingredients = ['주재료', '반죽 재료', '부재료'].flatMap(role => {
    const names = detail.ingredients.filter(i => i.role === role).map(i => i.name);
    return names.length ? [html('p', 'ingredients', `${role} · ${names.join(', ')}`)] : [];
  });
  // A dish can be linked both ways. Show it once, with both reasons.
  const links = new Map<number, { food: CategoryMatch | Shared; ingredients: string[]; categories: string[] }>();
  for (const food of detail.shared) links.set(food.id, { food, ingredients: food.ingredients, categories: [] });
  for (const food of detail.same_category) {
    const categories = food.categories.split(',');
    const link = links.get(food.id);
    if (link) link.categories = categories; else links.set(food.id, { food, ingredients: [], categories });
  }
  const related = html('section', 'related');
  const relatedTitle = html('h2', '', '이어지는 음식');
  relatedTitle.append(` · ${links.size}`);
  const legend = html('p', 'legend');
  if (detail.shared.length) legend.append(html('span', 'by-ingredient', '같은 재료'));
  if (detail.same_category.length) legend.append(html('span', 'by-category', '같은 카테고리'));
  const cards = html('div', 'related-list');
  for (const { food, ingredients, categories } of links.values()) cards.append(relatedCard(food, ingredients, categories));
  related.append(relatedTitle, legend, cards);
  const photo = html("img", "detail-photo");
  if (found?.image_url) { photo.src = found.image_url; photo.alt = t(detail.name); }
  const title = html('div', 'save-row');
  title.append(html('h1', '', detail.name));
  if (found) title.append(saveButton(found));
  foodTab.textContent = t('음식 설명');
  const translation = translatedRecipe(detail);
  const unavailable = !translation && (locale === 'fr' || locale === 'en');
  const description = html('p');
  description.lang = translation || unavailable ? locale : 'ko';
  description.textContent = translation?.[0].description ?? (unavailable
    ? (locale === 'fr' ? 'Traduction française indisponible.' : 'English translation unavailable.')
    : detail.description);
  const head = html('div', 'detail-head');
  const intro = html('div');
  intro.append(html('span', 'eyebrow', found ? [found.country, found.city, found.classification].filter(Boolean).join(' · ') : 'PLAT'), title);
  if (found?.image_url) head.append(photo);
  head.append(intro);
  panelBody.replaceChildren(
    head, description,
    ...(detail.recipe?.length && !unavailable ? [recipeButton(detail, found)] : []),
    count === 1 ? html('p', 'empty', '아직 이어진 음식이 없어요.') : related,
    ...ingredients,
  );
  showTab(false);
  panelBody.scrollTop = 0;
}

async function selectFood(id: number) {
  const ticket = ++requestId;
  try {
    const filter = query ? `?ingredient=${encodeURIComponent(query)}` : '';
    const detail = await getJson<Detail>(`/api/foods/${id}${filter}`);
    if (ticket !== requestId) return;
    errorMessage = '';
    interest?.record(detail);
    active = detail; expanded = new Set(); highlighted = new Set();
    const found = allFoods.find(food => food.id === id);
    const linked = new Set([id, ...detail.same_category.map(f => f.id), ...detail.shared.map(f => f.id)]);
    setMatches(allFoods.filter(food => linked.has(food.id)), id);
    renderDetail(detail, found, linked.size);
    setSheet(true);
    if (found && svg) showFoods();
    drawOverlay();
    announce(`${t(detail.name)} · ${t('이어지는 음식')} ${linked.size - 1}`);
  } catch (error) { if (ticket !== requestId) return; errorMessage = String(error); updateStatus(); }
}
async function search(value: string) {
  const ticket = ++requestId;
  try {
    const term = searchKey(value.trim());
    const foods = await getJson<Food[]>(`/api/foods?ingredient=${encodeURIComponent(term)}`);
    if (ticket !== requestId) return;
    errorMessage = '';
    if (locale !== 'ko' && term) {
      const ids = new Set(foods.map(f => f.id));
      for (const food of allFoods) {
        if (!ids.has(food.id) && [food.name, food.country, food.city].some(n => matchesName(n, value.trim()))) foods.push(food);
      }
    }
    active = undefined; base = foods; kind = country = '';
    setMatches(foods); query = term; highlighted = new Set();
    const heading = () => locale !== 'ko' ? (foods.length ? `${t('검색 결과')} · ${foods.length}` : t('검색 결과가 없어요'))
      : foods.length ? `‘${term}’ 검색 결과 ${foods.length}개` : `‘${term}’ 검색 결과가 없어요`;
    renderList(foods, term ? heading : undefined);
    renderQuick();
    if (!foods.length) setSheet(true);
    expanded.clear();
    expandedArmed = false;
    if (foods.length && svg) showFoods();
    drawOverlay();
    if (term) announce(heading());
  } catch (error) { if (ticket !== requestId) return; errorMessage = String(error); updateStatus(); }
}

// --- Setup ------------------------------------------------------------------
// Outlines are drawn around (0, 0) and moved into place, so a resize never has to redraw them.
const outline = geoPath(geoMercator().scale(155).translate([0, 0]));
function outlineGroup(name: string): SVGGElement {
  const group = element('g'); group.classList.add(name);
  land.append(group);
  return group;
}
function addOutline(group: SVGGElement, feature: Collection['features'][number]) {
  const shape = element('path'); shape.setAttribute('d', outline(feature) ?? ''); group.append(shape);
}
function centreLand() {
  for (const group of Array.from(land.children)) group.setAttribute('transform', `translate(${width / 2},${height / 2})`);
}
let detail: 'none' | 'loading' | 'ready' = 'none';
function updateDetail() {
  if (detail === 'none' && transform.k > DETAIL_FETCH_ZOOM) { detail = 'loading'; void loadDetail(); }
  land.classList.toggle('detailed', detail === 'ready' && transform.k >= DETAIL_ZOOM);
}
async function loadDetail() {
  try {
    const { features } = await getJson<Collection>('/data/world-detail.geojson');
    const group = element('g'); group.classList.add('land-detail');
    // Draw a few milliseconds at a time, so a zoom in progress stays smooth.
    for (let i = 0; i < features.length;) {
      const start = performance.now();
      while (i < features.length && performance.now() - start < 5) addOutline(group, features[i++]);
      await new Promise(resolve => setTimeout(resolve, 12));
    }
    land.querySelector('.land-simple')!.after(group);
    centreLand();
    detail = 'ready';
    updateDetail();
  } catch { /* The simple outlines stay in use. */ }
}
/** Far enough out to fit every country with food beside the open panel. */
function zoomFloor() {
  const room = narrow.matches ? width : width - 420;
  minZoom = clamp(room / WORLD * 0.9, 0.25, 1.2);
  behavior?.scaleExtent([minZoom, MAX_ZOOM]);
}
async function initializeMap() {
  const [world, korea] = await Promise.all([
    getJson<Collection>('/data/world.geojson'), getJson<Collection>('/data/korea.geojson'),
  ]);
  width = container.clientWidth; height = container.clientHeight;
  zoomFloor();
  projection.translate([width / 2, height / 2]);
  svg = element('svg'); svg.classList.add('atlas');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  land = element('g'); land.classList.add('land');
  placeLabels = element('g'); placeLabels.classList.add('place-labels'); placeLabels.setAttribute('aria-hidden', 'true');
  lines = element('g'); lines.classList.add('food-links');
  markers = element('g'); markers.classList.add('food-markers');
  const simple = outlineGroup('land-simple');
  for (const feature of world.features) addOutline(simple, feature);
  const outlined = outlineGroup('korea-outline');
  for (const feature of korea.features) addOutline(outlined, feature);
  centreLand();
  // Above the photos: a dish of the user's own city would otherwise hide the dot.
  hereMark = element('g'); hereMark.classList.add('here'); hereMark.setAttribute('aria-hidden', 'true');
  for (const r of ['15', '7']) { const dot = element('circle'); dot.setAttribute('r', r); hereMark.append(dot); }
  svg.append(land, placeLabels, lines, markers, hereMark); container.append(svg);
  behavior = zoom<SVGSVGElement, unknown>().scaleExtent([minZoom, MAX_ZOOM])
    .interpolate(cameraPath)
    .filter(event => {
      // The wheel has its own handler, and a double click on a photo opens it.
      if (event.type === 'wheel') return false;
      const twice = event.type === 'dblclick' || event.type === 'touchend';
      if (twice && event.target instanceof Element && event.target.closest('g[data-food-ids]')) return false;
      return !event.ctrlKey && !event.button;
    }).on('start', event => { if (event.sourceEvent) stopWheel(); })
    .on('zoom', event => {
    transform = event.transform;
    // Zooming well back out closes a fanned-out badge again.
    if (expanded.size && expandedArmed && transform.k < expandedZoom * 0.7) expanded = new Set();
    land.setAttribute('transform', transform.toString());
    updateDetail();
    zoomInButton.setAttribute('aria-disabled', String(transform.k >= MAX_ZOOM));
    zoomOutButton.disabled = transform.k <= minZoom;
    zoomOutButton.setAttribute('aria-disabled', String(transform.k <= minZoom));
    // Touch and mouse moves can arrive several times per frame; animations already run once per frame.
    followCamera(!event.sourceEvent);
  });
  select(svg).call(behavior);
  svg.addEventListener('wheel', onWheel, { passive: false });
  for (const type of ['touchstart', 'touchend', 'touchcancel'] as const) {
    svg.addEventListener(type, event => { touches = event.touches.length; if (!touches) requestFrame(); }, { passive: true, capture: true });
  }
  showFoods(false);
  window.addEventListener('resize', () => {
    // Keep the same place, zoom and selection: only the frame around them changes.
    uiRects.clear();
    const base = cameraTarget ?? transform;
    const centre = projection.invert?.(base.invert(viewCenter));
    width = container.clientWidth; height = container.clientHeight;
    zoomFloor();
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    projection.translate([width / 2, height / 2]);
    centreLand();
    if (!centre) { drawOverlay(); return; }
    const [cx, cy] = centerOf(visibleRect());
    const [px, py] = project(centre[0], centre[1]);
    moveTo(zoomIdentity.translate(cx, cy).scale(Math.max(base.k, minZoom)).translate(-px, -py), false);
  });
  // The sheet height drives where the mobile controls and status line sit.
  const watcher = new ResizeObserver(() => {
    syncSheet();
    // While the sheet is dragged or slides, the markers follow without a full layout on every step.
    if (drag?.moved || panel.classList.contains('settling')) followCamera(false); else drawOverlay();
  });
  [panel, status, brand, form, quick, context].forEach(node => watcher.observe(node));
  svg.addEventListener('pointermove', event => {
    if (highlighted.size && event.target instanceof Element && !event.target.closest('g[data-food-ids]')) setHighlight([]);
  });
}
form.addEventListener('submit', event => {
  event.preventDefault();
  // On touch screens the keyboard would keep covering the results.
  if (window.matchMedia('(pointer: coarse)').matches) input.blur();
  void search(input.value);
});
function closePanel() {
  if (panel.hidden) return;
  const restoreFocus = panel.contains(document.activeElement);
  setSheet(false);
  if (restoreFocus) openPanel.focus({ preventScroll: true });
  drawOverlay();
}
for (const opener of [openPanel, contextOpen]) {
  opener.addEventListener('click', () => {
    if (opener === contextOpen) showTab(false);
    setSheet(true);
    sheetToggle.focus({ preventScroll: true });
    drawOverlay();
  });
}
sheetToggle.addEventListener('click', closePanel);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !recipeDialog.open) closePanel();
});
container.addEventListener('click', event => {
  if (event.target instanceof Element && !event.target.closest('g[data-food-ids], button')) closePanel();
});
locateButton.addEventListener('click', locate);
zoomInButton.addEventListener('click', () => zoomBy(1.6));
zoomOutButton.addEventListener('click', () => zoomBy(1 / 1.6));
document.querySelector<HTMLButtonElement>('#zoom-home')!.addEventListener('click', () => showFoods());
window.addEventListener('online', updateStatus);
window.addEventListener('offline', updateStatus);
function installButton(): HTMLButtonElement {
  const button = html('button', 'install-button', '앱으로 설치');
  button.type = 'button';
  button.addEventListener('click', () => { button.remove(); void install(); });
  return button;
}
startPwa(() => {
  document.querySelector('.install-button')?.remove();
  if (canInstall()) document.querySelector('.atlas-intro')?.nextElementSibling?.after(installButton());
});
setupLanguage(() => {
  const saved = !savedBody.hidden;
  if (query && searchKey(input.value) === query) input.value = searchName(query);
  saveNotice.textContent = '';
  refreshContent();
  renderQuick();
  setFull(isFull());
  updateContext();
  showTab(saved);
  if (svg) {
    nodes.clear();
    markers.replaceChildren();
    placeNodes.clear();
    placeLabels.replaceChildren();
    drawOverlay();
  }
});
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
    allFoods = base = foods;
    // Every city with food gets a label, also in countries added later.
    const known = new Set(foods.map(food => food.city));
    places = [...new Map(foods.map(food => [food.city, { name: food.city, country: food.country, lng: food.lng, lat: food.lat, minZoom: COUNTRY_DETAIL_ZOOM }])).values(),
      ...referencePlaces.filter(place => !known.has(place.name))];
    setMatches(allFoods);
    renderList(allFoods);
    renderQuick();
    await initializeMap();
    drawOverlay();
  } catch (error) { errorMessage = String(error); updateStatus(); }
}
window.addEventListener('pageshow', event => {
  if (event.persisted) window.location.reload();
});
void start();
