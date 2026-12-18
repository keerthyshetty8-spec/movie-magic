import type { SeatTier } from '../types';

export interface DemoHubLocation {
  id: string;
  label: string;
  area: string;
  lat: number;
  lng: number;
}

export const DEMO_HUB_LOCATIONS: DemoHubLocation[] = [
  {
    id: 'hub_banjara',
    label: 'Banjara Central Hub (Demo)',
    area: 'Central Hyderabad',
    lat: 17.4156,
    lng: 78.4347,
  },
  {
    id: 'hub_hitech',
    label: 'HITEC Cyber Corridor (Demo)',
    area: 'West Tech Zone',
    lat: 17.4435,
    lng: 78.3772,
  },
  {
    id: 'hub_jubilee',
    label: 'Jubilee Film Nagar (Demo)',
    area: 'Studio District',
    lat: 17.4319,
    lng: 78.4098,
  },
  {
    id: 'hub_secunderabad',
    label: 'Secunderabad Clock Tower (Demo)',
    area: 'East Heritage Hub',
    lat: 17.4399,
    lng: 78.4983,
  },
  {
    id: 'hub_gachibowli',
    label: 'Gachibowli Financial Hub (Demo)',
    area: 'Outer Ring West',
    lat: 17.4401,
    lng: 78.3489,
  },
];

/**
 * Genuine spherical Haversine distance in kilometers between two lat/lng points.
 */
export function calculateDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(1));
}

export interface SeatLayoutDefinition {
  seatId: string;
  row: string;
  number: number;
  tier: SeatTier;
  accessible: boolean;
}

const ALL_ROW_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'] as const;

/**
 * Deterministic auditorium layout generator scaled to screen capacity:
 * - 48 seats:  6 rows (A-F) x 8 cols
 * - 60 seats:  6 rows (A-F) x 10 cols
 * - 80 seats:  8 rows (A-H) x 10 cols
 * - 96 seats:  8 rows (A-H) x 12 cols
 * - 120 seats: 10 rows (A-J) x 12 cols
 */
export function getSeatLayoutForCapacity(capacity = 80): SeatLayoutDefinition[] {
  let rowCount = 8;
  let colCount = 10;
  if (capacity <= 48) {
    rowCount = 6;
    colCount = 8;
  } else if (capacity <= 60) {
    rowCount = 6;
    colCount = 10;
  } else if (capacity <= 80) {
    rowCount = 8;
    colCount = 10;
  } else if (capacity <= 96) {
    rowCount = 8;
    colCount = 12;
  } else {
    rowCount = 10;
    colCount = 12;
  }

  const rows = ALL_ROW_LETTERS.slice(0, rowCount);
  const vipStartIdx = rowCount === 6 ? 4 : rowCount === 8 ? 6 : 7;
  const execStartIdx = rowCount === 6 ? 2 : rowCount === 8 ? 3 : 4;
  const midRow = rows[rowCount === 6 ? 3 : 5];

  const seats: SeatLayoutDefinition[] = [];
  rows.forEach((row, rIdx) => {
    for (let num = 1; num <= colCount; num++) {
      const seatId = `${row}${num}`;
      const isWheelchair =
        colCount <= 8
          ? (row === 'A' && (num === 1 || num === colCount)) ||
            (row === midRow && (num === 1 || num === colCount))
          : (row === 'A' && (num === 1 || num === 2 || num === colCount - 1 || num === colCount)) ||
            (row === midRow && (num === 1 || num === colCount));

      let tier: SeatTier = 'Standard';
      if (isWheelchair) tier = 'Wheelchair';
      else if (rIdx >= vipStartIdx) tier = 'VIP Recliner';
      else if (rIdx >= execStartIdx) tier = 'Executive';

      seats.push({
        seatId,
        row,
        number: num,
        tier,
        accessible: isWheelchair,
      });
    }
  });

  return seats;
}
