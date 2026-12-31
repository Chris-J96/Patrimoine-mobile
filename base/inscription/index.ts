// Crée un compte Patrimoine sans e-mail. Ouverte sans connexion : c'est le code d'invitation, vérifié par la base, qui protège l'accès.
import { createClient } from 'npm:@supabase/supabase-js@2';

const ORIGINE = 'https://chris-j96.github.io';
const H = { 'Access-Control-Allow-Origin': ORIGINE, 'Access-Control-Allow-Headers': 'apikey, authorization, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Content-Type': 'application/json', 'Vary': 'Origin' };
const rep = (status: number, msg: string) => new Response(JSON.stringify({ msg }), { status, headers: H });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: H });
  if (req.method !== 'POST') return rep(405, 'methode refusee');
  let b: { id?: unknown; passe?: unknown; code?: unknown };
  try { b = JSON.parse((await req.text()).slice(0, 2000)); } catch { return rep(400, 'demande invalide'); }
  const { id, passe, code } = b ?? {};
  if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9._-]{2,29}$/.test(id) || /\.\.|\.$/.test(id)) return rep(400, 'identifiant invalide');
  if (typeof passe !== 'string' || !/^[A-Za-z0-9+\/]{43}=$/.test(passe)) return rep(400, 'demande invalide');
  if (typeof code !== 'string' || !code.trim() || code.length > 60) return rep(403, 'invitation invalide');
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await admin.auth.admin.createUser({ email: `${id}@chris-j96.github.io`, password: passe, email_confirm: true, user_metadata: { code } });
  if (!error) return rep(200, 'ok');
  if (error.code === 'email_exists' || /already/i.test(error.message)) return rep(409, 'already registered');
  if (/database error/i.test(error.message)) return rep(403, 'invitation invalide');
  console.error('creation', error.status, error.code);
  return rep(500, 'erreur du serveur');
});
