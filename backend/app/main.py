from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.routers import health
from app.routers import tenders
from app.routers import criteria
from app.routers import experience

settings = get_settings()

app = FastAPI(title="BidCheck API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(tenders.router)
app.include_router(criteria.router)
app.include_router(experience.router)
