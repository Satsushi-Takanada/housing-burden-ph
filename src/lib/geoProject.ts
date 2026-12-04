/**
 * Pure TypeScript Web Mercator Projector for locally bundled Philippine 17-region GeoJSON.
 * Zero external runtime requests; zero `any` types.
 */

import rawGeoJson from '../data/phRegions17.geo.json';
import type { RegionId } from '../types/data';

type LonLat = [number, number];
type Ring = LonLat[];
type PolygonCoords = Ring[];
type MultiPolygonCoords = PolygonCoords[];

interface PolygonGeometry {
  type: 'Polygon';
  coordinates: PolygonCoords;
}

interface MultiPolygonGeometry {
  type: 'MultiPolygon';
  coordinates: MultiPolygonCoords;
}

export interface PhRegionFeature {
  type: 'Feature';
  id: RegionId;
  properties: {
    regionId: RegionId;
    adm1Psgc: string;
    adm1Name: string;
    areaKm2: number;
    anchorLonLat: LonLat;
  };
  geometry: PolygonGeometry | MultiPolygonGeometry;
}

export interface PhRegionsFeatureCollection {
  type: 'FeatureCollection';
  metadata: {
    title: string;
    source: string;
    sourceUrl: string;
    upstreamUrl: string;
    license: string;
    regionCount: number;
    bbox: [number, number, number, number];
  };
  features: PhRegionFeature[];
}

export const phRegionsGeo = rawGeoJson as unknown as PhRegionsFeatureCollection;

function mercatorY(latDeg: number): number {
  const rad = (latDeg * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + rad / 2));
}

function lonToRad(lonDeg: number): number {
  return (lonDeg * Math.PI) / 180;
}

export interface ProjectedRegion {
  regionId: RegionId;
  adm1Psgc: string;
  adm1Name: string;
  areaKm2: number;
  pathD: string;
  anchorX: number;
  anchorY: number;
  bbox: { minX: number; minY: number; maxX: number; maxY: number };
}

function ringToPath(ring: Ring, project: (lon: number, lat: number) => [number, number]): string {
  if (ring.length === 0) return '';
  const parts: string[] = [];
  for (let i = 0; i < ring.length; i += 1) {
    const pt = ring[i]!;
    const [x, y] = project(pt[0], pt[1]);
    parts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
  }
  parts.push('Z');
  return parts.join('');
}

function geometryToPath(
  geom: PolygonGeometry | MultiPolygonGeometry,
  project: (lon: number, lat: number) => [number, number]
): { pathD: string; bbox: { minX: number; minY: number; maxX: number; maxY: number } } {
  const polys: PolygonCoords[] = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const subPaths: string[] = [];
  for (const poly of polys) {
    for (const ring of poly) {
      subPaths.push(ringToPath(ring, project));
      for (const [lon, lat] of ring) {
        const [x, y] = project(lon, lat);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return {
    pathD: subPaths.join(' '),
    bbox: { minX, minY, maxX, maxY },
  };
}

export function projectPhilippinesMap(
  width: number,
  height: number,
  padding: { top: number; right: number; bottom: number; left: number }
): {
  regions: ProjectedRegion[];
  projectPoint: (lon: number, lat: number) => [number, number];
} {
  const [minLon, minLat, maxLon, maxLat] = phRegionsGeo.metadata.bbox;
  const mx0 = lonToRad(minLon);
  const mx1 = lonToRad(maxLon);
  const my0 = mercatorY(minLat);
  const my1 = mercatorY(maxLat);

  const availW = width - padding.left - padding.right;
  const availH = height - padding.top - padding.bottom;
  const scale = Math.min(availW / (mx1 - mx0), availH / (my1 - my0));
  const offsetX = padding.left + (availW - (mx1 - mx0) * scale) / 2;
  const offsetY = padding.top + (availH - (my1 - my0) * scale) / 2;

  const projectPoint = (lon: number, lat: number): [number, number] => [
    offsetX + (lonToRad(lon) - mx0) * scale,
    offsetY + (my1 - mercatorY(lat)) * scale,
  ];

  const regions: ProjectedRegion[] = phRegionsGeo.features.map((feat) => {
    const { pathD, bbox } = geometryToPath(feat.geometry, projectPoint);
    const [anchorX, anchorY] = projectPoint(
      feat.properties.anchorLonLat[0],
      feat.properties.anchorLonLat[1]
    );
    return {
      regionId: feat.properties.regionId,
      adm1Psgc: feat.properties.adm1Psgc,
      adm1Name: feat.properties.adm1Name,
      areaKm2: feat.properties.areaKm2,
      pathD,
      anchorX,
      anchorY,
      bbox,
    };
  });

  return { regions, projectPoint };
}

/**
 * Projects a single feature (specifically NCR) enlarged cleanly inside a target box.
 */
export function projectSingleFeatureToBox(
  regionId: RegionId,
  box: { x: number; y: number; width: number; height: number; pad?: number }
): string {
  const feat = phRegionsGeo.features.find((f) => f.properties.regionId === regionId);
  if (!feat) return '';
  const pad = box.pad ?? 6;
  const polys: PolygonCoords[] =
    feat.geometry.type === 'Polygon' ? [feat.geometry.coordinates] : feat.geometry.coordinates;

  let minMx = Infinity;
  let maxMx = -Infinity;
  let minMy = Infinity;
  let maxMy = -Infinity;

  for (const poly of polys) {
    for (const ring of poly) {
      for (const [lon, lat] of ring) {
        const mx = lonToRad(lon);
        const my = mercatorY(lat);
        if (mx < minMx) minMx = mx;
        if (mx > maxMx) maxMx = mx;
        if (my < minMy) minMy = my;
        if (my > maxMy) maxMy = my;
      }
    }
  }

  const availW = box.width - pad * 2;
  const availH = box.height - pad * 2;
  const scale = Math.min(availW / Math.max(1e-9, maxMx - minMx), availH / Math.max(1e-9, maxMy - minMy));
  const offsetX = box.x + pad + (availW - (maxMx - minMx) * scale) / 2;
  const offsetY = box.y + pad + (availH - (maxMy - minMy) * scale) / 2;

  const project = (lon: number, lat: number): [number, number] => [
    offsetX + (lonToRad(lon) - minMx) * scale,
    offsetY + (maxMy - mercatorY(lat)) * scale,
  ];

  return geometryToPath(feat.geometry, project).pathD;
}
