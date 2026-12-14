from typing import Any, Dict
import numpy as np
from sqlalchemy.orm import Session

from ..models import FinancialGoal, Transaction, UserProfile
from .analytics import compute_financial_stress, compute_health_score, compute_overview
from .ml_models import build_daily_series, detect_anomalies, generate_cash_flow_forecast
from .recurring import detect_recurring_payments


def build_digital_twin_profile(db: Session, user_id: int) -> Dict[str, Any]:
    """
    Constructs the user's live Personal Financial Digital Twin from real transactions,
    user profile assumptions, recurring obligations, goals, and ML forecasts.
    """
    overview = compute_overview(db, user_id)
    if not overview["has_data"]:
        return {
            "has_data": False,
            "message": "Import transactions to initialize your Personal Financial Digital Twin.",
        }

    txs = db.query(Transaction).filter(Transaction.user_id == user_id).order_by(Transaction.tx_date.asc()).all()
    profile = db.query(UserProfile).filter(UserProfile.user_id == user_id).first()
    goals = db.query(FinancialGoal).filter(FinancialGoal.user_id == user_id).all()
    recurring = detect_recurring_payments(db, user_id, persist=False)
    anomalies = detect_anomalies(db, user_id, persist=False)
    stress = compute_financial_stress(db, user_id)
    health = compute_health_score(db, user_id)
    forecast_30 = generate_cash_flow_forecast(db, user_id, horizon_days=30, persist=False)
    forecast_90 = generate_cash_flow_forecast(db, user_id, horizon_days=90, persist=False)

    daily = build_daily_series(txs)
    days = len(daily)
    months = max(days / 30.0, 1.0)

    monthly_income_hist = round(overview["total_income"] / months, 2)
    monthly_expense_hist = round(overview["total_expenses"] / months, 2)

    # Core vs Spike expense separation (transparency!)
    anom_total = sum(a["amount_inr"] for a in anomalies["anomalies"])
    core_monthly_expense = round(max(0.0, (overview["total_expenses"] - anom_total) / months), 2)

    # Spending stability index (0-100, higher is steadier)
    exp_vals = daily["expense"].values
    p95 = float(np.percentile(exp_vals, 95)) if len(exp_vals) >= 5 else float(np.max(exp_vals))
    capped = np.minimum(exp_vals, p95)
    cv = float(np.std(capped) / max(float(np.mean(capped)), 1.0))
    stability_score = round(float(np.clip(100.0 - cv * 35.0, 10.0, 96.0)), 1)

    # Top categories
    cat_map: Dict[str, float] = {}
    for t in txs:
        if t.direction == "expense":
            cat_map[t.category] = cat_map.get(t.category, 0.0) + t.amount_inr
    top_categories = [
        {"category": k, "total_inr": round(v, 2), "monthly_avg_inr": round(v / months, 2)}
        for k, v in sorted(cat_map.items(), key=lambda x: x[1], reverse=True)[:6]
    ]

    # Behavior archetype
    if stability_score >= 70 and overview["net_cash_flow"] >= 0:
        archetype = "Balanced Cash-Flow Navigator"
    elif len(anomalies["anomalies"]) >= 2 and core_monthly_expense < monthly_income_hist:
        archetype = "Steady Core / Spike-Driven Outflows"
    elif overview["net_cash_flow"] < 0:
        archetype = "Liquidity-Strained Spender"
    else:
        archetype = "Variable Income & Expense Profile"

    # Recommended emergency reserve (3x core monthly expense)
    recommended_reserve = round(core_monthly_expense * 3.0, 2)
    declared_reserve = float(profile.declared_emergency_reserve) if (profile and profile.declared_emergency_reserve is not None) else None

    return {
        "has_data": True,
        "behavior_archetype": archetype,
        "financial_core": {
            "health_score": health["score"],
            "health_category": health["category"],
            "stress_score": stress["risk_score"],
            "stress_level": stress["risk_level"],
            "spending_stability_score": stability_score,
            "transaction_balance_estimate": overview["transaction_balance_estimate"],
            "balance_label": overview["balance_label"],
        },
        "income_flow": {
            "observed_monthly_avg_inr": monthly_income_hist,
            "declared_monthly_income_inr": profile.declared_monthly_income if profile else None,
            "salary_day_of_month": profile.salary_day_of_month if profile else None,
            "regular_inflow_patterns": [r for r in recurring if r["direction"] == "income"],
        },
        "expense_flow": {
            "observed_monthly_avg_inr": monthly_expense_hist,
            "core_monthly_excluding_spikes_inr": core_monthly_expense,
            "average_daily_spending_inr": overview["average_daily_spending"],
            "recurring_monthly_burden_inr": overview["recurring_payment_estimate"],
            "top_categories": top_categories,
        },
        "risk_signals": {
            "anomaly_count": len(anomalies["anomalies"]),
            "anomaly_total_inr": round(anom_total, 2),
            "stress_factors": stress["factors"],
            "declared_emergency_reserve_inr": declared_reserve,
            "recommended_3m_core_reserve_inr": recommended_reserve,
            "data_coverage_warnings": overview["data_coverage_warnings"],
        },
        "future_projection": {
            "horizon_30d": {
                "predicted_income": forecast_30["predicted_income"],
                "predicted_expense": forecast_30["predicted_expense"],
                "predicted_net_cash_flow": forecast_30["predicted_net_cash_flow"],
                "model_version": forecast_30["model_version"],
                "evaluation": forecast_30["evaluation"],
            },
            "horizon_90d": {
                "predicted_income": forecast_90["predicted_income"],
                "predicted_expense": forecast_90["predicted_expense"],
                "predicted_net_cash_flow": forecast_90["predicted_net_cash_flow"],
            },
        },
        "goals": [
            {
                "id": g.id,
                "title": g.title,
                "target_amount": g.target_amount,
                "current_amount": g.current_amount,
                "progress_pct": round((g.current_amount / g.target_amount) * 100.0, 1) if g.target_amount > 0 else 0.0,
                "priority": g.priority,
            }
            for g in goals
        ],
    }
