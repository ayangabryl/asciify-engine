#!/usr/bin/env node
/**
 * Generates `src/kit/globe-atlas.ts` from Public Domain Natural Earth 1:50m TopoJSON
 * (`world-atlas@2/countries-50m.json`).
 *
 * Output:
 *  - `ATLAS_W x ATLAS_H` (1080x540, 0.333° resolution) country-index grid packed with
 *    cross-row RLE + base64 (~10 KB gzipped, ~1.2 ms decode, O(1) lookup).
 *  - `GLOBE_COUNTRIES`: sorted A-Z list of ISO 3166 countries with code, name, lat, lon
 *    (visual mainland centroid computed from the largest polygon's interior pole, with
 *    overrides for multi-part/antimeridian territories so pins land dead-center).
 *
 * Usage:
 *   node scripts/build-globe-atlas.mjs /path/to/countries-50m.json
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const inputPath = process.argv[2];
if (!inputPath) {
  console.error('Usage: node scripts/build-globe-atlas.mjs <countries-50m.json>');
  process.exit(1);
}

const ATLAS_W = 1080;
const ATLAS_H = 540;

// ISO 3166-1 numeric -> [alpha2, cleanDisplayName]
const ISO_NUM_TO_COUNTRY = {
  '004': ['AF', 'Afghanistan'],
  '008': ['AL', 'Albania'],
  '012': ['DZ', 'Algeria'],
  '020': ['AD', 'Andorra'],
  '024': ['AO', 'Angola'],
  '028': ['AG', 'Antigua and Barbuda'],
  '032': ['AR', 'Argentina'],
  '051': ['AM', 'Armenia'],
  '036': ['AU', 'Australia'],
  '040': ['AT', 'Austria'],
  '031': ['AZ', 'Azerbaijan'],
  '044': ['BS', 'Bahamas'],
  '048': ['BH', 'Bahrain'],
  '050': ['BD', 'Bangladesh'],
  '052': ['BB', 'Barbados'],
  '112': ['BY', 'Belarus'],
  '056': ['BE', 'Belgium'],
  '084': ['BZ', 'Belize'],
  '204': ['BJ', 'Benin'],
  '064': ['BT', 'Bhutan'],
  '068': ['BO', 'Bolivia'],
  '070': ['BA', 'Bosnia and Herzegovina'],
  '072': ['BW', 'Botswana'],
  '076': ['BR', 'Brazil'],
  '096': ['BN', 'Brunei'],
  '100': ['BG', 'Bulgaria'],
  '854': ['BF', 'Burkina Faso'],
  '108': ['BI', 'Burundi'],
  '132': ['CV', 'Cabo Verde'],
  '116': ['KH', 'Cambodia'],
  '120': ['CM', 'Cameroon'],
  '124': ['CA', 'Canada'],
  '140': ['CF', 'Central African Republic'],
  '148': ['TD', 'Chad'],
  '152': ['CL', 'Chile'],
  '156': ['CN', 'China'],
  '170': ['CO', 'Colombia'],
  '174': ['KM', 'Comoros'],
  '178': ['CG', 'Congo'],
  '180': ['CD', 'Democratic Republic of the Congo'],
  '188': ['CR', 'Costa Rica'],
  '384': ['CI', "Côte d'Ivoire"],
  '191': ['HR', 'Croatia'],
  '192': ['CU', 'Cuba'],
  '196': ['CY', 'Cyprus'],
  '203': ['CZ', 'Czechia'],
  '208': ['DK', 'Denmark'],
  '262': ['DJ', 'Djibouti'],
  '212': ['DM', 'Dominica'],
  '214': ['DO', 'Dominican Republic'],
  '218': ['EC', 'Ecuador'],
  '818': ['EG', 'Egypt'],
  '222': ['SV', 'El Salvador'],
  '226': ['GQ', 'Equatorial Guinea'],
  '232': ['ER', 'Eritrea'],
  '233': ['EE', 'Estonia'],
  '748': ['SZ', 'Eswatini'],
  '231': ['ET', 'Ethiopia'],
  '242': ['FJ', 'Fiji'],
  '246': ['FI', 'Finland'],
  '250': ['FR', 'France'],
  '266': ['GA', 'Gabon'],
  '270': ['GM', 'Gambia'],
  '268': ['GE', 'Georgia'],
  '276': ['DE', 'Germany'],
  '288': ['GH', 'Ghana'],
  '300': ['GR', 'Greece'],
  '304': ['GL', 'Greenland'],
  '308': ['GD', 'Grenada'],
  '320': ['GT', 'Guatemala'],
  '324': ['GN', 'Guinea'],
  '624': ['GW', 'Guinea-Bissau'],
  '328': ['GY', 'Guyana'],
  '332': ['HT', 'Haiti'],
  '340': ['HN', 'Honduras'],
  '344': ['HK', 'Hong Kong'],
  '348': ['HU', 'Hungary'],
  '352': ['IS', 'Iceland'],
  '356': ['IN', 'India'],
  '360': ['ID', 'Indonesia'],
  '364': ['IR', 'Iran'],
  '368': ['IQ', 'Iraq'],
  '372': ['IE', 'Ireland'],
  '376': ['IL', 'Israel'],
  '380': ['IT', 'Italy'],
  '388': ['JM', 'Jamaica'],
  '392': ['JP', 'Japan'],
  '400': ['JO', 'Jordan'],
  '398': ['KZ', 'Kazakhstan'],
  '404': ['KE', 'Kenya'],
  '296': ['KI', 'Kiribati'],
  '408': ['KP', 'North Korea'],
  '410': ['KR', 'South Korea'],
  '414': ['KW', 'Kuwait'],
  '417': ['KG', 'Kyrgyzstan'],
  '418': ['LA', 'Laos'],
  '428': ['LV', 'Latvia'],
  '422': ['LB', 'Lebanon'],
  '426': ['LS', 'Lesotho'],
  '430': ['LR', 'Liberia'],
  '434': ['LY', 'Libya'],
  '438': ['LI', 'Liechtenstein'],
  '440': ['LT', 'Lithuania'],
  '442': ['LU', 'Luxembourg'],
  '450': ['MG', 'Madagascar'],
  '454': ['MW', 'Malawi'],
  '458': ['MY', 'Malaysia'],
  '462': ['MV', 'Maldives'],
  '466': ['ML', 'Mali'],
  '470': ['MT', 'Malta'],
  '584': ['MH', 'Marshall Islands'],
  '478': ['MR', 'Mauritania'],
  '480': ['MU', 'Mauritius'],
  '484': ['MX', 'Mexico'],
  '583': ['FM', 'Micronesia'],
  '498': ['MD', 'Moldova'],
  '492': ['MC', 'Monaco'],
  '496': ['MN', 'Mongolia'],
  '499': ['ME', 'Montenegro'],
  '504': ['MA', 'Morocco'],
  '508': ['MZ', 'Mozambique'],
  '104': ['MM', 'Myanmar'],
  '516': ['NA', 'Namibia'],
  '520': ['NR', 'Nauru'],
  '524': ['NP', 'Nepal'],
  '528': ['NL', 'Netherlands'],
  '554': ['NZ', 'New Zealand'],
  '558': ['NI', 'Nicaragua'],
  '562': ['NE', 'Niger'],
  '566': ['NG', 'Nigeria'],
  '807': ['MK', 'North Macedonia'],
  '578': ['NO', 'Norway'],
  '512': ['OM', 'Oman'],
  '586': ['PK', 'Pakistan'],
  '585': ['PW', 'Palau'],
  '275': ['PS', 'Palestine'],
  '591': ['PA', 'Panama'],
  '598': ['PG', 'Papua New Guinea'],
  '600': ['PY', 'Paraguay'],
  '604': ['PE', 'Peru'],
  '608': ['PH', 'Philippines'],
  '616': ['PL', 'Poland'],
  '620': ['PT', 'Portugal'],
  '630': ['PR', 'Puerto Rico'],
  '634': ['QA', 'Qatar'],
  '642': ['RO', 'Romania'],
  '643': ['RU', 'Russia'],
  '646': ['RW', 'Rwanda'],
  '659': ['KN', 'Saint Kitts and Nevis'],
  '662': ['LC', 'Saint Lucia'],
  '670': ['VC', 'Saint Vincent and the Grenadines'],
  '882': ['WS', 'Samoa'],
  '674': ['SM', 'San Marino'],
  '678': ['ST', 'São Tomé and Príncipe'],
  '682': ['SA', 'Saudi Arabia'],
  '686': ['SN', 'Senegal'],
  '688': ['RS', 'Serbia'],
  '690': ['SC', 'Seychelles'],
  '694': ['SL', 'Sierra Leone'],
  '702': ['SG', 'Singapore'],
  '703': ['SK', 'Slovakia'],
  '705': ['SI', 'Slovenia'],
  '090': ['SB', 'Solomon Islands'],
  '706': ['SO', 'Somalia'],
  '710': ['ZA', 'South Africa'],
  '728': ['SS', 'South Sudan'],
  '724': ['ES', 'Spain'],
  '144': ['LK', 'Sri Lanka'],
  '729': ['SD', 'Sudan'],
  '740': ['SR', 'Suriname'],
  '752': ['SE', 'Sweden'],
  '756': ['CH', 'Switzerland'],
  '760': ['SY', 'Syria'],
  '158': ['TW', 'Taiwan'],
  '762': ['TJ', 'Tajikistan'],
  '834': ['TZ', 'Tanzania'],
  '764': ['TH', 'Thailand'],
  '626': ['TL', 'Timor-Leste'],
  '768': ['TG', 'Togo'],
  '776': ['TO', 'Tonga'],
  '780': ['TT', 'Trinidad and Tobago'],
  '788': ['TN', 'Tunisia'],
  '792': ['TR', 'Turkey'],
  '795': ['TM', 'Turkmenistan'],
  '800': ['UG', 'Uganda'],
  '804': ['UA', 'Ukraine'],
  '784': ['AE', 'United Arab Emirates'],
  '826': ['GB', 'United Kingdom'],
  '840': ['US', 'United States'],
  '858': ['UY', 'Uruguay'],
  '860': ['UZ', 'Uzbekistan'],
  '548': ['VU', 'Vanuatu'],
  '336': ['VA', 'Vatican'],
  '862': ['VE', 'Venezuela'],
  '704': ['VN', 'Vietnam'],
  '732': ['EH', 'Western Sahara'],
  '887': ['YE', 'Yemen'],
  '894': ['ZM', 'Zambia'],
  '716': ['ZW', 'Zimbabwe'],
};

// Special named geometries without numeric ISO in Natural Earth 50m
const NAMED_EXTRA = {
  Kosovo: ['XK', 'Kosovo'],
};

// Visual mainland pin coordinates for tricky multi-island, antimeridian, or curved countries
const PIN_OVERRIDES = {
  US: [39.8, -98.6],
  RU: [61.5, 90.0],
  CA: [56.1, -106.3],
  CN: [35.9, 104.2],
  JP: [36.2, 138.3],
  FR: [46.6, 2.2],
  GB: [54.2, -2.2],
  ID: [-2.2, 117.5],
  MY: [4.2, 102.0],
  NO: [61.5, 9.0],
  CL: [-33.5, -70.7],
  NZ: [-41.3, 173.0],
  PH: [12.9, 121.8],
  IT: [42.8, 12.6],
  HR: [45.2, 15.5],
  VN: [16.0, 107.8],
  AU: [-25.3, 133.8],
  BR: [-14.2, -51.9],
  IN: [22.4, 79.0],
  ZA: [-29.0, 24.5],
  FJ: [-17.8, 178.0],
  KI: [1.4, 173.0],
  DK: [56.1, 9.5],
  PT: [39.6, -8.1],
  ES: [40.2, -3.7],
  NL: [52.2, 5.3],
  GR: [39.1, 22.0],
  MX: [23.6, -102.5],
  SG: [1.35, 103.82],
  HK: [22.32, 114.17],
  MC: [43.74, 7.42],
  VA: [41.9, 12.45],
  SM: [43.94, 12.46],
  MT: [35.9, 14.45],
  MV: [3.2, 73.2],
  SC: [-4.68, 55.49],
  BH: [26.07, 50.55],
  LU: [49.81, 6.13],
  AD: [42.55, 1.6],
  LI: [47.17, 9.55],
  KR: [36.5, 127.8],
  TW: [23.7, 121.0],
  CU: [21.5, -79.5],
  BS: [24.2, -76.0],
};

// Decode TopoJSON arcs into absolute [lon, lat] arrays
function decodeTopo(topo) {
  const { scale: [sx, sy], translate: [tx, ty] } = topo.transform;
  const decodedArcs = topo.arcs.map((arc) => {
    let x = 0, y = 0;
    return arc.map(([dx, dy]) => {
      x += dx;
      y += dy;
      return [x * sx + tx, y * sy + ty];
    });
  });

  const ringCoords = (arcIds) => {
    const pts = [];
    for (const rawId of arcIds) {
      const rev = rawId < 0;
      const arc = decodedArcs[rev ? ~rawId : rawId];
      if (rev) {
        for (let i = arc.length - 1; i >= 0; i--) {
          if (pts.length && pts[pts.length - 1][0] === arc[i][0] && pts[pts.length - 1][1] === arc[i][1]) continue;
          pts.push(arc[i]);
        }
      } else {
        for (let i = 0; i < arc.length; i++) {
          if (pts.length && pts[pts.length - 1][0] === arc[i][0] && pts[pts.length - 1][1] === arc[i][1]) continue;
          pts.push(arc[i]);
        }
      }
    }
    return pts;
  };

  const toPolygons = (geom) => {
    if (geom.type === 'Polygon') {
      return [geom.arcs.map(ringCoords)];
    }
    if (geom.type === 'MultiPolygon') {
      return geom.arcs.map((poly) => poly.map(ringCoords));
    }
    return [];
  };

  return { toPolygons };
}

function ringArea(ring) {
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    area += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  }
  return Math.abs(area * 0.5);
}

// Compute robust interior point on the largest polygon ring via scanline median at bbox mid-lat
function polygonInteriorPoint(polygons) {
  let bestPoly = null;
  let bestArea = -1;
  for (const poly of polygons) {
    const a = ringArea(poly[0]);
    if (a > bestArea) {
      bestArea = a;
      bestPoly = poly;
    }
  }
  if (!bestPoly) return [0, 0];
  const outer = bestPoly[0];
  let minLon = 180, maxLon = -180, minLat = 90, maxLat = -90;
  for (const [lon, lat] of outer) {
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  // Sample 9 horizontal scanlines through the polygon and pick the midpoint of the longest interior span
  let bestSpan = -1;
  let bestLat = (minLat + maxLat) / 2;
  let bestLon = (minLon + maxLon) / 2;
  for (let s = 1; s <= 9; s++) {
    const lat = minLat + (maxLat - minLat) * (s / 10);
    const xs = [];
    for (const ring of bestPoly) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [x1, y1] = ring[j];
        const [x2, y2] = ring[i];
        if ((y1 > lat) !== (y2 > lat)) {
          xs.push(x1 + ((lat - y1) * (x2 - x1)) / (y2 - y1));
        }
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const span = xs[k + 1] - xs[k];
      // Slight preference for middle rows over extreme top/bottom
      const weight = 1 - Math.abs(s - 5) * 0.06;
      if (span * weight > bestSpan) {
        bestSpan = span * weight;
        bestLat = lat;
        bestLon = (xs[k] + xs[k + 1]) * 0.5;
      }
    }
  }
  return [Math.round(bestLat * 100) / 100, Math.round(bestLon * 100) / 100];
}

// Rasterize polygon list into Uint8Array grid using even-odd scanline rule (handles holes & antimeridian rings cleanly!)
function rasterizePolygons(grid, polygons, idValue) {
  for (const poly of polygons) {
    // Unwrap each ring continuously so antimeridian-crossing polygons (Russia Chukotka, Fiji) stay closed
    const unwrapped = poly.map((ring) => {
      if (!ring.length) return ring;
      const out = [[ring[0][0], ring[0][1]]];
      for (let i = 1; i < ring.length; i++) {
        let x = ring[i][0];
        const prevX = out[i - 1][0];
        while (x - prevX > 180) x -= 360;
        while (x - prevX < -180) x += 360;
        out.push([x, ring[i][1]]);
      }
      return out;
    });
    let minLat = 90, maxLat = -90;
    for (const ring of unwrapped) {
      for (const [, lat] of ring) {
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
    }
    const yStart = Math.max(0, Math.floor(((90 - maxLat) / 180) * ATLAS_H) - 1);
    const yEnd = Math.min(ATLAS_H - 1, Math.ceil(((90 - minLat) / 180) * ATLAS_H) + 1);
    for (let py = yStart; py <= yEnd; py++) {
      const lat = 90 - ((py + 0.5) / ATLAS_H) * 180;
      const xs = [];
      for (const ring of unwrapped) {
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const [x1, y1] = ring[j];
          const [x2, y2] = ring[i];
          if ((y1 > lat) !== (y2 > lat)) {
            xs.push(x1 + ((lat - y1) * (x2 - x1)) / (y2 - y1));
          }
        }
      }
      if (xs.length < 2) continue;
      xs.sort((a, b) => a - b);
      const rowOffset = py * ATLAS_W;
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const x0 = Math.floor(((xs[k] + 180) / 360) * ATLAS_W);
        const x1 = Math.ceil(((xs[k + 1] + 180) / 360) * ATLAS_W) - 1;
        for (let rawPx = x0; rawPx <= x1; rawPx++) {
          const px = ((rawPx % ATLAS_W) + ATLAS_W) % ATLAS_W;
          grid[rowOffset + px] = idValue;
        }
      }
    }
  }
}

const topo = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
const { toPolygons } = decodeTopo(topo);

// Collect geometries grouped by alpha2 country code; keep non-listed territories as generic land (id = 255)
const byCode = new Map();
const extraLandPolygons = [];

for (const geom of topo.objects.countries.geometries) {
  const polys = toPolygons(geom);
  if (!polys.length) continue;
  const numId = geom.id ? String(geom.id).padStart(3, '0') : '';
  const nameRaw = geom.properties?.name || '';
  const entry = ISO_NUM_TO_COUNTRY[numId] || NAMED_EXTRA[nameRaw];
  if (!entry) {
    // Antarctica (010) and overseas territories still render as crisp land dots!
    extraLandPolygons.push(...polys);
    continue;
  }
  const [code, name] = entry;
  if (!byCode.has(code)) {
    byCode.set(code, { code, name, polygons: [] });
  }
  byCode.get(code).polygons.push(...polys);
}

// Sort countries alphabetically by display name (A-Z) and assign 1-based IDs (1..N; 255 = other land e.g. Antarctica)
const countries = [...byCode.values()].sort((a, b) => a.name.localeCompare(b.name, 'en'));
if (countries.length >= 254) {
  throw new Error(`Too many countries (${countries.length}) for uint8 atlas`);
}

const grid = new Uint8Array(ATLAS_W * ATLAS_H);

// 1. Paint generic land (Antarctica, small overseas territories) as 255 first
rasterizePolygons(grid, extraLandPolygons, 255);

// 2. Paint larger countries before smaller enclaves (e.g. South Africa before Lesotho, Italy before San Marino/Vatican)
const paintOrder = countries
  .map((c, idx) => ({
    c,
    id: idx + 1,
    area: c.polygons.reduce((sum, p) => sum + ringArea(p[0]), 0),
  }))
  .sort((a, b) => b.area - a.area);

for (const { c, id } of paintOrder) {
  rasterizePolygons(grid, c.polygons, id);
}

// 3. Compute pin coordinates & guarantee every country owns at least its centroid pixel
const meta = countries.map((c, idx) => {
  const id = idx + 1;
  const [lat, lon] = PIN_OVERRIDES[c.code] ?? polygonInteriorPoint(c.polygons);
  let count = 0;
  for (let i = 0; i < grid.length; i++) if (grid[i] === id) count++;
  if (count === 0) {
    const py = Math.min(ATLAS_H - 1, Math.max(0, Math.floor(((90 - lat) / 180) * ATLAS_H)));
    const px = ((Math.floor(((lon + 180) / 360) * ATLAS_W) % ATLAS_W) + ATLAS_W) % ATLAS_W;
    grid[py * ATLAS_W + px] = id;
  }
  return { id, code: c.code, name: c.name, lat, lon };
});

// 4. Cross-row compact RLE encoding:
//    Each run = [value (uint8), len_hi/lo (1 byte if len < 128, else 2 bytes with 0x80 flag, max 32767)]
const rleBytes = [];
let idx = 0;
while (idx < grid.length) {
  const val = grid[idx];
  let run = 1;
  while (idx + run < grid.length && grid[idx + run] === val && run < 32767) run++;
  rleBytes.push(val);
  if (run < 128) {
    rleBytes.push(run);
  } else {
    rleBytes.push(0x80 | (run >> 8), run & 0xff);
  }
  idx += run;
}
const rleBuf = Buffer.from(rleBytes);
const rleB64 = rleBuf.toString('base64');

// Verify roundtrip
const decoded = new Uint8Array(ATLAS_W * ATLAS_H);
let rp = 0, dp = 0;
while (rp < rleBuf.length) {
  const v = rleBuf[rp++];
  const b0 = rleBuf[rp++];
  const len = b0 & 0x80 ? ((b0 & 0x7f) << 8) | rleBuf[rp++] : b0;
  decoded.fill(v, dp, dp + len);
  dp += len;
}
if (dp !== grid.length) throw new Error(`RLE length mismatch: ${dp} !== ${grid.length}`);
for (let i = 0; i < grid.length; i++) {
  if (decoded[i] !== grid[i]) throw new Error(`RLE mismatch at ${i}`);
}

const compactCountries = meta.map((m) => [m.code, m.name, m.lat, m.lon]);
const outSource = `/**
 * High-resolution 0.333° (${ATLAS_W}×${ATLAS_H}) Natural Earth 1:50m world & country atlas
 * (public domain / CC0, zero runtime dependencies).
 *
 * Tree-shaken cleanly unless \`globe\` or country lookups are imported.
 * Generated by \`scripts/build-globe-atlas.mjs\`.
 */

export interface GlobeCountry {
  /** ISO 3166-1 alpha-2 code (e.g. \`'US'\`, \`'JP'\`, \`'FR'\`, \`'SG'\`). */
  readonly code: string;
  /** English display name (e.g. \`'United States'\`, \`'Japan'\`). */
  readonly name: string;
  /** Visual mainland pin latitude in degrees. */
  readonly lat: number;
  /** Visual mainland pin longitude in degrees. */
  readonly lon: number;
  /** Internal 1-based atlas index (used for O(1) dot-country highlight matching). */
  readonly id: number;
}

export const GLOBE_ATLAS_WIDTH = ${ATLAS_W};
export const GLOBE_ATLAS_HEIGHT = ${ATLAS_H};

// Packed tuples: [code, name, lat, lon] sorted A-Z; 1-based atlas id = index + 1.
const RAW_COUNTRIES: readonly (readonly [string, string, number, number])[] = ${JSON.stringify(compactCountries)};

/** All ${meta.length} built-in countries sorted A–Z with ISO code, display name, and mainland pin coordinates. */
export const GLOBE_COUNTRIES: readonly GlobeCountry[] = RAW_COUNTRIES.map(([code, name, lat, lon], i) => ({
  code,
  name,
  lat,
  lon,
  id: i + 1,
}));

const BY_CODE = new Map<string, GlobeCountry>();
const BY_NAME = new Map<string, GlobeCountry>();
for (const country of GLOBE_COUNTRIES) {
  BY_CODE.set(country.code.toUpperCase(), country);
  BY_NAME.set(country.name.toLowerCase(), country);
}

/** Resolves a country by ISO alpha-2 code (\`'US'\`, \`'jp'\`) or name (\`'Japan'\`, \`'United States'\`). */
export function findGlobeCountry(query: string | undefined | null): GlobeCountry | undefined {
  if (!query) return undefined;
  const trimmed = query.trim();
  if (!trimmed) return undefined;
  return BY_CODE.get(trimmed.toUpperCase()) ?? BY_NAME.get(trimmed.toLowerCase());
}

/** Cross-row RLE-encoded uint8 grid (${ATLAS_W}×${ATLAS_H}): 0 = ocean, 1..${meta.length} = country id, 255 = other land (e.g. Antarctica). */
const ATLAS_RLE_B64 = '${rleB64}';

let decodedGrid: Uint8Array | null = null;

function decodeBase64(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const raw = atob(b64);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  // Node / Edge fallback
  return Uint8Array.from(Buffer.from(b64, 'base64'));
}

/** Lazily decodes and caches the ${ATLAS_W}×${ATLAS_H} country-ID raster (~1 ms once). */
export function globeAtlasGrid(): Uint8Array {
  if (decodedGrid) return decodedGrid;
  const src = decodeBase64(ATLAS_RLE_B64);
  const grid = new Uint8Array(GLOBE_ATLAS_WIDTH * GLOBE_ATLAS_HEIGHT);
  let rp = 0;
  let dp = 0;
  while (rp < src.length && dp < grid.length) {
    const val = src[rp++];
    const b0 = src[rp++];
    const len = (b0 & 0x80) !== 0 ? ((b0 & 0x7f) << 8) | src[rp++] : b0;
    const end = Math.min(grid.length, dp + len);
    grid.fill(val, dp, end);
    dp = end;
  }
  decodedGrid = grid;
  return grid;
}

/** O(1) atlas country ID at geographic \`(lat, lon)\` in degrees (0 = ocean, 1..N = country id, 255 = Antarctica / other land). */
export function globeCountryIdAt(lat: number, lon: number): number {
  const grid = globeAtlasGrid();
  const py = Math.min(GLOBE_ATLAS_HEIGHT - 1, Math.max(0, Math.floor(((90 - lat) / 180) * GLOBE_ATLAS_HEIGHT)));
  const px = ((Math.floor(((lon + 180) / 360) * GLOBE_ATLAS_WIDTH) % GLOBE_ATLAS_WIDTH) + GLOBE_ATLAS_WIDTH) % GLOBE_ATLAS_WIDTH;
  return grid[py * GLOBE_ATLAS_WIDTH + px];
}

/** O(1) \`GlobeCountry\` lookup at geographic \`(lat, lon)\` in degrees, or \`undefined\` over ocean / Antarctica. */
export function globeCountryAt(lat: number, lon: number): GlobeCountry | undefined {
  const id = globeCountryIdAt(lat, lon);
  return id >= 1 && id <= GLOBE_COUNTRIES.length ? GLOBE_COUNTRIES[id - 1] : undefined;
}

/** High-resolution 0.333° Natural Earth 1:50m land test. */
export function isAtlasLand(lat: number, lon: number): boolean {
  return globeCountryIdAt(lat, lon) !== 0;
}
`;

const outPath = path.resolve(__dirname, '../src/kit/globe-atlas.ts');
fs.writeFileSync(outPath, outSource, 'utf8');
const gz = zlib.gzipSync(Buffer.from(outSource, 'utf8'));
console.log(`Wrote ${outPath}`);
console.log(`Countries: ${meta.length}, RLE bytes: ${rleBuf.length}, Source: ${outSource.length} bytes, Gzip: ${(gz.length / 1024).toFixed(2)} KB`);

// Spot-check key countries
for (const code of ['US', 'RU', 'CN', 'JP', 'GB', 'FR', 'BR', 'AU', 'IN', 'SG', 'IT', 'ZA']) {
  const m = meta.find((x) => x.code === code);
  const py = Math.min(ATLAS_H - 1, Math.max(0, Math.floor(((90 - m.lat) / 180) * ATLAS_H)));
  const px = ((Math.floor(((m.lon + 180) / 360) * ATLAS_W) % ATLAS_W) + ATLAS_W) % ATLAS_W;
  let pixels = 0;
  for (let i = 0; i < grid.length; i++) if (grid[i] === m.id) pixels++;
  console.log(`  ${m.code} (${m.name}): lat=${m.lat}, lon=${m.lon}, centerId=${grid[py * ATLAS_W + px]} (expected ${m.id}), pixels=${pixels}`);
}
