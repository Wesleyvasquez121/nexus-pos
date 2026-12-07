# Embudo de ventas del PMV · NEXUS POS

Documentación operativa y de entrega académica del embudo de captación, automatización en ManyChat, página de ventas, pasarela simulada y demo interactiva de **NEXUS POS** (NEXUS GUARD · San Miguel, El Salvador).

> **Aviso importante:** Este proyecto es un **Producto Mínimo Viable (PMV)** estático publicado en GitHub Pages. La pasarela de pago es una **simulación** (no realiza cobros reales ni guarda datos personales ni de tarjetas) y los documentos DTE de la demo son ficticios (no se conectan al Ministerio de Hacienda).

---

## 1. Diagrama del embudo

### Diagrama visual (Mermaid)

```mermaid
flowchart LR
  A["Instagram (@nexusguardsv)<br/>Publicación con enfoque de venta"] --> B["Comentario con palabra clave<br/>NEXUS"]
  B --> C["ManyChat<br/>Respuesta pública + DM automático"]
  C --> D["Mensaje directo estructurado<br/>Botones: Ver página / WhatsApp"]
  D --> E["Página de ventas (/pmv/)<br/>Evento: visita → clic_contratar"]
  E --> F["Pasarela simulada (/pmv/pago.html)<br/>Eventos: pago_iniciado → pago_aprobado"]
  F --> G["Demo POS (/demo/?src=pago)<br/>Evento: entrada_demo (origen: pago)"]
  E -. "Acceso directo (métrica secundaria)" .-> H["Demo POS (/demo/?src=landing)<br/>Evento: entrada_demo (origen: landing)"]
  D -. "Consulta directa" .-> W["WhatsApp (+503 7454-4579)"]
```

### Versión en texto

```text
[1. Instagram (@nexusguardsv)]
      │  Publicación con enfoque de venta pidiendo comentar la palabra clave
      ▼
[2. Comentario con palabra clave "NEXUS"]
      │  Dispara la automatización configurada
      ▼
[3. ManyChat]
      │  Publica respuesta pública automática + envía Mensaje Directo (DM)
      ▼
[4. Mensaje directo estructurado]
      ├─► Botón "Ver página" (con UTM) ──► [5. Página de ventas: pmv/]
      │                                           │  Registra: visita, clic_contratar
      │                                           ├─► (Opcional) Demo directa (?src=landing)
      │                                           ▼
      │                                    [6. Pasarela falsa: pmv/pago.html]
      │                                           │  5 pasos · Registra: pago_iniciado, pago_aprobado
      │                                           ▼
      │                                    [7. Demo interactiva: demo/?src=pago]
      │                                              Registra: entrada_demo (origen: pago)
      └─► Botón "Hablar por WhatsApp" ──► https://wa.me/50374544579
```

---

## 2. Guía paso a paso de ManyChat

> **Nota sobre la interfaz:** ManyChat actualiza con frecuencia los nombres de sus menús, íconos y la ubicación de los botones (en inglés o español). Si algún botón aparece con un nombre ligeramente distinto, busca la función equivalente dentro de **Automation / Automatización** y **Settings / Configuración**.

### PASOS QUE SOLO PUEDE HACER WESLEY (piden iniciar sesión)

Estos pasos requieren acceso directo a las cuentas reales de Wesley y no pueden automatizarse desde el repositorio:

1. **Verificar la cuenta profesional de Instagram:** Confirmar que `@nexusguardsv` esté configurada como cuenta **Profesional** (Empresa o Creador) y vinculada a una **Página de Facebook** administrada por Wesley desde Meta Business Suite / Configuración de Instagram.
2. **Crear o iniciar sesión en ManyChat:** Ingresar a `https://manychat.com` con la cuenta de Facebook/Instagram autorizada.
3. **Conectar Instagram a ManyChat:** En el asistente inicial (o en *Settings → Channels → Instagram*), autorizar los permisos de Meta para leer comentarios y enviar mensajes directos desde `@nexusguardsv`.
4. **Publicar el post en Instagram:** Subir la publicación con enfoque de venta (usando uno de los textos de la sección 3) donde se pide comentar la palabra **NEXUS**.
5. **Vincular la publicación y activar la automatización:** Seleccionar esa publicación (o todas las publicaciones) en el disparador de ManyChat y presionar **Set Live / Publicar**.
6. **Probar desde otra cuenta de Instagram:** Comentar `NEXUS` desde una cuenta secundaria y verificar que lleguen tanto la respuesta pública como el DM con los botones funcionales.

### Configuración de la automatización en ManyChat

1. Ir a **Automation (Automatización)** → **New Automation (Nueva automatización)** → comenzar desde cero (*Start from Scratch*).
2. **Configurar el disparador (Trigger):**
   - Elegir **Instagram** → **User comments on your Post or Reel** (*Comentario en publicación o Reel*).
   - Seleccionar la publicación de NEXUS POS (o *Any Post or Reel* si se usará en varias publicaciones).
   - En condición de comentario, elegir **Comment contains specific words** (*El comentario contiene palabras específicas*) y escribir: `NEXUS` (ManyChat no distingue entre mayúsculas y minúsculas, así que `nexus`, `Nexus` y `NEXUS` activan el flujo).
3. **Configurar la respuesta pública automática:**
   - Activar la opción **Public Auto-Response in Feed** (*Responder públicamente en comentarios*).
   - Agregar las **3 variantes** de respuesta pública de la sección 3 para que Instagram no las vea repetitivas.
4. **Configurar el Mensaje Directo (DM) estructurado:**
   - En el bloque de mensaje de Instagram, pegar el texto del **Mensaje directo estructurado** (sección 3).
   - Agregar **2 botones de enlace (Open Website)**:
     - Botón 1 — **Ver página**:
       `https://wesleyvasquez121.github.io/nexus-pos/pmv/?utm_source=instagram&utm_medium=manychat&utm_campaign=embudo_nov26`
     - Botón 2 — **Hablar por WhatsApp**:
       `https://wa.me/50374544579`
   - *(Opcional recomendado)* Activar una etiqueta (*Tag*), por ejemplo `clic_ver_pagina`, al hacer clic en el botón "Ver página" para diferenciar quién abrió el enlace.
5. **Configurar el mensaje de seguimiento a las 24 horas:**
   - Conectar después del DM un bloque **Smart Delay** (Espera inteligente).
   - Configurar **23 horas** (se recomienda 23 h para quedar con margen dentro de la ventana de 24 horas que impone Meta para mensajes en Instagram; en la documentación comercial se presenta como seguimiento a las 24 h).
   - *(Opcional)* Colocar una **Condition**: si el contacto aún no tiene la etiqueta `clic_ver_pagina`, enviar el **Mensaje de seguimiento a las 24 h** (sección 3) con los mismos dos botones (**Ver página** y **Hablar por WhatsApp**).
6. **Publicar:** Guardar, renombrar el flujo como `Embudo NEXUS POS - Palabra NEXUS` y activar con **Set Live**.

---

## 3. Textos listos para pegar

Todos los textos son directos, cercanos (español salvadoreño neutro) y honestos: no inventan cifras de clientes ni prometen certificaciones externas.

### Pies de publicación (3 opciones)

#### Opción 1 — Enfoque en facturación DTE y cierre de caja

```text
¿Todavía pasas horas cuadrando la caja y armando documentos a mano?

Con NEXUS POS cobras en pantalla táctil, emites Factura y Crédito Fiscal (DTE) desde el mismo mostrador y te queda el resumen de IVA listo para cerrar el mes.

Además, si se cae el internet no detienes la fila: sigues vendiendo en modo contingencia y transmites cuando vuelve la conexión.

Comenta la palabra NEXUS y te mandamos por mensaje directo el enlace a la página y a la demo interactiva para que lo veas funcionar.
```

#### Opción 2 — Enfoque en caídas de internet (modo contingencia)

```text
Se cae el internet en hora pico y la fila en caja se congela. A cualquier comercio le ha pasado.

NEXUS POS está pensado para comercios de San Miguel y el oriente de El Salvador que necesitan seguir cobrando sin depender de una conexión perfecta:
• Emite Factura, Crédito Fiscal y Notas de Crédito (DTE)
• Guarda ventas en modo contingencia cuando falla la red
• Cierre de caja, inventario y libros de IVA en un solo lugar

Comenta NEXUS abajo y te enviamos directo a tu bandeja el acceso a la página y la demo gratuita del sistema.
```

#### Opción 3 — Enfoque directo al beneficio y precio del PMV

```text
Factura, cobra y cuadra tu caja desde un solo sistema.

Diseñamos NEXUS POS para que tu equipo aprenda en minutos: botones grandes, tickets rápidos, control de inventario y facturación electrónica DTE preparada para la Normativa 2.0.

¿Quieres ver cómo funciona paso a paso antes de decidir?

Comenta la palabra NEXUS y te mandamos por mensaje directo la información del Plan Negocio y el acceso a nuestra demo interactiva.
```

### Respuesta pública automática (3 variantes para ManyChat)

1. `¡Listo! Ya te enviamos por mensaje directo el enlace a NEXUS POS y a la demo. Revisa tu bandeja.`
2. `¡Gracias por comentar! Te acabo de mandar la info y el acceso a la demo por mensaje privado.`
3. `¡Ahí va! Revisa tus mensajes directos, ya te compartimos la página y la demo de NEXUS POS.`

### Mensaje directo estructurado (ManyChat)

```text
¡Hola! Gracias por escribir NEXUS.

Con NEXUS POS puedes cobrar en mostrador, emitir Factura y Crédito Fiscal (DTE), seguir vendiendo aunque se caiga el internet (modo contingencia) y tener tu cierre de caja y libros de IVA ordenados.

Te comparto dos opciones para que lo conozcas ahora mismo:
1) Ver la página de NEXUS POS, revisar el Plan Negocio y probar el flujo completo + la demo interactiva.
2) Escribirnos directo por WhatsApp si tienes dudas sobre cómo adaptarlo a tu comercio.
```

**Botones del mensaje directo:**
- **Ver página** → `https://wesleyvasquez121.github.io/nexus-pos/pmv/?utm_source=instagram&utm_medium=manychat&utm_campaign=embudo_nov26`
- **Hablar por WhatsApp** → `https://wa.me/50374544579`

### Mensaje de seguimiento a las 24 horas

```text
¡Hola de nuevo! Solo paso a confirmar si pudiste abrir la página y probar la demo de NEXUS POS.

Si quieres ver cómo funcionaría la caja, los DTE o el modo contingencia en tu negocio, puedes entrar de nuevo a la página o escribirnos por WhatsApp y te ayudamos sin compromiso.
```

**Botones del seguimiento:**
- **Ver página** → `https://wesleyvasquez121.github.io/nexus-pos/pmv/?utm_source=instagram&utm_medium=manychat&utm_campaign=embudo_nov26`
- **Hablar por WhatsApp** → `https://wa.me/50374544579`

### Biografía nueva para Instagram (≤ 150 caracteres)

**Texto de la biografía (145 caracteres exactos, incluyendo el enlace):**

```text
Punto de venta + DTE en El Salvador. Vende sin internet y cuadra tu caja fácil. Prueba la demo: https://wesleyvasquez121.github.io/nexus-pos/pmv/
```

- **Conteo verificado:** `145` caracteres (dentro del límite de 150 caracteres de Instagram).
- **Enlace recomendado en el campo "Sitio web / Enlaces" de Instagram** (para medir visitas desde el perfil en el panel del embudo):
  `https://wesleyvasquez121.github.io/nexus-pos/pmv/?utm_source=instagram&utm_medium=bio&utm_campaign=perfil`

---

## 4. Lista de verificación contra la rúbrica del docente

| Criterio de la rúbrica | Qué evidencia lo respalda | Estado |
|---|---|---|
| **Imágenes con enfoque de venta** | Creativos del perfil `@nexusguardsv` enfocados en dolor del mostrador (DTE, contingencia, cierre de caja) y mockup visual de caja en `pmv/index.html`. | Verificar al publicar en Instagram |
| **ManyChat vinculado** | Cuenta profesional `@nexusguardsv` conectada en ManyChat (pasos de Wesley) con flujo activo y permisos de comentarios + DM. | Pendiente de conexión con sesión de Wesley |
| **Palabra pedida en una publicación** | Los 3 pies de publicación listos en este documento piden explícitamente comentar **NEXUS**; el disparador en ManyChat escucha la palabra `NEXUS`. | Textos listos; falta publicar en IG |
| **Mensaje estructurado** | DM con saludo, propuesta de valor clara, llamado a la acción y 2 botones (**Ver página** y **Hablar por WhatsApp**) + seguimiento a las 24 h. | Configurado en guía y textos listos |
| **Redirección a la página de ventas** | El botón **Ver página** redirige a `https://wesleyvasquez121.github.io/nexus-pos/pmv/?utm_source=instagram&utm_medium=manychat&utm_campaign=embudo_nov26`, conserva los UTM hasta la pasarela simulada (`pmv/pago.html`) y la demo (`demo/?src=pago`), y queda medido en `pmv/embudo.html`. | Implementado y probado en el repo |

---

## 5. Cómo medir el embudo

El módulo `pmv/nx.js` registra los eventos del recorrido directamente en el navegador (`localStorage` bajo la clave `nx_embudo_eventos`, y los parámetros UTM en `nx_utm`), **sin enviar ni guardar ningún dato personal ni de tarjeta**.

### Qué cuenta cada evento

| Etapa / Evento | Cuándo se registra | Regla de conteo |
|---|---|---|
| `visita` | Al cargar `pmv/index.html`. | 1 vez por sesión de pestaña (`sessionStorage`, clave `nx_v`). |
| `clic_contratar` | Al hacer clic en cualquier botón **Contratar** (`a[data-contratar]`) de la landing. | Cuenta cada clic hacia `pago.html`. |
| `pago_iniciado` | Al enviar el paso 3 (formulario de tarjeta) en `pmv/pago.html` con datos válidos. | Cuenta cada intento válido (aprobado o rechazado). |
| `pago_aprobado` | Al completarse la verificación 3-D Secure simulada y aprobarse la tarjeta `4242 4242 4242 4242`. | Cuenta cada contratación simulada aprobada. |
| `entrada_demo` (`origen: 'pago'`) | Al abrir `demo/?src=pago` desde el botón **"Entrar al sistema (demo)"** del comprobante. | 1 vez por sesión (`nx_demo`). **Cuenta como 5.ª etapa del embudo.** |
| `entrada_demo` (`origen: 'landing'`) | Al abrir `demo/?src=landing` desde la página de ventas sin pasar por la pasarela. | 1 vez por sesión (`nx_demo`). **Se muestra aparte como métrica secundaria.** |

### Por qué existe `pmv/embudo.html`

Como el sitio se aloja en **GitHub Pages** (hosting 100 % estático, sin servidor ni base de datos), el panel `pmv/embudo.html` permite mostrar en vivo durante la exposición:

- Los KPIs principales (visitas, pagos aprobados, conversión total y entradas a la demo desde pago).
- Las 5 etapas con barras visuales, porcentaje respecto a la etapa anterior y porcentaje respecto a las visitas.
- La tabla segmentada por UTM (`utm_source / utm_medium / utm_campaign`, agrupando el tráfico sin parámetros como `(directo)`).
- La métrica secundaria de entradas directas a la demo desde la landing.
- El botón **"Agregar datos de ejemplo (para la presentación)"**, que carga un conjunto ficticio (marcado claramente con el aviso *"Incluye datos de ejemplo"*) para explicar el tablero aunque el navegador acabe de limpiarse, más exportación a CSV y reinicio con confirmación.

---

## 6. Límites de la medición sin servidor

- **Conteo local por navegador:** Cada persona ve únicamente los eventos generados en su propio navegador/dispositivo. Si un usuario abre el enlace desde su teléfono, esos eventos no aparecen en la computadora del expositor.
- **Limpieza de datos del navegador:** Si el usuario usa modo incógnito o borra los datos del sitio, el historial local de `localStorage` desaparece.
- **Para campañas reales en producción:** Las métricas reales entre múltiples usuarios deben consultarse en **ManyChat** (comentarios disparados, envíos de DM y clics en botones), **Instagram Insights** (alcance, visitas al perfil y clics al enlace) y una herramienta de analítica con servidor (como Plausible, Umami o GA4) respetando la privacidad.
