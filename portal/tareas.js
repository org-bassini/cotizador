/* =========================================================
   Tareas: lista de pendientes de cada productor (estilo "To Do").
   Tabla tareas (supabase/tareas.sql). Cada uno ve las suyas; la oficina ve todas y puede asignar.
   ========================================================= */
const TAR = {lista: [], perf: [], filtro: "pend", de: "yo", verHechas: false, err: "", orden: (() => { try { return (localStorage.getItem("portal-tareas-orden") || "alfa").replace("vence", "alfa"); } catch (e) { return "alfa"; } })()};
const tMod = t => t.actualizado || t.creado || "";
const MEMT = [
  {id: "t1", usuario: "demo-pas", creado_por: "demo-pas", titulo: "Adherir al débito la póliza 5497938", asegurado: "Rodriguez Hector Marcelo", poliza: "5497938", vence: null, importante: true, hecha: false, nota: "Pidió pasar a débito con la tarjeta Visa", creado: new Date().toISOString()},
  {id: "t2", usuario: "demo-pas", creado_por: "demo-pas", titulo: "Mandar cotización de hogar", asegurado: "Colonna Ramiro", poliza: "", vence: null, importante: false, hecha: false, nota: "", creado: new Date().toISOString()},
  {id: "t3", usuario: "demo-pas", creado_por: "demo-admin", titulo: "Pedir fotos de inspección", asegurado: "", poliza: "", vence: null, importante: false, hecha: true, nota: "", creado: new Date().toISOString()}
];
(() => { const d = n => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); }; MEMT[0].vence = d(-2); MEMT[1].vence = d(0); MEMT[2].vence = d(-5); })();

const DT = {
  async lista() { if (DEMO) return MEMT.filter(t => esAdmin() || t.usuario === PERFIL.id || t.creado_por === PERFIL.id).map(t => Object.assign({}, t));
    const out = []; for (let i = 0; ; i += 1000) { const {data, error} = await sb.from("tareas").select("*").order("creado", {ascending: false}).range(i, i + 999); if (error) throw error; out.push(...data); if (data.length < 1000) return out; } },
  async guardar(t) {
    const f = {titulo: t.titulo, nota: t.nota || "", vence: t.vence || null, importante: !!t.importante, hecha: !!t.hecha, hecha_en: t.hecha ? (t.hecha_en || new Date().toISOString()) : null,
      asegurado: t.asegurado || "", poliza: t.poliza || "", usuario: t.usuario || PERFIL.id, adjuntos: t.adjuntos || [], pasos: t.pasos || [], actualizado: new Date().toISOString()};
    if (DEMO) { if (t.id) { Object.assign(MEMT.find(x => x.id === t.id), f); return Object.assign({}, t, f); }
      const n = Object.assign({id: "t" + Date.now(), creado_por: PERFIL.id, creado: new Date().toISOString()}, f); MEMT.unshift(n); return Object.assign({}, n); }
    const q = t.id ? sb.from("tareas").update(f).eq("id", t.id) : sb.from("tareas").insert(Object.assign({creado_por: PERFIL.id}, f));
    const {data, error} = await q.select().single(); if (error) throw error; return data; },
  /* archivos: van a la carpeta del dueño de la tarea, así lo ven él y la oficina */
  async subir(file, usuario) {
    const path = `${DEMO ? "demo" : (usuario || PERFIL.id)}/tareas/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, "_")}`;
    if (DEMO) { MEMI.archivos[path] = URL.createObjectURL(file); return path; }
    const {error} = await sb.storage.from("adjuntos").upload(path, file, {upsert: false, contentType: file.type || "application/octet-stream"}); if (error) throw error; return path; },
  async borrar(id) { const t = TAR.lista.find(x => x.id === id); for (const a of (t && t.adjuntos) || []) await DI.quitarArchivo(a.path).catch(() => {});
    if (DEMO) { const i = MEMT.findIndex(x => x.id === id); if (i >= 0) MEMT.splice(i, 1); return; }
    const {error} = await sb.from("tareas").delete().eq("id", id); if (error) throw error; },
  async perfiles() { if (!esAdmin()) return [];
    if (DEMO) return [DEMO_PERFILES.admin, DEMO_PERFILES.pas].map(p => ({id: p.id, nombre: p.nombre, email: p.email}));
    const {data} = await sb.from("perfiles").select("id,nombre,email").order("nombre"); return data || []; }
};
const hace = iso => { if (!iso) return ""; const m = Math.round((Date.now() - new Date(iso)) / 60000);
  if (m < 1) return "recién"; if (m < 60) return `hace ${m} minuto${m > 1 ? "s" : ""}`; const h = Math.round(m / 60); if (h < 24) return `hace ${h} hora${h > 1 ? "s" : ""}`;
  const d = Math.round(h / 24); return d < 30 ? `hace ${d} día${d > 1 ? "s" : ""}` : "el " + new Date(iso).toLocaleDateString("es-AR"); };
const errTar = e => /tareas|does not exist|schema cache/i.test(e.message || "") ? "Falta correr en Supabase el archivo supabase/tareas.sql." : (e.message || String(e));

/* fechas */
const tHoy = () => hoyISO();
const tSuma = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const tDia = iso => { if (!iso) return ""; if (iso === tHoy()) return "Hoy"; if (iso === tSuma(1)) return "Mañana"; if (iso === tSuma(-1)) return "Ayer";
  const d = new Date(iso + "T12:00"); return d.toLocaleDateString("es-AR", {weekday: "short", day: "numeric", month: "short"}).replace(".", ""); };
/* selector de fecha estilo To Do: Hoy / Mañana / Semana próxima / Elegir una fecha */
const tDiaCorto = iso => new Date(iso + "T12:00").toLocaleDateString("es-AR", {weekday: "short"}).replace(".", "");
const tLunes = () => { const d = new Date(), w = d.getDay(); return tSuma(((8 - w) % 7) || 7); };
function selFecha(el, valor, alCambiar) {
  let v = valor || "";
  const pinta = () => { el.innerHTML = `<button type="button" class="tfbtn${v ? " on" : ""}${v && v < tHoy() ? " venc" : ""}">📅 <span>${v ? "Vence " + esc(tDia(v)) : "Agregar fecha"}</span></button>${v ? '<button type="button" class="tfx" title="Quitar fecha">✕</button>' : ""}<input type="date" class="tfnat" tabindex="-1" aria-hidden="true">`; };
  const pone = x => { v = x || ""; pinta(); if (alCambiar) alCambiar(v); };
  const cierra = () => { const m = document.querySelector(".tfmenu"); if (m) m.remove(); document.removeEventListener("mousedown", fuera, true); };
  const fuera = e => { if (!e.target.closest(".tfmenu") && !e.target.closest(".tfbtn")) cierra(); };
  el.classList.add("tfecha"); pinta();
  el.onclick = e => {
    if (e.target.closest(".tfx")) { e.stopPropagation(); return pone(""); }
    if (!e.target.closest(".tfbtn")) return;
    if (document.querySelector(".tfmenu")) return cierra();
    const op = [["Hoy", tHoy(), "□"], ["Mañana", tSuma(1), "→"], ["Semana próxima", tLunes(), "»"]];
    const m = document.createElement("div"); m.className = "tfmenu";
    m.innerHTML = op.map(([t, f, ic]) => `<button type="button" data-f="${f}"><i>${ic}</i><span>${t}</span><small>${esc(tDiaCorto(f))}</small></button>`).join("") + `<hr><button type="button" data-f="elegir"><i>▦</i><span>Elegir una fecha</span></button>`;
    document.body.appendChild(m);
    const r = el.getBoundingClientRect(); m.style.top = (r.bottom + window.scrollY + 6) + "px"; m.style.left = Math.min(r.left + window.scrollX, window.innerWidth - 270) + "px";
    m.onclick = ev => { const b = ev.target.closest("[data-f]"); if (!b) return; cierra();
      if (b.dataset.f !== "elegir") return pone(b.dataset.f);
      const n = el.querySelector(".tfnat"); n.value = v; n.onchange = () => pone(n.value);
      try { n.showPicker(); } catch (er) { n.style.cssText = "position:static;opacity:1;width:auto;height:auto"; n.focus(); } };
    setTimeout(() => document.addEventListener("mousedown", fuera, true), 0);
  };
  return {get: () => v, set: pone};
}
const tVencida = t => !t.hecha && t.vence && t.vence < tHoy();
const nomPerf = id => { const p = TAR.perf.find(x => x.id === id); return p ? (p.nombre || p.email) : ""; };

/* contador del menú: vencidas + hoy */
function tareasBadge() {
  const a = document.querySelector('#nav a[data-r="tareas"]'); if (!a) return;
  const n = TAR.lista.filter(t => !t.hecha && t.usuario === PERFIL.id && t.vence && t.vence <= tHoy()).length;
  let b = a.querySelector(".nbadge"); if (!n) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement("b"); b.className = "nbadge"; a.appendChild(b); } b.textContent = n;
}
async function tareasInicio() { try { TAR.lista = await DT.lista(); tareasBadge(); } catch (e) {} }

async function vTareas(v) {
  v.innerHTML = `<div class="ph" style="margin-bottom:6px"><div><h2 class="t" style="margin:0">Tareas</h2><p class="st" style="margin:4px 0 0">Lo que tenés pendiente con tus asegurados: adherir a débito, mandar una cotización, pedir papeles…</p></div></div>
    <div id="tCont"><p class="note" style="margin-top:16px">Cargando…</p></div>`;
  try { [TAR.lista, TAR.perf] = await Promise.all([DT.lista(), DT.perfiles()]); TAR.err = ""; }
  catch (e) { $("#tCont").innerHTML = `<div class="msg err">${esc(errTar(e))}</div>`; return; }
  pintarTareas();
}

function pintarTareas() {
  const c = $("#tCont"); if (!c) return; tareasBadge();
  const adm = esAdmin(), hoy = tHoy();
  const mias = TAR.lista.filter(t => TAR.de === "todos" ? true : TAR.de === "yo" ? t.usuario === PERFIL.id : t.usuario === TAR.de);
  const pend = mias.filter(t => !t.hecha), hechas = mias.filter(t => t.hecha);
  const cuenta = {pend: pend.length, imp: pend.filter(t => t.importante).length, venc: pend.filter(tVencida).length, hoy: pend.filter(t => t.vence === hoy).length};
  let L = TAR.filtro === "imp" ? pend.filter(t => t.importante) : TAR.filtro === "venc" ? pend.filter(tVencida) : TAR.filtro === "hoy" ? pend.filter(t => t.vence && t.vence <= hoy) : pend;
  /* siempre agrupadas por fecha; dentro de cada día, alfabético o última modificación */
  const alfa = (a, b) => String(a.titulo).localeCompare(String(b.titulo), "es", {sensitivity: "base"});
  const dentro = TAR.orden === "mod" ? (a, b) => tMod(b).localeCompare(tMod(a)) : alfa;
  L = L.slice().sort((a, b) => (a.vence || "9999").localeCompare(b.vence || "9999") || dentro(a, b));
  const grupos = [["Vencidas", L.filter(tVencida)], ["Hoy", L.filter(t => t.vence === hoy)], ["Próximas", L.filter(t => t.vence > hoy)], ["Sin fecha", L.filter(t => !t.vence)]].filter(g => g[1].length);
  const chip = (k, t, n) => `<button type="button" class="rchip${TAR.filtro === k ? " on" : ""}" data-tf="${k}">${t}${n ? ` <b>${n}</b>` : ""}</button>`;
  const otroQuien = adm && TAR.perf.length ? `<label class="tsel">Para<select class="i" id="tPara">${TAR.perf.map(p => `<option value="${esc(p.id)}"${(TAR.de !== "yo" && TAR.de !== "todos" ? TAR.de : PERFIL.id) === p.id ? " selected" : ""}>${esc(p.id === PERFIL.id ? "Mí" : (p.nombre || p.email))}</option>`).join("")}</select></label>` : "";
  c.innerHTML = `
    ${adm ? `<div class="ifiltros" style="margin:10px 0 0"><label>Ver tareas de<select class="i" id="tDe"><option value="yo"${TAR.de === "yo" ? " selected" : ""}>Mías</option><option value="todos"${TAR.de === "todos" ? " selected" : ""}>Todos los productores</option>${TAR.perf.filter(p => p.id !== PERFIL.id).map(p => `<option value="${esc(p.id)}"${TAR.de === p.id ? " selected" : ""}>${esc(p.nombre || p.email)}</option>`).join("")}</select></label></div>` : ""}
    <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:10px;flex-wrap:wrap;margin:14px 0 10px">
      <div class="res-chips" style="margin:0">${chip("pend", "Pendientes", cuenta.pend)}${chip("hoy", "📅 Para hoy", cuenta.hoy + cuenta.venc)}${chip("venc", "⏰ Vencidas", cuenta.venc)}${chip("imp", "⭐ Importantes", cuenta.imp)}</div>
      <label class="tsel">Ordenar por<select class="i" id="tOrd">${[["alfa", "Alfabético (A-Z)"], ["mod", "Última modificación"]].map(([k, t]) => `<option value="${k}"${TAR.orden === k ? " selected" : ""}>${t}</option>`).join("")}</select></label></div>
    <form class="card tnueva" id="tForm" autocomplete="off">
      <span class="tmas">＋</span><input class="i" id="tTit" placeholder="Agregar una tarea · Ej: adherir al débito la póliza 5497938" maxlength="200">
      <span id="tVen"></span>
      <button type="button" class="testr" id="tImp" title="Importante" aria-pressed="false">☆</button>
      <button class="btn pri" type="submit">Agregar</button>
    </form>
    <div id="tLista">${grupos.length ? grupos.map(([g, l]) => `<div class="tgrupo${g === "Vencidas" ? " venc" : ""}">${g} <span>${l.length}</span></div><div class="card tl">${l.map(filaTarea).join("")}</div>`).join("")
      : `<div class="card" style="text-align:center;padding:28px"><p style="margin:0;font-size:28px">✅</p><p class="note" style="margin:6px 0 0">${TAR.filtro === "pend" ? "No tenés tareas pendientes." : "No hay tareas en este filtro."}</p></div>`}</div>
    ${hechas.length ? `<button type="button" class="tgrupo tbtn" id="tVerH">${TAR.verHechas ? "▾" : "▸"} Completadas <span>${hechas.length}</span></button>
      ${TAR.verHechas ? `<div class="card tl">${hechas.sort(dentro).map(filaTarea).join("")}</div>` : ""}` : ""}`;

  $("#tOrd").onchange = e => { TAR.orden = e.target.value; try { localStorage.setItem("portal-tareas-orden", TAR.orden); } catch (er) {} pintarTareas(); };
  if ($("#tDe")) $("#tDe").onchange = e => { TAR.de = e.target.value; pintarTareas(); };
  c.querySelectorAll("[data-tf]").forEach(b => b.onclick = () => { TAR.filtro = b.dataset.tf; pintarTareas(); });
  const fNueva = selFecha($("#tVen"), "");
  let imp = false; $("#tImp").onclick = () => { imp = !imp; $("#tImp").textContent = imp ? "★" : "☆"; $("#tImp").classList.toggle("on", imp); };
  $("#tForm").onsubmit = async e => { e.preventDefault(); const tit = $("#tTit").value.trim(); if (!tit) return $("#tTit").focus();
    try { const n = await DT.guardar({titulo: tit, vence: fNueva.get(), importante: imp, usuario: TAR.de !== "yo" && TAR.de !== "todos" ? TAR.de : PERFIL.id});
      TAR.lista.unshift(n); pintarTareas(); $("#tTit").focus(); } catch (er) { alert(errTar(er)); } };
  if ($("#tVerH")) $("#tVerH").onclick = () => { TAR.verHechas = !TAR.verHechas; pintarTareas(); };
  c.onclick = async e => {
    const fila = e.target.closest("[data-tid]"); if (!fila) return; const t = TAR.lista.find(x => String(x.id) === fila.dataset.tid); if (!t) return;
    if (e.target.closest(".tchk")) { const hecha = !t.hecha; fila.classList.toggle("hecha", hecha);
      setTimeout(async () => { try { Object.assign(t, await DT.guardar(Object.assign({}, t, {hecha, hecha_en: null}))); } catch (er) { alert(errTar(er)); } pintarTareas(); }, hecha ? 350 : 0); return; }
    if (e.target.closest(".testr")) { try { Object.assign(t, await DT.guardar(Object.assign({}, t, {importante: !t.importante}))); pintarTareas(); } catch (er) { alert(errTar(er)); } return; }
    fichaTarea(t);
  };
}

function filaTarea(t) {
  const meta = [];
  if (t.vence) meta.push(`<span class="${tVencida(t) ? "tv" : ""}">📅 ${esc(tDia(t.vence))}</span>`);
  if (t.asegurado || t.poliza) meta.push(`<span>👤 ${esc([t.asegurado, t.poliza && "Póliza " + t.poliza].filter(Boolean).join(" · "))}</span>`);
  if (t.nota) meta.push(`<span class="tnota" title="${esc(t.nota)}">📝 ${esc(t.nota.length > 70 ? t.nota.slice(0, 70) + "…" : t.nota)}</span>`);
  const ps = t.pasos || []; if (ps.length) meta.push(`<span class="${ps.every(p => p.h) ? "tpok" : ""}">☑ ${ps.filter(p => p.h).length} de ${ps.length}</span>`);
  if ((t.adjuntos || []).length) meta.push(`<span>📎 ${t.adjuntos.length}</span>`);
  if (esAdmin() && TAR.de !== "yo" && t.usuario !== PERFIL.id) meta.push(`<span>👥 ${esc(nomPerf(t.usuario) || "Productor")}</span>`);
  if (t.creado_por && t.creado_por !== t.usuario) meta.push(`<span>Asignada por ${esc(t.creado_por === PERFIL.id ? "vos" : (nomPerf(t.creado_por) || "la oficina"))}</span>`);
  return `<div class="tfila${t.hecha ? " hecha" : ""}" data-tid="${esc(String(t.id))}"><button type="button" class="tchk" title="${t.hecha ? "Marcar como pendiente" : "Marcar como hecha"}">${t.hecha ? "✓" : ""}</button>
    <div class="ttxt"><div class="ttit">${esc(t.titulo)}</div>${meta.length ? `<div class="tmeta">${meta.join("")}</div>` : ""}</div>
    <button type="button" class="testr${t.importante ? " on" : ""}" title="Importante">${t.importante ? "★" : "☆"}</button></div>`;
}

/* ficha para editar (o crear desde otra sección, por ejemplo Deuda) */
function fichaTarea(t) {
  const nuevo = !t.id, adm = esAdmin();
  const M = modal(`<h3 style="margin:0 0 12px">${nuevo ? "Nueva tarea" : "Tarea"}</h3>
    <div class="ifiltros"><label style="flex:1">Tarea<input class="i" id="fTit" value="${esc(t.titulo || "")}" maxlength="200"></label></div>
    <div class="tpasos mt"><div id="fPasos"></div><form id="fPasoF" class="tpaso-n"><span>＋</span><input id="fPaso" placeholder="Paso siguiente" maxlength="200" autocomplete="off"></form></div>
    <div class="ifiltros mt"><label>Vence<span id="fVen"></span></label>
      ${adm && TAR.perf.length ? `<label>Para<select class="i" id="fPara">${TAR.perf.map(p => `<option value="${esc(p.id)}"${(t.usuario || PERFIL.id) === p.id ? " selected" : ""}>${esc(p.id === PERFIL.id ? "Mí" : (p.nombre || p.email))}</option>`).join("")}</select></label>` : ""}</div>
    <div class="ifiltros mt"><label style="flex:2">Asegurado<input class="i" id="fAse" value="${esc(t.asegurado || "")}"></label><label>Póliza<input class="i" id="fPol" value="${esc(t.poliza || "")}"></label></div>
    <label class="note" style="display:flex;gap:6px;align-items:center;margin-top:10px"><input type="checkbox" id="fImp"${t.importante ? " checked" : ""}> ⭐ Importante</label>
    ${!nuevo ? `<label class="note" style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" id="fHec"${t.hecha ? " checked" : ""}> ✓ Hecha</label>` : ""}
    <div class="tadj mt"><div id="fAdj"></div><label class="tadjb">📎 Agregar archivo<input type="file" id="fFile" multiple hidden></label></div>
    <div class="tobs mt"><div class="tobs-t">📝 Observaciones</div>
      <textarea id="fNot" rows="4" placeholder="Escribí acá lo que haga falta: qué te dijo, qué falta, a quién llamar…">${esc(t.nota || "")}</textarea>
      ${!nuevo ? `<div class="note tobs-p">Actualizado ${esc(hace(tMod(t)))}${t.creado_por && t.creado_por !== PERFIL.id && nomPerf(t.creado_por) ? " · creada por " + esc(nomPerf(t.creado_por)) : ""}</div>` : ""}</div>
    <p class="note" id="fMsg"></p>
    <div class="modal-pie">${nuevo ? "<span></span>" : '<button class="btn ghost peligro" id="fBor">Eliminar</button>'}<span style="display:flex;gap:8px"><button class="btn ghost" data-cerrar>Cancelar</button><button class="btn pri" id="fOk">Guardar</button></span></div>`, 560);
  const fVen = selFecha(M.q("#fVen"), t.vence || "");
  const ta = M.q("#fNot"), crece = () => { ta.style.height = "auto"; ta.style.height = Math.max(96, ta.scrollHeight + 2) + "px"; }; ta.oninput = crece; setTimeout(crece, 0);
  let adj = (t.adjuntos || []).slice(); const quitar = [];
  /* pasos (punteo dentro de la tarea) */
  const pasos = (t.pasos || []).map(p => Object.assign({}, p));
  const pPasos = () => { M.q("#fPasos").innerHTML = pasos.map((p, i) => `<div class="tpaso${p.h ? " hecha" : ""}" data-pi="${i}"><button type="button" class="tchk ch" data-pc="${i}">${p.h ? "✓" : ""}</button>
      <input class="tpaso-t" data-pt="${i}" value="${esc(p.t)}"><button type="button" class="tfx" data-pq="${i}" title="Quitar paso">✕</button></div>`).join(""); };
  pPasos();
  M.q("#fPasos").onclick = e => { const c = e.target.closest("[data-pc]"), q = e.target.closest("[data-pq]");
    if (c) { pasos[+c.dataset.pc].h = !pasos[+c.dataset.pc].h; pPasos(); }
    if (q) { pasos.splice(+q.dataset.pq, 1); pPasos(); } };
  M.q("#fPasos").oninput = e => { const x = e.target.closest("[data-pt]"); if (x) pasos[+x.dataset.pt].t = x.value; };
  M.q("#fPasoF").onsubmit = e => { e.preventDefault(); const v = M.q("#fPaso").value.trim(); if (!v) return; pasos.push({t: v, h: false}); M.q("#fPaso").value = ""; pPasos(); M.q("#fPaso").focus(); };
  const pAdj = () => { M.q("#fAdj").innerHTML = adj.map((a, i) => `<div class="tadjf"><a href="#" data-ab="${i}">📄 ${esc(a.name)}</a><button type="button" class="tfx" data-aq="${i}" title="Quitar">✕</button></div>`).join(""); };
  pAdj();
  M.q("#fAdj").onclick = async e => { e.preventDefault(); const a = e.target.closest("[data-ab]"), q = e.target.closest("[data-aq]");
    if (a) { try { window.open(await DI.urlArchivo(adj[+a.dataset.ab].path), "_blank"); } catch (er) { M.q("#fMsg").textContent = er.message; } }
    if (q) { quitar.push(adj[+q.dataset.aq].path); adj.splice(+q.dataset.aq, 1); pAdj(); } };
  M.q("#fFile").onchange = async e => { const fs = [...e.target.files]; e.target.value = ""; M.q("#fMsg").textContent = "Subiendo archivo…";
    try { for (const f of fs) { if (f.size > 20e6) throw new Error(`${f.name} pesa más de 20 MB.`); adj.push({name: f.name, path: await DT.subir(f, M.q("#fPara") ? M.q("#fPara").value : (t.usuario || PERFIL.id))}); }
      M.q("#fMsg").textContent = ""; pAdj(); } catch (er) { M.q("#fMsg").textContent = "No se pudo subir: " + er.message; } };
  setTimeout(() => M.q("#fTit").focus(), 50);
  M.q("#fOk").onclick = async () => { const tit = M.q("#fTit").value.trim(); if (!tit) return M.q("#fTit").focus();
    M.q("#fMsg").textContent = "Guardando…";
    try { const g = await DT.guardar(Object.assign({}, t, {titulo: tit, vence: fVen.get(), asegurado: M.q("#fAse").value.trim(), poliza: M.q("#fPol").value.trim(), nota: M.q("#fNot").value.trim(),
        importante: M.q("#fImp").checked, hecha: M.q("#fHec") ? M.q("#fHec").checked : false, hecha_en: M.q("#fHec") && M.q("#fHec").checked === !!t.hecha ? t.hecha_en : null, usuario: M.q("#fPara") ? M.q("#fPara").value : (t.usuario || PERFIL.id), adjuntos: adj, pasos: pasos.filter(p => p.t.trim())}));
      for (const pth of quitar) await DI.quitarArchivo(pth).catch(() => {});
      const i = TAR.lista.findIndex(x => x.id === g.id); if (i >= 0) TAR.lista[i] = g; else TAR.lista.unshift(g);
      M.cerrar(); if ($("#tCont")) pintarTareas(); else { tareasBadge(); avisoTarea(); } }
    catch (e) { M.q("#fMsg").textContent = errTar(e); } };
  if (M.q("#fBor")) M.q("#fBor").onclick = async () => { if (!confirm("¿Eliminar esta tarea?")) return;
    try { await DT.borrar(t.id); TAR.lista = TAR.lista.filter(x => x.id !== t.id); M.cerrar(); pintarTareas(); } catch (e) { M.q("#fMsg").textContent = errTar(e); } };
}
function avisoTarea() { const d = document.createElement("div"); d.className = "coti-toast"; d.innerHTML = `<span>✅ Tarea agregada. La ves en <a href="#tareas">Tareas</a>.</span>`;
  document.body.appendChild(d); setTimeout(() => d.remove(), 4000); }
/* crear una tarea desde otra sección con datos ya cargados */
async function nuevaTarea(pre) { if (esAdmin() && !TAR.perf.length) { try { TAR.perf = await DT.perfiles(); } catch (e) {} } fichaTarea(Object.assign({usuario: PERFIL.id}, pre)); }
