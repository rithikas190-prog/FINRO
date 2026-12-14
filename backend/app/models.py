from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from .database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(120), nullable=False)
    email = Column(String(255), unique=True, nullable=False, index=True)
    username = Column(String(64), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    profile = relationship("UserProfile", back_populates="user", uselist=False, cascade="all, delete-orphan")
    transactions = relationship("Transaction", back_populates="user", cascade="all, delete-orphan")
    categories = relationship("TransactionCategory", back_populates="user", cascade="all, delete-orphan")
    recurring_payments = relationship("RecurringPayment", back_populates="user", cascade="all, delete-orphan")
    goals = relationship("FinancialGoal", back_populates="user", cascade="all, delete-orphan")
    forecasts = relationship("FinancialForecast", back_populates="user", cascade="all, delete-orphan")
    simulations = relationship("ScenarioSimulation", back_populates="user", cascade="all, delete-orphan")
    stress_analyses = relationship("StressAnalysis", back_populates="user", cascade="all, delete-orphan")
    insights = relationship("FinancialInsight", back_populates="user", cascade="all, delete-orphan")
    recovery_plans = relationship("RecoveryPlan", back_populates="user", cascade="all, delete-orphan")
    dataset_imports = relationship("DatasetImport", back_populates="user", cascade="all, delete-orphan")
    chat_history = relationship("ChatHistory", back_populates="user", cascade="all, delete-orphan")


class UserProfile(Base):
    __tablename__ = "user_profiles"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    currency = Column(String(10), default="INR", nullable=False)
    declared_monthly_income = Column(Float, nullable=True)
    declared_opening_balance = Column(Float, nullable=True)
    declared_emergency_reserve = Column(Float, nullable=True)
    monthly_savings_target = Column(Float, nullable=True)
    salary_day_of_month = Column(Integer, nullable=True)
    risk_tolerance = Column(String(32), default="moderate", nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="profile")


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = Column(String(128), unique=True, nullable=False, index=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    used = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class RevokedToken(Base):
    __tablename__ = "revoked_tokens"

    id = Column(Integer, primary_key=True, index=True)
    jti = Column(String(128), unique=True, nullable=False, index=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    revoked_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class DatasetImport(Base):
    __tablename__ = "dataset_imports"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    filename = Column(String(255), nullable=False)
    source_label = Column(String(120), nullable=False)
    total_rows = Column(Integer, default=0, nullable=False)
    imported_rows = Column(Integer, default=0, nullable=False)
    duplicate_rows_skipped = Column(Integer, default=0, nullable=False)
    invalid_rows_skipped = Column(Integer, default=0, nullable=False)
    column_mapping = Column(JSON, nullable=True)
    validation_errors = Column(JSON, nullable=True)
    status = Column(String(32), default="completed", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User", back_populates="dataset_imports")
    transactions = relationship("Transaction", back_populates="dataset_import")


class Transaction(Base):
    __tablename__ = "transactions"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    import_id = Column(Integer, ForeignKey("dataset_imports.id", ondelete="SET NULL"), nullable=True)
    tx_date = Column(Date, nullable=False, index=True)
    tx_time = Column(String(32), nullable=True)
    direction = Column(String(16), nullable=False, index=True)  # income | expense
    description = Column(String(255), nullable=False)
    normalized_description = Column(String(255), nullable=False, index=True)
    merchant = Column(String(120), nullable=True, index=True)
    amount_inr = Column(Float, nullable=False)
    category = Column(String(64), nullable=False, index=True)
    category_confidence = Column(Float, default=0.5, nullable=False)
    categorization_method = Column(String(48), default="rule", nullable=False)
    user_corrected = Column(Boolean, default=False, nullable=False)
    source = Column(String(120), default="Manual entry", nullable=False)
    fingerprint = Column(String(128), nullable=False, index=True)
    is_anomaly = Column(Boolean, default=False, nullable=False)
    anomaly_reason = Column(String(255), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="transactions")
    dataset_import = relationship("DatasetImport", back_populates="transactions")


class TransactionCategory(Base):
    __tablename__ = "transaction_categories"
    __table_args__ = (UniqueConstraint("user_id", "pattern", name="uq_user_category_pattern"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    pattern = Column(String(160), nullable=False)
    category = Column(String(64), nullable=False)
    hit_count = Column(Integer, default=1, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="categories")


class RecurringPayment(Base):
    __tablename__ = "recurring_payments"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    merchant_or_description = Column(String(160), nullable=False)
    classification_label = Column(String(64), nullable=False)  # Possible recurring payment | Subscription | Monthly bill | Regular transfer
    estimated_amount = Column(Float, nullable=False)
    frequency = Column(String(32), nullable=False)
    avg_interval_days = Column(Float, nullable=False)
    occurrence_count = Column(Integer, nullable=False)
    last_observed_date = Column(Date, nullable=False)
    next_expected_date = Column(Date, nullable=True)
    confidence = Column(Float, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="recurring_payments")


class FinancialGoal(Base):
    __tablename__ = "financial_goals"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(140), nullable=False)
    target_amount = Column(Float, nullable=False)
    current_amount = Column(Float, default=0.0, nullable=False)
    target_date = Column(Date, nullable=True)
    priority = Column(String(24), default="medium", nullable=False)
    status = Column(String(24), default="active", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="goals")


class FinancialForecast(Base):
    __tablename__ = "financial_forecasts"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    horizon_days = Column(Integer, nullable=False)
    model_version = Column(String(64), nullable=False)
    predicted_income = Column(Float, nullable=False)
    predicted_expense = Column(Float, nullable=False)
    predicted_net_cash_flow = Column(Float, nullable=False)
    metrics_json = Column(JSON, nullable=True)
    assumptions_json = Column(JSON, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User", back_populates="forecasts")


class ScenarioSimulation(Base):
    __tablename__ = "scenario_simulations"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    scenario_name = Column(String(160), nullable=False)
    horizon_days = Column(Integer, nullable=False)
    inputs_json = Column(JSON, nullable=False)
    results_json = Column(JSON, nullable=False)
    stress_level = Column(String(32), nullable=False)
    recovery_days_estimate = Column(Integer, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User", back_populates="simulations")


class StressAnalysis(Base):
    __tablename__ = "stress_analyses"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    scenario_key = Column(String(64), nullable=False)
    risk_score = Column(Float, nullable=False)
    risk_level = Column(String(32), nullable=False)
    chain_json = Column(JSON, nullable=False)
    confidence = Column(Float, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User", back_populates="stress_analyses")


class FinancialInsight(Base):
    __tablename__ = "financial_insights"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(180), nullable=False)
    explanation = Column(Text, nullable=False)
    supporting_data = Column(JSON, nullable=True)
    estimated_impact = Column(String(180), nullable=False)
    confidence = Column(Float, nullable=False)
    suggested_action = Column(Text, nullable=False)
    severity = Column(String(24), default="info", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User", back_populates="insights")


class RecoveryPlan(Base):
    __tablename__ = "recovery_plans"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    issue_summary = Column(Text, nullable=False)
    root_cause = Column(Text, nullable=False)
    recommendations_json = Column(JSON, nullable=False)
    roadmap_json = Column(JSON, nullable=False)
    progress_percent = Column(Float, default=0.0, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="recovery_plans")


class ChatHistory(Base):
    __tablename__ = "chat_history"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(24), nullable=False)  # user | assistant
    message = Column(Text, nullable=False)
    calculation_notes = Column(JSON, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User", back_populates="chat_history")
