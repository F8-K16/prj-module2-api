export const blockedTitle = /\b(?:porn\w*|xxx|erotic|nsfw|hentai|fuck\w*)\b|sex in the villa/i;
const remixTitle = /remix/i;

/** Titles that stay out of shelves: explicit wording, or a remix rather than the song. */
export function unsuitableTitle(value: string): boolean {
  return blockedTitle.test(value) || remixTitle.test(value);
}

/**
 * Whole-word rules, specific genres first.
 * "trap" is not rap, "popular" is not pop, "ROCKSTAR" is not rock.
 */
const titleRules: { genre: string; pattern: RegExp }[] = [
  { genre: "soundtrack", pattern: /\b(soundtrack|cinematic)\b/i },
  { genre: "rap", pattern: /\brap(?:per)?\b/i },
  { genre: "hiphop", pattern: /\bhip[-\s]?hop\b|\bboom[-\s]?bap\b/i },
  { genre: "ballad", pattern: /\bballad\b/i },
  { genre: "rnb", pattern: /\br\s*&\s*b\b|\brnb\b/i },
  { genre: "metal", pattern: /\b(metal|metalcore)\b/i },
  { genre: "reggae", pattern: /\breggae\b/i },
  { genre: "latin", pattern: /\blatin\b/i },
  { genre: "funk", pattern: /\bfunk\b/i },
  { genre: "rock", pattern: /\b(rock|punk|grunge)\b/i },
  { genre: "electronic", pattern: /\b(electronic|techno|trance|edm|dubstep|dnb)\b/i },
  { genre: "jazz", pattern: /\b(jazz|bossa)\b/i },
  { genre: "blues", pattern: /\bblues\b/i },
  { genre: "country", pattern: /\bcountry\b/i },
  { genre: "folk", pattern: /\b(folk|acoustic|singer-songwriter)\b/i },
  { genre: "classical", pattern: /\b(classical|orchestra)\b/i },
  { genre: "ambient", pattern: /\b(ambient|chillout|drone)\b/i },
  { genre: "pop", pattern: /\bpop\b/i },
];

/** Jamendo genre tags. Exact tokens only, after normalization. */
const tagGenre: Record<string, string> = {
  rap: "rap",
  trap: "rap",
  hiphop: "hiphop",
  ballad: "ballad",
  rnb: "rnb",
  randb: "rnb",
  rock: "rock",
  metal: "metal",
  metalcore: "metal",
  hardcore: "metal",
  punk: "rock",
  grunge: "rock",
  poprock: "rock",
  alternativerock: "rock",
  electronic: "electronic",
  techno: "electronic",
  house: "electronic",
  trance: "electronic",
  edm: "electronic",
  dubstep: "electronic",
  dnb: "electronic",
  drumandbass: "electronic",
  jazz: "jazz",
  pop: "pop",
  folk: "folk",
  acoustic: "folk",
  classical: "classical",
  ambient: "ambient",
  soundtrack: "soundtrack",
  cinematic: "soundtrack",
  filmscore: "soundtrack",
  country: "country",
  blues: "blues",
  singersongwriter: "folk",
  indie: "indie",
  indierock: "indie",
  indiepop: "indie",
  latin: "latin",
  reggaeton: "latin",
  salsa: "latin",
  bachata: "latin",
  cumbia: "latin",
  reggae: "reggae",
  dancehall: "reggae",
  ska: "reggae",
  soul: "soul",
  funk: "funk",
  disco: "electronic",
};

/** Classifier genre -> line slug. Rap stays off the hip-hop line. */
export const genreShelfSlug: Record<string, string> = {
  rap: "rap",
  ballad: "ballad",
  hiphop: "hiphop",
  rock: "rock",
  rnb: "rnb",
  pop: "pop",
  electronic: "electronic",
  jazz: "jazz",
  folk: "acoustic",
  country: "country",
  blues: "blues",
  metal: "metal",
  latin: "latin",
  reggae: "reggae",
  soul: "soul",
  funk: "funk",
  indie: "indie",
  classical: "classical",
  soundtrack: "soundtrack",
};

/**
 * One genre per video, chosen from the song itself.
 * Titles like ROCKSTAR or Little Trap Lake are not used.
 */
export const videosByGenre: Record<string, readonly string[]> = {
  rap: ["v45", "v3", "v8", "v38", "v44", "v37", "v4", "v6", "v55", "us30", "us13"],
  ballad: ["v58", "v59", "v27", "v28", "v17", "v43", "v46", "v36", "v40", "v39", "v22", "v31", "us9", "us20", "us8", "us33", "us34", "kp23"],
  rock: ["us31", "us32", "us10", "us11", "us6", "v34", "us71"],
  rnb: ["us16", "us17", "kp32"],
  country: ["us23", "us58", "us59"],
  pop: ["v1", "v2", "v7", "v15", "v16", "v32", "v41", "us1", "us4", "us5", "us7", "us12", "kp1", "kp3", "kp5", "kp7"],
  hiphop: ["us38", "us39", "us40"],
  electronic: ["us35", "us36", "us37"],
  jazz: ["us41"],
  blues: ["us50", "us51"],
  acoustic: ["us52", "us53", "us54"],
  piano: ["us55", "us56", "us57"],
  metal: ["us42", "us43"],
  latin: ["us60", "us61", "us62"],
  reggae: ["us63", "us64", "us65"],
  soul: ["us66", "us67", "us68"],
  funk: ["us46", "us47", "us48", "us49"],
  indie: ["us44", "us45"],
  classical: ["us69"],
  soundtrack: ["us70"],
};

export function videoIdsForGenre(slug: string): string[] {
  return [...(videosByGenre[slug] ?? [])];
}

export const moodGenres: Record<string, readonly string[]> = {
  chill: ["ambient", "folk"],
  party: ["electronic", "rock", "latin", "reggae", "funk"],
  workout: ["rock", "hiphop", "rap", "metal"],
  focus: ["classical", "ambient"],
  love: ["pop", "folk", "ballad", "rnb", "soul"],
  jazz: ["jazz"],
  ambient: ["ambient"],
  acoustic: ["folk", "classical"],
};

export function classifyTitle(value: string): string {
  if (blockedTitle.test(value)) return "skip";
  for (const rule of titleRules) {
    if (rule.pattern.test(value)) return rule.genre;
  }
  return "other";
}

export function normalizeMusicTag(tag: string): string {
  return tag.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "");
}

export function genresFromTags(tags: readonly string[]): string[] {
  const found: string[] = [];
  for (const tag of tags) {
    const genre = tagGenre[normalizeMusicTag(tag)];
    if (genre && !found.includes(genre)) found.push(genre);
  }
  return found;
}

function vartagsFromMusicinfo(musicinfo: unknown): string[] {
  if (!musicinfo || typeof musicinfo !== "object" || !("tags" in musicinfo)) return [];
  const tags = (musicinfo as { tags?: unknown }).tags;
  if (!tags || typeof tags !== "object") return [];
  const list = (tags as { vartags?: unknown }).vartags;
  if (!Array.isArray(list)) return [];
  return list.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

/** Ballad is a Jamendo vartag, not a genre tag. Acoustic vartags stay ignored. */
export function withBalladVartag(genres: readonly string[], musicinfo: unknown): string[] {
  const next = [...genres];
  const marked = vartagsFromMusicinfo(musicinfo).some((tag) => normalizeMusicTag(tag) === "ballad");
  if (marked && !next.includes("ballad")) next.push("ballad");
  return next;
}

/** Rap tracks stay on the rap shelf. A combined rap/hip-hop tag does not copy them onto hip-hop. */
export function shelfGenres(genres: readonly string[]): string[] {
  if (!genres.includes("rap")) return [...genres];
  return genres.filter((genre) => genre !== "hiphop");
}

export function tagsFromMusicinfo(musicinfo: unknown): string[] {
  if (!musicinfo || typeof musicinfo !== "object" || !("tags" in musicinfo)) return [];
  const tags = musicinfo.tags;
  if (!tags || typeof tags !== "object") return [];
  const list = (tags as Record<string, unknown>).genres;
  if (!Array.isArray(list)) return [];
  return list.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}
