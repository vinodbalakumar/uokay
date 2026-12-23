import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const publicPages = [
  { path: "/", title: "UOkay | Meet new people, make real connections", description: "Learn about UOkay, a mobile app in development for adults, and find contact and account request information." },
  { path: "/about", title: "About UOkay", description: "Learn about the idea behind UOkay, a mobile app in development for adults." },
  { path: "/contact", title: "Contact UOkay", description: "Send a question to the UOkay team using the support contact form." },
  { path: "/help", title: "Help and frequently asked questions", description: "Find answers about UOkay and getting support." },
  { path: "/account-deletion", title: "Request UOkay account deletion", description: "Learn how to submit an account deletion request. Requests are reviewed and do not delete accounts automatically." },
  { path: "/download", title: "UOkay app availability", description: "UOkay is a mobile app in development. Verified store links will be shared here when available." },
];

function seoFiles(origin: string): Plugin {
  const base = origin.replace(/\/$/, "");
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${base ? publicPages.map(page => `<url><loc>${base}${page.path}</loc></url>`).join("") : ""}</urlset>`;
  const robots = `User-agent: *\nAllow: /\n${base ? `Sitemap: ${base}/sitemap.xml\n` : ""}`;
  return {
    name: "uokay-public-seo-files",
    enforce: "post",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
        if (pathname === "/robots.txt" || pathname === "/sitemap.xml") {
          response.statusCode = 200;
          response.setHeader("Content-Type", pathname.endsWith(".xml") ? "application/xml; charset=utf-8" : "text/plain; charset=utf-8");
          response.end(pathname.endsWith(".xml") ? sitemap : robots);
          return;
        }
        next();
      });
    },
    generateBundle(_options, bundle) {
      const index = bundle["index.html"];
      if (index?.type === "asset") {
        const baseHtml: string = typeof index.source === "string" ? index.source : new TextDecoder().decode(index.source);
        for (const page of publicPages) {
          const description = page.description.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
          const title = page.title.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
          const html: string = baseHtml
            .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
            .replace(/(<meta name="description" content=")[^"]*("\s*\/?>)/, `$1${description}$2`)
            .replace(/(<meta property="og:title" content=")[^"]*("\s*\/?>)/, `$1${title}$2`)
            .replace(/(<meta property="og:description" content=")[^"]*("\s*\/?>)/, `$1${description}$2`);
          if (page.path === "/") index.source = html;
          else this.emitFile({ type: "asset", fileName: `${page.path.slice(1)}/index.html`, source: html });
        }
      }
      this.emitFile({ type: "asset", fileName: "robots.txt", source: robots });
      this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemap });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "VITE_");
  let origin = "";
  try {
    const candidate = new URL(env.VITE_PUBLIC_SITE_URL?.trim() ?? "");
    if (candidate.protocol === "https:" || candidate.protocol === "http:") origin = candidate.origin;
  } catch { /* Keep SEO URLs unset until a verified public origin is configured. */ }
  return {
    plugins: [react(), seoFiles(origin)],
    build: { sourcemap: true },
  };
});
