import { defineConfig } from "@playwright/test";
import config from "./playwright.config.js";

/** Runs in the system of docker-compose.before.yaml. The rest runs after it changes. */
export default defineConfig({
  ...config,
  testDir: "./before",
  projects: config.projects?.slice(0, 1),
});
