// PREPROD : les règles [[headers]] de netlify.toml ne s'appliquent pas aux réponses
// des Netlify Functions. Cette edge function ajoute donc X-Robots-Tag aux routes de l'API.
// À supprimer avec le X-Robots-Tag de netlify.toml avant la mise en ligne sur www.jeanbrun2027.com.
import type { Config, Context } from "@netlify/edge-functions";

export default async (_req: Request, context: Context) => {
  const res = await context.next();
  const out = new Response(res.body, res);
  out.headers.set("X-Robots-Tag", "noindex, nofollow");
  return out;
};

export const config: Config = {
  path: ["/api/*", "/go/*", "/admin", "/admin/*"],
};
