from typing import Optional

from pydantic import BaseModel, ConfigDict


class DTO(BaseModel):
    """Base for all DTOs. Can be built straight from ORM objects."""
    model_config = ConfigDict(from_attributes=True)


class MessageResponse(DTO):
    message: str


class ErrorResponse(DTO):
    detail: str
    code: str
    request_id: Optional[str] = None
