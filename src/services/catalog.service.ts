import { moodsForVideo } from "../data/video-moods";
import { isRejectedVideo, isVietnameseMusicVideo } from "../data/vietnamese-video";
import { HttpError } from "../lib/http";
import type { Prisma } from "../../generated/client";
import { prisma } from "../lib/prisma";
import {
  albumCard,
  artistNames,
  collectionStats,
  orderedSongs,
  playlistCard,
  songCard,
  lyricLines,
  track,
  videoCard,
  type AlbumRecord,
  type PlaylistRecord,
  type SongRecord,
  type VideoRecord,
} from "../serializers/media";

const songInclude = {
  artists: { include: { artist: true }, orderBy: { position: "asc" as const } },
  lyrics: { orderBy: { position: "asc" as const } },
} as const;

const albumInclude = {
  artists: { include: { artist: true }, orderBy: { position: "asc" as const } },
  tracks: {
    orderBy: { position: "asc" as const },
    include: { song: { include: songInclude } },
  },
} as const;

const playlistInclude = {
  artists: { include: { artist: true }, orderBy: { position: "asc" as const } },
  tracks: {
    orderBy: { position: "asc" as const },
    include: { song: { include: songInclude } },
  },
} as const;

function requireFound<T>(value: T | null, message: string): T {
  if (!value) throw new HttpError(404, message);
  return value;
}

async function songMap(ids: string[]) {
  if (ids.length === 0) return new Map<string, SongRecord>();
  const rows = await prisma.song.findMany({
    where: { id: { in: ids } },
    include: songInclude,
  });
  return new Map(rows.map((row) => [row.id, row]));
}

async function albumMap(ids: string[]) {
  if (ids.length === 0) return new Map<string, AlbumRecord>();
  const rows = await prisma.album.findMany({
    where: { id: { in: ids } },
    include: { artists: { include: { artist: true }, orderBy: { position: "asc" } } },
  });
  return new Map(rows.map((row) => [row.id, row]));
}

async function playlistMap(ids: string[]) {
  if (ids.length === 0) return new Map<string, PlaylistRecord>();
  const rows = await prisma.playlist.findMany({
    where: { id: { in: ids } },
    include: { artists: { include: { artist: true }, orderBy: { position: "asc" } } },
  });
  return new Map(rows.map((row) => [row.id, row]));
}

type PickItem = ReturnType<typeof songCard> | ReturnType<typeof albumCard> | ReturnType<typeof playlistCard>;

async function resolvePicks(picks: { type: string; refId: string }[]): Promise<PickItem[]> {
  const songs = await songMap(picks.filter((pick) => pick.type === "song").map((pick) => pick.refId));
  const albums = await albumMap(picks.filter((pick) => pick.type === "album").map((pick) => pick.refId));
  const playlists = await playlistMap(
    picks.filter((pick) => pick.type === "playlist").map((pick) => pick.refId),
  );
  const items: PickItem[] = [];
  for (const pick of picks) {
    if (pick.type === "song") {
      const song = songs.get(pick.refId);
      if (song) items.push(songCard(song));
    } else if (pick.type === "album") {
      const album = albums.get(pick.refId);
      if (album) items.push(albumCard(album));
    } else if (pick.type === "playlist") {
      const playlist = playlists.get(pick.refId);
      if (playlist) items.push(playlistCard(playlist));
    }
  }
  return items;
}

export async function listMoods() {
  const items = await prisma.mood.findMany({ orderBy: { sortOrder: "asc" } });
  return { items: items.map((mood) => ({ slug: mood.slug, name: mood.name })) };
}

export async function getMood(slug: string) {
  const mood = requireFound(
    await prisma.mood.findUnique({
      where: { slug },
      include: {
        sections: {
          orderBy: { sortOrder: "asc" },
          include: {
            items: {
              orderBy: { position: "asc" },
              include: {
                playlist: {
                  include: {
                    artists: { include: { artist: true }, orderBy: { position: "asc" } },
                  },
                },
              },
            },
          },
        },
      },
    }),
    "Mood not found",
  );
  return {
    hero: { title: mood.heroTitle, subtitle: mood.heroSubtitle },
    sections: mood.sections.map((section) => ({
      title: section.title,
      items: section.items.map((item) => playlistCard(item.playlist)),
    })),
  };
}

const HOME_VIDEO_PICKS = 24;

function homeVideoPick(video: VideoRecord) {
  return {
    ...videoCard(video),
    artists: [video.channelTitle],
  };
}

async function listHomeVideoPicks() {
  const rows = await prisma.lineVideo.findMany({
    where: { lineSlug: "nhac-viet" },
    orderBy: { position: "asc" },
    take: HOME_VIDEO_PICKS,
    include: { video: true },
  });
  return rows.map((row) => homeVideoPick(row.video));
}

export async function listQuickPicks(mood?: string) {
  if (!mood) return listHomeVideoPicks();
  const picks = await prisma.quickPick.findMany({
    where: { moodSlug: mood },
    orderBy: { position: "asc" },
  });
  return resolvePicks(picks);
}

const MOOD_VIDEOS = 24;

export async function listMoodVideos(slug: string) {
  requireFound(
    await prisma.mood.findUnique({ where: { slug }, select: { slug: true } }),
    "Mood not found",
  );
  const rows = await prisma.video.findMany();
  const matched = rows.filter((video) => {
    if (isRejectedVideo(video.title, video.channelTitle)) return false;
    return moodsForVideo(video.title, video.channelTitle, video.youtubeId).includes(slug);
  });
  matched.sort((a, b) => b.views - a.views || a.title.localeCompare(b.title));
  return matched.slice(0, MOOD_VIDEOS).map((video) => videoCard(video));
}

export async function listSongShelf(limit: number) {
  const cap = Math.min(Math.max(limit, 1), 60);
  const catalog = await prisma.song.findMany({
    where: { lyrics: { some: {} } },
    orderBy: { popularity: "desc" },
    take: 200,
    select: { id: true, thumb: true },
  });

  const picked: string[] = [];
  const seenThumbs = new Set<string>();
  for (const song of catalog) {
    if (seenThumbs.has(song.thumb)) continue;
    seenThumbs.add(song.thumb);
    picked.push(song.id);
    if (picked.length >= cap) break;
  }

  const songs = await songMap(picked);
  return picked.flatMap((id) => {
    const song = songs.get(id);
    return song ? [songCard(song)] : [];
  });
}

export async function listHomeAlbums() {
  const rows = await prisma.homeAlbum.findMany({
    orderBy: { position: "asc" },
    include: {
      album: { include: { artists: { include: { artist: true }, orderBy: { position: "asc" } } } },
    },
  });
  return rows.map((row) => albumCard(row.album));
}

export async function listTodaysHits() {
  const rows = await prisma.todaysHit.findMany({
    orderBy: { position: "asc" },
    include: {
      playlist: {
        include: { artists: { include: { artist: true }, orderBy: { position: "asc" } } },
      },
    },
  });
  return rows.map((row) => playlistCard(row.playlist));
}

export async function listPlaylistsByCountry(country: string) {
  const rows = await prisma.playlist.findMany({
    where: { country },
    orderBy: { popularity: "desc" },
    include: { artists: { include: { artist: true }, orderBy: { position: "asc" } } },
  });
  return rows.map((row) => playlistCard(row));
}

const EXPLORE_ALBUM_LIMIT = 48;

export async function listExploreAlbums() {
  const rows = await prisma.album.findMany({
    where: { explore: true },
    orderBy: [{ releaseDate: "desc" }, { popularity: "desc" }],
    take: EXPLORE_ALBUM_LIMIT,
    include: { artists: { include: { artist: true }, orderBy: { position: "asc" } } },
  });
  return { items: rows.map((row) => albumCard(row)) };
}

export async function listNewReleases() {
  const rows = await prisma.album.findMany({
    where: { newRelease: true },
    orderBy: { releaseDate: "desc" },
    include: { artists: { include: { artist: true }, orderBy: { position: "asc" } } },
  });
  return { items: rows.map((row) => albumCard(row)) };
}

export async function exploreMeta() {
  const [categories, lines] = await Promise.all([
    prisma.category.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.line.findMany({ orderBy: { sortOrder: "asc" } }),
  ]);
  return {
    categories: categories.map((item) => ({
      slug: item.slug,
      name: item.name,
      color: item.color,
      type: item.type,
    })),
    lines: lines.map((item) => ({
      slug: item.slug,
      name: item.name,
      color: item.color,
    })),
  };
}

export async function listExploreVideos() {
  const rows = await prisma.video.findMany({ where: { explore: true } });
  rows.sort((a, b) => b.views - a.views);
  return { items: rows.map((row) => videoCard(row)) };
}

const chartCountries = [
  { code: "VN", name: "Việt Nam" },
  { code: "US", name: "Hoa Kỳ" },
  { code: "KR", name: "Hàn Quốc" },
] as const;

const CHART_SIZE = 20;
const ARTIST_SIZE = 8;

type ChartKind = "video" | "song" | "empty";

type ChartEntry = {
  rank: number;
  type: "video" | "song";
  id: string;
  title: string;
  subtitle: string;
  thumb: string;
  metric: number;
  unit: string;
  duration: number;
};

type ChartArtist = {
  rank: number;
  artistId: string;
  name: string;
  totalViews: number;
  thumb: string;
  unit: string;
};

export function artistSlug(name: string): string {
  const slug = name
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.length > 0 ? slug : "artist";
}

function chartCountry(country: string): (typeof chartCountries)[number]["code"] {
  const match = chartCountries.find((item) => item.code === country);
  return match?.code ?? "VN";
}

function videoEntry(video: VideoRecord, rank: number): ChartEntry {
  return {
    rank,
    type: "video",
    id: video.id,
    title: video.title,
    subtitle: video.channelTitle,
    thumb: video.thumb,
    metric: video.views,
    unit: "lượt xem",
    duration: video.duration,
  };
}

function songEntry(song: SongRecord, rank: number): ChartEntry {
  return {
    rank,
    type: "song",
    id: song.id,
    title: song.title,
    subtitle: artistNames(song.artists).join(", "),
    thumb: song.thumb,
    metric: song.popularity,
    unit: "lượt nghe",
    duration: song.duration,
  };
}

async function videosByViews(): Promise<VideoRecord[]> {
  return prisma.video.findMany({ orderBy: { views: "desc" } });
}

async function auMySongs(): Promise<SongRecord[]> {
  const rows = await prisma.lineSong.findMany({
    where: { lineSlug: "au-my" },
    include: { song: { include: songInclude } },
  });
  return rows
    .map((row) => row.song)
    .sort((a, b) => b.popularity - a.popularity || a.title.localeCompare(b.title));
}

function channelArtists(videos: VideoRecord[]): ChartArtist[] {
  const groups = new Map<string, { name: string; totalViews: number; thumb: string }>();
  for (const video of videos) {
    const name = video.channelTitle.trim();
    if (!name) continue;
    const id = artistSlug(name);
    const current = groups.get(id);
    if (!current) {
      groups.set(id, { name, totalViews: video.views, thumb: video.thumb });
      continue;
    }
    current.totalViews += video.views;
    if (video.views > 0 && !current.thumb) current.thumb = video.thumb;
  }
  return [...groups.entries()]
    .sort((a, b) => b[1].totalViews - a[1].totalViews || a[1].name.localeCompare(b[1].name))
    .slice(0, ARTIST_SIZE)
    .map(([artistId, artist], index) => ({
      rank: index + 1,
      artistId,
      name: artist.name,
      totalViews: artist.totalViews,
      thumb: artist.thumb,
      unit: "lượt xem",
    }));
}

function songArtists(songs: SongRecord[]): ChartArtist[] {
  const groups = new Map<string, { name: string; totalViews: number; thumb: string }>();
  for (const song of songs) {
    const lead = [...song.artists].sort((a, b) => a.position - b.position)[0];
    if (!lead) continue;
    const current = groups.get(lead.artist.id);
    if (!current) {
      groups.set(lead.artist.id, { name: lead.artist.name, totalViews: song.popularity, thumb: song.thumb });
      continue;
    }
    current.totalViews += song.popularity;
  }
  return [...groups.entries()]
    .sort((a, b) => b[1].totalViews - a[1].totalViews || a[1].name.localeCompare(b[1].name))
    .slice(0, ARTIST_SIZE)
    .map(([artistId, artist], index) => ({
      rank: index + 1,
      artistId,
      name: artist.name,
      totalViews: artist.totalViews,
      thumb: artist.thumb,
      unit: "lượt nghe",
    }));
}

export async function listCountries() {
  return { countries: chartCountries.map((country) => ({ code: country.code, name: country.name })) };
}

type VideoGroup = "us" | "kp" | "vn";

function videoGroup(id: string): VideoGroup {
  if (id.startsWith("us")) return "us";
  if (id.startsWith("kp")) return "kp";
  return "vn";
}

function videosInGroup(videos: VideoRecord[], group: VideoGroup): VideoRecord[] {
  return videos.filter((video) => {
    if (videoGroup(video.id) !== group) return false;
    if (group === "vn") return isVietnameseMusicVideo(video.title, video.channelTitle);
    return true;
  });
}

function chartFromVideos(videos: VideoRecord[], label: string) {
  return {
    kind: "video" as const satisfies ChartKind,
    label,
    items: videos.slice(0, CHART_SIZE).map((video, index) => videoEntry(video, index + 1)),
  };
}

export async function listChartVideos(country: string) {
  const code = chartCountry(country);
  const ranked = await videosByViews();
  if (code === "KR") {
    const videos = videosInGroup(ranked, "kp");
    if (videos.length === 0) {
      return { kind: "empty" as const, label: "Chưa có MV hay bài hát K-pop trong kho nhạc.", items: [] as ChartEntry[] };
    }
    return chartFromVideos(videos, "MV K-pop");
  }
  if (code === "US") {
    const videos = videosInGroup(ranked, "us");
    if (videos.length > 0) return chartFromVideos(videos, "MV Âu Mỹ");
    const songs = await auMySongs();
    if (songs.length === 0) {
      return { kind: "empty" as const, label: "Chưa có bài hát Âu Mỹ trong bảng xếp hạng.", items: [] as ChartEntry[] };
    }
    return {
      kind: "song" as const,
      label: "Bài hát Âu Mỹ",
      items: songs.slice(0, CHART_SIZE).map((song, index) => songEntry(song, index + 1)),
    };
  }
  return chartFromVideos(videosInGroup(ranked, "vn"), "MV nhạc Việt");
}

export async function listChartArtists(country: string) {
  const code = chartCountry(country);
  const ranked = await videosByViews();
  if (code === "KR") return { items: channelArtists(videosInGroup(ranked, "kp")) };
  if (code === "US") {
    const videos = videosInGroup(ranked, "us");
    if (videos.length > 0) return { items: channelArtists(videos) };
    return { items: songArtists(await auMySongs()) };
  }
  return { items: channelArtists(videosInGroup(ranked, "vn")) };
}

export async function getArtist(id: string) {
  const artist = await prisma.artist.findUnique({
    where: { id },
    include: { songs: { include: { song: { include: songInclude } } } },
  });
  const videos = (await videosByViews()).filter(
    (video) => artistSlug(video.channelTitle) === id || video.channelTitle.toLowerCase() === artist?.name.toLowerCase(),
  );
  const songs = (artist?.songs ?? [])
    .map((link) => link.song)
    .sort((a, b) => b.popularity - a.popularity || a.title.localeCompare(b.title));
  const albums = artist
    ? await prisma.album.findMany({
        where: { artists: { some: { artistId: artist.id } } },
        include: {
          artists: { include: { artist: true }, orderBy: { position: "asc" } },
        },
        orderBy: [{ popularity: "desc" }, { title: "asc" }],
      })
    : [];
  const name = artist?.name ?? videos[0]?.channelTitle;
  if (!name) throw new HttpError(404, "Artist not found");
  return {
    id,
    name,
    videos: videos.map(videoCard),
    songs: songs.map((song) => ({
      ...songCard(song),
      audioUrl: song.audioUrl,
      lyrics: lyricLines(song),
    })),
    albums: albums.map(albumCard),
  };
}

const LIBRARY_ARTIST_LIMIT = 70;

export async function listFeaturedArtists(limit = LIBRARY_ARTIST_LIMIT) {
  const videos = await prisma.video.findMany({
    select: { channelTitle: true, thumb: true, views: true },
    orderBy: { views: "desc" },
  });
  const byId = new Map<string, { id: string; name: string; thumb: string; score: number }>();
  for (const video of videos) {
    const name = video.channelTitle.trim();
    if (!name) continue;
    const id = artistSlug(name);
    const current = byId.get(id);
    if (!current) {
      byId.set(id, { id, name, thumb: video.thumb, score: video.views });
      continue;
    }
    current.score += video.views;
    if (!current.thumb && video.thumb) current.thumb = video.thumb;
  }

  return [...byId.values()]
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "vi"))
    .slice(0, limit)
    .map(({ id, name, thumb }) => ({ id, name, thumb }));
}

export async function listCategories() {
  const items = await prisma.category.findMany({ orderBy: { sortOrder: "asc" } });
  return {
    items: items.map((item) => ({
      slug: item.slug,
      name: item.name,
      color: item.color,
      type: item.type,
    })),
  };
}

export async function getCategory(slug: string) {
  const category = requireFound(
    await prisma.category.findUnique({
      where: { slug },
      include: {
        subcategories: {
          orderBy: { sortOrder: "asc" },
          include: {
            playlists: {
              orderBy: { position: "asc" },
              include: {
                playlist: {
                  include: {
                    artists: { include: { artist: true }, orderBy: { position: "asc" } },
                  },
                },
              },
            },
          },
        },
      },
    }),
    "Category not found",
  );
  return {
    name: category.name,
    subcategories: category.subcategories.map((sub) => ({
      name: sub.name,
      playlists: sub.playlists.map((item) => playlistCard(item.playlist)),
    })),
  };
}

export async function listLines() {
  const items = await prisma.line.findMany({ orderBy: { sortOrder: "asc" } });
  return {
    items: items.map((item) => ({ slug: item.slug, name: item.name, color: item.color })),
  };
}

async function requireLine(slug: string) {
  return requireFound(await prisma.line.findUnique({ where: { slug } }), "Line not found");
}

export async function lineSongs(slug: string) {
  await requireLine(slug);
  const rows = await prisma.lineSong.findMany({
    where: { lineSlug: slug },
    orderBy: { position: "asc" },
    include: { song: { include: songInclude } },
  });
  return { items: rows.map((row) => songCard(row.song)) };
}

export async function linePlaylists(slug: string) {
  await requireLine(slug);
  const rows = await prisma.linePlaylist.findMany({
    where: { lineSlug: slug },
    orderBy: { position: "asc" },
    include: {
      playlist: { include: { artists: { include: { artist: true }, orderBy: { position: "asc" } } } },
    },
  });
  return { items: rows.map((row) => playlistCard(row.playlist)) };
}

export async function lineVideos(slug: string) {
  await requireLine(slug);
  const rows = await prisma.lineVideo.findMany({
    where: { lineSlug: slug },
    orderBy: { position: "asc" },
    include: { video: true },
  });
  return { items: rows.map((row) => videoCard(row.video)) };
}

export async function lineAlbums(slug: string) {
  await requireLine(slug);
  const rows = await prisma.lineAlbum.findMany({
    where: { lineSlug: slug },
    orderBy: { position: "asc" },
    include: {
      album: { include: { artists: { include: { artist: true }, orderBy: { position: "asc" } } } },
    },
  });
  return { items: rows.map((row) => albumCard(row.album)) };
}

export async function getPlaylist(slug: string, limit: number) {
  const playlist = requireFound(
    await prisma.playlist.findUnique({ where: { id: slug }, include: playlistInclude }),
    "Playlist not found",
  );
  const songs = orderedSongs(playlist.tracks).slice(0, limit);
  return {
    id: playlist.id,
    title: playlist.title,
    description: playlist.description,
    thumbnails: [playlist.thumb],
    popularity: playlist.popularity,
    artists: artistNames(playlist.artists),
    ...collectionStats(songs),
    tracks: songs.map(track),
  };
}

export async function getAlbum(slug: string, limit: number) {
  const album = requireFound(
    await prisma.album.findUnique({ where: { id: slug }, include: albumInclude }),
    "Album not found",
  );
  const songs = orderedSongs(album.tracks).slice(0, limit);
  return {
    id: album.id,
    title: album.title,
    albumType: album.albumType,
    thumbnails: [album.thumb],
    releaseDate: album.releaseDate.toISOString(),
    popularity: album.popularity,
    artists: artistNames(album.artists),
    ...collectionStats(songs),
    tracks: songs.map(track),
  };
}

const RELATED_PAGE = 16;
const RELATED_LIMIT = 40;
const songStages = ["artist", "line", "rest"] as const;
type SongStage = (typeof songStages)[number];

const songRank = [{ popularity: "desc" as const }, { id: "asc" as const }];

function pageSize(limit: number) {
  return Math.min(Math.max(limit, 1), RELATED_LIMIT);
}

function parseStageCursor<T extends string>(cursor: string, stages: readonly T[]) {
  const known = (value: string | undefined) => {
    if (!value) return null;
    for (const stage of stages) {
      if (stage === value) return stage;
    }
    return null;
  };
  if (!cursor) {
    const stage = known(stages[0]);
    if (!stage) throw new HttpError(400, "Invalid cursor");
    return { stage, skip: 0 };
  }
  const match = /^([a-z]+):(\d+)$/.exec(cursor);
  const stage = known(match?.[1]);
  const skip = Number(match?.[2]);
  if (!stage || !Number.isSafeInteger(skip) || skip > 100_000) {
    throw new HttpError(400, "Invalid cursor");
  }
  return { stage, skip };
}

type SongContext = { id: string; artistIds: string[]; lineSlugs: string[] };

async function loadSongContext(id: string): Promise<SongContext> {
  const song = requireFound(
    await prisma.song.findUnique({
      where: { id },
      select: {
        id: true,
        artists: { select: { artistId: true } },
        lineSongs: { select: { lineSlug: true } },
      },
    }),
    "Song not found",
  );
  return {
    id: song.id,
    artistIds: song.artists.map((link) => link.artistId),
    lineSlugs: [...new Set(song.lineSongs.map((link) => link.lineSlug))],
  };
}

function nextSongStage(stage: SongStage): SongStage | null {
  if (stage === "artist") return "line";
  if (stage === "line") return "rest";
  return null;
}

async function songStageRows(ctx: SongContext, stage: SongStage, skip: number, take: number) {
  if (take <= 0) return [];
  if (stage === "artist") {
    if (ctx.artistIds.length === 0) return [];
    return prisma.song.findMany({
      where: {
        id: { not: ctx.id },
        artists: { some: { artistId: { in: ctx.artistIds } } },
      },
      orderBy: songRank,
      skip,
      take,
      include: songInclude,
    });
  }
  if (stage === "line") {
    if (ctx.lineSlugs.length === 0) return [];
    return prisma.song.findMany({
      where: {
        id: { not: ctx.id },
        lineSongs: { some: { lineSlug: { in: ctx.lineSlugs } } },
        ...(ctx.artistIds.length > 0
          ? { artists: { none: { artistId: { in: ctx.artistIds } } } }
          : {}),
      },
      orderBy: songRank,
      skip,
      take,
      include: songInclude,
    });
  }
  return prisma.song.findMany({
    where: {
      id: { not: ctx.id },
      ...(ctx.artistIds.length > 0
        ? { artists: { none: { artistId: { in: ctx.artistIds } } } }
        : {}),
      ...(ctx.lineSlugs.length > 0
        ? { lineSongs: { none: { lineSlug: { in: ctx.lineSlugs } } } }
        : {}),
    },
    orderBy: songRank,
    skip,
    take,
    include: songInclude,
  });
}

export async function listRelatedSongs(id: string, cursor: string, limit: number) {
  const ctx = await loadSongContext(id);
  const size = pageSize(limit);
  const parsed = parseStageCursor(cursor, songStages);
  let skip = parsed.skip;
  const rows: SongRecord[] = [];
  let current: SongStage = parsed.stage;
  while (rows.length < size) {
    const need = size - rows.length;
    const batch = await songStageRows(ctx, current, skip, need);
    rows.push(...batch);
    if (batch.length < need) {
      const next = nextSongStage(current);
      if (!next) return { items: rows.map(track), next: null };
      current = next;
      skip = 0;
      continue;
    }
    skip += batch.length;
    return { items: rows.map(track), next: `${current}:${skip}` };
  }
  return { items: rows.map(track), next: `${current}:${skip}` };
}

export async function getSong(id: string) {
  const song = requireFound(
    await prisma.song.findUnique({ where: { id }, include: songInclude }),
    "Song not found",
  );
  const [albumLink, playlistLinks, relatedPage] = await Promise.all([
    prisma.albumTrack.findFirst({
      where: { songId: id },
      include: { album: { include: albumInclude } },
    }),
    prisma.playlistTrack.findMany({
      where: { songId: id },
      include: { playlist: { include: playlistInclude } },
    }),
    listRelatedSongs(id, "", RELATED_PAGE),
  ]);

  return {
    ...songCard(song),
    audioUrl: song.audioUrl,
    audioType: "audio/mpeg",
    lyrics: lyricLines(song),
    album: albumLink
      ? { tracks: orderedSongs(albumLink.album.tracks).map(track) }
      : null,
    playlists: playlistLinks.map((link) => ({
      tracks: orderedSongs(link.playlist.tracks).map(track),
    })),
    related: relatedPage.items,
    relatedNext: relatedPage.next,
  };
}

function suggestableVideo(video: { id: string; title: string; channelTitle: string }, group: VideoGroup): boolean {
  if (isRejectedVideo(video.title, video.channelTitle)) return false;
  if (videoGroup(video.id) !== group) return false;
  if (group !== "vn") return true;
  return isVietnameseMusicVideo(video.title, video.channelTitle);
}

function relatedIdFilter(group: VideoGroup, idClause: { not?: string; notIn?: string[] }) {
  if (group === "us") return { id: { ...idClause, startsWith: "us" } };
  if (group === "kp") return { id: { ...idClause, startsWith: "kp" } };
  return {
    id: idClause,
    NOT: { OR: [{ id: { startsWith: "us" } }, { id: { startsWith: "kp" } }] },
  };
}

const videoStages = ["channel", "group"] as const;
type VideoStage = (typeof videoStages)[number];
const VIDEO_SCAN = 48;

function videoStageWhere(group: VideoGroup, id: string, channel: string, stage: VideoStage) {
  const base = relatedIdFilter(group, { not: id });
  if (stage === "channel") return { AND: [base, { channelTitle: channel }] };
  if (!channel) return base;
  return { AND: [base, { NOT: { channelTitle: channel } }] };
}

async function scanRelatedVideos(
  where: Prisma.VideoWhereInput,
  skip: number,
  limit: number,
  group: VideoGroup,
) {
  const items: VideoRecord[] = [];
  let scanned = 0;
  while (items.length < limit) {
    const batch = await prisma.video.findMany({
      where,
      orderBy: [{ views: "desc" }, { id: "asc" }],
      skip: skip + scanned,
      take: VIDEO_SCAN,
    });
    if (batch.length === 0) return { items, nextSkip: skip + scanned, exhausted: true };
    for (const video of batch) {
      scanned += 1;
      if (!suggestableVideo(video, group)) continue;
      items.push(video);
      if (items.length >= limit) return { items, nextSkip: skip + scanned, exhausted: false };
    }
    if (batch.length < VIDEO_SCAN) return { items, nextSkip: skip + scanned, exhausted: true };
  }
  return { items, nextSkip: skip + scanned, exhausted: false };
}

export async function listRelatedVideos(id: string, cursor: string, limit: number) {
  const video = requireFound(
    await prisma.video.findUnique({ where: { id } }),
    "Video not found",
  );
  const group = videoGroup(video.id);
  const size = pageSize(limit);
  const parsed = parseStageCursor(cursor, videoStages);
  let skip = parsed.skip;
  let current: VideoStage = parsed.stage;
  if (current === "channel" && !video.channelTitle) {
    current = "group";
    skip = 0;
  }
  const items: VideoRecord[] = [];
  while (items.length < size) {
    const page = await scanRelatedVideos(
      videoStageWhere(group, video.id, video.channelTitle, current),
      skip,
      size - items.length,
      group,
    );
    items.push(...page.items);
    if (!page.exhausted) {
      return { items: items.map(videoCard), next: `${current}:${page.nextSkip}` };
    }
    if (current === "group") return { items: items.map(videoCard), next: null };
    current = "group";
    skip = 0;
  }
  return { items: items.map(videoCard), next: `${current}:${skip}` };
}

export async function getVideo(id: string) {
  const video = requireFound(
    await prisma.video.findUnique({ where: { id } }),
    "Video not found",
  );
  const relatedPage = await listRelatedVideos(id, "", RELATED_PAGE);
  return {
    ...videoCard(video),
    related: relatedPage.items,
    relatedNext: relatedPage.next,
  };
}

export async function recentPlays(userId: string, limit: number) {
  const events = await prisma.playEvent.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 40,
  });
  const seen = new Set<string>();
  const unique = events.filter((event) => {
    const key = `${event.type}:${event.refId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return resolvePicks(unique.slice(0, limit));
}
