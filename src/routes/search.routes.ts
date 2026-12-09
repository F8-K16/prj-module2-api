import { Router } from "express";
import { suggestions } from "../controllers/search.controller";

export const searchRoutes = Router();

searchRoutes.get("/search/suggestions", suggestions);
