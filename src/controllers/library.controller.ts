import { asyncRoute, parseBody, readQueryString, userIdFrom } from "../lib/http";
import { libraryTargetSchema, libraryToggleSchema } from "../schemas/library";
import { libraryFlags, listLibrary, toggleLibrary } from "../services/library.service";

export function optionalUserId(res: { locals: { userId?: unknown } }): string | null {
  const id = res.locals.userId;
  return typeof id === "string" && id.length > 0 ? id : null;
}

export const libraryList = asyncRoute(async (_req, res) => {
  res.json(await listLibrary(userIdFrom(res)));
});

export const libraryToggle = asyncRoute(async (req, res) => {
  const body = parseBody(libraryToggleSchema, req.body);
  res.json(await toggleLibrary(userIdFrom(res), body));
});

export const libraryStatus = asyncRoute(async (req, res) => {
  const query = parseBody(libraryTargetSchema, {
    targetType: readQueryString(req.query.targetType),
    targetId: readQueryString(req.query.targetId),
  });
  res.json(await libraryFlags(userIdFrom(res), query.targetType, query.targetId));
});
