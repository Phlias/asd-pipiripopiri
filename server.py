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
ROOMS_BY_ID = {room["id"]: room for room in ROOMS}

# private = κρατάς ολόκληρη την αίθουσα, shared = κρατάς μόνο θέσεις σε κοινή αίθουσα
MODES = ("private", "shared")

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
    # isolation_level=None: τις συναλλαγές (BEGIN/COMMIT) τις ορίζουμε εμείς.
    conn = sqlite3.connect(DB_PATH, timeout=10, isolation_level=None)
    conn.row_factory = sqlite3.Row
    return conn


def create_table(conn):
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS bookings (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            room       TEXT NOT NULL,
            date       TEXT NOT NULL,
            time       TEXT NOT NULL,
            name       TEXT NOT NULL,
            email      TEXT NOT NULL,
            people     INTEGER NOT NULL DEFAULT 1,
            mode       TEXT NOT NULL DEFAULT 'private' CHECK (mode IN ('private', 'shared')),
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )


def init_db():
    with closing(get_db()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            columns = [row["name"] for row in conn.execute("PRAGMA table_info(bookings)")]
            if columns and "mode" not in columns:
                # Παλιά βάση (μία κράτηση ανά αίθουσα και ώρα): μετατροπή στο νέο σχήμα.
                # Οι παλιές κρατήσεις γίνονται private με 1 άτομο.
                conn.execute("ALTER TABLE bookings RENAME TO bookings_old")
                create_table(conn)
                conn.execute(
                    "INSERT INTO bookings (id, room, date, time, name, email, created_at) "
                    "SELECT id, room, date, time, name, email, created_at FROM bookings_old"
                )
                conn.execute("DROP TABLE bookings_old")
            else:
                create_table(conn)
            # Δεύτερη δικλείδα: το πολύ μία private κράτηση ανά αίθουσα και ώρα.
            conn.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS one_private_per_slot "
                "ON bookings (room, date, time) WHERE mode = 'private'"
            )
            conn.execute("COMMIT")
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK")
            raise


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


def slot_summary(rows, capacity):
    """Κατάσταση μιας αίθουσας για μία ημερομηνία και ώρα, από τις κρατήσεις της."""
    has_private = any(row["mode"] == "private" for row in rows)
    taken = sum(row["people"] for row in rows if row["mode"] == "shared")
    return {
        "free": len(rows) == 0,
        "private": has_private,
        "seats_left": 0 if has_private else max(capacity - taken, 0),
    }


def conflict_message(mode, people, capacity, rows):
    """Επιστρέφει μήνυμα αν η νέα κράτηση δεν χωράει, αλλιώς None."""
    state = slot_summary(rows, capacity)
    if mode == "private":
        if state["private"]:
            return "Η αίθουσα είναι ήδη κρατημένη εκείνη την ώρα."
        if rows:
            return "Η αίθουσα έχει ήδη κρατημένες θέσεις εκείνη την ώρα, οπότε δεν μπορεί να κρατηθεί ολόκληρη."
        return None
    if state["private"]:
        return "Η αίθουσα είναι κρατημένη ολόκληρη εκείνη την ώρα."
    if people > state["seats_left"]:
        return "Δεν υπάρχουν αρκετές ελεύθερες θέσεις (ελεύθερες: %d)." % state["seats_left"]
    return None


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
            "SELECT room, mode, people FROM bookings WHERE date = ? AND time = ?", (date, time)
        ).fetchall()
    rows_by_room = {}
    for row in rows:
        rows_by_room.setdefault(row["room"], []).append(row)

    result = []
    for room in ROOMS:
        item = dict(room)
        item.update(slot_summary(rows_by_room.get(room["id"], []), room["xoritikotita"]))
        result.append(item)
    return jsonify(result)


@app.get("/api/bookings")
def list_bookings():
    with closing(get_db()) as conn:
        rows = conn.execute(
            "SELECT id, room, date, time, name, people, mode FROM bookings "
            "ORDER BY date, time, room, id"
        ).fetchall()
    return jsonify([
        {
            "code": make_code(row["id"]),
            "room": row["room"],
            "date": row["date"],
            "time": row["time"],
            "name": row["name"],
            "people": row["people"],
            "mode": row["mode"],
        }
        for row in rows
    ])


@app.post("/api/bookings")
def create_booking():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error("Το αίτημα πρέπει να είναι JSON με τα πεδία room, date, time, name, email.", 400)

    room_id = data.get("room")
    date = data.get("date")
    time = data.get("time")
    name = data.get("name")
    email = data.get("email")
    mode = data.get("mode", "private")  # προαιρετικό: χωρίς mode η κράτηση είναι ολόκληρη η αίθουσα
    people = data.get("people", 1)  # προαιρετικό: χωρίς people θεωρείται 1 άτομο

    if not isinstance(room_id, str) or room_id not in ROOMS_BY_ID:
        return error("Η αίθουσα δεν υπάρχει.", 400)
    room = ROOMS_BY_ID[room_id]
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
    if not isinstance(mode, str) or mode not in MODES:
        return error("Ο τύπος κράτησης δεν είναι έγκυρος (private ή shared).", 400)
    if isinstance(people, bool) or not isinstance(people, int) or people < 1:
        return error("Ο αριθμός ατόμων πρέπει να είναι ακέραιος αριθμός τουλάχιστον 1.", 400)
    if people > room["xoritikotita"]:
        return error("Η αίθουσα χωράει έως %d άτομα." % room["xoritikotita"], 400)

    # BEGIN IMMEDIATE: κλειδώνει τη βάση για εγγραφή, ώστε ο έλεγχος και η εισαγωγή
    # να γίνονται χωρίς να παρεμβάλλεται άλλη κράτηση.
    with closing(get_db()) as conn:
        conn.execute("BEGIN IMMEDIATE")
        try:
            rows = conn.execute(
                "SELECT mode, people FROM bookings WHERE room = ? AND date = ? AND time = ?",
                (room_id, date, time),
            ).fetchall()
            message = conflict_message(mode, people, room["xoritikotita"], rows)
            if message is None:
                cursor = conn.execute(
                    "INSERT INTO bookings (room, date, time, name, email, people, mode) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (room_id, date, time, name, email, people, mode),
                )
                booking_id = cursor.lastrowid
                conn.execute("COMMIT")
            else:
                conn.execute("ROLLBACK")
        except sqlite3.IntegrityError:
            conn.execute("ROLLBACK")
            return error("Η αίθουσα είναι ήδη κρατημένη εκείνη την ώρα.", 409)
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK")
            raise

    if message is not None:
        return error(message, 409)
    return jsonify(code=make_code(booking_id), message="Η κράτηση καταχωρήθηκε."), 201


init_db()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8000, debug=False)