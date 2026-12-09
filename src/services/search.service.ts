import { prisma } from "../lib/prisma";
import {
  albumCard,
  playlistCard,
  songCard,
  videoCard,
  type ArtistLink,
} from "../serializers/media";

function matches(query: string, ...parts: string[]): boolean {
  return parts.some((part) => part.toLowerCase().includes(query));
}

function artistLinks(
  parentId: string,
  links: { parentId: string; artistId: string; position: number }[],
  names: Map<string, string>,
): ArtistLink[] {
  return links
    .filter((link) => link.parentId === parentId)
    .sort((a, b) => a.position - b.position)
    .map((link) => ({
      position: link.position,
      artist: { id: link.artistId, name: names.get(link.artistId) ?? "" },
    }));
}

export async function searchSuggestions(rawQuery: string, perType = 6) {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return { suggestions: [], completed: [] };

  const [songs, songLinks, albums, albumLinks, playlists, playlistLinks, artists, videos] =
    await Promise.all([
      prisma.song.findMany(),
      prisma.songArtist.findMany(),
      prisma.album.findMany(),
      prisma.albumArtist.findMany(),
      prisma.playlist.findMany(),
      prisma.playlistArtist.findMany(),
      prisma.artist.findMany(),
      prisma.video.findMany(),
    ]);

  const names = new Map(artists.map((artist) => [artist.id, artist.name]));
  const songArtists = songLinks.map((link) => ({
    parentId: link.songId,
    artistId: link.artistId,
    position: link.position,
  }));
  const albumArtists = albumLinks.map((link) => ({
    parentId: link.albumId,
    artistId: link.artistId,
    position: link.position,
  }));
  const playlistArtists = playlistLinks.map((link) => ({
    parentId: link.playlistId,
    artistId: link.artistId,
    position: link.position,
  }));

  const songHits = songs.filter((song) =>
    matches(query, song.title, ...artistLinks(song.id, songArtists, names).map((link) => link.artist.name)),
  );
  const albumHits = albums.filter((album) =>
    matches(query, album.title, ...artistLinks(album.id, albumArtists, names).map((link) => link.artist.name)),
  );
  const playlistHits = playlists.filter((playlist) =>
    matches(
      query,
      playlist.title,
      playlist.description,
      ...artistLinks(playlist.id, playlistArtists, names).map((link) => link.artist.name),
    ),
  );
  const videoHits = videos.filter((video) => matches(query, video.title, video.channelTitle));

  const suggestions = [
    ...songHits.map((song) => song.title),
    ...albumHits.map((album) => album.title),
    ...playlistHits.map((playlist) => playlist.title),
    ...videoHits.map((video) => video.title),
  ].filter((title, index, all) => all.indexOf(title) === index).slice(0, 8);

  const completed = [
    ...songHits.slice(0, perType).map((song) =>
      songCard({ ...song, artists: artistLinks(song.id, songArtists, names) }),
    ),
    ...albumHits.slice(0, perType).map((album) =>
      albumCard({ ...album, artists: artistLinks(album.id, albumArtists, names) }),
    ),
    ...playlistHits.slice(0, perType).map((playlist) =>
      playlistCard({ ...playlist, artists: artistLinks(playlist.id, playlistArtists, names) }),
    ),
    ...videoHits.slice(0, perType).map(videoCard),
  ];

  return { suggestions, completed };
}
