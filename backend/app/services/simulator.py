from datetime import timedelta
from typing import Any, Dict, List
import numpy as np
from sqlalchemy.orm import Session

from ..models import ScenarioSimulation, Transaction, UserProfile
from ..schemas import SimulationRequest
from .ml_models import build_daily_series, generate_cash_flow_forecast


def run_simulation(db: Session, user_id: int, req: SimulationRequest) -> Dict[str, Any]:
    """
    Compares the user's real baseline trajectory against a counterfactual scenario
    over 7, 30, 60, or 90 days with full assumption transparency.
    """
    txs = db.query(Transaction).filter(Transaction.user_id == user_id).order_by(Transaction.tx_date.asc()).all()
    profile = db.query(UserProfile).filter(UserProfile.user_id == user_id).first()

    if not txs and req.monthly_income_override is None:
        return {
            "has_data": False,
            "error": "No transaction history found. Import transactions or provide a monthly income override to simulate.",
        }

    baseline_forecast = generate_cash_flow_forecast(db, user_id, horizon_days=req.horizon_days, persist=False)
    daily_hist = build_daily_series(txs) if txs else None

    if daily_hist is not None and len(daily_hist) > 0:
        n_days = len(daily_hist)
        hist_monthly_inc = float(daily_hist["income"].sum()) / max(n_days / 30.0, 1.0)
        base_daily_exp = float(np.mean(np.minimum(daily_hist["expense"].values, np.percentile(daily_hist["expense"].values, 98))))
        observed_net = float(daily_hist["net"].sum())
        last_date = daily_hist["date"].max().date()
    else:
        from datetime import date
        hist_monthly_inc = 0.0
        base_daily_exp = 0.0
        observed_net = 0.0
        last_date = date.today()

    # Starting funds logic (never invent an opening balance)
    if req.opening_balance_override is not None:
        starting_balance = float(req.opening_balance_override)
        balance_source = "User simulation override"
    elif profile and profile.declared_opening_balance is not None:
        starting_balance = float(profile.declared_opening_balance) + observed_net
        balance_source = "Profile opening balance + historical net flow"
    else:
        starting_balance = observed_net
        balance_source = "Transaction-derived net flow (no bank balance entered)"

    # Monthly income logic
    if req.monthly_income_override is not None:
        base_monthly_inc = float(req.monthly_income_override)
        inc_source = "Simulation income override"
    elif profile and profile.declared_monthly_income is not None:
        base_monthly_inc = float(profile.declared_monthly_income)
        inc_source = "Profile declared monthly income"
    else:
        base_monthly_inc = hist_monthly_inc
        inc_source = "Historical observed monthly inflows"

    salary_day = profile.salary_day_of_month if (profile and profile.salary_day_of_month) else 1

    # Simulate day by day
    base_bal = starting_balance
    sim_bal = starting_balance
    timeline: List[Dict[str, Any]] = []
    risk_points: List[Dict[str, Any]] = []

    daily_base_inc = base_monthly_inc / 30.0
    sim_daily_inc = (base_monthly_inc * (1.0 + req.income_change_pct / 100.0)) / 30.0
    sim_daily_exp = base_daily_exp * (1.0 + req.expense_change_pct / 100.0)

    total_base_inc = 0.0
    total_base_exp = 0.0
    total_sim_inc = 0.0
    total_sim_exp = 0.0

    for day_idx in range(1, req.horizon_days + 1):
        cur_date = last_date + timedelta(days=day_idx)

        # Baseline daily flows
        b_inc = daily_base_inc
        b_exp = base_daily_exp

        # Simulated daily flows
        # 1) Income with salary delay or temporary income loss
        if day_idx <= req.temporary_income_loss_days:
            s_inc = 0.0
        elif req.salary_delay_days > 0:
            # Delay pushes expected monthly inflows forward by salary_delay_days
            s_inc = 0.0 if day_idx <= req.salary_delay_days else sim_daily_inc
        else:
            s_inc = sim_daily_inc

        # 2) Expenses: baseline scaled + shocks + EMI + new recurring + purchase + savings allocation
        s_exp = sim_daily_exp
        if day_idx == 1 and req.unexpected_emergency_expense > 0:
            s_exp += req.unexpected_emergency_expense
        if day_idx == req.additional_purchase_day and req.additional_purchase_amount > 0:
            s_exp += req.additional_purchase_amount
        if req.new_emi_monthly > 0 and (day_idx % 30 == 5 or (day_idx == 5 and req.horizon_days < 30)):
            s_exp += req.new_emi_monthly
        if req.new_recurring_payment > 0 and (day_idx % 30 == 10 or (day_idx == 10 and req.horizon_days < 30)):
            s_exp += req.new_recurring_payment
        # Additional monthly savings acts as committed reserve outflow from spendable cash
        s_exp += req.additional_savings_monthly / 30.0

        base_bal += b_inc - b_exp
        sim_bal += s_inc - s_exp

        total_base_inc += b_inc
        total_base_exp += b_exp
        total_sim_inc += s_inc
        total_sim_exp += s_exp

        if sim_bal < 0 and len(risk_points) < 5:
            risk_points.append(
                {
                    "day": day_idx,
                    "date": cur_date.isoformat(),
                    "simulated_balance": round(sim_bal, 2),
                    "reason": "Projected available funds drop below ₹0 under scenario assumptions.",
                }
            )

        timeline.append(
            {
                "day": day_idx,
                "date": cur_date.isoformat(),
                "baseline_balance": round(base_bal, 2),
                "simulated_balance": round(sim_bal, 2),
                "difference": round(sim_bal - base_bal, 2),
                "simulated_income": round(s_inc, 2),
                "simulated_expense": round(s_exp, 2),
            }
        )

    cash_flow_diff = round((total_sim_inc - total_sim_exp) - (total_base_inc - total_base_exp), 2)
    min_sim_bal = round(min(p["simulated_balance"] for p in timeline), 2)
    end_sim_bal = timeline[-1]["simulated_balance"]
    end_base_bal = timeline[-1]["baseline_balance"]

    # Stress classification
    if min_sim_bal < -5000 or cash_flow_diff < -max(base_monthly_inc * 0.5, 5000):
        stress_level = "High"
    elif min_sim_bal < 0 or cash_flow_diff < -1500:
        stress_level = "Elevated"
    elif cash_flow_diff < 0:
        stress_level = "Moderate"
    else:
        stress_level = "Low"

    # Recovery duration estimate: how many days of positive simulated net savings needed to offset the negative shock
    daily_surplus_potential = max(daily_base_inc - base_daily_exp, 50.0)
    if cash_flow_diff < 0:
        recovery_days = int(min(365, round(abs(cash_flow_diff) / daily_surplus_potential)))
    else:
        recovery_days = 0

    assumptions = [
        f"Starting funds source: {balance_source} (₹{starting_balance:,.2f}).",
        f"Monthly income baseline: {inc_source} (₹{base_monthly_inc:,.2f}/month).",
        f"Baseline daily spending: ₹{base_daily_exp:,.2f}/day (98th-pct winsorized historical spend).",
        "If salary delay or temporary income loss is active, income drops to ₹0 during the specified interruption window.",
    ]

    result_payload = {
        "has_data": True,
        "scenario_name": req.scenario_name,
        "horizon_days": req.horizon_days,
        "baseline_summary": {
            "projected_income": round(total_base_inc, 2),
            "projected_expense": round(total_base_exp, 2),
            "ending_balance_estimate": end_base_bal,
        },
        "simulated_summary": {
            "projected_income": round(total_sim_inc, 2),
            "projected_expense": round(total_sim_exp, 2),
            "ending_balance_estimate": end_sim_bal,
            "minimum_balance_estimate": min_sim_bal,
        },
        "cash_flow_difference": cash_flow_diff,
        "savings_impact": round(cash_flow_diff + (req.additional_savings_monthly * (req.horizon_days / 30.0)), 2),
        "stress_level": stress_level,
        "recovery_days_estimate": recovery_days,
        "risk_points": risk_points,
        "timeline": timeline,
        "assumptions": assumptions,
    }

    db.add(
        ScenarioSimulation(
            user_id=user_id,
            scenario_name=req.scenario_name,
            horizon_days=req.horizon_days,
            inputs_json=req.model_dump(),
            results_json={
                "baseline_summary": result_payload["baseline_summary"],
                "simulated_summary": result_payload["simulated_summary"],
                "cash_flow_difference": cash_flow_diff,
                "stress_level": stress_level,
                "recovery_days_estimate": recovery_days,
            },
            stress_level=stress_level,
            recovery_days_estimate=recovery_days,
        )
    )
    db.commit()

    return result_payload
