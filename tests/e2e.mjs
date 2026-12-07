import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const CAPTURAS_DIR = path.join(__dirname, 'capturas');

fs.mkdirSync(CAPTURAS_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8'
};

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      let rel = decodeURIComponent(cleanUrl).replace(/^\/+/, '');
      let filePath = path.resolve(rootDir, rel);

      if (!filePath.startsWith(rootDir)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }

      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function launchBrowser() {
  const chromeExe = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  try {
    return await chromium.launch({ channel: 'chrome', headless: true });
  } catch {
    if (fs.existsSync(chromeExe)) {
      return await chromium.launch({ executablePath: chromeExe, headless: true });
    }
    return await chromium.launch({ headless: true });
  }
}

const results = [];
let consoleIssues = [];
let externalRequests = [];

function attachMonitors(page) {
  page.on('console', msg => {
    const type = msg.type();
    if (type === 'error' || type === 'warning') {
      consoleIssues.push(`[console.${type}] ${msg.text()}`);
    }
  });
  page.on('pageerror', err => {
    consoleIssues.push(`[pageerror] ${err.message}`);
  });
  page.on('request', req => {
    const url = req.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) return;
    try {
      const u = new URL(url);
      if (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') {
        externalRequests.push(url);
      }
    } catch {
      externalRequests.push(url);
    }
  });
}

async function runTest(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  [OK] ${name}`);
  } catch (err) {
    results.push({ name, ok: false, err });
    console.error(`  [FAIL] ${name}\n    -> ${err.message}`);
  }
}

async function completarHastaPaso3(page, baseUrl, opts = {}) {
  const url = opts.url || `${baseUrl}/pmv/pago.html`;
  await page.goto(url, { waitUntil: 'networkidle' });
  if (opts.anual) {
    await page.locator('label[for="plan-anual"]').click();
  }
  await page.click('#btn-p1-next');
  await page.fill('#biz-name', opts.negocio || 'Heladería La Esperanza');
  await page.fill('#biz-email', opts.correo || 'contacto@esperanza-demo.sv');
  await page.fill('#biz-phone', opts.telefono || '7000-1234');
  await page.click('#btn-p2-next');
  await page.waitForSelector('#paso-3:not([hidden])');
}

const { server, baseUrl } = await startStaticServer(REPO_ROOT);
const browser = await launchBrowser();

console.log(`Servidor local en ${baseUrl}`);

try {
  // 1. LANDING + UTM + EVENTOS
  let sharedContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  let page = await sharedContext.newPage();
  attachMonitors(page);

  await runTest('1. Landing carga, registra visita, propaga UTM y registra clic_contratar', async () => {
    await page.goto(`${baseUrl}/pmv/?utm_source=instagram&utm_medium=manychat&utm_campaign=embudo_nov26`, { waitUntil: 'networkidle' });

    const eventosVisita = await page.evaluate(() => JSON.parse(localStorage.getItem('nx_embudo_eventos') || '[]'));
    assert.equal(eventosVisita.length, 1);
    assert.equal(eventosVisita[0].e, 'visita');
    assert.equal(eventosVisita[0].s, 'instagram');
    assert.equal(eventosVisita[0].m, 'manychat');
    assert.equal(eventosVisita[0].c, 'embudo_nov26');

    const hrefContratar = await page.locator('a[data-contratar]').first().getAttribute('href');
    assert.match(hrefContratar, /^pago\.html\?.*utm_source=instagram.*utm_medium=manychat.*utm_campaign=embudo_nov26/);

    const hrefDemo = await page.locator('a[href*="../demo/"]').first().getAttribute('href');
    assert.match(hrefDemo, /^\.\.\/demo\/\?src=landing&.*utm_source=instagram/);

    await Promise.all([
      page.waitForURL(/pmv\/pago\.html/),
      page.locator('a[data-contratar]').first().click()
    ]);

    const eventosTrasClic = await page.evaluate(() => JSON.parse(localStorage.getItem('nx_embudo_eventos') || '[]'));
    assert.equal(eventosTrasClic.filter(x => x.e === 'clic_contratar').length, 1);
  });

  // 2. FLUJO COMPLETO DE PAGO APROBADO (PASOS 1-5) + COMPROBANTE + ENTRADA DEMO
  await runTest('2. Flujo completo de pago aprobado (pasos 1-5), comprobante y entrada a demo', async () => {
    // Ya estamos en pago.html con UTM en la URL
    // Verificar cambio Mensual / Anual
    assert.equal(await page.textContent('#sum-total'), '$29.00');
    await page.locator('label[for="plan-anual"]').click();
    assert.equal(await page.textContent('#sum-total'), '$290.00');
    await page.locator('label[for="plan-mensual"]').click();
    assert.equal(await page.textContent('#sum-total'), '$29.00');

    await page.click('#btn-p1-next');
    await page.fill('#biz-name', 'Tienda El Oriente');
    await page.fill('#biz-email', 'gerencia@eloriente-demo.sv');
    await page.fill('#biz-phone', '7000-4321');
    await page.click('#btn-p2-next');

    await page.fill('#card-holder', 'Juan Perez Demo');
    await page.fill('#card-number', '4242424242424242');
    assert.equal(await page.inputValue('#card-number'), '4242 4242 4242 4242');
    assert.equal(await page.textContent('#card-brand'), 'VISA');

    await page.fill('#card-exp', '12/29');
    await page.fill('#card-cvc', '123');
    await page.click('#btn-p3-next');

    // Paso 4: 3DS
    await page.waitForSelector('#paso-4:not([hidden])');
    const masked = await page.textContent('#masked-email');
    assert.match(masked, /^ge\*\*\*@eloriente-demo\.sv$/);

    // Probar botón Reenviar código
    await page.click('#btn-resend');
    assert.equal(await page.isDisabled('#btn-resend'), true);
    assert.match(await page.textContent('#btn-resend'), /Reenviar código \(\d+ s\)/);

    await page.fill('#code-3ds', '123456');
    await page.click('#btn-p4-next');

    // Paso 5: procesando y comprobante
    await page.waitForSelector('#view-ok:not([hidden])', { timeout: 6000 });
    const ref = await page.textContent('#rec-ref');
    assert.match(ref, /^NX-\d{8}-[A-Z0-9]{6}$/);
    assert.match(await page.textContent('#comprobante'), /No se realizó ningún cobro/);
    assert.match(await page.textContent('#rec-card'), /VISA •••• 4242/);

    // Captura del comprobante a 1280px y 390px
    await page.screenshot({ path: path.join(CAPTURAS_DIR, 'comprobante-1280.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: path.join(CAPTURAS_DIR, 'comprobante-390.png'), fullPage: true });
    await page.setViewportSize({ width: 1280, height: 800 });

    // Verificar @media print del comprobante (solo sale el recibo)
    await page.emulateMedia({ media: 'print' });
    const printCheckPago = await page.evaluate(() => ({
      comprobanteVisible: getComputedStyle(document.querySelector('#comprobante')).display !== 'none',
      headerOculto: getComputedStyle(document.querySelector('header.top')).display === 'none',
      stepperOculto: getComputedStyle(document.querySelector('.stepper')).display === 'none',
      accionesOcultas: getComputedStyle(document.querySelector('#view-ok .actions')).display === 'none',
      pieOculto: getComputedStyle(document.querySelector('footer.pie')).display === 'none'
    }));
    await page.emulateMedia({ media: 'screen' });
    assert.deepEqual(printCheckPago, {
      comprobanteVisible: true,
      headerOculto: true,
      stepperOculto: true,
      accionesOcultas: true,
      pieOculto: true
    });

    // Campos sensibles limpios tras finalizar
    assert.equal(await page.inputValue('#card-number'), '');
    assert.equal(await page.inputValue('#card-cvc'), '');

    // Ir a la demo desde el comprobante
    const demoHref = await page.getAttribute('#btn-ir-demo', 'href');
    assert.match(demoHref, /^\.\.\/demo\/\?src=pago&.*utm_source=instagram/);

    await Promise.all([
      page.waitForURL(/demo\/\?src=pago/),
      page.click('#btn-ir-demo')
    ]);

    const eventos = await page.evaluate(() => JSON.parse(localStorage.getItem('nx_embudo_eventos') || '[]'));
    assert.equal(eventos.filter(x => x.e === 'pago_iniciado').length, 1);
    assert.equal(eventos.filter(x => x.e === 'pago_aprobado').length, 1);
    const demoEvs = eventos.filter(x => x.e === 'entrada_demo');
    assert.equal(demoEvs.length, 1);
    assert.equal(demoEvs[0].o, 'pago');
  });

  // 5. PRIVACIDAD: CERO DATOS PERSONALES NI TARJETA EN LOCALSTORAGE / SESSIONSTORAGE
  await runTest('5. Privacidad: sin datos personales ni tarjeta en localStorage ni sessionStorage', async () => {
    const dump = await page.evaluate(() => {
      const ls = Object.entries(localStorage).map(([k, v]) => `${k}=${v}`).join('\n');
      const ss = Object.entries(sessionStorage).map(([k, v]) => `${k}=${v}`).join('\n');
      return `${ls}\n${ss}`;
    });
    for (const secreto of ['Tienda El Oriente', 'gerencia@eloriente-demo.sv', '7000-4321', 'Juan Perez Demo', '42424242', '4242 4242', '123456']) {
      assert.equal(dump.includes(secreto), false, `Se encontró dato personal en storage: ${secreto}`);
    }
  });

  // 6. PANEL DEL EMBUDO (con eventos reales acumulados + datos de ejemplo + CSV + reinicio)
  await runTest('6. Panel embudo.html cuenta eventos, calcula %, tabla UTM, datos de ejemplo, CSV y reinicio', async () => {
    await page.goto(`${baseUrl}/pmv/embudo.html`, { waitUntil: 'networkidle' });

    assert.equal(await page.textContent('#kpi-visitas'), '1');
    assert.equal(await page.textContent('#kpi-aprobados'), '1');
    assert.equal(await page.textContent('#kpi-conv'), '100.0%');
    assert.equal(await page.textContent('#kpi-demo-pago'), '1');

    const utmText = await page.textContent('#utm-body');
    assert.match(utmText, /instagram \/ manychat \/ embudo_nov26/);

    // Agregar datos de ejemplo
    await page.click('#btn-ejemplo');
    assert.equal(await page.isVisible('#badge-ejemplo'), true);
    assert.match(await page.textContent('#badge-ejemplo'), /Incluye datos de ejemplo/);
    assert.match(await page.textContent('#utm-body'), /\(directo\)/);
    const visitasConEj = parseInt(await page.textContent('#kpi-visitas'), 10);
    assert.ok(visitasConEj > 100, `Se esperaban >100 visitas con datos de ejemplo, hay ${visitasConEj}`);

    // Capturas del panel del embudo con datos
    await page.screenshot({ path: path.join(CAPTURAS_DIR, 'embudo-1280.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: path.join(CAPTURAS_DIR, 'embudo-390.png'), fullPage: true });
    await page.setViewportSize({ width: 1280, height: 800 });

    // Exportar CSV del embudo
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      page.click('#btn-csv')
    ]);
    const csvPath = await dl.path();
    const csvRaw = fs.readFileSync(csvPath, 'utf8');
    assert.ok(csvRaw.startsWith('\uFEFF'), 'El CSV del embudo debe iniciar con BOM UTF-8');
    assert.match(csvRaw, /instagram,manychat,embudo_nov26/);
    assert.match(csvRaw, /TOTAL/);

    // Reiniciar datos (con confirm)
    page.once('dialog', d => d.accept());
    await page.click('#btn-reset');
    assert.equal(await page.textContent('#kpi-visitas'), '0');
    assert.equal(await page.isVisible('#empty-state'), true);
    assert.equal(await page.isVisible('#badge-ejemplo'), false);
  });

  await sharedContext.close();

  // 3. PAGO RECHAZADO (4000 0000 0000 0002) Y RECUPERACIÓN
  const ctxRechazo = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const pRechazo = await ctxRechazo.newPage();
  attachMonitors(pRechazo);

  await runTest('3. Pago rechazado (4000 0000 0000 0002) y recuperación sin perder datos previos', async () => {
    await completarHastaPaso3(pRechazo, baseUrl, {
      negocio: 'Ferretería San Miguel',
      correo: 'ventas@ferre-demo.sv',
      anual: true
    });
    await pRechazo.fill('#card-holder', 'Maria Demo');
    await pRechazo.fill('#card-number', '4000000000000002');
    await pRechazo.fill('#card-exp', '11/29');
    await pRechazo.fill('#card-cvc', '321');
    await pRechazo.click('#btn-p3-next');

    await pRechazo.fill('#code-3ds', '654321');
    await pRechazo.click('#btn-p4-next');

    await pRechazo.waitForSelector('#view-bad:not([hidden])', { timeout: 6000 });
    assert.match(await pRechazo.textContent('#bad-reason'), /Tu banco rechazó la tarjeta: fondos insuficientes \(simulado\)/);

    await pRechazo.click('#btn-retry-card');
    await pRechazo.waitForSelector('#paso-3:not([hidden])');
    // Tarjeta y CVC limpios; monto anual $290.00 conservado
    assert.equal(await pRechazo.inputValue('#card-number'), '');
    assert.equal(await pRechazo.inputValue('#card-cvc'), '');
    assert.equal(await pRechazo.textContent('#p3-total'), '$290.00');

    // Reintentar con tarjeta aprobada
    await pRechazo.fill('#card-number', '4242424242424242');
    await pRechazo.fill('#card-exp', '12/29');
    await pRechazo.fill('#card-cvc', '456');
    await pRechazo.click('#btn-p3-next');

    await pRechazo.fill('#code-3ds', '111222');
    await pRechazo.click('#btn-p4-next');

    await pRechazo.waitForSelector('#view-ok:not([hidden])', { timeout: 6000 });
    assert.equal(await pRechazo.textContent('#rec-negocio'), 'Ferretería San Miguel');
    assert.equal(await pRechazo.textContent('#rec-total'), '$290.00');

    const evs = await pRechazo.evaluate(() => JSON.parse(localStorage.getItem('nx_embudo_eventos') || '[]'));
    assert.equal(evs.filter(x => x.e === 'pago_iniciado').length, 2);
    assert.equal(evs.filter(x => x.e === 'pago_aprobado').length, 1);
  });
  await ctxRechazo.close();

  // 4. VALIDACIONES DE LA PASARELA
  const ctxVal = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const pVal = await ctxVal.newPage();
  attachMonitors(pVal);

  await runTest('4. Validaciones: correo inválido, Luhn, tarjeta no soportada, AMEX/MC, vencida, CVC y 3DS', async () => {
    await pVal.goto(`${baseUrl}/pmv/pago.html`, { waitUntil: 'networkidle' });
    await pVal.click('#btn-p1-next');

    // Negocio corto y correo inválido
    await pVal.fill('#biz-name', 'A');
    await pVal.fill('#biz-email', 'correo-malo');
    await pVal.click('#btn-p2-next');
    assert.match(await pVal.textContent('#err-biz-name'), /mínimo 2 caracteres/i);
    assert.match(await pVal.textContent('#err-biz-email'), /correo electrónico válido/i);

    await pVal.fill('#biz-name', 'Minisúper Prueba');
    await pVal.fill('#biz-email', 'admin@minisuper.sv');
    await pVal.click('#btn-p2-next');

    // Detección de AMEX + formato #### ###### #####
    await pVal.fill('#card-holder', 'Prueba Usuario');
    await pVal.fill('#card-number', '378282246310005');
    assert.equal(await pVal.textContent('#card-brand'), 'AMEX');
    assert.equal(await pVal.inputValue('#card-number'), '3782 822463 10005');
    await pVal.fill('#card-exp', '12/29');
    await pVal.fill('#card-cvc', '123'); // AMEX pide 4
    await pVal.click('#btn-p3-next');
    assert.match(await pVal.textContent('#err-card-number'), /Pasarela de prueba: usa 4242 4242 4242 4242/);
    assert.match(await pVal.textContent('#err-card-cvc'), /4 dígitos/);

    // Detección Mastercard + Luhn válido no soportado
    await pVal.fill('#card-number', '5555555555554444');
    assert.equal(await pVal.textContent('#card-brand'), 'MASTERCARD');
    await pVal.fill('#card-cvc', '12'); // CVC corto
    await pVal.fill('#card-exp', '01/20'); // Vencida
    await pVal.click('#btn-p3-next');
    assert.match(await pVal.textContent('#err-card-number'), /Pasarela de prueba: usa 4242 4242 4242 4242/);
    assert.match(await pVal.textContent('#err-card-exp'), /vencida/i);
    assert.match(await pVal.textContent('#err-card-cvc'), /3 dígitos/);

    // Luhn inválido
    await pVal.fill('#card-number', '4242424242424243');
    await pVal.fill('#card-exp', '12/29');
    await pVal.fill('#card-cvc', '123');
    await pVal.click('#btn-p3-next');
    assert.match(await pVal.textContent('#err-card-number'), /Número de tarjeta inválido/);

    // Pasar a 3DS y probar código < 6 dígitos y letras
    await pVal.fill('#card-number', '4242424242424242');
    await pVal.click('#btn-p3-next');
    await pVal.waitForSelector('#paso-4:not([hidden])');

    await pVal.fill('#code-3ds', '123');
    await pVal.click('#btn-p4-next');
    assert.match(await pVal.textContent('#err-code-3ds'), /6 dígitos/);

    await pVal.fill('#code-3ds', '12ab56');
    await pVal.click('#btn-p4-next');
    assert.match(await pVal.textContent('#err-code-3ds'), /6 dígitos/);
  });
  await ctxVal.close();

  // 7. DEMO POS: buscador, descuento, contingencia/transmitir, NC (05) con bloqueo, CSV, vista impresión
  const ctxDemo = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const pDemo = await ctxDemo.newPage();
  attachMonitors(pDemo);

  await runTest('7a. Demo: entrada_demo desde landing, buscador de productos y descuento por línea', async () => {
    await pDemo.goto(`${baseUrl}/demo/?src=landing`, { waitUntil: 'networkidle' });

    const evs = await pDemo.evaluate(() => JSON.parse(localStorage.getItem('nx_embudo_eventos') || '[]'));
    assert.equal(evs.length, 1);
    assert.equal(evs[0].e, 'entrada_demo');
    assert.equal(evs[0].o, 'landing');

    // Buscador
    await pDemo.fill('#buscar', 'malteada');
    assert.equal(await pDemo.locator('#prods .prod').count(), 1);
    await pDemo.fill('#buscar', 'producto-que-no-existe');
    assert.equal(await pDemo.locator('#prods .prod').count(), 0);
    assert.equal(await pDemo.isVisible('#prods-empty'), true);
    await pDemo.fill('#buscar', '');
    assert.equal(await pDemo.locator('#prods .prod').count(), 12);

    // Agregar 2 Cono sencillo ($1.00 c/u = $2.00) y aplicar 25% descuento -> $1.50
    await pDemo.locator('#prods .prod', { hasText: 'Cono sencillo' }).click();
    await pDemo.locator('#prods .prod', { hasText: 'Cono sencillo' }).click();
    await pDemo.fill('#cart .disc-in', '25');
    assert.equal(await pDemo.textContent('#total'), '$1.50');
    assert.equal(await pDemo.textContent('#desc-tot'), '-$0.50');

    // Cobrar como CCF en contingencia para probar también CCF + contingencia
    await pDemo.fill('#rec', '5');
    assert.equal(await pDemo.textContent('#cambio'), '$3.50');
    await pDemo.check('#cont');
    await pDemo.selectOption('#tipo', '03');
    await pDemo.fill('#cli', 'Comercial Prueba, S.A. de C.V.');
    await pDemo.fill('#nit', '0000-000000-000-9');
    await pDemo.fill('#nrc', '000099-0');
    await pDemo.click('#cobrar');

    await pDemo.waitForSelector('#modal.on');
    const ticketText = await pDemo.textContent('#ticket');
    assert.match(ticketText, /Desc\. 25%/);
    assert.match(ticketText, /CONTINGENCIA/);

    // Vista de impresión (papel térmico 80 mm) y verificación @media print
    await pDemo.click('#btn-thermal');
    assert.equal(await pDemo.locator('#ticket.thermal').count(), 1);
    await pDemo.emulateMedia({ media: 'print' });
    const printCheckDemo = await pDemo.evaluate(() => ({
      ticketVisible: getComputedStyle(document.querySelector('#ticket')).display !== 'none',
      headerOculto: getComputedStyle(document.querySelector('header')).display === 'none',
      mainOculto: getComputedStyle(document.querySelector('main')).display === 'none',
      botonesOcultos: getComputedStyle(document.querySelector('#ticket .no-print')).display === 'none',
      jsonOculto: getComputedStyle(document.querySelector('#ticket details')).display === 'none'
    }));
    await pDemo.emulateMedia({ media: 'screen' });
    assert.deepEqual(printCheckDemo, {
      ticketVisible: true,
      headerOculto: true,
      mainOculto: true,
      botonesOcultos: true,
      jsonOculto: true
    });
    await pDemo.click('#btn-thermal');
    assert.equal(await pDemo.locator('#ticket.thermal').count(), 0);

    // Cerrar con Escape
    await pDemo.keyboard.press('Escape');
    assert.equal(await pDemo.locator('#modal.on').count(), 0);
  });

  await runTest('7b. Demo: transmitir contingencia, Nota de Crédito (05) con bloqueo por exceso, resumen y CSV', async () => {
    await pDemo.uncheck('#cont');
    await pDemo.click('nav button[data-t="ventas"]');

    // Verificar botón deshabilitado en Factura (01)
    const disabledFacturaBtn = pDemo.locator('#vt button.nc-disabled').first();
    assert.equal(await disabledFacturaBtn.isDisabled(), true);
    assert.equal(
      (await disabledFacturaBtn.textContent()).trim(),
      'En Factura se invalida; la NC aplica a Crédito Fiscal'
    );

    // Transmitir pendientes a Hacienda (simulado)
    await pDemo.click('#transmitir');
    assert.match(await pDemo.textContent('#toast'), /transmitido/i);

    // Leer ventas netas antes de emitir NC
    await pDemo.click('nav button[data-t="resumen"]');
    const antesNetas = parseFloat((await pDemo.locator('#kp .card .v').first().textContent()).replace('$', ''));

    // Volver a Ventas y abrir NC sobre el CCF recién transmitido (primera fila, 2 Cono sencillo con 25% desc -> $0.75 c/u)
    await pDemo.click('nav button[data-t="ventas"]');
    await pDemo.locator('#vt .btn-nc-open').first().click();
    await pDemo.waitForSelector('#modal-nc.on');

    // Intentar exceder la cantidad vendida (pedir 5 cuando se vendieron 2)
    await pDemo.fill('#nc-lines-body .nc-qty', '5');
    await pDemo.click('#nc-submit');
    assert.equal(await pDemo.isVisible('#nc-err'), true);
    assert.match(await pDemo.textContent('#nc-err'), /No puedes devolver más de 2/);

    // Emitir NC válida por 1 unidad ($0.75)
    await pDemo.fill('#nc-lines-body .nc-qty', '1');
    await pDemo.click('#nc-submit');

    await pDemo.waitForSelector('#modal.on');
    const ncTicket = await pDemo.textContent('#ticket');
    assert.match(ncTicket, /NOTA DE CRÉDITO \(05\)/);
    assert.match(ncTicket, /DTE-05-/);
    assert.match(ncTicket, /"version": 3/);
    assert.match(ncTicket, /"documentoRelacionado"/);
    await pDemo.keyboard.press('Escape');

    // Verificar etiqueta "Con NC" en la venta original
    assert.match(await pDemo.textContent('#vt'), /Con NC/);

    // Abrir NC de nuevo sobre el mismo CCF y comprobar que solo queda 1 disponible (bloquear 2)
    await pDemo.locator('#vt .btn-nc-open').first().click();
    await pDemo.fill('#nc-lines-body .nc-qty', '2');
    await pDemo.click('#nc-submit');
    assert.match(await pDemo.textContent('#nc-err'), /No puedes devolver más de 1/);
    await pDemo.keyboard.press('Escape');

    // Verificar que el resumen restó $0.75
    await pDemo.click('nav button[data-t="resumen"]');
    const despuesNetas = parseFloat((await pDemo.locator('#kp .card .v').first().textContent()).replace('$', ''));
    assert.ok(Math.abs((antesNetas - despuesNetas) - 0.75) < 0.02, `El resumen debió restar $0.75 (antes ${antesNetas}, después ${despuesNetas})`);

    // Exportar CSV y verificar contenido
    const [dl] = await Promise.all([
      pDemo.waitForEvent('download'),
      pDemo.click('#export-csv-res')
    ]);
    const csvPath = await dl.path();
    const csv = fs.readFileSync(csvPath, 'utf8');
    assert.ok(csv.startsWith('\uFEFF'), 'CSV de demo debe llevar BOM UTF-8');
    assert.match(csv, /Control,Fecha,Tipo,Cliente,Base,IVA,Total,Pago,Estado/);
    assert.match(csv, /NC \(05\)/);
    assert.match(csv, /-0\.75/);
    assert.match(csv, /TOTALES NETOS/);
    assert.match(csv, /Documentos:/);
  });
  await ctxDemo.close();

  // 9. RESPONSIVO 390px y 1280px SIN SCROLL HORIZONTAL + CAPTURAS
  const ctxResp = await browser.newContext();
  const pResp = await ctxResp.newPage();
  attachMonitors(pResp);

  const paginas = [
    { nombre: 'landing', ruta: '/pmv/', captura: true },
    { nombre: 'pago', ruta: '/pmv/pago.html', captura: true },
    { nombre: 'embudo', ruta: '/pmv/embudo.html', captura: false },
    { nombre: 'demo', ruta: '/demo/', captura: false }
  ];

  await runTest('9. Sin scroll horizontal a 390 px y 1280 px en las 4 páginas + capturas', async () => {
    for (const vw of [390, 1280]) {
      await pResp.setViewportSize({ width: vw, height: vw === 390 ? 844 : 800 });
      for (const pg of paginas) {
        await pResp.goto(`${baseUrl}${pg.ruta}`, { waitUntil: 'networkidle' });
        const overflow = await pResp.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth
        }));
        assert.ok(
          overflow.scrollWidth <= overflow.innerWidth,
          `Scroll horizontal en ${pg.nombre} a ${vw}px: scrollWidth=${overflow.scrollWidth} > innerWidth=${overflow.innerWidth}`
        );
        if (pg.captura) {
          await pResp.screenshot({
            path: path.join(CAPTURAS_DIR, `${pg.nombre}-${vw}.png`),
            fullPage: true
          });
        }
      }
    }
  });

  // 10. ACCESIBILIDAD CON TECLADO
  await runTest('10. Accesibilidad con teclado: Tab, foco visible y FAQ <details> con Enter/Espacio', async () => {
    await pResp.setViewportSize({ width: 1280, height: 800 });
    await pResp.goto(`${baseUrl}/pmv/`, { waitUntil: 'networkidle' });

    // Tab llega al enlace saltar al contenido y luego al logo / CTA con foco visible
    await pResp.keyboard.press('Tab');
    const firstFocus = await pResp.evaluate(() => ({
      tag: document.activeElement?.tagName,
      cls: document.activeElement?.className,
      outlineStyle: getComputedStyle(document.activeElement).outlineStyle
    }));
    assert.equal(firstFocus.tag, 'A');
    assert.notEqual(firstFocus.outlineStyle, 'none');

    // Enfocar primer summary de FAQ y abrir con Enter y cerrar con Espacio
    const firstSummary = pResp.locator('.faq details summary').first();
    await firstSummary.focus();
    const openBefore = await pResp.locator('.faq details').first().evaluate(el => el.open);
    assert.equal(openBefore, false);

    await pResp.keyboard.press('Enter');
    const openAfterEnter = await pResp.locator('.faq details').first().evaluate(el => el.open);
    assert.equal(openAfterEnter, true);

    await pResp.keyboard.press('Space');
    const openAfterSpace = await pResp.locator('.faq details').first().evaluate(el => el.open);
    assert.equal(openAfterSpace, false);
  });

  await ctxResp.close();

  // 8. CERO ERRORES/WARNINGS EN CONSOLA Y CERO PETICIONES EXTERNAS
  await runTest('8. Cero errores/warnings en consola y cero peticiones a dominios externos', async () => {
    assert.deepEqual(consoleIssues, [], `Errores/warnings en consola: ${consoleIssues.join(' | ')}`);
    assert.deepEqual(externalRequests, [], `Peticiones externas detectadas: ${externalRequests.join(' | ')}`);
  });
} finally {
  await browser.close();
  server.close();
}

const passed = results.filter(r => r.ok).length;
const failed = results.length - passed;
console.log(`\nResumen E2E: ${passed}/${results.length} pruebas pasaron, ${failed} fallaron.`);

if (failed > 0) process.exit(1);
