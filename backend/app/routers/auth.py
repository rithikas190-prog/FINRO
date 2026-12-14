from datetime import datetime, timedelta, timezone
import smtplib
from email.message import EmailMessage
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import PasswordResetToken, RevokedToken, User, UserProfile
from ..schemas import (
    AuthResponse,
    ForgotPasswordRequest,
    LoginRequest,
    ResetPasswordRequest,
    SignUpRequest,
    UserOut,
    UserProfileOut,
    UserProfileUpdate,
)
from ..security import (
    bearer_scheme,
    create_access_token,
    decode_access_token,
    generate_reset_token,
    get_current_user,
    hash_password,
    hash_token,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _serialize_user(user: User) -> UserOut:
    prof = user.profile
    return UserOut(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        username=user.username,
        created_at=user.created_at,
        profile=UserProfileOut(
            currency=prof.currency,
            declared_monthly_income=prof.declared_monthly_income,
            declared_opening_balance=prof.declared_opening_balance,
            declared_emergency_reserve=prof.declared_emergency_reserve,
            monthly_savings_target=prof.monthly_savings_target,
            salary_day_of_month=prof.salary_day_of_month,
            risk_tolerance=prof.risk_tolerance,
            notes=prof.notes,
        ) if prof else None,
    )


@router.post("/signup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def signup(payload: SignUpRequest, db: Session = Depends(get_db)):
    if payload.password != payload.confirm_password:
        raise HTTPException(status_code=400, detail="Passwords do not match")

    email_norm = payload.email.strip().lower()
    username_norm = payload.username.strip().lower()

    existing = db.query(User).filter(
        or_(User.email == email_norm, User.username == username_norm)
    ).first()
    if existing:
        if existing.email == email_norm:
            raise HTTPException(status_code=409, detail="An account with this email already exists")
        raise HTTPException(status_code=409, detail="This username is already taken")

    user = User(
        full_name=payload.full_name.strip(),
        email=email_norm,
        username=username_norm,
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.flush()
    db.add(UserProfile(user_id=user.id, currency="INR", risk_tolerance="moderate"))
    db.commit()
    db.refresh(user)

    token, _, expires_at = create_access_token(user.id, user.username)
    return AuthResponse(access_token=token, expires_at=expires_at, user=_serialize_user(user))


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    ident = payload.identifier.strip().lower()
    user = db.query(User).filter(or_(User.email == ident, User.username == ident)).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email/username or password")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is deactivated")

    token, _, expires_at = create_access_token(user.id, user.username)
    return AuthResponse(access_token=token, expires_at=expires_at, user=_serialize_user(user))


@router.post("/logout")
def logout(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if credentials:
        payload = decode_access_token(credentials.credentials)
        jti = payload.get("jti")
        exp_ts = payload.get("exp")
        if jti and not db.query(RevokedToken).filter(RevokedToken.jti == jti).first():
            exp_dt = datetime.fromtimestamp(exp_ts, tz=timezone.utc) if exp_ts else datetime.now(timezone.utc)
            db.add(RevokedToken(jti=jti, expires_at=exp_dt))
            db.commit()
    return {"message": "Logged out securely"}


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return _serialize_user(current_user)


@router.put("/profile", response_model=UserOut)
def update_profile(
    payload: UserProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()

    prof = current_user.profile
    if not prof:
        prof = UserProfile(user_id=current_user.id)
        db.add(prof)
        db.flush()

    update_fields = payload.model_dump(exclude_unset=True, exclude={"full_name"})
    for field, val in update_fields.items():
        setattr(prof, field, val)

    db.commit()
    db.refresh(current_user)
    return _serialize_user(current_user)


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    email_norm = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email_norm).first()

    # Never leak user existence via HTTP 404; handle email delivery honestly
    if not settings.smtp_configured:
        return {
            "email_sent": False,
            "smtp_configured": False,
            "message": (
                "Password reset email was NOT sent because SMTP email delivery is not configured on this server. "
                "Configure FINORA_SMTP_HOST, FINORA_SMTP_PORT, FINORA_SMTP_USER, FINORA_SMTP_PASSWORD, and "
                "FINORA_SMTP_FROM_EMAIL in .env to enable password-reset emails."
            ),
        }

    if user:
        raw_token = generate_reset_token()
        db.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=hash_token(raw_token),
                expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
                used=False,
            )
        )
        db.commit()
        try:
            msg = EmailMessage()
            msg["Subject"] = "FINORA AI Password Reset"
            msg["From"] = settings.SMTP_FROM_EMAIL
            msg["To"] = user.email
            msg.set_content(
                f"Hello {user.full_name},\n\nUse this reset token in FINORA AI within 30 minutes:\n{raw_token}\n"
            )
            with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as server:
                server.starttls()
                server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
                server.send_message(msg)
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"SMTP delivery failed: {exc}") from exc

    return {
        "email_sent": True,
        "smtp_configured": True,
        "message": "If an account exists for that email, a password reset link/token has been sent.",
    }


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    if payload.new_password != payload.confirm_password:
        raise HTTPException(status_code=400, detail="Passwords do not match")

    t_hash = hash_token(payload.token.strip())
    record = db.query(PasswordResetToken).filter(PasswordResetToken.token_hash == t_hash).first()
    if not record or record.used:
        raise HTTPException(status_code=400, detail="Invalid or already used reset token")

    exp = record.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Reset token has expired")

    user = db.query(User).filter(User.id == record.user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user.password_hash = hash_password(payload.new_password)
    record.used = True
    db.commit()
    return {"message": "Password reset successful. Please log in with your new password."}
