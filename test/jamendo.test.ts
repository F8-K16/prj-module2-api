import { describe, expect, it } from "vitest";
import { lyricCues, mapJamendoTracks, type JamendoTrack } from "../src/data/jamendo-map";

function track(overrides: Partial<JamendoTrack> = {}): JamendoTrack {
  return {
    id: "100",
    name: "Open Window",
    duration: 180,
    artist_id: "9",
    artist_name: "North Lane",
    album_id: "50",
    album_name: "Daylight",
    license_ccurl: "https://creativecommons.org/licenses/by-nc-sa/3.0/",
    releasedate: "2020-05-01",
    image: "https://usercontent.jamendo.com/example.jpg",
    audio: "https://prod-1.storage.jamendo.com/?trackid=100&format=mp32",
    lyrics: "First line\nSecond line",
    musicinfo: { vocalinstrumental: "vocal", lang: "en" },
    ...overrides,
  };
}

describe("jamendo vocal mapping", () => {
  it("keeps licensed vocal tracks that have lyrics and drops the rest", () => {
    const mapped = mapJamendoTracks(
      [
        track(),
        track({ id: "101", name: "No Words", lyrics: "   " }),
        track({ id: "102", license_ccurl: "https://example.com/all-rights" }),
        track({ id: "103", musicinfo: { vocalinstrumental: "instrumental", lang: "en" }, lyrics: "Hummed" }),
        track({ id: "104", audio: "http://insecure.example/a.mp3" }),
      ],
      [
        track({ id: "200", name: "Mưa", artist_id: "8", artist_name: "Sông", album_id: "70", album_name: "Mưa", lyrics: "Dòng một\nDòng hai", musicinfo: { vocalinstrumental: "vocal", lang: "vi" } }),
        track({ id: "201", name: "Mưa nhẹ", artist_id: "18", artist_name: "Lan", album_id: "71", album_name: "Mưa nhẹ", lyrics: "", musicinfo: { vocalinstrumental: "vocal", lang: "" } }),
        track({ id: "202", name: "Window", artist_id: "19", artist_name: "Other", album_id: "72", album_name: "Window", lyrics: "", musicinfo: { vocalinstrumental: "vocal", lang: "en" } }),
      ],
    );
    expect(mapped.songs.map((song) => song.id)).toEqual(["jm-100", "jm-200", "jm-201"]);
    expect(mapped.songs[0]?.shelf).toBe("au-my");
    expect(mapped.songs[1]?.shelf).toBe("nhac-viet");
    expect(mapped.songs[0]?.genres).toEqual([]);
    expect(mapped.songs[0]?.languageShelf).toBe(true);
    expect(mapped.songs[0]?.lyrics.map((line) => line.text)).toEqual(["First line", "Second line"]);
    expect(mapped.artists.map((artist) => artist.name).sort()).toEqual(["Lan", "North Lane", "Sông"]);
    expect(mapped.albums).toHaveLength(3);
    expect(mapped.albums.every((album) => album.albumType === "Single")).toBe(true);
  });

  it("drops remixes and explicit titles, and decodes artist names", () => {
    const mapped = mapJamendoTracks(
      [
        track({ id: "110", name: "I want you (pop rock remix)" }),
        track({ id: "111", name: "Pornstar" }),
        track({
          id: "112",
          name: "Daylight",
          artist_id: "12",
          artist_name: "John Dada &amp; the Weathermen",
          album_id: "80",
          album_name: "Day &amp; Night",
        }),
      ],
      [],
    );
    expect(mapped.songs.map((song) => song.id)).toEqual(["jm-112"]);
    expect(mapped.artists[0]?.name).toBe("John Dada & the Weathermen");
    expect(mapped.albums[0]?.title).toBe("Day & Night");
    expect(mapped.albums[0]?.albumType).toBe("Single");
  });

  it("keeps more than a dozen vocal tracks when each artist is distinct", () => {
    const tracks = Array.from({ length: 20 }, (_, index) =>
      track({
        id: String(300 + index),
        artist_id: String(1000 + index),
        artist_name: `Artist ${index}`,
        album_id: String(5000 + index),
        album_name: `Album ${index}`,
      }),
    );
    const mapped = mapJamendoTracks(tracks, []);
    expect(mapped.songs).toHaveLength(20);
    expect(mapped.songs.every((song) => song.shelf === "au-my")).toBe(true);
  });

  it("keeps a rap tag and ignores the word trap in the title", () => {
    const mapped = mapJamendoTracks(
      [
        track({
          id: "401",
          name: "Little Trap Lake",
          musicinfo: {
            vocalinstrumental: "vocal",
            lang: "en",
            tags: { genres: ["rap", "hiphop"], vartags: ["acoustic", "ballad", "emotional"] },
          },
        }),
        track({
          id: "402",
          name: "Trap Door",
          artist_id: "11",
          artist_name: "Other",
          album_id: "51",
        }),
      ],
      [],
    );
    expect(mapped.songs.find((song) => song.id === "jm-401")?.genres).toEqual(["rap", "ballad"]);
    expect(mapped.songs.find((song) => song.id === "jm-402")?.genres).toEqual([]);
  });

  it("spreads plain lyrics across the duration", () => {
    const cues = lyricCues("One\nTwo", 100);
    expect(cues).toHaveLength(2);
    expect(cues[0]?.t).toBeLessThan(cues[1]?.t ?? 0);
    expect(cues[1]?.t).toBeLessThan(100);
  });
});
