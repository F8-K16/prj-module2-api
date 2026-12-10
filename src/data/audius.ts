import { prisma } from "../lib/prisma";
import { mapAudiusTracks, type AudiusTrack, type MappedAudiusSong } from "./audius-map";

const ENDPOINT = "https://api.audius.co/v1/tracks/trending";

const genres = ["Pop", "Hip-Hop/Rap", "Rock", "R&B/Soul", "Electronic", "Jazz", "Country", "Latin"];

type SyncResult = { imported: number };

function tracksFrom(body: unknown): AudiusTrack[] {
  if (!body || typeof body !== "object" || !("data" in body)) return [];
  return Array.isArray(body.data) ? (body.data as AudiusTrack[]) : [];
}

async function fetchGenre(genre: string): Promise<AudiusTrack[]> {
  const url = new URL(ENDPOINT);
  url.searchParams.set("app_name", "prj-module2");
  url.searchParams.set("genre", genre);
  url.searchParams.set("time", "month");
  url.searchParams.set("limit", "50");
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "prj-module2-api/1.0" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Audius HTTP ${response.status}`);
  return tracksFrom(await response.json());
}

async function appendLine(slug: string, songIds: string[]) {
  if (songIds.length === 0) return;
  const line = await prisma.line.findUnique({ where: { slug }, select: { slug: true } });
  if (!line) return;
  await prisma.lineSong.deleteMany({ where: { lineSlug: slug, songId: { startsWith: "ad-" } } });
  const last = await prisma.lineSong.findFirst({
    where: { lineSlug: slug },
    orderBy: { position: "desc" },
    select: { position: true },
  });
  let position = last?.position ?? -1;
  await prisma.lineSong.createMany({
    data: songIds.map((songId) => ({ lineSlug: slug, songId, position: (position += 1) })),
  });
}

async function appendPlaylist(playlistId: string, songIds: string[]) {
  if (songIds.length === 0) return;
  const playlist = await prisma.playlist.findUnique({ where: { id: playlistId }, select: { id: true } });
  if (!playlist) return;
  await prisma.playlistTrack.deleteMany({ where: { playlistId, songId: { startsWith: "ad-" } } });
  const last = await prisma.playlistTrack.findFirst({
    where: { playlistId },
    orderBy: { position: "desc" },
    select: { position: true },
  });
  let position = last?.position ?? -1;
  await prisma.playlistTrack.createMany({
    data: songIds.map((songId) => ({ playlistId, songId, position: (position += 1) })),
  });
}

function idsFor(songs: MappedAudiusSong[], lineSlug: string): string[] {
  return songs.filter((song) => song.lineSlug === lineSlug).map((song) => song.id);
}

export async function syncAudius(): Promise<SyncResult> {
  const groups = await Promise.all(genres.map((genre) => fetchGenre(genre)));
  const catalog = mapAudiusTracks(groups);
  if (catalog.songs.length === 0) return { imported: 0 };

  await prisma.$transaction(async (tx) => {
    await tx.songArtist.deleteMany({ where: { songId: { startsWith: "ad-" } } });
    await tx.albumTrack.deleteMany({ where: { songId: { startsWith: "ad-" } } });
    await tx.playlistTrack.deleteMany({ where: { songId: { startsWith: "ad-" } } });
    await tx.lineSong.deleteMany({ where: { songId: { startsWith: "ad-" } } });
    await tx.song.deleteMany({ where: { id: { startsWith: "ad-" } } });
    await tx.albumTrack.deleteMany({ where: { albumId: { startsWith: "adal-" } } });
    await tx.albumArtist.deleteMany({ where: { albumId: { startsWith: "adal-" } } });
    await tx.lineAlbum.deleteMany({ where: { albumId: { startsWith: "adal-" } } });
    await tx.homeAlbum.deleteMany({ where: { albumId: { startsWith: "adal-" } } });
    await tx.album.deleteMany({ where: { id: { startsWith: "adal-" } } });
    await tx.artist.deleteMany({ where: { id: { startsWith: "ada-" } } });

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
      data: catalog.songs.map((song) => ({
        songId: song.id,
        artistId: song.artistId,
        position: 0,
      })),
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
      data: catalog.albums.map((album) => ({
        albumId: album.id,
        artistId: album.artistIds[0] ?? "",
        position: 0,
      })).filter((row) => row.artistId.length > 0),
    });
    await tx.albumTrack.createMany({
      data: catalog.albums.flatMap((album) =>
        album.songIds.map((songId, position) => ({ albumId: album.id, songId, position })),
      ),
    });
  }, { timeout: 120_000 });

  const western = catalog.songs.map((song) => song.id);
  await appendLine("au-my", western.slice(0, 80));
  for (const lineSlug of new Set(catalog.songs.map((song) => song.lineSlug))) {
    await appendLine(lineSlug, idsFor(catalog.songs, lineSlug));
  }
  await appendPlaylist("us-uk", western.slice(0, 40));

  return { imported: catalog.songs.length };
}
