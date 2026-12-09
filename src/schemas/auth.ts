import { z } from "zod";

const email = z.string().trim().email("Email không hợp lệ");
const password = z.string().min(6, "Mật khẩu phải từ 6 ký tự");

export const registerSchema = z
  .object({
    email,
    name: z.string().trim().min(1, "Tên không được bỏ trống"),
    password,
    confirmPassword: z.string().min(1, "Vui lòng nhập lại mật khẩu"),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: "Mật khẩu không khớp",
  });

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Vui lòng nhập mật khẩu"),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(1, "Vui lòng nhập tên hiển thị"),
  email,
});

export const changePasswordSchema = z
  .object({
    oldPassword: z.string().min(1, "Vui lòng nhập mật khẩu hiện tại"),
    password,
    confirmPassword: z.string().min(1, "Vui lòng nhập lại mật khẩu"),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: "Mật khẩu nhập lại không khớp",
  });

export const refreshSchema = z.object({
  refreshToken: z.string().min(1, "Missing refresh token"),
});

export const playEventSchema = z
  .object({
    songId: z.string().min(1).optional(),
    albumId: z.string().min(1).optional(),
    playlistId: z.string().min(1).optional(),
  })
  .refine((value) => Boolean(value.songId || value.albumId || value.playlistId), {
    message: "Missing play target",
  });
