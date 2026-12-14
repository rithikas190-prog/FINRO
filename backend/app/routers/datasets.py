import json
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from sqlalchemy import desc
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import DatasetImport, Transaction, User
from ..security import get_current_user
from ..services.analytics import compute_health_score, compute_overview
from ..services.ingestion import (
    preview_csv_bytes,
    refresh_user_intelligence,
    replace_dataset_csv_bytes,
)

router = APIRouter(prefix="/api/datasets", tags=["Datasets"])


def _summarize_dataset(db: Session, dataset: DatasetImport) -> Dict[str, Any]:
    txs = (
        db.query(Transaction)
        .filter(Transaction.user_id == dataset.user_id, Transaction.import_id == dataset.id)
        .order_by(Transaction.tx_date.asc(), Transaction.id.asc())
        .all()
    )
    total_income = round(sum(t.amount_inr for t in txs if t.direction == "income"), 2)
    total_expenses = round(sum(t.amount_inr for t in txs if t.direction == "expense"), 2)
    start_date = txs[0].tx_date.isoformat() if txs else None
    end_date = txs[-1].tx_date.isoformat() if txs else None

    return {
        "id": dataset.id,
        "filename": dataset.filename,
        "source_label": dataset.source_label,
        "status": dataset.status,
        "imported_at": dataset.created_at,
        "total_rows_in_file": dataset.total_rows,
        "transaction_count": len(txs),
        "imported_rows": dataset.imported_rows,
        "duplicate_rows_skipped": dataset.duplicate_rows_skipped,
        "invalid_rows_skipped": dataset.invalid_rows_skipped,
        "total_income": total_income,
        "total_expenses": total_expenses,
        "net_cash_flow": round(total_income - total_expenses, 2),
        "date_range": {
            "start": start_date,
            "end": end_date,
        },
    }


def _get_owned_dataset(db: Session, dataset_id: int, user_id: int) -> DatasetImport:
    ds = (
        db.query(DatasetImport)
        .filter(DatasetImport.id == dataset_id, DatasetImport.user_id == user_id)
        .first()
    )
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found")
    return ds


@router.get("")
def list_datasets(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(DatasetImport)
        .filter(DatasetImport.user_id == current_user.id)
        .order_by(desc(DatasetImport.created_at), desc(DatasetImport.id))
        .all()
    )
    return {"datasets": [_summarize_dataset(db, r) for r in rows]}


@router.get("/{dataset_id}")
def get_dataset_detail(
    dataset_id: int,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ds = _get_owned_dataset(db, dataset_id, current_user.id)
    summary = _summarize_dataset(db, ds)

    q = db.query(Transaction).filter(
        Transaction.user_id == current_user.id,
        Transaction.import_id == ds.id,
    )
    total = q.count()
    items = (
        q.order_by(desc(Transaction.tx_date), desc(Transaction.id))
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    all_ds_txs = q.all()
    cat_map: Dict[str, float] = {}
    for t in all_ds_txs:
        if t.direction == "expense":
            cat_map[t.category] = round(cat_map.get(t.category, 0.0) + t.amount_inr, 2)

    return {
        "dataset": summary,
        "category_breakdown": [
            {"category": k, "amount": v}
            for k, v in sorted(cat_map.items(), key=lambda x: x[1], reverse=True)
        ],
        "transactions": {
            "total": total,
            "page": page,
            "page_size": page_size,
            "items": [
                {
                    "id": t.id,
                    "tx_date": t.tx_date.isoformat(),
                    "tx_time": t.tx_time,
                    "direction": t.direction,
                    "description": t.description,
                    "amount_inr": t.amount_inr,
                    "category": t.category,
                    "source": t.source,
                }
                for t in items
            ],
        },
    }


@router.delete("/{dataset_id}")
def delete_dataset(
    dataset_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ds = _get_owned_dataset(db, dataset_id, current_user.id)
    dataset_name = ds.filename

    try:
        deleted_tx_count = (
            db.query(Transaction)
            .filter(Transaction.user_id == current_user.id, Transaction.import_id == ds.id)
            .delete(synchronize_session=False)
        )
        db.delete(ds)
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to delete dataset: {exc}") from exc

    refresh_user_intelligence(db, current_user.id)
    remaining_count = db.query(Transaction).filter(Transaction.user_id == current_user.id).count()

    return {
        "deleted_dataset_id": dataset_id,
        "deleted_dataset_name": dataset_name,
        "deleted_transactions_count": int(deleted_tx_count),
        "remaining_transactions_count": int(remaining_count),
        "updated_overview": compute_overview(db, current_user.id),
        "updated_health_score": compute_health_score(db, current_user.id),
        "message": f"Deleted dataset '{dataset_name}' and its {deleted_tx_count} linked transactions.",
    }


@router.post("/{dataset_id}/replace/preview")
async def preview_replace_dataset(
    dataset_id: int,
    file: UploadFile = File(...),
    column_mapping: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ds = _get_owned_dataset(db, dataset_id, current_user.id)
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are supported")
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded CSV file is empty")
    mapping_dict = json.loads(column_mapping) if column_mapping else None
    try:
        preview = preview_csv_bytes(
            content=content,
            filename=file.filename,
            user_id=current_user.id,
            db=db,
            mapping_override=mapping_dict,
            exclude_import_id=ds.id,
        )
        preview["target_dataset"] = _summarize_dataset(db, ds)
        return preview
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to parse replacement CSV: {exc}") from exc


@router.post("/{dataset_id}/replace")
async def replace_dataset(
    dataset_id: int,
    file: UploadFile = File(...),
    column_mapping: Optional[str] = Form(None),
    source_label: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ds = _get_owned_dataset(db, dataset_id, current_user.id)
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are supported")
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded CSV file is empty")
    mapping_dict = json.loads(column_mapping) if column_mapping else None

    try:
        result = replace_dataset_csv_bytes(
            dataset=ds,
            content=content,
            filename=file.filename,
            user_id=current_user.id,
            db=db,
            mapping_override=mapping_dict,
            source_label=source_label,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to replace dataset: {exc}") from exc

    return {
        **result,
        "dataset": _summarize_dataset(db, ds),
        "updated_overview": compute_overview(db, current_user.id),
        "updated_health_score": compute_health_score(db, current_user.id),
    }
