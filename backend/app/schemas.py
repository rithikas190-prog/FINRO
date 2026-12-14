from datetime import date, datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, EmailStr, Field, field_validator
import re


# --- Auth & Profile ---

class SignUpRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    username: str = Field(..., min_length=3, max_length=40)
    password: str = Field(..., min_length=8, max_length=128)
    confirm_password: str = Field(..., min_length=8, max_length=128)

    @field_validator("username")
    @classmethod
    def validate_username(cls, v: str) -> str:
        cleaned = v.strip()
        if not re.match(r"^[a-zA-Z0-9_.-]+$", cleaned):
            raise ValueError("Username may contain only letters, numbers, dots, underscores, and hyphens")
        return cleaned

    @field_validator("password")
    @classmethod
    def validate_password_strength(cls, v: str) -> str:
        if not any(c.isalpha() for c in v) or not any(c.isdigit() for c in v):
            raise ValueError("Password must include at least one letter and one number")
        return v


class LoginRequest(BaseModel):
    identifier: str = Field(..., min_length=2, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(..., min_length=10)
    new_password: str = Field(..., min_length=8, max_length=128)
    confirm_password: str = Field(..., min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def validate_password_strength(cls, v: str) -> str:
        if not any(c.isalpha() for c in v) or not any(c.isdigit() for c in v):
            raise ValueError("Password must include at least one letter and one number")
        return v


class UserProfileUpdate(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2, max_length=120)
    currency: Optional[str] = Field(None, min_length=3, max_length=10)
    declared_monthly_income: Optional[float] = Field(None, ge=0)
    declared_opening_balance: Optional[float] = None
    declared_emergency_reserve: Optional[float] = Field(None, ge=0)
    monthly_savings_target: Optional[float] = Field(None, ge=0)
    salary_day_of_month: Optional[int] = Field(None, ge=1, le=31)
    risk_tolerance: Optional[str] = Field(None, pattern="^(conservative|moderate|growth)$")
    notes: Optional[str] = Field(None, max_length=1000)


class UserProfileOut(BaseModel):
    currency: str
    declared_monthly_income: Optional[float] = None
    declared_opening_balance: Optional[float] = None
    declared_emergency_reserve: Optional[float] = None
    monthly_savings_target: Optional[float] = None
    salary_day_of_month: Optional[int] = None
    risk_tolerance: str
    notes: Optional[str] = None


class UserOut(BaseModel):
    id: int
    full_name: str
    email: str
    username: str
    created_at: datetime
    profile: Optional[UserProfileOut] = None


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_at: datetime
    user: UserOut


# --- Transactions & Import ---

class TransactionCreate(BaseModel):
    tx_date: date
    tx_time: Optional[str] = None
    direction: str = Field(..., pattern="^(income|expense)$")
    description: str = Field(..., min_length=1, max_length=255)
    amount_inr: float = Field(..., gt=0)
    category: Optional[str] = Field(None, max_length=64)
    source: str = Field(default="Manual entry", max_length=120)


class TransactionUpdate(BaseModel):
    tx_date: Optional[date] = None
    tx_time: Optional[str] = None
    direction: Optional[str] = Field(None, pattern="^(income|expense)$")
    description: Optional[str] = Field(None, min_length=1, max_length=255)
    amount_inr: Optional[float] = Field(None, gt=0)
    category: Optional[str] = Field(None, max_length=64)


class TransactionOut(BaseModel):
    id: int
    tx_date: date
    tx_time: Optional[str]
    direction: str
    description: str
    merchant: Optional[str]
    amount_inr: float
    category: str
    category_confidence: float
    categorization_method: str
    user_corrected: bool
    source: str
    is_anomaly: bool
    anomaly_reason: Optional[str]
    created_at: datetime


class ColumnMappingInput(BaseModel):
    date: str = "date"
    time: Optional[str] = "time"
    direction: str = "direction"
    description: str = "description"
    amount: str = "amount_inr"
    category: Optional[str] = "category"
    source: Optional[str] = "source"


class FinancialGoalCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=140)
    target_amount: float = Field(..., gt=0)
    current_amount: float = Field(default=0.0, ge=0)
    target_date: Optional[date] = None
    priority: str = Field(default="medium", pattern="^(low|medium|high)$")


# --- Simulation, Decision, Recovery, Assistant ---

class SimulationRequest(BaseModel):
    scenario_name: str = Field(default="Custom Future Scenario", max_length=160)
    horizon_days: int = Field(default=30, ge=7, le=90)
    monthly_income_override: Optional[float] = Field(None, ge=0)
    salary_delay_days: int = Field(default=0, ge=0, le=60)
    unexpected_emergency_expense: float = Field(default=0.0, ge=0)
    new_emi_monthly: float = Field(default=0.0, ge=0)
    additional_purchase_amount: float = Field(default=0.0, ge=0)
    additional_purchase_day: int = Field(default=5, ge=1, le=90)
    expense_change_pct: float = Field(default=0.0, ge=-80.0, le=200.0)
    additional_savings_monthly: float = Field(default=0.0, ge=0)
    income_change_pct: float = Field(default=0.0, ge=-100.0, le=200.0)
    temporary_income_loss_days: int = Field(default=0, ge=0, le=90)
    new_recurring_payment: float = Field(default=0.0, ge=0)
    opening_balance_override: Optional[float] = None


class DecisionAnalyzeRequest(BaseModel):
    decision_type: str = Field(
        default="purchase_affordability",
        pattern="^(purchase_affordability|emi_evaluation|expense_reduction|emergency_reserve|delay_purchase)$",
    )
    purchase_amount: float = Field(default=5000.0, ge=0)
    emi_monthly: float = Field(default=0.0, ge=0)
    emi_months: int = Field(default=6, ge=1, le=120)
    target_category: Optional[str] = None
    horizon_days: int = Field(default=30, ge=7, le=90)
    priority: str = Field(default="stability", pattern="^(stability|savings|flexibility)$")


class RecoveryGenerateRequest(BaseModel):
    focus_goal: Optional[str] = Field(None, max_length=200)
    target_weekly_reduction_inr: Optional[float] = Field(None, ge=0)


class AssistantQueryRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=1000)


class StressChainRequest(BaseModel):
    scenario_key: str = Field(
        default="current_baseline",
        pattern="^(current_baseline|salary_delay_15d|emergency_shock|new_emi_burden|spending_spike)$",
    )
    shock_amount: Optional[float] = Field(None, ge=0)
    delay_days: Optional[int] = Field(None, ge=0, le=60)
