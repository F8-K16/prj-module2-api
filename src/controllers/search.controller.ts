import { asyncRoute, readLimit, readQueryString } from "../lib/http";
import { searchSuggestions } from "../services/search.service";

export const suggestions = asyncRoute(async (req, res) => {
  const limit = readLimit(req.query.limit, 6, 30);
  res.json(await searchSuggestions(readQueryString(req.query.q), limit));
});
