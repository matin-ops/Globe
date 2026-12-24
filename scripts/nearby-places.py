"""Schreibt Titel, Koordinaten, Länge und ersten Satz aller englischen Wikivoyage-Seiten als JSON, Vorarbeit für update-nearby.mjs.

Quelle: https://huggingface.co/datasets/yuiseki/wikivoyage-geotagged (CC BY-SA 4.0), Datei 20260901.en/train-00000-of-00001.parquet
Aufruf: pip install pyarrow && python3 scripts/nearby-places.py wikivoyage.parquet orte.json
"""
import json
import re
import sys

import pyarrow.parquet as parquet

rows = parquet.read_table(sys.argv[1], columns=["title", "lat", "lon", "text"]).to_pylist()
places = {}
for r in rows:
    title, text = r["title"], r["text"]
    # Seiten mit Abschnitt „Regions“ oder „Islands“ beschreiben Länder und große Gebiete, Titel mit „/“ sind Stadtteile
    if "/" in title or re.search(r"^(Regions|Islands)$", text, re.M):
        continue
    # Erster Satz der Seite, daneben die Länge als Maß dafür, wie viel es dort zu sehen gibt
    name = re.escape(re.sub(r" \(.*", "", title))
    intro = next((line for line in text.split("\n")[:12] if re.search(rf"^(The )?{name}\b.*?\b(is|are|was)\b", line)), "")
    guide = bool(re.search(r"^Get in$", text, re.M) and re.search(r"^(See|Do)$", text, re.M))
    places[title] = [round(r["lon"], 3), round(r["lat"], 3), len(text) if guide else 0, intro[:500]]
with open(sys.argv[2], "w", encoding="utf-8") as out:
    json.dump(places, out, ensure_ascii=False)
print(len(places), "Orte")
