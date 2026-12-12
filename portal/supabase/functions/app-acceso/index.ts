// Edge Function "app-acceso" · App de asegurados · Organización Bassini
// Solo la oficina (admin). Da acceso a la app a un asegurado y devuelve un link para que cree su clave
// Además le llega un mail automático con el link (si está configurado el SMTP en Supabase); el portal igual muestra el link para mandarlo por WhatsApp.
//   {accion:"crear", email, nombre, nombres[], telefono, redirectTo}  → crea o actualiza el acceso y devuelve {link}
//   {accion:"link", id, redirectTo}                                    → un link nuevo (si perdió el anterior u olvidó la clave)
//   {accion:"baja", id}                                                → le saca el acceso
// Configuración: "Verify JWT" puede quedar prendido (la llama el portal con la sesión de la oficina).
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    let secreta = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!secreta) { try { const o = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"); secreta = o.default || Object.values(o)[0] as string || ""; } catch { /* nada */ } }
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, secreta);
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: { user } } = await admin.auth.getUser(token);
    if (!user) return json({ error: "Tenés que iniciar sesión." }, 401);
    const { data: yo } = await admin.from("perfiles").select("rol, activo").eq("id", user.id).single();
    if (!yo || yo.rol !== "admin" || yo.activo === false) return json({ error: "Solo la oficina puede dar acceso a la app." }, 403);

    const b = await req.json();
    // link para crear (o cambiar) la clave: no se manda por mail, lo devuelve para compartirlo
    const link = async (email: string, redirectTo: string) => {
      const r = await admin.auth.admin.generateLink({ type: "recovery", email, options: { redirectTo } });
      if (r.error) throw r.error; return r.data.properties!.action_link;
    };

    // mail automático con el link para crear la clave (usa el servidor de mail configurado en Supabase → Authentication → SMTP)
    const mandarMail = async (email: string, redirectTo: string) => {
      const pub = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY") || secreta);
      const { error } = await pub.auth.resetPasswordForEmail(email, { redirectTo });
      return error ? { mail: false, mailError: error.message } : { mail: true };
    };
    // un solo link vale por vez: si el mail salió, el link va por mail; si no, se devuelve para mandarlo por WhatsApp
    const linkOMail = async (email: string, redirectTo: string) => {
      const m = await mandarMail(email, redirectTo);
      return m.mail ? m : { ...m, link: await link(email, redirectTo) };
    };
    if (b.accion === "crear") {
      const email = String(b.email || "").trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "El mail no es válido." }, 400);
      if (!Array.isArray(b.nombres) || !b.nombres.length) return json({ error: "Elegí al asegurado en la cartera." }, 400);
      // ¿ya existe ese mail?
      let id = "";
      for (let p = 1; p < 50 && !id; p++) {
        const { data, error } = await admin.auth.admin.listUsers({ page: p, perPage: 1000 });
        if (error) throw error;
        const u = data.users.find((x) => (x.email || "").toLowerCase() === email); if (u) id = u.id;
        if (data.users.length < 1000) break;
      }
      let delPortal = false;
      if (id) {
        // si ya usa el portal (productor u oficina), entra a la app con el mismo mail y la misma clave: no hace falta link
        const { data: pf } = await admin.from("perfiles").select("id").eq("id", id).maybeSingle();
        delPortal = !!pf;
      } else {
        const r = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { tipo: "asegurado", nombre: b.nombre || "" } });
        if (r.error) throw r.error; id = r.data.user!.id;
        await admin.from("perfiles").delete().eq("id", id); /* por si el disparador viejo le creó un perfil del portal */
      }
      const { error } = await admin.from("app_asegurados").upsert({ id, email, nombre: b.nombre || "", nombres: b.nombres, telefono: b.telefono || "", activo: true, creado_por: user.id });
      if (error) throw error;
      if (delPortal) return json({ ok: true, id, mismaClave: true });
      return json({ ok: true, id, ...(await linkOMail(email, b.redirectTo)) });
    }
    if (b.accion === "link") {
      const { data: a } = await admin.from("app_asegurados").select("email").eq("id", b.id).single();
      if (!a) return json({ error: "No encuentro ese acceso." }, 404);
      await admin.from("app_asegurados").update({ activo: true }).eq("id", b.id);
      const { data: pf } = await admin.from("perfiles").select("id").eq("id", b.id).maybeSingle();
      if (pf) return json({ ok: true, mismaClave: true }); /* usuario del portal: entra con su clave de siempre */
      return json({ ok: true, ...(await linkOMail(a.email, b.redirectTo)) });
    }
    if (b.accion === "baja") {
      await admin.from("app_asegurados").update({ activo: false }).eq("id", b.id);
      return json({ ok: true });
    }
    return json({ error: "Pedido desconocido." }, 400);
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
