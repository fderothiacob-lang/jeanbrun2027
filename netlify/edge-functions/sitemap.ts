// sitemap.xml : part du fichier statique public/sitemap.xml et n'y garde que les pages ville
// ayant au moins un programme (d'après /api/lots-ville). Les pages ville ajoutées plus tard et absentes
// du fichier statique y sont ajoutées automatiquement si elles ont des programmes.
// Si l'API ne répond pas, le sitemap statique est renvoyé tel quel.
// Déclarée dans netlify.toml (chemin /sitemap.xml, cache = "manual").
import type { Context } from "@netlify/edge-functions";

type Page = { slug: string; url: string; indexable: boolean };

export default async (req: Request, context: Context) => {
  const page = await context.next();
  if (page.status !== 200) return page;
  let xml = await page.text();

  const reponse = (corps: string, cdn: string, cache = "public, max-age=3600") => {
    const r = new Response(corps, { status: 200, headers: page.headers });
    r.headers.delete("content-length");
    r.headers.delete("etag");
    r.headers.set("content-type", "application/xml; charset=utf-8");
    r.headers.set("cache-control", cache);
    r.headers.set("netlify-cdn-cache-control", cdn);
    return r;
  };

  let pages: Page[] | null = null;
  try {
    const r = await fetch(new URL("/api/lots-ville?liste=1", req.url), { signal: AbortSignal.timeout(15000) });
    if (r.ok) pages = (await r.json()).pages || null;
    else console.error(`sitemap : HTTP ${r.status}`);
  } catch (e) {
    console.error("sitemap :", e);
  }
  if (!pages) return reponse(xml, "public, s-maxage=60", "public, max-age=60");

  const etat = new Map(pages.map((p) => [p.slug, p]));
  // retire les villes sans programme
  xml = xml.replace(/[ \t]*<url>\s*<loc>[^<]*\/investir-jeanbrun\/([a-z0-9-]+)<\/loc>[\s\S]*?<\/url>\n?/g, (bloc, slug) => {
    const p = etat.get(slug);
    return p && !p.indexable ? "" : bloc;
  });
  // ajoute les villes indexables absentes du fichier statique
  const jour = new Date().toISOString().slice(0, 10);
  const ajouts = pages
    .filter((p) => p.indexable && !xml.includes(`<loc>${p.url}</loc>`))
    .map((p) => `  <url><loc>${p.url}</loc><lastmod>${jour}</lastmod></url>\n`)
    .join("");
  if (ajouts) xml = xml.replace("</urlset>", `${ajouts}</urlset>`);
  return reponse(xml, "public, s-maxage=3600, stale-while-revalidate=600");
};
