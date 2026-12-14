from fastapi import APIRouter, Depends
from sqlalchemy import asc
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import ChatHistory, User
from ..schemas import AssistantQueryRequest
from ..security import get_current_user
from ..services.chatbot import process_chat_query

router = APIRouter(prefix="/api/assistant", tags=["AI Assistant"])


@router.post("/query")
def query_assistant(
    payload: AssistantQueryRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return process_chat_query(db, current_user.id, payload.query)


@router.get("/history")
def get_chat_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(ChatHistory)
        .filter(ChatHistory.user_id == current_user.id)
        .order_by(asc(ChatHistory.created_at), asc(ChatHistory.id))
        .limit(60)
        .all()
    )
    return {
        "messages": [
            {
                "id": r.id,
                "role": r.role,
                "message": r.message,
                "calculation_notes": r.calculation_notes,
                "created_at": r.created_at,
            }
            for r in rows
        ]
    }
