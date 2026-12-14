import re
from typing import Dict, List, Optional, Tuple
from sqlalchemy.orm import Session
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score, f1_score

from ..models import Transaction, TransactionCategory

STANDARD_CATEGORIES = [
    "Food",
    "Transport",
    "Shopping",
    "Bills",
    "Education",
    "Entertainment",
    "Healthcare",
    "Personal Transfers",
    "Income",
    "Savings",
    "Other",
]

MERCHANT_RULES: List[Tuple[str, str, str, float]] = [
    # (regex pattern, category, canonical merchant, confidence)
    (r"(swiggy|zomato|eats|dominos|pizza|burger|kfc|mcdonald|starbucks|cafe|coffee|bakery|restaurant|biryani|blinkit|zepto|instamart|bigbasket|dunzo)", "Food", "", 0.94),
    (r"(airtel|jio|vodafone|\bvi\b|bsnl|prepaid|postpaid|recharge|electricity|bescom|tata\s*power|msedcl|water\s*bill|gas\s*bill|indane|bharatgas|broadband|wifi|fiber|dth|tataplay)", "Bills", "", 0.93),
    (r"(netflix|spotify|prime\s*video|hotstar|disney|youtube|bookmyshow|\bpvr\b|\binox\b|gaming|steam|playstation)", "Entertainment", "", 0.91),
    (r"(flipkart|amazon|myntra|ajio|nykaa|meesho|croma|reliance\s*digital|dmart|decathlon|ikea|shopping|mall|store)", "Shopping", "", 0.92),
    (r"(ixigo|makemytrip|goibibo|yatra|uber|ola|rapido|irctc|redbus|indigo|air\s*india|vistara|metro|bmrc|dmrc|fastag|toll|petrol|diesel|hpcl|bpcl|iocl|shell)", "Transport", "", 0.93),
    (r"(apollo|pharma|1mg|pharmeasy|netmeds|medplus|hospital|clinic|doctor|diagnostic|lal\s*path|thyrocare|health|medical)", "Healthcare", "", 0.92),
    (r"(udemy|coursera|\bedx\b|school|college|university|tuition|exam|books|ncert|stationery|course)", "Education", "", 0.90),
    (r"(zerodha|groww|upstox|kuvera|\bcoin\b|mutual\s*fund|\bsip\b|\bppf\b|\bnps\b|fixed\s*deposit|savings|rd\s*installment)", "Savings", "", 0.92),
    (r"(salary|payroll|stipend|dividend|interest\s*credit|refund|cashback)", "Income", "", 0.93),
]


def normalize_description(text: str) -> str:
    cleaned = re.sub(r"\s+", " ", (text or "").strip())
    return cleaned.lower()


def extract_merchant(description: str) -> Optional[str]:
    desc = (description or "").strip()
    if not desc:
        return None
    low = desc.lower()
    if low == "personal transfer":
        return "Personal transfer"
    # Clean suffixes like FlipkartInternetPvtLtd -> Flipkart, AirtelPrepaid -> AirtelPrepaid
    if "flipkart" in low:
        return "Flipkart"
    if "swiggy" in low:
        return "Swiggy"
    if "airtel" in low:
        return "AirtelPrepaid"
    if "makemytrip" in low:
        return "MakeMyTrip"
    if "ixigo" in low:
        return "ixigo"
    return desc[:80]


def classify_transaction(
    description: str,
    direction: str,
    raw_category: Optional[str] = None,
    user_memory: Optional[Dict[str, str]] = None,
    ml_model: Optional[Tuple[TfidfVectorizer, LogisticRegression]] = None,
) -> Tuple[str, float, str, Optional[str]]:
    """
    Hybrid categorization pipeline:
    1. User-corrected description memory
    2. Explicit merchant/keyword rules
    3. Trained TF-IDF + LogisticRegression classifier (only when trained on real labeled data)
    4. Direction-aware fallback (Income vs Personal Transfers / Other)
    """
    norm = normalize_description(description)
    merchant = extract_merchant(description)

    # 1. User memory lookup (keyed by "direction|normalized_description" or normalized_description)
    if user_memory:
        key_dir = f"{direction}|{norm}"
        if key_dir in user_memory:
            return user_memory[key_dir], 0.98, "user_memory", merchant
        if norm in user_memory and norm != "personal transfer":
            return user_memory[norm], 0.96, "user_memory", merchant

    # 2. Explicit merchant & keyword rules
    for pattern, rule_cat, _, conf in MERCHANT_RULES:
        if re.search(pattern, norm):
            # Refunds/credits from shopping merchants (like FlipkartPayments income) should be Income
            if direction == "income" and rule_cat != "Income":
                return "Income", 0.89, "rule_income_refund", merchant
            return rule_cat, conf, "rule_merchant", merchant

    # 3. Respect non-generic incoming CSV category if valid
    if raw_category:
        raw_clean = raw_category.strip()
        if raw_clean in STANDARD_CATEGORIES and raw_clean not in ("Other",):
            return raw_clean, 0.85, "dataset_label", merchant

    # 4. ML classifier (only for non-generic text if trained)
    if ml_model is not None and norm != "personal transfer":
        vec, clf = ml_model
        X = vec.transform([f"{direction} {norm}"])
        probs = clf.predict_proba(X)[0]
        best_idx = int(probs.argmax())
        best_prob = float(probs[best_idx])
        pred_cat = str(clf.classes_[best_idx])
        if best_prob >= 0.55:
            return pred_cat, round(best_prob, 3), "ml_tfidf_logreg", merchant

    # 5. Direction-aware transparent fallback
    if direction == "income":
        return "Income", 0.86, "direction_fallback", merchant
    if "personal transfer" in norm or "transfer" in norm or "upi" in norm:
        return "Personal Transfers", 0.62, "generic_transfer_fallback", merchant
    return "Other", 0.45, "fallback", merchant


def load_user_category_memory(db: Session, user_id: int) -> Dict[str, str]:
    rows = db.query(TransactionCategory).filter(TransactionCategory.user_id == user_id).all()
    return {row.pattern: row.category for row in rows}


def record_user_correction(db: Session, user_id: int, direction: str, description: str, new_category: str) -> None:
    norm = normalize_description(description)
    key = f"{direction}|{norm}"
    existing = (
        db.query(TransactionCategory)
        .filter(TransactionCategory.user_id == user_id, TransactionCategory.pattern == key)
        .first()
    )
    if existing:
        existing.category = new_category
        existing.hit_count += 1
    else:
        db.add(TransactionCategory(user_id=user_id, pattern=key, category=new_category, hit_count=1))


def train_and_evaluate_categorizer(db: Session, user_id: int) -> Dict:
    """
    Trains TF-IDF + LogisticRegression ONLY on real user transactions that have
    non-generic, non-fallback labels (user_corrected or rule/dataset labeled non-generic).
    Never fabricates synthetic samples or inflated metrics.
    """
    txs = db.query(Transaction).filter(Transaction.user_id == user_id).all()
    labeled_texts: List[str] = []
    labeled_targets: List[str] = []

    for tx in txs:
        is_reliable = (
            tx.user_corrected
            or tx.categorization_method in ("rule_merchant", "rule_income_refund", "user_memory")
        )
        if is_reliable and tx.category in STANDARD_CATEGORIES:
            labeled_texts.append(f"{tx.direction} {tx.normalized_description}")
            labeled_targets.append(tx.category)

    unique_classes = sorted(set(labeled_targets))
    if len(labeled_texts) < 12 or len(unique_classes) < 2:
        return {
            "status": "insufficient_labeled_data",
            "labeled_sample_count": len(labeled_texts),
            "distinct_categories": len(unique_classes),
            "total_transactions": len(txs),
            "accuracy": None,
            "f1_weighted": None,
            "note": (
                "Insufficient diverse labeled merchant/user-corrected records for statistically valid ML cross-evaluation. "
                "Hybrid rule-based + user-memory categorization is active."
            ),
            "model": None,
        }

    # Check if every class has at least 2 samples for stratified split
    class_counts = {c: labeled_targets.count(c) for c in unique_classes}
    can_stratify = all(cnt >= 2 for cnt in class_counts.values()) and len(labeled_texts) >= 15

    vec = TfidfVectorizer(ngram_range=(1, 2), min_df=1, max_features=500)
    X_all = vec.fit_transform(labeled_texts)

    if can_stratify:
        X_train, X_test, y_train, y_test = train_test_split(
            X_all, labeled_targets, test_size=0.25, random_state=42, stratify=labeled_targets
        )
        eval_clf = LogisticRegression(max_iter=500, class_weight="balanced")
        eval_clf.fit(X_train, y_train)
        preds = eval_clf.predict(X_test)
        acc = round(float(accuracy_score(y_test, preds)), 4)
        f1 = round(float(f1_score(y_test, preds, average="weighted", zero_division=0)), 4)
        eval_note = f"Evaluated on {len(y_test)} held-out real labeled records (75/25 stratified split)."
    else:
        acc = None
        f1 = None
        eval_note = "Trained on available labeled records; holdout split skipped because some categories have <2 samples."

    full_clf = LogisticRegression(max_iter=500, class_weight="balanced")
    full_clf.fit(X_all, labeled_targets)

    return {
        "status": "trained",
        "labeled_sample_count": len(labeled_texts),
        "distinct_categories": len(unique_classes),
        "total_transactions": len(txs),
        "accuracy": acc,
        "f1_weighted": f1,
        "note": eval_note,
        "model": (vec, full_clf),
    }
