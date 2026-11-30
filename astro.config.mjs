import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import react from "@astrojs/react";

const site = process.env.SITE || "https://ephylos.pages.dev";

export default defineConfig({
  site,
  output: "static",
  integrations: [sitemap({ filter: (page) => !page.includes("/miembros/area") }), react()],
  redirects: {
    "/archivo": "/",
  },
  build: {
    format: "directory",
  },
});
