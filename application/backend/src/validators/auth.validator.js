import { z } from 'zod';

// No password strength rules here: login must accept whatever was set earlier.
// The upper bounds only keep oversized input away from the database and bcrypt.
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).email(),
  password: z.string().min(1).max(128),
});
