import { Router } from "express";
import {
  albumDetails,
  albumsForYou,
  artistDetails,
  categories,
  categoryDetails,
  chartArtists,
  chartVideos,
  countries,
  exploreAlbums,
  exploreMetaHandler,
  exploreNewReleases,
  exploreVideos,
  lineAlbumList,
  linePlaylistList,
  lineSongList,
  lineVideoList,
  lines,
  moodDetails,
  moods,
  moodVideos,
  personalized,
  playlistDetails,
  playlistsByCountry,
  quickPicks,
  songDetails,
  songRelated,
  songsForYou,
  todaysHits,
  videoDetails,
  videoRelated,
} from "../controllers/catalog.controller";
import { optionalAuth, requireAuth } from "../middleware/auth";

export const catalogRoutes = Router();

catalogRoutes.get("/home/personalized", requireAuth, personalized);
catalogRoutes.get("/home/albums-for-you", albumsForYou);
catalogRoutes.get("/home/songs", songsForYou);
catalogRoutes.get("/home/todays-hits", todaysHits);
catalogRoutes.get("/moods", moods);
catalogRoutes.get("/moods/:slug/videos", moodVideos);
catalogRoutes.get("/moods/:slug", moodDetails);
catalogRoutes.get("/quick-picks", quickPicks);
catalogRoutes.get("/playlists/by-country", playlistsByCountry);
catalogRoutes.get("/playlists/details/:slug", playlistDetails);
catalogRoutes.get("/explore/albums", exploreAlbums);
catalogRoutes.get("/explore/meta", exploreMetaHandler);
catalogRoutes.get("/explore/videos", exploreVideos);
catalogRoutes.get("/explore/new-releases", exploreNewReleases);
catalogRoutes.get("/charts/countries", countries);
catalogRoutes.get("/charts/videos", chartVideos);
catalogRoutes.get("/charts/top-artists", chartArtists);
catalogRoutes.get("/artists/:id", artistDetails);
catalogRoutes.get("/categories", categories);
catalogRoutes.get("/categories/:slug", categoryDetails);
catalogRoutes.get("/lines", lines);
catalogRoutes.get("/lines/:slug/songs", lineSongList);
catalogRoutes.get("/lines/:slug/playlists", linePlaylistList);
catalogRoutes.get("/lines/:slug/videos", lineVideoList);
catalogRoutes.get("/lines/:slug/albums", lineAlbumList);
catalogRoutes.get("/albums/details/:slug", optionalAuth, albumDetails);
catalogRoutes.get("/songs/details/:id/related", songRelated);
catalogRoutes.get("/songs/details/:id", optionalAuth, songDetails);
catalogRoutes.get("/videos/details/:id/related", videoRelated);
catalogRoutes.get("/videos/details/:id", optionalAuth, videoDetails);
