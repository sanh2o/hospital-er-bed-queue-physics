#!/usr/bin/env python3
"""Domain QA invariants for hospital-er-bed-queue-physics."""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = json.loads((ROOT / "web" / "data" / "hospitals.json").read_text(encoding="utf-8"))

assert DATA["meta"]["total_hospitals"] >= 1800
assert len(DATA["archetypes"]) == 5
assert len(DATA["provinces"]) >= 10
assert sum(p["hospitals"] for p in DATA["provinces"]) == DATA["meta"]["total_hospitals"]

for p in (ROOT / "web").glob("*.html"):
    assert "\\$" not in p.read_text(encoding="utf-8"), f"Escaped dollar in {p.name}"

print(f"OK: {DATA['meta']['total_hospitals']} ODHF hospitals and {len(DATA['archetypes'])} archetypes verified")
