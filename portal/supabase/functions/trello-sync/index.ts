// Edge Function "trello-sync" · Portal PAS Organización Bassini
// Mantiene la sección Siniestros sincronizada con el tablero "Seguimiento siniestros" de Trello.
//  · Trello la llama (webhook) cada vez que se crea, mueve, edita, comenta o borra una tarjeta → se actualiza ese siniestro.
//  · Desde el portal (solo la oficina): {accion:"conectar"} crea el webhook, {accion:"todo"} trae todas las tarjetas,
//    (es de una sola vía: Trello → portal. Lo que se cambie en el portal no toca Trello.)
// Secretos (Supabase → Edge Functions → Secrets): TRELLO_KEY, TRELLO_TOKEN, TRELLO_BOARD (id o link corto del tablero),
//   TRELLO_SECRET (opcional: verifica que el aviso venga de Trello).
// Configuración: esta función va con "Verify JWT" APAGADO, porque Trello la llama sin sesión.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, HEAD, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const KEY = Deno.env.get("TRELLO_KEY") || "", TOKEN = Deno.env.get("TRELLO_TOKEN") || "", BOARD = Deno.env.get("TRELLO_BOARD") || "";
const URL_FN = `${Deno.env.get("SUPABASE_URL")}/functions/v1/trello-sync`;

async function trello(path: string, method = "GET", params: Record<string, string> = {}) {
  const u = new URL("https://api.trello.com/1" + path);
  u.searchParams.set("key", KEY); u.searchParams.set("token", TOKEN);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const r = await fetch(u, { method });
  if (!r.ok) throw new Error(`Trello ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.status === 204 ? null : await r.json();
}

/* ---------- de tarjeta de Trello a siniestro (misma lógica que "Importar de Trello" en el portal) ---------- */
const SIN_ESTADOS = ["Gestionando reclamo", "Stros informados", "Espera respuesta", "Espera documentación", "En peritación", "Esperando facturas", "Esperando pago", "Pagado / cerrado", "Rechazado"];
const SIN_TIPOS = ["Cristales (Red Pilkington)", "Cristales (no Red Pilkington)", "Daño parcial", "Incendio total", "Incendio parcial", "Robo parcial", "Robo total", "Destrucción total", "RC / Sin responsabilidad", "Cerradura", "Granizo"];
const TRELLO_TIPO: Record<string, string> = {"Red Pilkington": "Cristales (Red Pilkington)", "Cristales - No Pilkington": "Cristales (no Red Pilkington)", "Cristales/Rueda/Cerradura": "Cristales (no Red Pilkington)",
  "Rueda - Cerradura": "Cerradura", "INC/RO PARCIAL": "Robo parcial", "DT/RT": "Destrucción total", "RC / Sin responsabilidad": "RC / Sin responsabilidad", "Daño parcial": "Daño parcial"};
const TRELLO_ESTADO: Record<string, string> = {"en peritacion": "En peritación", "espera documentacion": "Espera documentación"};
const normTxt = (t: unknown) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const titulo = (s: string) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim().replace(/(^|[\s,.(-])([a-zñáéíóúü])/g, (_a, b, c) => b + c.toUpperCase());
const estDe = (n: string) => { const k = normTxt(n); return TRELLO_ESTADO[k] || SIN_ESTADOS.find((e) => normTxt(e) === k) || n; };
const fechaAR = (iso: string | null) => { if (!iso) return null; return new Date(new Date(iso).getTime() - 3 * 3600e3).toISOString().slice(0, 10); };
const dmy = (t: string) => { const m = String(t).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null; };
const PAT = /\b([A-Z]{3}\s?\d{3}|[A-Z]{2}\s?\d{3}\s?[A-Z]{2})\b/;

// deno-lint-ignore no-explicit-any
type Tablero = { listas: Record<string, string>; etiq: Record<string, string>; cf: Record<string, string>; cfOpt: Record<string, string> };
// deno-lint-ignore no-explicit-any
function tablero(b: any): Tablero {
  const listas: Record<string, string> = {}, etiq: Record<string, string> = {}, cf: Record<string, string> = {}, cfOpt: Record<string, string> = {};
  for (const l of b.lists || []) listas[l.id] = l.name;
  for (const l of b.labels || []) etiq[l.id] = l.name;
  for (const f of b.customFields || []) { cf[f.id] = f.name; for (const o of f.options || []) cfOpt[o.id] = (o.value && o.value.text) || ""; }
  return { listas, etiq, cf, cfOpt };
}
// deno-lint-ignore no-explicit-any
function aSiniestro(c: any, T0: Tablero, comentarios: any[]) {
  const tit = String(c.name || "").replace(/\s+/g, " ").trim(), T = tit.toUpperCase();
  const sinRV = T.replace(/\b(RV|RE|FW|FWD|RV:)\s*:\s*/g, "");
  let nro = (T.match(/^(\d{3,7})\s*-/) || [])[1] || "";
  const mS = T.match(/STRO\.?\s*(?:N[º°O]\s*)?(\d[\d.\s]{2,8}\d)|SINIESTRO\s+(\d{3}\s?\d{3})\b/); if (!nro && mS) nro = (mS[1] || mS[2]).replace(/[.\s]/g, "");
  const pol = (T.match(/(?:P[OÓ]LIZAS?|PZA\.?)\s*(?:N(?:UMERO|°|º)?\s*)?(\d[\d/]{3,})/) || [])[1] || "";
  const pat = ((T.match(/PATENTE\s+([A-Z0-9]{6,7})/) || [])[1] || (sinRV.replace(/P[OÓ]LIZA.*?\d+/, "").match(PAT) || [])[1] || "").replace(/\s/g, "");
  let aseg = (T.match(/ASEG(?:URADO)?\.?\s+(?:TR\s+)?(.+?)(?:\s*-\s|\s+PATENTE|\s+3RO|$)/) || [])[1] || "";
  if (!aseg) { const p = sinRV.match(/\(([^)]+)\)/); if (p && !PAT.test(p[1]) && !/MERCANTIL|SANCOR|SEGUNDA|CAJA/.test(p[1])) aseg = p[1]; }
  if (!aseg) { const m = sinRV.match(/(?:DENUNCIA(?: SOCIO| ASEGURADO)?|SOCIO|P[OÓ]LIZA\s+[\d/]+)\s+([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ ,.]{3,}?)(?=\s+(?:P[OÓ]LIZA|PATENTE|\d|\(|-|TERCERO)|$)/); if (m) aseg = m[1]; }
  if (!aseg) { const m = sinRV.match(/(?:P[OÓ]LIZA|PZA\.?)\s*[\d/]+\s*-\s*([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ ,.]{2,}?)(?:\s*-|$)/); if (m) aseg = m[1]; }
  if (!aseg) { const m = sinRV.match(/P[OÓ]LIZAS?\s+[\d/]+(?:\s+Y\s+[\d/]+)*\s+([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ ,.]{3,}?)(?=\s*\(|\s*-|$)/); if (m) aseg = m[1]; }
  aseg = aseg.replace(/^(SOCIO|DENUNCIA|ASEGURADO)\s+/, "").split(" ").filter((w) => !/\d/.test(w) && !PAT.test(w) && !/^(PARABRISAS|PARARBRISAS|LUNETA|CRISTAL|PATENTE|DAÑOS?|PARCIALES?)$/.test(w)).join(" ").replace(/[\s,.;-]+$/, "").replace(/\s{2,}/g, " ").trim();
  const campos: Record<string, string> = {};
  for (const it of c.customFieldItems || []) campos[T0.cf[it.idCustomField]] = it.idValue ? T0.cfOpt[it.idValue] : (it.value && (it.value.text || it.value.number || it.value.date)) || "";
  const labs = (c.idLabels || []).map((i: string) => T0.etiq[i]).filter(Boolean);
  const tipo = labs.map((l: string) => TRELLO_TIPO[l] || (SIN_TIPOS.includes(l) ? l : "")).find(Boolean) || "";
  const creado = c.id ? new Date(parseInt(c.id.slice(0, 8), 16) * 1000).toISOString().slice(0, 10) : null;
  const comp = campos["Compañía"] || (/^\d{7}$/.test(pol.split("/")[0]) ? "Segurometal" : "");
  const tramite = labs.includes("Reclamos") || /RECLAMO TERCERO|RECLAMO .*TERCERO/.test(T) ? "Reclamo de un tercero" : /TERCERO/.test(T) ? "Reclamo a la compañía del tercero" : "Denuncia del asegurado";
  return {
    trello_id: c.id, trello_url: c.shortUrl || c.url || "", titulo: tit, asegurado: aseg ? titulo(aseg) : tit, poliza: pol, bien: pat, nro_siniestro: nro, compania: comp,
    organizador: campos["Organizador"] || "", cia_tercero: campos["Aseguradora del 3ro"] || "", tipo, tramite,
    estado: c.closed ? "Pagado / cerrado" : estDe(T0.listas[c.idList] || "Stros informados"),
    seguimiento: fechaAR(c.due), fecha: dmy(T.match(/FECHA (?:STRO|SINIESTRO)\s*(\d{1,2}\/\d{1,2}\/\d{4})/)?.[1] || "") || null, fecha_denuncia: creado,
    descripcion: String(c.desc || "").replace(/\[cid:[^\]]+\]/g, "").trim().slice(0, 6000),
    // deno-lint-ignore no-explicit-any
    adjuntos: (c.attachments || []).filter((a: any) => a.url).map((a: any) => ({ name: a.name || a.fileName || "archivo", url: a.url })),
    // deno-lint-ignore no-explicit-any
    notas: comentarios.map((a: any) => ({ f: String(a.date).slice(0, 10), t: ((a.memberCreator && a.memberCreator.fullName) ? a.memberCreator.fullName + ": " : "") + String(a.data?.text || "").slice(0, 4000), src: "trello" }))
      .sort((a, b) => b.f.localeCompare(a.f)),
    actualizado: new Date().toISOString(),
  };
}

// deno-lint-ignore no-explicit-any
// deno-lint-ignore no-explicit-any
async function guardar(db: any, filas: any[], dueno: string) {
  if (!filas.length) return 0;
  filas = [...new Map(filas.map((f) => [f.trello_id, f])).values()]; /* sin repetidas */
  // lo que ya está en el portal (de a 1000 filas): para conservar las notas y archivos cargados acá
  // deno-lint-ignore no-explicit-any
  const ya: Record<string, any> = {};
  if (filas.length === 1) {
    const { data } = await db.from("siniestros").select("trello_id, owner, adjuntos, notas").eq("trello_id", filas[0].trello_id);
    for (const x of data || []) ya[x.trello_id] = x;
  } else {
    for (let i = 0; ; i += 1000) {
      const { data, error } = await db.from("siniestros").select("trello_id, owner, adjuntos, notas").not("trello_id", "is", null).range(i, i + 999);
      if (error) throw error; for (const x of data || []) ya[x.trello_id] = x; if (!data || data.length < 1000) break;
    }
  }
  const unir = (f: any) => { const s = ya[f.trello_id]; if (!s) return { ...f, owner: dueno, docs: [] };
    const propios = (s.adjuntos || []).filter((a: any) => a.path); /* subidos desde el portal */
    // las notas escritas en el portal se conservan; los comentarios de Trello se reemplazan por los actuales
    const deTrello = new Set(f.notas.map((n: { t: string }) => n.t));
    const notasPortal = (s.notas || []).filter((n: any) => n.src !== "trello" && !deTrello.has(n.t));
    return { ...f, owner: s.owner || dueno, adjuntos: [...propios, ...f.adjuntos], notas: [...notasPortal, ...f.notas].sort((a: any, b: any) => String(b.f).localeCompare(String(a.f))) };
  };
  const nuevas = filas.filter((f) => !ya[f.trello_id]).map(unir), viejas = filas.filter((f) => ya[f.trello_id]).map(unir);
  for (let i = 0; i < nuevas.length; i += 200) { const { error } = await db.from("siniestros").upsert(nuevas.slice(i, i + 200), { onConflict: "trello_id" }); if (error) throw error; }
  for (let i = 0; i < viejas.length; i += 200) { const { error } = await db.from("siniestros").upsert(viejas.slice(i, i + 200), { onConflict: "trello_id" }); if (error) throw error; }
  return filas.length;
}

async function firmaOk(req: Request, cuerpo: string) {
  const sec = Deno.env.get("TRELLO_SECRET"); if (!sec) return true;
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(sec), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const f = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(cuerpo + URL_FN)));
  return btoa(String.fromCharCode(...f)) === req.headers.get("x-trello-webhook");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method === "HEAD" || req.method === "GET") return new Response("ok", { headers: cors }); /* Trello verifica la dirección con HEAD */
  try {
    if (!KEY || !TOKEN || !BOARD) return json({ error: "Faltan los secretos TRELLO_KEY, TRELLO_TOKEN y TRELLO_BOARD en Supabase." }, 500);
    let secreta = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!secreta) { try { const o = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"); secreta = o.default || Object.values(o)[0] as string || ""; } catch { /* nada */ } }
    const db = createClient(Deno.env.get("SUPABASE_URL")!, secreta);
    const cuerpo = await req.text();
    const b = cuerpo ? JSON.parse(cuerpo) : {};
    // dueño de las tarjetas nuevas: el primer administrador
    const { data: adm } = await db.from("perfiles").select("id").eq("rol", "admin").order("id").limit(1);
    const dueno = adm && adm[0] ? adm[0].id : null;
    if (!dueno) return json({ error: "No hay ningún usuario administrador." }, 500);

    /* ---- aviso de Trello (webhook) ---- */
    if (b.action) {
      if (!(await firmaOk(req, cuerpo))) return json({ error: "firma inválida" }, 401);
      const card = b.action.data && b.action.data.card;
      if (!card || !card.id) return json({ ok: true, nada: true });
      if (b.action.type === "deleteCard") { await db.from("siniestros").delete().eq("trello_id", card.id); return json({ ok: true, borrada: card.id }); }
      const [tb, c, com] = await Promise.all([
        trello(`/boards/${BOARD}`, "GET", { lists: "all", labels: "all", customFields: "true", fields: "name" }),
        trello(`/cards/${card.id}`, "GET", { customFieldItems: "true", attachments: "true", fields: "all" }),
        trello(`/cards/${card.id}/actions`, "GET", { filter: "commentCard", limit: "200" }),
      ]);
      await guardar(db, [aSiniestro(c, tablero(tb), com || [])], dueno);
      return json({ ok: true, tarjeta: card.id });
    }

    /* ---- pedidos desde el portal: solo la oficina ---- */
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: { user } } = await db.auth.getUser(token);
    if (!user) return json({ error: "Tenés que iniciar sesión." }, 401);
    const { data: yo } = await db.from("perfiles").select("rol, activo").eq("id", user.id).single();
    if (!yo || yo.rol !== "admin" || yo.activo === false) return json({ error: "Solo la oficina puede hacer esto." }, 403);

    if (b.accion === "conectar") {
      const tb = await trello(`/boards/${BOARD}`, "GET", { fields: "name,id" });
      const hooks = await trello(`/tokens/${TOKEN}/webhooks`);
      // deno-lint-ignore no-explicit-any
      const ya = (hooks || []).find((h: any) => h.idModel === tb.id && h.callbackURL === URL_FN);
      if (!ya) await trello("/webhooks", "POST", { callbackURL: URL_FN, idModel: tb.id, description: "Portal Bassini · siniestros" });
      return json({ ok: true, tablero: tb.name, yaEstaba: !!ya });
    }
    if (b.accion === "todo") {
      const tb = await trello(`/boards/${BOARD}`, "GET", { lists: "all", labels: "all", customFields: "true", fields: "name",
        cards: "all", card_customFieldItems: "true", card_attachments: "true", card_fields: "all" });
      // las abiertas y, de las archivadas, solo las de este año (son los cerrados del año)
      const desde = `${new Date().getFullYear()}-01-01`;
      // deno-lint-ignore no-explicit-any
      tb.cards = (tb.cards || []).filter((c: any) => !c.closed || String(c.dateLastActivity || "") >= desde);
      // comentarios del tablero (de a 1000, hasta 5 páginas)
      // deno-lint-ignore no-explicit-any
      let acc: any[] = [], antes = "";
      for (let i = 0; i < 5; i++) {
        const pg = await trello(`/boards/${BOARD}/actions`, "GET", { filter: "commentCard", limit: "1000", ...(antes ? { before: antes } : {}) });
        acc = acc.concat(pg || []); if (!pg || pg.length < 1000) break; antes = pg[pg.length - 1].id;
      }
      // deno-lint-ignore no-explicit-any
      const porTarjeta: Record<string, any[]> = {}; for (const a of acc || []) { const id = a.data?.card?.id; if (id) (porTarjeta[id] ||= []).push(a); }
      const T0 = tablero(tb);
      // deno-lint-ignore no-explicit-any
      const n = await guardar(db, (tb.cards || []).map((c: any) => aSiniestro(c, T0, porTarjeta[c.id] || [])), dueno);
      return json({ ok: true, tablero: tb.name, tarjetas: n });
    }
    return json({ error: "Pedido desconocido." }, 400);
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
