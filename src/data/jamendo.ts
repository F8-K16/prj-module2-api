import { env } from "../env";
import { prisma } from "../lib/prisma";
import {
  mapJamendoTracks,
  type JamendoShelf,
  type JamendoTrack,
  type MappedJamendo,
  type MappedSong,
} from "./jamendo-map";
import { genreShelfSlug } from "./mood-genres";

const ENDPOINT = "https://api.jamendo.com/v3.0/tracks/";

type SyncResult = { imported: number; skipped: boolean };

function tracksFrom(body: unknown): JamendoTrack[] {
  if (!body || typeof body !== "object") return [];
  const headers = "headers" in body ? body.headers : undefined;
  if (headers && typeof headers === "object" && "code" in headers && headers.code !== 0) {
    const message = "error_message" in headers && typeof headers.error_message === "string"
      ? headers.error_message
      : "Jamendo request failed";
    throw new Error(message);
  }
  const results = "results" in body ? body.results : undefined;
  return Array.isArray(results) ? (results as JamendoTrack[]) : [];
}

type ShelfQuery = { tag: string; offset: number; limit: number; required: boolean; search?: string };

const vietnameseSearches = [
  "tình",
  "người",
  "không",
  "Hoàng",
  "Nguyễn",
  "buồn",
  "anh yêu",
  "em ơi",
  "cuộc sống",
  "ngày mai",
  "nỗi nhớ",
  "quê hương",
  "lòng",
  "phố",
  "mưa",
  "đời",
];

const genreTags = [
  "rap",
  "hiphop",
  "ballad",
  "rock",
  "rnb",
  "electronic",
  "jazz",
  "pop",
  "folk",
  "country",
  "blues",
  "acoustic",
  "metal",
  "latin",
  "reggae",
  "soul",
  "funk",
  "indie",
  "classical",
  "soundtrack",
  "filmscore",
  "singersongwriter",
];

function queriesFor(lang: "en" | "vi"): ShelfQuery[] {
  if (lang === "vi") {
    return vietnameseSearches.map((search, index) => ({
      tag: "",
      offset: 0,
      limit: 50,
      required: index === 0,
      search,
    }));
  }
  const tagged = genreTags.flatMap((tag) => [
    { tag, offset: 0, limit: 200, required: false },
    { tag, offset: 200, limit: 200, required: false },
  ]);
  return [...tagged, { tag: "", offset: 0, limit: 200, required: true }];
}

async function fetchPage(clientId: string, lang: "en" | "vi", query: ShelfQuery): Promise<JamendoTrack[]> {
  const url = new URL(ENDPOINT);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("format", "json");
  url.searchParams.set("vocalinstrumental", "vocal");
  if (query.search) url.searchParams.set("search", query.search);
  else url.searchParams.set("lang", lang);
  url.searchParams.set("include", "lyrics+musicinfo+licenses");
  url.searchParams.set("audioformat", "mp32");
  url.searchParams.set("imagesize", "300");
  url.searchParams.set("boost", "popularity_total");
  url.searchParams.set("durationbetween", "80_420");
  url.searchParams.set("limit", String(query.limit));
  url.searchParams.set("offset", String(query.offset));
  if (query.tag) url.searchParams.set("tags", query.tag);
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "prj-module2-api/1.0" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Jamendo HTTP ${response.status}`);
  return tracksFrom(await response.json());
}

function trackId(track: JamendoTrack): string {
  if (typeof track.id === "string" || typeof track.id === "number") return String(track.id);
  return "";
}

async function fetchShelf(clientId: string, lang: "en" | "vi"): Promise<JamendoTrack[]> {
  const merged: JamendoTrack[] = [];
  const seen = new Set<string>();
  for (const query of queriesFor(lang)) {
    try {
      const page = await fetchPage(clientId, lang, query);
      for (const track of page) {
        const id = trackId(track);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        merged.push(track);
      }
    } catch (error: unknown) {
      if (query.required) throw error;
      const message = error instanceof Error ? error.message : "Jamendo query failed";
      process.stderr.write(`Jamendo ${lang} ${query.tag || "popular"} skipped: ${message}\n`);
    }
  }
  return merged;
}

async function loadCatalog(clientId: string): Promise<MappedJamendo> {
  const [en, vi] = await Promise.all([fetchShelf(clientId, "en"), fetchShelf(clientId, "vi")]);
  return mapJamendoTracks(en, vi);
}

const shelfNote =
  "Bài hát có lời trên Jamendo, giấy phép Creative Commons. Ghi công nghệ sĩ trên từng track. License NC thì không dùng thương mại.";

async function replaceLine(slug: string, songIds: string[], albumIds: string[]) {
  if (songIds.length === 0 && albumIds.length === 0) return;
  const line = await prisma.line.findUnique({ where: { slug }, select: { slug: true } });
  if (!line) return;
  if (songIds.length > 0) {
    await prisma.lineSong.deleteMany({ where: { lineSlug: slug } });
    await prisma.lineSong.createMany({
      data: songIds.map((songId, position) => ({ lineSlug: slug, songId, position })),
    });
  }
  if (albumIds.length > 0) {
    const existing = await prisma.lineAlbum.findMany({
      where: { lineSlug: slug },
      orderBy: { position: "asc" },
    });
    const keep = existing.filter((row) => !albumIds.includes(row.albumId) && !row.albumId.startsWith("jmal-"));
    await prisma.lineAlbum.deleteMany({ where: { lineSlug: slug } });
    await prisma.lineAlbum.createMany({
      data: [
        ...albumIds.map((albumId, position) => ({ lineSlug: slug, albumId, position })),
        ...keep.map((row, index) => ({
          lineSlug: slug,
          albumId: row.albumId,
          position: albumIds.length + index,
        })),
      ],
    });
  }
}

async function replacePlaylist(playlistId: string, songs: MappedSong[]) {
  if (songs.length === 0) return;
  const playlist = await prisma.playlist.findUnique({ where: { id: playlistId }, select: { id: true } });
  if (!playlist) return;
  await prisma.playlistTrack.deleteMany({ where: { playlistId } });
  await prisma.playlistArtist.deleteMany({ where: { playlistId } });
  await prisma.playlistTrack.createMany({
    data: songs.map((song, position) => ({ playlistId, songId: song.id, position })),
  });
  const artistIds = [...new Set(songs.flatMap((song) => song.artistIds))].slice(0, 8);
  await prisma.playlistArtist.createMany({
    data: artistIds.map((artistId, position) => ({ playlistId, artistId, position })),
  });
  await prisma.playlist.update({
    where: { id: playlistId },
    data: { description: shelfNote },
  });
}

function mixHomeIds(catalog: MappedJamendo): string[] {
  const vi = idsFor(catalog, "nhac-viet");
  const en = idsFor(catalog, "au-my");
  const mixed: string[] = [];
  const length = Math.max(vi.length, en.length);
  for (let index = 0; index < length; index += 1) {
    const viId = vi[index];
    const enId = en[index];
    if (viId) mixed.push(viId);
    if (enId) mixed.push(enId);
  }
  return mixed;
}

async function replaceHomeSongs(songIds: string[]) {
  const songs = songIds.slice(0, 24);
  if (songs.length === 0) return;
  await prisma.quickPick.deleteMany({ where: { moodSlug: null, type: "song" } });
  const rest = await prisma.quickPick.findMany({
    where: { moodSlug: null },
    orderBy: { position: "asc" },
  });
  await prisma.quickPick.deleteMany({ where: { moodSlug: null } });
  await prisma.quickPick.createMany({
    data: [
      ...songs.map((refId, position) => ({
        type: "song",
        refId,
        moodSlug: null,
        position: position + 1,
      })),
      ...rest.map((row, index) => ({
        type: row.type,
        refId: row.refId,
        moodSlug: null,
        position: songs.length + index + 1,
      })),
    ],
  });
}

async function prependHomeAlbums(albumIds: string[]) {
  const fresh = albumIds.slice(0, 6);
  if (fresh.length === 0) return;
  const existing = await prisma.homeAlbum.findMany({ orderBy: { position: "asc" } });
  const keep = existing.filter((row) => !fresh.includes(row.albumId) && !row.albumId.startsWith("jmal-"));
  await prisma.homeAlbum.deleteMany();
  await prisma.homeAlbum.createMany({
    data: [
      ...fresh.map((albumId, position) => ({ albumId, position })),
      ...keep.slice(0, 8).map((row, index) => ({ albumId: row.albumId, position: fresh.length + index })),
    ],
  });
}

async function existingIds(ids: string[]): Promise<string[]> {
  const rows = await prisma.song.findMany({ where: { id: { in: ids } }, select: { id: true } });
  const have = new Set(rows.map((row) => row.id));
  return ids.filter((id) => have.has(id));
}

function idsFor(catalog: MappedJamendo, shelf: JamendoShelf): string[] {
  return catalog.songs.filter((song) => song.shelf === shelf && song.languageShelf).map((song) => song.id);
}

async function replaceGenreLines(catalog: MappedJamendo) {
  for (const [genre, lineSlug] of Object.entries(genreShelfSlug)) {
    const songs = catalog.songs.filter((song) => song.genres.includes(genre));
    const line = await prisma.line.findUnique({ where: { slug: lineSlug }, select: { slug: true } });
    if (!line) continue;
    await prisma.lineSong.deleteMany({ where: { lineSlug, songId: { startsWith: "jm-" } } });
    if (songs.length === 0) continue;
    const last = await prisma.lineSong.findFirst({
      where: { lineSlug },
      orderBy: { position: "desc" },
      select: { position: true },
    });
    const start = (last?.position ?? -1) + 1;
    await prisma.lineSong.createMany({
      data: songs.map((song, index) => ({ lineSlug, songId: song.id, position: start + index })),
    });
  }
}

function albumIdsFor(catalog: MappedJamendo, shelf: JamendoShelf): string[] {
  const wanted = new Set(idsFor(catalog, shelf));
  return catalog.albums.filter((album) => album.songIds.some((id) => wanted.has(id))).map((album) => album.id);
}

export async function syncJamendo(): Promise<SyncResult> {
  const clientId = env.jamendoClientId;
  if (!clientId) return { imported: 0, skipped: true };
  const catalog = await loadCatalog(clientId);
  const songIds = catalog.songs.map((song) => song.id);

  await prisma.$transaction(async (tx) => {
    await tx.songLyric.deleteMany({ where: { songId: { startsWith: "jm-" } } });
    await tx.songArtist.deleteMany({ where: { songId: { startsWith: "jm-" } } });
    await tx.albumTrack.deleteMany({ where: { songId: { startsWith: "jm-" } } });
    await tx.playlistTrack.deleteMany({ where: { songId: { startsWith: "jm-" } } });
    await tx.lineSong.deleteMany({ where: { songId: { startsWith: "jm-" } } });
    await tx.song.deleteMany({ where: { id: { startsWith: "jm-" } } });
    await tx.albumTrack.deleteMany({ where: { albumId: { startsWith: "jmal-" } } });
    await tx.albumArtist.deleteMany({ where: { albumId: { startsWith: "jmal-" } } });
    await tx.lineAlbum.deleteMany({ where: { albumId: { startsWith: "jmal-" } } });
    await tx.homeAlbum.deleteMany({ where: { albumId: { startsWith: "jmal-" } } });
    await tx.album.deleteMany({ where: { id: { startsWith: "jmal-" } } });
    await tx.artist.deleteMany({ where: { id: { startsWith: "jma-" } } });

    if (catalog.artists.length === 0) return;

    await tx.artist.createMany({ data: catalog.artists });
    await tx.song.createMany({
      data: catalog.songs.map((song) => ({
        id: song.id,
        title: song.title,
        audioUrl: song.audio,
        thumb: song.thumb,
        duration: song.duration,
        popularity: song.popularity,
      })),
    });
    await tx.songArtist.createMany({
      data: catalog.songs.flatMap((song) => {
        const artistId = song.artistIds[0];
        return artistId ? [{ songId: song.id, artistId, position: 0 }] : [];
      }),
    });
    await tx.songLyric.createMany({
      data: catalog.songs.flatMap((song) =>
        song.lyrics.map((line, position) => ({
          songId: song.id,
          position,
          atSec: line.t,
          text: line.text,
        })),
      ),
    });
    await tx.album.createMany({
      data: catalog.albums.map((album) => ({
        id: album.id,
        title: album.title,
        albumType: album.albumType,
        thumb: album.thumb,
        releaseDate: new Date(`${album.releaseDate}T00:00:00.000Z`),
        popularity: album.popularity,
        explore: true,
        newRelease: false,
      })),
    });
    await tx.albumArtist.createMany({
      data: catalog.albums.flatMap((album) =>
        album.artistIds.map((artistId, position) => ({ albumId: album.id, artistId, position })),
      ),
    });
    await tx.albumTrack.createMany({
      data: catalog.albums.flatMap((album) =>
        album.songIds.map((songId, position) => ({ albumId: album.id, songId, position })),
      ),
    });
  }, { timeout: 240_000 });

  const viSongs = catalog.songs.filter((song) => song.shelf === "nhac-viet" && song.languageShelf);
  const enSongs = catalog.songs.filter((song) => song.shelf === "au-my" && song.languageShelf);
  const curatedVietnamese = await existingIds([
    "s48",
    "s49",
    "s50",
    "s51",
    "s52",
    "s53",
    "s54",
    "s55",
    "s56",
  ]);
  await replaceLine("au-my", idsFor(catalog, "au-my"), albumIdsFor(catalog, "au-my"));
  await replaceLine(
    "nhac-viet",
    [...curatedVietnamese, ...idsFor(catalog, "nhac-viet")],
    albumIdsFor(catalog, "nhac-viet"),
  );
  await replacePlaylist("us-uk", enSongs);
  await replacePlaylist("nhac-viet", viSongs);
  await replaceGenreLines(catalog);
  await replaceHomeSongs(mixHomeIds(catalog));
  await prependHomeAlbums(catalog.albums.map((album) => album.id));

  return { imported: songIds.length, skipped: false };
}
