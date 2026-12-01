/* =========================================================
   Tareas: lista de pendientes de cada productor (estilo "To Do").
   Tabla tareas (supabase/tareas.sql). Cada uno ve las suyas; la oficina ve todas y puede asignar.
   ========================================================= */
const TAR = {lista: [], perf: [], filtro: "pend", de: "yo", verHechas: false, err: "", orden: (() => { try { return localStorage.getItem("portal-tareas-orden") || "vence"; } catch (e) { return "vence"; } })()};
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
      asegurado: t.asegurado || "", poliza: t.poliza || "", usuario: t.usuario || PERFIL.id, actualizado: new Date().toISOString()};
    if (DEMO) { if (t.id) { Object.assign(MEMT.find(x => x.id === t.id), f); return Object.assign({}, t, f); }
      const n = Object.assign({id: "t" + Date.now(), creado_por: PERFIL.id, creado: new Date().toISOString()}, f); MEMT.unshift(n); return Object.assign({}, n); }
    const q = t.id ? sb.from("tareas").update(f).eq("id", t.id) : sb.from("tareas").insert(Object.assign({creado_por: PERFIL.id}, f));
    const {data, error} = await q.select().single(); if (error) throw error; return data; },
  async borrar(id) { if (DEMO) { const i = MEMT.findIndex(x => x.id === id); if (i >= 0) MEMT.splice(i, 1); return; }
    const {error} = await sb.from("tareas").delete().eq("id", id); if (error) throw error; },
  async perfiles() { if (!esAdmin()) return [];
    if (DEMO) return [DEMO_PERFILES.admin, DEMO_PERFILES.pas].map(p => ({id: p.id, nombre: p.nombre, email: p.email}));
    const {data} = await sb.from("perfiles").select("id,nombre,email").order("nombre"); return data || []; }
};
const errTar = e => /tareas|does not exist|schema cache/i.test(e.message || "") ? "Falta correr en Supabase el archivo supabase/tareas.sql." : (e.message || String(e));

/* fechas */
const tHoy = () => hoyISO();
const tSuma = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const tDia = iso => { if (!iso) return ""; if (iso === tHoy()) return "Hoy"; if (iso === tSuma(1)) return "Mañana"; if (iso === tSuma(-1)) return "Ayer";
  const d = new Date(iso + "T12:00"); return d.toLocaleDateString("es-AR", {weekday: "short", day: "numeric", month: "short"}).replace(".", ""); };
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
  L = L.slice().sort((a, b) => (a.vence || "9999") < (b.vence || "9999") ? -1 : (a.vence || "9999") > (b.vence || "9999") ? 1 : (b.importante - a.importante) || String(b.creado).localeCompare(String(a.creado)));
  const alfa = (a, b) => String(a.titulo).localeCompare(String(b.titulo), "es", {sensitivity: "base"});
  if (TAR.orden === "alfa") L.sort(alfa); else if (TAR.orden === "mod") L.sort((a, b) => tMod(b).localeCompare(tMod(a)));
  const grupos = TAR.orden !== "vence" ? (L.length ? [[TAR.orden === "alfa" ? "De la A a la Z" : "Últimas modificadas", L]] : []) : [["Vencidas", L.filter(tVencida)], ["Hoy", L.filter(t => t.vence === hoy)], ["Próximas", L.filter(t => t.vence > hoy)], ["Sin fecha", L.filter(t => !t.vence)]].filter(g => g[1].length);
  const chip = (k, t, n) => `<button type="button" class="rchip${TAR.filtro === k ? " on" : ""}" data-tf="${k}">${t}${n ? ` <b>${n}</b>` : ""}</button>`;
  const otroQuien = adm && TAR.perf.length ? `<label class="tsel">Para<select class="i" id="tPara">${TAR.perf.map(p => `<option value="${esc(p.id)}"${(TAR.de !== "yo" && TAR.de !== "todos" ? TAR.de : PERFIL.id) === p.id ? " selected" : ""}>${esc(p.id === PERFIL.id ? "Mí" : (p.nombre || p.email))}</option>`).join("")}</select></label>` : "";
  c.innerHTML = `
    ${adm ? `<div class="ifiltros" style="margin:10px 0 0"><label>Ver tareas de<select class="i" id="tDe"><option value="yo"${TAR.de === "yo" ? " selected" : ""}>Mías</option><option value="todos"${TAR.de === "todos" ? " selected" : ""}>Todos los productores</option>${TAR.perf.filter(p => p.id !== PERFIL.id).map(p => `<option value="${esc(p.id)}"${TAR.de === p.id ? " selected" : ""}>${esc(p.nombre || p.email)}</option>`).join("")}</select></label></div>` : ""}
    <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:10px;flex-wrap:wrap;margin:14px 0 10px">
      <div class="res-chips" style="margin:0">${chip("pend", "Pendientes", cuenta.pend)}${chip("hoy", "📅 Para hoy", cuenta.hoy + cuenta.venc)}${chip("venc", "⏰ Vencidas", cuenta.venc)}${chip("imp", "⭐ Importantes", cuenta.imp)}</div>
      <label class="tsel">Ordenar por<select class="i" id="tOrd">${[["vence", "Fecha de vencimiento"], ["alfa", "Alfabético (A-Z)"], ["mod", "Última modificación"]].map(([k, t]) => `<option value="${k}"${TAR.orden === k ? " selected" : ""}>${t}</option>`).join("")}</select></label></div>
    <form class="card tnueva" id="tForm" autocomplete="off">
      <span class="tmas">＋</span><input class="i" id="tTit" placeholder="Agregar una tarea · Ej: adherir al débito la póliza 5497938" maxlength="200">
      <label class="tsel">Vence<input class="i" type="date" id="tVen"></label>${otroQuien}
      <button type="button" class="testr" id="tImp" title="Importante" aria-pressed="false">☆</button>
      <button class="btn pri" type="submit">Agregar</button>
    </form>
    <div id="tLista">${grupos.length ? grupos.map(([g, l]) => `<div class="tgrupo${g === "Vencidas" ? " venc" : ""}">${g} <span>${l.length}</span></div><div class="card tl">${l.map(filaTarea).join("")}</div>`).join("")
      : `<div class="card" style="text-align:center;padding:28px"><p style="margin:0;font-size:28px">✅</p><p class="note" style="margin:6px 0 0">${TAR.filtro === "pend" ? "No tenés tareas pendientes." : "No hay tareas en este filtro."}</p></div>`}</div>
    ${hechas.length ? `<button type="button" class="tgrupo tbtn" id="tVerH">${TAR.verHechas ? "▾" : "▸"} Completadas <span>${hechas.length}</span></button>
      ${TAR.verHechas ? `<div class="card tl">${hechas.sort(TAR.orden === "alfa" ? alfa : TAR.orden === "mod" ? (a, b) => tMod(b).localeCompare(tMod(a)) : (a, b) => String(b.hecha_en || "").localeCompare(String(a.hecha_en || ""))).map(filaTarea).join("")}</div>` : ""}` : ""}`;

  $("#tOrd").onchange = e => { TAR.orden = e.target.value; try { localStorage.setItem("portal-tareas-orden", TAR.orden); } catch (er) {} pintarTareas(); };
  if ($("#tDe")) $("#tDe").onchange = e => { TAR.de = e.target.value; pintarTareas(); };
  c.querySelectorAll("[data-tf]").forEach(b => b.onclick = () => { TAR.filtro = b.dataset.tf; pintarTareas(); });
  let imp = false; $("#tImp").onclick = () => { imp = !imp; $("#tImp").textContent = imp ? "★" : "☆"; $("#tImp").classList.toggle("on", imp); };
  $("#tForm").onsubmit = async e => { e.preventDefault(); const tit = $("#tTit").value.trim(); if (!tit) return $("#tTit").focus();
    try { const n = await DT.guardar({titulo: tit, vence: $("#tVen").value, importante: imp, usuario: $("#tPara") ? $("#tPara").value : PERFIL.id});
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
  if (t.nota) meta.push(`<span title="${esc(t.nota)}">📝 Nota</span>`);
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
    <div class="ifiltros mt"><label>Vence<input class="i" type="date" id="fVen" value="${esc(t.vence || "")}"></label>
      ${adm && TAR.perf.length ? `<label>Para<select class="i" id="fPara">${TAR.perf.map(p => `<option value="${esc(p.id)}"${(t.usuario || PERFIL.id) === p.id ? " selected" : ""}>${esc(p.id === PERFIL.id ? "Mí" : (p.nombre || p.email))}</option>`).join("")}</select></label>` : ""}</div>
    <div class="ifiltros mt"><label style="flex:2">Asegurado<input class="i" id="fAse" value="${esc(t.asegurado || "")}"></label><label>Póliza<input class="i" id="fPol" value="${esc(t.poliza || "")}"></label></div>
    <div class="ifiltros mt"><label style="flex:1">Nota<textarea class="i" id="fNot" rows="3" style="padding:10px 12px;font:inherit">${esc(t.nota || "")}</textarea></label></div>
    <label class="note" style="display:flex;gap:6px;align-items:center;margin-top:10px"><input type="checkbox" id="fImp"${t.importante ? " checked" : ""}> ⭐ Importante</label>
    ${!nuevo ? `<label class="note" style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" id="fHec"${t.hecha ? " checked" : ""}> ✓ Hecha</label>` : ""}
    <p class="note" id="fMsg"></p>
    <div class="modal-pie">${nuevo ? "<span></span>" : '<button class="btn ghost peligro" id="fBor">Eliminar</button>'}<span style="display:flex;gap:8px"><button class="btn ghost" data-cerrar>Cancelar</button><button class="btn pri" id="fOk">Guardar</button></span></div>`, 560);
  setTimeout(() => M.q("#fTit").focus(), 50);
  M.q("#fOk").onclick = async () => { const tit = M.q("#fTit").value.trim(); if (!tit) return M.q("#fTit").focus();
    M.q("#fMsg").textContent = "Guardando…";
    try { const g = await DT.guardar(Object.assign({}, t, {titulo: tit, vence: M.q("#fVen").value, asegurado: M.q("#fAse").value.trim(), poliza: M.q("#fPol").value.trim(), nota: M.q("#fNot").value.trim(),
        importante: M.q("#fImp").checked, hecha: M.q("#fHec") ? M.q("#fHec").checked : false, hecha_en: M.q("#fHec") && M.q("#fHec").checked === !!t.hecha ? t.hecha_en : null, usuario: M.q("#fPara") ? M.q("#fPara").value : (t.usuario || PERFIL.id)}));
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
