import type { Netz } from '../model';

export type Punkt = [number, number, number];

/** Achsparallele Hülle eines Netzes in dessen Koordinaten: [min, max]. */
export function huelle(netz: Netz): [Punkt, Punkt] {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const p = netz.positions;
  for (let i = 0; i + 2 < p.length; i += 3) {
    const x = p[i] ?? 0, y = p[i + 1] ?? 0, z = p[i + 2] ?? 0;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  return [[minX, minY, minZ], [maxX, maxY, maxZ]];
}
