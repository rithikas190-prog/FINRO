from fastapi import APIRouter, Depends
from sqlalchemy import desc
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import ScenarioSimulation, User
from ..schemas import SimulationRequest
from ..security import get_current_user
from ..services.simulator import run_simulation

router = APIRouter(prefix="/api/simulation", tags=["Simulation"])


@router.post("/run")
def execute_simulation(
    payload: SimulationRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return run_simulation(db, current_user.id, payload)


@router.get("/history")
def get_simulation_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(ScenarioSimulation)
        .filter(ScenarioSimulation.user_id == current_user.id)
        .order_by(desc(ScenarioSimulation.created_at))
        .limit(20)
        .all()
    )
    return {
        "history": [
            {
                "id": r.id,
                "scenario_name": r.scenario_name,
                "horizon_days": r.horizon_days,
                "stress_level": r.stress_level,
                "recovery_days_estimate": r.recovery_days_estimate,
                "inputs": r.inputs_json,
                "results": r.results_json,
                "created_at": r.created_at,
            }
            for r in rows
        ]
    }
