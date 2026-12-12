import os

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

# noinspection protected-member
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from starlette.middleware.cors import CORSMiddleware

from .database import engine
from .limiter import limiter
from .migrate import run_migrations
from .models import Base
from .routes import audit, auth, console, logs, server, stats, users

# ═══════ ВИКЛИК МІГРАЦІЇ ═══════
run_migrations()
#Створюємо таблицю в БД(якщо немає)
Base.metadata.create_all(bind=engine)

# ═══════ ДОДАТОК ═══════
app = FastAPI(title="Minecraft site API")

# ═══════ ЛІМІТЕР ═══════
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler) # type: ignore

# ═══════ АВАТАРКИ ═══════
# Створюємо теку uploads, якщо її немає
os.makedirs("uploads", exist_ok=True)
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")

# CORS(щоб фронт міг робити запити)
app.add_middleware(
    CORSMiddleware, # type: ignore
    allow_origins=[ # type: ignore
        # Локальна розробка
        "http://localhost:63342",
        "http://127.0.0.1:5500",
        "http://localhost:5500",
        # Сайт
        "https://metlab.pp.ua",
        "https://minecraft.metlab.pp.ua",  
        "https://minecraft-site-ac7.pages.dev"
    ], # type: ignore
    allow_credentials=True, # type: ignore
    allow_methods=["*"], # type: ignore
    allow_headers=["*"] # type: ignore
)

# Підключення маршруту
app.include_router(auth.router, prefix="/api", tags=["Auth"])
app.include_router(users.router, prefix="/api", tags=["User"])
app.include_router(server.router, prefix="/api", tags=["Server"])
app.include_router(stats.router, prefix="/api", tags=["Stats"])
app.include_router(logs.router, prefix="/api", tags=["Logs"])
app.include_router(console.router, prefix="/api", tags=["Console"])
app.include_router(audit.router, prefix="/api", tags=["Audit"])

@app.get("/")
def root():
    return {"message": "API is running"}