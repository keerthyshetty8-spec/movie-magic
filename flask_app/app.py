#!/usr/bin/env python3
"""
Movie Magic — Local Python Flask Companion Server
100% Local Offline Mode — Zero External API Keys Required.

Uses SQLite (server/data/movie_magic.db), scrypt password hashing,
HMAC session & QR signing, Python qrcode generation, and serves either
the built Vite SPA (dist/) or a clean built-in local portal.
"""

from __future__ import annotations

import base64
import datetime
import functools
import hashlib
import hmac
import io
import json
import os
import secrets
import sqlite3
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from flask import Flask, Response, g, jsonify, request, send_file, send_from_directory

import init_db

ROOT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(ROOT_DIR / ".env")

DB_PATH = Path(os.environ.get("SQLITE_DB_PATH", str(ROOT_DIR / "server" / "data" / "movie_magic.db")))
if not DB_PATH.is_absolute():
    DB_PATH = ROOT_DIR / DB_PATH

DIST_DIR = ROOT_DIR / "dist"
SESSION_SECRET = os.environ.get("SESSION_SECRET", "movie_magic_local_session_secret_2026")
QR_SECRET = os.environ.get("QR_SIGNING_SECRET", "movie_magic_local_demo_qr_secret_2026")
LOCK_MINUTES = 5
SNACK_STAGE_SEQUENCE = [
    "order_placed",
    "order_accepted",
    "preparing",
    "ready_for_delivery",
    "staff_delivering",
    "delivered",
]

app = Flask(__name__, static_folder=str(DIST_DIR) if DIST_DIR.exists() else None, static_url_path="")


def now_iso(offset_seconds: int = 0) -> str:
    dt = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(seconds=offset_seconds)
    return dt.isoformat().replace("+00:00", "Z")


def get_db() -> sqlite3.Connection:
    if "db" not in g:
        conn = sqlite3.connect(str(DB_PATH))
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode = WAL;")
        conn.execute("PRAGMA foreign_keys = ON;")
        g.db = conn
    return g.db


@app.teardown_appcontext
def close_db(_exc: BaseException | None) -> None:
    conn = g.pop("db", None)
    if conn is not None:
        conn.close()


def b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def b64url_decode(val: str) -> bytes:
    pad = "=" * (-len(val) % 4)
    return base64.urlsafe_b64decode(val + pad)


def sign_session_token(user_id: str, role: str, email: str) -> str:
    exp = int((datetime.datetime.now(datetime.timezone.utc).timestamp() + 604800) * 1000)
    payload = b64url_encode(json.dumps({"sub": user_id, "role": role, "email": email, "exp": exp}).encode("utf-8"))
    sig = b64url_encode(hmac.new(SESSION_SECRET.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).digest())
    return f"{payload}.{sig}"


def verify_session_token(token: str) -> dict[str, Any] | None:
    if "." not in token:
        return None
    payload, sig = token.split(".", 1)
    expected = b64url_encode(hmac.new(SESSION_SECRET.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).digest())
    if not hmac.compare_digest(sig, expected):
        return None
    try:
        parsed = json.loads(b64url_decode(payload).decode("utf-8"))
        if int(parsed.get("exp", 0)) < int(datetime.datetime.now(datetime.timezone.utc).timestamp() * 1000):
            return None
        return parsed
    except Exception:
        return None


def get_current_user() -> sqlite3.Row | None:
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        return None
    claims = verify_session_token(auth_header[7:].strip())
    if not claims:
        return None
    db = get_db()
    return db.execute("SELECT * FROM users WHERE id = ?", (claims["sub"],)).fetchone()


def require_auth(roles: tuple[str, ...] | None = None):
    def decorator(fn):
        @functools.wraps(fn)
        def wrapper(*args, **kwargs):
            user = get_current_user()
            if user is None:
                return jsonify({"error": "Authentication required."}), 401
            if roles and user["role"] not in roles:
                return jsonify({"error": f"Requires {' or '.join(roles)} role."}), 403
            g.current_user = user
            return fn(*args, **kwargs)
        return wrapper
    return decorator


def row_to_user(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
        "role": row["role"],
        "phone": row["phone"],
        "accessibilityNeed": row["accessibility_need"],
        "isDemo": bool(row["is_demo"]),
        "createdAt": row["created_at"],
    }


def row_to_movie(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "title": row["title"],
        "tagline": row["tagline"],
        "description": row["description"],
        "genres": json.loads(row["genres_json"]),
        "language": row["language"],
        "runtimeMin": row["runtime_min"],
        "releaseDate": row["release_date"],
        "releaseYear": row["release_year"],
        "rating": row["rating"],
        "ratingSource": row["rating_source"],
        "ageRating": row["age_rating"],
        "posterUrl": row["poster_url"],
        "backdropUrl": row["backdrop_url"],
        "trailerUrl": row["trailer_url"],
        "cast": json.loads(row["cast_json"]),
        "director": row["director"],
        "sections": json.loads(row["sections_json"]),
        "paletteAccent": row["palette_accent"],
        "isTeluguCollection": bool(row["is_telugu_collection"]),
        "isDemoCatalogue": bool(row["is_demo_catalogue"]),
        "isDemo": bool(row["is_demo"]),
    }


def seat_layout_definitions() -> list[dict[str, Any]]:
    rows = ["A", "B", "C", "D", "E", "F", "G", "H"]
    layout = []
    for r in rows:
        for num in range(1, 11):
            seat_id = f"{r}{num}"
            accessible = (r == "A" and num in (1, 2, 9, 10)) or (r == "F" and num in (1, 10))
            if accessible:
                tier = "Wheelchair"
            elif r in ("G", "H"):
                tier = "VIP Recliner"
            elif r in ("D", "E", "F"):
                tier = "Executive"
            else:
                tier = "Standard"
            layout.append({"seatId": seat_id, "row": r, "number": num, "tier": tier, "accessible": accessible})
    return layout


def prune_expired_locks(db: sqlite3.Connection) -> None:
    db.execute("DELETE FROM seat_locks WHERE locked_until <= ?", (now_iso(),))
    db.commit()


def compute_showtime_seats(db: sqlite3.Connection, showtime_row: sqlite3.Row, current_user_id: str | None) -> list[dict[str, Any]]:
    prune_expired_locks(db)
    pricing = json.loads(showtime_row["pricing_json"])
    booked_seats: set[str] = set()
    for b in db.execute("SELECT seats_json FROM bookings WHERE showtime_id = ? AND booking_status != 'cancelled'", (showtime_row["id"],)):
        for s in json.loads(b["seats_json"]):
            booked_seats.add(s)

    locks = {
        row["seat_id"]: row["user_id"]
        for row in db.execute("SELECT seat_id, user_id FROM seat_locks WHERE showtime_id = ?", (showtime_row["id"],))
    }
    inv = {
        row["seat_id"]: row
        for row in db.execute(
            "SELECT seat_id, condition, maintenance_note FROM seats WHERE theatre_id = ? AND screen_id = ?",
            (showtime_row["theatre_id"], showtime_row["screen_id"]),
        )
    }

    result = []
    for defn in seat_layout_definitions():
        sid = defn["seatId"]
        cond_row = inv.get(sid)
        condition = cond_row["condition"] if cond_row else "Clean"
        note = cond_row["maintenance_note"] if cond_row else None
        status = "available"
        locked_by_me = False
        if condition in ("Damaged", "Unavailable"):
            status = "maintenance"
        elif sid in booked_seats:
            status = "booked"
        elif sid in locks:
            status = "locked"
            locked_by_me = bool(current_user_id and locks[sid] == current_user_id)
        result.append({
            **defn,
            "price": pricing.get(defn["tier"], pricing.get("Standard", 260)),
            "status": status,
            "condition": condition,
            "maintenanceNote": note,
            "lockedByCurrentUser": locked_by_me,
        })
    return result


def get_session_configs(db: sqlite3.Connection) -> list[dict[str, str]]:
    row = db.execute("SELECT value FROM app_meta WHERE key = 'show_sessions_json'").fetchone()
    if row and row["value"]:
        try:
            parsed = json.loads(row["value"])
            if isinstance(parsed, list) and len(parsed) == 5:
                return parsed
        except Exception:
            pass
    return init_db.DEFAULT_SHOW_SESSIONS


def to_epoch_minutes(date_str: str, time_str: str) -> int:
    y, m, d = (int(x) for x in date_str.split("-"))
    hh, mm = (int(x) for x in time_str.split(":"))
    dt = datetime.datetime(y, m, d, hh, mm, tzinfo=datetime.timezone.utc)
    return int(dt.timestamp() // 60)


def schedules_overlap(a: dict[str, Any], b: dict[str, Any]) -> bool:
    a_start = to_epoch_minutes(a["date"], a["startTime"])
    a_end = a_start + max(1, int(a["durationMin"])) + max(0, int(a["intervalMin"]))
    b_start = to_epoch_minutes(b["date"], b["startTime"])
    b_end = b_start + max(1, int(b["durationMin"])) + max(0, int(b["intervalMin"]))
    return a_start < b_end and b_start < a_end


def find_overlapping_showtime(
    db: sqlite3.Connection,
    theatre_id: str,
    screen_id: str,
    candidate: dict[str, Any],
    exclude_id: str | None = None,
) -> sqlite3.Row | None:
    rows = db.execute(
        "SELECT * FROM showtimes WHERE theatre_id = ? AND screen_id = ?",
        (theatre_id, screen_id),
    ).fetchall()
    for row in rows:
        if exclude_id and row["id"] == exclude_id:
            continue
        if (row["booking_status"] or "open") == "cancelled":
            continue
        existing = {
            "date": row["date"],
            "startTime": row["start_time"],
            "durationMin": row["duration_min"],
            "intervalMin": row["interval_min"],
        }
        if schedules_overlap(existing, candidate):
            return row
    return None


def row_to_showtime(db: sqlite3.Connection, s: sqlite3.Row, session_configs: list[dict[str, str]]) -> dict[str, Any]:
    seats = compute_showtime_seats(db, s, None)
    available_count = sum(1 for st in seats if st["status"] == "available")
    return {
        "id": s["id"],
        "movieId": s["movie_id"],
        "theatreId": s["theatre_id"],
        "screenId": s["screen_id"],
        "screenName": s["screen_name"],
        "date": s["date"],
        "startTime": s["start_time"],
        "durationMin": s["duration_min"],
        "intervalMin": s["interval_min"],
        "language": s["language"],
        "format": s["format"],
        "pricing": json.loads(s["pricing_json"]),
        "bookingFeePerTicket": s["booking_fee_per_ticket"],
        "bookingStatus": s["booking_status"] if "booking_status" in s.keys() and s["booking_status"] else "open",
        "sessionName": init_db.classify_show_session(s["start_time"], session_configs),
        "availableSeatsCount": available_count,
        "isDemo": bool(s["is_demo"]),
    }


@app.get("/api/health")
def health():
    db = get_db()
    movies_count = db.execute("SELECT COUNT(*) FROM movies").fetchone()[0]
    return jsonify({
        "status": "ok",
        "runtime": "python-flask-sqlite",
        "demoModeActive": True,
        "localOnly": True,
        "apiKeysRequired": False,
        "sqlitePath": str(DB_PATH),
        "moviesCount": movies_count,
    })


@app.post("/api/auth/register")
def auth_register():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    if not name or not email or len(password) < 6:
        return jsonify({"error": "Name, valid email, and password (6+ chars) are required."}), 400
    db = get_db()
    if db.execute("SELECT 1 FROM users WHERE lower(email) = ?", (email,)).fetchone():
        return jsonify({"error": "Email already registered."}), 409
    uid = f"usr_{secrets.token_hex(6)}"
    pw_hash, pw_salt = init_db.hash_password(password)
    created_at = now_iso()
    with db:
        db.execute(
            "INSERT INTO users (id, name, email, role, phone, accessibility_need, is_demo, password_hash, password_salt, created_at) VALUES (?, ?, ?, 'customer', ?, ?, 0, ?, ?, ?)",
            (uid, name, email, data.get("phone"), data.get("accessibilityNeed") or "None", pw_hash, pw_salt, created_at),
        )
    user = db.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
    return jsonify({"token": sign_session_token(uid, "customer", email), "user": row_to_user(user)}), 201


@app.post("/api/auth/login")
def auth_login():
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    db = get_db()
    user = db.execute("SELECT * FROM users WHERE lower(email) = ?", (email,)).fetchone()
    if not user:
        return jsonify({"error": "Invalid email or password."}), 401
    derived, _ = init_db.hash_password(password, user["password_salt"])
    if not hmac.compare_digest(derived, user["password_hash"]):
        return jsonify({"error": "Invalid email or password."}), 401
    return jsonify({"token": sign_session_token(user["id"], user["role"], user["email"]), "user": row_to_user(user)})


@app.post("/api/auth/demo-login")
def auth_demo_login():
    data = request.get_json(silent=True) or {}
    role = data.get("role", "customer")
    if role not in ("customer", "staff", "admin"):
        role = "customer"
    db = get_db()
    user = db.execute("SELECT * FROM users WHERE role = ? AND is_demo = 1 LIMIT 1", (role,)).fetchone()
    if not user:
        return jsonify({"error": "Demo account not initialized."}), 404
    return jsonify({"token": sign_session_token(user["id"], user["role"], user["email"]), "user": row_to_user(user)})


@app.get("/api/auth/me")
@require_auth()
def auth_me():
    return jsonify({"user": row_to_user(g.current_user)})


@app.get("/api/movies")
def list_movies():
    db = get_db()
    q = (request.args.get("q") or "").strip().lower()
    genre = (request.args.get("genre") or "").strip().lower()
    language = (request.args.get("language") or "").strip().lower()
    section = (request.args.get("section") or "").strip()
    movies = [row_to_movie(r) for r in db.execute("SELECT * FROM movies").fetchall()]
    if q:
        movies = [m for m in movies if q in m["title"].lower() or q in m["director"].lower() or any(q in gname.lower() for gname in m["genres"])]
    if genre and genre != "all":
        movies = [m for m in movies if any(gname.lower() == genre for gname in m["genres"])]
    if language and language != "all":
        movies = [m for m in movies if language in m["language"].lower()]
    if section and section != "all":
        movies = [m for m in movies if section in m["sections"]]
    return jsonify({"movies": movies, "total": len(movies)})


@app.get("/api/movies/<movie_id>")
def get_movie(movie_id: str):
    db = get_db()
    row = db.execute("SELECT * FROM movies WHERE id = ?", (movie_id,)).fetchone()
    if not row:
        return jsonify({"error": "Movie not found."}), 404
    session_configs = get_session_configs(db)
    showtimes = [
        row_to_showtime(db, s, session_configs)
        for s in db.execute("SELECT * FROM showtimes WHERE movie_id = ? ORDER BY date ASC, start_time ASC", (movie_id,)).fetchall()
    ]
    return jsonify({"movie": row_to_movie(row), "showtimes": showtimes, "sessionConfigs": session_configs})


@app.get("/api/theatres")
def list_theatres():
    db = get_db()
    screens_map: dict[str, list[dict[str, Any]]] = {}
    for sc in db.execute("SELECT * FROM screens").fetchall():
        screens_map.setdefault(sc["theatre_id"], []).append({
            "id": sc["id"],
            "name": sc["name"],
            "format": sc["format"],
            "capacity": sc["capacity"],
        })
    theatres = [
        {
            "id": t["id"],
            "name": t["name"],
            "shortName": t["short_name"],
            "district": t["district"],
            "address": t["address"],
            "city": t["city"],
            "coordinates": {"lat": t["lat"], "lng": t["lng"]},
            "imageUrl": t["image_url"],
            "auditoriumImageUrl": t["auditorium_image_url"],
            "screens": screens_map.get(t["id"], []),
            "facilities": json.loads(t["facilities_json"]),
            "accessibilityFeatures": json.loads(t["accessibility_features_json"]),
            "isDemo": bool(t["is_demo"]),
        }
        for t in db.execute("SELECT * FROM theatres").fetchall()
    ]
    return jsonify({"theatres": theatres})


@app.get("/api/showtimes")
def list_showtimes():
    db = get_db()
    session_configs = get_session_configs(db)
    movie_id = (request.args.get("movieId") or "").strip()
    theatre_id = (request.args.get("theatreId") or "").strip()
    date_val = (request.args.get("date") or "").strip()
    clauses: list[str] = []
    params: list[Any] = []
    if movie_id:
        clauses.append("movie_id = ?")
        params.append(movie_id)
    if theatre_id:
        clauses.append("theatre_id = ?")
        params.append(theatre_id)
    if date_val:
        clauses.append("date = ?")
        params.append(date_val)
    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = db.execute(f"SELECT * FROM showtimes {where_sql} ORDER BY date ASC, start_time ASC", params).fetchall()
    return jsonify({"showtimes": [row_to_showtime(db, s, session_configs) for s in rows], "sessionConfigs": session_configs})


@app.get("/api/showtimes/sessions")
def get_showtime_sessions():
    db = get_db()
    return jsonify({"sessionConfigs": get_session_configs(db)})


@app.put("/api/showtimes/sessions")
@require_auth(("admin",))
def update_showtime_sessions():
    data = request.get_json(silent=True) or {}
    incoming = data.get("sessionConfigs")
    if not isinstance(incoming, list) or len(incoming) != 5:
        return jsonify({"error": "All 5 show session windows are required."}), 400
    expected_ids = ["Morning", "Matinee", "Afternoon", "Evening", "Night"]
    updated = []
    for idx, sid in enumerate(expected_ids):
        entry = next((item for item in incoming if isinstance(item, dict) and item.get("id") == sid), None)
        if not entry or not isinstance(entry.get("startTime"), str) or not isinstance(entry.get("endTime"), str):
            return jsonify({"error": f"Valid start and end time (HH:mm) required for {sid}."}), 400
        if init_db.time_to_minutes(entry["startTime"]) >= init_db.time_to_minutes(entry["endTime"]):
            return jsonify({"error": f"{sid} end time must be after start time."}), 400
        updated.append({
            "id": sid,
            "label": (entry.get("label") or sid).strip() or sid,
            "startTime": entry["startTime"],
            "endTime": entry["endTime"],
        })
    db = get_db()
    with db:
        db.execute("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('show_sessions_json', ?)", (json.dumps(updated),))
        for row in db.execute("SELECT id, start_time FROM showtimes").fetchall():
            db.execute("UPDATE showtimes SET session_name = ? WHERE id = ?", (init_db.classify_show_session(row["start_time"], updated), row["id"]))
    return jsonify({"sessionConfigs": updated})


@app.post("/api/showtimes")
@require_auth(("admin",))
def create_showtimes():
    data = request.get_json(silent=True) or {}
    movie_id = data.get("movieId")
    theatre_id = data.get("theatreId")
    screen_id = data.get("screenId")
    date_val = (data.get("date") or "").strip()
    raw_times = data.get("startTimes") if isinstance(data.get("startTimes"), list) else ([data.get("startTime")] if data.get("startTime") else [])
    times = sorted({str(t).strip() for t in raw_times if isinstance(t, str) and t.strip()})
    if not movie_id or not theatre_id or not date_val or not times:
        return jsonify({"error": "Movie, theatre, date, and at least one startTime (HH:mm) are required."}), 400

    db = get_db()
    movie = db.execute("SELECT * FROM movies WHERE id = ?", (movie_id,)).fetchone()
    theatre = db.execute("SELECT * FROM theatres WHERE id = ?", (theatre_id,)).fetchone()
    screen = db.execute("SELECT * FROM screens WHERE id = ? AND theatre_id = ?", (screen_id, theatre_id)).fetchone() if screen_id else db.execute("SELECT * FROM screens WHERE theatre_id = ? LIMIT 1", (theatre_id,)).fetchone()
    if not movie or not theatre or not screen:
        return jsonify({"error": "Valid movie, theatre, and screen are required."}), 400

    duration_min = max(30, min(360, int(data.get("durationMin") or movie["runtime_min"])))
    interval_min = max(0, min(60, int(data.get("intervalMin") if data.get("intervalMin") is not None else 15)))
    fee = max(0.0, min(250.0, float(data.get("bookingFeePerTicket") if data.get("bookingFeePerTicket") is not None else 30)))
    booking_status = data.get("bookingStatus") if data.get("bookingStatus") in ("open", "paused", "cancelled") else "open"
    fmt = (data.get("format") or screen["format"]).strip()
    pricing_in = data.get("pricing") if isinstance(data.get("pricing"), dict) else {}
    std = max(50.0, min(5000.0, float(pricing_in.get("Standard") or data.get("basePrice") or 260)))
    exc = max(50.0, min(5000.0, float(pricing_in.get("Executive") or (std + 110))))
    vip = max(50.0, min(8000.0, float(pricing_in.get("VIP Recliner") or (std + 280))))
    wch = max(50.0, min(5000.0, float(pricing_in.get("Wheelchair") or std)))
    pricing = {"Standard": std, "Executive": exc, "VIP Recliner": vip, "Wheelchair": wch}

    session_configs = get_session_configs(db)
    pending_candidates: list[dict[str, Any]] = []
    for st in times:
        cand = {"date": date_val, "startTime": st, "durationMin": duration_min, "intervalMin": interval_min}
        conflict = find_overlapping_showtime(db, theatre["id"], screen["id"], cand)
        if conflict:
            return jsonify({"error": f"Schedule overlap on {screen['name']} ({date_val} {st}) conflicts with {conflict['date']} {conflict['start_time']}."}), 409
        for prev in pending_candidates:
            if schedules_overlap(prev, cand):
                return jsonify({"error": f"Selected batch start times {prev['startTime']} and {st} overlap on {screen['name']}."}), 409
        pending_candidates.append(cand)

    created = []
    with db:
        for idx, st in enumerate(times):
            sid = f"shw_{int(datetime.datetime.now().timestamp() * 1000)}_{idx}_{secrets.token_hex(2)}"
            sname = init_db.classify_show_session(st, session_configs)
            db.execute(
                """
                INSERT INTO showtimes (
                  id, movie_id, theatre_id, screen_id, screen_name, date, start_time,
                  duration_min, interval_min, language, format, pricing_json,
                  booking_fee_per_ticket, booking_status, session_name, available_seats, is_demo
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
                """,
                (
                    sid, movie["id"], theatre["id"], screen["id"], screen["name"], date_val, st,
                    duration_min, interval_min, movie["language"], fmt, json.dumps(pricing),
                    fee, booking_status, sname, screen["capacity"],
                ),
            )
            created.append(row_to_showtime(db, db.execute("SELECT * FROM showtimes WHERE id = ?", (sid,)).fetchone(), session_configs))
    return jsonify({"showtime": created[0], "showtimes": created}), 201


@app.patch("/api/showtimes/<showtime_id>")
@require_auth(("admin",))
def update_showtime(showtime_id: str):
    data = request.get_json(silent=True) or {}
    db = get_db()
    shw = db.execute("SELECT * FROM showtimes WHERE id = ?", (showtime_id,)).fetchone()
    if not shw:
        return jsonify({"error": "Showtime not found."}), 404
    session_configs = get_session_configs(db)
    new_date = (data.get("date") or shw["date"]).strip()
    new_start = (data.get("startTime") or shw["start_time"]).strip()
    new_dur = max(30, min(360, int(data.get("durationMin") if data.get("durationMin") is not None else shw["duration_min"])))
    new_ivl = max(0, min(60, int(data.get("intervalMin") if data.get("intervalMin") is not None else shw["interval_min"])))
    new_status = data.get("bookingStatus") if data.get("bookingStatus") in ("open", "paused", "cancelled") else (shw["booking_status"] or "open")
    new_fmt = (data.get("format") or shw["format"]).strip()
    new_fee = max(0.0, min(250.0, float(data.get("bookingFeePerTicket") if data.get("bookingFeePerTicket") is not None else shw["booking_fee_per_ticket"])))
    pricing = json.loads(shw["pricing_json"])
    if isinstance(data.get("pricing"), dict):
        for tier in ("Standard", "Executive", "VIP Recliner", "Wheelchair"):
            if tier in data["pricing"] and float(data["pricing"][tier]) > 0:
                pricing[tier] = float(data["pricing"][tier])

    if new_status != "cancelled":
        conflict = find_overlapping_showtime(
            db, shw["theatre_id"], shw["screen_id"],
            {"date": new_date, "startTime": new_start, "durationMin": new_dur, "intervalMin": new_ivl},
            exclude_id=showtime_id,
        )
        if conflict:
            return jsonify({"error": f"Updated schedule overlaps with {conflict['date']} {conflict['start_time']} on {shw['screen_name']}."}), 409

    new_session = init_db.classify_show_session(new_start, session_configs)
    with db:
        db.execute(
            """
            UPDATE showtimes
            SET date = ?, start_time = ?, duration_min = ?, interval_min = ?, format = ?,
                pricing_json = ?, booking_fee_per_ticket = ?, booking_status = ?, session_name = ?
            WHERE id = ?
            """,
            (new_date, new_start, new_dur, new_ivl, new_fmt, json.dumps(pricing), new_fee, new_status, new_session, showtime_id),
        )
    updated = db.execute("SELECT * FROM showtimes WHERE id = ?", (showtime_id,)).fetchone()
    return jsonify({"showtime": row_to_showtime(db, updated, session_configs)})


@app.delete("/api/showtimes/<showtime_id>")
@require_auth(("admin",))
def delete_showtime(showtime_id: str):
    db = get_db()
    shw = db.execute("SELECT * FROM showtimes WHERE id = ?", (showtime_id,)).fetchone()
    if not shw:
        return jsonify({"error": "Showtime not found."}), 404
    now_epoch_min = int(datetime.datetime.now(datetime.timezone.utc).timestamp() // 60)
    if to_epoch_minutes(shw["date"], shw["start_time"]) <= now_epoch_min:
        return jsonify({"error": "Only future showtimes can be removed."}), 400
    bookings_count = db.execute("SELECT COUNT(*) FROM bookings WHERE showtime_id = ?", (showtime_id,)).fetchone()[0]
    if bookings_count > 0:
        return jsonify({"error": "Cannot delete a showtime with booking history. Set status to Cancelled or Paused instead."}), 409
    with db:
        db.execute("DELETE FROM seat_locks WHERE showtime_id = ?", (showtime_id,))
        db.execute("DELETE FROM showtimes WHERE id = ?", (showtime_id,))
    return jsonify({"deleted": showtime_id})


@app.get("/api/showtimes/<showtime_id>/seats")
def get_showtime_seats(showtime_id: str):
    db = get_db()
    shw = db.execute("SELECT * FROM showtimes WHERE id = ?", (showtime_id,)).fetchone()
    if not shw:
        return jsonify({"error": "Showtime not found."}), 404
    user = get_current_user()
    seats = compute_showtime_seats(db, shw, user["id"] if user else None)
    return jsonify({"showtimeId": showtime_id, "seats": seats})


@app.post("/api/showtimes/<showtime_id>/lock")
@require_auth()
def lock_seats(showtime_id: str):
    data = request.get_json(silent=True) or {}
    seat_ids = [s.strip().upper() for s in data.get("seats", []) if isinstance(s, str) and s.strip()]
    if not seat_ids or len(seat_ids) > 8:
        return jsonify({"error": "Select between 1 and 8 seats."}), 400
    db = get_db()
    shw = db.execute("SELECT * FROM showtimes WHERE id = ?", (showtime_id,)).fetchone()
    if not shw:
        return jsonify({"error": "Showtime not found."}), 404
    if (shw["booking_status"] or "open") != "open":
        return jsonify({"error": f"Bookings for this showtime are currently {shw['booking_status']}."}), 409
    current_seats = {s["seatId"]: s for s in compute_showtime_seats(db, shw, g.current_user["id"])}
    for sid in seat_ids:
        seat = current_seats.get(sid)
        if not seat or seat["status"] in ("booked", "maintenance") or (seat["status"] == "locked" and not seat["lockedByCurrentUser"]):
            return jsonify({"error": f"Seat {sid} is no longer available."}), 409
    locked_until = now_iso(LOCK_MINUTES * 60)
    with db:
        for sid in seat_ids:
            db.execute(
                "INSERT OR REPLACE INTO seat_locks (showtime_id, seat_id, user_id, locked_until) VALUES (?, ?, ?, ?)",
                (showtime_id, sid, g.current_user["id"], locked_until),
            )
    return jsonify({"lockedUntil": locked_until, "seats": compute_showtime_seats(db, shw, g.current_user["id"])})


@app.get("/api/snacks")
def list_snacks():
    db = get_db()
    combos = {c["id"]: c for c in db.execute("SELECT * FROM combos").fetchall()}
    snacks = []
    for s in db.execute("SELECT * FROM snacks").fetchall():
        c = combos.get(s["id"])
        snacks.append({
            "id": s["id"],
            "name": s["name"],
            "description": s["description"],
            "category": s["category"],
            "price": s["price"],
            "prepTimeMin": s["prep_time_min"],
            "calories": s["calories"],
            "imageUrl": s["image_url"],
            "available": bool(s["available"]),
            "accentColor": s["accent_color"],
            "isCombo": c is not None,
            "comboItems": json.loads(c["combo_items_json"]) if c else None,
            "individualTotal": c["individual_total"] if c else None,
            "savingsAmount": c["savings_amount"] if c else None,
            "drinkVariants": json.loads(s["drink_variants_json"]) if s["drink_variants_json"] else None,
            "drinkSizes": json.loads(s["drink_sizes_json"]) if s["drink_sizes_json"] else None,
            "isDemo": bool(s["is_demo"]),
        })
    return jsonify({"snacks": snacks})


@app.get("/api/bookings")
@require_auth()
def list_bookings():
    db = get_db()
    if g.current_user["role"] in ("staff", "admin"):
        rows = db.execute("SELECT * FROM bookings ORDER BY created_at DESC").fetchall()
    else:
        rows = db.execute("SELECT * FROM bookings WHERE user_id = ? ORDER BY created_at DESC", (g.current_user["id"],)).fetchall()
    return jsonify({"bookings": [_row_to_booking(r) for r in rows]})


def _row_to_booking(r: sqlite3.Row) -> dict[str, Any]:
    keys = r.keys()
    return {
        "id": r["id"],
        "userId": r["user_id"],
        "userName": r["user_name"],
        "userEmail": r["user_email"],
        "showtimeId": r["showtime_id"],
        "movieId": r["movie_id"],
        "movieTitle": r["movie_title"],
        "theatreId": r["theatre_id"],
        "theatreName": r["theatre_name"],
        "screenName": r["screen_name"],
        "date": r["date"],
        "startTime": r["start_time"],
        "durationMin": r["duration_min"] if "duration_min" in keys else None,
        "intervalMin": r["interval_min"] if "interval_min" in keys else None,
        "seats": json.loads(r["seats_json"]),
        "seatSubtotal": r["seat_subtotal"],
        "bookingFee": r["booking_fee"],
        "taxAmount": r["tax_amount"],
        "totalAmount": r["total_amount"],
        "paymentMode": r["payment_mode"],
        "paymentStatus": r["payment_status"],
        "bookingStatus": r["booking_status"],
        "qrToken": r["qr_token"],
        "qrVerifiedAt": r["qr_verified_at"],
        "qrVerifiedBy": r["qr_verified_by"],
        "statusHistory": json.loads(r["status_history_json"]),
        "isDemo": bool(r["is_demo"]),
        "createdAt": r["created_at"],
    }


@app.post("/api/bookings")
@require_auth()
def create_booking():
    data = request.get_json(silent=True) or {}
    showtime_id = data.get("showtimeId")
    seat_ids = sorted({s.strip().upper() for s in data.get("seats", []) if isinstance(s, str) and s.strip()})
    if not showtime_id or not seat_ids or len(seat_ids) > 8:
        return jsonify({"error": "Showtime and 1–8 seats are required."}), 400
    db = get_db()
    shw = db.execute("SELECT * FROM showtimes WHERE id = ?", (showtime_id,)).fetchone()
    if not shw:
        return jsonify({"error": "Showtime not found."}), 404
    if (shw["booking_status"] or "open") != "open":
        return jsonify({"error": f"Bookings for this showtime are currently {shw['booking_status']}."}), 409
    movie = db.execute("SELECT * FROM movies WHERE id = ?", (shw["movie_id"],)).fetchone()
    theatre = db.execute("SELECT * FROM theatres WHERE id = ?", (shw["theatre_id"],)).fetchone()
    seat_map = {s["seatId"]: s for s in compute_showtime_seats(db, shw, g.current_user["id"])}
    subtotal = 0.0
    for sid in seat_ids:
        seat = seat_map.get(sid)
        if not seat or seat["status"] in ("booked", "maintenance") or (seat["status"] == "locked" and not seat["lockedByCurrentUser"]):
            return jsonify({"error": f"Seat {sid} is unavailable or locked by another guest."}), 409
        subtotal += float(seat["price"])
    booking_fee = round(float(shw["booking_fee_per_ticket"]) * len(seat_ids), 2)
    tax = round((subtotal + booking_fee) * 0.18, 2)
    total = round(subtotal + booking_fee + tax, 2)
    booking_id = f"BKG-2026-{secrets.randbelow(9000) + 1000}"
    qr_token = init_db.sign_qr_token("MM-TKT", booking_id, QR_SECRET)
    created_at = now_iso()
    history = [{"status": "confirmed", "timestamp": created_at, "note": "DEMO PAYMENT confirmed & digital QR issued"}]
    with db:
        db.execute(
            """
            INSERT INTO bookings (
              id, user_id, user_name, user_email, showtime_id, movie_id, movie_title,
              theatre_id, theatre_name, screen_name, date, start_time, duration_min, interval_min,
              seats_json, seat_subtotal, booking_fee, tax_amount, total_amount, payment_mode,
              payment_status, booking_status, qr_token, qr_verified_at, qr_verified_by,
              status_history_json, is_demo, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'demo', 'demo_paid', 'confirmed', ?, NULL, NULL, ?, ?, ?)
            """,
            (
                booking_id, g.current_user["id"], g.current_user["name"], g.current_user["email"],
                showtime_id, movie["id"], movie["title"], theatre["id"], theatre["name"],
                shw["screen_name"], shw["date"], shw["start_time"], shw["duration_min"], shw["interval_min"],
                json.dumps(seat_ids), round(subtotal, 2), booking_fee, tax, total, qr_token, json.dumps(history),
                1 if g.current_user["is_demo"] else 0, created_at,
            ),
        )
        db.execute(
            "INSERT INTO payments (id, booking_id, user_id, amount, payment_mode, payment_status, created_at) VALUES (?, ?, ?, ?, 'demo', 'demo_paid', ?)",
            (f"pay_{booking_id}", booking_id, g.current_user["id"], total, created_at),
        )
        for sid in seat_ids:
            db.execute("DELETE FROM seat_locks WHERE showtime_id = ? AND seat_id = ?", (showtime_id, sid))
    created = db.execute("SELECT * FROM bookings WHERE id = ?", (booking_id,)).fetchone()
    return jsonify({"booking": _row_to_booking(created)}), 201


@app.post("/api/bookings/<booking_id>/cancel")
@require_auth()
def cancel_booking(booking_id: str):
    db = get_db()
    b = db.execute("SELECT * FROM bookings WHERE id = ?", (booking_id,)).fetchone()
    if not b:
        return jsonify({"error": "Booking not found."}), 404
    if b["user_id"] != g.current_user["id"] and g.current_user["role"] not in ("staff", "admin"):
        return jsonify({"error": "Access denied."}), 403
    if b["booking_status"] == "cancelled":
        return jsonify({"error": "Booking is already cancelled."}), 409
    history = json.loads(b["status_history_json"])
    history.append({"status": "cancelled", "timestamp": now_iso(), "note": "Cancelled — Demo refund pending"})
    with db:
        db.execute(
            "UPDATE bookings SET booking_status = 'cancelled', payment_status = 'refund_pending', status_history_json = ? WHERE id = ?",
            (json.dumps(history), booking_id),
        )
        db.execute("UPDATE payments SET payment_status = 'refund_pending' WHERE booking_id = ?", (booking_id,))
    return jsonify({"booking": _row_to_booking(db.execute("SELECT * FROM bookings WHERE id = ?", (booking_id,)).fetchone())})


@app.post("/api/bookings/verify-qr")
@require_auth(("staff", "admin"))
def verify_ticket_qr():
    data = request.get_json(silent=True) or {}
    token = (data.get("qrToken") or "").strip()
    db = get_db()
    b = db.execute("SELECT * FROM bookings WHERE qr_token = ?", (token,)).fetchone()
    if not b:
        return jsonify({"error": "Ticket QR not found."}), 404
    if b["booking_status"] == "cancelled":
        return jsonify({"error": "Cannot check in a cancelled ticket."}), 409
    if b["qr_verified_at"]:
        return jsonify({"error": f"Ticket already verified at {b['qr_verified_at']}."}), 409
    ts = now_iso()
    history = json.loads(b["status_history_json"])
    history.append({"status": "checked_in", "timestamp": ts, "note": f"Checked in by {g.current_user['name']}"})
    with db:
        db.execute(
            "UPDATE bookings SET booking_status = 'checked_in', qr_verified_at = ?, qr_verified_by = ?, status_history_json = ? WHERE id = ?",
            (ts, g.current_user["name"], json.dumps(history), b["id"]),
        )
    return jsonify({"booking": _row_to_booking(db.execute("SELECT * FROM bookings WHERE id = ?", (b["id"],)).fetchone())})


@app.get("/api/snack-orders")
@require_auth()
def list_snack_orders():
    db = get_db()
    if g.current_user["role"] in ("staff", "admin"):
        rows = db.execute("SELECT * FROM snack_orders ORDER BY created_at DESC").fetchall()
    else:
        rows = db.execute("SELECT * FROM snack_orders WHERE user_id = ? ORDER BY created_at DESC", (g.current_user["id"],)).fetchall()
    return jsonify({"orders": [_row_to_snack_order(db, r) for r in rows]})


def _row_to_snack_order(db: sqlite3.Connection, r: sqlite3.Row) -> dict[str, Any]:
    stages = {
        ds["stage"]: ds["updated_at"]
        for ds in db.execute("SELECT stage, updated_at FROM delivery_status WHERE order_id = ? ORDER BY id ASC", (r["id"],)).fetchall()
    }
    return {
        "id": r["id"],
        "userId": r["user_id"],
        "userName": r["user_name"],
        "bookingId": r["booking_id"],
        "theatreId": r["theatre_id"],
        "theatreName": r["theatre_name"],
        "screenName": r["screen_name"],
        "seats": json.loads(r["seats_json"]),
        "items": json.loads(r["items_json"]),
        "totalAmount": r["total_amount"],
        "stage": r["stage"],
        "stageTimestamps": stages,
        "estimatedPrepMin": r["estimated_prep_min"],
        "estimatedDeliveryAt": r["estimated_delivery_at"],
        "assignedStaffName": r["assigned_staff_name"],
        "snackQrToken": r["snack_qr_token"],
        "qrVerifiedAt": r["qr_verified_at"],
        "qrVerifiedBy": r["qr_verified_by"],
        "notes": r["notes"],
        "isDemo": bool(r["is_demo"]),
        "createdAt": r["created_at"],
    }


@app.post("/api/snack-orders")
@require_auth()
def create_snack_order():
    data = request.get_json(silent=True) or {}
    booking_id = data.get("bookingId")
    req_items = data.get("items", [])
    if not booking_id or not req_items:
        return jsonify({"error": "Confirmed bookingId and snack items are required."}), 400
    db = get_db()
    booking = db.execute("SELECT * FROM bookings WHERE id = ?", (booking_id,)).fetchone()
    if not booking or booking["booking_status"] == "cancelled":
        return jsonify({"error": "Active confirmed booking required for seat delivery."}), 400
    if booking["user_id"] != g.current_user["id"] and g.current_user["role"] != "admin":
        return jsonify({"error": "Access denied for this booking."}), 403

    menu = {s["id"]: s for s in db.execute("SELECT * FROM snacks").fetchall()}
    order_items = []
    total = 0.0
    max_prep = 3
    for entry in req_items:
        snk = menu.get(entry.get("snackId"))
        qty = int(entry.get("quantity", 1))
        if not snk or qty < 1 or qty > 20:
            return jsonify({"error": "Invalid snack selection or quantity."}), 400
        unit_price = float(snk["price"])
        if snk["drink_sizes_json"] and entry.get("drinkSize"):
            for sz in json.loads(snk["drink_sizes_json"]):
                if sz["label"] == entry.get("drinkSize"):
                    unit_price += float(sz["priceDelta"])
        total += unit_price * qty
        max_prep = max(max_prep, int(snk["prep_time_min"]))
        order_items.append({
            "snackId": snk["id"],
            "name": snk["name"],
            "quantity": qty,
            "unitPrice": round(unit_price, 2),
            "drinkVariant": entry.get("drinkVariant"),
            "drinkSize": entry.get("drinkSize"),
        })

    # Duplicate submission guard within 10s
    recent = db.execute(
        "SELECT id, items_json, created_at FROM snack_orders WHERE user_id = ? AND booking_id = ? ORDER BY created_at DESC LIMIT 1",
        (g.current_user["id"], booking_id),
    ).fetchone()
    if recent and recent["items_json"] == json.dumps(order_items):
        return jsonify({"error": "Duplicate snack order detected. Please wait before submitting again."}), 409

    order_id = f"SNK-2026-{secrets.randbelow(9000) + 1000}"
    token = init_db.sign_qr_token("MM-SNK", order_id, QR_SECRET)
    created_at = now_iso()
    est_deliv = now_iso((max_prep + 4) * 60)
    with db:
        db.execute(
            """
            INSERT INTO snack_orders (
              id, user_id, user_name, booking_id, theatre_id, theatre_name, screen_name,
              seats_json, items_json, total_amount, stage, estimated_prep_min,
              estimated_delivery_at, assigned_staff_name, snack_qr_token,
              qr_verified_at, qr_verified_by, notes, is_demo, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'order_placed', ?, ?, NULL, ?, NULL, NULL, ?, ?, ?)
            """,
            (
                order_id, g.current_user["id"], g.current_user["name"], booking_id,
                booking["theatre_id"], booking["theatre_name"], booking["screen_name"],
                booking["seats_json"], json.dumps(order_items), round(total, 2),
                max_prep, est_deliv, token, data.get("notes"),
                1 if g.current_user["is_demo"] else 0, created_at,
            ),
        )
        db.execute("INSERT INTO delivery_status (order_id, stage, updated_at) VALUES (?, 'order_placed', ?)", (order_id, created_at))
    row = db.execute("SELECT * FROM snack_orders WHERE id = ?", (order_id,)).fetchone()
    return jsonify({"order": _row_to_snack_order(db, row)}), 201


@app.post("/api/snack-orders/<order_id>/advance")
@require_auth(("staff", "admin"))
def advance_snack_order(order_id: str):
    db = get_db()
    ord_row = db.execute("SELECT * FROM snack_orders WHERE id = ?", (order_id,)).fetchone()
    if not ord_row:
        return jsonify({"error": "Snack order not found."}), 404
    idx = SNACK_STAGE_SEQUENCE.index(ord_row["stage"])
    if idx >= len(SNACK_STAGE_SEQUENCE) - 1:
        return jsonify({"error": "Order has already been delivered."}), 409
    next_stage = SNACK_STAGE_SEQUENCE[idx + 1]
    ts = now_iso()
    with db:
        db.execute(
            "UPDATE snack_orders SET stage = ?, assigned_staff_name = COALESCE(assigned_staff_name, ?) WHERE id = ?",
            (next_stage, g.current_user["name"], order_id),
        )
        db.execute("INSERT OR REPLACE INTO delivery_status (order_id, stage, updated_at) VALUES (?, ?, ?)", (order_id, next_stage, ts))
    return jsonify({"order": _row_to_snack_order(db, db.execute("SELECT * FROM snack_orders WHERE id = ?", (order_id,)).fetchone())})


@app.get("/api/qr/<token>.png")
def generate_qr_png(token: str):
    try:
        import qrcode  # type: ignore
    except ImportError:
        return jsonify({"error": "Install qrcode[pil] via requirements.txt to render PNG QR codes."}), 501
    img = qrcode.make(token)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    return send_file(buf, mimetype="image/png")


@app.post("/api/admin/reset-demo")
@require_auth(("admin",))
def admin_reset_demo():
    counts = init_db.initialize_database(DB_PATH, reset_demo=True)
    return jsonify({"ok": True, "counts": counts})


@app.get("/")
def serve_root():
    if DIST_DIR.exists() and (DIST_DIR / "index.html").exists():
        return send_from_directory(str(DIST_DIR), "index.html")
    return Response(
        """
        <!doctype html>
        <html lang="en">
        <head>
          <meta charset="utf-8" />
          <title>Movie Magic — Local Python Flask & SQLite Runtime</title>
          <style>
            body { background: #08070D; color: #F5F2FA; font-family: system-ui, sans-serif; padding: 3rem; max-width: 780px; margin: auto; line-height: 1.6; }
            .card { background: #120D20; border: 1px solid rgba(139,92,246,0.35); border-radius: 16px; padding: 2rem; }
            .badge { display: inline-block; background: rgba(216,181,106,0.16); color: #D8B56A; border: 1px solid rgba(216,181,106,0.4); padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; }
            code { background: rgba(255,255,255,0.08); padding: 2px 6px; border-radius: 6px; }
            a { color: #B56CFF; }
          </style>
        </head>
        <body>
          <div class="card">
            <span class="badge">LOCAL DEMO MODE • ZERO API KEYS</span>
            <h1>Movie Magic — Python Flask &amp; SQLite Backend Active</h1>
            <p>SQLite database is live at <code>server/data/movie_magic.db</code>. API endpoints are serving at <a href="/api/health">/api/health</a>, <a href="/api/movies">/api/movies</a>, <a href="/api/theatres">/api/theatres</a>, and <a href="/api/snacks">/api/snacks</a>.</p>
            <p>To serve the full 3D React &amp; Three.js frontend through Flask, run <code>npm run build</code> once and refresh this page (or run <code>npm run dev</code> on port 3000).</p>
          </div>
        </body>
        </html>
        """,
        mimetype="text/html",
    )


if __name__ == "__main__":
    init_db.initialize_database(DB_PATH)
    port = int(os.environ.get("FLASK_PORT", "5000"))
    print(f"Movie Magic Flask + SQLite running at http://127.0.0.1:{port} (Zero API keys required)")
    app.run(host="0.0.0.0", port=port, debug=False)
