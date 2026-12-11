# Tests de oposiciones

Aplicación web para preparar oposiciones con tests tipo autoescuela. Incluye el banco
completo del **Auxiliar Administrativo del Servicio Canario de la Salud** (300 preguntas del
repertorio definitivo, estabilización 2022) con una explicación para cada respuesta.

## Modos de estudio

| Modo | Qué hace |
| --- | --- |
| **Aprender** | Sesiones cortas que mezclan preguntas nuevas (en orden de temario) con falladas y repasos. Usa repetición espaciada (cajas de Leitner): lo que aciertas vuelve cada vez más tarde y lo que fallas vuelve en la misma sesión, junto con su explicación. |
| **Test** | Simulacro de examen con corrección al final y nota con o sin penalización de −1/3. Tres modos: **Normal** (N preguntas al azar, sin repetir dentro del test), **Completo** (todas las preguntas de los temas elegidos) y **Sin repetir** (varios tests que recorren todo el banco sin repetir preguntas: con tests de 50, las 300 en 6 tests). |
| **Falladas** | Solo las preguntas falladas. Salen de la lista al acertarlas dos veces seguidas. |
| **Preguntas** | Buscador del banco completo con respuesta y explicación. |
| **Leyes** | Todas las normas que citan las preguntas, con el texto de cada artículo que se pregunta, sus preguntas y un botón para practicarlas. |

En **Aprender** y **Falladas**, al responder una pregunta de ley aparece el artículo que la
respalda («Lee la ley»), con el apartado citado marcado, la frase de la respuesta resaltada y
una lista «Ojo a las palabras» que señala qué palabra cambia cada opción respecto a la ley.

El progreso se guarda en el navegador (`localStorage`) y se puede exportar e importar como JSON.

## Desarrollo

```bash
npm install
npm run dev        # servidor local
npm run validate   # comprueba la integridad de los bancos
npm run build      # genera dist/
```

## Estructura

```
src/
  core/        lógica sin DOM: banco, progreso, planificador y sesiones
  ui/          plantillas HTML, componentes y atajos de teclado
  views/       pantallas (inicio, aprender, test, falladas, preguntas)
  data/banks/  bancos de preguntas en JSON
  data/laws/   texto oficial de las normas citadas (generado con npm run laws)
  styles/
tools/
  parse_pdf.py         extrae preguntas de un repertorio oficial en PDF
  validate-banks.mjs   validación que se ejecuta antes de cada build
  laws.catalog.mjs     normas que pueden citar las preguntas (BOE / BOC)
  fetch-laws.mjs       descarga su texto: npm run laws
```

## Añadir otra oposición

1. Convierte el PDF del repertorio: `pdftotext -layout repertorio.pdf r.txt` y después
   `python3 tools/parse_pdf.py r.txt preguntas.json`.
2. Crea `src/data/banks/<id>.json` con este formato:

   ```json
   {
     "id": "mi-oposicion",
     "title": "Nombre visible",
     "subtitle": "Convocatoria",
     "topics": [{ "id": "tema-1", "name": "Tema 1" }],
     "questions": [
       { "id": 1, "topic": "tema-1", "text": "…", "options": ["…", "…"], "answer": 0, "explanation": "…" }
     ]
   }
   ```

3. Para enlazar una pregunta con su ley, añade `"refs": [{ "law": "ley-39-2015", "art": "21", "apt": "2" }]`
   (`apt`, el apartado, es opcional; sin `art` se busca el artículo en el que aparece la respuesta).
   La norma tiene que estar en `tools/laws.catalog.mjs`. Después ejecuta `npm run laws`.
4. Ejecuta `npm run validate`. Para publicar ese banco, define `VITE_BANK=<id>` en el
   entorno de compilación; sin esa variable se usa el primer banco que encuentre.

## Texto de las leyes

`npm run laws` descarga de la API de datos abiertos del BOE el texto consolidado de cada
artículo citado, en la versión vigente en la fecha del repertorio (`lawsDate` del banco), y
guarda también la redacción actual si cambió después. Las normas canarias se toman del texto
publicado en el BOC. El resultado queda en `src/data/laws/` y se sube al repositorio: la
compilación no necesita red.

Los parámetros de aprendizaje (intervalos de repaso, aciertos para salir de falladas,
penalización…) están en `src/core/config.js`.

## Despliegue

Vercel compila el proyecto con Vite (`vercel.json`) y sirve la carpeta `dist/`.
