// Makes public/data/world-detail.geojson, the outlines shown once the map is zoomed in.
// Source (public domain): https://github.com/nvkelso/natural-earth-vector geojson/ne_10m_admin_0_countries.geojson
// Usage: node scripts/world-detail.mjs <ne_10m_admin_0_countries.geojson> [grid outside the focus areas]
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { geoArea } from 'd3-geo';

// Areas that have food keep full detail: [west, south, east, north].
const FOCUS = [[97, 7, 147, 47], [5, 35, 20, 48.5]];
// Their surroundings come into view as well, so they keep a medium amount.
const AROUND = [[80, -11, 160, 58], [-12, 27, 45, 60]];
const FINE = 0.002;
const MEDIUM = 0.03;
const COARSE = Number(process.argv[3] ?? 0.25);

// Snapping points to a grid treats both sides of a border alike, so neighbours still meet exactly.
const within = (areas, [lng, lat]) => areas.some(([w, s, e, n]) => lng >= w && lng <= e && lat >= s && lat <= n);
function snap(point) {
  const [lng, lat] = point;
  const grid = within(FOCUS, point) ? FINE : within(AROUND, point) ? MEDIUM : COARSE;
  return [+(Math.round(lng / grid) * grid).toFixed(3), +(Math.round(lat / grid) * grid).toFixed(3)];
}
const turn = ring => ring.slice(1).reduce((sum, [x, y], i) => sum + ring[i][0] * y - x * ring[i][1], 0);
// Snapping can flip a sliver inside out, and D3 would then paint everything except that sliver.
function shrink(ring, hole) {
  const points = [];
  for (const point of ring.map(snap)) {
    const last = points.at(-1);
    if (!last || last[0] !== point[0] || last[1] !== point[1]) points.push(point);
  }
  // Far from any food, specks of land only cost download and drawing time.
  const area = turn(points);
  if (points.length <= (points.some(point => within(AROUND, point)) ? 3 : 8) || Math.abs(area) < 1e-9) return undefined;
  return area > 0 === hole ? points : points.reverse();
}
// One feature per piece of land, so the browser can skip the pieces that are off screen.
const features = JSON.parse(readFileSync(process.argv[2], 'utf8')).features.flatMap(({ properties, geometry }) =>
  (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates).flatMap(([outer, ...holes]) => {
    const edge = shrink(outer, false);
    return edge ? [{
      type: 'Feature', properties: { name: properties.NAME },
      geometry: { type: 'Polygon', coordinates: [edge, ...holes.map(hole => shrink(hole, true)).filter(Boolean)] },
    }] : [];
  }));
const flooded = features.filter(feature => geoArea(feature) > 2 * Math.PI);
if (flooded.length) throw new Error(`Inside out: ${flooded.map(f => f.properties.name)}`);
const json = JSON.stringify({ type: 'FeatureCollection', features });
writeFileSync(new URL('../public/data/world-detail.geojson', import.meta.url), json);
const points = features.reduce((sum, f) => sum + f.geometry.coordinates.reduce((n, ring) => n + ring.length, 0), 0);
console.log(`${features.length} pieces, ${points} points, ${json.length} bytes, ${gzipSync(json).length} gzipped`);
