/* NEXUS POS · Pasarela de pago simulada (PMV)
   100 % en memoria del navegador: no envía ni almacena datos personales ni de tarjeta.
   Solo registra eventos anónimos del embudo mediante NX (pago_iniciado, pago_aprobado). */
(function (w, d) {
  'use strict';

  var PLANES = {
    mensual: {
      id: 'mensual',
      nombre: 'Plan Negocio (Mensual)',
      etiqueta: 'Mensual · $29/mes',
      total: 29.00
    },
    anual: {
      id: 'anual',
      nombre: 'Plan Negocio (Anual · ilustrativo)',
      etiqueta: 'Anual · $290/año (ahorras 2 meses, ilustrativo)',
      total: 290.00
    }
  };

  var TARJETA_APRUEBA = '4242424242424242';
  var TARJETA_RECHAZA = '4000000000000002';

  /* Estado estrictamente en memoria (nunca en localStorage/sessionStorage) */
  var state = {
    step: 1,
    plan: 'mensual',
    negocio: '',
    correo: '',
    telefono: '',
    titular: '',
    marca: '',
    last4: '',
    resultadoEsperado: null,
    resendTimer: null,
    resendLeft: 0
  };

  function $(sel) { return d.querySelector(sel); }
  function $$(sel) { return d.querySelectorAll(sel); }
  function money(n) { return '$' + Number(n).toFixed(2); }

  function announce(msg) {
    var el = $('#liveAnnounce');
    if (!el) return;
    el.textContent = '';
    w.setTimeout(function () { el.textContent = msg; }, 30);
  }

  /* Desglose IVA 13 % incluido */
  function desglose(total) {
    var sub = +(total / 1.13).toFixed(2);
    var iva = +(total - sub).toFixed(2);
    return { sub: sub, iva: iva, total: +total.toFixed(2) };
  }

  function actualizarResumenPlan() {
    var p = PLANES[state.plan] || PLANES.mensual;
    var g = desglose(p.total);
    $('#sum-plan-label').textContent = p.nombre;
    $('#sum-subtotal').textContent = money(g.sub);
    $('#sum-iva').textContent = money(g.iva);
    $('#sum-total').textContent = money(g.total);
    $('#p3-total').textContent = money(g.total);
  }

  /* Control de pasos y stepper accesible */
  function irAPaso(n, focusSelector) {
    state.step = n;
    $$('[data-panel]').forEach(function (sec) {
      sec.hidden = Number(sec.getAttribute('data-panel')) !== n;
    });
    $$('.stepper li').forEach(function (li) {
      var s = Number(li.getAttribute('data-step'));
      li.classList.toggle('on', s === n);
      li.classList.toggle('done', s < n);
      if (s === n) li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
    });

    if (n === 4) {
      $('#masked-email').textContent = enmascararCorreo(state.correo);
    }

    var target = focusSelector ? $(focusSelector) : $('#h-paso-' + n);
    if (target) target.focus();
    announce('Paso ' + n + ' de 5');
  }

  /* Utilidades de validación */
  function setFieldError(inputEl, errEl, msg) {
    if (msg) {
      inputEl.setAttribute('aria-invalid', 'true');
      errEl.textContent = msg;
      return false;
    }
    inputEl.removeAttribute('aria-invalid');
    errEl.textContent = '';
    return true;
  }

  function esCorreoValido(val) {
    return /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/.test(val);
  }

  function enmascararCorreo(correo) {
    var partes = String(correo || '').split('@');
    if (partes.length !== 2) return '***';
    var u = partes[0], dom = partes[1];
    var vis = u.length <= 2 ? u.slice(0, 1) : u.slice(0, 2);
    return vis + '***@' + dom;
  }

  function detectarMarca(digits) {
    if (/^3[47]/.test(digits)) return 'AMEX';
    if (/^4/.test(digits)) return 'VISA';
    if (/^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d{2}|27[01]\d|2720)/.test(digits)) return 'MASTERCARD';
    return '';
  }

  function formatearTarjeta(digits, marca) {
    if (marca === 'AMEX') {
      var d15 = digits.slice(0, 15);
      return [d15.slice(0, 4), d15.slice(4, 10), d15.slice(10, 15)].filter(Boolean).join(' ');
    }
    var d16 = digits.slice(0, 16);
    var grupos = d16.match(/.{1,4}/g);
    return grupos ? grupos.join(' ') : '';
  }

  function validarLuhn(digits) {
    if (!/^\d{13,19}$/.test(digits)) return false;
    var suma = 0, alt = false;
    for (var i = digits.length - 1; i >= 0; i--) {
      var n = parseInt(digits.charAt(i), 10);
      if (alt) {
        n *= 2;
        if (n > 9) n -= 9;
      }
      suma += n;
      alt = !alt;
    }
    return suma % 10 === 0;
  }

  function validarVencimiento(val) {
    var m = /^(\d{2})\/(\d{2})$/.exec(val.trim());
    if (!m) return 'Usa el formato MM/AA (ejemplo: 12/28).';
    var mes = parseInt(m[1], 10);
    var anio = 2000 + parseInt(m[2], 10);
    if (mes < 1 || mes > 12) return 'El mes debe estar entre 01 y 12.';
    var hoy = new Date();
    var anioActual = hoy.getFullYear();
    var mesActual = hoy.getMonth() + 1;
    if (anio < anioActual || (anio === anioActual && mes < mesActual)) {
      return 'La tarjeta está vencida.';
    }
    return '';
  }

  /* Validación Paso 2 */
  function validarNombreNegocio() {
    var el = $('#biz-name'), err = $('#err-biz-name');
    var v = el.value.trim();
    if (v.length < 2) return setFieldError(el, err, 'Ingresa el nombre del negocio (mínimo 2 caracteres).');
    return setFieldError(el, err, '');
  }

  function validarCorreo() {
    var el = $('#biz-email'), err = $('#err-biz-email');
    var v = el.value.trim();
    if (!v || !esCorreoValido(v)) return setFieldError(el, err, 'Ingresa un correo electrónico válido.');
    return setFieldError(el, err, '');
  }

  function validarTelefono() {
    var el = $('#biz-phone'), err = $('#err-biz-phone');
    var v = el.value.trim();
    if (!v) return setFieldError(el, err, '');
    var digits = v.replace(/\D/g, '');
    if (!/^[\d\s+\-()]+$/.test(v) || digits.length < 8 || digits.length > 15) {
      return setFieldError(el, err, 'Ingresa un teléfono válido de al menos 8 dígitos o déjalo vacío.');
    }
    return setFieldError(el, err, '');
  }

  /* Validación Paso 3 */
  function actualizarMarcaUI(digits) {
    var marca = detectarMarca(digits);
    var badge = $('#card-brand');
    var numEl = $('#card-number');
    var cvcEl = $('#card-cvc');
    if (marca) {
      badge.textContent = marca;
      badge.hidden = false;
    } else {
      badge.textContent = '';
      badge.hidden = true;
    }
    if (marca === 'AMEX') {
      numEl.maxLength = 17;
      cvcEl.maxLength = 4;
      cvcEl.placeholder = '1234';
    } else {
      numEl.maxLength = 19;
      cvcEl.maxLength = 3;
      cvcEl.placeholder = '123';
    }
    return marca;
  }

  function validarTitular() {
    var el = $('#card-holder'), err = $('#err-card-holder');
    var v = el.value.trim();
    if (v.length < 2) return setFieldError(el, err, 'Ingresa el nombre tal como aparece en la tarjeta.');
    return setFieldError(el, err, '');
  }

  function validarNumeroTarjeta() {
    var el = $('#card-number'), err = $('#err-card-number');
    var digits = el.value.replace(/\D/g, '');
    var marca = detectarMarca(digits);
    var largoEsperado = marca === 'AMEX' ? 15 : 16;

    if (digits.length < 13 || (marca && digits.length !== largoEsperado) || !validarLuhn(digits)) {
      return setFieldError(el, err, 'Número de tarjeta inválido');
    }
    if (digits !== TARJETA_APRUEBA && digits !== TARJETA_RECHAZA) {
      return setFieldError(el, err, 'Pasarela de prueba: usa 4242 4242 4242 4242 (aprueba) o 4000 0000 0000 0002 (rechaza)');
    }
    return setFieldError(el, err, '');
  }

  function validarExpField() {
    var el = $('#card-exp'), err = $('#err-card-exp');
    return setFieldError(el, err, validarVencimiento(el.value));
  }

  function validarCvcField() {
    var el = $('#card-cvc'), err = $('#err-card-cvc');
    var digits = $('#card-number').value.replace(/\D/g, '');
    var marca = detectarMarca(digits);
    var req = marca === 'AMEX' ? 4 : 3;
    var val = el.value.trim();
    if (!/^\d+$/.test(val) || val.length !== req) {
      return setFieldError(el, err, 'El CVC debe tener ' + req + ' dígitos numéricos.');
    }
    return setFieldError(el, err, '');
  }

  function limpiarDatosSensibles() {
    $('#card-number').value = '';
    $('#card-cvc').value = '';
    $('#card-brand').textContent = '';
    $('#card-brand').hidden = true;
    $('#code-3ds').value = '';
  }

  /* Generadores simulados para el comprobante */
  function generarReferencia() {
    var f = new Date();
    var y = f.getFullYear();
    var m = String(f.getMonth() + 1).padStart(2, '0');
    var day = String(f.getDate()).padStart(2, '0');
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var suf = '';
    for (var i = 0; i < 6; i++) suf += chars.charAt(Math.floor(Math.random() * chars.length));
    return 'NX-' + y + m + day + '-' + suf;
  }

  function generarAutorizacion() {
    return 'SIM-' + String(Math.floor(100000 + Math.random() * 900000));
  }

  /* Procesamiento simulado (Paso 5) */
  function iniciarProcesamiento() {
    $('#view-proc').hidden = false;
    $('#view-ok').hidden = true;
    $('#view-bad').hidden = true;
    irAPaso(5, '#h-paso-5');

    var mensajes = [
      'Verificando datos de la tarjeta de prueba…',
      'Confirmando código 3-D Secure simulado…',
      'Generando respuesta de la pasarela…'
    ];
    var msgEl = $('#proc-msg');
    msgEl.textContent = mensajes[0];

    w.setTimeout(function () { msgEl.textContent = mensajes[1]; }, 650);
    w.setTimeout(function () { msgEl.textContent = mensajes[2]; }, 1350);

    w.setTimeout(function () {
      var aprobado = state.resultadoEsperado === 'ok';
      var last4 = state.last4;
      var marca = state.marca || 'TARJETA';

      /* Limpiar tarjeta y CVC al terminar */
      limpiarDatosSensibles();
      state.resultadoEsperado = null;

      $('#view-proc').hidden = true;

      if (aprobado) {
        if (w.NX) w.NX.registrar('pago_aprobado');
        var p = PLANES[state.plan] || PLANES.mensual;
        var g = desglose(p.total);

        $('#rec-ref').textContent = generarReferencia();
        $('#rec-fecha').textContent = new Date().toLocaleString('es-SV');
        $('#rec-negocio').textContent = state.negocio;
        $('#rec-correo').textContent = enmascararCorreo(state.correo);
        $('#rec-plan').textContent = p.etiqueta;
        $('#rec-sub').textContent = money(g.sub);
        $('#rec-iva').textContent = money(g.iva);
        $('#rec-total').textContent = money(g.total);
        $('#rec-card').textContent = marca + ' •••• ' + last4;
        $('#rec-auth').textContent = generarAutorizacion();

        if (w.NX) {
          $('#btn-ir-demo').setAttribute('href', w.NX.enlace('../demo/?src=pago'));
          $('#btn-volver-ok').setAttribute('href', w.NX.enlace('index.html'));
        }

        $('#view-ok').hidden = false;
        $('#h-res-ok').focus();
        announce('Pago simulado aprobado. Comprobante listo.');
      } else {
        $('#bad-reason').textContent = 'Tu banco rechazó la tarjeta: fondos insuficientes (simulado)';
        $('#view-bad').hidden = false;
        $('#h-res-bad').focus();
        announce('Pago simulado rechazado por fondos insuficientes.');
      }
    }, 2000);
  }

  /* Reenvío de código 3DS con cuenta regresiva */
  function iniciarCuentaRegresivaReenvio() {
    var btn = $('#btn-resend');
    var status = $('#resend-status');
    if (state.resendTimer) w.clearInterval(state.resendTimer);
    state.resendLeft = 30;
    btn.disabled = true;
    btn.textContent = 'Reenviar código (' + state.resendLeft + ' s)';
    status.textContent = 'Código reenviado (simulado) a ' + enmascararCorreo(state.correo) + '. Usa cualquier código de 6 dígitos.';
    status.hidden = false;

    state.resendTimer = w.setInterval(function () {
      state.resendLeft--;
      if (state.resendLeft <= 0) {
        w.clearInterval(state.resendTimer);
        state.resendTimer = null;
        btn.disabled = false;
        btn.textContent = 'Reenviar código';
      } else {
        btn.textContent = 'Reenviar código (' + state.resendLeft + ' s)';
      }
    }, 1000);
  }

  /* Inicialización de eventos */
  function init() {
    if (w.NX) w.NX.decorar();
    actualizarResumenPlan();

    /* Paso 1 */
    $$('input[name="plan"]').forEach(function (radio) {
      radio.addEventListener('change', function () {
        state.plan = radio.value;
        actualizarResumenPlan();
      });
    });
    $('#btn-p1-next').addEventListener('click', function () {
      irAPaso(2, '#biz-name');
    });

    /* Paso 2 */
    $('#biz-name').addEventListener('blur', validarNombreNegocio);
    $('#biz-email').addEventListener('blur', validarCorreo);
    $('#biz-phone').addEventListener('blur', validarTelefono);
    $('#biz-name').addEventListener('input', function () { if ($('#err-biz-name').textContent) validarNombreNegocio(); });
    $('#biz-email').addEventListener('input', function () { if ($('#err-biz-email').textContent) validarCorreo(); });
    $('#biz-phone').addEventListener('input', function () { if ($('#err-biz-phone').textContent) validarTelefono(); });

    $('#btn-p2-back').addEventListener('click', function () { irAPaso(1, '#h-paso-1'); });

    $('#form-negocio').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var ok1 = validarNombreNegocio();
      var ok2 = validarCorreo();
      var ok3 = validarTelefono();
      var sum = $('#err-p2-summary');
      if (!ok1 || !ok2 || !ok3) {
        sum.textContent = 'Revisa los campos marcados antes de continuar.';
        sum.hidden = false;
        if (!ok1) $('#biz-name').focus();
        else if (!ok2) $('#biz-email').focus();
        else $('#biz-phone').focus();
        return;
      }
      sum.hidden = true;
      state.negocio = $('#biz-name').value.trim();
      state.correo = $('#biz-email').value.trim();
      state.telefono = $('#biz-phone').value.trim();
      irAPaso(3, '#card-holder');
    });

    /* Paso 3 */
    $('#card-number').addEventListener('input', function () {
      var el = this;
      var digits = el.value.replace(/\D/g, '');
      var marca = actualizarMarcaUI(digits);
      el.value = formatearTarjeta(digits, marca);
      if ($('#err-card-number').textContent) validarNumeroTarjeta();
    });

    $('#card-exp').addEventListener('input', function () {
      var digits = this.value.replace(/\D/g, '').slice(0, 4);
      this.value = digits.length > 2 ? digits.slice(0, 2) + '/' + digits.slice(2) : digits;
      if ($('#err-card-exp').textContent) validarExpField();
    });

    $('#card-cvc').addEventListener('input', function () {
      this.value = this.value.replace(/\D/g, '');
      if ($('#err-card-cvc').textContent) validarCvcField();
    });

    $('#card-holder').addEventListener('blur', validarTitular);
    $('#card-number').addEventListener('blur', validarNumeroTarjeta);
    $('#card-exp').addEventListener('blur', validarExpField);
    $('#card-cvc').addEventListener('blur', validarCvcField);

    $('#btn-p3-back').addEventListener('click', function () { irAPaso(2, '#biz-name'); });

    $('#form-tarjeta').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var ok1 = validarTitular();
      var ok2 = validarNumeroTarjeta();
      var ok3 = validarExpField();
      var ok4 = validarCvcField();
      var sum = $('#err-p3-summary');

      if (!ok1 || !ok2 || !ok3 || !ok4) {
        sum.textContent = 'Corrige los errores en los datos de la tarjeta para continuar.';
        sum.hidden = false;
        if (!ok1) $('#card-holder').focus();
        else if (!ok2) $('#card-number').focus();
        else if (!ok3) $('#card-exp').focus();
        else $('#card-cvc').focus();
        return;
      }

      sum.hidden = true;
      var digits = $('#card-number').value.replace(/\D/g, '');
      state.titular = $('#card-holder').value.trim();
      state.marca = detectarMarca(digits) || 'VISA';
      state.last4 = digits.slice(-4);
      state.resultadoEsperado = digits === TARJETA_APRUEBA ? 'ok' : 'bad';

      if (w.NX) w.NX.registrar('pago_iniciado');

      $('#err-code-3ds').textContent = '';
      $('#code-3ds').removeAttribute('aria-invalid');
      $('#resend-status').hidden = true;
      irAPaso(4, '#code-3ds');
    });

    /* Paso 4 */
    $('#btn-p4-back').addEventListener('click', function () { irAPaso(3, '#card-number'); });
    $('#btn-resend').addEventListener('click', iniciarCuentaRegresivaReenvio);

    $('#code-3ds').addEventListener('input', function () {
      if ($('#err-code-3ds').textContent) {
        var v = this.value.trim();
        if (/^\d{6}$/.test(v)) setFieldError(this, $('#err-code-3ds'), '');
      }
    });

    $('#form-3ds').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var el = $('#code-3ds'), err = $('#err-code-3ds');
      var v = el.value.trim();
      if (!/^\d{6}$/.test(v)) {
        setFieldError(el, err, 'Ingresa un código numérico de 6 dígitos (ejemplo: 123456).');
        el.focus();
        return;
      }
      setFieldError(el, err, '');
      iniciarProcesamiento();
    });

    /* Paso 5 */
    $('#btn-print').addEventListener('click', function () { w.print(); });
    $('#btn-retry-card').addEventListener('click', function () {
      $('#err-p3-summary').hidden = true;
      ['#card-number', '#card-exp', '#card-cvc'].forEach(function (sel) {
        $(sel).removeAttribute('aria-invalid');
      });
      ['#err-card-number', '#err-card-exp', '#err-card-cvc'].forEach(function (sel) {
        $(sel).textContent = '';
      });
      irAPaso(3, '#card-number');
    });
  }

  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', init);
  else init();
})(window, document);
