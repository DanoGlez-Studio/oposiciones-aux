"""Extrae las preguntas de un repertorio oficial en PDF.

Uso:
    pdftotext -layout repertorio.pdf repertorio.txt
    python3 tools/parse_pdf.py repertorio.txt preguntas.json

Genera una lista [{id, text, options, answer}] que después se completa con
"topic" y "explanation" para formar un banco en src/data/banks/.
"""
import json
import re
import sys

NOISE = (
    "En la dirección https://sede", "puede ser comprobada", "documento electrónico siguiente",
    "Listado de preguntas definitivo", "Convocatoria:", "Categoría:", "Nº de preguntas de reserva",
    "Este documento ha sido firmado", "El presente documento ha sido descargado",
)
QUESTION = re.compile(r"^(\d+)\.\s+(.*)$")
OPTION = re.compile(r"^([A-D])\)\s+(.*)$")
ANSWER = re.compile(r"^Respuesta Correcta:\s*([A-D])")


def is_noise(line):
    return (
        not line
        or any(n in line for n in NOISE)
        or re.fullmatch(r"Página \d+ de \d+", line)
        or re.fullmatch(r"[0-9A-Za-z]{30,}", line)
    )


def parse(lines):
    questions, current, field, expected = [], None, None, 1
    for raw in lines:
        line = raw.strip()
        if is_noise(line):
            continue
        if (m := QUESTION.match(line)) and int(m.group(1)) == expected:
            current = {"id": expected, "text": m.group(2), "options": {}, "answer": None}
            questions.append(current)
            field, expected = "text", expected + 1
        elif current and (m := OPTION.match(line)):
            field = m.group(1)
            current["options"][field] = m.group(2)
        elif current and (m := ANSWER.match(line)):
            current["answer"], field = m.group(1), None
        elif current and field == "text":
            current["text"] += " " + line
        elif current and field:
            current["options"][field] += " " + line

    clean = lambda s: re.sub(r"\s+", " ", s).strip()
    out = []
    for q in questions:
        letters = sorted(q["options"])
        if not q["answer"] or letters != ["A", "B", "C", "D"]:
            raise ValueError(f"Pregunta {q['id']} incompleta")
        out.append({
            "id": q["id"],
            "text": clean(q["text"]),
            "options": [clean(q["options"][k]) for k in letters],
            "answer": letters.index(q["answer"]),
        })
    return out


if __name__ == "__main__":
    source, target = sys.argv[1], sys.argv[2]
    with open(source, encoding="utf-8") as fh:
        result = parse(fh.read().split("\n"))
    with open(target, "w", encoding="utf-8") as fh:
        json.dump(result, fh, ensure_ascii=False, indent=2)
    print(f"{len(result)} preguntas")
