"""Daily Dungeon's stats: what a finished run reports, the checks, and the day's totals.

A run posts {date, percent, won}. Nothing about the player is kept: a day is one row of totals (plays, the sum of
percents, escapes, best, worst). Shared by the Lambda (app.py, DynamoDB) and the local dev server (memory).
"""
import datetime
import json
import re

DATE = re.compile(r"^\d{4}-\d\d-\d\d$")


def allowed_dates(now=None):
    """A dungeon's date is the New York date at 4 AM; any of the last three UTC dates covers it (and a run started
    just before the turn over), without needing a time zone database."""
    today = (now or datetime.datetime.now(datetime.timezone.utc)).date()
    return {(today - datetime.timedelta(days=d)).isoformat() for d in range(3)}


def parse_result(body, now=None):
    """The run in a POST body, or None if it isn't one we'd count."""
    try:
        data = json.loads(body or "")
    except (ValueError, TypeError):
        return None
    if not isinstance(data, dict):
        return None
    date, percent, won = data.get("date"), data.get("percent"), data.get("won")
    if not isinstance(date, str) or not DATE.match(date) or date not in allowed_dates(now):
        return None
    if isinstance(percent, bool) or not isinstance(percent, (int, float)) or not 0 <= percent <= 100:
        return None
    if not isinstance(won, bool):
        return None
    percent = int(round(percent))
    if won != (percent == 100):
        return None
    return {"date": date, "percent": percent, "won": won}


def valid_date(date, now=None):
    return isinstance(date, str) and bool(DATE.match(date)) and date in allowed_dates(now)


def summary(date, row):
    """The day's totals as the page shows them."""
    row = row or {}
    plays = int(row.get("plays", 0))
    return {
        "date": date,
        "plays": plays,
        "escaped": int(row.get("wins", 0)),
        "best": int(row.get("best", 0)) if plays else 0,
        "worst": int(row.get("worst", 0)) if plays else 0,
        "average": round(int(row.get("sum", 0)) / plays) if plays else 0,
    }


class MemoryStore:
    """The day's totals in memory, for the dev server and tests."""

    def __init__(self):
        self.rows = {}

    def add(self, r):
        row = self.rows.setdefault(r["date"], {"plays": 0, "sum": 0, "wins": 0})
        row["plays"] += 1
        row["sum"] += r["percent"]
        row["wins"] += 1 if r["won"] else 0
        row["best"] = max(row.get("best", r["percent"]), r["percent"])
        row["worst"] = min(row.get("worst", r["percent"]), r["percent"])
        return dict(row)

    def get(self, date):
        return self.rows.get(date)


def handle(store, method, path, body, query, now=None):
    """(status, payload) for a request: POST /api/results counts a run and answers the day's totals,
    GET /api/stats?date= answers them."""
    if method == "POST" and path == "/api/results":
        r = parse_result(body, now)
        if not r:
            return 400, {"error": "not a result"}
        return 200, summary(r["date"], store.add(r))
    if method == "GET" and path == "/api/stats":
        date = (query or {}).get("date")
        if not valid_date(date, now):
            return 400, {"error": "no such day"}
        return 200, summary(date, store.get(date))
    return 404, {"error": "not found"}
