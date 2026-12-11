import hashlib
import hmac
import json
import os
import secrets
import sqlite3
from datetime import datetime
from http import cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "mood_diary.db")
SECRET_KEY = os.environ.get("DIARY_SECRET_KEY", "mood-diary-secret-key-2026")
SESSIONS: dict[str, int] = {}


def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode("utf-8")).hexdigest()


def sign_session(token: str) -> str:
    sig = hmac.new(SECRET_KEY.encode("utf-8"), token.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{token}.{sig}"


def verify_session(raw_value: str | None) -> int | None:
    if not raw_value or "." not in raw_value:
        return None
    token, sig = raw_value.rsplit(".", 1)
    expected = hmac.new(SECRET_KEY.encode("utf-8"), token.encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected):
        return None
    return SESSIONS.get(token)


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db() -> None:
    with get_conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'user',
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS mood_entries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                entry_date TEXT NOT NULL,
                mood_score INTEGER NOT NULL CHECK (mood_score BETWEEN 1 AND 5),
                sleep_hours REAL NOT NULL CHECK (sleep_hours BETWEEN 0 AND 24),
                weather TEXT NOT NULL,
                activity TEXT NOT NULL,
                note TEXT,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
            """
        )

        now_str = datetime.now().strftime("%Y-%m-%d %H:%M")

        user_row = conn.execute("SELECT id FROM users WHERE email = ?", ("user@diary.local",)).fetchone()
        if not user_row:
            cur = conn.execute(
                """
                INSERT INTO users (username, email, password_hash, role, created_at)
                VALUES (?, ?, ?, 'user', ?)
                """,
                ("Пользователь", "user@diary.local", hash_password("123456"), now_str),
            )
            user_id = cur.lastrowid

            sample_entries = [
                (
                    user_id,
                    "2026-11-23",
                    4,
                    8.0,
                    "Солнечно",
                    "Проект",
                    "Продуктивно поработала над текущим проектом, причесала детали и собрала всё в порядок к концу дня.",
                ),
                (
                    user_id,
                    "2026-11-22",
                    5,
                    8.5,
                    "Ясно",
                    "Прогулка",
                    "Отличное настроение! Вышла погулять в солнечный день, отлично перезагрузилась и набралась сил.",
                ),
                (
                    user_id,
                    "2026-11-21",
                    3,
                    6.0,
                    "Облачно",
                    "Работа",
                    "Немного устала из-за нехватки сна и плотного графика, но основные задачи на день закрыла.",
                ),
                (
                    user_id,
                    "2026-11-20",
                    4,
                    7.5,
                    "Солнечно",
                    "Учеба",
                    "Спокойный день: разобралась с учебными материалами без спешки и вечером выделила время на отдых.",
                ),
            ]
            conn.executemany(
                """
                INSERT INTO mood_entries (user_id, entry_date, mood_score, sleep_hours, weather, activity, note)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                sample_entries,
            )

        admin_row = conn.execute("SELECT id FROM users WHERE email = ?", ("admin@diary.local",)).fetchone()
        if not admin_row:
            conn.execute(
                """
                INSERT INTO users (username, email, password_hash, role, created_at)
                VALUES (?, ?, ?, 'admin', ?)
                """,
                ("Администратор", "admin@diary.local", hash_password("123456"), now_str),
            )


def get_user_by_id(user_id: int) -> dict | None:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT id, username, email, role, created_at FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
        return dict(row) if row else None


def parse_entry_payload(data: dict) -> tuple[bool, str | tuple]:
    entry_date = (data.get("entry_date") or "").strip()
    mood_score = data.get("mood_score")
    sleep_hours = data.get("sleep_hours")
    weather = (data.get("weather") or "").strip()
    activity = (data.get("activity") or "").strip()
    note = (data.get("note") or "").strip()

    if not entry_date or mood_score is None or sleep_hours is None or not weather or not activity:
        return False, "Заполните обязательные поля записи"

    try:
        mood_int = int(mood_score)
        sleep_float = float(sleep_hours)
    except (TypeError, ValueError):
        return False, "Некорректный формат оценки или сна"

    if not (1 <= mood_int <= 5) or not (0 <= sleep_float <= 24):
        return False, "Значения оценки или сна вне допустимого диапазона"

    return True, (entry_date, mood_int, sleep_float, weather, activity, note)


class DiaryHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args) -> None:
        pass

    def _get_session_user(self) -> dict | None:
        cookie_header = self.headers.get("Cookie")
        if not cookie_header:
            return None
        jar = cookies.SimpleCookie()
        try:
            jar.load(cookie_header)
        except cookies.CookieError:
            return None
        morsel = jar.get("diary_session")
        if not morsel:
            return None
        user_id = verify_session(morsel.value)
        if not user_id:
            return None
        return get_user_by_id(user_id)

    def _read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw)

    def _send_json(self, status_code: int, payload: dict, extra_headers: list[tuple[str, str]] | None = None) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        if extra_headers:
            for k, v in extra_headers:
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _send_file(self, rel_path: str, content_type: str) -> None:
        full_path = os.path.join(BASE_DIR, rel_path)
        if not os.path.isfile(full_path):
            self.send_response(404)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        with open(full_path, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path in ("/", "/index.html"):
            self._send_file("index.html", "text/html; charset=utf-8")
            return
        if path == "/app.js":
            self._send_file("app.js", "application/javascript; charset=utf-8")
            return
        if path == "/style.css":
            self._send_file("style.css", "text/css; charset=utf-8")
            return
        if path in ("/calendar", "/calendar.html"):
            self._send_file("calendar.html", "text/html; charset=utf-8")
            return
        if path == "/calendar.js":
            self._send_file("calendar.js", "application/javascript; charset=utf-8")
            return
        if path in ("/admin", "/admin.html"):
            self._send_file("admin.html", "text/html; charset=utf-8")
            return
        if path == "/admin.js":
            self._send_file("admin.js", "application/javascript; charset=utf-8")
            return

        if path == "/api/me":
            user = self._get_session_user()
            self._send_json(200, {"user": user})
            return

        if path == "/api/entries":
            user = self._get_session_user()
            if not user:
                self._send_json(401, {"error": "Необходима авторизация"})
                return
            with get_conn() as conn:
                rows = conn.execute(
                    """
                    SELECT id, user_id, entry_date, mood_score, sleep_hours, weather, activity, note
                    FROM mood_entries
                    WHERE user_id = ?
                    ORDER BY entry_date DESC, id DESC
                    """,
                    (user["id"],),
                ).fetchall()
            self._send_json(200, {"entries": [dict(r) for r in rows]})
            return

        if path == "/api/admin/overview":
            user = self._get_session_user()
            if not user:
                self._send_json(401, {"error": "Необходима авторизация"})
                return
            if user["role"] != "admin":
                self._send_json(403, {"error": "Доступ запрещён"})
                return
            with get_conn() as conn:
                users_rows = conn.execute(
                    """
                    SELECT u.id, u.username, u.email, u.role, u.created_at, COUNT(e.id) AS entries_count
                    FROM users u
                    LEFT JOIN mood_entries e ON e.user_id = u.id
                    GROUP BY u.id
                    ORDER BY u.id ASC
                    """
                ).fetchall()
                entries_rows = conn.execute(
                    """
                    SELECT e.id, e.user_id, u.username, u.email, e.entry_date,
                           e.mood_score, e.sleep_hours, e.weather, e.activity, e.note
                    FROM mood_entries e
                    JOIN users u ON u.id = e.user_id
                    ORDER BY e.entry_date DESC, e.id DESC
                    """
                ).fetchall()
            self._send_json(
                200,
                {
                    "users": [dict(r) for r in users_rows],
                    "entries": [dict(r) for r in entries_rows],
                },
            )
            return

        self._send_json(404, {"error": "Маршрут не найден"})

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/login":
            data = self._read_json()
            email = (data.get("email") or "").strip().lower()
            password = data.get("password") or ""
            with get_conn() as conn:
                row = conn.execute(
                    "SELECT id, username, email, password_hash, role, created_at FROM users WHERE LOWER(email) = ?",
                    (email,),
                ).fetchone()
            if not row or not hmac.compare_digest(row["password_hash"], hash_password(password)):
                self._send_json(401, {"error": "Неверный email или пароль"})
                return

            token = secrets.token_hex(24)
            SESSIONS[token] = row["id"]
            signed = sign_session(token)
            user_info = {
                "id": row["id"],
                "username": row["username"],
                "email": row["email"],
                "role": row["role"],
                "created_at": row["created_at"],
            }
            self._send_json(
                200,
                {"user": user_info},
                extra_headers=[("Set-Cookie", f"diary_session={signed}; Path=/; HttpOnly; SameSite=Lax")],
            )
            return

        if path == "/api/register":
            data = self._read_json()
            username = (data.get("username") or "").strip()
            email = (data.get("email") or "").strip().lower()
            password = data.get("password") or ""

            if not username or not email or len(password) < 4:
                self._send_json(400, {"error": "Заполните все поля (пароль от 4 символов)"})
                return

            now_str = datetime.now().strftime("%Y-%m-%d %H:%M")
            try:
                with get_conn() as conn:
                    cur = conn.execute(
                        """
                        INSERT INTO users (username, email, password_hash, role, created_at)
                        VALUES (?, ?, ?, 'user', ?)
                        """,
                        (username, email, hash_password(password), now_str),
                    )
                    new_id = cur.lastrowid
            except sqlite3.IntegrityError:
                self._send_json(409, {"error": "Пользователь с таким email уже существует"})
                return

            token = secrets.token_hex(24)
            SESSIONS[token] = new_id
            signed = sign_session(token)
            user_info = get_user_by_id(new_id)
            self._send_json(
                201,
                {"user": user_info},
                extra_headers=[("Set-Cookie", f"diary_session={signed}; Path=/; HttpOnly; SameSite=Lax")],
            )
            return

        if path == "/api/logout":
            cookie_header = self.headers.get("Cookie")
            if cookie_header:
                jar = cookies.SimpleCookie()
                try:
                    jar.load(cookie_header)
                    morsel = jar.get("diary_session")
                    if morsel and "." in morsel.value:
                        token = morsel.value.rsplit(".", 1)[0]
                        SESSIONS.pop(token, None)
                except cookies.CookieError:
                    pass
            self._send_json(
                200,
                {"ok": True},
                extra_headers=[("Set-Cookie", "diary_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax")],
            )
            return

        if path == "/api/entries":
            user = self._get_session_user()
            if not user:
                self._send_json(401, {"error": "Необходима авторизация"})
                return
            data = self._read_json()
            ok, result = parse_entry_payload(data)
            if not ok:
                self._send_json(400, {"error": result})
                return

            entry_date, mood_int, sleep_float, weather, activity, note = result
            with get_conn() as conn:
                cur = conn.execute(
                    """
                    INSERT INTO mood_entries (user_id, entry_date, mood_score, sleep_hours, weather, activity, note)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (user["id"], entry_date, mood_int, sleep_float, weather, activity, note),
                )
                entry_id = cur.lastrowid
                row = conn.execute(
                    """
                    SELECT id, user_id, entry_date, mood_score, sleep_hours, weather, activity, note
                    FROM mood_entries WHERE id = ?
                    """,
                    (entry_id,),
                ).fetchone()

            self._send_json(201, {"entry": dict(row)})
            return

        self._send_json(404, {"error": "Маршрут не найден"})

    def do_PUT(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path.startswith("/api/entries/"):
            user = self._get_session_user()
            if not user:
                self._send_json(401, {"error": "Необходима авторизация"})
                return
            try:
                entry_id = int(path.rsplit("/", 1)[1])
            except ValueError:
                self._send_json(400, {"error": "Некорректный ID записи"})
                return

            data = self._read_json()
            ok, result = parse_entry_payload(data)
            if not ok:
                self._send_json(400, {"error": result})
                return

            entry_date, mood_int, sleep_float, weather, activity, note = result
            with get_conn() as conn:
                row = conn.execute("SELECT id, user_id FROM mood_entries WHERE id = ?", (entry_id,)).fetchone()
                if not row:
                    self._send_json(404, {"error": "Запись не найдена"})
                    return
                if row["user_id"] != user["id"] and user["role"] != "admin":
                    self._send_json(403, {"error": "Нет прав на редактирование этой записи"})
                    return

                conn.execute(
                    """
                    UPDATE mood_entries
                    SET entry_date = ?, mood_score = ?, sleep_hours = ?, weather = ?, activity = ?, note = ?
                    WHERE id = ?
                    """,
                    (entry_date, mood_int, sleep_float, weather, activity, note, entry_id),
                )
                updated = conn.execute(
                    """
                    SELECT id, user_id, entry_date, mood_score, sleep_hours, weather, activity, note
                    FROM mood_entries WHERE id = ?
                    """,
                    (entry_id,),
                ).fetchone()

            self._send_json(200, {"entry": dict(updated)})
            return

        self._send_json(404, {"error": "Маршрут не найден"})

    def do_DELETE(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path.startswith("/api/entries/") or path.startswith("/api/admin/entries/"):
            user = self._get_session_user()
            if not user:
                self._send_json(401, {"error": "Необходима авторизация"})
                return
            try:
                entry_id = int(path.rsplit("/", 1)[1])
            except ValueError:
                self._send_json(400, {"error": "Некорректный ID записи"})
                return

            with get_conn() as conn:
                row = conn.execute("SELECT id, user_id FROM mood_entries WHERE id = ?", (entry_id,)).fetchone()
                if not row:
                    self._send_json(404, {"error": "Запись не найдена"})
                    return
                if row["user_id"] != user["id"] and user["role"] != "admin":
                    self._send_json(403, {"error": "Нет прав на удаление этой записи"})
                    return
                conn.execute("DELETE FROM mood_entries WHERE id = ?", (entry_id,))

            self._send_json(200, {"ok": True})
            return

        self._send_json(404, {"error": "Маршрут не найден"})


def run(host: str = "127.0.0.1", port: int = 8000) -> None:
    init_db()
    server = ThreadingHTTPServer((host, port), DiaryHandler)
    print(f"Сервер запущен: http://{host}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nСервер остановлен")
    finally:
        server.server_close()


if __name__ == "__main__":
    run()