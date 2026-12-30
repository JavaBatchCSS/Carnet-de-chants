// Statistiques « Je connais » : anonymes, sans compte. Cloudflare Worker + base D1.
// Aucun nom, aucune adresse gardée : un numéro tiré au hasard par appareil, et l'adresse réseau transformée en empreinte illisible.
// Contre la triche : une seule réponse par appareil et par chant, et chaque réseau (maison, local) est limité.
const MAX_APPAREILS = 40;    // appareils comptés par réseau et par chant (une troupe sur le même wifi)
const MAX_PAR_JOUR = 800;    // réponses enregistrées par réseau et par jour
const JOUR = 86400;

async function empreinte(secret, texte) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(texte)))].slice(0, 16).map(o => o.toString(16).padStart(2, '0')).join('');
}

export default {
  async fetch(req, env) {
    const origine = req.headers.get('Origin') || '';
    const entetes = { 'Access-Control-Allow-Origin': env.ORIGINE, 'Access-Control-Allow-Headers': 'Content-Type', 'Vary': 'Origin' };
    const rep = (corps, code = 200) => new Response(JSON.stringify(corps), { status: code, headers: { ...entetes, 'Content-Type': 'application/json' } });
    if (req.method === 'OPTIONS') return new Response(null, { headers: entetes });
    const chemin = new URL(req.url).pathname;

    if (req.method === 'GET' && chemin === '/stats') {
      const { results } = await env.DB.prepare(
        'SELECT chant, niveau, SUM(n) AS n FROM (SELECT chant, niveau, MIN(COUNT(*), ?1) AS n FROM votes WHERE niveau > 0 GROUP BY chant, niveau, reseau) GROUP BY chant, niveau'
      ).bind(MAX_APPAREILS).all();
      const chants = {};
      for (const l of results) (chants[l.chant] ||= [0, 0, 0])[l.niveau - 1] = l.n;
      return rep({ chants });
    }

    if (req.method === 'POST' && chemin === '/connu') {
      if (origine !== env.ORIGINE) return rep({ erreur: 'refusé' }, 403);
      let c; try { c = await req.json(); } catch { return rep({ erreur: 'illisible' }, 400); }
      const { appareil, chant, niveau } = c || {};
      if (!/^[a-f0-9]{32}$/.test(appareil) || !/^[0-9a-z-]{1,80}$/.test(chant) || ![0, 1, 2, 3].includes(niveau)) return rep({ erreur: 'invalide' }, 400);
      if (!env.SECRET) return rep({ erreur: 'serveur mal réglé' }, 500);
      const maintenant = Math.floor(Date.now() / 1000);
      const reseau = await empreinte(env.SECRET, req.headers.get('CF-Connecting-IP') || '');
      const { jour, places } = await env.DB.prepare(
        'SELECT (SELECT COUNT(*) FROM votes WHERE reseau = ?1 AND maj > ?2) AS jour, (SELECT COUNT(*) FROM votes WHERE reseau = ?1 AND chant = ?3 AND appareil <> ?4) AS places'
      ).bind(reseau, maintenant - JOUR, chant, appareil).first();
      if (jour >= MAX_PAR_JOUR || places >= MAX_APPAREILS) return rep({ erreur: 'trop de réponses' }, 429);
      await env.DB.prepare('INSERT INTO votes (appareil, chant, niveau, reseau, maj) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (appareil, chant) DO UPDATE SET niveau = ?3, reseau = ?4, maj = ?5')
        .bind(appareil, chant, niveau, reseau, maintenant).run();
      return rep({ ok: true });
    }
    return rep({ erreur: 'inconnu' }, 404);
  }
};
