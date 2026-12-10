import { describe, expect, it } from "vitest";
import { mapAudiusTracks, type AudiusTrack } from "../src/data/audius-map";

function track(overrides: Partial<AudiusTrack> = {}): AudiusTrack {
  return {
    id: "abc",
    title: "Paper Street",
    duration: 180,
    genre: "Pop",
    play_count: 1200,
    is_streamable: true,
    artwork: { "480x480": "https://cdn.example/cover.jpg" },
    user: { id: "user1", name: "North Lane" },
    ...overrides,
  };
}

describe("audius mapping", () => {
  it("keeps streamable original tracks and drops rips, covers, and mixes", () => {
    const mapped = mapAudiusTracks([
      [
        track(),
        track({ id: "beat", title: "Night Drive Type Beat", user: { id: "user2", name: "Loop Lab" } }),
        track({ id: "mix", title: "Nonstop Việt Mix", genre: "Electronic", user: { id: "user3", name: "Dump" } }),
        track({ id: "cover", title: "Hit Different", cover_original_artist: "SZA", user: { id: "user4", name: "Cover" } }),
        track({ id: "gated", is_stream_gated: true, user: { id: "user5", name: "Closed" } }),
        track({ id: "short", duration: 40, user: { id: "user6", name: "Short" } }),
      ],
    ]);
    expect(mapped.songs.map((song) => song.id)).toEqual(["ad-abc"]);
    expect(mapped.songs[0]?.audio).toContain("/tracks/abc/stream?app_name=prj-module2");
    expect(mapped.songs[0]?.lineSlug).toBe("pop");
    expect(mapped.artists[0]?.name).toBe("North Lane");
    expect(mapped.albums[0]?.albumType).toBe("Single");
  });

  it("caps tracks per artist", () => {
    const rows = ["a", "b", "c"].map((id) => track({ id, title: `Song ${id}` }));
    const mapped = mapAudiusTracks([rows]);
    expect(mapped.songs).toHaveLength(2);
    expect(mapped.albums[0]?.albumType).toBe("Album");
  });
});
