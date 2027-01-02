// sitemap.xml : part du fichier statique public/sitemap.xml, puis
// - n'y garde que les pages ville ayant au moins un programme (d'après /api/lots-ville) et y ajoute
//   celles qui manquent ;
// - y ajoute /actualites/ et tous les articles publiés, lus dans /actualites/sitemap.xml (tenu à jour à
//   chaque publication, sans redéploiement). Le lastmod de /actualites/ suit l'article le plus récent.
// Chaque page n'y figure qu'une fois, sur le domaine officiel (celui des balises canonical).
// Si une source ne répond pas, le reste du sitemap est renvoyé et mis en cache peu de temps.
// Déclarée dans netlify.toml (chemin /sitemap.xml, cache = "manual").
import type { Context } from "@netlify/edge-functions";

const SITE = "https://www.jeanbrun-relance.fr";
const ACTUALITES = `${SITE}/actualites/`;

type Page = { slug: string; indexable: boolean };
type Entree = { loc: string; lastmod?: string };

// Entrées d'un sitemap, ramenées au domaine officiel
const lireEntrees = (xml: string): Entree[] =>
  [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].flatMap(([, bloc]) => {
    const loc = bloc.match(/<loc>\s*([^<\s]+)\s*<\/loc>/)?.[1];
    if (!loc) return [];
    return [{ loc: loc.replace(/^https?:\/\/[^/]+/, SITE), lastmod: bloc.match(/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/)?.[1] }];
  });

const plusRecente = (dates: (string | undefined)[]) => dates.filter((d): d is string => !!d).sort().pop();

async function charger<T>(url: URL, lire: (r: Response) => Promise<T | null>): Promise<T | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (r.ok) return await lire(r);
    console.error(`sitemap : ${url.pathname} HTTP ${r.status}`);
  } catch (e) {
    console.error(`sitemap : ${url.pathname}`, e);
  }
  return null;
}

export default async (req: Request, context: Context) => {
  const page = await context.next();
  if (page.status !== 200) return page;

  const [statique, pages, articles] = await Promise.all([
    page.text(),
    charger<Page[]>(new URL("/api/lots-ville?liste=1", req.url), async (r) => (await r.json()).pages || null),
    charger<Entree[]>(new URL("/actualites/sitemap.xml", req.url), async (r) => {
      const liste = lireEntrees(await r.text()).filter((e) => e.loc.startsWith(ACTUALITES));
      return liste.length ? liste : null;
    }),
  ]);

  // une seule entrée par URL
  const entrees = new Map<string, Entree>();
  for (const e of lireEntrees(statique)) if (!entrees.has(e.loc)) entrees.set(e.loc, e);

  const jour = new Date().toISOString().slice(0, 10);
  for (const p of pages || []) {
    const loc = `${SITE}/investir-jeanbrun/${p.slug}`;
    if (!p.indexable) entrees.delete(loc); // ville sans programme
    else if (!entrees.has(loc)) entrees.set(loc, { loc, lastmod: jour });
  }

  if (articles) {
    entrees.set(ACTUALITES, { loc: ACTUALITES, lastmod: plusRecente(articles.map((a) => a.lastmod)) });
    for (const a of articles) if (a.loc !== ACTUALITES) entrees.set(a.loc, a);
  }

  const lignes = [...entrees.values()].map((e) => `  <url><loc>${e.loc}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ""}</url>\n`);
  const corps = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${lignes.join("")}</urlset>\n`;

  const complet = !!pages && !!articles;
  const r = new Response(corps, { status: 200, headers: page.headers });
  r.headers.delete("content-length");
  r.headers.delete("etag");
  r.headers.set("content-type", "application/xml; charset=utf-8");
  // 10 minutes : un nouvel article apparaît vite dans le sitemap
  r.headers.set("cache-control", complet ? "public, max-age=600" : "public, max-age=60");
  r.headers.set("netlify-cdn-cache-control", complet ? "public, s-maxage=600, stale-while-revalidate=600" : "public, s-maxage=60");
  return r;
};
