import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { seedDatabase } from "../src/data/seed-db";
import { prisma } from "../src/lib/prisma";
import { hashToken } from "../src/lib/tokens";

const app = createApp();

beforeAll(async () => {
  await seedDatabase();
});

describe("catalog", () => {
  it("serves home, explore, and detail shapes the frontend reads", async () => {
    const moods = await request(app).get("/moods");
    expect(moods.status).toBe(200);
    expect(moods.body.items[0]).toMatchObject({ slug: "chill", name: "Thư giãn" });

    const picks = await request(app).get("/quick-picks");
    expect(picks.status).toBe(200);
    expect(Array.isArray(picks.body)).toBe(true);
    expect(picks.body[0]).toMatchObject({
      type: "video",
      id: "v1",
      thumbnails: [expect.any(String)],
      artists: ["Sơn Tùng M-TP Official"],
    });
    expect(picks.body.every((item: { type: string }) => item.type === "video")).toBe(true);

    const moodPicks = await request(app).get("/quick-picks?mood=party");
    expect(moodPicks.body.some((item: { id: string }) => item.id === "party-mix")).toBe(true);

    const loveVideos = await request(app).get("/moods/love/videos");
    expect(loveVideos.status).toBe(200);
    expect(loveVideos.body.length).toBeGreaterThan(0);
    expect(loveVideos.body.every((item: { type: string }) => item.type === "video")).toBe(true);
    expect(loveVideos.body.some((item: { title: string }) => /yêu|love/i.test(item.title))).toBe(true);

    const partyVideos = await request(app).get("/moods/party/videos");
    expect(partyVideos.body.some((item: { videoId: string }) => item.videoId === "KIvToUOc2Tc")).toBe(true);

    const chillVideos = await request(app).get("/moods/chill/videos");
    expect(chillVideos.body.some((item: { id: string }) => item.id === "v4")).toBe(true);

    const jazzVideos = await request(app).get("/moods/jazz/videos");
    expect(jazzVideos.body).toEqual([]);

    expect((await request(app).get("/moods/khong-co/videos")).status).toBe(404);

    const albums = await request(app).get("/home/albums-for-you");
    expect(albums.body[0].albumType).toBeTruthy();
    expect(albums.body[0].slug).toBeTruthy();

    const meta = await request(app).get("/explore/meta");
    expect(meta.body.categories.length).toBeGreaterThan(0);
    expect(meta.body.lines.length).toBeGreaterThan(0);

    const playlist = await request(app).get("/playlists/details/nhac-viet?limit=50");
    expect(playlist.body.songCount).toBeGreaterThan(0);
    expect(playlist.body.tracks[0].artists.join(", ")).toContain("Medos");
    expect(playlist.body.albumType).toBeUndefined();

    const album = await request(app).get("/albums/details/another-day");
    expect(album.body.albumType).toBe("Album");
    expect(album.body.tracks[0].audioUrl).toContain("archive.org");

    const shelf = await request(app).get("/home/songs");
    expect(shelf.status).toBe(200);
    expect(shelf.body).toEqual([]);

    const song = await request(app).get("/songs/details/s1");
    expect(song.body.audioUrl).toBeTruthy();
    expect(song.body.artists).toContain("Medos");
    expect(song.body.lyrics).toEqual([]);
    expect(song.body.album.tracks[0].lyrics).toEqual([]);
    expect(song.body.album.tracks.length).toBeGreaterThan(0);
    expect(song.body.related.length).toBeGreaterThan(8);

    const sameArtist = await request(app).get("/songs/details/s5");
    expect(
      sameArtist.body.related.some((item: { artists: string[] }) => item.artists.includes("ProleteR")),
    ).toBe(true);
    expect(sameArtist.body.related.length).toBe(16);
    expect(sameArtist.body.relatedNext).toEqual(expect.any(String));
    const moreSongs = await request(app).get(
      `/songs/details/s5/related?cursor=${encodeURIComponent(sameArtist.body.relatedNext)}&limit=10`,
    );
    expect(moreSongs.status).toBe(200);
    expect(moreSongs.body.items.length).toBeGreaterThan(0);
    const songIds = new Set(sameArtist.body.related.map((item: { id: string }) => item.id));
    expect(moreSongs.body.items.every((item: { id: string }) => !songIds.has(item.id))).toBe(true);
    expect(await request(app).get("/songs/details/s5/related?cursor=nope")).toMatchObject({ status: 400 });
    expect(await request(app).get("/songs/details/missing-song/related")).toMatchObject({ status: 404 });

    const exploreVideos = await request(app).get("/explore/videos");
    expect(exploreVideos.body.items.length).toBeGreaterThan(20);
    expect(exploreVideos.body.items[0].videoId).toBe("Llw9Q6akRo4");
    expect(
      exploreVideos.body.items.every(
        (item: { id: string; title: string; videoId: string }) =>
          item.videoId !== "kJQP7kiw5Fk" &&
          !item.id.startsWith("us") &&
          !item.id.startsWith("kp") &&
          !/lyrics?\s+video|\bmv\s+lyrics\b|\bmaking\b|\bremix\b/i.test(item.title),
      ),
    ).toBe(true);

    const hiphop = await request(app).get("/playlists/details/bulk-hiphop?limit=80");
    expect(hiphop.status).toBe(200);
    expect(
      hiphop.body.tracks.every((track: { title: string }) => !/\b(?:porn\w*|fuck\w*)\b|\bremix\b/i.test(track.title)),
    ).toBe(true);

    const fresh = await request(app).get("/explore/new-releases");
    const stale = ["curses", "talk-to-me", "blueberry-hill", "vice-versa", "layers", "dexter-selection", "made-in-vietnam", "rural-memory"];
    expect(fresh.body.items.some((album: { id: string }) => stale.includes(album.id))).toBe(false);

    const video = await request(app).get("/videos/details/v1");
    expect(video.body.videoId).toBe("Llw9Q6akRo4");
    expect(video.body.channelTitle).toBe("Sơn Tùng M-TP Official");
    expect(video.body.related.length).toBe(16);
    expect(video.body.relatedNext).toEqual(expect.any(String));
    expect(
      video.body.related.every(
        (item: { id: string; videoId: string }) =>
          item.videoId !== "kJQP7kiw5Fk" && !item.id.startsWith("us") && !item.id.startsWith("kp"),
      ),
    ).toBe(true);
    const moreVideos = await request(app).get(
      `/videos/details/v1/related?cursor=${encodeURIComponent(video.body.relatedNext)}&limit=10`,
    );
    expect(moreVideos.status).toBe(200);
    expect(
      moreVideos.body.items.every(
        (item: { id: string; videoId: string }) =>
          item.videoId !== "kJQP7kiw5Fk" && !item.id.startsWith("us") && !item.id.startsWith("kp"),
      ),
    ).toBe(true);
    const videoIds = new Set(video.body.related.map((item: { id: string }) => item.id));
    expect(moreVideos.body.items.every((item: { id: string }) => !videoIds.has(item.id))).toBe(true);

    const westernVideo = await request(app).get("/videos/details/us1");
    expect(westernVideo.body.title).toBe("Anti-Hero");
    expect(westernVideo.body.related.length).toBeGreaterThan(8);
    expect(westernVideo.body.related.every((item: { id: string }) => item.id.startsWith("us"))).toBe(true);

    const countries = await request(app).get("/charts/countries");
    expect(countries.body.countries.map((country: { code: string }) => country.code)).toEqual([
      "VN",
      "US",
      "KR",
    ]);

    const chartVideos = await request(app).get("/charts/videos?country=VN");
    expect(chartVideos.body.kind).toBe("video");
    expect(chartVideos.body.items[0]).toMatchObject({ rank: 1, type: "video", id: "v1" });

    const usChart = await request(app).get("/charts/videos?country=US");
    expect(usChart.body.kind).toBe("video");
    expect(usChart.body.items.length).toBeGreaterThan(8);
    expect(usChart.body.items.every((item: { id: string }) => item.id.startsWith("us"))).toBe(true);
    const krChart = await request(app).get("/charts/videos?country=KR");
    expect(krChart.body.kind).toBe("video");
    expect(krChart.body.items.length).toBeGreaterThan(8);
    expect(krChart.body.items.every((item: { id: string }) => item.id.startsWith("kp"))).toBe(true);

    const charts = await request(app).get("/charts/top-artists?country=VN");
    expect(charts.body.items[0].rank).toBe(1);
    expect(charts.body.items[0].name).not.toBe("ProleteR");
    const chartArtist = await request(app).get(`/artists/${charts.body.items[0].artistId}`);
    expect(chartArtist.status).toBe(200);
    expect(chartArtist.body.videos.length).toBeGreaterThan(0);

    const proleter = await request(app).get("/artists/proleter");
    expect(proleter.body.name).toBe("ProleteR");
    expect(proleter.body.songs.length).toBeGreaterThan(0);
    expect(proleter.body.songs[0].audioUrl).toEqual(expect.any(String));
    expect(proleter.body.albums.map((album: { id: string }) => album.id)).toContain("curses");
    expect((await request(app).get("/artists/khong-co")).status).toBe(404);

    const category = await request(app).get("/categories/netlabel");
    expect(category.body.subcategories[0].playlists.length).toBeGreaterThan(0);

    const line = await request(app).get("/lines/k-pop/songs");
    expect(line.body.items).toEqual([]);
    const lineVideos = await request(app).get("/lines/k-pop/videos");
    expect(lineVideos.body.items.length).toBeGreaterThan(8);
    expect(lineVideos.body.items.every((item: { id: string }) => item.id.startsWith("kp"))).toBe(true);
    const westernLine = await request(app).get("/lines/au-my/videos");
    expect(westernLine.body.items.length).toBeGreaterThan(8);
    expect(westernLine.body.items[0]).toMatchObject({ type: "video", id: "us1", videoId: "b1kbLwvqugk" });
    const vietnamVideos = await request(app).get("/lines/nhac-viet/videos");
    expect(vietnamVideos.body.items.length).toBeGreaterThan(8);
    expect(vietnamVideos.body.items[0]).toMatchObject({ type: "video", videoId: "Llw9Q6akRo4" });

    const rapVideos = await request(app).get("/lines/rap/videos");
    const rapIds = rapVideos.body.items.map((item: { id: string }) => item.id);
    expect(rapIds).toContain("v45");
    expect(rapIds).toContain("us30");
    expect(rapIds).not.toContain("v1");
    expect(rapIds).not.toContain("us31");
    const balladVideos = await request(app).get("/lines/ballad/videos");
    const balladIds = balladVideos.body.items.map((item: { id: string }) => item.id);
    expect(balladIds).toContain("v58");
    expect(balladIds).toContain("us33");
    expect(balladIds).not.toContain("v45");
    const rockVideos = await request(app).get("/lines/rock/videos");
    expect(rockVideos.body.items.map((item: { id: string }) => item.id)).toContain("us31");
    expect(rockVideos.body.items.map((item: { id: string }) => item.id)).not.toContain("kp20");

    const search = await request(app).get("/search/suggestions").query({ q: "april" });
    expect(search.body.suggestions).toContain("April Showers");
    expect(search.body.completed.some((item: { type: string }) => item.type === "song")).toBe(true);
  });
});

describe("auth and play history", () => {
  it("registers, refreshes, records a play, and lists it as personalized", async () => {
    const email = `listener-${Date.now()}@example.com`;
    const registered = await request(app).post("/auth/register").send({
      email,
      name: "Lan",
      password: "secret1",
      confirmPassword: "secret1",
    });
    expect(registered.status).toBe(201);
    expect(registered.body.access_token).toBeTruthy();
    expect(registered.body.user).toMatchObject({ email, name: "Lan" });

    const duplicate = await request(app).post("/auth/register").send({
      email,
      name: "Lan",
      password: "secret1",
      confirmPassword: "secret1",
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.message).toBe("Email already in use");

    const token = registered.body.access_token as string;
    const played = await request(app)
      .post("/events/play")
      .set("Authorization", `Bearer ${token}`)
      .send({ songId: "s9" });
    expect(played.status).toBe(204);

    const recent = await request(app)
      .get("/home/personalized?limit=12")
      .set("Authorization", `Bearer ${token}`);
    expect(recent.body[0]).toMatchObject({ type: "song", id: "s9" });

    const refreshed = await request(app)
      .post("/auth/refresh-token")
      .send({ refreshToken: registered.body.refresh_token });
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.access_token).toBeTruthy();

    const badPassword = await request(app)
      .patch("/auth/change-password")
      .set("Authorization", `Bearer ${refreshed.body.access_token}`)
      .send({ oldPassword: "nope", password: "secret2", confirmPassword: "secret2" });
    expect(badPassword.status).toBe(400);
    expect(badPassword.body.message).toBe("Old password is incorrect");

    const access = refreshed.body.access_token as string;
    const liked = await request(app)
      .post("/library/toggle")
      .set("Authorization", `Bearer ${access}`)
      .send({ targetType: "song", targetId: "s20", action: "like" });
    expect(liked.status).toBe(200);
    expect(liked.body).toEqual({ liked: true, saved: false });

    const saved = await request(app)
      .post("/library/toggle")
      .set("Authorization", `Bearer ${access}`)
      .send({ targetType: "album", targetId: "another-day", action: "save" });
    expect(saved.body).toEqual({ liked: false, saved: true });

    await request(app)
      .post("/library/toggle")
      .set("Authorization", `Bearer ${access}`)
      .send({ targetType: "video", targetId: "v1", action: "like" });

    const library = await request(app).get("/library").set("Authorization", `Bearer ${access}`);
    expect(library.status).toBe(200);
    expect(library.body.likedSongs[0]).toMatchObject({ type: "song", id: "s20" });
    expect(library.body.likedSongs[0].audioUrl).toEqual(expect.any(String));
    expect(library.body.savedAlbums[0]).toMatchObject({ type: "album", id: "another-day" });
    expect(library.body.likedVideos[0]).toMatchObject({ type: "video", id: "v1" });
    expect(library.body.savedSongs).toEqual([]);
    expect(library.body.artists).toHaveLength(70);
    expect(library.body.artists[0]).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        name: expect.any(String),
        thumb: expect.any(String),
      }),
    );
    expect(library.body.artists.map((artist: { id: string }) => artist.id)).toContain(
      "son-tung-m-tp-official",
    );

    const removed = await request(app)
      .post("/library/toggle")
      .set("Authorization", `Bearer ${access}`)
      .send({ targetType: "song", targetId: "s20", action: "like" });
    expect(removed.body).toEqual({ liked: false, saved: false });

    const guest = await request(app).get("/library");
    expect(guest.status).toBe(401);
  });

  it("keeps the new session when a rotated token is replayed immediately", async () => {
    const email = `grace-${Date.now()}@example.com`;
    const registered = await request(app).post("/auth/register").send({
      email,
      name: "Grace",
      password: "secret1",
      confirmPassword: "secret1",
    });
    const first = registered.body.refresh_token as string;
    const rotated = await request(app).post("/auth/refresh-token").send({ refreshToken: first });
    expect(rotated.status).toBe(200);

    const replay = await request(app).post("/auth/refresh-token").send({ refreshToken: first });
    expect(replay.status).toBe(401);

    const current = await request(app)
      .post("/auth/refresh-token")
      .send({ refreshToken: rotated.body.refresh_token });
    expect(current.status).toBe(200);
  });

  it("revokes the session family when a rotated refresh token is reused later", async () => {
    const email = `reuse-${Date.now()}@example.com`;
    const registered = await request(app).post("/auth/register").send({
      email,
      name: "Reuse",
      password: "secret1",
      confirmPassword: "secret1",
    });
    const first = registered.body.refresh_token as string;
    const rotated = await request(app).post("/auth/refresh-token").send({ refreshToken: first });
    expect(rotated.status).toBe(200);

    await prisma.refreshToken.update({
      where: { tokenHash: hashToken(first) },
      data: { revokedAt: new Date(Date.now() - 60_000) },
    });

    const replay = await request(app).post("/auth/refresh-token").send({ refreshToken: first });
    expect(replay.status).toBe(401);

    const current = await request(app)
      .post("/auth/refresh-token")
      .send({ refreshToken: rotated.body.refresh_token });
    expect(current.status).toBe(401);
  });

  it("signs out only the current session and replaces tokens after a password change", async () => {
    const email = `sessions-${Date.now()}@example.com`;
    const password = "secret1";
    const registered = await request(app).post("/auth/register").send({
      email,
      name: "Sessions",
      password,
      confirmPassword: password,
    });
    const second = await request(app).post("/auth/login").send({ email, password });
    expect(second.status).toBe(200);

    const loggedOut = await request(app)
      .delete("/auth/logout")
      .set("Authorization", `Bearer ${registered.body.access_token}`)
      .send({ refreshToken: registered.body.refresh_token });
    expect(loggedOut.status).toBe(204);

    const dead = await request(app)
      .post("/auth/refresh-token")
      .send({ refreshToken: registered.body.refresh_token });
    expect(dead.status).toBe(401);

    const alive = await request(app)
      .post("/auth/refresh-token")
      .send({ refreshToken: second.body.refresh_token });
    expect(alive.status).toBe(200);

    const changed = await request(app)
      .patch("/auth/change-password")
      .set("Authorization", `Bearer ${alive.body.access_token}`)
      .send({ oldPassword: password, password: "secret2", confirmPassword: "secret2" });
    expect(changed.status).toBe(200);
    expect(changed.body.access_token).toEqual(expect.any(String));
    expect(changed.body.refresh_token).toEqual(expect.any(String));

    const oldAccess = await request(app)
      .get("/auth/me")
      .set("Authorization", `Bearer ${alive.body.access_token}`);
    expect(oldAccess.status).toBe(401);

    const me = await request(app)
      .get("/auth/me")
      .set("Authorization", `Bearer ${changed.body.access_token}`);
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ email, name: "Sessions" });

    const oldRefresh = await request(app)
      .post("/auth/refresh-token")
      .send({ refreshToken: alive.body.refresh_token });
    expect(oldRefresh.status).toBe(401);
  });
});
