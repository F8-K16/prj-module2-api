import { asyncRoute, parseBody, userIdFrom } from "../lib/http";
import { playEventSchema } from "../schemas/auth";
import { recordPlay } from "../services/events.service";

export const play = asyncRoute(async (req, res) => {
  const body = parseBody(playEventSchema, req.body);
  await recordPlay(userIdFrom(res), body);
  res.status(204).send();
});
