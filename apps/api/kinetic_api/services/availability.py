"""
Provider availability schedules: when a machine is shared.

A schedule is a set of weekly windows in the provider's time zone, e.g.
"Mon–Fri 22:00–08:00" or "Sat, Sun all day". A window whose end is at or before
its start runs past midnight into the next day. No schedule means always shared.

    {"timezone": "Europe/Berlin",
     "windows": [{"days": [0, 1, 2, 3, 4], "start": "22:00", "end": "08:00"}],
     "on_end": "stop"}             # or "finish": running sessions may run on

Pure functions over UTC datetimes (naive, like the database), so they are easy
to test and DST is handled by zoneinfo.
"""
import datetime
from dataclasses import dataclass
from typing import Iterable, List, Optional, Tuple
from zoneinfo import ZoneInfo

ON_END_STOP = "stop"
ON_END_FINISH = "finish"
_UTC = datetime.timezone.utc
# Looking this far around "now" finds every window that can contain it or open next.
_HORIZON_DAYS = 8


@dataclass(frozen=True)
class Window:
    days: Tuple[int, ...]          # 0 = Monday … 6 = Sunday (the day the window starts)
    start: datetime.time
    end: Optional[datetime.time]   # None means 24:00 (midnight at the end of the day)


@dataclass(frozen=True)
class Schedule:
    timezone: str
    windows: Tuple[Window, ...]
    on_end: str = ON_END_STOP

    @property
    def stops_sessions(self) -> bool:
        return self.on_end == ON_END_STOP


@dataclass(frozen=True)
class Availability:
    available: bool
    until: Optional[datetime.datetime] = None        # naive UTC; None = no end within a week
    next_start: Optional[datetime.datetime] = None   # naive UTC; when closed


ALWAYS = Availability(available=True)


def parse_time(value: str) -> Optional[datetime.time]:
    """'HH:MM' -> time; '24:00' -> None (end of day)."""
    hours, minutes = (int(part) for part in value.split(":"))
    if (hours, minutes) == (24, 0):
        return None
    return datetime.time(hours, minutes)


def format_time(value: Optional[datetime.time]) -> str:
    return "24:00" if value is None else value.strftime("%H:%M")


def schedule_from_dict(data: Optional[dict]) -> Optional[Schedule]:
    if not data or not data.get("windows"):
        return None
    windows = tuple(
        Window(days=tuple(sorted(set(w["days"]))), start=parse_time(w["start"]) or datetime.time(0),
               end=parse_time(w["end"]))
        for w in data["windows"]
    )
    return Schedule(timezone=data.get("timezone") or "UTC", windows=windows,
                    on_end=data.get("on_end") or ON_END_STOP)


def schedule_to_dict(schedule: Schedule) -> dict:
    return {
        "timezone": schedule.timezone,
        "windows": [{"days": list(w.days), "start": format_time(w.start), "end": format_time(w.end)}
                    for w in schedule.windows],
        "on_end": schedule.on_end,
    }


def _intervals(schedule: Schedule, now_utc: datetime.datetime) -> List[Tuple[datetime.datetime, datetime.datetime]]:
    """Every window occurrence near now, as merged [start, end) intervals in naive UTC."""
    tz = ZoneInfo(schedule.timezone)
    local_today = now_utc.replace(tzinfo=_UTC).astimezone(tz).date()
    raw = []
    for offset in range(-1, _HORIZON_DAYS):
        day = local_today + datetime.timedelta(days=offset)
        for window in schedule.windows:
            if day.weekday() not in window.days:
                continue
            start = datetime.datetime.combine(day, window.start, tzinfo=tz)
            if window.end is None or window.end <= window.start:
                end_day = day + datetime.timedelta(days=1)
                end = datetime.datetime.combine(end_day, window.end or datetime.time(0), tzinfo=tz)
            else:
                end = datetime.datetime.combine(day, window.end, tzinfo=tz)
            raw.append((_to_naive_utc(start), _to_naive_utc(end)))
    return _merge(raw)


def _to_naive_utc(value: datetime.datetime) -> datetime.datetime:
    return value.astimezone(_UTC).replace(tzinfo=None)


def _merge(intervals: Iterable[Tuple[datetime.datetime, datetime.datetime]]):
    merged: List[List[datetime.datetime]] = []
    for start, end in sorted(intervals):
        if end <= start:
            continue
        if merged and start <= merged[-1][1]:          # overlapping or back-to-back
            merged[-1][1] = max(merged[-1][1], end)
        else:
            merged.append([start, end])
    return [(s, e) for s, e in merged]


def availability(schedule: Optional[Schedule], now_utc: datetime.datetime) -> Availability:
    """Is the machine shared at `now_utc`, until when, or when does it open next?"""
    if schedule is None:
        return ALWAYS
    intervals = _intervals(schedule, now_utc)
    for start, end in intervals:
        if start <= now_utc < end:
            # Windows that cover the whole horizon never end as far as we can tell.
            open_ended = end >= now_utc + datetime.timedelta(days=_HORIZON_DAYS - 2)
            return Availability(available=True, until=None if open_ended else end)
    upcoming = [start for start, _ in intervals if start > now_utc]
    return Availability(available=False, next_start=min(upcoming) if upcoming else None)


def machine_availability(machine, now_utc: datetime.datetime) -> Availability:
    return availability(schedule_from_dict(machine.schedule), now_utc)
