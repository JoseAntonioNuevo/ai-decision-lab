import { defineConfig } from "astro/config";
export default defineConfig({
  site: "https://decisions.josenuevo.dev",
  output: "static",
  trailingSlash: "always",
  build: { inlineStylesheets: "never" },
});
