import './style.css';
import { layoutFoodMarkers, type MapFood } from './map-layout';
import { geoMercator, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { select } from 'd3-selection';
import 'd3-transition';
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';

type Food = MapFood & { map_icon?: string; name: string; description: string; image_url: string | null; city: string; lat: number; lng: number; country: string };
type Related = { id: number; name: string; reason: string; lat: number; lng: number };
type Detail = { id: number; name: string; description: string; ingredients: { name: string; role: string }[]; related: Related[] };
type Collection = { type: 'FeatureCollection'; features: GeoPermissibleObjects[] };

const panel = document.querySelector<HTMLElement>('#panel')!;
const list = document.querySelector<HTMLElement>('#food-list')!;
const status = document.querySelector<HTMLElement>('#status')!;
const input = document.querySelector<HTMLInputElement>('#ingredient')!;
const container = document.querySelector<HTMLElement>('#map')!;
const ns = 'http://www.w3.org/2000/svg';
const projection = geoMercator().scale(155);
let allFoods: Food[] = [];
let visibleFoods: Food[] = [];
let active: Detail | undefined;
let svg: SVGSVGElement;
let land: SVGGElement;
let lines: SVGGElement;
let markers: SVGGElement;
let behavior: ZoomBehavior<SVGSVGElement, unknown>;
let transform: ZoomTransform = zoomIdentity;
let width = 0;
let height = 0;
let statusMessage = '';
let markerCount = 0;

const element = <K extends keyof SVGElementTagNameMap>(name: K): SVGElementTagNameMap[K] => document.createElementNS(ns, name);
function updateStatus() {
  status.textContent = statusMessage + (svg ? ` · 지도 ${markerCount}/${visibleFoods.length}개 · 줌 ${transform.k.toFixed(1)}×` : '');
}
const showStatus = (message: string) => { statusMessage = message; updateStatus(); };
async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`불러오기 실패: ${response.status}`);
  return response.json() as Promise<T>;
}
function listButton(food: Food | Related, label = ''): HTMLButtonElement {
  const button = document.createElement('button');
  button.className = 'food-row';
  button.textContent = `${food.name}${label ? ` · ${label}` : ''}`;
  button.addEventListener('click', () => void selectFood(food.id));
  return button;
}
function position(food: Food): [number, number] {
  return transform.apply(projection([food.lng, food.lat]) ?? [0, 0]);
}
function drawOverlay() {
  markers.replaceChildren(); lines.replaceChildren();
  const placements = layoutFoodMarkers(visibleFoods, transform.k, width, height, position, active?.id);
  markerCount = placements.length;
  updateStatus();
  const byId = new Map(placements.map(p => [p.food.id, p]));
  const appendLine = (x1: number, y1: number, x2: number, y2: number, className?: string) => {
    const line = element('line');
    if (className) line.classList.add(className);
    Object.entries({ x1, y1, x2, y2 }).forEach(([key, value]) => line.setAttribute(key, String(value)));
    lines.append(line);
  };
  const origin = active && byId.get(active.id);
  if (origin && active) {
    for (const related of active.related) {
      const target = byId.get(related.id);
      if (target) appendLine(origin.x, origin.y, target.x, target.y);
    }
  }
  for (const { food, x, y, anchorX, anchorY, size, mode } of placements) {
    if (x !== anchorX || y !== anchorY) appendLine(anchorX, anchorY, x, y, 'anchor-link');
    const group = element('g'); group.classList.add('food-marker');
    if (food.id === active?.id) group.classList.add('selected');
    group.setAttribute('transform', `translate(${x},${y})`);
    const title = element('title'); title.textContent = `${food.name} · ${food.city}`; group.append(title);
    const object = element('foreignObject');
    object.setAttribute('x', String(-size / 2)); object.setAttribute('y', String(-size / 2));
    object.setAttribute('width', String(size)); object.setAttribute('height', String(size));
    const button = document.createElement('button');
    button.className = `food-card ${mode}`; button.type = 'button';
    button.title = `${food.name} · ${food.city}`;
    button.setAttribute('aria-label', button.title);
    if (mode === 'emoji') {
      button.textContent = food.map_icon?.trim() || '🍽️';
      button.style.fontSize = `${size - 4}px`;
    } else {
      const image = document.createElement('span'); image.className = 'food-image';
      if (food.image_url) {
        const photo = document.createElement('img'); photo.src = food.image_url;
        photo.alt = ''; image.append(photo);
      } else image.textContent = food.map_icon?.trim() || '🍽️';
      button.append(image);
      if (mode === 'card') {
        const label = document.createElement('span'); label.className = 'food-label'; label.textContent = food.name;
        button.append(label);
      }
    }
    button.addEventListener('click', () => void selectFood(food.id));
    object.append(button); group.append(object); markers.append(group);
  }
}
function focus(lng: number, lat: number, scale = 27) {
  const [x, y] = projection([lng, lat]) ?? [0, 0];
  select(svg).transition().duration(650).call(
    behavior.transform,
    zoomIdentity.translate(width / 2, height / 2).scale(scale).translate(-x, -y),
  );
}
async function selectFood(id: number) {
  try {
    const detail = await getJson<Detail>(`/api/foods/${id}`);
    active = detail;
    const found = allFoods.find(food => food.id === id);
    visibleFoods = allFoods.filter(food => food.id === id || detail.related.some(other => other.id === food.id));
    panel.replaceChildren();
    const eyebrow = document.createElement('span'); eyebrow.className = 'eyebrow'; eyebrow.textContent = 'PLAT · FOOD STORY';
    const title = document.createElement('h1'); title.textContent = detail.name;
    const description = document.createElement('p'); description.textContent = detail.description;
    const ingredients = document.createElement('p'); ingredients.className = 'ingredients';
    ingredients.textContent = `재료 · ${detail.ingredients.map(i => `${i.name} (${i.role})`).join(', ')}`;
    const caption = document.createElement('h2'); caption.textContent = '이 음식에서 이어지는 음식';
    const items = document.createElement('div'); items.className = 'related-list';
    detail.related.forEach(food => items.append(listButton(food, food.reason)));
    const back = document.createElement('button'); back.className = 'back-button'; back.textContent = '전체 음식 보기';
    back.addEventListener('click', () => void search(''));
    panel.append(eyebrow, title, description, ingredients, caption, items, back);
    drawOverlay();
    if (found) focus(found.lng, found.lat, Math.min(80, Math.max(32, found.map_min_zoom ?? 18)));
    showStatus(`${detail.name}: 관련 음식 ${detail.related.length}개`);
  } catch (error) { showStatus(String(error)); }
}
async function search(value: string) {
  try {
    const foods = await getJson<Food[]>(`/api/foods?ingredient=${encodeURIComponent(value.trim())}`);
    active = undefined; visibleFoods = foods;
    list.replaceChildren(...foods.map(food => listButton(food, food.city)));
    if (!panel.contains(list)) {
      panel.replaceChildren();
      const title = document.createElement('h1'); title.textContent = '한국 음식 지도';
      panel.append(title, list);
    }
    drawOverlay(); focus(127.8, 36.4);
    showStatus(value ? `${value}: 한국 음식 ${foods.length}개` : `한국 음식 ${foods.length}개`);
  } catch (error) { showStatus(String(error)); }
}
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
  behavior = zoom<SVGSVGElement, unknown>().scaleExtent([1, 80]).on('zoom', event => {
    transform = event.transform;
    land.setAttribute('transform', transform.toString());
    drawOverlay();
  });
  select(svg).call(behavior);
  drawOverlay(); focus(127.8, 36.4);
  window.addEventListener('resize', () => {
    width = container.clientWidth; height = container.clientHeight;
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    projection.translate([width / 2, height / 2]);
    const path = geoPath(projection);
    land.querySelectorAll('path').forEach((shape, index) =>
      shape.setAttribute('d', path(index < world.features.length ? world.features[index] : korea.features[index - world.features.length]) ?? ''),
    );
    focus(127.8, 36.4);
  });
}
document.querySelector<HTMLFormElement>('#search-form')!.addEventListener('submit', event => {
  event.preventDefault(); void search(input.value);
});
async function start() {
  try {
    allFoods = await getJson<Food[]>('/api/foods');
    visibleFoods = allFoods;
    list.replaceChildren(...allFoods.map(food => listButton(food, food.city)));
    await initializeMap();
    showStatus(`한국 음식 ${allFoods.length}개 · 음식 또는 재료를 선택해 보세요`);
  } catch (error) { showStatus(String(error)); }
}
void start();
