import json
from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import desc, or_
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import DatasetImport, Transaction, User
from ..schemas import TransactionCreate, TransactionOut, TransactionUpdate
from ..security import get_current_user
from ..services.categorizer import (
    STANDARD_CATEGORIES,
    classify_transaction,
    load_user_category_memory,
    normalize_description,
    record_user_correction,
    train_and_evaluate_categorizer,
)
from ..services.ingestion import import_csv_bytes, make_fingerprint, preview_csv_bytes

router = APIRouter(prefix="/api/transactions", tags=["Transactions"])


@router.get("/categories")
def list_categories(current_user: User = Depends(get_current_user)):
    return {"categories": STANDARD_CATEGORIES}


@router.get("/categorizer-status")
def categorizer_status(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    info = train_and_evaluate_categorizer(db, current_user.id)
    info.pop("model", None)
    return info


@router.get("/imports")
def list_imports(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(DatasetImport)
        .filter(DatasetImport.user_id == current_user.id)
        .order_by(desc(DatasetImport.created_at))
        .limit(25)
        .all()
    )
    return {
        "imports": [
            {
                "id": r.id,
                "filename": r.filename,
                "source_label": r.source_label,
                "total_rows": r.total_rows,
                "imported_rows": r.imported_rows,
                "duplicate_rows_skipped": r.duplicate_rows_skipped,
                "invalid_rows_skipped": r.invalid_rows_skipped,
                "status": r.status,
                "created_at": r.created_at,
            }
            for r in rows
        ]
    }


@router.post("/import/preview")
async def preview_import(
    file: UploadFile = File(...),
    column_mapping: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are supported")
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded CSV file is empty")
    mapping_dict = json.loads(column_mapping) if column_mapping else None
    try:
        return preview_csv_bytes(content, file.filename, current_user.id, db, mapping_dict)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to parse CSV: {exc}") from exc


@router.post("/import")
async def execute_import(
    file: UploadFile = File(...),
    column_mapping: Optional[str] = Form(None),
    source_label: str = Form("Google Pay statement"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are supported")
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded CSV file is empty")
    mapping_dict = json.loads(column_mapping) if column_mapping else None
    try:
        return import_csv_bytes(content, file.filename, current_user.id, db, mapping_dict, source_label)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to import CSV: {exc}") from exc


@router.post("/import-starter")
def import_starter_dataset(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    path = settings.STARTER_DATASET_PATH
    if not path.exists():
        raise HTTPException(status_code=404, detail="Starter dataset file data/finora_bank_statement_dataset.csv not found")
    content = path.read_bytes()
    return import_csv_bytes(
        content=content,
        filename=path.name,
        user_id=current_user.id,
        db=db,
        source_label="Google Pay statement",
    )


@router.get("")
def list_transactions(
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    search: Optional[str] = None,
    category: Optional[str] = None,
    direction: Optional[str] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    anomalies_only: bool = False,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(Transaction).filter(Transaction.user_id == current_user.id)
    if search:
        like = f"%{search.strip()}%"
        q = q.filter(or_(Transaction.description.ilike(like), Transaction.merchant.ilike(like), Transaction.category.ilike(like)))
    if category:
        q = q.filter(Transaction.category == category)
    if direction:
        q = q.filter(Transaction.direction == direction)
    if start_date:
        q = q.filter(Transaction.tx_date >= start_date)
    if end_date:
        q = q.filter(Transaction.tx_date <= end_date)
    if anomalies_only:
        q = q.filter(Transaction.is_anomaly.is_(True))

    total = q.count()
    items = (
        q.order_by(desc(Transaction.tx_date), desc(Transaction.id))
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "items": [
            TransactionOut(
                id=t.id,
                tx_date=t.tx_date,
                tx_time=t.tx_time,
                direction=t.direction,
                description=t.description,
                merchant=t.merchant,
                amount_inr=t.amount_inr,
                category=t.category,
                category_confidence=t.category_confidence,
                categorization_method=t.categorization_method,
                user_corrected=t.user_corrected,
                source=t.source,
                is_anomaly=t.is_anomaly,
                anomaly_reason=t.anomaly_reason,
                created_at=t.created_at,
            )
            for t in items
        ],
    }


@router.post("", response_model=TransactionOut, status_code=status.HTTP_201_CREATED)
def create_transaction(
    payload: TransactionCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    norm = normalize_description(payload.description)
    user_mem = load_user_category_memory(db, current_user.id)
    cat, conf, method, merchant = classify_transaction(
        description=payload.description,
        direction=payload.direction,
        raw_category=payload.category,
        user_memory=user_mem,
    )
    if payload.category and payload.category in STANDARD_CATEGORIES:
        cat = payload.category
        conf = 1.0
        method = "user_specified"

    fp = make_fingerprint(current_user.id, payload.tx_date, payload.tx_time, payload.direction, norm, payload.amount_inr)
    tx = Transaction(
        user_id=current_user.id,
        tx_date=payload.tx_date,
        tx_time=payload.tx_time,
        direction=payload.direction,
        description=payload.description.strip(),
        normalized_description=norm,
        merchant=merchant,
        amount_inr=round(payload.amount_inr, 2),
        category=cat,
        category_confidence=conf,
        categorization_method=method,
        user_corrected=bool(payload.category),
        source=payload.source,
        fingerprint=fp,
    )
    db.add(tx)
    db.commit()
    db.refresh(tx)
    return TransactionOut(
        id=tx.id,
        tx_date=tx.tx_date,
        tx_time=tx.tx_time,
        direction=tx.direction,
        description=tx.description,
        merchant=tx.merchant,
        amount_inr=tx.amount_inr,
        category=tx.category,
        category_confidence=tx.category_confidence,
        categorization_method=tx.categorization_method,
        user_corrected=tx.user_corrected,
        source=tx.source,
        is_anomaly=tx.is_anomaly,
        anomaly_reason=tx.anomaly_reason,
        created_at=tx.created_at,
    )


@router.put("/{tx_id}", response_model=TransactionOut)
def update_transaction(
    tx_id: int,
    payload: TransactionUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tx = db.query(Transaction).filter(Transaction.id == tx_id, Transaction.user_id == current_user.id).first()
    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found")

    if payload.tx_date is not None:
        tx.tx_date = payload.tx_date
    if payload.tx_time is not None:
        tx.tx_time = payload.tx_time
    if payload.direction is not None:
        tx.direction = payload.direction
    if payload.description is not None:
        tx.description = payload.description.strip()
        tx.normalized_description = normalize_description(tx.description)
    if payload.amount_inr is not None:
        tx.amount_inr = round(payload.amount_inr, 2)
    if payload.category is not None:
        if payload.category not in STANDARD_CATEGORIES:
            raise HTTPException(status_code=400, detail=f"Category must be one of: {', '.join(STANDARD_CATEGORIES)}")
        tx.category = payload.category
        tx.category_confidence = 1.0
        tx.categorization_method = "user_corrected"
        tx.user_corrected = True
        if tx.normalized_description != "personal transfer":
            record_user_correction(db, current_user.id, tx.direction, tx.description, payload.category)

    tx.fingerprint = make_fingerprint(
        current_user.id, tx.tx_date, tx.tx_time, tx.direction, tx.normalized_description, tx.amount_inr
    )
    db.commit()
    db.refresh(tx)
    return TransactionOut(
        id=tx.id,
        tx_date=tx.tx_date,
        tx_time=tx.tx_time,
        direction=tx.direction,
        description=tx.description,
        merchant=tx.merchant,
        amount_inr=tx.amount_inr,
        category=tx.category,
        category_confidence=tx.category_confidence,
        categorization_method=tx.categorization_method,
        user_corrected=tx.user_corrected,
        source=tx.source,
        is_anomaly=tx.is_anomaly,
        anomaly_reason=tx.anomaly_reason,
        created_at=tx.created_at,
    )


@router.delete("/{tx_id}")
def delete_transaction(
    tx_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tx = db.query(Transaction).filter(Transaction.id == tx_id, Transaction.user_id == current_user.id).first()
    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found")
    db.delete(tx)
    db.commit()
    return {"message": "Transaction deleted"}
