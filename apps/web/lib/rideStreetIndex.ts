import { gunzipSync } from 'fflate';

// A single versioned, same-origin download. The URL never contains text or location.
const INDEX = '/maps/sp-20261218.json.gz';
type Reference = { lat: number; lng: number };
type LocalPlace = Reference & { label: string; context: string; approximate: true };
// Names are normalized at build time. Only public landmarks can have an address.
type Row = [label: string, district: number, y: number, x: number, name: string, aliases?: string[], address?: string];
type Index = { districts: string[]; places: Row[] };

function normalize(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/^av(?:da)?\b/, 'avenida').replace(/^r\b/, 'rua')
    .replace(/^pca\b/, 'praca').replace(/^rod\b/, 'rodovia')
    .replace(/^al\b/, 'alameda').replace(/^aerop\b/, 'aeroporto');
}

async function loadIndex(): Promise<Index> {
  const controller = new AbortController();
  // The city index is a shared download, not a single online lookup. Abort
  // only when the connection stalls, never while chunks are still arriving.
  const deadline = () => setTimeout(() => controller.abort(), 60000);
  let timeout = deadline();
  try {
    const response = await fetch(INDEX, { credentials: 'omit', signal: controller.signal });
    if (!response.ok) throw new Error('Índice de ruas indisponível');
    const reader = response.body?.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        clearTimeout(timeout);
        timeout = deadline();
        chunks.push(value);
      }
    }
    const bytes = new Uint8Array(await (reader ? new Blob(chunks) : response).arrayBuffer());
    // Some hosts automatically decode gzip. Handle both forms, including older WebViews.
    const raw = bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes;
    const data: Index = JSON.parse(new TextDecoder().decode(raw));
    if (!Array.isArray(data.districts) || !Array.isArray(data.places)) throw new Error('Índice de ruas inválido');
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

let pending: Promise<Index> | undefined;
function index() {
  pending ??= loadIndex().catch(error => { pending = undefined; throw error; });
  return pending;
}

const roadType = /^(rua|avenida|alameda|praca|rodovia|travessa|estrada)$/;
const withoutCity = (value: string) => {
  const short = value.replace(/ (?:sao paulo(?: sp)?|sp)(?: brasil)?$/, '');
  return roadType.test(short) ? value : short;
};

/** How far the point of a street may be and still help a driver to find somebody. */
const NEAR_M = 250;
const streetName = /^(rua|avenida|alameda|praca|rodovia|travessa|estrada|viela|passagem|largo|viaduto) /;

/** The street of the index nearest to a point, or null. Nothing leaves the device (O35). */
export async function nearestStreet({ lat, lng }: Reference): Promise<{ label: string; district: string } | null> {
  const { districts, places } = await index();
  let best: Row | undefined;
  let least = NEAR_M ** 2;
  for (const row of places) {
    const north = (row[2] / 1e5 - lat) * 111_195;
    // Most rows are far away: the second sum only for the ones in the same strip
    if (Math.abs(north) > NEAR_M || !streetName.test(row[4])) continue;
    const east = (row[3] / 1e5 - lng) * 111_195 * Math.cos(lat * Math.PI / 180);
    const distance = north ** 2 + east ** 2;
    if (distance < least) [best, least] = [row, distance];
  }
  return best ? { label: best[0], district: districts[best[1]] } : null;
}

/** Representative points only. A missing house number is never inferred. */
export async function searchLocalStreets(query: string, near?: Reference | null): Promise<LocalPlace[]> {
  if (query.trim().length < 3) return [];
  const full = withoutCity(normalize(query));
  if (full.length < 3 || roadType.test(full)) return [];
  const { districts, places } = await index();
  const area = districts.findIndex(d => full.endsWith(' ' + normalize(d)));
  const bare = area < 0 ? full : full.slice(0, -1 - normalize(districts[area]).length);
  // A district may also be part of the street name (e.g. Rua da Consolação).
  const qualified = area >= 0 && !roadType.test(bare) && !/ (?:da|de|do|das|dos)$/.test(bare);
  const text = qualified ? bare : full;
  const street = text.replace(/ (?:n(?:o|umero)? )?\d+[a-z]?$/, '');
  const matches: { row: Row; rank: number; distance: number }[] = [];
  for (const row of places) {
    const [, district, y, x, name, aliases, address] = row;
    let rank: number;
    if (name === full) rank = 0;
    else if (qualified && area !== district) continue;
    else if (name === text || (address && normalize(address) === text)) rank = 1;
    else if (aliases?.includes(text)) rank = 2;
    else if (name === street) rank = 3;
    else if (roadType.test(street)) continue;
    else if (name.startsWith(street)) rank = 5;
    else if (name.endsWith(' ' + street)) rank = 4;
    else if (name.includes(' ' + street) || aliases?.some(a => a.startsWith(street))) rank = 6;
    else continue;
    const distance = near ? (y / 1e5 - near.lat) ** 2 + ((x / 1e5 - near.lng) * 0.92) ** 2 : 0;
    matches.push({ row, rank, distance });
  }
  matches.sort((a, b) => a.rank - b.rank || a.distance - b.distance || a.row[4].length - b.row[4].length);
  const results: LocalPlace[] = [];
  for (const { row: [label, district, y, x, , , address] } of matches) {
    const lat = y / 1e5;
    const lng = x / 1e5;
    if (results.some(p => p.label === label && Math.abs(p.lat - lat) < 0.002 && Math.abs(p.lng - lng) < 0.002)) continue;
    const context = [address, districts[district], 'São Paulo · SP'].filter(Boolean).join(', ');
    results.push({ label, context, lat, lng, approximate: true });
    if (results.length === 5) break;
  }
  return results;
}
