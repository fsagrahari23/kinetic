from typing import Generic, List, Optional, Type, TypeVar

from sqlalchemy.orm import Session

T = TypeVar("T")


class SqlAlchemyRepository(Generic[T]):
    """Common persistence operations. Subclasses add intent-revealing queries;
    none of them commit — the Unit of Work owns the transaction."""

    model: Type[T]

    def __init__(self, session: Session):
        self.session = session

    def get(self, entity_id) -> Optional[T]:
        return self.session.get(self.model, entity_id)

    def list_all(self) -> List[T]:
        return self.session.query(self.model).all()

    def add(self, entity: T) -> T:
        self.session.add(entity)
        return entity

    def delete(self, entity: T) -> None:
        self.session.delete(entity)
