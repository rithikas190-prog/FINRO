from typing import Any, Dict, List
from sqlalchemy.orm import Session

from ..models import UserProfile
from ..schemas import DecisionAnalyzeRequest
from .analytics import compute_charts, compute_financial_stress, compute_overview
from .ml_models import generate_cash_flow_forecast


def analyze_decision(db: Session, user_id: int, req: DecisionAnalyzeRequest) -> Dict[str, Any]:
    """
    Compares 3 structured financial options (Option A, Option B, Option C)
    using the user's observed cash flow, predicted 30-day surplus/deficit, and stress level.
    """
    overview = compute_overview(db, user_id)
    stress = compute_financial_stress(db, user_id)
    charts = compute_charts(db, user_id)
    forecast = generate_cash_flow_forecast(db, user_id, horizon_days=req.horizon_days, persist=False)
    profile = db.query(UserProfile).filter(UserProfile.user_id == user_id).first()

    days = max(overview["date_range"]["days_covered"] or 30, 1)
    monthly_inc = round(overview["total_income"] / max(days / 30.0, 1.0), 2) if overview["has_data"] else 0.0
    if profile and profile.declared_monthly_income:
        monthly_inc = float(profile.declared_monthly_income)

    monthly_exp = round(overview["total_expenses"] / max(days / 30.0, 1.0), 2) if overview["has_data"] else 0.0
    declared_reserve = float(profile.declared_emergency_reserve) if (profile and profile.declared_emergency_reserve is not None) else None
    pred_net = forecast["predicted_net_cash_flow"]

    top_cats = [c for c in charts.get("category_breakdown", []) if c["category"] != "Income"]
    biggest_cat = top_cats[0] if top_cats else {"category": "General", "amount": 0.0, "percentage": 0.0}

    assumptions = [
        f"Estimated monthly inflows: ₹{monthly_inc:,.2f}.",
        f"Predicted {req.horizon_days}-day baseline net cash flow: ₹{pred_net:,.2f}.",
        f"Current behavioral stress score: {stress['risk_score']}/100 ({stress['risk_level']}).",
        "FINORA AI compares liquidity trade-offs without assuming unverified bank balances or speculative investment returns.",
    ]
    if declared_reserve is None:
        assumptions.append("No emergency reserve was declared in Profile; cash buffer estimates rely on transaction flow alone.")

    options: List[Dict[str, Any]] = []
    recommended_id = "option_b"
    rationale = ""

    if req.decision_type in ("purchase_affordability", "delay_purchase"):
        amt = req.purchase_amount
        post_purchase_net = round(pred_net - amt, 2)
        afford_ratio = amt / max(monthly_inc, 1.0)
        can_absorb = post_purchase_net >= 0 and (declared_reserve is None or declared_reserve >= amt)

        opt_a_risk = "Low" if can_absorb and afford_ratio < 0.2 else ("Elevated" if post_purchase_net < 0 else "Moderate")
        options.append(
            {
                "id": "option_a",
                "label": "Option A: Purchase Immediately in Full",
                "estimated_cost": f"₹{amt:,.2f} upfront",
                "expected_impact": f"Projected {req.horizon_days}-day net cash flow shifts from ₹{pred_net:,.2f} to ₹{post_purchase_net:,.2f}.",
                "risk": opt_a_risk,
                "advantages": ["No future monthly obligation", "Immediate utility if the item is urgent"],
                "disadvantages": ["Immediate drop in liquid cash", "Reduces cushion for upcoming bills" if post_purchase_net < 0 else "Opportunity cost on short-term reserve"],
                "assumptions": [f"Assumes ₹{amt:,.2f} is paid in one outflow within the next {req.horizon_days} days."],
            }
        )

        delay_target_save = round(amt / 2.0, 2)
        options.append(
            {
                "id": "option_b",
                "label": "Option B: Delay 30 Days & Build Partial Buffer",
                "estimated_cost": f"₹{amt:,.2f} deferred (save ₹{delay_target_save:,.2f}/cycle)",
                "expected_impact": f"Preserves ₹{amt:,.2f} during the current {req.horizon_days}-day cycle; keeps projected net at ₹{pred_net:,.2f}.",
                "risk": "Low",
                "advantages": ["Protects immediate cash flow stability", "Allows verifying next month's income arrival first"],
                "disadvantages": ["Delays gratification by one income cycle"],
                "assumptions": ["Assumes the purchase is discretionary and not an urgent medical/safety need."],
            }
        )

        trimmed_amt = round(amt * 0.65, 2)
        options.append(
            {
                "id": "option_c",
                "label": "Option C: Downsize / Cap Budget by 35%",
                "estimated_cost": f"₹{trimmed_amt:,.2f} (saves ₹{amt - trimmed_amt:,.2f})",
                "expected_impact": f"Projected {req.horizon_days}-day net shifts to ₹{round(pred_net - trimmed_amt, 2):,.2f}.",
                "risk": "Low" if pred_net - trimmed_amt >= 0 else "Moderate",
                "advantages": ["Fulfills need immediately at lower cash strain", "Leaves ₹{:,.2f} extra buffer".format(amt - trimmed_amt)],
                "disadvantages": ["Requires choosing a lower-cost alternative"],
                "assumptions": ["Assumes a 35% lower-cost alternative satisfies the core requirement."],
            }
        )

        if can_absorb and req.priority == "flexibility" and opt_a_risk == "Low":
            recommended_id = "option_a"
            rationale = f"Option A is feasible because projected net cash flow stays positive (₹{post_purchase_net:,.2f}) after the ₹{amt:,.2f} purchase."
        elif req.priority == "savings" or post_purchase_net < 0:
            recommended_id = "option_b"
            rationale = f"Option B is recommended because paying ₹{amt:,.2f} now would push projected {req.horizon_days}-day net cash flow to ₹{post_purchase_net:,.2f}; delaying preserves liquidity."
        else:
            recommended_id = "option_c"
            rationale = f"Option C balances immediate utility with liquidity protection by reducing cash outflow by ₹{amt - trimmed_amt:,.2f}."

    elif req.decision_type == "emi_evaluation":
        emi = req.emi_monthly if req.emi_monthly > 0 else round(req.purchase_amount / max(req.emi_months, 1), 2)
        total_emi_outflow = round(emi * req.emi_months, 2)
        new_rec_burden = overview["recurring_payment_estimate"] + emi
        burden_pct = round((new_rec_burden / max(monthly_inc, 1.0)) * 100.0, 1)

        options.append(
            {
                "id": "option_a",
                "label": f"Option A: Take New EMI (₹{emi:,.2f}/mo × {req.emi_months}m)",
                "estimated_cost": f"₹{total_emi_outflow:,.2f} total commitments",
                "expected_impact": f"Recurring obligations rise to ₹{new_rec_burden:,.2f}/month ({burden_pct}% of estimated monthly inflows).",
                "risk": "High" if burden_pct > 40 or pred_net - emi < 0 else "Moderate",
                "advantages": ["Preserves upfront cash", "Spreads cash outflow across months"],
                "disadvantages": ["Increases fixed monthly stress for future cycles", "Reduces flexibility if income is delayed"],
                "assumptions": [f"Assumes fixed ₹{emi:,.2f}/month payment regardless of income timing."],
            }
        )
        options.append(
            {
                "id": "option_b",
                "label": "Option B: Avoid EMI & Save Monthly Instead",
                "estimated_cost": f"₹{emi:,.2f}/month voluntary reserve",
                "expected_impact": f"Zero locked-in obligation; builds ₹{round(emi * 3, 2):,.2f} in 3 months with flexibility to pause.",
                "risk": "Low",
                "advantages": ["No mandatory penalty risk during salary delays", "Zero financing cost"],
                "disadvantages": ["Requires waiting before acquiring the item"],
                "assumptions": ["Assumes purchase can wait while funds accumulate."],
            }
        )
        half_emi = round(emi * 0.5, 2)
        options.append(
            {
                "id": "option_c",
                "label": "Option C: Pre-fund 50% Upfront & Halve EMI",
                "estimated_cost": f"₹{half_emi:,.2f}/mo after upfront share",
                "expected_impact": f"Keeps recurring commitment ratio lower at {round(((overview['recurring_payment_estimate'] + half_emi) / max(monthly_inc, 1.0)) * 100, 1)}%.",
                "risk": "Moderate",
                "advantages": ["Cuts ongoing fixed obligation in half", "Shorter or lighter debt exposure"],
                "disadvantages": ["Still requires initial cash accumulation"],
                "assumptions": ["Assumes partial down payment is feasible."],
            }
        )
        recommended_id = "option_b" if (burden_pct > 35 or stress["risk_score"] >= 50) else "option_c"
        rationale = (
            f"Option B is recommended because adding ₹{emi:,.2f}/month pushes recurring commitments to {burden_pct}% of inflows under a {stress['risk_level']} stress baseline."
            if recommended_id == "option_b"
            else "Option C keeps recurring obligations manageable while shortening commitment risk."
        )

    elif req.decision_type == "emergency_reserve":
        core_monthly = max(monthly_exp * 0.55, overview["average_daily_spending"] * 22.0)
        one_m = round(core_monthly, 2)
        three_m = round(core_monthly * 3.0, 2)
        options.append(
            {
                "id": "option_a",
                "label": "Option A: Starter 1-Month Core Buffer",
                "estimated_cost": f"Target ₹{one_m:,.2f}",
                "expected_impact": "Covers ~30 days of core non-spike expenses if inflows pause.",
                "risk": "Moderate",
                "advantages": ["Achievable quickly", "Immediately mitigates 15-day salary delay stress"],
                "disadvantages": ["Insufficient for multi-month income disruptions"],
                "assumptions": [f"Core monthly spend estimated at ₹{core_monthly:,.2f} excluding single-day outlier spikes."],
            }
        )
        options.append(
            {
                "id": "option_b",
                "label": "Option B: 3-Month Stability Reserve",
                "estimated_cost": f"Target ₹{three_m:,.2f}",
                "expected_impact": "Reduces behavioral stress score and buffers both delays and unexpected emergencies.",
                "risk": "Low",
                "advantages": ["Strong protection against emergencies + recurring bills", "Absorbs volatility"],
                "disadvantages": ["Takes longer to accumulate from monthly surplus"],
                "assumptions": ["Assumes consistent monthly allocation after trimming top discretionary spend."],
            }
        )
        options.append(
            {
                "id": "option_c",
                "label": "Option C: Minimal Liquid Buffer (₹5,000)",
                "estimated_cost": "Target ₹5,000.00",
                "expected_impact": "Covers only minor daily expenses; leaves major bills exposed.",
                "risk": "Elevated",
                "advantages": ["Minimal short-term budget sacrifice"],
                "disadvantages": ["Inadequate for even one unexpected ₹10,000 shock"],
                "assumptions": ["Assumes external family/credit backup exists, which FINORA does not verify."],
            }
        )
        recommended_id = "option_b" if (declared_reserve or 0) >= one_m else "option_a"
        rationale = (
            "Option A is recommended as your immediate milestone to reach 1 month of core liquidity first, before scaling to 3 months (Option B)."
            if recommended_id == "option_a"
            else "Option B is recommended to build full 3-month resilience above your starter buffer."
        )

    else:  # expense_reduction
        target_cat = req.target_category or biggest_cat["category"]
        cat_monthly = round((biggest_cat["amount"] / max(days / 30.0, 1.0)), 2)
        cut_20 = round(cat_monthly * 0.20, 2)
        options.append(
            {
                "id": "option_a",
                "label": f"Option A: Cut {target_cat} by 20%",
                "estimated_cost": f"Saves ~₹{cut_20:,.2f}/month",
                "expected_impact": f"Directly improves monthly net cash flow by ₹{cut_20:,.2f}.",
                "risk": "Low",
                "advantages": ["Highest leverage category in your actual statement", "Immediate monthly cash relief"],
                "disadvantages": ["Requires active weekly tracking on transfers/category"],
                "assumptions": [f"Based on observed {target_cat} average of ₹{cat_monthly:,.2f}/month."],
            }
        )
        options.append(
            {
                "id": "option_b",
                "label": "Option B: Cap Single Discretionary Transfers at ₹2,000",
                "estimated_cost": "Prevents spike-driven deficits",
                "expected_impact": "Addresses the primary cause of negative net cash flow in spike-heavy histories.",
                "risk": "Low",
                "advantages": ["Protects daily routine spending", "Targets the largest cash drain"],
                "disadvantages": ["Requires planning large transfers separately"],
                "assumptions": ["Assumes high-value transfers are discretionary or postponable."],
            }
        )
        options.append(
            {
                "id": "option_c",
                "label": "Option C: Maintain Current Spending Pattern",
                "estimated_cost": "₹0 immediate change",
                "expected_impact": f"Projected {req.horizon_days}-day net remains ₹{pred_net:,.2f}.",
                "risk": stress["risk_level"],
                "advantages": ["No lifestyle adjustment"],
                "disadvantages": ["Does not reduce existing liquidity risk"],
                "assumptions": ["Assumes income and spending patterns continue unchanged."],
            }
        )
        recommended_id = "option_b" if stress["risk_score"] >= 55 else "option_a"
        rationale = (
            "Option B is recommended because high-value transfer spikes drive most of your observed cash-flow strain."
            if recommended_id == "option_b"
            else f"Option A targets your largest category ({target_cat}) for predictable monthly savings."
        )

    return {
        "decision_type": req.decision_type,
        "recommended_option_id": recommended_id,
        "recommendation_summary": rationale,
        "options": options,
        "assumptions": assumptions,
    }
