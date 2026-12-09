import { HttpError } from "../lib/http";
import { prisma } from "../lib/prisma";

async function assertTarget(type: string, refId: string) {
  if (type === "song") {
    const song = await prisma.song.findUnique({ where: { id: refId } });
    if (!song) throw new HttpError(404, "Song not found");
    return;
  }
  if (type === "album") {
    const album = await prisma.album.findUnique({ where: { id: refId } });
    if (!album) throw new HttpError(404, "Album not found");
    return;
  }
  const playlist = await prisma.playlist.findUnique({ where: { id: refId } });
  if (!playlist) throw new HttpError(404, "Playlist not found");
}

export async function recordPlay(
  userId: string,
  input: { songId?: string; albumId?: string; playlistId?: string },
) {
  const target = input.songId
    ? { type: "song", refId: input.songId }
    : input.albumId
      ? { type: "album", refId: input.albumId }
      : input.playlistId
        ? { type: "playlist", refId: input.playlistId }
        : null;
  if (!target) throw new HttpError(400, "Missing play target");
  await assertTarget(target.type, target.refId);
  await prisma.playEvent.create({
    data: { userId, type: target.type, refId: target.refId },
  });
}
