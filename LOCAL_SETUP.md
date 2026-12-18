# Movie Magic — Local Offline Setup Guide (Zero API Keys Required)

**Movie Magic — More Than Just A Booking!** runs **100% locally** using SQLite, local assets, local scrypt authentication, and simulated `DEMO PAYMENT` checkout. **No TMDB, Google Maps, AWS, Stripe, or Firebase keys are required.**

---

## Option A — Primary 3D Full-Stack App (Port 3000)

Runs the full 3D Three.js + React + Express + SQLite platform immediately:

```powershell
# 1. Install dependencies
npm install

# 2. Start local server + Vite 3D frontend (auto-creates server/data/movie_magic.db)
npm run dev
```

Open **http://localhost:3000** in your browser.

---

## Option B — Python Flask + SQLite Setup (Windows PowerShell)

Use this workflow to initialize SQLite directly with Python and launch the Flask API + QR PNG generator:

```powershell
# 1. Create and activate a virtual environment
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# 2. Install Python dependencies (Flask, Werkzeug, qrcode, python-dotenv)
pip install -r requirements.txt

# 3. Initialize & safely seed SQLite database (server/data/movie_magic.db)
python init_db.py

# 4. (Optional) Build the 3D frontend once so Flask serves the complete UI
npm install
npm run build

# 5. Start the Flask server
python flask_app/app.py
```

Open **http://127.0.0.1:5000** (or configure `FLASK_PORT` in `.env`).

---

## Database Management & Demo Reset Commands

```powershell
# Inspect seed counts safely (idempotent — never duplicates existing rows)
python init_db.py

# Reset ONLY demo movies, theatres, snacks, and demo bookings while keeping registered user records
python init_db.py --reset-demo

# Completely wipe and rebuild server/data/movie_magic.db from scratch
python init_db.py --force
```

---

## Demo Accounts (Pre-seeded in SQLite)

| Role | Email | Password |
| :--- | :--- | :--- |
| **Customer** | `alex.demo@moviemagic.local` | `DemoPass!2026` |
| **Theatre Staff** | `staff.demo@moviemagic.local` | `DemoPass!2026` |
| **Cinema Admin** | `admin.demo@moviemagic.local` | `DemoPass!2026` |

*(You can also click the one-click role sign-in buttons on the Sign In page or register a new local account at any time.)*
