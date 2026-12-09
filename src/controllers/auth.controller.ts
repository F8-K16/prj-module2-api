import {
  changePasswordSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
  updateProfileSchema,
} from "../schemas/auth";
import {
  changeUserPassword,
  getUser,
  loginUser,
  logoutUser,
  refreshSession,
  registerUser,
  updateUser,
} from "../services/auth.service";
import { asyncRoute, parseBody, userIdFrom } from "../lib/http";

export const register = asyncRoute(async (req, res) => {
  const body = parseBody(registerSchema, req.body);
  res.status(201).json(
    await registerUser({
      email: body.email,
      name: body.name,
      password: body.password,
    }),
  );
});

export const login = asyncRoute(async (req, res) => {
  const body = parseBody(loginSchema, req.body);
  res.json(await loginUser(body));
});

export const refresh = asyncRoute(async (req, res) => {
  const body = parseBody(refreshSchema, req.body);
  res.json(await refreshSession(body.refreshToken));
});

export const logout = asyncRoute(async (req, res) => {
  const body = parseBody(refreshSchema, req.body);
  await logoutUser(userIdFrom(res), body.refreshToken);
  res.status(204).send();
});

export const me = asyncRoute(async (_req, res) => {
  res.json(await getUser(userIdFrom(res)));
});

export const updateProfile = asyncRoute(async (req, res) => {
  const body = parseBody(updateProfileSchema, req.body);
  res.json(await updateUser(userIdFrom(res), body));
});

export const changePassword = asyncRoute(async (req, res) => {
  const body = parseBody(changePasswordSchema, req.body);
  const tokens = await changeUserPassword(userIdFrom(res), {
    oldPassword: body.oldPassword,
    password: body.password,
  });
  res.json({ message: "Password updated", ...tokens });
});
