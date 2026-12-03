import rawData from '../data/housingData.json';
import type { HousingDataset, RegionId, RegionMeta } from '../types/data';

/**
 * Strongly typed static dataset compiled offline from `All Data for Housing Burden.xlsx`
 * by `scripts/build-data.ts`. Excel is never parsed in the browser.
 */
export const housingDataset: HousingDataset = rawData as HousingDataset;

export const REGIONS_BY_ID: ReadonlyMap<RegionId, RegionMeta> = new Map(
  housingDataset.regions.map((r) => [r.id, r])
);

export function getRegionMeta(regionId: RegionId): RegionMeta {
  const region = REGIONS_BY_ID.get(regionId);
  if (!region) {
    throw new Error(`Unknown FIES Region ID: ${regionId}`);
  }
  return region;
}
