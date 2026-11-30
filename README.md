# Tests de oposiciones

Aplicación web para preparar oposiciones con tests tipo autoescuela. Incluye el banco
completo del **Auxiliar Administrativo del Servicio Canario de la Salud** (300 preguntas del
repertorio definitivo, estabilización 2022) con una explicación para cada respuesta.

## Modos de estudio

| Modo | Qué hace |
| --- | --- |
| **Aprender** | Sesiones cortas que mezclan preguntas nuevas (en orden de temario) con falladas y repasos. Usa repetición espaciada (cajas de Leitner): lo que aciertas vuelve cada vez más tarde y lo que fallas vuelve en la misma sesión, junto con su explicación. |
| **Test** | Simulacro de examen: número de preguntas y temas configurables, corrección al final y nota con o sin penalización de −1/3. |
| **Falladas** | Solo las preguntas falladas. Salen de la lista al acertarlas dos veces seguidas. |
| **Preguntas** | Buscador del banco completo con respuesta y explicación. |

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
  styles/
tools/
  parse_pdf.py         extrae preguntas de un repertorio oficial en PDF
  validate-banks.mjs   validación que se ejecuta antes de cada build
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

3. Ejecuta `npm run validate`. Para publicar ese banco, define `VITE_BANK=<id>` en el
   entorno de compilación; sin esa variable se usa el primer banco que encuentre.

Los parámetros de aprendizaje (intervalos de repaso, aciertos para salir de falladas,
penalización…) están en `src/core/config.js`.

## Despliegue

Vercel compila el proyecto con Vite (`vercel.json`) y sirve la carpeta `dist/`.
