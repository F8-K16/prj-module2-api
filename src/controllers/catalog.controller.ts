import { asyncRoute, readLimit, readQueryString, userIdFrom } from "../lib/http";
import { optionalUserId } from "./library.controller";
import { libraryFlags } from "../services/library.service";
import {
  exploreMeta,
  getAlbum,
  getArtist,
  getCategory,
  getMood,
  getPlaylist,
  getSong,
  getVideo,
  listRelatedSongs,
  listRelatedVideos,
  lineAlbums,
  linePlaylists,
  lineSongs,
  lineVideos,
  listCategories,
  listChartArtists,
  listChartVideos,
  listCountries,
  listExploreAlbums,
  listExploreVideos,
  listHomeAlbums,
  listLines,
  listMoods,
  listMoodVideos,
  listNewReleases,
  listPlaylistsByCountry,
  listQuickPicks,
  listSongShelf,
  listTodaysHits,
  recentPlays,
} from "../services/catalog.service";

export const moods = asyncRoute(async (_req, res) => {
  res.json(await listMoods());
});

export const moodDetails = asyncRoute(async (req, res) => {
  res.json(await getMood(readQueryString(req.params.slug)));
});

export const moodVideos = asyncRoute(async (req, res) => {
  res.json(await listMoodVideos(readQueryString(req.params.slug)));
});

export const quickPicks = asyncRoute(async (req, res) => {
  const mood = readQueryString(req.query.mood);
  res.json(await listQuickPicks(mood.length > 0 ? mood : undefined));
});

export const personalized = asyncRoute(async (req, res) => {
  res.json(await recentPlays(userIdFrom(res), readLimit(req.query.limit, 12)));
});

export const albumsForYou = asyncRoute(async (_req, res) => {
  res.json(await listHomeAlbums());
});

export const songsForYou = asyncRoute(async (req, res) => {
  res.json(await listSongShelf(readLimit(req.query.limit, 36, 60)));
});

export const todaysHits = asyncRoute(async (_req, res) => {
  res.json(await listTodaysHits());
});

export const playlistsByCountry = asyncRoute(async (req, res) => {
  res.json(await listPlaylistsByCountry(readQueryString(req.query.country) || "VN"));
});

export const exploreAlbums = asyncRoute(async (_req, res) => {
  res.json(await listExploreAlbums());
});

export const exploreNewReleases = asyncRoute(async (_req, res) => {
  res.json(await listNewReleases());
});

export const exploreMetaHandler = asyncRoute(async (_req, res) => {
  res.json(await exploreMeta());
});

export const exploreVideos = asyncRoute(async (_req, res) => {
  res.json(await listExploreVideos());
});

export const countries = asyncRoute(async (_req, res) => {
  res.json(await listCountries());
});

export const chartVideos = asyncRoute(async (req, res) => {
  res.json(await listChartVideos(readQueryString(req.query.country) || "VN"));
});

export const chartArtists = asyncRoute(async (req, res) => {
  res.json(await listChartArtists(readQueryString(req.query.country) || "VN"));
});

export const artistDetails = asyncRoute(async (req, res) => {
  res.json(await getArtist(readQueryString(req.params.id)));
});

export const categories = asyncRoute(async (_req, res) => {
  res.json(await listCategories());
});

export const categoryDetails = asyncRoute(async (req, res) => {
  res.json(await getCategory(readQueryString(req.params.slug)));
});

export const lines = asyncRoute(async (_req, res) => {
  res.json(await listLines());
});

export const lineSongList = asyncRoute(async (req, res) => {
  res.json(await lineSongs(readQueryString(req.params.slug)));
});

export const linePlaylistList = asyncRoute(async (req, res) => {
  res.json(await linePlaylists(readQueryString(req.params.slug)));
});

export const lineVideoList = asyncRoute(async (req, res) => {
  res.json(await lineVideos(readQueryString(req.params.slug)));
});

export const lineAlbumList = asyncRoute(async (req, res) => {
  res.json(await lineAlbums(readQueryString(req.params.slug)));
});

export const playlistDetails = asyncRoute(async (req, res) => {
  res.json(await getPlaylist(readQueryString(req.params.slug), readLimit(req.query.limit, 50)));
});

export const albumDetails = asyncRoute(async (req, res) => {
  const album = await getAlbum(readQueryString(req.params.slug), readLimit(req.query.limit, 50));
  const flags = await libraryFlags(optionalUserId(res), "album", album.id);
  res.json({ ...album, ...flags });
});

export const songDetails = asyncRoute(async (req, res) => {
  const song = await getSong(readQueryString(req.params.id));
  const flags = await libraryFlags(optionalUserId(res), "song", song.id);
  res.json({ ...song, ...flags });
});

export const songRelated = asyncRoute(async (req, res) => {
  res.json(
    await listRelatedSongs(
      readQueryString(req.params.id),
      readQueryString(req.query.cursor),
      readLimit(req.query.limit, 24, 40),
    ),
  );
});

export const videoDetails = asyncRoute(async (req, res) => {
  const video = await getVideo(readQueryString(req.params.id));
  const flags = await libraryFlags(optionalUserId(res), "video", video.id);
  res.json({ ...video, ...flags });
});

export const videoRelated = asyncRoute(async (req, res) => {
  res.json(
    await listRelatedVideos(
      readQueryString(req.params.id),
      readQueryString(req.query.cursor),
      readLimit(req.query.limit, 24, 40),
    ),
  );
});
