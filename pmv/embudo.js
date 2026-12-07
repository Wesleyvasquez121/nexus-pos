/* NEXUS POS · Panel del embudo (PMV)
   Lee los eventos guardados por NX en localStorage, calcula KPIs, etapas y desglose por UTM.
   Sin dependencias externas. */
(function (w, d) {
  'use strict';

  function $(sel) { return d.querySelector(sel); }

  function pct(num, den) {
    if (!den || den <= 0) return '0.0%';
    return ((num / den) * 100).toFixed(1) + '%';
  }

  function pctNum(num, den) {
    if (!den || den <= 0) return 0;
    return Math.min(100, Math.max(0, (num / den) * 100));
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function csvCell(val) {
    var s = String(val == null ? '' : val);
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  /* Clasificación de un evento dentro de las 5 etapas del embudo */
  function etapaDeEvento(ev) {
    if (!ev || !ev.e) return null;
    if (ev.e === 'entrada_demo') {
      if (ev.o === 'landing') return 'demo_landing';
      return 'entrada_demo';
    }
    return ev.e;
  }

  function claveUtm(ev) {
    var s = (ev.s || '').trim();
    var m = (ev.m || '').trim();
    var c = (ev.c || '').trim();
    if (!s && !m && !c) return { key: '__directo__', s: '(directo)', m: '', c: '', etiqueta: '(directo)' };
    var partes = [s || '(sin fuente)', m || '—', c || '—'];
    return {
      key: s + '|' + m + '|' + c,
      s: s || '(sin fuente)',
      m: m || '—',
      c: c || '—',
      etiqueta: partes.join(' / ')
    };
  }

  function calcularMetricas(eventos) {
    var conteos = {
      visita: 0,
      clic_contratar: 0,
      pago_iniciado: 0,
      pago_aprobado: 0,
      entrada_demo: 0,
      demo_landing: 0
    };
    var tieneEjemplo = false;
    var porUtm = {};

    eventos.forEach(function (ev) {
      if (ev && ev.x === 1) tieneEjemplo = true;
      var et = etapaDeEvento(ev);
      if (!et || !(et in conteos)) return;
      conteos[et]++;

      if (et === 'demo_landing') return;
      var u = claveUtm(ev);
      if (!porUtm[u.key]) {
        porUtm[u.key] = {
          etiqueta: u.etiqueta,
          s: u.s,
          m: u.m,
          c: u.c,
          visita: 0,
          clic_contratar: 0,
          pago_iniciado: 0,
          pago_aprobado: 0,
          entrada_demo: 0
        };
      }
      porUtm[u.key][et]++;
    });

    var filasUtm = Object.keys(porUtm).map(function (k) { return porUtm[k]; });
    filasUtm.sort(function (a, b) {
      if (b.visita !== a.visita) return b.visita - a.visita;
      if (b.pago_aprobado !== a.pago_aprobado) return b.pago_aprobado - a.pago_aprobado;
      return a.etiqueta.localeCompare(b.etiqueta);
    });

    return {
      totalEventos: eventos.length,
      conteos: conteos,
      tieneEjemplo: tieneEjemplo,
      filasUtm: filasUtm
    };
  }

  function mostrarAviso(texto) {
    var el = $('#live-msg');
    el.textContent = texto;
    el.hidden = false;
    w.clearTimeout(el._t);
    el._t = w.setTimeout(function () { el.hidden = true; }, 4500);
  }

  function render() {
    if (!w.NX) return;
    var eventos = w.NX.eventos();
    var m = calcularMetricas(eventos);
    var c = m.conteos;

    $('#badge-ejemplo').hidden = !m.tieneEjemplo;
    $('#empty-state').hidden = m.totalEventos > 0;

    /* KPIs */
    $('#kpi-visitas').textContent = String(c.visita);
    $('#kpi-aprobados').textContent = String(c.pago_aprobado);
    $('#kpi-conv').textContent = pct(c.pago_aprobado, c.visita);
    $('#kpi-demo-pago').textContent = String(c.entrada_demo);
    $('#sec-demo-landing').textContent = String(c.demo_landing);

    /* Etapas del embudo */
    var etapas = w.NX.ETAPAS;
    var maxBarra = Math.max(c.visita, c.clic_contratar, c.pago_iniciado, c.pago_aprobado, c.entrada_demo, 1);
    var htmlEtapas = etapas.map(function (et, idx) {
      var val = c[et.id] || 0;
      var prevVal = idx === 0 ? val : (c[etapas[idx - 1].id] || 0);
      var pctAnt = idx === 0 ? (val > 0 ? '100.0%' : '0.0%') : pct(val, prevVal);
      var pctVis = c.visita > 0 ? pct(val, c.visita) : '0.0%';
      var ancho = val === 0 ? 0 : Math.max(2, Math.round(pctNum(val, maxBarra)));
      var descAnt = idx === 0 ? 'Base del embudo' : 'Respecto a etapa anterior: <strong>' + pctAnt + '</strong>';

      return (
        '<li class="stage" data-stage="' + escapeHtml(et.id) + '">' +
          '<div class="hd">' +
            '<span class="n">' + (idx + 1) + '. ' + escapeHtml(et.nombre) + '</span>' +
            '<span class="c">' + val + '</span>' +
          '</div>' +
          '<div class="bar" aria-hidden="true"><i style="width:' + ancho + '%"></i></div>' +
          '<div class="meta">' +
            '<span>' + descAnt + '</span>' +
            '<span>Respecto a visitas: <strong>' + pctVis + '</strong></span>' +
          '</div>' +
        '</li>'
      );
    }).join('');
    $('#funnel-list').innerHTML = htmlEtapas;

    /* Tabla por UTM */
    var tbody = $('#utm-body');
    if (!m.filasUtm.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--mut);padding:18px">Sin datos por UTM todavía.</td></tr>';
    } else {
      tbody.innerHTML = m.filasUtm.map(function (r) {
        return (
          '<tr>' +
            '<td>' + escapeHtml(r.etiqueta) + '</td>' +
            '<td>' + r.visita + '</td>' +
            '<td>' + r.clic_contratar + '</td>' +
            '<td>' + r.pago_iniciado + '</td>' +
            '<td>' + r.pago_aprobado + '</td>' +
            '<td>' + r.entrada_demo + '</td>' +
            '<td><strong>' + pct(r.pago_aprobado, r.visita) + '</strong></td>' +
          '</tr>'
        );
      }).join('');
    }

    var hora = new Date().toLocaleTimeString('es-SV');
    $('#last-sync').textContent = 'Actualizado: ' + hora + ' · ' + m.totalEventos + ' evento(s)';
  }

  function exportarCsv() {
    if (!w.NX) return;
    var eventos = w.NX.eventos();
    var m = calcularMetricas(eventos);
    var filas = [
      ['Fuente', 'Medio', 'Campaña', 'Visitas', 'Clic Contratar', 'Pago iniciado', 'Pago aprobado', 'Entrada demo (pago)', 'Conv. visita->aprobado']
    ];

    m.filasUtm.forEach(function (r) {
      filas.push([
        r.s,
        r.m,
        r.c,
        r.visita,
        r.clic_contratar,
        r.pago_iniciado,
        r.pago_aprobado,
        r.entrada_demo,
        pct(r.pago_aprobado, r.visita)
      ]);
    });

    filas.push([
      'TOTAL',
      '',
      '',
      m.conteos.visita,
      m.conteos.clic_contratar,
      m.conteos.pago_iniciado,
      m.conteos.pago_aprobado,
      m.conteos.entrada_demo,
      pct(m.conteos.pago_aprobado, m.conteos.visita)
    ]);
    filas.push(['Entradas a la demo desde la landing', '', '', '', '', '', '', m.conteos.demo_landing, '']);

    var csv = '\uFEFF' + filas.map(function (row) {
      return row.map(csvCell).join(',');
    }).join('\r\n');

    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = d.createElement('a');
    a.href = url;
    a.download = 'nexus-pos-embudo.csv';
    d.body.appendChild(a);
    a.click();
    d.body.removeChild(a);
    w.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    mostrarAviso('CSV del embudo exportado.');
  }

  function init() {
    if (w.NX) w.NX.decorar();
    render();

    $('#btn-ejemplo').addEventListener('click', function () {
      w.NX.agregarEjemplo();
      render();
      mostrarAviso('Se agregaron datos de ejemplo para la presentación.');
    });

    $('#btn-csv').addEventListener('click', exportarCsv);

    $('#btn-reset').addEventListener('click', function () {
      if (w.confirm('¿Reiniciar todos los datos del embudo guardados en este navegador?')) {
        w.NX.reiniciar();
        render();
        mostrarAviso('Datos del embudo reiniciados.');
      }
    });

    /* Actualización automática desde otras pestañas y periódica */
    w.addEventListener('storage', function (ev) {
      if (!ev.key || ev.key === 'nx_embudo_eventos' || ev.key === 'nx_utm') render();
    });
    w.addEventListener('focus', render);
    d.addEventListener('visibilitychange', function () { if (!d.hidden) render(); });
    w.setInterval(render, 4000);
  }

  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', init);
  else init();
})(window, document);
