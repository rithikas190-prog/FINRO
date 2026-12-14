from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import FinancialGoal, User
from ..schemas import FinancialGoalCreate
from ..security import get_current_user
from ..services.digital_twin import build_digital_twin_profile
from ..services.ml_models import generate_cash_flow_forecast

router = APIRouter(prefix="/api/digital-twin", tags=["Digital Twin"])


@router.get("/profile")
def get_twin_profile(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return build_digital_twin_profile(db, current_user.id)


@router.get("/forecast")
def get_twin_forecast(
    horizon_days: int = Query(30, ge=7, le=90),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return generate_cash_flow_forecast(db, current_user.id, horizon_days=horizon_days, persist=True)


@router.post("/goals", status_code=status.HTTP_201_CREATED)
def create_goal(
    payload: FinancialGoalCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    goal = FinancialGoal(
        user_id=current_user.id,
        title=payload.title.strip(),
        target_amount=payload.target_amount,
        current_amount=payload.current_amount,
        target_date=payload.target_date,
        priority=payload.priority,
    )
    db.add(goal)
    db.commit()
    db.refresh(goal)
    return {
        "id": goal.id,
        "title": goal.title,
        "target_amount": goal.target_amount,
        "current_amount": goal.current_amount,
        "priority": goal.priority,
    }


@router.delete("/goals/{goal_id}")
def delete_goal(
    goal_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    goal = db.query(FinancialGoal).filter(FinancialGoal.id == goal_id, FinancialGoal.user_id == current_user.id).first()
    if not goal:
        raise HTTPException(status_code=404, detail="Goal not found")
    db.delete(goal)
    db.commit()
    return {"message": "Goal removed"}
