import { Router } from "express";
import { libraryList, libraryStatus, libraryToggle } from "../controllers/library.controller";
import { requireAuth } from "../middleware/auth";

export const libraryRoutes = Router();

libraryRoutes.get("/library", requireAuth, libraryList);
libraryRoutes.get("/library/status", requireAuth, libraryStatus);
libraryRoutes.post("/library/toggle", requireAuth, libraryToggle);
