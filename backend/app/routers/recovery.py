from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import desc
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import RecoveryPlan, User
from ..schemas import RecoveryGenerateRequest
from ..security import get_current_user
from ..services.recovery_engine import generate_recovery_plan

router = APIRouter(prefix="/api/recovery", tags=["Recovery Intelligence"])


@router.post("/generate")
def post_recovery_generate(
    payload: RecoveryGenerateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return generate_recovery_plan(
        db=db,
        user_id=current_user.id,
        focus_goal=payload.focus_goal,
        target_weekly_reduction_inr=payload.target_weekly_reduction_inr,
        persist=True,
    )


@router.get("/plan")
def get_recovery_plan(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    plan = (
        db.query(RecoveryPlan)
        .filter(RecoveryPlan.user_id == current_user.id)
        .order_by(desc(RecoveryPlan.created_at))
        .first()
    )
    if not plan:
        return generate_recovery_plan(db, current_user.id, persist=True)

    return {
        "has_data": True,
        "plan_id": plan.id,
        "issue_summary": plan.issue_summary,
        "root_cause": plan.root_cause,
        "progress_percent": plan.progress_percent,
        "recommendations": plan.recommendations_json,
        "roadmap": plan.roadmap_json,
        "disclaimer": "FINORA AI is an analytical decision-support tool, not a certified financial advisor.",
    }


@router.post("/plan/{plan_id}/toggle-week/{week_index}")
def toggle_roadmap_week(
    plan_id: int,
    week_index: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    plan = db.query(RecoveryPlan).filter(RecoveryPlan.id == plan_id, RecoveryPlan.user_id == current_user.id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Recovery plan not found")
    roadmap = list(plan.roadmap_json or [])
    if week_index < 0 or week_index >= len(roadmap):
        raise HTTPException(status_code=400, detail="Invalid week index")

    updated = []
    for idx, step in enumerate(roadmap):
        item = dict(step)
        if idx == week_index:
            item["completed"] = not bool(item.get("completed", False))
        updated.append(item)

    done_count = sum(1 for s in updated if s.get("completed"))
    plan.roadmap_json = updated
    plan.progress_percent = round((done_count / max(len(updated), 1)) * 100.0, 1)
    db.commit()
    return {
        "plan_id": plan.id,
        "progress_percent": plan.progress_percent,
        "roadmap": updated,
    }
