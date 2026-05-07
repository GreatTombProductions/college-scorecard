"""
College Scorecard data preprocessor.

Reads the full DOE College Scorecard CSV (~100MB, 3306 columns)
and produces a compact JSON (~2MB) for the static site.

Source: https://collegescorecard.ed.gov/data/
Download: ed-public-download.scorecard.network/downloads/Most-Recent-Cohorts-Institution_10032025.zip

Key fields extracted:
- Institutional info (name, location, control type)
- Completion rates (4yr or <4yr depending on program type)
- Median debt and earnings
- Loan repayment rate (3yr)
- Red flag score (composite)
"""

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

INPUT_CSV = Path("raw_data/Most-Recent-Cohorts-Institution.csv")
OUTPUT_JSON = Path("data/schools.json")
OUTPUT_META = Path("data/meta.json")


def compute_red_flag_score(row: pd.Series) -> float | None:
    """
    Compute a 0-100 red flag score. Higher = worse outcomes.

    Components (each 0-25):
    1. High debt relative to earnings (debt-to-earnings ratio)
    2. Low completion rate
    3. Low loan repayment rate
    4. High Pell % (targeting vulnerable students, contextual weight)
    """
    scores = []
    weights = []

    # 1. Debt-to-earnings (0-25): higher ratio = more red flags
    if pd.notna(row.get("d2e")):
        d2e = row["d2e"]
        # Scale: 0.0 = 0 flags, 0.5+ = 25 flags
        score = min(25, (d2e / 0.5) * 25)
        scores.append(score)
        weights.append(1.0)

    # 2. Completion rate (0-25): lower = more red flags
    if pd.notna(row.get("completion")):
        comp = row["completion"]
        # Scale: 1.0 = 0 flags, 0.0 = 25 flags
        score = (1.0 - comp) * 25
        scores.append(score)
        weights.append(1.0)

    # 3. Repayment rate (0-25): lower = more red flags
    if pd.notna(row.get("repayment")):
        rpy = row["repayment"]
        # Scale: 1.0 = 0 flags, 0.0 = 25 flags
        score = (1.0 - rpy) * 25
        scores.append(score)
        weights.append(1.0)

    # 4. Pell targeting (0-25): higher Pell % = contextual flag
    # This is a contextual indicator, not a quality metric per se
    if pd.notna(row.get("pell_pct")):
        pell = row["pell_pct"]
        score = pell * 25
        scores.append(score)
        weights.append(0.5)  # Lower weight — contextual, not causal

    if not scores:
        return None

    # Weighted average, scaled to 0-100
    total = sum(s * w for s, w in zip(scores, weights))
    weight_sum = sum(weights)
    return round(total / weight_sum * (len(scores) / len(weights)), 1)


def preprocess():
    print(f"Reading {INPUT_CSV}...")
    df = pd.read_csv(INPUT_CSV, low_memory=False)
    print(f"  {len(df)} institutions, {len(df.columns)} columns")

    # Select and rename columns
    result = pd.DataFrame()
    result["id"] = df["UNITID"]
    result["name"] = df["INSTNM"]
    result["city"] = df["CITY"]
    result["state"] = df["STABBR"]
    result["zip"] = df["ZIP"].astype(str).str[:5]  # Normalize to 5-digit
    result["lat"] = pd.to_numeric(df["LATITUDE"], errors="coerce")
    result["lon"] = pd.to_numeric(df["LONGITUDE"], errors="coerce")

    # Control: 1=public, 2=private nonprofit, 3=private for-profit
    result["control"] = df["CONTROL"]
    result["control_label"] = df["CONTROL"].map({
        1: "Public",
        2: "Private Nonprofit",
        3: "For-Profit"
    })

    # Predominant degree: 0=not classified, 1=cert, 2=assoc, 3=bach, 4=grad
    result["pred_deg"] = df["PREDDEG"]
    result["pred_deg_label"] = df["PREDDEG"].map({
        0: "Not Classified",
        1: "Certificate",
        2: "Associate",
        3: "Bachelor's",
        4: "Graduate"
    })

    # Completion rate: use 4yr if available, fall back to <4yr
    result["completion"] = pd.to_numeric(df["C150_4_POOLED"], errors="coerce")
    mask_missing = result["completion"].isna()
    result.loc[mask_missing, "completion"] = pd.to_numeric(
        df.loc[mask_missing, "C150_L4_POOLED"], errors="coerce"
    )
    # Track which completion rate we're using
    result["completion_type"] = "4yr"
    result.loc[mask_missing & result["completion"].notna(), "completion_type"] = "<4yr"
    result.loc[result["completion"].isna(), "completion_type"] = None

    # Debt
    result["median_debt"] = pd.to_numeric(df["DEBT_MDN"], errors="coerce")

    # Earnings
    result["earnings_6yr"] = pd.to_numeric(df["MD_EARN_WNE_P6"], errors="coerce")
    result["earnings_10yr"] = pd.to_numeric(df["MD_EARN_WNE_P10"], errors="coerce")

    # Repayment rate (3yr)
    result["repayment"] = pd.to_numeric(df["RPY_3YR_RT"], errors="coerce")

    # Pell Grant %
    result["pell_pct"] = pd.to_numeric(df["PCTPELL"], errors="coerce")

    # Enrollment
    result["enrollment"] = pd.to_numeric(df["UGDS"], errors="coerce")

    # Tuition
    result["tuition_in"] = pd.to_numeric(df["TUITIONFEE_IN"], errors="coerce")
    result["tuition_out"] = pd.to_numeric(df["TUITIONFEE_OUT"], errors="coerce")

    # Admission rate
    result["adm_rate"] = pd.to_numeric(df["ADM_RATE"], errors="coerce")

    # Debt-to-earnings ratio
    result["d2e"] = result["median_debt"] / result["earnings_6yr"]

    # Red flag score
    result["red_flag"] = result.apply(compute_red_flag_score, axis=1)

    # Filter: must have at least name and location
    result = result[result["name"].notna() & result["state"].notna()].copy()

    # Stats
    has_core = result[
        result["completion"].notna() &
        result["median_debt"].notna() &
        result["earnings_6yr"].notna()
    ]
    print(f"\n  Institutions with core metrics: {len(has_core)}")
    for ctrl in [1, 2, 3]:
        name = {1: "Public", 2: "Private NP", 3: "For-Profit"}[ctrl]
        n = (has_core["control"] == ctrl).sum()
        print(f"    {name}: {n}")

    # Round numeric columns for JSON size
    for col in ["completion", "median_debt", "earnings_6yr", "earnings_10yr",
                 "repayment", "pell_pct", "d2e", "adm_rate"]:
        if col in result.columns:
            result[col] = result[col].round(4)
    result["lat"] = result["lat"].round(4)
    result["lon"] = result["lon"].round(4)
    result["red_flag"] = result["red_flag"].round(1)

    # Convert to JSON-friendly format
    # Replace NaN with None for JSON
    records = result.where(result.notna(), None).to_dict(orient="records")

    # Clean up None values in records to reduce JSON size
    clean_records = []
    for r in records:
        clean = {k: v for k, v in r.items() if v is not None}
        # Keep id and name always
        if "id" not in clean or "name" not in clean:
            continue
        clean_records.append(clean)

    # Generate metadata
    meta = {
        "total_institutions": len(clean_records),
        "by_control": {
            "public": sum(1 for r in clean_records if r.get("control") == 1),
            "private_nonprofit": sum(1 for r in clean_records if r.get("control") == 2),
            "for_profit": sum(1 for r in clean_records if r.get("control") == 3),
        },
        "with_completion": sum(1 for r in clean_records if "completion" in r),
        "with_debt": sum(1 for r in clean_records if "median_debt" in r),
        "with_earnings": sum(1 for r in clean_records if "earnings_6yr" in r),
        "with_repayment": sum(1 for r in clean_records if "repayment" in r),
        "with_red_flag": sum(1 for r in clean_records if "red_flag" in r),
        "source": "DOE College Scorecard, Most Recent Cohorts (October 2025)",
        "source_url": "https://collegescorecard.ed.gov/data/",
        "data_freshness": "Most recent cohort data as of October 2025",
        "notes": [
            "Completion rates use 150% normal time (C150_4_POOLED for 4yr, C150_L4_POOLED for <4yr)",
            "Earnings are median 6 years after entry (MD_EARN_WNE_P6)",
            "Repayment rate is 3-year loan repayment (RPY_3YR_RT)",
            "Red flag score 0-100: higher = worse outcomes (debt/earnings, completion, repayment, Pell targeting)",
        ],
    }

    # Save
    OUTPUT_JSON.parent.mkdir(parents=True, exist_ok=True)

    with open(OUTPUT_JSON, "w") as f:
        json.dump(clean_records, f, separators=(",", ":"))

    with open(OUTPUT_META, "w") as f:
        json.dump(meta, f, indent=2)

    size_mb = OUTPUT_JSON.stat().st_size / 1e6
    print(f"\n  Output: {OUTPUT_JSON} ({size_mb:.1f} MB)")
    print(f"  Meta: {OUTPUT_META}")
    print(f"  Records: {len(clean_records)}")

    return clean_records, meta


if __name__ == "__main__":
    preprocess()
