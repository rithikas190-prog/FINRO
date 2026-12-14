from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from ..models import RecoveryPlan, UserProfile
from .analytics import compute_charts, compute_financial_stress, compute_overview
from .ml_models import detect_anomalies
from .recurring import detect_recurring_payments


def generate_recovery_plan(
    db: Session,
    user_id: int,
    focus_goal: Optional[str] = None,
    target_weekly_reduction_inr: Optional[float] = None,
    persist: bool = True,
) -> Dict[str, Any]:
    overview = compute_overview(db, user_id)
    if not overview["has_data"]:
        return {
            "has_data": False,
            "issue_summary": "No transaction history available.",
            "root_cause": "Import a transaction statement first to build a personalized recovery plan.",
            "recommendations": [],
            "roadmap": [],
            "disclaimer": "FINORA AI is an analytical decision-support tool, not a certified financial advisor.",
        }

    stress = compute_financial_stress(db, user_id)
    charts = compute_charts(db, user_id)
    anomalies = detect_anomalies(db, user_id, persist=False)
    recurring = detect_recurring_payments(db, user_id, persist=False)
    profile = db.query(UserProfile).filter(UserProfile.user_id == user_id).first()

    days = max(overview["date_range"]["days_covered"] or 30, 1)
    months = max(days / 30.0, 1.0)
    top_cats = [c for c in charts["category_breakdown"] if c["category"] != "Income"]
    top_cat = top_cats[0] if top_cats else {"category": "Personal Transfers", "amount": 0.0, "percentage": 0.0}
    top_cat_monthly = round(top_cat["amount"] / months, 2)

    weekly_target = target_weekly_reduction_inr or round(max(overview["average_daily_spending"] * 7 * 0.15, 350.0), 0)

    if overview["net_cash_flow"] < 0:
        issue_summary = f"Observed cumulative net cash outflow of ₹{abs(overview['net_cash_flow']):,.2f} across {days} days ({stress['risk_level']} stress: {stress['risk_score']}/100)."
    else:
        issue_summary = f"Behavioral stress index at {stress['risk_score']}/100 ({stress['risk_level']}) driven by spending variance and buffer coverage."

    if anomalies["anomalies"]:
        top_anom = anomalies["anomalies"][0]
        root_cause = (
            f"Large irregular outflows (led by ₹{top_anom['amount_inr']:,.2f} on {top_anom['tx_date']}) "
            f"and {top_cat['category']} concentration ({top_cat['percentage']}% of expenses)."
        )
    else:
        root_cause = f"Spending concentrated in {top_cat['category']} (₹{top_cat_monthly:,.2f}/month) with limited declared emergency reserve."

    recommendations: List[Dict[str, Any]] = [
        {
            "id": "rec_1",
            "title": f"Audit & Cap {top_cat['category']} Outflows",
            "category": top_cat["category"],
            "recommended_action": f"Relabel generic transfers in {top_cat['category']} and set a weekly cap saving ~₹{weekly_target:,.0f}/week.",
            "estimated_effect": f"+₹{weekly_target * 4:,.0f}/month estimated liquidity improvement",
            "priority": "High",
            "timeframe": "Immediate (Week 1)",
        },
        {
            "id": "rec_2",
            "title": "Separate Lump-Sum Transfers from Daily Cash Flow",
            "category": "Liquidity",
            "recommended_action": f"Review the {len(anomalies['anomalies'])} flagged unusual high-value outflows and schedule major transfers after regular monthly inflows.",
            "estimated_effect": "Reduces sharp intra-month cash-flow dips",
            "priority": "High" if anomalies["anomalies"] else "Medium",
            "timeframe": "Weeks 1–2",
        },
        {
            "id": "rec_3",
            "title": "Align Recurring Payments with Income Dates",
            "category": "Recurring Bills",
            "recommended_action": f"Monitor {len([r for r in recurring if r['direction'] == 'expense'])} detected recurring expense patterns (~₹{overview['recurring_payment_estimate']:,.0f}/month).",
            "estimated_effect": "Prevents late-cycle liquidity squeezes",
            "priority": "Medium",
            "timeframe": "Week 3",
        },
        {
            "id": "rec_4",
            "title": "Establish Starter Emergency Reserve",
            "category": "Reserve",
            "recommended_action": (
                "Keep adding to your declared emergency reserve."
                if (profile and profile.declared_emergency_reserve and profile.declared_emergency_reserve > 0)
                else "Set a starter reserve target of ₹10,000–₹15,000 and record it in Profile."
            ),
            "estimated_effect": "Lowers short-term financial stress sensitivity",
            "priority": "High",
            "timeframe": "Weeks 3–4",
        },
    ]

    if focus_goal:
        recommendations.append(
            {
                "id": "rec_5",
                "title": f"Goal Alignment: {focus_goal}",
                "category": "Goal",
                "recommended_action": f"Route ₹{weekly_target:,.0f}/week of trimmed discretionary spend directly toward '{focus_goal}'.",
                "estimated_effect": f"~₹{weekly_target * 12:,.0f} accumulated over 90 days if maintained",
                "priority": "Medium",
                "timeframe": "Ongoing (90 days)",
            }
        )

    roadmap = [
        {
            "week": "Week 1",
            "title": "Diagnose & Tag Hidden Transfers",
            "action": f"Review top {top_cat['category']} entries and tag recurring vs one-off transfers in Transactions.",
            "target_metric": f"Tag top 10 outflows & hold weekly spend under ₹{max(0.0, overview['average_daily_spending'] * 7 - weekly_target):,.0f}",
            "completed": False,
        },
        {
            "week": "Week 2",
            "title": "Trim High-Volatility Discretionary Spend",
            "action": f"Reduce non-essential food/shopping/impulse transfers by ₹{weekly_target:,.0f} this week.",
            "target_metric": f"Save ₹{weekly_target:,.0f} in Week 2",
            "completed": False,
        },
        {
            "week": "Week 3",
            "title": "Stabilize Recurring & Bill Timing",
            "action": "Confirm upcoming recurring due dates against expected salary/inflow dates in Future Simulation Lab.",
            "target_metric": "Zero overlapping bill crunch days",
            "completed": False,
        },
        {
            "week": "Week 4",
            "title": "Lock In Starter Liquid Buffer",
            "action": "Move cumulative monthly savings into a dedicated emergency reserve and update your Profile balance.",
            "target_metric": f"+₹{weekly_target * 4:,.0f} net buffer milestone",
            "completed": False,
        },
    ]

    if persist:
        plan = RecoveryPlan(
            user_id=user_id,
            issue_summary=issue_summary,
            root_cause=root_cause,
            recommendations_json=recommendations,
            roadmap_json=roadmap,
            progress_percent=0.0,
        )
        db.add(plan)
        db.commit()
        db.refresh(plan)
        plan_id = plan.id
    else:
        plan_id = None

    return {
        "has_data": True,
        "plan_id": plan_id,
        "issue_summary": issue_summary,
        "root_cause": root_cause,
        "progress_percent": 0.0,
        "recommendations": recommendations,
        "roadmap": roadmap,
        "disclaimer": "FINORA AI is an analytical decision-support tool, not a certified financial advisor. Recommendations reflect your transaction patterns and declared inputs.",
    }
