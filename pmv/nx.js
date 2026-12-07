/* NEXUS POS · seguimiento del embudo SIN servidor.
   - Lee utm_source / utm_medium / utm_campaign de la URL y los recuerda (última visita con UTM).
   - Guarda los eventos en localStorage (con respaldo en memoria si el navegador lo bloquea).
   - No guarda datos personales ni de tarjeta: solo el nombre del evento, la hora y los UTM.
   Eventos del embudo: visita, clic_contratar, pago_iniciado, pago_aprobado, entrada_demo. */
(function (w) {
  'use strict';
  var K_EV = 'nx_embudo_eventos', K_UTM = 'nx_utm', MAX = 3000;
  var mem = {};

  var store = {
    get: function (k) { try { return w.localStorage.getItem(k); } catch (e) { return mem[k] || null; } },
    set: function (k, v) { try { w.localStorage.setItem(k, v); } catch (e) { mem[k] = v; } },
    del: function (k) { try { w.localStorage.removeItem(k); } catch (e) { /* nada */ } delete mem[k]; }
  };
  var ses = {
    get: function (k) { try { return w.sessionStorage.getItem(k); } catch (e) { return mem['s_' + k] || null; } },
    set: function (k, v) { try { w.sessionStorage.setItem(k, v); } catch (e) { mem['s_' + k] = v; } },
    del: function (k) { try { w.sessionStorage.removeItem(k); } catch (e) { /* nada */ } delete mem['s_' + k]; }
  };

  var ETAPAS = [
    { id: 'visita', nombre: 'Visita a la página' },
    { id: 'clic_contratar', nombre: 'Clic en Contratar' },
    { id: 'pago_iniciado', nombre: 'Pago iniciado' },
    { id: 'pago_aprobado', nombre: 'Pago aprobado' },
    { id: 'entrada_demo', nombre: 'Entrada a la demo' }
  ];

  function limpiar(v) { return String(v == null ? '' : v).replace(/[^\w\-.~ ]/g, '').slice(0, 60); }

  /* UTM actuales: los de la URL (y se recuerdan) o los guardados antes */
  function utm() {
    var q = new URLSearchParams(w.location.search), s = q.get('utm_source'), m = q.get('utm_medium'), c = q.get('utm_campaign');
    if (s || m || c) {
      var o = { s: limpiar(s), m: limpiar(m), c: limpiar(c) };
      store.set(K_UTM, JSON.stringify(o));
      return o;
    }
    try { var g = JSON.parse(store.get(K_UTM) || 'null'); if (g) return g; } catch (e) { /* nada */ }
    return { s: '', m: '', c: '' };
  }

  function eventos() {
    try { var a = JSON.parse(store.get(K_EV) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function guardar(a) { store.set(K_EV, JSON.stringify(a.slice(-MAX))); }

  /* registra un evento; extra.origen distingue de dónde vino (p. ej. 'pago' o 'landing') */
  function registrar(evento, extra) {
    var u = utm(), a = eventos();
    var r = { e: evento, t: Date.now(), s: u.s, m: u.m, c: u.c };
    if (extra && extra.origen) r.o = limpiar(extra.origen);
    a.push(r); guardar(a);
    return r;
  }
  /* una sola vez por pestaña/sesión (p. ej. la visita) */
  function registrarUnaVez(evento, clave, extra) {
    if (ses.get(clave)) return null;
    ses.set(clave, '1');
    return registrar(evento, extra);
  }

  function reiniciar() {
    store.del(K_EV); store.del(K_UTM);
    ['nx_v', 'nx_demo'].forEach(function (k) { ses.del(k); });
  }

  /* agrega los UTM guardados a una URL relativa (para que no se pierdan entre páginas) */
  function enlace(url) {
    var u = utm(); if (!u.s && !u.m && !u.c) return url;
    var h = '', i = url.indexOf('#'); if (i >= 0) { h = url.slice(i); url = url.slice(0, i); }
    var p = [];
    if (u.s) p.push('utm_source=' + encodeURIComponent(u.s));
    if (u.m) p.push('utm_medium=' + encodeURIComponent(u.m));
    if (u.c) p.push('utm_campaign=' + encodeURIComponent(u.c));
    var sep = url.indexOf('?') >= 0 ? '&' : '?';
    return url + sep + p.join('&') + h;
  }
  function decorar() {
    var l = w.document.querySelectorAll('a[data-nx]');
    for (var i = 0; i < l.length; i++) {
      var base = l[i].getAttribute('data-nx-base') || l[i].getAttribute('href');
      l[i].setAttribute('data-nx-base', base);
      l[i].setAttribute('href', enlace(base));
    }
  }

  /* datos de ejemplo para la presentación (marcados con x:1 y borrables con "Reiniciar") */
  function agregarEjemplo() {
    var fuentes = [
      { s: 'instagram', m: 'manychat', c: 'embudo_nov26', v: 70, k: .46, i: .58, a: .72, d: .85 },
      { s: 'instagram', m: 'bio', c: 'perfil', v: 34, k: .38, i: .55, a: .70, d: .80 },
      { s: 'whatsapp', m: 'mensaje', c: 'seguimiento', v: 18, k: .55, i: .60, a: .75, d: .90 },
      { s: '', m: '', c: '', v: 22, k: .30, i: .45, a: .65, d: .75 }
    ];
    var a = eventos(), ahora = Date.now(), n = 0;
    fuentes.forEach(function (f) {
      for (var i = 0; i < f.v; i++) {
        var t = ahora - Math.floor((n++ * 53 % 600) * 60000);
        var base = { s: f.s, m: f.m, c: f.c, x: 1 };
        function ev(nombre, o) { var r = { e: nombre, t: t, s: base.s, m: base.m, c: base.c, x: 1 }; if (o) r.o = o; a.push(r); }
        ev('visita');
        if ((i % 100) / 100 < f.k) {
          ev('clic_contratar');
          if ((i * 7 % 100) / 100 < f.i) {
            ev('pago_iniciado');
            if ((i * 13 % 100) / 100 < f.a) {
              ev('pago_aprobado');
              if ((i * 17 % 100) / 100 < f.d) ev('entrada_demo', 'pago');
            }
          }
        }
      }
    });
    guardar(a);
  }

  w.NX = {
    ETAPAS: ETAPAS, utm: utm, eventos: eventos, registrar: registrar, registrarUnaVez: registrarUnaVez,
    reiniciar: reiniciar, enlace: enlace, decorar: decorar, agregarEjemplo: agregarEjemplo, store: store, ses: ses
  };
})(window);
