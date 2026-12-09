export type ArtistLink = {
  position: number;
  artist: { id: string; name: string };
};

export type LyricLine = {
  t: number;
  text: string;
};

export type SongRecord = {
  id: string;
  title: string;
  audioUrl: string;
  thumb: string;
  duration: number;
  popularity: number;
  artists: ArtistLink[];
  lyrics?: { position: number; atSec: number; text: string }[];
};

export type AlbumRecord = {
  id: string;
  title: string;
  albumType: string;
  thumb: string;
  releaseDate: Date;
  popularity: number;
  artists: ArtistLink[];
  tracks?: { position: number; song: SongRecord }[];
};

export type PlaylistRecord = {
  id: string;
  title: string;
  description: string;
  thumb: string;
  popularity: number;
  artists: ArtistLink[];
  tracks?: { position: number; song: SongRecord }[];
};

export type VideoRecord = {
  id: string;
  title: string;
  thumb: string;
  duration: number;
  views: number;
  youtubeId: string;
  channelTitle: string;
};

export function artistNames(links: ArtistLink[]): string[] {
  return [...links]
    .sort((a, b) => a.position - b.position)
    .map((link) => link.artist.name);
}

export function songCard(song: SongRecord) {
  return {
    type: "song" as const,
    id: song.id,
    title: song.title,
    subtitle: artistNames(song.artists).join(", "),
    thumbnails: [song.thumb],
    thumb: song.thumb,
    artists: artistNames(song.artists),
    popularity: song.popularity,
    duration: song.duration,
  };
}

export function albumCard(album: AlbumRecord) {
  return {
    type: "album" as const,
    id: album.id,
    slug: album.id,
    title: album.title,
    subtitle: artistNames(album.artists).join(", "),
    thumbnails: [album.thumb],
    thumb: album.thumb,
    albumType: album.albumType,
    artists: artistNames(album.artists),
    popularity: album.popularity,
  };
}

export function playlistCard(playlist: PlaylistRecord) {
  return {
    type: "playlist" as const,
    id: playlist.id,
    slug: playlist.id,
    title: playlist.title,
    subtitle: playlist.description,
    thumbnails: [playlist.thumb],
    thumb: playlist.thumb,
    artists: artistNames(playlist.artists),
    popularity: playlist.popularity,
  };
}

export function videoCard(video: VideoRecord) {
  return {
    type: "video" as const,
    id: video.id,
    title: video.title,
    name: video.title,
    subtitle: video.channelTitle,
    thumbnails: [video.thumb],
    thumb: video.thumb,
    views: video.views,
    duration: video.duration,
    videoId: video.youtubeId,
    channelTitle: video.channelTitle,
    popularity: video.views,
  };
}

export function lyricLines(song: Pick<SongRecord, "lyrics">): LyricLine[] {
  return [...(song.lyrics ?? [])]
    .sort((a, b) => a.position - b.position)
    .filter((line) => line.text.trim().length > 0 && Number.isFinite(line.atSec))
    .map((line) => ({ t: line.atSec, text: line.text }));
}

export function track(song: SongRecord) {
  return {
    id: song.id,
    title: song.title,
    thumbnails: [song.thumb],
    duration: song.duration,
    audioUrl: song.audioUrl,
    audioType: "audio/mpeg",
    artists: artistNames(song.artists).length
      ? artistNames(song.artists)
      : ["Không rõ nghệ sĩ"],
    popularity: song.popularity,
    lyrics: lyricLines(song),
  };
}

export function orderedSongs(
  rows: { position: number; song: SongRecord }[] | undefined,
): SongRecord[] {
  return [...(rows ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((row) => row.song);
}

export function collectionStats(songs: SongRecord[]) {
  return {
    songCount: songs.length,
    duration: songs.reduce((total, song) => total + song.duration, 0),
  };
}
