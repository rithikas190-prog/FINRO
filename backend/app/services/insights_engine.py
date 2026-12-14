from typing import Any, Dict, List
from sqlalchemy.orm import Session

from ..models import FinancialInsight
from .analytics import compute_charts, compute_financial_stress, compute_overview
from .ml_models import detect_anomalies
from .recurring import detect_recurring_payments


def generate_insights(db: Session, user_id: int, persist: bool = True) -> List[Dict[str, Any]]:
    overview = compute_overview(db, user_id)
    if not overview["has_data"]:
        return []

    charts = compute_charts(db, user_id)
    anomalies = detect_anomalies(db, user_id, persist=False)
    recurring = detect_recurring_payments(db, user_id, persist=False)
    stress = compute_financial_stress(db, user_id)

    insights: List[Dict[str, Any]] = []
    monthly = charts["income_vs_expense_monthly"]

    # 1. Month-over-month expense change
    if len(monthly) >= 2:
        prev_m = monthly[-2]
        curr_m = monthly[-1]
        prev_exp = prev_m["expense"]
        curr_exp = curr_m["expense"]
        if prev_exp > 0:
            pct = round(((curr_exp - prev_exp) / prev_exp) * 100.0, 1)
            direction_word = "increased" if pct > 0 else "decreased"
            insights.append(
                {
                    "title": f"Monthly Spending {direction_word.title()} by {abs(pct)}% ({curr_m['month']} vs {prev_m['month']})",
                    "explanation": f"Expenses moved from ₹{prev_exp:,.2f} in {prev_m['month']} to ₹{curr_exp:,.2f} in {curr_m['month']}.",
                    "supporting_data": {"previous_month": prev_m, "latest_month": curr_m, "change_pct": pct},
                    "estimated_impact": f"₹{abs(curr_exp - prev_exp):,.2f} monthly cash-flow shift",
                    "confidence": 0.92,
                    "suggested_action": "Inspect large transfers in the higher-spending month to confirm whether they were one-off or recurring." if pct > 10 else "Maintain the lower expenditure trajectory into next month.",
                    "severity": "warning" if pct > 20 else "info",
                }
            )

    # 2. Dominant category concentration
    cats = [c for c in charts["category_breakdown"] if c["category"] != "Income"]
    if cats:
        top = cats[0]
        insights.append(
            {
                "title": f"'{top['category']}' Accounts for {top['percentage']}% of Recorded Outflows",
                "explanation": f"Total outflows in {top['category']} reached ₹{top['amount']:,.2f} across {overview['date_range']['days_covered']} days.",
                "supporting_data": {"top_categories": cats[:4]},
                "estimated_impact": f"10% reduction saves ~₹{round(top['amount'] * 0.1 / max(overview['date_range']['days_covered'] / 30.0, 1.0), 2):,.2f}/month",
                "confidence": 0.88 if top["category"] != "Personal Transfers" else 0.72,
                "suggested_action": (
                    "Relabel key 'Personal transfer' items in Transactions so FINORA AI can separate true P2P transfers from merchant QR payments."
                    if top["category"] == "Personal Transfers"
                    else f"Set a monthly guardrail on {top['category']}."
                ),
                "severity": "warning" if top["percentage"] > 60 else "info",
            }
        )

    # 3. Spending anomalies
    if anomalies["anomalies"]:
        top_anom = anomalies["anomalies"][0]
        anom_total = sum(a["amount_inr"] for a in anomalies["anomalies"])
        pct_of_exp = round((anom_total / max(overview["total_expenses"], 1.0)) * 100.0, 1)
        insights.append(
            {
                "title": f"{len(anomalies['anomalies'])} Unusual High-Value Outflows Represent {pct_of_exp}% of Total Spend",
                "explanation": f"Largest unusual transaction: ₹{top_anom['amount_inr']:,.2f} on {top_anom['tx_date']} ({top_anom['description']}).",
                "supporting_data": {"anomaly_count": len(anomalies["anomalies"]), "top_anomaly": top_anom, "anomaly_sum_inr": round(anom_total, 2)},
                "estimated_impact": f"₹{anom_total:,.2f} concentrated in rare spikes rather than daily habits",
                "confidence": 0.90,
                "suggested_action": "Verify whether these spikes were planned investments/transfers or avoidable lump-sum drains.",
                "severity": "critical" if pct_of_exp > 50 else "warning",
            }
        )

    # 4. Recurring payment insight
    exp_rec = [r for r in recurring if r["direction"] == "expense"]
    if exp_rec:
        nxt = exp_rec[0]
        insights.append(
            {
                "title": f"Recurring Pattern Detected: {nxt['merchant_or_description']} ({nxt['frequency']})",
                "explanation": f"Observed {nxt['occurrence_count']} times averaging ₹{nxt['estimated_amount']:,.2f}, next expected around {nxt['next_expected_date']}.",
                "supporting_data": {"recurring_expense_count": len(exp_rec), "sample": nxt},
                "estimated_impact": f"~₹{overview['recurring_payment_estimate']:,.2f}/month recurring outflow estimate",
                "confidence": nxt["confidence"],
                "suggested_action": "Ensure sufficient liquid balance ahead of expected renewal/transfer dates.",
                "severity": "info",
            }
        )

    # 5. Weekday vs Weekend pattern
    wd = charts["weekday_pattern"]
    if wd:
        peak_day = max(wd, key=lambda x: x["total_spent"])
        insights.append(
            {
                "title": f"Highest Cumulative Spending Occurs on {peak_day['day']}",
                "explanation": f"{peak_day['day']} accounts for ₹{peak_day['total_spent']:,.2f} across {peak_day['count']} expense transactions (avg ₹{peak_day['avg_transaction']:,.2f}).",
                "supporting_data": {"weekday_pattern": wd},
                "estimated_impact": "Targeted spending pause on peak days improves weekly cash retention",
                "confidence": 0.84,
                "suggested_action": f"Review {peak_day['day']} transactions for recurring impulse purchases.",
                "severity": "info",
            }
        )

    # 6. Overall stress / data coverage insight
    insights.append(
        {
            "title": f"Behavioral Stress Level: {stress['risk_level']} ({stress['risk_score']}/100)",
            "explanation": stress["suggested_action"],
            "supporting_data": {"factors": stress["factors"]},
            "estimated_impact": "Improving top stress factor lifts stability score",
            "confidence": stress["confidence"],
            "suggested_action": "Run a 30-day counterfactual in Future Simulation Lab to test mitigation options.",
            "severity": "warning" if stress["risk_score"] >= 55 else "info",
        }
    )

    if persist:
        db.query(FinancialInsight).filter(FinancialInsight.user_id == user_id).delete()
        for ins in insights:
            db.add(
                FinancialInsight(
                    user_id=user_id,
                    title=ins["title"][:180],
                    explanation=ins["explanation"],
                    supporting_data=ins["supporting_data"],
                    estimated_impact=ins["estimated_impact"][:180],
                    confidence=ins["confidence"],
                    suggested_action=ins["suggested_action"],
                    severity=ins["severity"],
                )
            )
        db.commit()

    return insights
