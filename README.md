# NEXUS POS · PMV (Sitio estático en GitHub Pages)

Producto Mínimo Viable (PMV) estático de **NEXUS POS** (NEXUS GUARD · San Miguel, El Salvador): página de ventas, pasarela de pago simulada en 5 pasos, panel local del embudo con desglose por UTM y demo interactiva del punto de venta con facturación electrónica DTE simulada.

> **Aviso de simulación:** Este repositorio contiene únicamente HTML, CSS y JavaScript estáticos sin servidor. **La pasarela de pago es 100 % simulada** (no realiza ningún cobro, no se conecta a bancos ni guarda nombres, correos o tarjetas) y **la demo POS genera DTE ficticios** (no se conecta al Ministerio de Hacienda ni utiliza NIT o datos de clientes reales).

---

## URLs del proyecto (GitHub Pages)

Sitio publicado desde la rama `main`:

- **Página de ventas (landing del PMV):** `https://wesleyvasquez121.github.io/nexus-pos/pmv/`
- **Pasarela de pago simulada:** `https://wesleyvasquez121.github.io/nexus-pos/pmv/pago.html`
- **Panel del embudo (métricas locales):** `https://wesleyvasquez121.github.io/nexus-pos/pmv/embudo.html`
- **Demo interactiva del punto de venta:** `https://wesleyvasquez121.github.io/nexus-pos/demo/`

*(Todos los enlaces internos del proyecto son relativos para funcionar correctamente bajo `/nexus-pos/`.)*

---

## Estructura del repositorio

```text
nexus-pos/
├── index.html              # Página raíz del repositorio
├── pmv/
│   ├── index.html          # Landing de ventas del PMV
│   ├── pago.html           # Pasarela de pago simulada (5 pasos + comprobante imprimible)
│   ├── pago.js             # Lógica, validaciones (Luhn, MM/AA, CVC, 3DS) y comprobante en memoria
│   ├── embudo.html         # Panel local del embudo de ventas y tabla por UTM
│   ├── embudo.js           # Cálculo de KPIs, etapas, tabla UTM y exportación CSV
│   ├── nx.js               # Módulo ligero de seguimiento del embudo y propagación de UTM
│   └── pmv.css             # Estilos compartidos (mobile-first, accesible, @media print)
├── demo/
│   └── index.html          # Demo del POS: caja, buscador, descuentos, DTE, NC (05), CSV e impresión
├── docs/
│   └── embudo.md           # Diagrama del embudo, guía de ManyChat, textos y rúbrica
├── tests/
│   ├── package.json        # Dependencia local de desarrollo (Playwright)
│   ├── e2e.mjs             # Suite de pruebas E2E automatizadas y capturas 390 px / 1280 px
│   └── capturas/           # Capturas generadas por las pruebas
├── .gitignore
└── README.md
```

---

## Cómo probar en local

No requiere compilación ni backend. Desde la raíz del repositorio ejecuta un servidor estático local:

```bash
python -m http.server 8000
```

Luego abre en tu navegador:

- Landing del PMV: `http://localhost:8000/pmv/`
- Pasarela simulada: `http://localhost:8000/pmv/pago.html`
- Panel del embudo: `http://localhost:8000/pmv/embudo.html`
- Demo POS: `http://localhost:8000/demo/`

### Tarjetas de prueba en la pasarela simulada

- **Aprueba:** `4242 4242 4242 4242` (cualquier fecha futura `MM/AA`, CVC de 3 dígitos y código 3-D Secure de 6 dígitos como `123456`).
- **Rechaza por fondos insuficientes:** `4000 0000 0000 0002` (permite volver al paso 3 sin perder el plan ni los datos del negocio).

---

## Cómo ejecutar las pruebas automatizadas

Las pruebas E2E usan **Playwright** y levantan automáticamente un servidor HTTP estático propio con `node:http` sobre la raíz del repo:

```bash
cd tests
npm install
npm test
```

Las pruebas verifican:
1. Carga de la landing, registro de `visita`, `clic_contratar` y propagación de UTM.
2. Flujo completo de pago aprobado (pasos 1 a 5), comprobante y entrada a la demo (`pago_iniciado`, `pago_aprobado`, `entrada_demo`).
3. Rechazo con `4000 0000 0000 0002` y recuperación con otra tarjeta.
4. Validaciones (correo, Luhn, tarjeta no soportada, vencimiento, CVC, código 3DS).
5. Ausencia total de datos personales o de tarjeta en `localStorage` y `sessionStorage`.
6. Panel `embudo.html` (conteos, porcentajes, tabla UTM, datos de ejemplo y reinicio).
7. Demo POS (buscador, descuento por línea, Nota de Crédito 05 solo en CCF procesados con límite de devolución, CSV, vista de impresión, cobro, contingencia y transmisión).
8. Cero errores/warnings en consola y cero peticiones a dominios externos.
9. Diseño responsivo a `390 px` y `1280 px` sin scroll horizontal + accesibilidad básica con teclado y capturas en `tests/capturas/`.

---

## Notas de diseño relevantes

- **Notas de Crédito (tipo 05) en la demo:** Solo se habilitan sobre **Comprobantes de Crédito Fiscal (03)** en estado **PROCESADO**, respetando la práctica de facturación electrónica (en Factura 01 se utiliza invalidación, por lo que el botón aparece deshabilitado con ese aviso).
- **Privacidad:** `nx.js` solo guarda nombre del evento, marca de tiempo y parámetros UTM. Ningún campo de negocio, correo o tarjeta se persiste en el almacenamiento del navegador.
