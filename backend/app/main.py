import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import settings
from .database import Base, engine
from .routers import (
    assistant,
    auth,
    dashboard,
    datasets,
    decision,
    digital_twin,
    intelligence,
    recovery,
    simulation,
    transactions,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("finora")


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    logger.info("FINORA AI database tables verified.")
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="FINORA AI – Intelligent Financial Digital Twin & Future Decision Intelligence Platform",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled exception on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "smtp_configured": settings.smtp_configured,
    }


app.include_router(auth.router)
app.include_router(transactions.router)
app.include_router(datasets.router)
app.include_router(dashboard.router)
app.include_router(intelligence.router)
app.include_router(digital_twin.router)
app.include_router(simulation.router)
app.include_router(decision.router)
app.include_router(recovery.router)
app.include_router(assistant.router)
