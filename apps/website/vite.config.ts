import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const publicPages = [
  { path: "/", title: "UOkay — make room for a good conversation", description: "Meet through thoughtful audio and video conversations in an adults-only community." },
  { path: "/about", title: "About UOkay", description: "Why UOkay makes space for real voices, new perspectives, and respectful connection." },
  { path: "/contact", title: "Contact UOkay", description: "Send a question to the UOkay team using the support contact form." },
  { path: "/community-guidelines", title: "UOkay Community Guidelines", description: "The standards that help make UOkay conversations respectful, safe, and welcoming for adults." },
  { path: "/privacy", title: "UOkay Privacy Policy", description: "Learn how UOkay handles personal information, permissions, privacy, and account deletion." },
  { path: "/terms", title: "UOkay Terms of Use", description: "Read the terms for using UOkay and participating in its community." },
  { path: "/help", title: "Help and frequently asked questions", description: "Find answers about UOkay, account safety, calls, and getting support." },
  { path: "/refunds", title: "Refund and Cancellation Policy", description: "Information about digital purchases, cancellations, and refund requests for UOkay." },
  { path: "/account-deletion", title: "Request UOkay account deletion", description: "Learn how to request deletion of your UOkay account and associated information." },
  { path: "/download", title: "Get the UOkay app", description: "UOkay is made for Android and iPhone. Store availability will be announced here." },
];

function seoFiles(origin: string): Plugin {
  const base = origin.replace(/\/$/, "");
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${base ? publicPages.map(page => `<url><loc>${base}${page.path}</loc></url>`).join("") : ""}</urlset>`;
  const robots = `User-agent: *\nAllow: /\n${base ? `Sitemap: ${base}/sitemap.xml\n` : ""}`;
  return {
    name: "uokay-public-seo-files",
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
