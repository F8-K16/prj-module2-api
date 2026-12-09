import { Router } from "express";
import { play } from "../controllers/events.controller";
import { requireAuth } from "../middleware/auth";

export const eventRoutes = Router();

eventRoutes.post("/events/play", requireAuth, play);
