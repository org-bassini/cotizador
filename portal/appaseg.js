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
      <div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn ghost" href="${APP_URL}?demo" target="_blank" rel="noopener">Ver cómo se ve</a><button class="btn ghost" id="apDocs">📄 Subir documentos</button><button class="btn pri" id="apNuevo">+ Dar acceso</button></div></div>
    <div id="apCont"><p class="note" style="margin-top:16px">Cargando…</p></div>
    <div class="card mt" id="apDocsL"></div>`;
  $("#apNuevo").onclick = () => nuevoAcceso();
  $("#apDocs").onclick = () => subirDocs();
  pintarAppAseg(); pintarDocsApp();
}
async function pintarAppAseg() {
  const c = $("#apCont"); if (!c) return;
  let L; try { L = await DAPP.lista(); } catch (e) { c.innerHTML = `<div class="msg err">${esc(errApp(e))}</div>`; return; }
  const cols = [{t: "Asegurado", v: a => a.nombre, h: a => `<b>${esc(a.nombre || "—")}</b>${(a.nombres || []).length ? `<br><small class="note">Figura como: ${esc(a.nombres.join(" · "))}</small>` : ""}`},
    {t: "Mail", v: a => a.email}, {t: "Teléfono", v: a => a.telefono || ""},
    {t: "Último ingreso", v: a => a.ultimo || "", h: a => a.ultimo ? fCorta(new Date(a.ultimo).toLocaleDateString("sv-SE")) : '<span class="note">Todavía no entró</span>'},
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

/* =========================================================
   Documentos de las pólizas (PDF): la oficina los sube y el asegurado los ve en la app.
   Se guardan en el bucket "documentos" como SM/<póliza>/… o EN/<póliza>/… (docs.sql en el repo miseguro).
   ========================================================= */
const DOC_TIPOS = {poliza: "Póliza", certificado: "Certificado de cobertura", cupon: "Cupones de pago", endoso: "Endoso"};
const CIA_DOC = {SM: "Segurometal", EN: "El Norte"};
const MEMDOC = [];
const errDoc = e => /app_docs|polizas_vigentes|documentos|bucket|does not exist|schema cache/i.test(e.message || "") ? "Falta correr en Supabase el archivo docs.sql de Mi Seguro." : (e.message || String(e));
const DDOC = {
  _vig: null,
  /* pólizas de la última cartera de cada compañía: clave "SM/12345" → {cia, p, t, r} */
  async vigentes() { if (this._vig) return this._vig; let L;
    if (DEMO) { const ult = {}; MEM.registros.filter(r => r.tipo === "cartera").forEach(r => { if (!ult[r.compania] || r.periodo > ult[r.compania]) ult[r.compania] = r.periodo; });
      L = MEM.registros.filter(r => r.tipo === "cartera" && r.periodo === ult[r.compania]).map(r => ({cia: r.compania === "Segurometal" ? "SM" : "EN", p: r.datos.p, t: r.datos.t, r: r.datos.r})); }
    else { L = []; for (let i = 0; ; i += 1000) { const {data, error} = await sb.rpc("polizas_vigentes").range(i, i + 999); if (error) throw error; L.push(...data); if (data.length < 1000) break; } }
    const m = new Map(); L.forEach(x => m.set(x.cia + "/" + x.p, x)); return (this._vig = m); },
  async lista() { if (DEMO) return MEMDOC.slice(); return traerTodo("app_docs", "*", q => q.order("creado", {ascending: false})); },
  async subir(it) { const path = `${it.cia}/${it.pol}/${Date.now()}-${it.tipo}-${Math.random().toString(36).slice(2, 7)}.pdf`;
    const fila = {cia: it.cia, poliza: it.pol, tipo: it.tipo, nombre: it.file.name, asegurado: it.aseg || "", path};
    if (DEMO) { MEMDOC.unshift(Object.assign({id: path, creado: new Date().toISOString()}, fila)); return path; }
    const {error} = await sb.storage.from("documentos").upload(path, it.file, {contentType: "application/pdf"}); if (error) throw error;
    const {error: e2} = await sb.from("app_docs").insert(fila); if (e2) { await sb.storage.from("documentos").remove([path]); throw e2; } return path; },
  async borrar(docs) { if (!docs.length) return; if (DEMO) { docs.forEach(d => { const i = MEMDOC.indexOf(d); if (i >= 0) MEMDOC.splice(i, 1); }); return; }
    await sb.storage.from("documentos").remove(docs.map(d => d.path));
    const {error} = await sb.from("app_docs").delete().in("id", docs.map(d => d.id)); if (error) throw error; },
  async ver(d) { if (DEMO) return alert("En la demostración no se guardan archivos."); const w = window.open("", "_blank");
    const {data, error} = await sb.storage.from("documentos").createSignedUrl(d.path, 600); if (error) { if (w) w.close(); return alert(error.message); } if (w) w.location = data.signedUrl; else open(data.signedUrl); }
};

/* leer el PDF y adivinar compañía, póliza y tipo de documento */
async function leerDoc(file, VIG) {
  const it = {file, cia: "", pol: "", tipo: "", aseg: "", ok: false};
  let txt = "", p1 = "";
  try { const lib = await cargarPdfjs(), pdf = await lib.getDocument({data: await file.arrayBuffer()}).promise;
    for (let i = 1; i <= Math.min(pdf.numPages, 6); i++) { const t = (await (await pdf.getPage(i)).getTextContent()).items.map(x => x.str).join(" "); txt += " " + t; if (i === 1) p1 = t; } } catch (e) { it.err = "No se pudo leer el PDF"; }
  const fn = file.name, T = normTxt(txt), P1 = normTxt(p1 + " " + fn);
  it.cia = /segurometal/i.test(txt + fn) ? "SM" : /el norte|norte seguros|elnorte/i.test(txt + fn) ? "EN" : "";
  it.tipo = /cupon|talon de pago|codigo de barras|pago facil|rapipago|cobro express/.test(P1) ? "cupon"
    : /certificado|mercosur|tarjeta de circulacion|constancia de cobertura|constancia de seguro/.test(P1) ? "certificado"
    : /\bendoso\b|suplemento/.test(normTxt(fn)) || /\bendoso n|\bendoso:|tipo de endoso/.test(P1) ? "endoso" : "poliza";
  /* números del archivo y del texto que coinciden con una póliza vigente */
  const nums = new Set(); const add = s => { const n = String(s).replace(/\D/g, "").replace(/^0+/, ""); if (n.length >= 3) nums.add(n); };
  for (const m of (fn + " " + txt).matchAll(/\d[\d.\-\/ ]{2,}\d|\d{3,}/g)) { add(m[0]); m[0].split(/[.\-\/ ]/).forEach(add); }
  const cands = []; for (const n of nums) for (const c of it.cia ? [it.cia] : ["SM", "EN"]) { const v = VIG.get(c + "/" + n); if (v) cands.push(v); }
  /* si hay varias, la que tiene el apellido del asegurado en el texto */
  const ape = v => normTxt(v.t).split(/[ ,]+/).filter(w => w.length > 2);
  const puntos = v => ape(v).filter(w => T.includes(w)).length * 10 + String(v.p).length;
  cands.sort((a, b) => puntos(b) - puntos(a));
  if (cands[0]) { it.cia = cands[0].cia; it.pol = cands[0].p; it.aseg = cands[0].t; it.rama = cands[0].r; it.ok = true; }
  return it;
}

function subirDocs() {
  let ITEMS = [], VIG = null;
  const M = modal(`<h3 style="margin:0">Subir documentos para la app</h3>
    <p class="note" style="margin:6px 0 12px">Soltá los PDF tal cual los bajás de la compañía (pólizas, certificados de cobertura, cupones, endosos). El portal reconoce de qué póliza es cada uno: revisalo antes de subir. El asegurado los ve en Mi Seguro, en la póliza que corresponde.</p>
    <div class="drop" id="dDrop" style="padding:22px"><b>Arrastrá los PDF acá</b><br><span style="color:var(--gris);font-size:14px">o tocá para elegirlos · podés soltar muchos juntos</span><input type="file" id="dFile" accept=".pdf,application/pdf" multiple hidden></div>
    <div id="dLista" class="mt"></div>
    <label class="note" style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" id="dRee" checked> Reemplazar la póliza, el certificado o los cupones anteriores de esa misma póliza (los endosos se suman)</label>
    <p class="note" id="dMsg"></p>
    <div class="modal-pie"><span></span><span style="display:flex;gap:8px"><button class="btn ghost" data-cerrar>Cancelar</button><button class="btn pri" id="dOk" disabled>Subir</button></span></div>`, 820);
  const pintar = () => {
    const okN = ITEMS.filter(x => x.cia && x.pol && x.tipo && !x.hecho).length;
    M.q("#dOk").disabled = !okN; M.q("#dOk").textContent = okN ? `Subir ${okN} documento${okN === 1 ? "" : "s"}` : "Subir";
    M.q("#dLista").innerHTML = ITEMS.length ? `<div class="tabla-wrap"><table class="tabla"><thead><tr><th>Archivo</th><th>Compañía</th><th>Póliza</th><th>Documento</th><th></th></tr></thead><tbody>${ITEMS.map((x, i) => `<tr${x.hecho ? ' style="opacity:.5"' : ""}>
      <td style="max-width:200px;word-break:break-all"><small>${esc(x.file.name)}</small>${x.leyendo ? '<br><small class="note">Leyendo…</small>' : ""}</td>
      <td><select class="i" data-k="cia" data-i="${i}" style="min-width:110px"><option value="">—</option>${Object.entries(CIA_DOC).map(([k, v]) => `<option value="${k}"${x.cia === k ? " selected" : ""}>${v}</option>`).join("")}</select></td>
      <td><input class="i" data-k="pol" data-i="${i}" value="${esc(x.pol)}" style="width:110px" inputmode="numeric">
        <br><small style="color:${x.pol && x.cia && VIG && VIG.get(x.cia + "/" + x.pol) ? "var(--ok)" : "#B42318"}">${x.leyendo ? "" : !x.pol ? "⚠ No la encontré: escribila" : VIG && VIG.get(x.cia + "/" + x.pol) ? "✓ " + esc(VIG.get(x.cia + "/" + x.pol).t) + " · " + esc(VIG.get(x.cia + "/" + x.pol).r || "") : "⚠ No está en la cartera vigente"}</small></td>
      <td><select class="i" data-k="tipo" data-i="${i}">${Object.entries(DOC_TIPOS).map(([k, v]) => `<option value="${k}"${x.tipo === k ? " selected" : ""}>${v}</option>`).join("")}</select></td>
      <td>${x.hecho ? "✓ Subido" : x.error ? `<small style="color:#B42318">${esc(x.error)}</small>` : `<button class="lnk" data-qi="${i}" title="Sacar">✕</button>`}</td></tr>`).join("")}</tbody></table></div>` : ""; };
  const agregar = async files => {
    files = [...files].filter(f => /\.pdf$/i.test(f.name) || f.type === "application/pdf"); if (!files.length) return;
    M.q("#dMsg").textContent = "";
    try { VIG = VIG || await DDOC.vigentes(); } catch (e) { M.q("#dMsg").textContent = errDoc(e); return; }
    const nuevos = files.map(f => ({file: f, cia: "", pol: "", tipo: "poliza", leyendo: true})); ITEMS.push(...nuevos); pintar();
    for (const n of nuevos) { const r = await leerDoc(n.file, VIG); Object.assign(n, r, {leyendo: false}); pintar(); }
  };
  const drop = M.q("#dDrop"), inp = M.q("#dFile");
  drop.onclick = () => inp.click(); inp.onchange = () => { agregar(inp.files); inp.value = ""; };
  drop.ondragover = e => { e.preventDefault(); drop.classList.add("over"); }; drop.ondragleave = () => drop.classList.remove("over");
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove("over"); agregar(e.dataTransfer.files); };
  M.q("#dLista").onchange = M.q("#dLista").oninput = e => { const el = e.target.closest("[data-k]"); if (!el) return; const x = ITEMS[+el.dataset.i];
    x[el.dataset.k] = el.dataset.k === "pol" ? el.value.replace(/\D/g, "").replace(/^0+/, "") : el.value;
    const v = VIG && VIG.get(x.cia + "/" + x.pol); x.aseg = v ? v.t : "";
    if (e.type === "change") pintar(); else { M.q("#dOk").disabled = !ITEMS.some(y => y.cia && y.pol && !y.hecho); } };
  M.q("#dLista").onclick = e => { const b = e.target.closest("[data-qi]"); if (b) { ITEMS.splice(+b.dataset.qi, 1); pintar(); } };
  M.q("#dOk").onclick = async () => {
    const L = ITEMS.filter(x => x.cia && x.pol && x.tipo && !x.hecho), raros = L.filter(x => !VIG.get(x.cia + "/" + x.pol));
    if (raros.length && !confirm(`${raros.length} documento${raros.length === 1 ? " es" : "s son"} de pólizas que no están en la última cartera publicada (${raros.map(x => x.pol).join(", ")}). El asegurado los va a ver recién cuando la póliza aparezca en la cartera.\n\n¿Subir igual?`)) return;
    M.q("#dOk").disabled = true; const ree = M.q("#dRee").checked;
    let viejos = []; if (ree) { try { viejos = await DDOC.lista(); } catch (e) { M.q("#dMsg").textContent = errDoc(e); M.q("#dOk").disabled = false; return; } }
    let ok = 0;
    for (const x of L) { M.q("#dMsg").textContent = `Subiendo ${ok + 1} de ${L.length}…`;
      try { const path = await DDOC.subir(x); x.hecho = true; ok++;
        if (ree && x.tipo !== "endoso") await DDOC.borrar(viejos.filter(d => d.cia === x.cia && d.poliza === x.pol && d.tipo === x.tipo && d.path !== path)); }
      catch (e) { x.error = errDoc(e); } pintar(); }
    M.q("#dMsg").textContent = `Listo: se subieron ${ok} de ${L.length}.`; pintarDocsApp();
    if (ok === L.length && ITEMS.every(x => x.hecho)) { M.cerrar(); avisoCoti(`Se subieron ${ok} documento${ok === 1 ? "" : "s"}. Los asegurados ya los ven en Mi Seguro.`, "ok"); }
  };
}

let DOCQ = "";
async function pintarDocsApp() {
  const c = $("#apDocsL"); if (!c) return;
  let L; try { L = await DDOC.lista(); } catch (e) { c.innerHTML = `<h3 style="margin:0 0 6px">Documentos subidos</h3><p class="note">${esc(errDoc(e))}</p>`; return; }
  const filtrar = () => L.filter(d => !DOCQ || coincide(d.asegurado + " " + d.poliza, DOCQ));
  const cols = [{t: "Asegurado", v: d => d.asegurado || ""}, {t: "Compañía", v: d => CIA_DOC[d.cia] || d.cia}, {t: "Póliza", v: d => d.poliza},
    {t: "Documento", v: d => DOC_TIPOS[d.tipo] || d.tipo}, {t: "Subido", v: d => d.creado, h: d => fCorta(new Date(d.creado).toLocaleDateString("sv-SE"))},
    {t: "", v: () => "", h: d => `<button class="lnk" data-dver="${esc(d.id)}">Ver</button> &nbsp; <button class="lnk" data-dbor="${esc(d.id)}" style="color:#B42318">Borrar</button>`}];
  c.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px"><h3 style="margin:0">Documentos subidos <span class="note" style="font-weight:400">· ${ES.n(L.length)}</span></h3>
      ${L.length ? `<label class="buscador" style="max-width:320px">${LUPA}<input class="i" id="dQ" placeholder="Buscar asegurado o póliza" value="${esc(DOCQ)}"></label>` : ""}</div>
    ${L.length ? '<div id="dTabla"></div>' : '<p class="note" style="margin:0">Todavía no subiste documentos. Tocá “📄 Subir documentos”.</p>'}`;
  const tabla = () => tablaOrden($("#dTabla"), "app-docs", cols, filtrar(), {def: 4, dirDef: -1, porPag: 25});
  if (L.length) { tabla(); let t; $("#dQ").oninput = e => { clearTimeout(t); t = setTimeout(() => { DOCQ = e.target.value; tabla(); }, 250); }; }
  c.onclick = async e => { const v = e.target.closest("[data-dver]"), b = e.target.closest("[data-dbor]");
    if (v) DDOC.ver(L.find(d => d.id === v.dataset.dver));
    if (b) { const d = L.find(x => x.id === b.dataset.dbor); if (!confirm(`¿Borrar ${DOC_TIPOS[d.tipo]} de la póliza ${d.poliza}${d.asegurado ? " (" + d.asegurado + ")" : ""}? El asegurado deja de verlo.`)) return;
      try { await DDOC.borrar([d]); pintarDocsApp(); } catch (er) { alert(errDoc(er)); } } };
}
