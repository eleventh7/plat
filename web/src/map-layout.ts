// Screen-space layout: geographic anchors remain fixed while zoom controls density.
export type MapFood = {
  id: number;
  map_priority: number;
  map_min_zoom: number;
  map_max_size: number;
};
export type MarkerMode = 'emoji' | 'compact' | 'card';
export type Placement<T> = {
  food: T; x: number; y: number; anchorX: number; anchorY: number;
  size: number; mode: MarkerMode;
};

export function markerStyle(food: MapFood, k: number, selected = false): { size: number; mode: MarkerMode } {
  const max = food.map_max_size ?? 96;
  if (k < 5) return { size: selected ? 28 : 24, mode: 'emoji' };
  if (k < 12) return { size: selected ? 42 : 28, mode: 'compact' };
  if (k < 22) return { size: Math.min(max, selected ? 56 : 40), mode: 'compact' };
  const size = Math.min(max, k < 32 ? 56 : k < 45 ? 72 : k < 60 ? 96 : 128);
  return { size, mode: 'card' };
}

export function layoutFoodMarkers<T extends MapFood>(
  foods: readonly T[], k: number, width: number, height: number,
  anchor: (food: T) => [number, number], activeId?: number,
): Placement<T>[] {
  const candidates = foods.filter(f => k >= (f.map_min_zoom ?? 18) || (k >= 5 && f.id === activeId))
    .sort((a, b) => Number(b.id === activeId) - Number(a.id === activeId)
      || (b.map_priority ?? 50) - (a.map_priority ?? 50) || a.id - b.id);
  const placed: Placement<T>[] = [];
  const limit = k < 5 ? 12 : k < 12 ? 20 : k < 32 ? 32 : 48;
  const areaLimit = width * height * 0.15;
  let area = 0;
  const gap = 8;
  for (const food of candidates) {
    if (placed.length >= limit) break;
    const selected = food.id === activeId;
    const [anchorX, anchorY] = anchor(food);
    if (!Number.isFinite(anchorX) || !Number.isFinite(anchorY)
        || anchorX < 0 || anchorX > width || anchorY < 0 || anchorY > height) continue;
    const { size, mode } = markerStyle(food, k, selected);
    const half = size / 2;
    if (!selected && area + (size + gap) ** 2 > areaLimit) continue;
    const positions: [number, number][] = [[anchorX, anchorY]];
    // Only spread co-located foods when the user zooms into a city.
    const samePlace = placed.filter(p => Math.hypot(p.anchorX - anchorX, p.anchorY - anchorY) < 1);
    if (k >= 32 && samePlace.length) {
      const spacing = half + Math.max(...samePlace.map(p => p.size / 2)) + gap;
      for (let i = 0; i < 8; i++) {
        const angle = -Math.PI / 2 + i * Math.PI / 4;
        positions.push([anchorX + Math.cos(angle) * spacing, anchorY + Math.sin(angle) * spacing]);
      }
    }
    const point = positions.find(([x, y]) => x >= half && x <= width - half && y >= half && y <= height - half
      && placed.every(p => Math.abs(x - p.x) >= half + p.size / 2 + gap
        || Math.abs(y - p.y) >= half + p.size / 2 + gap));
    if (!point) continue;
    placed.push({ food, x: point[0], y: point[1], anchorX, anchorY, size, mode });
    area += (size + gap) ** 2;
  }
  return placed;
}
