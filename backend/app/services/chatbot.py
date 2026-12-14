import re
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from ..models import ChatHistory, Transaction, UserProfile
from ..schemas import DecisionAnalyzeRequest, SimulationRequest
from .analytics import compute_charts, compute_financial_stress, compute_overview
from .decision_engine import analyze_decision
from .ml_models import detect_anomalies, generate_cash_flow_forecast
from .recovery_engine import generate_recovery_plan
from .recurring import detect_recurring_payments
from .simulator import run_simulation


def _extract_amount(text: str) -> Optional[float]:
    matches = re.findall(r"(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)", text.lower())
    for m in matches:
        val = float(m.replace(",", ""))
        if val >= 10:
            return val
    return None


def process_chat_query(db: Session, user_id: int, query: str) -> Dict[str, Any]:
    """
    Natural-language financial intelligence assistant grounded strictly in the user's
    real database records and analytical engines. Never fabricates transaction data.
    """
    q = query.strip()
    low = q.lower()

    overview = compute_overview(db, user_id)
    profile = db.query(UserProfile).filter(UserProfile.user_id == user_id).first()

    # Save user query
    db.add(ChatHistory(user_id=user_id, role="user", message=q))
    db.flush()

    if not overview["has_data"]:
        answer = (
            "Your FINORA AI workspace does not have any imported transactions yet. "
            "Upload your CSV statement in **Dataset Import** (or load the provided Google Pay demo dataset) "
            "so I can analyze your real spending, forecasts, anomalies, and recovery paths."
        )
        notes = {"data_available": False}
        db.add(ChatHistory(user_id=user_id, role="assistant", message=answer, calculation_notes=notes))
        db.commit()
        return {"answer": answer, "calculation_notes": notes}

    txs = db.query(Transaction).filter(Transaction.user_id == user_id).order_by(Transaction.tx_date.asc()).all()
    charts = compute_charts(db, user_id)
    notes: Dict[str, Any] = {"transactions_analyzed": len(txs), "date_range": overview["date_range"]}

    # Intent routing
    if any(k in low for k in ("salary", "delay", "delayed")):
        days_match = re.search(r"(\d+)\s*day", low)
        delay_days = int(days_match.group(1)) if days_match else 15
        sim = run_simulation(
            db,
            user_id,
            SimulationRequest(
                scenario_name=f"Chat: {delay_days}-day salary delay",
                horizon_days=30,
                salary_delay_days=delay_days,
            ),
        )
        answer = (
            f"If your inflows are delayed by **{delay_days} days** over a 30-day window:\n"
            f"- **Cash Flow Impact:** ₹{sim['cash_flow_difference']:,.2f} compared to baseline\n"
            f"- **Simulated Ending Balance Estimate:** ₹{sim['simulated_summary']['ending_balance_estimate']:,.2f}\n"
            f"- **Stress Level:** {sim['stress_level']} (estimated recovery: ~{sim['recovery_days_estimate']} days)\n"
            f"- **Assumption:** {sim['assumptions'][0]}"
        )
        notes["simulation_summary"] = sim["simulated_summary"]

    elif any(k in low for k in ("afford", "buy", "purchase", "emi")):
        amt = _extract_amount(q)
        if amt is None:
            answer = (
                "Please specify the purchase amount (for example: *'Can I afford a ₹5,000 purchase?'*) "
                "so I can evaluate its exact impact on your 30-day cash flow."
            )
        else:
            dec = analyze_decision(
                db,
                user_id,
                DecisionAnalyzeRequest(
                    decision_type="emi_evaluation" if "emi" in low else "purchase_affordability",
                    purchase_amount=amt,
                    horizon_days=30,
                ),
            )
            answer = (
                f"**Affordability Analysis for ₹{amt:,.2f}:**\n"
                f"- **Recommendation:** {dec['recommendation_summary']}\n"
                f"- **30-Day Baseline Projected Net:** ₹{generate_cash_flow_forecast(db, user_id, 30, False)['predicted_net_cash_flow']:,.2f}\n"
                f"- **Note:** {dec['assumptions'][-1]}"
            )
            notes["decision"] = dec["recommended_option_id"]

    elif any(k in low for k in ("predict", "forecast", "next 30", "next 7", "next 90", "future")):
        h = 90 if "90" in low else (7 if "7" in low else 30)
        fc = generate_cash_flow_forecast(db, user_id, horizon_days=h, persist=False)
        answer = (
            f"**{h}-Day Cash Flow Forecast ({fc['model_version']}):**\n"
            f"- **Predicted Income:** ₹{fc['predicted_income']:,.2f}\n"
            f"- **Predicted Expenses:** ₹{fc['predicted_expense']:,.2f}\n"
            f"- **Predicted Net Cash Flow:** ₹{fc['predicted_net_cash_flow']:,.2f}\n"
            f"- **How calculated:** {fc['assumptions'][1]}"
        )
        notes["evaluation"] = fc["evaluation"]

    elif any(k in low for k in ("stress", "running out", "why", "risk")):
        stress = compute_financial_stress(db, user_id)
        top_factors = "; ".join(f"{f['name']} ({f['score']}/100)" for f in stress["factors"][:3])
        answer = (
            f"**Financial Stress Assessment: {stress['risk_score']}/100 ({stress['risk_level']})**\n"
            f"- **Observed Net Cash Flow:** ₹{overview['net_cash_flow']:,.2f} (Income ₹{overview['total_income']:,.2f} vs Expenses ₹{overview['total_expenses']:,.2f})\n"
            f"- **Top Drivers:** {top_factors}\n"
            f"- **Suggested Action:** {stress['suggested_action']}"
        )
        notes["stress_factors"] = stress["factors"]

    elif any(k in low for k in ("recurring", "subscription", "bill")):
        rec = detect_recurring_payments(db, user_id, persist=False)
        if not rec:
            answer = "No clear recurring payment cycles (≥3 occurrences with regular intervals) were detected yet."
        else:
            lines = [
                f"- **{r['merchant_or_description']}** ({r['classification_label']}): ~₹{r['estimated_amount']:,.2f} {r['frequency']}, next expected {r['next_expected_date']} (conf {int(r['confidence']*100)}%)"
                for r in rec[:6]
            ]
            answer = "**Detected Recurring Patterns:**\n" + "\n".join(lines)
            notes["recurring_count"] = len(rec)

    elif any(k in low for k in ("unusual", "anomal", "spike", "odd")):
        anom = detect_anomalies(db, user_id, persist=False)
        items = anom["anomalies"]
        if not items:
            answer = "No unusual high-value spending anomalies were flagged across your transaction history."
        else:
            lines = [
                f"- **{a['tx_date']} — {a['description']}:** ₹{a['amount_inr']:,.2f} ({a['label']}: {a['reason']})"
                for a in items[:5]
            ]
            answer = "**Flagged Unusual Transactions** *(anomalies indicate statistical outliers, not fraud)*:\n" + "\n".join(lines)
            notes["anomaly_count"] = len(items)

    elif any(k in low for k in ("recovery", "plan", "improve", "fix")):
        plan = generate_recovery_plan(db, user_id, persist=False)
        steps = "\n".join(f"- **{w['week']} — {w['title']}:** {w['action']}" for w in plan["roadmap"])
        answer = (
            f"**Personalized Recovery Roadmap:**\n"
            f"- **Issue:** {plan['issue_summary']}\n"
            f"- **Root Cause:** {plan['root_cause']}\n"
            f"{steps}\n"
            f"*{plan['disclaimer']}*"
        )
        notes["roadmap_weeks"] = len(plan["roadmap"])

    elif any(k in low for k in ("last month", "where did", "highest", "category", "spend on", "transport", "food", "shopping", "bills")):
        # Check if user asked about a specific category
        cat_match = None
        for c in charts["category_breakdown"]:
            if c["category"].lower() in low:
                cat_match = c
                break

        if cat_match:
            matching_txs = [t for t in txs if t.direction == "expense" and t.category.lower() == cat_match["category"].lower()]
            answer = (
                f"You spent **₹{cat_match['amount']:,.2f}** on **{cat_match['category']}** "
                f"({cat_match['percentage']}% of total expenses across {len(matching_txs)} transactions)."
            )
            notes["category"] = cat_match
        elif "last month" in low and charts["income_vs_expense_monthly"]:
            last_m = charts["income_vs_expense_monthly"][-1]
            answer = (
                f"In your latest recorded month (**{last_m['month']}**):\n"
                f"- **Income:** ₹{last_m['income']:,.2f}\n"
                f"- **Expenses:** ₹{last_m['expense']:,.2f}\n"
                f"- **Net Cash Flow:** ₹{last_m['net_cash_flow']:,.2f} ({last_m['tx_count']} transactions)\n"
                f"- **Overall Top Category:** {charts['category_breakdown'][0]['category']} ({charts['category_breakdown'][0]['percentage']}%)"
            )
            notes["latest_month"] = last_m
        else:
            top3 = charts["category_breakdown"][:3]
            lines = [f"- **{c['category']}:** ₹{c['amount']:,.2f} ({c['percentage']}%)" for c in top3]
            answer = (
                f"**Where Your Money Went ({overview['date_range']['start']} to {overview['date_range']['end']}):**\n"
                + "\n".join(lines)
                + f"\n- **Total Expenses:** ₹{overview['total_expenses']:,.2f} | **Total Income:** ₹{overview['total_income']:,.2f}"
            )
            notes["top_categories"] = top3

    else:
        top_cat = charts["category_breakdown"][0] if charts["category_breakdown"] else {"category": "N/A", "amount": 0, "percentage": 0}
        stress = compute_financial_stress(db, user_id)
        answer = (
            f"Here is a live summary from your **{len(txs)}** recorded transactions:\n"
            f"- **Income:** ₹{overview['total_income']:,.2f} | **Expenses:** ₹{overview['total_expenses']:,.2f} | **Net:** ₹{overview['net_cash_flow']:,.2f}\n"
            f"- **Top Expense Category:** {top_cat['category']} (₹{top_cat['amount']:,.2f}, {top_cat['percentage']}%)\n"
            f"- **Behavioral Stress:** {stress['risk_score']}/100 ({stress['risk_level']})\n"
            f"Try asking: *'Predict my next 30 days'*, *'What happens if my salary is delayed by 15 days?'*, *'Can I afford ₹5,000?'*, or *'Show unusual transactions'*."
        )

    db.add(ChatHistory(user_id=user_id, role="assistant", message=answer, calculation_notes=notes))
    db.commit()

    return {"answer": answer, "calculation_notes": notes}
