import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent.parent
load_dotenv(BASE_DIR / ".env")


class Settings:
    APP_NAME: str = "FINORA AI"
    APP_VERSION: str = "1.0.0"
    ENVIRONMENT: str = os.getenv("FINORA_ENV", "development")

    # Database: SQLite by default, PostgreSQL-compatible via FINORA_DATABASE_URL
    DATABASE_URL: str = os.getenv(
        "FINORA_DATABASE_URL",
        f"sqlite:///{(BASE_DIR / 'finora.db').as_posix()}",
    )

    # JWT Security
    JWT_SECRET_KEY: str = os.getenv("FINORA_JWT_SECRET", "finora-dev-change-in-production-secret-key")
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("FINORA_TOKEN_EXPIRE_MINUTES", "1440"))

    # Optional SMTP configuration for password reset emails
    SMTP_HOST: str = os.getenv("FINORA_SMTP_HOST", "")
    SMTP_PORT: int = int(os.getenv("FINORA_SMTP_PORT", "587"))
    SMTP_USER: str = os.getenv("FINORA_SMTP_USER", "")
    SMTP_PASSWORD: str = os.getenv("FINORA_SMTP_PASSWORD", "")
    SMTP_FROM_EMAIL: str = os.getenv("FINORA_SMTP_FROM_EMAIL", "")

    # CORS
    CORS_ORIGINS: list[str] = [
        origin.strip()
        for origin in os.getenv(
            "FINORA_CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000",
        ).split(",")
        if origin.strip()
    ]

    # Dataset path
    STARTER_DATASET_PATH: Path = BASE_DIR / "data" / "finora_bank_statement_dataset.csv"

    @property
    def smtp_configured(self) -> bool:
        return bool(self.SMTP_HOST and self.SMTP_USER and self.SMTP_PASSWORD and self.SMTP_FROM_EMAIL)


settings = Settings()
