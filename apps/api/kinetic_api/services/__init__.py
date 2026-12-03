"""Business logic. Services know nothing about HTTP: they take plain values or
DTOs, work through a UnitOfWork, and raise core.exceptions on failure."""
