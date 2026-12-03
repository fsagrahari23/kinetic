from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from ...core.database import get_db

router = APIRouter(tags=["health"])


@router.get("/")
def root():
    return {"status": "ok", "service": "kinetic-gpu-backend"}


@router.get("/healthz")
def healthz(db: Session = Depends(get_db)):
    """Liveness + database check, for load balancers and docker healthchecks."""
    db.execute(text("SELECT 1"))
    return {"status": "ok"}
