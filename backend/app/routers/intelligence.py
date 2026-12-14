from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import User
from ..schemas import StressChainRequest
from ..security import get_current_user
from ..services.analytics import compute_financial_stress
from ..services.insights_engine import generate_insights
from ..services.ml_models import detect_anomalies
from ..services.recurring import detect_recurring_payments
from ..services.stress_chain import analyze_stress_chain

router = APIRouter(prefix="/api/intelligence", tags=["Intelligence"])


@router.get("/insights")
def get_insights(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {"insights": generate_insights(db, current_user.id, persist=True)}


@router.get("/anomalies")
def get_anomalies(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return detect_anomalies(db, current_user.id, persist=True)


@router.get("/recurring-payments")
def get_recurring(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {"recurring_payments": detect_recurring_payments(db, current_user.id, persist=True)}


@router.get("/financial-stress")
def get_financial_stress(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return compute_financial_stress(db, current_user.id)


@router.post("/stress-chain")
def post_stress_chain(
    payload: StressChainRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return analyze_stress_chain(
        db=db,
        user_id=current_user.id,
        scenario_key=payload.scenario_key,
        shock_amount=payload.shock_amount,
        delay_days=payload.delay_days,
    )
