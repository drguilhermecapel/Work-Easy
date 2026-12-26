import { editDistance, foldText } from '../catalog/lexicalSearch';

// People know their bairro by its popular name, and the city works with its 96 official districts (the other cities of
// the region are one place each): "Vila Madalena"
// is in Pinheiros. This search answers with the official district and keeps the name the person knows, so the
// screen can show both. Used by "Onde?" in the request and in the registration (components/address/DistrictField.tsx).

export interface DistrictLike {
  name: string;
  slug: string;
}

interface DistrictHit<T extends DistrictLike> {
  district: T;
  /** The popular name that answered the text, when it is not the official one. */
  known?: string;
  /** The text is this name, whole: the screen may choose it without a tap. */
  exact: boolean;
}

/**
 * Popular names by official district. The pairs come from the map index the app already ships (public/maps,
 * OpenStreetMap) where it has the name, and from the common use of the name elsewhere, so a pair may still be wrong:
 * the screens show both names. A bairro that spans districts appears in each of them.
 */
export const POPULAR_NAMES: Record<string, readonly string[]> = {
  'agua-rasa': ['Quarta Parada'],
  'alto-de-pinheiros': ['Boaçava', 'Praça Panamericana'],
  'barra-funda': ['Água Branca'],
  barueri: ['Alphaville', 'Tamboré'],
  belem: ['Belenzinho', 'Quarta Parada'],
  'bela-vista': ['Bixiga', 'Avenida Paulista'],
  'bom-retiro': ['Luz'],
  butanta: ['Caxingui', 'Cidade Universitária', 'Jardim Bonfiglioli'],
  'campo-belo': ['Brooklin'],
  'campo-grande': ['Jurubatuba'],
  cangaiba: ['Engenheiro Goulart'],
  'casa-verde': ['Imirim', 'Parque Peruche'],
  'cidade-ademar': ['Americanópolis', 'Jardim Miriam'],
  'cidade-dutra': ['Interlagos'],
  consolacao: ['Higienópolis', 'Pacaembu', 'Cerqueira César', 'Vila Buarque'],
  cotia: ['Granja Viana', 'Caucaia do Alto'],
  cursino: ['Bosque da Saúde', 'Jardim da Saúde', 'Vila Gumercindo'],
  'ermelino-matarazzo': ['USP Leste'],
  'freguesia-do-o': ['Itaberaba'],
  grajau: ['Cocaia', 'Varginha'],
  guarulhos: ['Cumbica'],
  ipiranga: ['Alto do Ipiranga', 'Museu do Ipiranga'],
  'itaim-bibi': ['Vila Olímpia', 'Brooklin', 'Berrini', 'Faria Lima'],
  jabaquara: ['Conceição', 'Vila Guarani', 'Vila Mascote', 'Vila Santa Catarina', 'Cidade Vargas', 'Americanópolis', 'São Judas'],
  jacana: ['Parque Edu Chaves'],
  jaragua: ['Taipas'],
  'jardim-angela': ["M'Boi Mirim", 'Piraporinha'],
  'jardim-paulista': ['Jardins', 'Jardim América', 'Cerqueira César', 'Avenida Paulista'],
  'jardim-sao-luis': ["M'Boi Mirim", 'Parque Santo Antônio'],
  lapa: ['Alto da Lapa', 'Vila Romana', 'Vila Ipojuca'],
  liberdade: ['Aclimação', 'Glicério'],
  mandaqui: ['Lauzane Paulista', 'Horto Florestal'],
  'mogi-das-cruzes': ['Braz Cubas'],
  moema: ['Vila Nova Conceição', 'Indianópolis', 'Ibirapuera'],
  morumbi: ['Cidade Jardim', 'Real Parque'],
  penha: ['Vila Esperança', 'Vila Ré', 'Cidade Patriarca'],
  perdizes: ['Pompeia', 'Sumaré', 'Pacaembu'],
  pinheiros: ['Vila Madalena', 'Jardim Europa', 'Jardim Paulistano', 'Jardins', 'Faria Lima'],
  republica: ['Centro', 'Santa Ifigênia', 'Arouche', 'Vila Buarque'],
  sacoma: ['Heliópolis', 'São João Clímaco'],
  'santa-cecilia': ['Campos Elíseos'],
  'santana-de-parnaiba': ['Alphaville', 'Tamboré'],
  santana: ['Carandiru', 'Jardim São Paulo', 'Santa Teresinha', 'Água Fria', 'Imirim'],
  'santo-amaro': ['Chácara Santo Antônio', 'Granja Julieta', 'Alto da Boa Vista', 'Largo Treze', 'Brooklin'],
  'sao-bernardo-do-campo': ['Rudge Ramos', 'Riacho Grande'],
  'sao-lucas': ['Vila Ema'],
  sapopemba: ['Fazenda da Juta'],
  saude: ['Mirandópolis', 'Planalto Paulista', 'Praça da Árvore', 'São Judas', 'Bosque da Saúde', 'Vila Gumercindo'],
  se: ['Centro', 'Glicério', '25 de Março'],
  socorro: ['Capela do Socorro', 'Interlagos', 'Veleiros'],
  tatuape: ['Anália Franco'],
  tremembe: ['Horto Florestal'],
  tucuruvi: ['Parada Inglesa', 'Vila Mazzei', 'Água Fria'],
  'vila-andrade': ['Paraisópolis', 'Panamby', 'Vila das Belezas'],
  'vila-formosa': ['Anália Franco'],
  'vila-leopoldina': ['Vila Hamburguesa', 'Ceagesp'],
  'vila-mariana': ['Paraíso', 'Vila Clementino', 'Ana Rosa', 'Chácara Klabin'],
  'vila-matilde': ['Cidade Patriarca'],
  'vila-medeiros': ['Vila Sabrina', 'Jardim Brasil'],
  'vila-prudente': ['Vila Zelina', 'Vila Alpina', 'Vila Ema'],
};

const SHORT = new Map([
  ['vl', 'vila'], ['v', 'vila'], ['jd', 'jardim'], ['jdm', 'jardim'], ['jard', 'jardim'], ['pq', 'parque'], ['pque', 'parque'],
  ['prq', 'parque'], ['sta', 'santa'], ['sto', 'santo'], ['s', 'sao'], ['cid', 'cidade'], ['ch', 'chacara'], ['av', 'avenida'],
]);

/**
 * Folded words, with the usual abbreviations written out: "vl. Olímpia", "jd angela", "sta" on the way to "sta cecília".
 * One or two letters begin too many names to be read as one before another word follows.
 */
const keyOf = (text: string): string => {
  // "itakera", "parke": the k of who writes by ear
  const words = foldText(text).replace(/k(?=[ei])/g, 'qu').replace(/k/g, 'c').split(' ');
  return words.map((word, index) => (index < words.length - 1 || word.length > 2 ? SHORT.get(word) ?? word : word)).join(' ');
};

/** 0 whole name, 1 its beginning, 2 one of its words, 3 the name inside a longer text ("vila mariana zona sul"). */
const rankOf = (typed: string, name: string): number | null => {
  if (name === typed) return 0;
  if (name.startsWith(typed)) return 1;
  if (` ${name}`.includes(` ${typed}`)) return 2;
  if (name.length > 3 && ` ${typed} `.includes(` ${name} `)) return 3;
  return null;
};

/** A typed word is close to a word of the name: its beginning, or one wrong letter (two in a long word). */
const near = (typed: string, word: string): boolean => {
  if (word.startsWith(typed)) return true;
  if (typed.length < 4) return false;
  // Four letters, one of them wrong, begin too many names ("Mauá" is not Matarazzo): only a whole word counts
  if (typed.length < 5 && word.length > typed.length + 1) return false;
  const budget = typed.length < 8 ? 1 : 2;
  return [-1, 0, 1].some(extra => editDistance(typed, word.slice(0, typed.length + extra), budget) <= budget);
};

/** Every word typed is close to a word of the name: 4 when the name begins with it, 5 when it comes later. */
const similarRank = (typed: string, name: string): number | null => {
  const words = name.split(' ');
  const parts = typed.split(' ');
  if (!parts.every(part => words.some(word => near(part, word)))) return null;
  return near(parts[0], words[0]) ? 4 : 5;
};

/** The whole city, which is no answer to "which bairro?": without this it would become "Jardim São Paulo". */
const CITY = /^(cidade de |municipio de )?(sao paulo|sp)( sp| capital)?$/;

/** The districts a text may mean, best first, each one once. Typing mistakes count only when nothing else answers. */
export const searchDistricts = <T extends DistrictLike>(text: string, districts: readonly T[], limit = 6): DistrictHit<T>[] => {
  const typed = keyOf(text);
  if (!typed || CITY.test(typed)) return [];
  const names = districts.flatMap(district => [
    { district, known: undefined as string | undefined, name: keyOf(district.name) },
    ...(POPULAR_NAMES[district.slug] ?? []).map(known => ({ district, known: known as string | undefined, name: keyOf(known) })),
  ]);
  const ranked = (rank: (name: string) => number | null) =>
    names
      .map(entry => ({ ...entry, rank: rank(entry.name) }))
      .filter((entry): entry is typeof entry & { rank: number } => entry.rank !== null)
      .sort((a, b) => a.rank - b.rank || Number(a.known !== undefined) - Number(b.known !== undefined));
  const found = ranked(name => rankOf(typed, name));
  const hits = found.length > 0 ? found : ranked(name => similarRank(typed, name));
  const seen = new Set<T>();
  return hits
    .filter(({ district }) => !seen.has(district) && seen.add(district))
    .slice(0, limit)
    .map(({ district, known, rank }) => ({ district, known, exact: rank === 0 }));
};

/** The one district the text names, whole. None when two answer to the same popular name ("Centro"). */
export const namedDistrict = <T extends DistrictLike>(text: string, districts: readonly T[]): DistrictHit<T> | null => {
  const exact = searchDistricts(text, districts).filter(hit => hit.exact);
  return exact.length === 1 ? exact[0] : null;
};

/** "Vila Madalena (Pinheiros)", or the official name alone. */
export const districtLabel = (name: string, known?: string): string => (known ? `${known} (${name})` : name);
