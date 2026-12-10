export type AudiusShelf = "nhac-viet" | "au-my";

export type AudiusTrack = {
  id?: unknown;
  title?: unknown;
  duration?: unknown;
  genre?: unknown;
  play_count?: unknown;
  is_streamable?: unknown;
  is_stream_gated?: unknown;
  release_date?: unknown;
  cover_original_song_title?: unknown;
  cover_original_artist?: unknown;
  artwork?: unknown;
  user?: { id?: unknown; name?: unknown };
};

export type MappedAudiusSong = {
  id: string;
  title: string;
  artistName: string;
  artistId: string;
  duration: number;
  popularity: number;
  thumb: string;
  audio: string;
  shelf: AudiusShelf;
  lineSlug: string;
  albumId: string;
  albumTitle: string;
  releaseDate: string;
};

export type MappedAudius = {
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
  songs: MappedAudiusSong[];
};

const PER_GENRE = 24;
const PER_ARTIST = 2;

const dumpTitle =
  /remix|type beats?|\bbeats?\b|instrumental|karaoke|playlist|nonstop|dailymotion|liên khúc|lien khuc|nhạc trẻ|nhac tre|full album|\bmix\b|dj set|nightcore|sped up|slowed|tiktok|hay nhất|top\s*\d+/i;

const genreLine: Record<string, string> = {
  Pop: "pop",
  "Hip-Hop/Rap": "hiphop",
  Rock: "rock",
  Alternative: "indie",
  "R&B/Soul": "rnb",
  Electronic: "electronic",
  Jazz: "jazz",
  Country: "country",
  Latin: "latin",
  Folk: "acoustic",
  Metal: "metal",
  Blues: "blues",
  Classical: "classical",
  Soundtrack: "soundtrack",
};

function text(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function artworkUrl(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const art = value as Record<string, unknown>;
  const candidate = text(art["480x480"]) || text(art["150x150"]);
  return candidate.startsWith("https://") ? candidate : "";
}

function releaseDate(value: unknown): string {
  const raw = text(value);
  return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : "2010-01-01";
}

export function streamUrl(id: string): string {
  return `https://api.audius.co/v1/tracks/${encodeURIComponent(id)}/stream?app_name=prj-module2`;
}

function usable(track: AudiusTrack): MappedAudiusSong | null {
  const id = text(track.id);
  const title = text(track.title).slice(0, 140);
  const artistName = text(track.user?.name).slice(0, 80);
  const artistKey = text(track.user?.id);
  const lineSlug = genreLine[text(track.genre)] ?? "";
  const duration = typeof track.duration === "number" ? Math.round(track.duration) : Number(track.duration);
  const thumb = artworkUrl(track.artwork);
  if (!id || !title || !artistName || !artistKey || !lineSlug || !thumb) return null;
  if (track.is_streamable !== true || track.is_stream_gated === true) return null;
  if (text(track.cover_original_song_title) || text(track.cover_original_artist)) return null;
  if (!Number.isFinite(duration) || duration < 90 || duration > 420) return null;
  if (dumpTitle.test(title) || dumpTitle.test(artistName)) return null;
  const plays = typeof track.play_count === "number" ? track.play_count : Number(track.play_count);
  return {
    id: `ad-${id}`,
    title,
    artistName,
    artistId: `ada-${artistKey}`,
    duration,
    popularity: Number.isFinite(plays) ? Math.min(Math.round(plays), 2_000_000) : 0,
    thumb,
    audio: streamUrl(id),
    shelf: "au-my",
    lineSlug,
    albumId: `adal-${artistKey}`,
    albumTitle: artistName,
    releaseDate: releaseDate(track.release_date),
  };
}

export function mapAudiusTracks(groups: AudiusTrack[][]): MappedAudius {
  const picked: MappedAudiusSong[] = [];
  const seen = new Set<string>();
  const perArtist = new Map<string, number>();
  const perLine = new Map<string, number>();
  for (const group of groups) {
    for (const raw of group) {
      const song = usable(raw);
      if (!song || seen.has(song.id)) continue;
      if ((perLine.get(song.lineSlug) ?? 0) >= PER_GENRE) continue;
      if ((perArtist.get(song.artistId) ?? 0) >= PER_ARTIST) continue;
      seen.add(song.id);
      perLine.set(song.lineSlug, (perLine.get(song.lineSlug) ?? 0) + 1);
      perArtist.set(song.artistId, (perArtist.get(song.artistId) ?? 0) + 1);
      picked.push(song);
    }
  }

  const artists = new Map<string, string>();
  for (const song of picked) artists.set(song.artistId, song.artistName);

  const albums = new Map<string, MappedAudius["albums"][number]>();
  for (const song of picked) {
    const album = albums.get(song.albumId) ?? {
      id: song.albumId,
      title: song.albumTitle,
      albumType: "Single",
      artistIds: [song.artistId],
      songIds: [],
      releaseDate: song.releaseDate,
      popularity: song.popularity,
      thumb: song.thumb,
    };
    album.songIds.push(song.id);
    album.albumType = album.songIds.length > 1 ? "Album" : "Single";
    if (song.popularity > album.popularity) album.popularity = song.popularity;
    albums.set(song.albumId, album);
  }

  return {
    artists: [...artists.entries()].map(([id, name]) => ({ id, name })),
    albums: [...albums.values()],
    songs: picked,
  };
}
