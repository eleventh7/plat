import './style.css';

type Food = { id: number; name: string; description: string; image_url: string | null; city: string; lat: number; lng: number; country: string };
type Related = { id: number; name: string; reason: string; lat: number; lng: number };
type Detail = { id: number; name: string; description: string; ingredients: { name: string; role: string }[]; related: Related[] };

const panel = document.querySelector<HTMLElement>('#panel')!;
const list = document.querySelector<HTMLElement>('#food-list')!;
const status = document.querySelector<HTMLElement>('#status')!;
const input = document.querySelector<HTMLInputElement>('#ingredient')!;
const mapContainer = document.querySelector<HTMLElement>('#map')!;
let allFoods: Food[] = [];
let map: google.maps.Map | undefined;
let markerClass: typeof google.maps.marker.AdvancedMarkerElement;
let markers: google.maps.marker.AdvancedMarkerElement[] = [];
let links: google.maps.OverlayView | undefined;
let active: Detail | undefined;

const showStatus = (message: string) => { status.textContent = message; };

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`API 응답 오류: ${response.status}`);
  return response.json() as Promise<T>;
}

function listButton(food: Food | Related, label = ''): HTMLButtonElement {
  const button = document.createElement('button');
  button.className = 'food-row';
  button.textContent = `${food.name}${label ? ` · ${label}` : ''}`;
  button.addEventListener('click', () => void selectFood(food.id));
  return button;
}

async function selectFood(id: number) {
  try {
    const detail = await getJson<Detail>(`/api/foods/${id}`);
    active = detail;
    const found = allFoods.find(food => food.id === id);
    if (map && found) { map.panTo({ lat: found.lat, lng: found.lng }); map.setZoom(Math.max(map.getZoom() ?? 7, 8)); }
    panel.replaceChildren();
    const eyebrow = document.createElement('span'); eyebrow.className = 'eyebrow'; eyebrow.textContent = 'PLAT · FOOD STORY';
    const title = document.createElement('h1'); title.textContent = detail.name;
    const description = document.createElement('p'); description.textContent = detail.description;
    const ingredients = document.createElement('p');
    ingredients.className = 'ingredients';
    ingredients.textContent = `재료 · ${detail.ingredients.map(i => `${i.name} (${i.role})`).join(', ')}`;
    const caption = document.createElement('h2'); caption.textContent = '이 음식에서 이어지는 음식';
    const items = document.createElement('div'); items.className = 'related-list';
    detail.related.forEach(food => items.append(listButton(food, food.reason)));
    panel.append(eyebrow, title, description, ingredients, caption, items);
    renderFoods(allFoods.filter(food => food.id === id || detail.related.some(other => other.id === food.id)), false);
    links?.draw();
    markers.forEach(marker => marker.element?.classList.toggle('selected', Number(marker.element?.dataset.id) === id));
    showStatus(`${detail.name}: 관련 음식 ${detail.related.length}개`);
  } catch (error) { showStatus(String(error)); }
}

function card(food: Food): HTMLElement {
  const button = document.createElement('button');
  button.className = 'food-card';
  button.dataset.id = String(food.id);
  const image = document.createElement('div'); image.className = 'food-image';
  if (food.image_url) {
    const photo = document.createElement('img'); photo.src = food.image_url; photo.alt = food.name; photo.loading = 'lazy';
    image.append(photo);
  } else { image.textContent = '🍽'; }
  const label = document.createElement('span'); label.textContent = food.name;
  button.append(image, label);
  button.addEventListener('click', () => void selectFood(food.id));
  return button;
}

function renderFoods(foods: Food[], updateList = true) {
  markers.forEach(marker => { marker.map = null; }); markers = [];
  if (updateList) list.replaceChildren(...foods.map(food => listButton(food, food.city)));
  if (!map) return;
  const offset = new Map<string, number>();
  for (const food of foods) {
    const index = offset.get(food.city) ?? 0; offset.set(food.city, index + 1);
    // 가까운 음식 카드를 화면에서만 약간 벌립니다. 음식의 원산지 좌표가 아닙니다.
    const position = { lat: food.lat + (index % 3) * 0.12, lng: food.lng + Math.floor(index / 3) * 0.14 };
    const marker = new markerClass({ map, position, content: card(food), title: food.name });
    markers.push(marker);
  }
  links?.draw();
}

async function search(value: string) {
  try {
    const foods = await getJson<Food[]>(`/api/foods?ingredient=${encodeURIComponent(value.trim())}`);
    active = undefined;
    renderFoods(foods);
    showStatus(value ? `${value}: 한국 음식 ${foods.length}개` : `한국 음식 ${foods.length}개`);
  } catch (error) { showStatus(String(error)); }
}

async function initializeMap(key: string) {
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&libraries=marker&v=weekly`;
    script.async = true; script.onload = () => resolve(); script.onerror = () => reject(new Error('구글 지도를 불러오지 못했습니다'));
    document.head.append(script);
  });
  map = new google.maps.Map(mapContainer, {
    center: { lat: 36.4, lng: 127.8 }, zoom: 7,
    mapId: import.meta.env.VITE_GOOGLE_MAP_ID || 'DEMO_MAP_ID',
    disableDefaultUI: true, zoomControl: true,
  });
  const markerLibrary = await google.maps.importLibrary('marker') as google.maps.MarkerLibrary;
  markerClass = markerLibrary.AdvancedMarkerElement;

  class FoodLinks extends google.maps.OverlayView {
    private svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    onAdd() { this.svg.classList.add('food-links'); this.getPanes()?.overlayLayer.append(this.svg); }
    draw() {
      if (!map) return;
      const width = map.getDiv().clientWidth; const height = map.getDiv().clientHeight;
      this.svg.setAttribute('width', String(width)); this.svg.setAttribute('height', String(height));
      this.svg.replaceChildren();
      const projection = this.getProjection();
      const origin = allFoods.find(food => food.id === active?.id);
      if (!origin || !active) return;
      const a = projection.fromLatLngToDivPixel(new google.maps.LatLng(origin.lat, origin.lng));
      for (const related of active.related) {
        const b = projection.fromLatLngToDivPixel(new google.maps.LatLng(related.lat, related.lng));
        if (!a || !b) continue;
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', String(a.x)); line.setAttribute('y1', String(a.y));
        line.setAttribute('x2', String(b.x)); line.setAttribute('y2', String(b.y));
        this.svg.append(line);
      }
    }
    onRemove() { this.svg.remove(); }
  }
  links = new FoodLinks(); links.setMap(map);
  renderFoods(allFoods);
}

document.querySelector<HTMLFormElement>('#search-form')!.addEventListener('submit', event => {
  event.preventDefault(); void search(input.value);
});

async function start() {
  try {
    allFoods = await getJson<Food[]>('/api/foods');
    renderFoods(allFoods);
    const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
    if (key) await initializeMap(key);
    else showStatus('음식 검색은 사용할 수 있습니다. 지도를 보려면 web/.env.local에 구글 지도 키를 넣어 주세요.');
  } catch (error) { showStatus(String(error)); }
}

void start();
