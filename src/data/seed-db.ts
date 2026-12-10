import {
  albums,
  artists,
  categories,
  chartArtists,
  chartVideos,
  countries,
  homeAlbumIds,
  genreVideos,
  kpopVideos,
  lines,
  moodSections,
  moods,
  playlists,
  quickPicks,
  songs,
  subcategories,
  todaysHitIds,
  videoCover,
  videos,
  westernVideos,
} from "./catalog";
import { bulkCatalog } from "./bulk-catalog";
import { albumKind, decodeBasicEntities, isRecentRelease } from "./catalog-text";
import { classifyTitle, genreShelfSlug, moodGenres, unsuitableTitle, videosByGenre, videoIdsForGenre } from "./mood-genres";
import { isRejectedVideo, isVietnameseMusicVideo } from "./vietnamese-video";
import { prisma } from "../lib/prisma";
import type { Prisma } from "../../generated/client";

function releaseDate(value: string): Date {
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return new Date("2010-01-01T00:00:00Z");
  return parsed;
}

async function createInChunks<T>(
  rows: T[],
  write: (chunk: T[]) => Promise<unknown>,
  size = 80,
) {
  for (let index = 0; index < rows.length; index += size) {
    await write(rows.slice(index, index + size));
  }
}

const shelfNote =
  "Phát từ Internet Archive (Jamendo/netlabel). Giấy phép Creative Commons, ghi công nghệ sĩ, không dùng thương mại.";

async function fillGenreShelves(tx: Prisma.TransactionClient) {
  const songById = new Map<string, { title: string; thumb: string; artistIds: readonly string[] }>();
  for (const song of songs) songById.set(song.id, song);
  for (const song of bulkCatalog.songs) songById.set(song.id, song);

  const groups = new Map<string, string[]>();
  const pushSong = (genre: string, songId: string) => {
    const song = songById.get(songId);
    if (!song || unsuitableTitle(song.title)) return;
    const list = groups.get(genre) ?? [];
    if (!list.includes(songId)) list.push(songId);
    groups.set(genre, list);
  };

  for (const album of bulkCatalog.albums) {
    if (unsuitableTitle(album.title)) continue;
    for (const songId of album.songIds) {
      const song = songById.get(songId);
      if (!song || unsuitableTitle(song.title)) continue;
      const trackGenre = classifyTitle(song.title);
      if (trackGenre === "other" || trackGenre === "skip") continue;
      pushSong(trackGenre, songId);
    }
  }

  const existingIds = new Set(bulkCatalog.playlists.map((playlist) => playlist.id));
  const storedPlaylists = await tx.playlist.findMany({
    where: { id: { startsWith: "bulk-" } },
    select: { id: true },
  });
  for (const row of storedPlaylists) existingIds.add(row.id);
  const playlistsByGenre = new Map<string, string[]>();

  for (const [genre, songIds] of groups) {
    const ids: string[] = [];
    for (let index = 0; index < songIds.length; index += 40) {
      const slice = songIds.slice(index, index + 40);
      const playlistId = index === 0 ? `bulk-${genre}` : `bulk-${genre}-${index / 40 + 1}`;
      const thumb = songById.get(slice[0] ?? "")?.thumb ?? "";
      const artistIds = [...new Set(slice.flatMap((songId) => songById.get(songId)?.artistIds ?? []))].slice(0, 4);
      if (existingIds.has(playlistId)) {
        await tx.playlistTrack.deleteMany({ where: { playlistId } });
        await tx.playlistArtist.deleteMany({ where: { playlistId } });
      } else {
        await tx.playlist.create({
          data: {
            id: playlistId,
            title: genreLabel(genre, ids.length + 1),
            description: shelfNote,
            thumb,
            popularity: 4000 + slice.length,
            country: null,
          },
        });
      }
      await tx.playlistTrack.createMany({
        data: slice.map((songId, position) => ({ playlistId, songId, position })),
      });
      await tx.playlistArtist.createMany({
        data: artistIds.map((artistId, position) => ({ playlistId, artistId, position })),
      });
      ids.push(playlistId);
    }
    playlistsByGenre.set(genre, ids);
  }

  const rewritten = new Set([...playlistsByGenre.values()].flat());
  const stale = storedPlaylists.map((row) => row.id).filter((id) => !rewritten.has(id));
  if (stale.length > 0) {
    await tx.playlistTrack.deleteMany({ where: { playlistId: { in: stale } } });
    await tx.playlistArtist.deleteMany({ where: { playlistId: { in: stale } } });
    await tx.linePlaylist.deleteMany({ where: { playlistId: { in: stale } } });
    await tx.subcategoryPlaylist.deleteMany({ where: { playlistId: { in: stale } } });
    await tx.moodSectionItem.deleteMany({ where: { playlistId: { in: stale } } });
  }

  const categoryGenres: Record<string, string[]> = {
    jazz: ["jazz"],
    electronic: ["electronic"],
    ambient: ["ambient"],
    rock: ["rock"],
    hiphop: ["hiphop"],
    pop: ["pop"],
    acoustic: ["folk"],
    piano: ["classical"],
    soundtrack: ["soundtrack"],
    rap: ["rap"],
    ballad: ["ballad"],
    rnb: ["rnb"],
    country: ["country"],
    blues: ["blues"],
    metal: ["metal"],
    latin: ["latin"],
    reggae: ["reggae"],
    soul: ["soul"],
    funk: ["funk"],
    indie: ["indie"],
    classical: ["classical"],
    khac: ["other"],
    chill: ["ambient", "folk"],
    party: ["electronic", "rock", "hiphop", "rap", "latin", "reggae", "funk"],
  };
  for (const [categoryId, genres] of Object.entries(categoryGenres)) {
    const subcategory = await tx.subcategory.findFirst({ where: { categoryId }, orderBy: { sortOrder: "asc" } });
    if (!subcategory) continue;
    await tx.subcategoryPlaylist.deleteMany({
      where: { subcategoryId: subcategory.id, playlistId: { startsWith: "bulk-" } },
    });
    const playlistIds = genres.flatMap((genre) => playlistsByGenre.get(genre) ?? []);
    if (playlistIds.length === 0) continue;
    const linked = await tx.subcategoryPlaylist.findMany({ where: { subcategoryId: subcategory.id } });
    const position = linked.length;
    await tx.subcategoryPlaylist.createMany({
      data: playlistIds.map((playlistId, index) => ({
        subcategoryId: subcategory.id,
        playlistId,
        position: position + index,
      })),
    });
  }

  for (const [genre, playlistIds] of playlistsByGenre) {
    const lineSlug = genreShelfSlug[genre];
    if (!lineSlug || playlistIds.length === 0) continue;
    const line = await tx.line.findUnique({ where: { slug: lineSlug }, select: { slug: true } });
    if (!line) continue;
    await tx.linePlaylist.deleteMany({
      where: { lineSlug, playlistId: { startsWith: "bulk-" } },
    });
    const kept = await tx.linePlaylist.findMany({ where: { lineSlug }, select: { position: true } });
    const position = kept.reduce((max, row) => Math.max(max, row.position), -1) + 1;
    await tx.linePlaylist.createMany({
      data: playlistIds.map((playlistId, index) => ({
        lineSlug,
        playlistId,
        position: position + index,
      })),
    });
  }

  for (const [moodSlug, genres] of Object.entries(moodGenres)) {
    const section = await tx.moodSection.findFirst({ where: { moodSlug } });
    if (!section) continue;
    await tx.moodSectionItem.deleteMany({
      where: { sectionId: section.id, playlistId: { startsWith: "bulk-" } },
    });
    const playlistIds = genres.flatMap((genre) => (playlistsByGenre.get(genre) ?? []).slice(0, 2));
    if (playlistIds.length === 0) continue;
    const linked = await tx.moodSectionItem.findMany({ where: { sectionId: section.id } });
    const position = linked.length;
    await tx.moodSectionItem.createMany({
      data: playlistIds.map((playlistId, index) => ({
        sectionId: section.id,
        playlistId,
        position: position + index,
      })),
    });
  }

  await tx.quickPick.deleteMany({ where: { moodSlug: { not: null } } });
  for (const [moodSlug, genres] of Object.entries(moodGenres)) {
    const pool = new Map(genres.map((genre) => [genre, groups.get(genre) ?? []]));
    const ids = diverseSongs(pool, 12);
    const rows = ids.map((refId, position) => ({
      type: "song",
      refId,
      moodSlug,
      position: position + 1,
    }));
    if (moodSlug === "party") {
      rows.push({ type: "playlist", refId: "party-mix", moodSlug, position: rows.length + 1 });
    }
    await tx.quickPick.createMany({ data: rows });
  }
}

const nhacVietLineCap = videos.length + 40;
const unembeddableYoutube = new Set(["8BAdhoeabUM"]);
const officialVideo = /official|\bmv\b|music video/i;

function keepVietnameseVideo(video: { title: string; channelTitle: string; youtubeId: string }): boolean {
  return !unembeddableYoutube.has(video.youtubeId) && isVietnameseMusicVideo(video.title, video.channelTitle);
}

function pickLineVideos(cap: number): string[] {
  const curatedYoutube = new Set<string>([
    ...videos.map((video) => video.youtubeId),
    ...westernVideos.map((video) => video.youtubeId),
    ...kpopVideos.map((video) => video.youtubeId),
    ...genreVideos.map((video) => video.youtubeId),
  ]);
  const ranked = bulkCatalog.videos
    .filter((video) => keepVietnameseVideo(video) && !curatedYoutube.has(video.youtubeId))
    .sort(
      (a, b) =>
        Number(officialVideo.test(b.title)) - Number(officialVideo.test(a.title)) || b.views - a.views,
    );
  const picked: string[] = [];
  const perChannel = new Map<string, number>();
  for (const video of ranked) {
    const channel = video.channelTitle.toLowerCase();
    const used = perChannel.get(channel) ?? 0;
    if (used >= 2) continue;
    perChannel.set(channel, used + 1);
    picked.push(video.id);
    if (picked.length >= cap) break;
  }
  return picked;
}

async function replaceLineVideos(tx: Prisma.TransactionClient, slug: string, videoIds: string[]) {
  if (videoIds.length === 0) return;
  await tx.lineVideo.deleteMany({ where: { lineSlug: slug } });
  await tx.lineVideo.createMany({
    data: videoIds.map((videoId, position) => ({ lineSlug: slug, videoId, position })),
  });
}

function genreLabel(genre: string, part: number): string {
  const names: Record<string, string> = {
    jazz: "Jazz",
    ambient: "Ambient",
    electronic: "Electronic",
    hiphop: "Hip-hop",
    rock: "Rock",
    folk: "Acoustic",
    classical: "Piano & classical",
    pop: "Pop",
    soundtrack: "Soundtrack",
    rap: "Rap",
    ballad: "Ballad",
    rnb: "R&B",
    country: "Country",
    blues: "Blues",
    other: "Indie",
  };
  const name = names[genre] ?? genre;
  return part === 1 ? name : `${name} ${part}`;
}

function diverseSongs(groups: Map<string, string[]>, count: number, firstId?: string): string[] {
  const queues = [...groups.values()].map((ids) => [...ids]);
  const picked: string[] = [];
  const seen = new Set<string>();
  const seenThumb = new Set<string>();
  const take = (songId: string) => {
    if (seen.has(songId) || picked.length >= count) return false;
    const song = [...songs, ...bulkCatalog.songs].find((item) => item.id === songId);
    if (!song || unsuitableTitle(song.title)) return false;
    if (seenThumb.has(song.thumb)) return false;
    seen.add(songId);
    seenThumb.add(song.thumb);
    picked.push(songId);
    return true;
  };
  if (firstId) take(firstId);
  let progressed = true;
  while (picked.length < count && progressed) {
    progressed = false;
    for (const queue of queues) {
      while (queue.length > 0) {
        const songId = queue.shift();
        if (!songId) break;
        if (take(songId)) {
          progressed = true;
          break;
        }
      }
      if (picked.length >= count) break;
    }
  }
  return picked;
}

export async function seedDatabase() {
  await prisma.$transaction(async (tx) => {
    await tx.playEvent.deleteMany();
    await tx.chartVideo.deleteMany();
    await tx.chartArtist.deleteMany();
    await tx.chartCountry.deleteMany();
    await tx.quickPick.deleteMany();
    await tx.homeAlbum.deleteMany();
    await tx.todaysHit.deleteMany();
    await tx.lineSong.deleteMany();
    await tx.linePlaylist.deleteMany();
    await tx.lineVideo.deleteMany();
    await tx.lineAlbum.deleteMany();
    await tx.line.deleteMany();
    await tx.subcategoryPlaylist.deleteMany();
    await tx.subcategory.deleteMany();
    await tx.category.deleteMany();
    await tx.moodSectionItem.deleteMany();
    await tx.moodSection.deleteMany();
    await tx.mood.deleteMany();
    await tx.playlistTrack.deleteMany();
    await tx.playlistArtist.deleteMany();
    await tx.playlist.deleteMany();
    await tx.albumTrack.deleteMany();
    await tx.albumArtist.deleteMany();
    await tx.album.deleteMany();
    await tx.songArtist.deleteMany();
    await tx.songLyric.deleteMany();
    await tx.song.deleteMany();
    await tx.video.deleteMany();
    await tx.artist.deleteMany();

    await tx.artist.createMany({ data: artists.map((artist) => ({ ...artist })) });

    await tx.song.createMany({
      data: songs.map((song) => ({
        id: song.id,
        title: song.title,
        audioUrl: song.audio,
        thumb: song.thumb,
        duration: song.duration,
        popularity: song.popularity,
      })),
    });
    await tx.songArtist.createMany({
      data: songs.flatMap((song) =>
        song.artistIds.map((artistId, position) => ({
          songId: song.id,
          artistId,
          position,
        })),
      ),
    });

    for (const album of albums) {
      await tx.album.create({
        data: {
          id: album.id,
          title: album.title,
          albumType: album.albumType,
          thumb: album.thumb,
          releaseDate: new Date(album.releaseDate),
          popularity: album.popularity,
          explore: album.explore,
          newRelease: album.newRelease && isRecentRelease(new Date(album.releaseDate)),
          artists: {
            create: album.artistIds.map((artistId, position) => ({ artistId, position })),
          },
          tracks: {
            create: album.songIds.map((songId, position) => ({ songId, position })),
          },
        },
      });
    }

    for (const playlist of playlists) {
      await tx.playlist.create({
        data: {
          id: playlist.id,
          title: playlist.title,
          description: playlist.description,
          thumb: playlist.thumb,
          popularity: playlist.popularity,
          country: playlist.country,
          artists: {
            create: playlist.artistIds.map((artistId, position) => ({ artistId, position })),
          },
          tracks: {
            create: playlist.songIds.map((songId, position) => ({ songId, position })),
          },
        },
      });
    }

    await tx.video.createMany({
      data: [...videos, ...westernVideos, ...kpopVideos, ...genreVideos].map((video) => ({
        id: video.id,
        title: video.title,
        thumb: videoCover(video.youtubeId),
        duration: video.duration,
        views: video.views,
        youtubeId: video.youtubeId,
        channelTitle: video.channelTitle,
        explore: video.explore,
      })),
    });

    for (const mood of moods) {
      await tx.mood.create({
        data: {
          slug: mood.slug,
          name: mood.name,
          heroTitle: mood.heroTitle,
          heroSubtitle: mood.heroSubtitle,
          sortOrder: mood.sortOrder,
        },
      });
    }
    for (const [index, section] of moodSections.entries()) {
      await tx.moodSection.create({
        data: {
          moodSlug: section.moodSlug,
          title: section.title,
          sortOrder: index,
          items: {
            create: section.playlistIds.map((playlistId, position) => ({
              playlistId,
              position,
            })),
          },
        },
      });
    }

    for (const category of categories) {
      await tx.category.create({ data: { ...category } });
    }
    for (const [index, sub] of subcategories.entries()) {
      await tx.subcategory.create({
        data: {
          categoryId: sub.categoryId,
          name: sub.name,
          sortOrder: index,
          playlists: {
            create: sub.playlistIds.map((playlistId, position) => ({ playlistId, position })),
          },
        },
      });
    }

    for (const line of lines) {
      await tx.line.create({
        data: {
          slug: line.slug,
          name: line.name,
          color: line.color,
          sortOrder: line.sortOrder,
          ...(line.songIds.length > 0
            ? { songs: { create: line.songIds.map((songId, position) => ({ songId, position })) } }
            : {}),
          playlists: {
            create: line.playlistIds.map((playlistId, position) => ({ playlistId, position })),
          },
          ...(line.videoIds.length > 0
            ? { videos: { create: line.videoIds.map((videoId, position) => ({ videoId, position })) } }
            : {}),
          albums: { create: line.albumIds.map((albumId, position) => ({ albumId, position })) },
        },
      });
    }

    await tx.quickPick.createMany({
      data: quickPicks.map((pick) => ({
        type: pick.type,
        refId: pick.refId,
        moodSlug: pick.moodSlug,
        position: pick.position,
      })),
    });
    await tx.homeAlbum.createMany({
      data: homeAlbumIds.map((albumId, position) => ({ albumId, position })),
    });
    await tx.todaysHit.createMany({
      data: todaysHitIds.map((playlistId, position) => ({ playlistId, position })),
    });

    await tx.chartCountry.createMany({ data: countries.map((country) => ({ ...country })) });
    await tx.chartVideo.createMany({ data: chartVideos.map((row) => ({ ...row })) });
    await tx.chartArtist.createMany({ data: chartArtists.map((row) => ({ ...row })) });

    await createInChunks(bulkCatalog.artists, (chunk) => tx.artist.createMany({ data: chunk }));
    await createInChunks(bulkCatalog.songs, (chunk) =>
      tx.song.createMany({
        data: chunk.map((song) => ({
          id: song.id,
          title: song.title,
          audioUrl: song.audio,
          thumb: song.thumb,
          duration: song.duration,
          popularity: song.popularity,
        })),
      }),
    );
    await createInChunks(
      bulkCatalog.songs.flatMap((song) =>
        song.artistIds.map((artistId, position) => ({ songId: song.id, artistId, position })),
      ),
      (chunk) => tx.songArtist.createMany({ data: chunk }),
    );
    await createInChunks(bulkCatalog.albums, (chunk) =>
      tx.album.createMany({
        data: chunk.map((album) => ({
          id: album.id,
          title: album.title,
          albumType: albumKind(album.albumType),
          thumb: album.thumb,
          releaseDate: releaseDate(album.releaseDate),
          popularity: album.popularity,
          explore: album.explore,
          newRelease: album.newRelease && isRecentRelease(releaseDate(album.releaseDate)),
        })),
      }),
    );
    await createInChunks(
      bulkCatalog.albums.flatMap((album) =>
        album.artistIds.map((artistId, position) => ({ albumId: album.id, artistId, position })),
      ),
      (chunk) => tx.albumArtist.createMany({ data: chunk }),
    );
    await createInChunks(
      bulkCatalog.albums.flatMap((album) =>
        album.songIds.map((songId, position) => ({ albumId: album.id, songId, position })),
      ),
      (chunk) => tx.albumTrack.createMany({ data: chunk }),
    );
    await createInChunks(bulkCatalog.playlists, (chunk) =>
      tx.playlist.createMany({
        data: chunk.map((playlist) => ({
          id: playlist.id,
          title: playlist.title,
          description: playlist.description,
          thumb: playlist.thumb,
          popularity: playlist.popularity,
          country: playlist.country,
        })),
      }),
    );
    await createInChunks(
      bulkCatalog.playlists.flatMap((playlist) =>
        playlist.artistIds.map((artistId, position) => ({
          playlistId: playlist.id,
          artistId,
          position,
        })),
      ),
      (chunk) => tx.playlistArtist.createMany({ data: chunk }),
    );
    await createInChunks(
      bulkCatalog.playlists.flatMap((playlist) =>
        playlist.songIds.map((songId, position) => ({ playlistId: playlist.id, songId, position })),
      ),
      (chunk) => tx.playlistTrack.createMany({ data: chunk }),
    );
    const curatedYoutube = new Set<string>([
      ...videos.map((video) => video.youtubeId),
      ...westernVideos.map((video) => video.youtubeId),
      ...kpopVideos.map((video) => video.youtubeId),
      ...genreVideos.map((video) => video.youtubeId),
    ]);
    const vietnameseBulk = bulkCatalog.videos.filter(
      (video) => keepVietnameseVideo(video) && !curatedYoutube.has(video.youtubeId),
    );
    await createInChunks(vietnameseBulk, (chunk) =>
      tx.video.createMany({
        data: chunk.map((video) => ({
          id: video.id,
          title: video.title,
          thumb: video.thumb,
          duration: video.duration,
          views: video.views,
          youtubeId: video.youtubeId,
          channelTitle: video.channelTitle,
          explore: true,
        })),
      }),
    );

    const vietnameseVideos = [...videos.map((video) => video.id), ...pickLineVideos(36)];
    await replaceLineVideos(tx, "nhac-viet", vietnameseVideos.slice(0, nhacVietLineCap));
    await replaceLineVideos(tx, "au-my", westernVideos.map((video) => video.id));
    await replaceLineVideos(tx, "k-pop", kpopVideos.map((video) => video.id));
    for (const slug of Object.keys(videosByGenre)) {
      await replaceLineVideos(tx, slug, videoIdsForGenre(slug));
    }

    await fillGenreShelves(tx);

    await tx.homeAlbum.createMany({
      data: bulkCatalog.albums
        .filter((album) => album.explore)
        .slice(0, 16)
        .map((album, index) => ({ albumId: album.id, position: homeAlbumIds.length + index })),
    });
    const bulkPlaylistIds = new Set(bulkCatalog.playlists.map((playlist) => playlist.id));
    const extraHits = ["bulk-electronic", "bulk-pop", "bulk-rock", "bulk-jazz", "bulk-hiphop"].filter(
      (playlistId) => bulkPlaylistIds.has(playlistId),
    );
    await tx.todaysHit.createMany({
      data: extraHits.map((playlistId, index) => ({
        playlistId,
        position: todaysHitIds.length + index,
      })),
    });
    await dropUnsuitableLinks(tx);
  }, { timeout: 120_000 });
}

type CatalogVideo = {
  readonly id: string;
  readonly title: string;
  readonly youtubeId: string;
  readonly channelTitle: string;
  readonly duration: number;
  readonly views: number;
  readonly explore: boolean;
};

async function insertMissingVideos(catalog: readonly CatalogVideo[]): Promise<number> {
  if (catalog.length === 0) return 0;
  const rows = await prisma.video.findMany({
    where: {
      OR: [
        { id: { in: catalog.map((video) => video.id) } },
        { youtubeId: { in: catalog.map((video) => video.youtubeId) } },
      ],
    },
    select: {
      id: true,
      youtubeId: true,
      title: true,
      views: true,
      explore: true,
      channelTitle: true,
      duration: true,
    },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const byYoutube = new Map(rows.map((row) => [row.youtubeId, row]));
  const fresh: CatalogVideo[] = [];
  let changed = 0;
  for (const video of catalog) {
    const existing = byId.get(video.id) ?? byYoutube.get(video.youtubeId);
    if (!existing) {
      fresh.push(video);
      continue;
    }
    const same =
      existing.title === video.title &&
      existing.views === video.views &&
      existing.explore === video.explore &&
      existing.channelTitle === video.channelTitle &&
      existing.duration === video.duration;
    if (same) continue;
    await prisma.video.update({
      where: { id: existing.id },
      data: {
        title: video.title,
        thumb: videoCover(video.youtubeId),
        duration: video.duration,
        views: video.views,
        channelTitle: video.channelTitle,
        explore: video.explore,
      },
    });
    changed += 1;
  }
  if (fresh.length === 0) return changed;
  await prisma.video.createMany({
    data: fresh.map((video) => ({
      id: video.id,
      title: video.title,
      thumb: videoCover(video.youtubeId),
      duration: video.duration,
      views: video.views,
      youtubeId: video.youtubeId,
      channelTitle: video.channelTitle,
      explore: video.explore,
    })),
  });
  return changed + fresh.length;
}

async function rebuildNhacVietLine() {
  const line = await prisma.line.findUnique({ where: { slug: "nhac-viet" }, select: { slug: true } });
  if (!line) return;
  const current = await prisma.lineVideo.findMany({
    where: { lineSlug: "nhac-viet" },
    orderBy: { position: "asc" },
    select: { videoId: true },
  });
  const live = await prisma.video.findMany({
    where: { youtubeId: { in: videos.map((video) => video.youtubeId) } },
    select: { id: true, youtubeId: true },
  });
  const byYoutube = new Map(live.map((row) => [row.youtubeId, row.id]));
  const curated: string[] = [];
  for (const video of videos) {
    const id = byYoutube.get(video.youtubeId);
    if (id) curated.push(id);
  }
  const curatedSet = new Set<string>(curated);
  const rest = current
    .map((row) => row.videoId)
    .filter((id) => !curatedSet.has(id) && !id.startsWith("us") && !id.startsWith("kp"));
  const ordered = [...curated, ...rest].slice(0, nhacVietLineCap);
  await prisma.lineVideo.deleteMany({ where: { lineSlug: "nhac-viet" } });
  await prisma.lineVideo.createMany({
    data: ordered.map((videoId, position) => ({ lineSlug: "nhac-viet", videoId, position })),
  });
}

const catalogById = new Map<string, string>(
  [...videos, ...westernVideos, ...kpopVideos, ...genreVideos].map((video) => [video.id, video.youtubeId]),
);

async function syncLineVideos(slug: string, videoIds: readonly string[]) {
  const line = await prisma.line.findUnique({ where: { slug }, select: { slug: true } });
  if (!line || videoIds.length === 0) return;
  const youtubeIds = videoIds.flatMap((id) => {
    const youtubeId = catalogById.get(id);
    return youtubeId ? [youtubeId] : [];
  });
  const existing = await prisma.video.findMany({
    where: {
      OR: [
        { id: { in: [...videoIds] } },
        ...(youtubeIds.length > 0 ? [{ youtubeId: { in: youtubeIds } }] : []),
      ],
    },
    select: { id: true, youtubeId: true },
  });
  const byId = new Map(existing.map((row) => [row.id, row.id]));
  const byYoutube = new Map(existing.map((row) => [row.youtubeId, row.id]));
  const ordered: string[] = [];
  for (const id of videoIds) {
    const youtubeId = catalogById.get(id);
    const live = byId.get(id) ?? (youtubeId ? byYoutube.get(youtubeId) : undefined);
    if (live && !ordered.includes(live)) ordered.push(live);
  }
  if (ordered.length === 0) return;
  await prisma.lineVideo.deleteMany({ where: { lineSlug: slug } });
  await prisma.lineVideo.createMany({
    data: ordered.map((videoId, position) => ({ lineSlug: slug, videoId, position })),
  });
}

const genreCatalog = [
  { slug: "rap", name: "Rap", color: "#9a3412", type: "genre", sortOrder: 14 },
  { slug: "ballad", name: "Ballad", color: "#be123c", type: "genre", sortOrder: 15 },
  { slug: "rnb", name: "R&B", color: "#4f46e5", type: "genre", sortOrder: 16 },
  { slug: "country", name: "Country", color: "#92400e", type: "genre", sortOrder: 17 },
  { slug: "blues", name: "Blues", color: "#1e3a8a", type: "genre", sortOrder: 18 },
  { slug: "metal", name: "Metal", color: "#7f1d1d", type: "genre", sortOrder: 19 },
  { slug: "latin", name: "Latin", color: "#c2410c", type: "genre", sortOrder: 20 },
  { slug: "reggae", name: "Reggae", color: "#15803d", type: "genre", sortOrder: 21 },
  { slug: "soul", name: "Soul", color: "#6d28d9", type: "genre", sortOrder: 22 },
  { slug: "funk", name: "Funk", color: "#ca8a04", type: "genre", sortOrder: 23 },
  { slug: "indie", name: "Indie", color: "#475569", type: "genre", sortOrder: 24 },
  { slug: "classical", name: "Classical", color: "#334155", type: "genre", sortOrder: 25 },
  { slug: "soundtrack", name: "Soundtrack", color: "#a16207", type: "genre", sortOrder: 26 },
] as const;

const genreLines = [
  { slug: "rap", name: "Rap", color: "#9a3412", sortOrder: 6 },
  { slug: "ballad", name: "Ballad", color: "#be123c", sortOrder: 7 },
  { slug: "rock", name: "Rock", color: "#dc2626", sortOrder: 8 },
  { slug: "rnb", name: "R&B", color: "#4f46e5", sortOrder: 9 },
  { slug: "hiphop", name: "Hip-hop", color: "#ea580c", sortOrder: 10 },
  { slug: "pop", name: "Pop", color: "#db2777", sortOrder: 11 },
  { slug: "electronic", name: "Electronic", color: "#2563eb", sortOrder: 12 },
  { slug: "country", name: "Country", color: "#92400e", sortOrder: 13 },
  { slug: "blues", name: "Blues", color: "#1e3a8a", sortOrder: 14 },
  { slug: "acoustic", name: "Acoustic", color: "#65a30d", sortOrder: 15 },
  { slug: "metal", name: "Metal", color: "#7f1d1d", sortOrder: 16 },
  { slug: "latin", name: "Latin", color: "#c2410c", sortOrder: 17 },
  { slug: "reggae", name: "Reggae", color: "#15803d", sortOrder: 18 },
  { slug: "soul", name: "Soul", color: "#6d28d9", sortOrder: 19 },
  { slug: "funk", name: "Funk", color: "#ca8a04", sortOrder: 20 },
  { slug: "indie", name: "Indie", color: "#475569", sortOrder: 21 },
  { slug: "classical", name: "Classical", color: "#334155", sortOrder: 22 },
  { slug: "soundtrack", name: "Soundtrack", color: "#a16207", sortOrder: 23 },
] as const;

async function dropUnsuitableLinks(tx: Prisma.TransactionClient) {
  const songs = await tx.song.findMany({ select: { id: true, title: true } });
  const dropIds = songs.filter((song) => unsuitableTitle(song.title)).map((song) => song.id);
  for (let index = 0; index < dropIds.length; index += 200) {
    const songId = { in: dropIds.slice(index, index + 200) };
    await tx.playlistTrack.deleteMany({ where: { songId } });
    await tx.lineSong.deleteMany({ where: { songId } });
    await tx.quickPick.deleteMany({ where: { refId: songId } });
    await tx.albumTrack.deleteMany({ where: { songId } });
  }
  const empty = await tx.album.findMany({ where: { tracks: { none: {} } }, select: { id: true } });
  if (empty.length === 0) return;
  const albumId = { in: empty.map((album) => album.id) };
  await tx.homeAlbum.deleteMany({ where: { albumId } });
  await tx.lineAlbum.deleteMany({ where: { albumId } });
  await tx.album.updateMany({ where: { id: albumId }, data: { explore: false, newRelease: false } });
}

export async function ensureCatalogHygiene(): Promise<void> {
  await prisma.$transaction((tx) => dropUnsuitableLinks(tx), { timeout: 60_000 });

  const videos = await prisma.video.findMany({
    select: { id: true, title: true, channelTitle: true },
  });
  const rejected = videos
    .filter((video) => isRejectedVideo(video.title, video.channelTitle))
    .map((video) => video.id);
  if (rejected.length > 0) {
    await prisma.lineVideo.deleteMany({ where: { videoId: { in: rejected } } });
    await prisma.video.updateMany({
      where: { id: { in: rejected }, explore: true },
      data: { explore: false },
    });
  }

  const cutoff = new Date(Date.now() - 18 * 30 * 24 * 60 * 60 * 1000);
  await prisma.album.updateMany({
    where: { newRelease: true, releaseDate: { lt: cutoff } },
    data: { newRelease: false },
  });

  const artists = await prisma.artist.findMany({ select: { id: true, name: true } });
  for (const artist of artists) {
    const name = decodeBasicEntities(artist.name);
    if (name !== artist.name) await prisma.artist.update({ where: { id: artist.id }, data: { name } });
  }

  const albums = await prisma.album.findMany({ select: { id: true, title: true, albumType: true } });
  for (const album of albums) {
    const title = decodeBasicEntities(album.title);
    const albumType = albumKind(album.albumType);
    if (title === album.title && albumType === album.albumType) continue;
    await prisma.album.update({ where: { id: album.id }, data: { title, albumType } });
  }
}

export async function ensureGenreCatalog(): Promise<void> {
  for (const category of genreCatalog) {
    await prisma.category.upsert({
      where: { slug: category.slug },
      create: { ...category },
      update: { name: category.name, color: category.color, type: category.type },
    });
    const subcategory = await prisma.subcategory.findFirst({ where: { categoryId: category.slug } });
    if (!subcategory) {
      await prisma.subcategory.create({
        data: { categoryId: category.slug, name: "Nổi bật", sortOrder: 0 },
      });
    }
  }
  for (const line of genreLines) {
    await prisma.line.upsert({
      where: { slug: line.slug },
      create: { ...line },
      update: { name: line.name, color: line.color },
    });
  }
  for (const slug of Object.keys(videosByGenre)) {
    await syncLineVideos(slug, videoIdsForGenre(slug));
  }
  await prisma.$transaction((tx) => fillGenreShelves(tx), { timeout: 120_000 });
}

export async function ensureCuratedVideos(): Promise<number> {
  const vnAdded = await insertMissingVideos(videos);
  if (vnAdded > 0) await rebuildNhacVietLine();
  const intlAdded = await insertMissingVideos([...westernVideos, ...kpopVideos, ...genreVideos]);
  await syncLineVideos("au-my", westernVideos.map((video) => video.id));
  await syncLineVideos("k-pop", kpopVideos.map((video) => video.id));
  return vnAdded + intlAdded;
}
