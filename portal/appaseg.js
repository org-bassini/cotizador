/* =========================================================
   App de asegurados (Mi Seguro, org-bassini.github.io/miseguro): la oficina da acceso a un asegurado y le manda el link para crear su clave.
   Tabla app_asegurados + función app-acceso (app.sql en el repo miseguro y supabase/functions/app-acceso).
   ========================================================= */
const APP_URL = "https://org-bassini.github.io/miseguro/";
const MEMA = [];
const DAPP = {
  async lista() { if (DEMO) return MEMA.slice();
    const {data, error} = await sb.from("app_asegurados").select("*").order("creado", {ascending: false}); if (error) throw error; return data; },
  async pedir(body) {
    if (DEMO) { if (body.accion === "crear") { const a = {id: "d" + Date.now(), email: body.email, nombre: body.nombre, nombres: body.nombres, telefono: body.telefono, activo: true, creado: new Date().toISOString()}; MEMA.unshift(a); return {ok: true, id: a.id, link: APP_URL + "?demo"}; }
      if (body.accion === "baja") { const a = MEMA.find(x => x.id === body.id); if (a) a.activo = false; return {ok: true}; }
      return {ok: true, link: APP_URL + "?demo"}; }
    const {data, error} = await sb.functions.invoke("app-acceso", {body: Object.assign({redirectTo: APP_URL}, body)});
    if (error) { let m = error.message; try { m = (await error.context.json()).error || m; } catch (e) {} throw new Error(/not found|404/i.test(m) ? "Falta crear la función app-acceso en Supabase." : m); }
    if (data && data.error) throw new Error(data.error); return data; }
};
DAPP.editar = async (id, cambios) => { if (DEMO) { Object.assign(MEMA.find(x => x.id === id) || {}, cambios); return; }
  const {error} = await sb.from("app_asegurados").update(cambios).eq("id", id); if (error) throw error; };
const errApp = e => /app_asegurados|does not exist|schema cache/i.test(e.message || "") ? "Falta correr en Supabase el archivo app.sql de Mi Seguro." : (e.message || String(e));
const telWaApp = t => { let n = String(t || "").replace(/\D/g, "").replace(/^0/, ""); if (!n) return ""; if (!n.startsWith("54")) n = "549" + n; return n; };

async function vAppAseg(v) {
  v.innerHTML = `<div class="ph" style="margin-bottom:6px"><div><h2 class="t" style="margin:0">App de asegurados</h2>
      <p class="st" style="margin:4px 0 0">Cada asegurado ve sus pólizas de todas las compañías, sus cuotas y el estado de sus siniestros. Vos le das el acceso y le mandás el link.</p></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn ghost" href="${APP_URL}?demo" target="_blank" rel="noopener">Ver cómo se ve</a><button class="btn pri" id="apNuevo">+ Dar acceso</button></div></div>
    <div id="apCont"><p class="note" style="margin-top:16px">Cargando…</p></div>`;
  $("#apNuevo").onclick = () => nuevoAcceso();
  pintarAppAseg();
}
async function pintarAppAseg() {
  const c = $("#apCont"); if (!c) return;
  let L; try { L = await DAPP.lista(); } catch (e) { c.innerHTML = `<div class="msg err">${esc(errApp(e))}</div>`; return; }
  const cols = [{t: "Asegurado", v: a => a.nombre, h: a => `<b>${esc(a.nombre || "—")}</b>${(a.nombres || []).length ? `<br><small class="note">Figura como: ${esc(a.nombres.join(" · "))}</small>` : ""}`},
    {t: "Mail", v: a => a.email}, {t: "Teléfono", v: a => a.telefono || ""},
    {t: "Último ingreso", v: a => a.ultimo || "", h: a => a.ultimo ? fCorta(a.ultimo) : '<span class="note">Todavía no entró</span>'},
    {t: "Estado", v: a => a.activo ? 1 : 0, h: a => a.activo ? '<span class="res ok">Activo</span>' : '<span class="res">De baja</span>'},
    {t: "", v: () => "", h: a => `${a.activo ? `<button class="lnk" data-aedit="${a.id}">Editar</button> &nbsp; ` : ""}<button class="lnk" data-alink="${a.id}">${a.activo ? "Link nuevo" : "Reactivar"}</button>${a.activo ? ` &nbsp; <button class="lnk" data-abaja="${a.id}" style="color:#B42318">Dar de baja</button>` : ""}`}];
  c.innerHTML = `<div class="card mt"><div class="kpis k2" style="margin-bottom:12px">
      <div class="card kpi"><div class="lbl">Con acceso</div><div class="val">${ES.n(L.filter(a => a.activo).length)}</div></div>
      <div class="card kpi"><div class="lbl">Ya entraron</div><div class="val">${ES.n(L.filter(a => a.activo && a.ultimo).length)}</div></div>
      <div class="card kpi"><div class="lbl">Todavía no entraron</div><div class="val">${ES.n(L.filter(a => a.activo && !a.ultimo).length)}</div></div></div>
    ${L.length ? '<div id="apTabla"></div>' : '<p class="note">Todavía no le diste acceso a ningún asegurado. Tocá “+ Dar acceso”.</p>'}</div>`;
  if (L.length) tablaOrden($("#apTabla"), "app-aseg", cols, L, {def: 0, porPag: 50});
  c.onclick = async e => {
    const l = e.target.closest("[data-alink]"), b = e.target.closest("[data-abaja]"), ed = e.target.closest("[data-aedit]");
    if (ed) return nuevoAcceso(null, L.find(x => x.id === ed.dataset.aedit));
    if (l) { const a = L.find(x => x.id === l.dataset.alink); l.disabled = true;
      try { const r = await DAPP.pedir({accion: "link", id: a.id}); mostrarLink(a, r.link, r); pintarAppAseg(); } catch (er) { alert(errApp(er)); } l.disabled = false; }
    if (b) { const a = L.find(x => x.id === b.dataset.abaja); if (!confirm(`¿Sacarle el acceso a la app a ${a.nombre}?`)) return;
      try { await DAPP.pedir({accion: "baja", id: a.id}); pintarAppAseg(); } catch (er) { alert(errApp(er)); } }
  };
}
/* el link para crear la clave: copiar o mandarlo por WhatsApp */
function mostrarLink(a, link, r) {
  if (r && r.mail) { const txt = `Hola ${String(a.nombre || "").split(" ")[0]}! 👋 Ya podés ver todas tus pólizas, tus cuotas y tus siniestros en la app de Organización Bassini.\n\nTe mandamos un mail a ${a.email} con el link para crear tu clave (revisá también el correo no deseado). Después entrás siempre desde ${APP_URL} con tu mail y tu clave.`, n = telWaApp(a.telefono);
    const M = modal(`<h3 style="margin:0">Acceso creado</h3><div class="msg ok" style="margin:10px 0">✉️ Le mandamos un mail a <b>${esc(a.email)}</b> con el link para crear su clave (vale 24 horas).</div>
      <p class="note" style="margin:0 0 8px">Si querés, avisale por WhatsApp que le llegó el mail:</p><textarea class="i" rows="6" id="amTxt" style="font:inherit;width:100%">${esc(txt)}</textarea>
      <div class="modal-pie"><span></span><span style="display:flex;gap:8px"><button class="btn ghost" data-cerrar>Cerrar</button><a class="btn pri" target="_blank" rel="noopener" href="https://api.whatsapp.com/send?${n ? "phone=" + n + "&" : ""}text=${encodeURIComponent(txt)}">💬 Avisar por WhatsApp</a></span></div>`, 560);
    return; }
  if (!link) return avisoCoti(`${esc(a.nombre)} ya usa el portal: entra a Mi Seguro (${esc(APP_URL)}) con el mismo mail y la misma clave.`, "ok");
  const txt = `Hola ${String(a.nombre || "").split(" ")[0]}! 👋 Ya podés ver todas tus pólizas, tus cuotas y tus siniestros en la app de Organización Bassini.\n\nEntrá a este link para crear tu clave (vale por 24 horas):\n${link}\n\nDespués entrás siempre desde ${APP_URL} con tu mail (${a.email}) y tu clave. Te recomendamos agregarla a la pantalla de inicio del celular.`;
  const n = telWaApp(a.telefono);
  const M = modal(`<h3 style="margin:0">Link para ${esc(a.nombre)}</h3>
    ${r && r.mail ? `<div class="msg ok" style="margin:8px 0">✉️ Le mandamos un mail a <b>${esc(a.email)}</b> con el link para crear su clave. Si querés, también se lo podés mandar por WhatsApp.</div>`
      : r && r.mailError ? `<div class="msg err" style="margin:8px 0">No se pudo mandar el mail (${esc(r.mailError)}). Mandale el link por WhatsApp.</div>` : ""}
    <p class="note" style="margin:6px 0 10px">Con este link crea su clave. Vence en 24 horas: si no lo usa a tiempo, generale uno nuevo.</p>
    <textarea class="i" id="alTxt" rows="9" style="font:inherit;width:100%;resize:vertical">${esc(txt)}</textarea>
    <div class="modal-pie"><button class="btn ghost" id="alCop">Copiar</button><span style="display:flex;gap:8px"><button class="btn ghost" data-cerrar>Cerrar</button>
      <a class="btn pri" target="_blank" rel="noopener" id="alWa" href="https://${n ? "api.whatsapp.com/send?phone=" + n + "&" : "api.whatsapp.com/send?"}text=${encodeURIComponent(txt)}">💬 Enviar por WhatsApp</a></span></div>`, 600);
  M.q("#alTxt").oninput = e => { M.q("#alWa").href = `https://${n ? "api.whatsapp.com/send?phone=" + n + "&" : "api.whatsapp.com/send?"}text=${encodeURIComponent(e.target.value)}`; };
  M.q("#alCop").onclick = async () => { try { await navigator.clipboard.writeText(M.q("#alTxt").value); M.q("#alCop").textContent = "✓ Copiado"; } catch (e) { M.q("#alTxt").select(); } };
}
/* dar acceso: se busca al asegurado en la cartera (puede figurar con más de un nombre) */
function nuevoAcceso(pre, ed) {
  const elegidos = new Set(ed ? ed.nombres || [] : pre ? [pre] : []);
  const M = modal(`<h3 style="margin:0">${ed ? "Editar acceso de " + esc(ed.nombre || "") : "Dar acceso a la app"}</h3>
    <p class="note" style="margin:6px 0 12px">${ed ? "Destildá los nombres que <b>no</b> son esta persona (con ✕ o en la lista) y buscá si falta alguno. Ve las pólizas que figuran a esos nombres en la última cartera publicada." : "Buscalo en la cartera y <b>tildá todos los nombres que son esa persona</b> (por ejemplo, cómo figura en cada compañía). Revisá las pólizas de cada uno antes de tildar."}</p>
    <label class="buscador">${LUPA}<input class="i" id="naQ" placeholder="Apellido y nombre (mínimo 3 letras)" autocomplete="off"></label>
    <div id="naRes" style="max-height:220px;overflow:auto;margin-top:8px"></div>
    <div id="naSel" class="mt"></div>
    <div class="ifiltros mt"><label style="flex:2">Nombre para saludarlo<input class="i" id="naNom" placeholder="Ej: Guido"></label></div>
    <div class="ifiltros"><label style="flex:2">Mail (con esto entra)<input class="i" id="naMail" type="email" placeholder="nombre@mail.com"${ed ? ` value="${esc(ed.email || "")}" readonly title="El mail no se puede cambiar: si está mal, dale de baja y creá el acceso de nuevo"` : ""}></label><label>WhatsApp<input class="i" id="naTel" placeholder="2983 123456" value="${ed ? esc(ed.telefono || "") : ""}"></label></div>
    <p class="note" id="naMsg"></p>
    <div class="modal-pie"><span></span><span style="display:flex;gap:8px"><button class="btn ghost" data-cerrar>Cancelar</button><button class="btn pri" id="naOk">${ed ? "Guardar cambios" : "Crear acceso"}</button></span></div>`, 620);
  const pSel = () => { M.q("#naSel").innerHTML = elegidos.size ? `<b style="font-size:13px">Es la misma persona (${elegidos.size} nombre${elegidos.size === 1 ? "" : "s"}):</b> ${[...elegidos].map(n => `<span class="rchip on" style="margin:2px">${esc(n)} <a href="#" data-naq="${esc(n)}" style="color:inherit">✕</a></span>`).join("")}` : "";
    /* el primer nombre, para saludarlo en la app (se puede corregir) */
    if (elegidos.size && !M.q("#naNom").dataset.tocado) M.q("#naNom").value = nombreSaludo([...elegidos]) || ""; };
  M.q("#naNom").oninput = () => { M.q("#naNom").dataset.tocado = "1"; };
  if (ed) { M.q("#naNom").value = ed.nombre || ""; M.q("#naNom").dataset.tocado = "1"; }
  pSel();
  let t, nb = 0;
  M.q("#naQ").oninput = e => { clearTimeout(t); const q = e.target.value.trim(); if (q.length < 3) { M.q("#naRes").innerHTML = ""; return; }
    t = setTimeout(async () => { const yo = ++nb; M.q("#naRes").innerHTML = '<p class="note">Buscando…</p>';
      let R; try { R = await DATA.buscarAsegurado(q); } catch (er) { M.q("#naRes").innerHTML = `<p class="note">${esc(er.message)}</p>`; return; } if (yo !== nb) return;
      /* último mes de cada póliza, agrupado por cómo figura el nombre */
      const ult = {}; for (const r of R) { const k = r.compania + "|" + r.datos.p; if (!ult[k] || String(r.periodo) > String(ult[k].periodo)) ult[k] = r; }
      const g = {}; for (const r of Object.values(ult)) { const n = r.datos.t; (g[n] ||= {n, pols: []}).pols.push(r); }
      ULT = Object.values(g).sort((a, b) => a.n.localeCompare(b.n)).slice(0, 40); pRes(); }, 300); };
  let ULT = [];
  const pRes = () => { M.q("#naRes").innerHTML = ULT.map(x => `<label class="naitem${elegidos.has(x.n) ? " on" : ""}"><input type="checkbox" data-nan="${esc(x.n)}"${elegidos.has(x.n) ? " checked" : ""}>
      <span><b>${esc(x.n)}</b> <span class="note">· ${x.pols.length} póliza${x.pols.length === 1 ? "" : "s"}</span>
      <small class="note" style="display:block;margin-top:2px">${x.pols.slice(0, 6).map(r => `${esc(r.compania === "Segurometal" ? "SM" : "EN")} ${esc(r.datos.p)} · ${esc(r.datos.r || "")}`).join(" &nbsp;|&nbsp; ")}${x.pols.length > 6 ? ` … y ${x.pols.length - 6} más` : ""}</small></span></label>`).join("") || '<p class="note">No aparece en la cartera.</p>'; };
  M.q("#naRes").onchange = e => { const b = e.target.closest("[data-nan]"); if (!b) return; b.checked ? elegidos.add(b.dataset.nan) : elegidos.delete(b.dataset.nan); pSel(); pRes(); };
  M.q("#naSel").onclick = e => { const a = e.target.closest("[data-naq]"); if (a) { e.preventDefault(); elegidos.delete(a.dataset.naq); pSel(); pRes(); } };
  M.q("#naOk").onclick = async () => {
    const nombre = M.q("#naNom").value.trim(), email = M.q("#naMail").value.trim(), telefono = M.q("#naTel").value.trim();
    if (!elegidos.size) return M.q("#naMsg").textContent = "Tildá al asegurado en la cartera.";
    if (ed) { if (!nombre) return M.q("#naNom").focus();
      if (!confirm(`${nombre} va a ver las pólizas a nombre de:\n\n• ${[...elegidos].join("\n• ")}\n\n¿Son todos la misma persona?`)) return;
      M.q("#naOk").disabled = true;
      try { await DAPP.editar(ed.id, {nombre, telefono, nombres: [...elegidos], polizas: []}); M.cerrar(); avisoCoti(`Listo, se actualizó el acceso de ${esc(nombre)}. La próxima vez que abra la app ve solo esas pólizas.`, "ok"); pintarAppAseg(); }
      catch (er) { M.q("#naMsg").textContent = errApp(er); M.q("#naOk").disabled = false; } return; }
    if (!confirm(`Vas a darle acceso a ${nombre || [...elegidos][0]} con ${elegidos.size} nombre${elegidos.size === 1 ? "" : "s"} de la cartera:\n\n• ${[...elegidos].join("\n• ")}\n\n¿Son todos la misma persona?`)) return;
    if (!nombre) { M.q("#naMsg").textContent = "Escribí el nombre para saludarlo."; return M.q("#naNom").focus(); }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return M.q("#naMail").focus();
    M.q("#naOk").disabled = true; M.q("#naMsg").textContent = "Creando el acceso…";
    try { const r = await DAPP.pedir({accion: "crear", nombre: nombre || [...elegidos][0], email, telefono, nombres: [...elegidos]});
      M.cerrar(); mostrarLink({nombre: nombre || [...elegidos][0], email, telefono}, r.link, r); pintarAppAseg(); }
    catch (er) { M.q("#naMsg").textContent = errApp(er); M.q("#naOk").disabled = false; }
  };
  if (ed && elegidos.size) { const ap = [...elegidos][0].split(/[ ,]+/)[0]; if (ap.length >= 3) { M.q("#naQ").value = ap; M.q("#naQ").dispatchEvent(new Event("input")); } }
  setTimeout(() => M.q("#naQ").focus(), 50);
}
