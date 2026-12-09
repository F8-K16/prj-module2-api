import { Router } from "express";
import rateLimit from "express-rate-limit";
import {
  changePassword,
  login,
  logout,
  me,
  refresh,
  register,
  updateProfile,
} from "../controllers/auth.controller";
import { requireAuth } from "../middleware/auth";

const credentialsLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many requests" },
});

export const authRoutes = Router();

authRoutes.post("/register", credentialsLimiter, register);
authRoutes.post("/login", credentialsLimiter, login);
authRoutes.post("/refresh-token", refresh);
authRoutes.delete("/logout", requireAuth, logout);
authRoutes.get("/me", requireAuth, me);
authRoutes.patch("/me", requireAuth, updateProfile);
authRoutes.patch("/change-password", requireAuth, changePassword);
