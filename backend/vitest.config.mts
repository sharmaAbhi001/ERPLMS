import { defineConfig } from "vitest/config";

// One file at a time: some of them write to the same test school.
export default defineConfig({ test: { fileParallelism: false, include: ["test/**/*.test.ts"], testTimeout: 15_000, hookTimeout: 30_000 } });
