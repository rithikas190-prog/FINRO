import hashlib
import io
from datetime import date, datetime
from typing import Any, Dict, List, Optional, Tuple
import pandas as pd
from dateutil import parser as date_parser
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..models import DatasetImport, FinancialForecast, FinancialInsight, RecurringPayment, Transaction
from .categorizer import (
    classify_transaction,
    load_user_category_memory,
    normalize_description,
    train_and_evaluate_categorizer,
)

DATE_SYNONYMS = ["date", "tx_date", "transaction_date", "txn_date", "posted_date"]
TIME_SYNONYMS = ["time", "tx_time", "transaction_time", "txn_time"]
DIRECTION_SYNONYMS = ["direction", "type", "transaction_type", "tx_type", "dr_cr", "flow"]
DESCRIPTION_SYNONYMS = ["description", "narration", "merchant", "details", "particulars", "memo", "title"]
AMOUNT_SYNONYMS = ["amount_inr", "amount", "amt", "value", "inr", "transaction_amount"]
CATEGORY_SYNONYMS = ["category", "cat", "tag", "group"]
SOURCE_SYNONYMS = ["source", "account", "payment_app", "channel"]


def infer_column_mapping(columns: List[str]) -> Dict[str, Optional[str]]:
    lower_map = {c.lower().strip(): c for c in columns}

    def pick(synonyms: List[str]) -> Optional[str]:
        for syn in synonyms:
            if syn in lower_map:
                return lower_map[syn]
        for col_low, orig in lower_map.items():
            if any(syn in col_low for syn in synonyms):
                return orig
        return None

    return {
        "date": pick(DATE_SYNONYMS) or (columns[0] if columns else ""),
        "time": pick(TIME_SYNONYMS),
        "direction": pick(DIRECTION_SYNONYMS) or "",
        "description": pick(DESCRIPTION_SYNONYMS) or "",
        "amount": pick(AMOUNT_SYNONYMS) or "",
        "category": pick(CATEGORY_SYNONYMS),
        "source": pick(SOURCE_SYNONYMS),
    }


def _standardize_direction(raw_val: Any) -> Optional[str]:
    val = str(raw_val or "").strip().lower()
    if val in ("income", "credit", "cr", "inflow", "received", "deposit", "+"):
        return "income"
    if val in ("expense", "debit", "dr", "outflow", "spent", "paid", "withdrawal", "-"):
        return "expense"
    return None


def _parse_date(raw_val: Any) -> Optional[date]:
    if raw_val is None or (isinstance(raw_val, float) and pd.isna(raw_val)):
        return None
    text = str(raw_val).strip()
    if not text:
        return None
    try:
        return date_parser.parse(text, dayfirst=False).date()
    except (ValueError, TypeError, OverflowError):
        return None


def _parse_amount(raw_val: Any) -> Optional[float]:
    if raw_val is None or (isinstance(raw_val, float) and pd.isna(raw_val)):
        return None
    text = str(raw_val).strip().replace(",", "").replace("₹", "").replace("INR", "").strip()
    if not text:
        return None
    try:
        amt = float(text)
        if amt <= 0 or pd.isna(amt):
            return None
        return round(amt, 2)
    except ValueError:
        return None


def make_fingerprint(
    user_id: int,
    tx_date: date,
    tx_time: Optional[str],
    direction: str,
    normalized_desc: str,
    amount_inr: float,
) -> str:
    raw = f"{user_id}|{tx_date.isoformat()}|{(tx_time or '').strip().lower()}|{direction}|{normalized_desc}|{amount_inr:.2f}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _parse_dataframe_rows(
    df: pd.DataFrame,
    mapping: Dict[str, Optional[str]],
    user_id: int,
    existing_fingerprints: set,
    default_source: str = "CSV Import",
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], int]:
    """
    Returns (valid_unique_rows, validation_errors, duplicate_count).
    Does NOT silently alter amounts or dates.
    """
    valid_rows: List[Dict[str, Any]] = []
    errors: List[Dict[str, Any]] = []
    seen_fps = set(existing_fingerprints)
    duplicate_count = 0

    date_col = mapping.get("date")
    time_col = mapping.get("time")
    dir_col = mapping.get("direction")
    desc_col = mapping.get("description")
    amt_col = mapping.get("amount")
    cat_col = mapping.get("category")
    src_col = mapping.get("source")

    required_missing = [
        name for name, col in [("date", date_col), ("direction", dir_col), ("description", desc_col), ("amount", amt_col)]
        if not col or col not in df.columns
    ]
    if required_missing:
        errors.append({"row": 0, "error": f"Missing required mapped columns: {', '.join(required_missing)}"})
        return [], errors, 0

    for idx, row in df.iterrows():
        row_num = int(idx) + 2  # 1-indexed + header
        parsed_date = _parse_date(row.get(date_col))
        if parsed_date is None:
            errors.append({"row": row_num, "error": f"Invalid or missing date: {row.get(date_col)}"})
            continue

        parsed_amt = _parse_amount(row.get(amt_col))
        if parsed_amt is None:
            errors.append({"row": row_num, "error": f"Invalid or non-positive amount: {row.get(amt_col)}"})
            continue

        parsed_dir = _standardize_direction(row.get(dir_col))
        if parsed_dir is None:
            errors.append({"row": row_num, "error": f"Unrecognized direction/type: {row.get(dir_col)}"})
            continue

        raw_desc = str(row.get(desc_col) if pd.notna(row.get(desc_col)) else "").strip()
        if not raw_desc:
            raw_desc = "Unspecified transaction"
        norm_desc = normalize_description(raw_desc)

        raw_time = str(row.get(time_col)).strip() if time_col and time_col in df.columns and pd.notna(row.get(time_col)) else None
        raw_cat = str(row.get(cat_col)).strip() if cat_col and cat_col in df.columns and pd.notna(row.get(cat_col)) else None
        raw_src = str(row.get(src_col)).strip() if src_col and src_col in df.columns and pd.notna(row.get(src_col)) else default_source

        fp = make_fingerprint(user_id, parsed_date, raw_time, parsed_dir, norm_desc, parsed_amt)
        if fp in seen_fps:
            duplicate_count += 1
            continue
        seen_fps.add(fp)

        valid_rows.append(
            {
                "tx_date": parsed_date,
                "tx_time": raw_time,
                "direction": parsed_dir,
                "description": raw_desc[:255],
                "normalized_description": norm_desc[:255],
                "amount_inr": parsed_amt,
                "raw_category": raw_cat,
                "source": (raw_src or default_source)[:120],
                "fingerprint": fp,
            }
        )

    return valid_rows, errors, duplicate_count


def _get_existing_fingerprints(db: Session, user_id: int, exclude_import_id: Optional[int] = None) -> set:
    q = db.query(Transaction.fingerprint).filter(Transaction.user_id == user_id)
    if exclude_import_id is not None:
        q = q.filter(or_(Transaction.import_id != exclude_import_id, Transaction.import_id.is_(None)))
    return {r[0] for r in q.all()}


def preview_csv_bytes(
    content: bytes,
    filename: str,
    user_id: int,
    db: Session,
    mapping_override: Optional[Dict[str, Optional[str]]] = None,
    exclude_import_id: Optional[int] = None,
) -> Dict[str, Any]:
    df = pd.read_csv(io.BytesIO(content))
    columns = [str(c) for c in df.columns]
    mapping = mapping_override or infer_column_mapping(columns)

    existing_fps = _get_existing_fingerprints(db, user_id, exclude_import_id=exclude_import_id)
    valid_rows, errors, dup_count = _parse_dataframe_rows(df, mapping, user_id, existing_fps)

    generic_count = sum(1 for r in valid_rows if r["normalized_description"] == "personal transfer")
    generic_pct = round((generic_count / len(valid_rows)) * 100, 1) if valid_rows else 0.0

    coverage_warnings = [
        "UPI/Google Pay statement exports may omit cash spending, card/net-banking transactions, and opening/closing bank balances.",
        "Transaction-derived net cash flow is not a verified bank account balance.",
    ]
    if generic_pct > 50:
        coverage_warnings.append(
            f"{generic_pct}% of valid transactions carry generic 'Personal transfer' descriptions without merchant sub-details; "
            "categorization marks them as 'Personal Transfers' until you relabel specific transfers."
        )

    sample_preview = df.head(10).fillna("").to_dict(orient="records")

    return {
        "filename": filename,
        "total_rows": int(len(df)),
        "columns": columns,
        "suggested_mapping": mapping,
        "valid_new_rows": len(valid_rows),
        "duplicate_rows_detected": dup_count,
        "invalid_rows_detected": len(errors),
        "validation_errors": errors[:25],
        "date_range": {
            "start": min(r["tx_date"] for r in valid_rows).isoformat() if valid_rows else None,
            "end": max(r["tx_date"] for r in valid_rows).isoformat() if valid_rows else None,
        },
        "coverage_warnings": coverage_warnings,
        "sample_rows": sample_preview,
    }


def import_csv_bytes(
    content: bytes,
    filename: str,
    user_id: int,
    db: Session,
    mapping_override: Optional[Dict[str, Optional[str]]] = None,
    source_label: str = "Google Pay statement",
) -> Dict[str, Any]:
    df = pd.read_csv(io.BytesIO(content))
    columns = [str(c) for c in df.columns]
    mapping = mapping_override or infer_column_mapping(columns)

    existing_fps = {
        r[0] for r in db.query(Transaction.fingerprint).filter(Transaction.user_id == user_id).all()
    }
    valid_rows, errors, dup_count = _parse_dataframe_rows(
        df, mapping, user_id, existing_fps, default_source=source_label
    )

    import_record = DatasetImport(
        user_id=user_id,
        filename=filename[:255],
        source_label=source_label[:120],
        total_rows=int(len(df)),
        imported_rows=len(valid_rows),
        duplicate_rows_skipped=dup_count,
        invalid_rows_skipped=len(errors),
        column_mapping=mapping,
        validation_errors=errors[:50],
        status="completed" if valid_rows or dup_count > 0 else "failed",
    )
    db.add(import_record)
    db.flush()

    user_memory = load_user_category_memory(db, user_id)
    eval_info = train_and_evaluate_categorizer(db, user_id)
    ml_model = eval_info.get("model")

    for row in valid_rows:
        cat, conf, method, merchant = classify_transaction(
            description=row["description"],
            direction=row["direction"],
            raw_category=row["raw_category"],
            user_memory=user_memory,
            ml_model=ml_model,
        )
        db.add(
            Transaction(
                user_id=user_id,
                import_id=import_record.id,
                tx_date=row["tx_date"],
                tx_time=row["tx_time"],
                direction=row["direction"],
                description=row["description"],
                normalized_description=row["normalized_description"],
                merchant=merchant,
                amount_inr=row["amount_inr"],
                category=cat,
                category_confidence=conf,
                categorization_method=method,
                user_corrected=False,
                source=row["source"],
                fingerprint=row["fingerprint"],
            )
        )

    db.commit()

    return {
        "import_id": import_record.id,
        "filename": filename,
        "total_rows": int(len(df)),
        "imported_rows": len(valid_rows),
        "duplicate_rows_skipped": dup_count,
        "invalid_rows_skipped": len(errors),
        "validation_errors": errors[:25],
        "status": import_record.status,
    }


def refresh_user_intelligence(db: Session, user_id: int) -> None:
    """
    Recalculates or clears derived intelligence tables (anomalies, recurring payments,
    insights, forecasts) after dataset deletion or replacement.
    """
    from .insights_engine import generate_insights
    from .ml_models import detect_anomalies, generate_cash_flow_forecast
    from .recurring import detect_recurring_payments

    remaining = db.query(Transaction.id).filter(Transaction.user_id == user_id).count()
    if remaining == 0:
        db.query(RecurringPayment).filter(RecurringPayment.user_id == user_id).delete()
        db.query(FinancialInsight).filter(FinancialInsight.user_id == user_id).delete()
        db.query(FinancialForecast).filter(FinancialForecast.user_id == user_id).delete()
        db.commit()
        return

    detect_anomalies(db, user_id, persist=True)
    detect_recurring_payments(db, user_id, persist=True)
    generate_insights(db, user_id, persist=True)
    generate_cash_flow_forecast(db, user_id, horizon_days=30, persist=True)


def replace_dataset_csv_bytes(
    dataset: DatasetImport,
    content: bytes,
    filename: str,
    user_id: int,
    db: Session,
    mapping_override: Optional[Dict[str, Optional[str]]] = None,
    source_label: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Atomically replaces an existing DatasetImport and ONLY its linked transactions.
    Checks duplicates against other datasets/manual transactions and within the new CSV.
    """
    df = pd.read_csv(io.BytesIO(content))
    columns = [str(c) for c in df.columns]
    mapping = mapping_override or infer_column_mapping(columns)
    effective_source = (source_label or dataset.source_label or "CSV Import")[:120]

    existing_fps = _get_existing_fingerprints(db, user_id, exclude_import_id=dataset.id)
    valid_rows, errors, dup_count = _parse_dataframe_rows(
        df, mapping, user_id, existing_fps, default_source=effective_source
    )

    if not valid_rows and errors:
        raise ValueError(
            f"Replacement CSV has 0 valid rows ({len(errors)} validation errors). Existing dataset was left untouched."
        )

    user_memory = load_user_category_memory(db, user_id)
    eval_info = train_and_evaluate_categorizer(db, user_id)
    ml_model = eval_info.get("model")

    try:
        removed_count = (
            db.query(Transaction)
            .filter(Transaction.user_id == user_id, Transaction.import_id == dataset.id)
            .delete(synchronize_session=False)
        )

        dataset.filename = filename[:255]
        dataset.source_label = effective_source
        dataset.total_rows = int(len(df))
        dataset.imported_rows = len(valid_rows)
        dataset.duplicate_rows_skipped = dup_count
        dataset.invalid_rows_skipped = len(errors)
        dataset.column_mapping = mapping
        dataset.validation_errors = errors[:50]
        dataset.status = "completed" if valid_rows or dup_count > 0 else "empty"

        for row in valid_rows:
            cat, conf, method, merchant = classify_transaction(
                description=row["description"],
                direction=row["direction"],
                raw_category=row["raw_category"],
                user_memory=user_memory,
                ml_model=ml_model,
            )
            db.add(
                Transaction(
                    user_id=user_id,
                    import_id=dataset.id,
                    tx_date=row["tx_date"],
                    tx_time=row["tx_time"],
                    direction=row["direction"],
                    description=row["description"],
                    normalized_description=row["normalized_description"],
                    merchant=merchant,
                    amount_inr=row["amount_inr"],
                    category=cat,
                    category_confidence=conf,
                    categorization_method=method,
                    user_corrected=False,
                    source=row["source"],
                    fingerprint=row["fingerprint"],
                )
            )

        db.commit()
    except Exception:
        db.rollback()
        raise

    refresh_user_intelligence(db, user_id)

    return {
        "dataset_id": dataset.id,
        "filename": dataset.filename,
        "source_label": dataset.source_label,
        "previous_transactions_removed": int(removed_count),
        "total_rows": int(len(df)),
        "imported_rows": len(valid_rows),
        "duplicate_rows_skipped": dup_count,
        "invalid_rows_skipped": len(errors),
        "validation_errors": errors[:25],
        "status": dataset.status,
    }
