-- Persist UI theme on the user profile (light | dark | system).
ALTER TABLE "users" ADD COLUMN "themePreference" TEXT NOT NULL DEFAULT 'system';
