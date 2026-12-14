from collections import defaultdict
from datetime import timedelta
from typing import Any, Dict, List
import numpy as np
from sqlalchemy.orm import Session

from ..models import RecurringPayment, Transaction


def detect_recurring_payments(db: Session, user_id: int, persist: bool = True) -> List[Dict[str, Any]]:
    """
    Detects recurring outflows and regular income transfers using:
    1. Named merchant grouping (e.g., AirtelPrepaid, Swiggy)
    2. Amount-cluster grouping for generic descriptions (e.g., monthly ₹6,000 / ₹6,500 Personal transfer)
    Conservatively labels patterns without assuming arbitrary transfers are EMIs.
    """
    txs = (
        db.query(Transaction)
        .filter(Transaction.user_id == user_id)
        .order_by(Transaction.tx_date.asc())
        .all()
    )
    if not txs:
        return []

    groups: Dict[str, List[Transaction]] = defaultdict(list)
    for tx in txs:
        norm = tx.normalized_description
        if norm != "personal transfer":
            key = f"merchant|{tx.direction}|{norm}"
            groups[key].append(tx)
        else:
            # Bucket generic personal transfers by rounded amount tier (>= ₹300) to avoid false noise on ₹20 transfers
            if tx.amount_inr >= 300:
                bucket = int(round(tx.amount_inr / 250.0) * 250)
                key = f"amount_cluster|{tx.direction}|₹{bucket}"
                groups[key].append(tx)

    detected: List[Dict[str, Any]] = []
    for key, items in groups.items():
        if len(items) < 3:
            continue

        # Collapse multiple transactions on the same day before interval analysis
        unique_dates = sorted({t.tx_date for t in items})
        if len(unique_dates) < 3:
            continue

        intervals = [(unique_dates[i] - unique_dates[i - 1]).days for i in range(1, len(unique_dates))]
        avg_interval = float(np.mean(intervals))
        std_interval = float(np.std(intervals))
        amounts = [t.amount_inr for t in items]
        avg_amt = float(np.mean(amounts))
        amt_cv = float(np.std(amounts) / avg_amt) if avg_amt > 0 else 1.0

        # Filter out irregular/ad-hoc food orders that happen randomly every few days unless truly periodic
        if avg_interval < 4:
            continue

        if 24 <= avg_interval <= 37:
            freq = "Monthly"
        elif 12 <= avg_interval <= 17:
            freq = "Bi-weekly"
        elif 5 <= avg_interval <= 9:
            freq = "Weekly"
        elif 75 <= avg_interval <= 105:
            freq = "Quarterly"
        else:
            freq = f"~Every {int(round(avg_interval))} days"

        interval_regularity = max(0.0, 1.0 - (std_interval / max(avg_interval, 1.0)))
        amount_regularity = max(0.0, 1.0 - min(amt_cv, 1.0))
        sample_factor = min(1.0, len(unique_dates) / 6.0)
        confidence = round(0.45 * interval_regularity + 0.35 * amount_regularity + 0.20 * sample_factor, 2)

        if confidence < 0.42:
            continue

        sample_tx = items[-1]
        direction = sample_tx.direction
        desc = sample_tx.merchant or sample_tx.description
        if key.startswith("amount_cluster|"):
            label_desc = f"{desc} (~₹{int(round(avg_amt)):,})"
        else:
            label_desc = desc

        # Conservative classification
        low = desc.lower()
        if direction == "income":
            classification_label = "Regular incoming transfer"
        elif any(k in low for k in ("emi", "loan", "installment", "bajaj", "hdfc loan")):
            classification_label = "EMI-like payment"
        elif any(k in low for k in ("netflix", "spotify", "prime", "hotstar", "youtube")):
            classification_label = "Subscription"
        elif any(k in low for k in ("airtel", "jio", "electricity", "broadband", "wifi", "bill")):
            classification_label = "Monthly bill" if freq == "Monthly" else "Possible recurring payment"
        else:
            classification_label = "Possible recurring payment"

        last_date = unique_dates[-1]
        next_expected = last_date + timedelta(days=int(round(avg_interval)))

        detected.append(
            {
                "merchant_or_description": label_desc,
                "direction": direction,
                "classification_label": classification_label,
                "estimated_amount": round(avg_amt, 2),
                "frequency": freq,
                "avg_interval_days": round(avg_interval, 1),
                "occurrence_count": len(items),
                "last_observed_date": last_date.isoformat(),
                "next_expected_date": next_expected.isoformat(),
                "confidence": confidence,
            }
        )

    detected.sort(key=lambda x: (x["confidence"], x["estimated_amount"]), reverse=True)

    if persist:
        db.query(RecurringPayment).filter(RecurringPayment.user_id == user_id).delete()
        for item in detected:
            db.add(
                RecurringPayment(
                    user_id=user_id,
                    merchant_or_description=item["merchant_or_description"],
                    classification_label=item["classification_label"],
                    estimated_amount=item["estimated_amount"],
                    frequency=item["frequency"],
                    avg_interval_days=item["avg_interval_days"],
                    occurrence_count=item["occurrence_count"],
                    last_observed_date=date_from_iso(item["last_observed_date"]),
                    next_expected_date=date_from_iso(item["next_expected_date"]),
                    confidence=item["confidence"],
                )
            )
        db.commit()

    return detected


def date_from_iso(iso_str: str):
    from datetime import date
    return date.fromisoformat(iso_str)
