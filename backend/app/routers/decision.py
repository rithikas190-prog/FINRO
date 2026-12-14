from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import User
from ..schemas import DecisionAnalyzeRequest
from ..security import get_current_user
from ..services.decision_engine import analyze_decision

router = APIRouter(prefix="/api/decision", tags=["Decision Intelligence"])


@router.post("/analyze")
def post_decision_analyze(
    payload: DecisionAnalyzeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return analyze_decision(db, current_user.id, payload)
