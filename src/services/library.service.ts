import { HttpError } from "../lib/http";
import { prisma } from "../lib/prisma";
import { albumCard, lyricLines, songCard, videoCard } from "../serializers/media";
import { listFeaturedArtists } from "./catalog.service";

const artistInclude = {
  artists: { include: { artist: true }, orderBy: { position: "asc" as const } },
} as const;

const songLibraryInclude = {
  ...artistInclude,
  lyrics: { orderBy: { position: "asc" as const } },
} as const;

export type LibraryTargetType = "song" | "video" | "album";

const emptyFlags = { liked: false, saved: false };

export async function libraryFlags(userId: string | null, targetType: string, targetId: string) {
  if (!userId || !isTargetType(targetType) || targetId.length === 0) return emptyFlags;
  const row = await prisma.libraryItem.findUnique({
    where: { userId_targetType_targetId: { userId, targetType, targetId } },
  });
  return { liked: row?.liked ?? false, saved: row?.saved ?? false };
}

export async function toggleLibrary(
  userId: string,
  input: { targetType: LibraryTargetType; targetId: string; action: "like" | "save" },
) {
  await assertTarget(input.targetType, input.targetId);
  const where = {
    userId_targetType_targetId: {
      userId,
      targetType: input.targetType,
      targetId: input.targetId,
    },
  };
  const current = await prisma.libraryItem.findUnique({ where });
  const liked = input.action === "like" ? !(current?.liked ?? false) : (current?.liked ?? false);
  const saved = input.action === "save" ? !(current?.saved ?? false) : (current?.saved ?? false);

  if (!liked && !saved) {
    if (current) await prisma.libraryItem.delete({ where });
    return emptyFlags;
  }

  const row = await prisma.libraryItem.upsert({
    where,
    create: {
      userId,
      targetType: input.targetType,
      targetId: input.targetId,
      liked,
      saved,
    },
    update: { liked, saved },
  });
  return { liked: row.liked, saved: row.saved };
}

export async function listLibrary(userId: string) {
  const rows = await prisma.libraryItem.findMany({
    where: { userId, OR: [{ liked: true }, { saved: true }] },
    orderBy: { updatedAt: "desc" },
  });
  const songs = rows.filter((row) => row.targetType === "song");
  const videos = rows.filter((row) => row.targetType === "video");
  const albums = rows.filter((row) => row.targetType === "album");
  const [songCards, videoCards, albumCards, artists] = await Promise.all([
    loadSongs(songs.map((row) => row.targetId)),
    loadVideos(videos.map((row) => row.targetId)),
    loadAlbums(albums.map((row) => row.targetId)),
    listFeaturedArtists(),
  ]);

  return {
    likedSongs: pick(songs, "liked", songCards),
    savedSongs: pick(songs, "saved", songCards),
    likedVideos: pick(videos, "liked", videoCards),
    savedVideos: pick(videos, "saved", videoCards),
    likedAlbums: pick(albums, "liked", albumCards),
    savedAlbums: pick(albums, "saved", albumCards),
    artists,
  };
}

function isTargetType(value: string): value is LibraryTargetType {
  return value === "song" || value === "video" || value === "album";
}

async function assertTarget(targetType: LibraryTargetType, targetId: string) {
  if (targetType === "song") {
    const song = await prisma.song.findUnique({ where: { id: targetId }, select: { id: true } });
    if (!song) throw new HttpError(404, "Song not found");
    return;
  }
  if (targetType === "video") {
    const video = await prisma.video.findUnique({ where: { id: targetId }, select: { id: true } });
    if (!video) throw new HttpError(404, "Video not found");
    return;
  }
  const album = await prisma.album.findUnique({ where: { id: targetId }, select: { id: true } });
  if (!album) throw new HttpError(404, "Album not found");
}

type LibrarySong = ReturnType<typeof songCard> & {
  audioUrl: string;
  lyrics: ReturnType<typeof lyricLines>;
};

async function loadSongs(ids: string[]): Promise<Map<string, LibrarySong>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.song.findMany({
    where: { id: { in: ids } },
    include: songLibraryInclude,
  });
  return new Map(
    rows.map((row) => [
      row.id,
      { ...songCard(row), audioUrl: row.audioUrl, lyrics: lyricLines(row) },
    ]),
  );
}

async function loadVideos(ids: string[]) {
  if (ids.length === 0) return new Map<string, ReturnType<typeof videoCard>>();
  const rows = await prisma.video.findMany({ where: { id: { in: ids } } });
  return new Map(rows.map((row) => [row.id, videoCard(row)]));
}

async function loadAlbums(ids: string[]) {
  if (ids.length === 0) return new Map<string, ReturnType<typeof albumCard>>();
  const rows = await prisma.album.findMany({
    where: { id: { in: ids } },
    include: artistInclude,
  });
  return new Map(rows.map((row) => [row.id, albumCard(row)]));
}

function pick<T>(
  rows: { targetId: string; liked: boolean; saved: boolean }[],
  flag: "liked" | "saved",
  cards: Map<string, T>,
): T[] {
  const items: T[] = [];
  for (const row of rows) {
    if (!row[flag]) continue;
    const card = cards.get(row.targetId);
    if (card) items.push(card);
  }
  return items;
}
