"""
Who may use whose machines.

A provider chooses Public or Private:

    public   anyone in the cluster may rent their machines
    private  only the people they added (users.created_by == provider) may

The owner and admins can always use a machine. Machines without an owner (from
before enrollment tokens) stay open to everyone.
"""
from typing import Dict, Iterable, List, Optional, TypeVar

from ..models import Machine, Sharing, User

T = TypeVar("T")


def can_use(renter: User, owner: Optional[User]) -> bool:
    if owner is None or renter.is_admin or renter.id == owner.id:
        return True
    if owner.sharing != Sharing.PRIVATE.value:
        return True
    return renter.created_by == owner.id


def usable(renter: User, machines: Iterable[Machine], owners: Dict[str, User]) -> List[Machine]:
    """The machines `renter` may rent, given their owners by id."""
    return [m for m in machines if can_use(renter, owners.get(m.owner_id) if m.owner_id else None)]
