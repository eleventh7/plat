// Screen-space layout: geographic anchors remain fixed while zoom controls density.
// Every food whose anchor is on screen ends up either as its own marker or inside a
// cluster badge, so nothing is hidden silently however many foods there are.
export type MapFood = {
  id: number;
  name: string;
  map_priority: number;
  map_min_zoom: number;
  map_max_size: number;
};
export type MarkerMode = 'emoji' | 'compact' | 'card';
export type Rect = { left: number; top: number; right: number; bottom: number };
export type Placement<T> = {
  food: T; x: number; y: number; anchorX: number; anchorY: number;
  size: number; width: number; height: number; mode: MarkerMode;
};
export type Cluster<T> = {
  foods: T[]; label: string; x: number; y: number; anchorX: number; anchorY: number;
  width: number; height: number;
  /** Set when the badge is a "+N" chip pinned to the corner of that food's marker. */
  attachedTo?: number;
};
export type MapLayout<T> = { placements: Placement<T>[]; clusters: Cluster<T>[]; offscreen: number };
export type LayoutOptions<T> = {
  activeId?: number;
  /** Foods that must get their own marker regardless of map_min_zoom, caps and collisions. */
  forcedIds?: ReadonlySet<number>;
  /** Screen areas covered by UI (panel, search bar, buttons). Markers avoid them. */
  obstacles?: readonly Rect[];
  /** Pixel width of a 12px bold label. Defaults to an estimate. */
  textWidth?: (text: string) => number;
  /** Name used on a badge when all of its foods share it, e.g. the city. */
  place?: (food: T) => string;
  /** Wider name used when the badge spans several places, e.g. the country. */
  region?: (food: T) => string;
};

export const SPREAD_ZOOM = 32;
const GAP = 8;
const LINK_GAP = 22;
const CLUSTER_RADIUS = 48;
const BADGE_HEIGHT = 26;
const CHIP_HEIGHT = 22;

export function markerStyle(food: MapFood, k: number, selected = false): { size: number; mode: MarkerMode } {
  const max = food.map_max_size ?? 96;
  if (k < 5) return { size: selected ? 28 : 24, mode: 'emoji' };
  if (k < 12) return { size: selected ? 42 : 28, mode: 'compact' };
  if (k < 22) return { size: Math.min(max, selected ? 56 : 40), mode: 'compact' };
  const size = Math.min(max, k < 32 ? 56 : k < 45 ? 72 : k < 60 ? 96 : 128);
  return { size, mode: 'card' };
}

const estimateWidth = (text: string) => [...text].reduce((sum, ch) => sum + (ch.charCodeAt(0) > 0x2e7f ? 12 : 7), 0);
const rectOf = (x: number, y: number, w: number, h: number): Rect =>
  ({ left: x - w / 2, top: y - h / 2, right: x + w / 2, bottom: y + h / 2 });
const overlaps = (a: Rect, b: Rect, gap = 0) =>
  a.left < b.right + gap && a.right > b.left - gap && a.top < b.bottom + gap && a.bottom > b.top - gap;
const contains = (r: Rect, x: number, y: number, pad = 0) =>
  x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;

/** Offsets on a half-cell grid around the origin, nearest first, up to `rings` half-steps away. */
function ringOffsets(stepX: number, stepY: number, rings: number): [number, number][] {
  const cells: [number, number][] = [];
  for (let i = -rings; i <= rings; i++) {
    for (let j = -rings; j <= rings; j++) if (i || j) cells.push([i * stepX / 2, j * stepY / 2]);
  }
  // Straight above first, then clockwise, so equal distances resolve the same way every frame.
  const turn = ([x, y]: [number, number]) => (Math.atan2(x, -y) + 2 * Math.PI) % (2 * Math.PI);
  return cells.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]) || turn(a) - turn(b));
}

let fineCache: [number, number][] | undefined;
/** A dense 14px grid reaching about 400px out, used as a last resort for forced foods. */
const fineOffsets = () => fineCache ??= ringOffsets(28, 28, 28);

export function layoutFoodMarkers<T extends MapFood>(
  foods: readonly T[], k: number, width: number, height: number,
  anchor: (food: T) => [number, number], options: LayoutOptions<T> = {},
): MapLayout<T> {
  const { activeId, forcedIds, obstacles = [], textWidth = estimateWidth } = options;
  const place = options.place ?? (() => '');
  const region = options.region ?? (() => '');
  const isForced = (food: T) => food.id === activeId || !!forcedIds?.has(food.id);
  const sorted = [...foods].sort((a, b) => Number(b.id === activeId) - Number(a.id === activeId)
    || (b.map_priority ?? 50) - (a.map_priority ?? 50) || a.id - b.id);

  const placements: Placement<T>[] = [];
  const taken: Rect[] = [];
  const leftovers: { food: T; anchorX: number; anchorY: number }[] = [];
  const limit = k < 5 ? 12 : k < 12 ? 20 : k < 32 ? 32 : 48;
  const areaLimit = width * height * 0.15;
  let area = 0;
  let offscreen = 0;
  const inView = (r: Rect) => r.left >= 0 && r.right <= width && r.top >= 0 && r.bottom <= height;
  const isFree = (r: Rect, gap = GAP) =>
    inView(r) && !obstacles.some(o => overlaps(r, o)) && !taken.some(t => overlaps(r, t, gap));

  for (const food of sorted) {
    const [anchorX, anchorY] = anchor(food);
    if (!Number.isFinite(anchorX) || !Number.isFinite(anchorY)
        || anchorX < 0 || anchorX > width || anchorY < 0 || anchorY > height
        || obstacles.some(o => contains(o, anchorX, anchorY))) { offscreen++; continue; }
    const forced = isForced(food);
    const { size, mode } = markerStyle(food, k, food.id === activeId);
    // Cards grow sideways so the whole name fits on one line.
    const w = mode === 'card' ? Math.max(size, Math.ceil(textWidth(food.name)) + 14) : size;
    const h = size;
    const cost = (w + GAP) * (h + GAP);
    if (!forced && (k < (food.map_min_zoom ?? 18) || placements.length >= limit || area + cost > areaLimit)) {
      leftovers.push({ food, anchorX, anchorY }); continue;
    }
    // Keep a marker whose anchor is near the edge fully on screen.
    const baseX = Math.min(Math.max(anchorX, w / 2 + 2), Math.max(w / 2 + 2, width - w / 2 - 2));
    const baseY = Math.min(Math.max(anchorY, h / 2 + 2), Math.max(h / 2 + 2, height - h / 2 - 2));
    const candidates: [number, number][] = [[baseX, baseY]];
    // Forced foods always fan out; the rest only once the user has zoomed into a city.
    if (forced || k >= SPREAD_ZOOM) {
      // Forced foods sit a little further apart so the relation line between neighbours stays visible.
      const space = forced ? LINK_GAP : GAP;
      for (const [dx, dy] of ringOffsets(w + space, h + space, forced ? 8 : 3)) candidates.push([baseX + dx, baseY + dy]);
    }
    let point = candidates.find(([x, y]) => isFree(rectOf(x, y, w, h)));
    // A forced food never overlaps another while any free spot is left on screen.
    if (!point && forced) {
      const fine = fineOffsets().find(([dx, dy]) => isFree(rectOf(baseX + dx, baseY + dy, w, h)));
      point = fine ? [baseX + fine[0], baseY + fine[1]] : [baseX, baseY];
    }
    if (!point) { leftovers.push({ food, anchorX, anchorY }); continue; }
    placements.push({ food, x: point[0], y: point[1], anchorX, anchorY, size, width: w, height: h, mode });
    taken.push(rectOf(point[0], point[1], w, h));
    area += cost;
  }

  // Group what could not be drawn: first onto a marker that already covers the spot, else by proximity.
  type Group = { foods: T[]; anchorX: number; anchorY: number; host?: Placement<T> };
  const groups: Group[] = [];
  for (const { food, anchorX, anchorY } of leftovers) {
    const host = placements.find(p => contains(rectOf(p.x, p.y, p.width, p.height), anchorX, anchorY, 2));
    const group = host ? groups.find(g => g.host === host)
      : groups.find(g => !g.host && Math.hypot(g.anchorX - anchorX, g.anchorY - anchorY) < CLUSTER_RADIUS);
    if (group) group.foods.push(food);
    else groups.push({ foods: [food], anchorX, anchorY, host });
  }
  const clusters: Cluster<T>[] = [];
  for (const group of groups) {
    const count = group.foods.length;
    if (group.host) {
      const p = group.host;
      const label = `+${count}`;
      const w = Math.ceil(textWidth(label)) + 14;
      // Sits half outside the top-right corner so the photo and the name stay readable.
      const x = Math.min(width - w / 2 - 2, p.x + p.width / 2 - 2);
      const y = Math.max(CHIP_HEIGHT / 2 + 2, p.y - p.height / 2 + 2);
      clusters.push({ foods: group.foods, label, x, y, anchorX: p.x, anchorY: p.y, width: w, height: CHIP_HEIGHT, attachedTo: p.food.id });
      continue;
    }
    const places = new Set(group.foods.map(place));
    const regions = new Set(group.foods.map(region));
    const name = places.size === 1 ? [...places][0] : regions.size === 1 ? [...regions][0] : '';
    const label = name ? `${name} ${count}` : `음식 ${count}`;
    const w = Math.ceil(textWidth(label)) + 22;
    const h = BADGE_HEIGHT;
    const baseX = Math.min(Math.max(group.anchorX, w / 2 + 2), Math.max(w / 2 + 2, width - w / 2 - 2));
    const baseY = Math.min(Math.max(group.anchorY, h / 2 + 2), Math.max(h / 2 + 2, height - h / 2 - 2));
    const spots: [number, number][] = [[baseX, baseY],
      ...ringOffsets(w / 2 + 4, h + 4, 6).map(([dx, dy]): [number, number] => [baseX + dx, baseY + dy])];
    const fits = ([sx, sy]: [number, number]) => isFree(rectOf(sx, sy, w, h), 3);
    const [x, y] = spots.find(fits)
      ?? fineOffsets().map(([dx, dy]): [number, number] => [baseX + dx, baseY + dy]).find(fits) ?? [baseX, baseY];
    clusters.push({ foods: group.foods, label, x, y, anchorX: group.anchorX, anchorY: group.anchorY, width: w, height: h });
    taken.push(rectOf(x, y, w, h));
  }
  return { placements, clusters, offscreen };
}
