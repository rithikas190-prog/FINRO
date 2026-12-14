from collections import defaultdict
from datetime import date, timedelta
from typing import Any, Dict, List, Optional
import numpy as np
import pandas as pd
from sqlalchemy.orm import Session

from ..models import Transaction, UserProfile
from .ml_models import build_daily_series, detect_anomalies, generate_cash_flow_forecast
from .recurring import detect_recurring_payments


def _query_transactions(
    db: Session,
    user_id: int,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> List[Transaction]:
    q = db.query(Transaction).filter(Transaction.user_id == user_id)
    if start_date:
        q = q.filter(Transaction.tx_date >= start_date)
    if end_date:
        q = q.filter(Transaction.tx_date <= end_date)
    return q.order_by(Transaction.tx_date.asc(), Transaction.id.asc()).all()


def compute_overview(
    db: Session,
    user_id: int,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> Dict[str, Any]:
    txs = _query_transactions(db, user_id, start_date, end_date)
    profile = db.query(UserProfile).filter(UserProfile.user_id == user_id).first()
    currency = profile.currency if profile else "INR"

    if not txs:
        return {
            "has_data": False,
            "currency": currency,
            "total_income": 0.0,
            "total_expenses": 0.0,
            "net_cash_flow": 0.0,
            "transaction_balance_estimate": 0.0,
            "balance_label": "Transaction-derived net flow (not a verified bank balance)",
            "average_daily_spending": 0.0,
            "monthly_savings_estimate": 0.0,
            "recurring_payment_estimate": 0.0,
            "transaction_count": 0,
            "date_range": {"start": None, "end": None, "days_covered": 0},
            "data_coverage_warnings": [
                "No transactions imported yet. Upload a CSV statement or add transactions to activate analytics."
            ],
        }

    total_income = round(sum(t.amount_inr for t in txs if t.direction == "income"), 2)
    total_expenses = round(sum(t.amount_inr for t in txs if t.direction == "expense"), 2)
    net_cash_flow = round(total_income - total_expenses, 2)

    min_d = txs[0].tx_date
    max_d = txs[-1].tx_date
    days_covered = max(1, (max_d - min_d).days + 1)
    months_covered = max(days_covered / 30.0, 1.0)

    opening = float(profile.declared_opening_balance) if (profile and profile.declared_opening_balance is not None) else None
    if opening is not None:
        tx_balance_est = round(opening + net_cash_flow, 2)
        balance_label = "Estimated balance (User opening balance + transaction net flow; unverified by bank)"
    else:
        tx_balance_est = net_cash_flow
        balance_label = "Transaction-derived net flow estimate (not a verified bank balance)"

    avg_daily_spending = round(total_expenses / days_covered, 2)
    monthly_savings_est = round(net_cash_flow / months_covered, 2)

    recurring = detect_recurring_payments(db, user_id, persist=False)
    recurring_monthly_outflow = 0.0
    for r in recurring:
        if r["direction"] == "expense":
            factor = 30.0 / max(r["avg_interval_days"], 1.0)
            recurring_monthly_outflow += r["estimated_amount"] * factor
    recurring_monthly_outflow = round(recurring_monthly_outflow, 2)

    generic_count = sum(1 for t in txs if t.normalized_description == "personal transfer")
    generic_pct = round((generic_count / len(txs)) * 100.0, 1)

    warnings = [
        "UPI/Google Pay statement data may omit cash expenses, card transactions, and true opening/closing bank balances.",
    ]
    if generic_pct > 50:
        warnings.append(
            f"{generic_pct}% of records have generic 'Personal transfer' descriptions; category breakdown reflects best-effort classification until relabeled."
        )

    return {
        "has_data": True,
        "currency": currency,
        "total_income": total_income,
        "total_expenses": total_expenses,
        "net_cash_flow": net_cash_flow,
        "transaction_balance_estimate": tx_balance_est,
        "balance_label": balance_label,
        "declared_opening_balance": opening,
        "average_daily_spending": avg_daily_spending,
        "monthly_savings_estimate": monthly_savings_est,
        "recurring_payment_estimate": recurring_monthly_outflow,
        "transaction_count": len(txs),
        "income_count": sum(1 for t in txs if t.direction == "income"),
        "expense_count": sum(1 for t in txs if t.direction == "expense"),
        "generic_description_pct": generic_pct,
        "date_range": {
            "start": min_d.isoformat(),
            "end": max_d.isoformat(),
            "days_covered": days_covered,
        },
        "data_coverage_warnings": warnings,
    }


def compute_charts(
    db: Session,
    user_id: int,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> Dict[str, Any]:
    txs = _query_transactions(db, user_id, start_date, end_date)
    if not txs:
        return {
            "income_vs_expense_monthly": [],
            "category_breakdown": [],
            "daily_spending": [],
            "weekday_pattern": [],
            "recurring_trend": [],
            "trajectory": [],
        }

    # Monthly aggregation
    monthly: Dict[str, Dict[str, float]] = defaultdict(lambda: {"income": 0.0, "expense": 0.0, "tx_count": 0})
    cat_totals: Dict[str, float] = defaultdict(float)
    weekday_totals: Dict[int, List[float]] = defaultdict(list)

    for t in txs:
        ym = t.tx_date.strftime("%Y-%m")
        monthly[ym][t.direction] += t.amount_inr
        monthly[ym]["tx_count"] += 1
        if t.direction == "expense":
            cat_totals[t.category] += t.amount_inr
            weekday_totals[t.tx_date.weekday()].append(t.amount_inr)

    income_vs_expense_monthly = []
    running_cum = 0.0
    for ym in sorted(monthly.keys()):
        inc = round(monthly[ym]["income"], 2)
        exp = round(monthly[ym]["expense"], 2)
        net = round(inc - exp, 2)
        running_cum = round(running_cum + net, 2)
        income_vs_expense_monthly.append(
            {
                "month": ym,
                "income": inc,
                "expense": exp,
                "net_cash_flow": net,
                "cumulative_net": running_cum,
                "tx_count": int(monthly[ym]["tx_count"]),
            }
        )

    total_exp = sum(cat_totals.values()) or 1.0
    category_breakdown = [
        {
            "category": cat,
            "amount": round(amt, 2),
            "percentage": round((amt / total_exp) * 100.0, 1),
        }
        for cat, amt in sorted(cat_totals.items(), key=lambda x: x[1], reverse=True)
    ]

    daily_df = build_daily_series(txs)
    daily_spending = [
        {
            "date": row["date"].strftime("%Y-%m-%d"),
            "income": round(float(row["income"]), 2),
            "expense": round(float(row["expense"]), 2),
            "net": round(float(row["net"]), 2),
        }
        for _, row in daily_df.iterrows()
    ]

    day_names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    weekday_pattern = []
    for idx, name in enumerate(day_names):
        vals = weekday_totals.get(idx, [])
        weekday_pattern.append(
            {
                "day": name,
                "total_spent": round(sum(vals), 2),
                "avg_transaction": round(float(np.mean(vals)), 2) if vals else 0.0,
                "count": len(vals),
            }
        )

    # Recurring payment monthly spend vs total
    recurring = detect_recurring_payments(db, user_id, persist=False)
    recurring_names = {r["merchant_or_description"].split(" (")[0].lower() for r in recurring if r["direction"] == "expense"}
    recurring_monthly: Dict[str, float] = defaultdict(float)
    for t in txs:
        if t.direction == "expense":
            m_low = (t.merchant or t.description).lower()
            if any(rn in m_low for rn in recurring_names if rn != "personal transfer"):
                recurring_monthly[t.tx_date.strftime("%Y-%m")] += t.amount_inr
    recurring_trend = [
        {
            "month": ym,
            "recurring_spend": round(recurring_monthly.get(ym, 0.0), 2),
            "total_spend": round(monthly[ym]["expense"], 2),
        }
        for ym in sorted(monthly.keys())
    ]

    # Combined historical + 30-day predicted trajectory (clearly labeled!)
    forecast = generate_cash_flow_forecast(db, user_id, horizon_days=30, persist=False)
    profile = db.query(UserProfile).filter(UserProfile.user_id == user_id).first()
    opening = float(profile.declared_opening_balance) if (profile and profile.declared_opening_balance is not None) else 0.0
    cum_hist = opening
    trajectory: List[Dict[str, Any]] = []
    # Keep last 45 historical days for crisp chart readability
    tail_daily = daily_df.tail(45)
    prior_net = float(daily_df.iloc[: max(0, len(daily_df) - 45)]["net"].sum()) if len(daily_df) > 45 else 0.0
    cum_hist += prior_net
    for _, row in tail_daily.iterrows():
        cum_hist += float(row["net"])
        trajectory.append(
            {
                "date": row["date"].strftime("%Y-%m-%d"),
                "observed_balance_est": round(cum_hist, 2),
                "predicted_balance_est": None,
                "lower_band": None,
                "upper_band": None,
                "kind": "observed",
            }
        )
    for f in forecast.get("daily_forecast", []):
        trajectory.append(
            {
                "date": f["date"],
                "observed_balance_est": None,
                "predicted_balance_est": f["projected_balance_estimate"],
                "lower_band": f["lower_band"],
                "upper_band": f["upper_band"],
                "kind": "forecast",
            }
        )

    return {
        "income_vs_expense_monthly": income_vs_expense_monthly,
        "category_breakdown": category_breakdown,
        "daily_spending": daily_spending,
        "weekday_pattern": weekday_pattern,
        "recurring_trend": recurring_trend,
        "trajectory": trajectory,
    }


def compute_financial_stress(db: Session, user_id: int) -> Dict[str, Any]:
    """
    Transparent multi-factor financial stress estimation model (0-100).
    """
    txs = _query_transactions(db, user_id)
    profile = db.query(UserProfile).filter(UserProfile.user_id == user_id).first()

    if not txs:
        return {
            "risk_score": 0.0,
            "risk_level": "Unknown",
            "confidence": 0.0,
            "factors": [],
            "suggested_action": "Import transaction history to estimate financial stress.",
            "disclaimer": "FINORA AI stress scores are behavioral liquidity estimates, not credit bureau scores.",
        }

    total_inc = sum(t.amount_inr for t in txs if t.direction == "income")
    total_exp = sum(t.amount_inr for t in txs if t.direction == "expense")
    daily = build_daily_series(txs)
    n_days = len(daily)

    # Factor 1: Expense-to-Income Ratio (0-100)
    if total_inc <= 0:
        ratio_score = 90.0
        ratio_val = None
    else:
        ratio_val = total_exp / total_inc
        # <=0.70 -> low, 1.0 -> ~60, >=1.2 -> 95
        ratio_score = float(np.clip((ratio_val - 0.55) / 0.65 * 100.0, 5.0, 98.0))

    # Factor 2: Cash flow volatility (daily expense CV / outlier impact)
    exp_arr = daily["expense"].values
    mean_d = float(np.mean(exp_arr)) or 1.0
    std_d = float(np.std(exp_arr))
    cv = std_d / mean_d
    volatility_score = float(np.clip((cv / 4.0) * 100.0, 10.0, 95.0))

    # Factor 3: Recurring payment burden relative to monthly income
    recurring = detect_recurring_payments(db, user_id, persist=False)
    rec_monthly = sum(
        r["estimated_amount"] * (30.0 / max(r["avg_interval_days"], 1.0))
        for r in recurring if r["direction"] == "expense"
    )
    monthly_inc = (total_inc / max(n_days / 30.0, 1.0))
    if profile and profile.declared_monthly_income:
        monthly_inc = max(monthly_inc, float(profile.declared_monthly_income))
    rec_ratio = rec_monthly / max(monthly_inc, 1.0)
    recurring_score = float(np.clip(rec_ratio * 140.0, 5.0, 95.0))

    # Factor 4: Predicted 30-day cash flow shortfall
    forecast = generate_cash_flow_forecast(db, user_id, horizon_days=30, persist=False)
    pred_net = forecast["predicted_net_cash_flow"]
    if pred_net < 0:
        shortfall_score = float(np.clip(50.0 + abs(pred_net) / max(monthly_inc, 1000.0) * 50.0, 40.0, 95.0))
    else:
        shortfall_score = float(np.clip(35.0 - (pred_net / max(monthly_inc, 1000.0)) * 30.0, 5.0, 40.0))

    # Factor 5: Spending spikes / anomalies + Emergency reserve offset
    anom = detect_anomalies(db, user_id, persist=False)
    anom_sum = sum(a["amount_inr"] for a in anom["anomalies"])
    spike_ratio = anom_sum / max(total_exp, 1.0)
    spike_score = float(np.clip(spike_ratio * 130.0, 5.0, 95.0))

    reserve_offset = 0.0
    if profile and profile.declared_emergency_reserve is not None:
        monthly_exp = total_exp / max(n_days / 30.0, 1.0)
        months_covered = profile.declared_emergency_reserve / max(monthly_exp, 1.0)
        reserve_offset = min(15.0, months_covered * 5.0)

    raw_score = (
        0.28 * ratio_score
        + 0.20 * volatility_score
        + 0.16 * recurring_score
        + 0.20 * shortfall_score
        + 0.16 * spike_score
        - reserve_offset
    )
    risk_score = round(float(np.clip(raw_score, 0.0, 100.0)), 1)

    if risk_score < 30:
        risk_level = "Low"
    elif risk_score < 55:
        risk_level = "Moderate"
    elif risk_score < 75:
        risk_level = "Elevated"
    else:
        risk_level = "High"

    # Confidence increases with days covered & non-generic ratio
    day_cov = min(1.0, n_days / 120.0)
    tx_cov = min(1.0, len(txs) / 100.0)
    confidence = round(0.45 + 0.35 * day_cov + 0.20 * tx_cov, 2)

    factors = [
        {
            "name": "Expense-to-Income Ratio",
            "weight_pct": 28,
            "score": round(ratio_score, 1),
            "detail": f"Observed expense/income ratio is {round(ratio_val * 100, 1)}%" if ratio_val is not None else "No inflows recorded",
        },
        {
            "name": "Spending Volatility & Spike Concentration",
            "weight_pct": 36,
            "score": round((0.20 * volatility_score + 0.16 * spike_score) / 0.36, 1),
            "detail": f"Daily spending CV={round(cv, 2)}; {len(anom['anomalies'])} unusual high-value outflows account for {round(spike_ratio * 100, 1)}% of total spend.",
        },
        {
            "name": "Short-Term Cash Flow Pressure",
            "weight_pct": 20,
            "score": round(shortfall_score, 1),
            "detail": f"30-day predicted net cash flow: ₹{pred_net:,.2f}.",
        },
        {
            "name": "Recurring Commitment Burden",
            "weight_pct": 16,
            "score": round(recurring_score, 1),
            "detail": f"Estimated recurring outflows ₹{rec_monthly:,.2f}/month ({round(rec_ratio * 100, 1)}% of monthly inflows).",
        },
    ]

    if risk_level in ("Elevated", "High"):
        action = "Review large irregular transfers, cap discretionary daily spend, and build a 1-month liquid buffer."
    elif risk_level == "Moderate":
        action = "Smooth out high-variance transfer weeks and verify upcoming recurring payment dates."
    else:
        action = "Maintain current cash flow discipline and allocate surplus toward an emergency reserve."

    return {
        "risk_score": risk_score,
        "risk_level": risk_level,
        "confidence": confidence,
        "reserve_offset_applied": round(reserve_offset, 1),
        "factors": factors,
        "suggested_action": action,
        "disclaimer": "FINORA AI stress scores reflect transaction-derived behavioral risk, not a bank or credit score.",
    }


def compute_health_score(db: Session, user_id: int) -> Dict[str, Any]:
    txs = _query_transactions(db, user_id)
    profile = db.query(UserProfile).filter(UserProfile.user_id == user_id).first()

    if not txs:
        return {
            "score": 0,
            "category": "Insufficient Data",
            "positive_factors": [],
            "negative_factors": ["No transactions imported yet."],
            "confidence": 0.0,
            "data_coverage": "0 transactions",
            "recommended_improvements": ["Import your transaction CSV to compute your Financial Health Score."],
            "disclaimer": "This is an explainable FINORA AI behavioral wellness indicator, not a universal banking or CIBIL credit score.",
        }

    stress = compute_financial_stress(db, user_id)
    overview = compute_overview(db, user_id)
    total_inc = overview["total_income"]
    total_exp = overview["total_expenses"]
    days = overview["date_range"]["days_covered"]

    # Invert stress cleanly and blend positive stability signals
    base_score = 100.0 - stress["risk_score"]
    positive: List[str] = []
    negative: List[str] = []
    improvements: List[str] = []

    if total_inc > 0 and total_exp <= total_inc:
        positive.append(f"Positive net cash flow (₹{overview['net_cash_flow']:,.2f}) over {days} days.")
        base_score += 5.0
    else:
        deficit = abs(overview["net_cash_flow"])
        negative.append(f"Outflows exceed inflows by ₹{deficit:,.2f} over the observed {days}-day window.")
        improvements.append("Identify whether large lump-sum transfers were one-off savings/investments or recurring deficits.")

    if overview["recurring_payment_estimate"] <= (total_inc / max(days / 30.0, 1.0)) * 0.3:
        positive.append("Low fixed recurring payment burden relative to monthly inflows.")
    else:
        negative.append("Recurring commitments consume a substantial share of estimated monthly income.")
        improvements.append("Audit recurring payments and cancel low-utility subscriptions.")

    if profile and profile.declared_emergency_reserve and profile.declared_emergency_reserve > 0:
        positive.append(f"Declared emergency reserve of ₹{profile.declared_emergency_reserve:,.2f} cushions short-term shocks.")
    else:
        negative.append("No emergency reserve declared in your profile.")
        improvements.append("Set your actual emergency reserve in Profile and aim for 1-3 months of core expenses.")

    if overview["generic_description_pct"] > 60:
        improvements.append(
            f"{overview['generic_description_pct']}% of transactions are labeled 'Personal transfer'. Relabel key items to sharpen category intelligence."
        )

    anom = detect_anomalies(db, user_id, persist=False)
    if len(anom["anomalies"]) >= 2:
        negative.append(f"{len(anom['anomalies'])} high-value spending anomalies drive sharp cash flow swings.")
        improvements.append("Plan major transfers ahead of regular income dates to avoid temporary liquidity dips.")
    else:
        positive.append("Minimal high-value anomaly distortion across daily spending.")

    final_score = int(round(float(np.clip(base_score, 5.0, 98.0))))
    if final_score >= 78:
        cat = "Resilient"
    elif final_score >= 60:
        cat = "Stable"
    elif final_score >= 42:
        cat = "Watchful"
    else:
        cat = "Strained"

    return {
        "score": final_score,
        "category": cat,
        "positive_factors": positive,
        "negative_factors": negative,
        "confidence": stress["confidence"],
        "data_coverage": f"{len(txs)} transactions across {days} days",
        "recommended_improvements": improvements,
        "disclaimer": "This is an explainable FINORA AI behavioral wellness indicator, not a universal banking or credit score.",
    }
