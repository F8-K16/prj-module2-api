import { decodeBasicEntities } from "./catalog-text";
import { genresFromTags, shelfGenres, tagsFromMusicinfo, unsuitableTitle, withBalladVartag } from "./mood-genres";

export type JamendoShelf = "nhac-viet" | "au-my";

export type JamendoLyric = { t: number; text: string };

export type JamendoTrack = {
  id?: unknown;
  name?: unknown;
  duration?: unknown;
  artist_id?: unknown;
  artist_name?: unknown;
  album_id?: unknown;
  album_name?: unknown;
  album_image?: unknown;
  license_ccurl?: unknown;
  releasedate?: unknown;
  image?: unknown;
  audio?: unknown;
  position?: unknown;
  lyrics?: unknown;
  musicinfo?: { vocalinstrumental?: unknown; lang?: unknown; tags?: unknown };
};

export type MappedSong = {
  id: string;
  title: string;
  artistName: string;
  artistIds: string[];
  duration: number;
  popularity: number;
  thumb: string;
  audio: string;
  shelf: JamendoShelf;
  albumId: string;
  albumTitle: string;
  releaseDate: string;
  trackPosition: number;
  lyrics: JamendoLyric[];
  genres: string[];
  languageShelf: boolean;
};

export type MappedJamendo = {
  artists: { id: string; name: string }[];
  albums: {
    id: string;
    title: string;
    albumType: string;
    artistIds: string[];
    songIds: string[];
    releaseDate: string;
    popularity: number;
    thumb: string;
  }[];
  songs: MappedSong[];
};

const PER_SHELF = 120;
const PER_ARTIST = 5;
const PER_GENRE = 72;

const vietnameseScript =
  /[ăơưđảạẫậắặẹệỉịỏọộợủụựỳỵếềểễốồổỗớờởỡứừửữ]/i;

function text(value: unknown): string {
  const raw = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  return decodeBasicEntities(raw);
}

function lyricsBody(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "lyrics" in value) {
    const nested = (value as { lyrics?: unknown }).lyrics;
    return typeof nested === "string" ? nested : "";
  }
  return "";
}

export function splitLyricText(raw: string): string[] {
  const cleaned = raw.replace(/<[^>]+>/g, "").trim();
  let parts = cleaned
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const only = parts[0];
  if (parts.length === 1 && only && only.length > 140) {
    parts = only
      .split(/(?<=[.!?])\s+/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
  }
  return parts.slice(0, 80);
}

/** Jamendo lyrics are plain text, so cues are spread across the track. */
export function lyricCues(raw: string, duration: number): JamendoLyric[] {
  const lines = splitLyricText(raw);
  if (lines.length === 0 || duration <= 0) return [];
  const start = Math.min(6, duration * 0.04);
  const span = Math.max(duration - start - 3, lines.length);
  const step = span / lines.length;
  return lines.map((line, index) => ({
    t: Math.round((start + index * step) * 10) / 10,
    text: line,
  }));
}

function httpsUrl(value: unknown): string {
  const url = text(value);
  return url.startsWith("https://") ? url : "";
}

function releaseDate(value: unknown): string {
  const raw = text(value);
  return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : "2010-01-01";
}

function usable(track: JamendoTrack, lang: "en" | "vi"): MappedSong | null {
  const id = text(track.id);
  const title = text(track.name).slice(0, 140);
  const artistName = text(track.artist_name).slice(0, 80);
  const artistId = text(track.artist_id);
  const audio = httpsUrl(track.audio);
  const thumb = httpsUrl(track.image) || httpsUrl(track.album_image);
  const license = text(track.license_ccurl);
  const duration = typeof track.duration === "number" ? Math.round(track.duration) : Number(track.duration);
  const vocal = text(track.musicinfo?.vocalinstrumental);
  const infoLang = text(track.musicinfo?.lang).toLowerCase();
  if (!id || !title || !artistName || !artistId || !audio || !thumb) return null;
  if (!license.includes("creativecommons.org")) return null;
  if (!Number.isFinite(duration) || duration < 75 || duration > 480) return null;
  if (vocal && vocal !== "vocal") return null;
  const vietnamese = vietnameseScript.test(`${title} ${artistName}`) || infoLang === "vi";
  if (lang === "vi") {
    if (!vietnamese) return null;
  } else if (infoLang && infoLang !== lang) {
    return null;
  }
  if (unsuitableTitle(title) || /wife from vietnam/i.test(title)) return null;
  const lyrics = lyricCues(lyricsBody(track.lyrics), duration);
  if (lyrics.length === 0 && lang !== "vi") return null;
  const albumRaw = text(track.album_id);
  const albumId = albumRaw && albumRaw !== "0" ? `jmal-${albumRaw}` : `jmal-single-${id}`;
  const position = typeof track.position === "number" ? track.position : Number(track.position);
  return {
    id: `jm-${id}`,
    title,
    artistName,
    artistIds: [`jma-${artistId}`],
    duration,
    popularity: 0,
    thumb,
    audio,
    shelf: lang === "vi" ? "nhac-viet" : "au-my",
    albumId,
    albumTitle: text(track.album_name).slice(0, 140) || title,
    releaseDate: releaseDate(track.releasedate),
    trackPosition: Number.isFinite(position) ? position : 1,
    lyrics,
    genres: shelfGenres(withBalladVartag(genresFromTags(tagsFromMusicinfo(track.musicinfo)), track.musicinfo)),
    languageShelf: false,
  };
}

function markLanguageShelf(songs: MappedSong[], shelf: JamendoShelf) {
  const buckets = new Map<string, MappedSong[]>();
  for (const song of songs) {
    if (song.shelf !== shelf) continue;
    const key = song.genres[0] ?? "other";
    const queue = buckets.get(key) ?? [];
    queue.push(song);
    buckets.set(key, queue);
  }
  const queues = [...buckets.values()];
  let count = 0;
  let progressed = true;
  while (count < PER_SHELF && progressed) {
    progressed = false;
    for (const queue of queues) {
      const song = queue.shift();
      if (!song) continue;
      song.languageShelf = true;
      count += 1;
      progressed = true;
      if (count >= PER_SHELF) break;
    }
  }
}

export function mapJamendoTracks(en: JamendoTrack[], vi: JamendoTrack[]): MappedJamendo {
  const picked: MappedSong[] = [];
  const perArtist = new Map<string, number>();
  const seen = new Set<string>();
  const genreCount = new Map<string, number>();
  const otherCount = new Map<string, number>();
  const take = (tracks: JamendoTrack[], lang: "en" | "vi", shelf: JamendoShelf) => {
    for (const raw of tracks) {
      const song = usable(raw, lang);
      if (!song || seen.has(song.id)) continue;
      const artistId = song.artistIds[0];
      if (!artistId) continue;
      const used = perArtist.get(artistId) ?? 0;
      if (used >= PER_ARTIST) continue;
      const openGenres = song.genres.filter((genre) => (genreCount.get(`${shelf}:${genre}`) ?? 0) < PER_GENRE);
      const otherRoom = song.genres.length === 0 && (otherCount.get(shelf) ?? 0) < PER_SHELF;
      if (openGenres.length === 0 && !otherRoom) continue;
      for (const genre of openGenres) {
        const key = `${shelf}:${genre}`;
        genreCount.set(key, (genreCount.get(key) ?? 0) + 1);
      }
      if (song.genres.length === 0) otherCount.set(shelf, (otherCount.get(shelf) ?? 0) + 1);
      perArtist.set(artistId, used + 1);
      seen.add(song.id);
      song.popularity = 24000 - picked.length * 80;
      song.shelf = shelf;
      song.genres = openGenres;
      picked.push(song);
    }
  };
  take(en, "en", "au-my");
  take(vi, "vi", "nhac-viet");
  markLanguageShelf(picked, "au-my");
  markLanguageShelf(picked, "nhac-viet");

  const artists = new Map<string, string>();
  for (const song of picked) {
    const artistId = song.artistIds[0];
    if (artistId) artists.set(artistId, song.artistName);
  }

  const albums = new Map<string, MappedJamendo["albums"][number]>();
  const ordered = [...picked].sort((a, b) => a.trackPosition - b.trackPosition);
  for (const song of ordered) {
    const album = albums.get(song.albumId) ?? {
      id: song.albumId,
      title: song.albumTitle,
      albumType: "Album",
      artistIds: [],
      songIds: [],
      releaseDate: song.releaseDate,
      popularity: song.popularity,
      thumb: song.thumb,
    };
    const artistId = song.artistIds[0];
    if (artistId && !album.artistIds.includes(artistId)) album.artistIds.push(artistId);
    album.songIds.push(song.id);
    album.albumType = album.songIds.length > 1 ? "Album" : "Single";
    albums.set(song.albumId, album);
  }

  return {
    artists: [...artists.entries()].map(([id, name]) => ({ id, name })),
    albums: [...albums.values()],
    songs: picked,
  };
}
