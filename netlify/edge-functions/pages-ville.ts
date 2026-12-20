// Pages ville (/investir-jeanbrun/<ville>) : insère dans le HTML statique les lots réels de l'offre,
// calculés par /api/lots-ville avec le même moteur que /api/recherche, entre <!-- LOTS:DEBUT --> et <!-- LOTS:FIN -->.
// Ville sans programme : bloc « Aucun programme… » et <meta name="robots" content="noindex, follow">.
// Si l'API ne répond pas, la page statique est renvoyée telle quelle (sans lots), jamais une erreur.
// Les en-têtes de la page statique (dont le X-Robots-Tag de préproduction) sont conservés.
// Déclarée dans netlify.toml (chemin /investir-jeanbrun/*, cache = "manual").
import type { Context } from "@netlify/edge-functions";

const DEBUT = "<!-- LOTS:DEBUT -->";
const FIN = "<!-- LOTS:FIN -->";
const UNE_HEURE = "public, max-age=3600";
const CDN_UNE_HEURE = "public, s-maxage=3600, stale-while-revalidate=600";

export default async (req: Request, context: Context) => {
  if (req.method !== "GET" && req.method !== "HEAD") return;
  const url = new URL(req.url);
  const slug = url.pathname.replace(/^\/investir-jeanbrun\/?/, "").replace(/\/$/, "").replace(/\.html$/, "").toLowerCase();
  if (!slug || slug === "index" || !/^[a-z0-9-]{1,80}$/.test(slug)) return;

  const page = await context.next();
  const type = page.headers.get("content-type") || "";
  if (page.status !== 200 || !type.includes("text/html")) return page;
  let html = await page.text();

  const reponse = (corps: string, cache: string, cdn: string) => {
    const r = new Response(corps, { status: 200, headers: page.headers });
    r.headers.delete("content-length");
    r.headers.delete("etag");
    r.headers.set("cache-control", cache);
    r.headers.set("netlify-cdn-cache-control", cdn);
    return r;
  };

  let donnees: { html?: string; indexable?: boolean } | null = null;
  try {
    const api = new URL("/api/lots-ville", url.origin);
    api.searchParams.set("page", slug);
    const r = await fetch(api, { signal: AbortSignal.timeout(8000), headers: { accept: "application/json" } });
    if (r.ok) donnees = await r.json();
    else console.error(`lots-ville ${slug} : HTTP ${r.status}`);
  } catch (e) {
    console.error(`lots-ville ${slug} :`, e);
  }
  // API indisponible : page statique sans lots, mise en cache peu de temps pour réessayer vite
  if (!donnees || typeof donnees.html !== "string") return reponse(html, "public, max-age=60", "public, s-maxage=60");

  const bloc = `${DEBUT}\n${donnees.html}\n${FIN}`;
  const i = html.indexOf(DEBUT), j = html.indexOf(FIN);
  if (i !== -1 && j > i) {
    html = html.slice(0, i) + bloc + html.slice(j + FIN.length);
  } else {
    // page sans marqueurs (ajoutée plus tard) : juste sous le H2 « Appartements neufs éligibles… »
    const h2 = html.match(/<h2[^>]*>\s*Appartements neufs éligibles[\s\S]*?<\/h2>/i);
    if (h2 && h2.index != null) {
      const fin = h2.index + h2[0].length;
      html = html.slice(0, fin) + "\n" + bloc + html.slice(fin);
    }
  }

  if (donnees.indexable === false && !/<meta\s+name="robots"/i.test(html)) {
    html = html.replace(/<\/head>/i, '<meta name="robots" content="noindex, follow">\n</head>');
  }
  return reponse(html, UNE_HEURE, CDN_UNE_HEURE);
};
