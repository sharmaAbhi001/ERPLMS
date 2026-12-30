import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().min(1),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  FRONTEND_URL: z.string().optional().default(""),
  BILLING_PROVIDER: z.enum(["mock", "razorpay"]).default("mock"),
  JWT_ACCESS_SECRET: z.string().min(16).default("dev-access-secret-change-me"),
  JWT_REFRESH_SECRET: z.string().min(16).default("dev-refresh-secret-change-me"),
  JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
  JWT_REFRESH_EXPIRES_IN: z.string().default("30d"),
  REDIS_URL: z.string().optional().default(""),
  SUPER_ADMIN_EMAIL: z.string().email().default("superadmin@erplms.local"),
  SUPER_ADMIN_PASSWORD: z.string().min(8).default("SuperAdmin@123"),
  // Transactional email (Resend). Empty key => codes are logged, not mailed.
  RESEND_API_KEY: z.string().optional().default(""),
  MAIL_FROM: z.string().optional().default("ERPLMS <onboarding@resend.dev>"),
  MAIL_REPLY_TO: z.string().optional().default(""),
  MAIL_BRAND_NAME: z.string().optional().default("ERPLMS"),
  // One-time password policy.
  OTP_LENGTH: z.coerce.number().int().min(4).max(8).default(6),
  OTP_TTL_MINUTES: z.coerce.number().int().min(1).max(60).default(10),
  OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().min(0).max(600).default(60),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5),
  OTP_MAX_PER_HOUR: z.coerce.number().int().min(1).max(50).default(5),
  OPENAI_API_KEY: z.string().optional().default(""),
  GEMINI_API_KEY: z.string().optional().default(""),
  UPLOAD_DIR: z.string().default("uploads"),
  // Locks the Razorpay secrets that schools save. Changing it makes saved ones unreadable.
  PAYMENT_KEYS_SECRET: z.string().optional().default(""),
  // The platform's own Razorpay account, for plan invoices (BILLING_PROVIDER=razorpay).
  RAZORPAY_KEY_ID: z.string().optional().default(""),
  RAZORPAY_KEY_SECRET: z.string().optional().default(""),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(""),
  RAZORPAY_API_URL: z.string().url().default("https://api.razorpay.com/v1"),
});

const env = envSchema.parse({
  ...process.env,
  DATABASE_URL:
    process.env.DATABASE_URL ??
    "postgresql://user:password@localhost:5432/erplms?schema=public",
});

/** Values printed in this public code or in .env.example, so anyone can read them. */
const KNOWN_SECRET = /change-me/i;

if (env.NODE_ENV === "production") {
  const known = [
    KNOWN_SECRET.test(env.JWT_ACCESS_SECRET) && "JWT_ACCESS_SECRET",
    KNOWN_SECRET.test(env.JWT_REFRESH_SECRET) && "JWT_REFRESH_SECRET",
    env.SUPER_ADMIN_PASSWORD === "SuperAdmin@123" && "SUPER_ADMIN_PASSWORD",
  ].filter(Boolean);
  if (known.length > 0) {
    throw new Error(`Set your own value in production for: ${known.join(", ")}`);
  }
}

export const config = {
  env: env.NODE_ENV,
  port: env.PORT,
  databaseUrl: env.DATABASE_URL,
  corsOrigin: env.CORS_ORIGIN,
  frontendUrl: (env.FRONTEND_URL.trim() || env.CORS_ORIGIN).replace(/\/$/, ""),
  billingProvider: env.BILLING_PROVIDER,
  isDev: env.NODE_ENV === "development",
  jwt: {
    accessSecret: env.JWT_ACCESS_SECRET,
    refreshSecret: env.JWT_REFRESH_SECRET,
    accessExpiresIn: env.JWT_ACCESS_EXPIRES_IN,
    refreshExpiresIn: env.JWT_REFRESH_EXPIRES_IN,
  },
  /** Empty / unset disables Redis. Auth still works from Postgres. */
  redisUrl: env.REDIS_URL.trim() || null,
  superAdmin: {
    email: env.SUPER_ADMIN_EMAIL,
    password: env.SUPER_ADMIN_PASSWORD,
  },
  mail: {
    /** Empty disables real delivery: the console transport prints the mail instead. */
    resendApiKey: env.RESEND_API_KEY.trim(),
    from: env.MAIL_FROM.trim(),
    replyTo: env.MAIL_REPLY_TO.trim() || null,
    brandName: env.MAIL_BRAND_NAME.trim() || "ERPLMS",
  },
  otp: {
    length: env.OTP_LENGTH,
    ttlMinutes: env.OTP_TTL_MINUTES,
    resendCooldownSeconds: env.OTP_RESEND_COOLDOWN_SECONDS,
    maxAttempts: env.OTP_MAX_ATTEMPTS,
    maxPerHour: env.OTP_MAX_PER_HOUR,
  },
  openaiApiKey: env.OPENAI_API_KEY,
  geminiApiKey: env.GEMINI_API_KEY,
  uploadDir: env.UPLOAD_DIR,
  paymentKeysSecret: env.PAYMENT_KEYS_SECRET.trim(),
  razorpay: {
    apiUrl: env.RAZORPAY_API_URL.replace(/\/$/, ""),
    keyId: env.RAZORPAY_KEY_ID.trim(),
    keySecret: env.RAZORPAY_KEY_SECRET.trim(),
    webhookSecret: env.RAZORPAY_WEBHOOK_SECRET.trim(),
  },
} as const;
