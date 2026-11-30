import datetime
import re
import sqlite3
from contextlib import closing
from pathlib import Path

from flask import Flask, abort, jsonify, request, send_from_directory
from werkzeug.exceptions import HTTPException

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "kratiseis.db"

# Μόνο αυτά τα αρχεία σερβίρονται. Οτιδήποτε άλλο (server.py, βάση) δίνει 404.
SERVED_FILES = {"index.html", "kratisi.html", "style.css", "app.js"}

ROOMS = [
    {"id": "A1", "onoma": "Αίθουσα Α1", "orofos": 1, "xoritikotita": 4,
     "exoplismos": ["Πρίζες", "Λευκοπίνακας"]},
    {"id": "A2", "onoma": "Αίθουσα Α2", "orofos": 1, "xoritikotita": 6,
     "exoplismos": ["Πρίζες", "Οθόνη"]},
    {"id": "B1", "onoma": "Αίθουσα Β1", "orofos": 2, "xoritikotita": 8,
     "exoplismos": ["Πρίζες", "Προτζέκτορας", "Λευκοπίνακας"]},
    {"id": "B2", "onoma": "Αίθουσα Β2", "orofos": 2, "xoritikotita": 2,
     "exoplismos": ["Πρίζες"]},
    {"id": "G1", "onoma": "Αίθουσα Γ1", "orofos": 3, "xoritikotita": 10,
     "exoplismos": ["Πρίζες", "Προτζέκτορας", "Οθόνη"]},
    {"id": "G2", "onoma": "Αίθουσα Γ2", "orofos": 3, "xoritikotita": 4,
     "exoplismos": ["Πρίζες"]},
]
ROOM_IDS = {room["id"] for room in ROOMS}

DATE_RE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")
TIME_RE = re.compile(r"([01][0-9]|2[0-3]):[0-5][0-9]")
EMAIL_RE = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")
MAX_NAME = 100
MAX_EMAIL = 254

app = Flask(__name__, static_folder=None)  # static_folder=None: κανένας αυτόματος φάκελος /static
app.json.ensure_ascii = False  # τα ελληνικά εμφανίζονται κανονικά στο JSON
app.json.sort_keys = False
app.config["MAX_CONTENT_LENGTH"] = 10 * 1024  # αιτήματα μεγαλύτερα από 10 KB απορρίπτονται


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with closing(get_db()) as conn, conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS bookings (
                id         INTEGER PRIMARY KEY AUTOINCREMENT,
                room       TEXT NOT NULL,
                date       TEXT NOT NULL,
                time       TEXT NOT NULL,
                name       TEXT NOT NULL,
                email      TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE (room, date, time)
            )
            """
        )


def is_valid_date(value):
    if not isinstance(value, str) or not DATE_RE.fullmatch(value):
        return False
    try:
        datetime.date.fromisoformat(value)
    except ValueError:
        return False
    return True


def is_valid_time(value):
    return isinstance(value, str) and TIME_RE.fullmatch(value) is not None


def make_code(booking_id):
    return "KR-%06d" % booking_id


def error(message, status):
    return jsonify(error=message), status


@app.errorhandler(HTTPException)
def http_error(e):
    messages = {
        404: "Δεν βρέθηκε.",
        405: "Η μέθοδος δεν επιτρέπεται.",
        413: "Το αίτημα είναι πολύ μεγάλο.",
    }
    return error(messages.get(e.code, "Παρουσιάστηκε σφάλμα."), e.code)


@app.get("/")
def home():
    return send_from_directory(BASE_DIR, "index.html")


@app.get("/<path:filename>")
def serve_file(filename):
    if filename not in SERVED_FILES:
        abort(404)
    return send_from_directory(BASE_DIR, filename)


@app.get("/api/rooms")
def api_rooms():
    date = request.args.get("date", "")
    time = request.args.get("time", "")
    if not is_valid_date(date):
        return error("Η ημερομηνία δεν είναι έγκυρη. Χρησιμοποίησε τη μορφή ΕΕΕΕ-ΜΜ-ΗΗ.", 400)
    if not is_valid_time(time):
        return error("Η ώρα δεν είναι έγκυρη. Χρησιμοποίησε τη μορφή ΩΩ:ΛΛ.", 400)

    with closing(get_db()) as conn:
        rows = conn.execute(
            "SELECT room FROM bookings WHERE date = ? AND time = ?", (date, time)
        ).fetchall()
    busy = {row["room"] for row in rows}

    result = []
    for room in ROOMS:
        item = dict(room)
        item["free"] = room["id"] not in busy
        result.append(item)
    return jsonify(result)


@app.get("/api/bookings")
def list_bookings():
    with closing(get_db()) as conn:
        rows = conn.execute(
            "SELECT id, room, date, time, name FROM bookings ORDER BY date, time, room"
        ).fetchall()
    return jsonify([
        {
            "code": make_code(row["id"]),
            "room": row["room"],
            "date": row["date"],
            "time": row["time"],
            "name": row["name"],
        }
        for row in rows
    ])


@app.post("/api/bookings")
def create_booking():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error("Το αίτημα πρέπει να είναι JSON με τα πεδία room, date, time, name, email.", 400)

    room = data.get("room")
    date = data.get("date")
    time = data.get("time")
    name = data.get("name")
    email = data.get("email")

    if not isinstance(room, str) or room not in ROOM_IDS:
        return error("Η αίθουσα δεν υπάρχει.", 400)
    if not is_valid_date(date):
        return error("Η ημερομηνία δεν είναι έγκυρη. Χρησιμοποίησε τη μορφή ΕΕΕΕ-ΜΜ-ΗΗ.", 400)
    if not is_valid_time(time):
        return error("Η ώρα δεν είναι έγκυρη. Χρησιμοποίησε τη μορφή ΩΩ:ΛΛ.", 400)
    if not isinstance(name, str) or not name.strip():
        return error("Το όνομα δεν μπορεί να είναι κενό.", 400)
    name = name.strip()
    if len(name) > MAX_NAME:
        return error("Το όνομα είναι πολύ μεγάλο (έως %d χαρακτήρες)." % MAX_NAME, 400)
    if not isinstance(email, str):
        return error("Το email δεν είναι έγκυρο.", 400)
    email = email.strip()
    if len(email) > MAX_EMAIL or not EMAIL_RE.fullmatch(email):
        return error("Το email δεν είναι έγκυρο.", 400)

    with closing(get_db()) as conn:
        try:
            with conn:
                cursor = conn.execute(
                    "INSERT INTO bookings (room, date, time, name, email) VALUES (?, ?, ?, ?, ?)",
                    (room, date, time, name, email),
                )
        except sqlite3.IntegrityError:
            return error("Η αίθουσα είναι ήδη κρατημένη εκείνη την ώρα.", 409)
        booking_id = cursor.lastrowid

    return jsonify(code=make_code(booking_id), message="Η κράτηση καταχωρήθηκε."), 201


init_db()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8000, debug=False)