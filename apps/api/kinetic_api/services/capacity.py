"""
Capacity accounting and machine placement.

A machine's free capacity is always computed the same way:

    free = capacity the provider shares − resources held by its sessions

It is never adjusted by hand (+/-) in endpoints, so it can't drift, and it is
never mixed with the agent's own "free" numbers, which already subtract
running sessions (the old double-subtraction bug).
"""
from dataclasses import dataclass
from typing import List, Optional, Protocol, Sequence, Tuple

from ..models import Machine
from ..uow import UnitOfWork


@dataclass(frozen=True)
class ResourceRequest:
    vram_mb: float
    cpu_cores: int
    ram_gb: float


@dataclass(frozen=True)
class MachineCapacity:
    vram_total_mb: float
    vram_allocated_mb: float
    cpus_total: int
    cpus_allocated: int
    ram_total_gb: float
    ram_allocated_gb: float

    @property
    def vram_free_mb(self) -> float:
        return max(0.0, self.vram_total_mb - self.vram_allocated_mb)

    @property
    def cpus_free(self) -> int:
        return max(0, self.cpus_total - self.cpus_allocated)

    @property
    def ram_free_gb(self) -> float:
        return max(0.0, self.ram_total_gb - self.ram_allocated_gb)

    def fits(self, request: ResourceRequest) -> bool:
        return (
            request.vram_mb <= self.vram_free_mb
            and request.cpu_cores <= self.cpus_free
            and request.ram_gb <= self.ram_free_gb
        )


class CapacityService:
    def __init__(self, uow: UnitOfWork):
        self.uow = uow

    def capacity_of(self, machine: Machine) -> MachineCapacity:
        vram, cpus, ram = self.uow.jobs.allocation_totals(machine.id)
        return MachineCapacity(
            vram_total_mb=float(machine.vram_total_mb or 0.0),
            vram_allocated_mb=vram,
            cpus_total=int(machine.cpus or 0),
            cpus_allocated=cpus,
            ram_total_gb=float(machine.shared_ram_gb or 0.0),
            ram_allocated_gb=ram,
        )

    def refresh(self, machine: Machine) -> MachineCapacity:
        """Recompute and store the machine's derived free VRAM."""
        self.uow.flush()
        capacity = self.capacity_of(machine)
        machine.vram_free_mb = capacity.vram_free_mb
        return capacity


class PlacementStrategy(Protocol):
    def choose(
        self, candidates: Sequence[Tuple[Machine, MachineCapacity]], request: ResourceRequest
    ) -> Optional[Machine]:
        ...


class BestFitPlacement:
    """Pick the machine with the least free VRAM that still fits the request.
    Packs small sessions together and keeps large GPUs free for large requests."""

    def choose(self, candidates, request):
        fitting: List[Tuple[Machine, MachineCapacity]] = [(m, c) for m, c in candidates if c.fits(request)]
        if not fitting:
            return None
        fitting.sort(key=lambda mc: (mc[1].vram_free_mb, mc[0].id))
        return fitting[0][0]
