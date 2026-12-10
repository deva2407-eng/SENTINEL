from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import (
    admin,
    ai_analyses,
    alerts,
    assets,
    auth,
    notifications,
    overview,
    prompt_lab,
    reports,
    reviews,
    sound,
)
from app.core.config import settings
from app.db.migrations import run_safe_additive_migrations
from app.db.seed import seed_initial_data
from app.db.seed_admin import seed_batch3_defaults
from app.db.seed_prompts import seed_batch2_defaults
from app.db.session import Base, SessionLocal, engine


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    run_safe_additive_migrations(engine)
    db = SessionLocal()
    try:
        seed_initial_data(db)
        seed_batch2_defaults(db)
        seed_batch3_defaults(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.app_name,
    version="3.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        settings.frontend_origin,
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, _exc: Exception):
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected server error occurred. Your data has been preserved."},
    )


@app.get("/api/health")
def health():
    return {"status": "ok", "service": settings.app_name, "ai_provider": "groq"}


app.include_router(auth.router)
app.include_router(overview.router)
app.include_router(alerts.router)
app.include_router(assets.router)
app.include_router(notifications.router)
app.include_router(ai_analyses.router)
app.include_router(prompt_lab.router)
app.include_router(reviews.router)
app.include_router(sound.router)
app.include_router(reports.router)
app.include_router(admin.router)
