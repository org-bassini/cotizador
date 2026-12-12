/* Mis seguros · Organización Bassini. Sin caché propia: siempre muestra lo último. Solo permite instalar la app en el celular. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
