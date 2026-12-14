from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from ..models import StressAnalysis, UserProfile
from .analytics import compute_financial_stress, compute_overview


def analyze_stress_chain(
    db: Session,
    user_id: int,
    scenario_key: str = "current_baseline",
    shock_amount: Optional[float] = None,
    delay_days: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Generates an interactive node-edge Financial Stress Chain graph showing how
    a root financial event propagates across Cash Flow, Recurring Payments,
    Emergency Reserve, Savings, Financial Stress, and Recovery.
    """
    overview = compute_overview(db, user_id)
    stress = compute_financial_stress(db, user_id)
    profile = db.query(UserProfile).filter(UserProfile.user_id == user_id).first()

    days = max(overview["date_range"]["days_covered"] or 30, 1)
    monthly_inc = round(overview["total_income"] / max(days / 30.0, 1.0), 2) if overview["has_data"] else 0.0
    if profile and profile.declared_monthly_income:
        monthly_inc = float(profile.declared_monthly_income)
    monthly_exp = round(overview["total_expenses"] / max(days / 30.0, 1.0), 2) if overview["has_data"] else 0.0
    recurring_est = overview["recurring_payment_estimate"]
    reserve = float(profile.declared_emergency_reserve) if (profile and profile.declared_emergency_reserve is not None) else 0.0

    delay = delay_days if delay_days is not None else 15
    shock = shock_amount if shock_amount is not None else 10000.0

    if scenario_key == "salary_delay_15d":
        root_cause = f"Income delayed by {delay} days (~₹{round(monthly_inc * (delay / 30.0), 0):,.0f} timing gap)"
        cash_impact = f"Estimated impact: available short-term cash drops by ~₹{round(overview['average_daily_spending'] * delay, 0):,.0f} during the wait window."
        rec_impact = f"Possible consequence: ₹{recurring_est:,.0f}/month recurring outflows risk timing squeeze."
        res_impact = "Possible consequence: emergency reserve absorbs routine daily expenses." if reserve > 0 else "Possible consequence: without a declared reserve, deficit widens."
        severity = "High" if stress["risk_score"] > 50 or reserve < monthly_exp * 0.5 else "Elevated"
        intervention = "Defer discretionary transfers immediately and align bill due dates after expected salary credit."
        est_recovery = max(14, delay + 10)
    elif scenario_key == "emergency_shock":
        root_cause = f"Unexpected ₹{shock:,.0f} emergency outflow"
        cash_impact = f"Estimated impact: immediate liquidity drops by ₹{shock:,.0f}."
        rec_impact = "Possible consequence: upcoming bills compete with post-shock available cash."
        res_impact = f"Estimated reserve remaining: ₹{max(0.0, reserve - shock):,.0f}." if reserve > 0 else "Possible consequence: negative net cash flow spike."
        severity = "High" if shock > max(monthly_inc * 0.5, 5000) else "Elevated"
        intervention = "Pause non-essential categories for 3-4 weeks to rebuild liquid buffer."
        est_recovery = max(15, int(round(shock / max(overview["average_daily_spending"] * 0.35, 100.0))))
    elif scenario_key == "new_emi_burden":
        emi = shock_amount if shock_amount is not None else 3500.0
        root_cause = f"New recurring EMI commitment of ₹{emi:,.0f}/month"
        cash_impact = f"Estimated impact: recurring burden rises from ₹{recurring_est:,.0f} to ₹{recurring_est + emi:,.0f}/month."
        rec_impact = f"Fixed commitments reach {round(((recurring_est + emi) / max(monthly_inc, 1.0)) * 100, 1)}% of monthly inflows."
        res_impact = "Possible consequence: lower monthly savings surplus slows emergency fund growth."
        severity = "High" if (recurring_est + emi) > monthly_inc * 0.4 else "Moderate"
        intervention = "Verify whether core discretionary spend can be trimmed by at least 100% of the new EMI before committing."
        est_recovery = 30
    elif scenario_key == "spending_spike":
        root_cause = "High-variance discretionary / large lump-sum spending spike"
        cash_impact = "Estimated impact: rapid depletion of monthly net surplus."
        rec_impact = "Possible consequence: tighter liquidity right before monthly recurring due dates."
        res_impact = "Possible consequence: savings rate turns negative for the cycle."
        severity = "Elevated"
        intervention = "Introduce a weekly spending cap and separate large one-off transfers from daily consumption."
        est_recovery = 21
    else:
        root_cause = (
            "Current observed cash-flow pattern"
            if overview["net_cash_flow"] >= 0
            else f"Observed cumulative deficit (₹{abs(overview['net_cash_flow']):,.0f}) & high-value outflow spikes"
        )
        cash_impact = f"Observed average daily spend: ₹{overview['average_daily_spending']:,.2f}/day."
        rec_impact = f"Estimated recurring commitments: ₹{recurring_est:,.2f}/month."
        res_impact = f"Declared reserve: ₹{reserve:,.2f}." if reserve > 0 else "No emergency reserve declared yet."
        severity = stress["risk_level"]
        intervention = stress["suggested_action"]
        est_recovery = 14 if stress["risk_score"] < 50 else 35

    nodes: List[Dict[str, Any]] = [
        {"id": "income", "label": "Income", "role": "source", "value": f"₹{monthly_inc:,.0f}/mo", "status": "stressed" if "delay" in scenario_key else "active", "detail": root_cause if "delay" in scenario_key else "Primary inflow baseline"},
        {"id": "expenses", "label": "Expenses", "role": "driver", "value": f"₹{monthly_exp:,.0f}/mo", "status": "stressed" if scenario_key in ("emergency_shock", "spending_spike") else "active", "detail": f"Avg daily spend ₹{overview['average_daily_spending']:,.0f}"},
        {"id": "cash_flow", "label": "Cash Flow", "role": "intermediate", "value": f"Net ₹{overview['net_cash_flow']:,.0f}", "status": "warning" if overview["net_cash_flow"] < 0 or scenario_key != "current_baseline" else "healthy", "detail": cash_impact},
        {"id": "recurring", "label": "Recurring Payments", "role": "intermediate", "value": f"₹{recurring_est:,.0f}/mo", "status": "warning" if severity in ("Elevated", "High") else "active", "detail": rec_impact},
        {"id": "reserve", "label": "Emergency Reserve", "role": "buffer", "value": f"₹{reserve:,.0f}" if reserve > 0 else "Not set", "status": "warning" if reserve <= 0 else "healthy", "detail": res_impact},
        {"id": "savings", "label": "Savings", "role": "outcome", "value": f"₹{overview['monthly_savings_estimate']:,.0f}/mo", "status": "warning" if overview["monthly_savings_estimate"] < 0 else "healthy", "detail": "Possible consequence: monthly accumulation slows under liquidity pressure."},
        {"id": "stress", "label": "Financial Stress", "role": "risk", "value": f"{stress['risk_score']}/100 ({severity})", "status": "critical" if severity == "High" else "warning", "detail": f"Estimated behavioral stress level: {severity}"},
        {"id": "recovery", "label": "Recovery", "role": "mitigation", "value": f"~{est_recovery} days", "status": "action", "detail": intervention},
    ]

    edges = [
        {"from": "income", "to": "cash_flow", "label": "Funds inflow"},
        {"from": "expenses", "to": "cash_flow", "label": "Outflow drain"},
        {"from": "cash_flow", "to": "recurring", "label": "Tests bill coverage"},
        {"from": "recurring", "to": "reserve", "label": "Draws buffer if tight"},
        {"from": "reserve", "to": "savings", "label": "Impacts savings capacity"},
        {"from": "cash_flow", "to": "stress", "label": "Drives liquidity pressure"},
        {"from": "savings", "to": "stress", "label": "Reduces resilience"},
        {"from": "stress", "to": "recovery", "label": "Triggers mitigation plan"},
    ]

    result = {
        "scenario_key": scenario_key,
        "root_cause": root_cause,
        "intermediate_effects": [cash_impact, rec_impact],
        "possible_downstream_consequences": [res_impact, "Possible consequence: recovery time increases if high-variance spending continues."],
        "risk_severity": severity,
        "confidence": stress["confidence"],
        "estimated_recovery_days": est_recovery,
        "recommended_intervention": intervention,
        "nodes": nodes,
        "edges": edges,
    }

    db.add(
        StressAnalysis(
            user_id=user_id,
            scenario_key=scenario_key,
            risk_score=stress["risk_score"],
            risk_level=severity,
            chain_json=result,
            confidence=stress["confidence"],
        )
    )
    db.commit()
    return result
