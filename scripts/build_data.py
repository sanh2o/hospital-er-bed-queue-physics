#!/usr/bin/env python3
"""Build offline Canadian hospital facility counts & specialist wait benchmarks."""
from __future__ import annotations

import csv
import json
import os
from collections import Counter, defaultdict
from pathlib import Path

STUDY_DIR = Path(__file__).resolve().parents[1]
ODHF_PATH = Path(
    os.environ.get(
        "ODHF_CSV_PATH",
        str(Path.home() / "canadadata" / "raw" / "lode" / "odhf_bdoes_v1.csv"),
    )
)
WAITS_PATH = Path(
    os.environ.get(
        "SPECIALIST_WAITS_PATH",
        str(Path.home() / "canadadata" / "derived" / "20_healthcare_access" / "specialist_waits_2024.json"),
    )
)

PROV_NAMES = {
    "on": "Ontario",
    "qc": "Quebec",
    "bc": "British Columbia",
    "ab": "Alberta",
    "sk": "Saskatchewan",
    "mb": "Manitoba",
    "ns": "Nova Scotia",
    "nb": "New Brunswick",
    "nl": "Newfoundland & Labrador",
    "pe": "Prince Edward Island",
    "nt": "Northwest Territories",
    "nu": "Nunavut",
    "yt": "Yukon",
}

ARCHETYPES = [
    {
        "id": "urban-tertiary",
        "name": "Urban Tertiary Trauma Centre",
        "region": "Major Metro (Toronto / Vancouver / Montreal)",
        "total_beds": 620,
        "daily_admissions": 98.0,
        "mean_los_days": 5.4,
        "alc_share": 0.14,
        "nurse_factor": 0.96,
        "ca_sq": 1.05,
        "cs_sq": 1.15,
        "surge_pct": 0.0,
        "note": "High acuity, complex discharges, chronic Alternate Level of Care (ALC) pressure from long-term care bottlenecks.",
    },
    {
        "id": "suburban-community",
        "name": "Suburban Community Hospital",
        "region": "Fast-growing ring suburb (Surrey / Brampton / Laval)",
        "total_beds": 280,
        "daily_admissions": 52.0,
        "mean_los_days": 4.2,
        "alc_share": 0.17,
        "nurse_factor": 0.94,
        "ca_sq": 1.00,
        "cs_sq": 1.05,
        "surge_pct": 0.0,
        "note": "Rapid population growth outpaces bed construction; acute sensitivity to winter respiratory surges.",
    },
    {
        "id": "rural-critical",
        "name": "Rural Critical-Access Hospital",
        "region": "Northern / Interior / Atlantic town",
        "total_beds": 28,
        "daily_admissions": 5.2,
        "mean_los_days": 3.8,
        "alc_share": 0.18,
        "nurse_factor": 0.92,
        "ca_sq": 1.10,
        "cs_sq": 1.10,
        "surge_pct": 0.0,
        "note": "Small server pool (c ≈ 21 effective beds) suffers extreme queuing volatility even below 80% occupancy.",
    },
    {
        "id": "pediatric-regional",
        "name": "Pediatric Regional Hospital",
        "region": "Provincial children's centre",
        "total_beds": 185,
        "daily_admissions": 37.0,
        "mean_los_days": 3.6,
        "alc_share": 0.04,
        "nurse_factor": 0.98,
        "ca_sq": 1.25,
        "cs_sq": 1.10,
        "surge_pct": 0.15,
        "note": "Minimal ALC blocking, but sharp autumn RSV/influenza waves create bursty arrivals (c_a² = 1.25).",
    },
    {
        "id": "district-general",
        "name": "District General Hospital",
        "region": "High-volume regional public hospital (global baseline)",
        "total_beds": 350,
        "daily_admissions": 74.0,
        "mean_los_days": 3.9,
        "alc_share": 0.08,
        "nurse_factor": 0.95,
        "ca_sq": 1.15,
        "cs_sq": 1.20,
        "surge_pct": 0.0,
        "note": "Faster turnover than Canadian acute care, but high baseline occupancy leaves virtually zero surge buffer.",
    },
]


def main() -> int:
    # 1. Read ODHF CSV with latin-1 encoding
    hosp_by_prov = Counter()
    ltc_by_prov = Counter()
    amb_by_prov = Counter()
    total_rows = 0
    with ODHF_PATH.open(encoding="latin-1", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            total_rows += 1
            prov = (row.get("province") or "").strip().lower()
            ftype = (row.get("odhf_facility_type") or "").strip().lower()
            if not prov:
                continue
            if ftype == "hospitals":
                hosp_by_prov[prov] += 1
            elif "nursing" in ftype or "residential" in ftype:
                ltc_by_prov[prov] += 1
            elif "ambulatory" in ftype:
                amb_by_prov[prov] += 1

    provinces = []
    for code, name in sorted(PROV_NAMES.items(), key=lambda kv: -hosp_by_prov[kv[0]]):
        h = hosp_by_prov[code]
        ltc = ltc_by_prov[code]
        amb = amb_by_prov[code]
        if h == 0 and ltc == 0:
            continue
        provinces.append({
            "code": code.upper(),
            "name": name,
            "hospitals": h,
            "nursing_residential": ltc,
            "ambulatory": amb,
            "ltc_to_hospital_ratio": round(ltc / max(1, h), 2),
        })

    # 2. Extract specialist wait benchmarks from StatCan derived JSON
    waits_raw = json.loads(WAITS_PATH.read_text(encoding="utf-8"))
    obs = waits_raw.get("observations", [])
    wait_summary = defaultdict(list)
    for o in obs:
        geo = o.get("geography")
        metric = o.get("metric")
        val = o.get("value")
        if val is None or geo not in ("CA_EX_TERRITORIES", "ON", "QC", "BC", "AB", "MB", "SK", "NS", "NB", "NL", "PE"):
            continue
        if metric in (
            "survey_initial_consult_wait_under_3m_share",
            "survey_initial_consult_wait_3_to_6m_share",
            "survey_initial_consult_wait_6mplus_share",
            "survey_initial_consult_wait_dissatisfied_share",
        ):
            wait_summary[(geo, metric)].append(float(val))

    wait_benchmarks = []
    for geo in ("CA_EX_TERRITORIES", "BC", "AB", "SK", "MB", "ON", "QC", "NB", "NS", "PE", "NL"):
        u3 = wait_summary.get((geo, "survey_initial_consult_wait_under_3m_share"), [])
        b36 = wait_summary.get((geo, "survey_initial_consult_wait_3_to_6m_share"), [])
        p6 = wait_summary.get((geo, "survey_initial_consult_wait_6mplus_share"), [])
        dis = wait_summary.get((geo, "survey_initial_consult_wait_dissatisfied_share"), [])
        if not u3:
            continue
        wait_benchmarks.append({
            "code": "CA" if geo == "CA_EX_TERRITORIES" else geo,
            "name": "Canada (excl. territories)" if geo == "CA_EX_TERRITORIES" else PROV_NAMES.get(geo.lower(), geo),
            "under_3m_pct": round(sum(u3) / len(u3), 1),
            "wait_3_to_6m_pct": round(sum(b36) / len(b36), 1) if b36 else None,
            "wait_6m_plus_pct": round(sum(p6) / len(p6), 1) if p6 else None,
            "dissatisfied_pct": round(sum(dis) / len(dis), 1) if dis else None,
            "n_segments": len(u3),
        })

    tot_hosp = sum(hosp_by_prov.values())
    tot_ltc = sum(ltc_by_prov.values())
    tot_amb = sum(amb_by_prov.values())
    assert tot_hosp >= 1000, f"Unexpectedly few hospitals: {tot_hosp}"

    payload = {
        "meta": {
            "source_facilities": "Statistics Canada ODHF / BDOES v1 (Open Database of Healthcare Facilities)",
            "source_waits": "StatCan Table 13-10-0961 (2024 Specialist Consult Wait Shares)",
            "odhf_total_rows": total_rows,
            "total_hospitals": tot_hosp,
            "total_nursing_residential": tot_ltc,
            "total_ambulatory": tot_amb,
            "wait_observations_n": len(obs),
        },
        "provinces": provinces,
        "wait_benchmarks": wait_benchmarks,
        "archetypes": ARCHETYPES,
    }

    out_path = STUDY_DIR / "web" / "data" / "hospitals.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(
        f"Wrote {len(provinces)} provinces ({tot_hosp} hospitals, {tot_ltc} LTC/nursing, {tot_amb} ambulatory), "
        f"{len(wait_benchmarks)} wait rows, {len(ARCHETYPES)} archetypes -> {out_path}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
