#!/usr/bin/env python3
"""
Movie Magic — Local SQLite Database Initializer & Demo Seeder
100% Local Offline Mode — Zero External API Keys Required.

Creates and seeds the normalized SQLite database at server/data/movie_magic.db
matching the exact schema used by both the Python Flask companion app and
the primary Node + Vite runtime.
"""

from __future__ import annotations

import argparse
import datetime
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
from pathlib import Path
from typing import Any

SCHEMA_VERSION = 5
DEFAULT_DB_PATH = Path(__file__).resolve().parent / "server" / "data" / "movie_magic.db"

DEFAULT_SHOW_SESSIONS = [
    {"id": "Morning", "label": "Morning", "startTime": "09:00", "endTime": "12:00"},
    {"id": "Matinee", "label": "Matinee", "startTime": "12:00", "endTime": "15:00"},
    {"id": "Afternoon", "label": "Afternoon", "startTime": "15:00", "endTime": "18:00"},
    {"id": "Evening", "label": "Evening", "startTime": "18:00", "endTime": "21:00"},
    {"id": "Night", "label": "Night", "startTime": "21:00", "endTime": "23:59"},
]

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK(role IN ('customer', 'staff', 'admin')),
  phone TEXT,
  accessibility_need TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS movies (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  tagline TEXT NOT NULL,
  description TEXT NOT NULL,
  genres_json TEXT NOT NULL,
  language TEXT NOT NULL,
  runtime_min INTEGER NOT NULL,
  release_date TEXT NOT NULL,
  release_year INTEGER NOT NULL,
  rating REAL,
  rating_source TEXT,
  age_rating TEXT NOT NULL,
  poster_url TEXT NOT NULL,
  backdrop_url TEXT NOT NULL,
  trailer_url TEXT NOT NULL,
  cast_json TEXT NOT NULL,
  director TEXT NOT NULL,
  sections_json TEXT NOT NULL,
  palette_accent TEXT NOT NULL,
  is_telugu_collection INTEGER NOT NULL DEFAULT 0,
  is_demo_catalogue INTEGER NOT NULL DEFAULT 1,
  is_demo INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS theatres (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  district TEXT NOT NULL,
  address TEXT NOT NULL,
  city TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  image_url TEXT NOT NULL,
  auditorium_image_url TEXT NOT NULL,
  facilities_json TEXT NOT NULL,
  accessibility_features_json TEXT NOT NULL,
  is_demo INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS screens (
  id TEXT PRIMARY KEY,
  theatre_id TEXT NOT NULL REFERENCES theatres(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  format TEXT NOT NULL,
  capacity INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS seats (
  key TEXT PRIMARY KEY,
  theatre_id TEXT NOT NULL REFERENCES theatres(id) ON DELETE CASCADE,
  screen_id TEXT NOT NULL REFERENCES screens(id) ON DELETE CASCADE,
  seat_id TEXT NOT NULL,
  condition TEXT NOT NULL,
  maintenance_note TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS showtimes (
  id TEXT PRIMARY KEY,
  movie_id TEXT NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
  theatre_id TEXT NOT NULL REFERENCES theatres(id) ON DELETE CASCADE,
  screen_id TEXT NOT NULL REFERENCES screens(id) ON DELETE CASCADE,
  screen_name TEXT NOT NULL,
  date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  duration_min INTEGER NOT NULL,
  interval_min INTEGER NOT NULL,
  language TEXT NOT NULL,
  format TEXT NOT NULL,
  pricing_json TEXT NOT NULL,
  booking_fee_per_ticket REAL NOT NULL,
  booking_status TEXT NOT NULL DEFAULT 'open',
  session_name TEXT,
  available_seats INTEGER,
  is_demo INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS seat_locks (
  showtime_id TEXT NOT NULL REFERENCES showtimes(id) ON DELETE CASCADE,
  seat_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  locked_until TEXT NOT NULL,
  PRIMARY KEY (showtime_id, seat_id)
);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  user_name TEXT NOT NULL,
  user_email TEXT NOT NULL,
  showtime_id TEXT NOT NULL REFERENCES showtimes(id),
  movie_id TEXT NOT NULL,
  movie_title TEXT NOT NULL,
  theatre_id TEXT NOT NULL,
  theatre_name TEXT NOT NULL,
  screen_name TEXT NOT NULL,
  date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  duration_min INTEGER,
  interval_min INTEGER,
  seats_json TEXT NOT NULL,
  seat_subtotal REAL NOT NULL,
  booking_fee REAL NOT NULL,
  tax_amount REAL NOT NULL,
  total_amount REAL NOT NULL,
  payment_mode TEXT NOT NULL,
  payment_status TEXT NOT NULL,
  booking_status TEXT NOT NULL,
  qr_token TEXT NOT NULL UNIQUE,
  qr_verified_at TEXT,
  qr_verified_by TEXT,
  status_history_json TEXT NOT NULL,
  is_demo INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  amount REAL NOT NULL,
  payment_mode TEXT NOT NULL,
  payment_status TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS snacks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  price REAL NOT NULL,
  prep_time_min INTEGER NOT NULL,
  calories INTEGER NOT NULL,
  image_url TEXT NOT NULL,
  available INTEGER NOT NULL DEFAULT 1,
  accent_color TEXT NOT NULL,
  drink_variants_json TEXT,
  drink_sizes_json TEXT,
  is_demo INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS combos (
  id TEXT PRIMARY KEY REFERENCES snacks(id) ON DELETE CASCADE,
  combo_items_json TEXT NOT NULL,
  individual_total REAL NOT NULL,
  savings_amount REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS snack_orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  user_name TEXT NOT NULL,
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  theatre_id TEXT NOT NULL,
  theatre_name TEXT NOT NULL,
  screen_name TEXT NOT NULL,
  seats_json TEXT NOT NULL,
  items_json TEXT NOT NULL,
  total_amount REAL NOT NULL,
  stage TEXT NOT NULL,
  estimated_prep_min INTEGER NOT NULL,
  estimated_delivery_at TEXT NOT NULL,
  assigned_staff_name TEXT,
  snack_qr_token TEXT NOT NULL UNIQUE,
  qr_verified_at TEXT,
  qr_verified_by TEXT,
  notes TEXT,
  is_demo INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS delivery_status (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL REFERENCES snack_orders(id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(order_id, stage)
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  read INTEGER NOT NULL DEFAULT 0,
  channels_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS accessibility_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_name TEXT NOT NULL,
  theatre_id TEXT NOT NULL,
  theatre_name TEXT NOT NULL,
  booking_id TEXT,
  request_type TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS maintenance_records (
  id TEXT PRIMARY KEY,
  theatre_id TEXT NOT NULL REFERENCES theatres(id) ON DELETE CASCADE,
  theatre_name TEXT NOT NULL,
  screen_id TEXT NOT NULL,
  screen_name TEXT NOT NULL,
  seat_id TEXT NOT NULL,
  condition TEXT NOT NULL,
  note TEXT NOT NULL,
  reported_by TEXT NOT NULL,
  reported_at TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0
);
"""


def hash_password(password: str, salt: str | None = None) -> tuple[str, str]:
    actual_salt = salt or secrets.token_hex(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=actual_salt.encode("utf-8"),
        n=16384,
        r=8,
        p=1,
        dklen=64,
    )
    return derived.hex(), actual_salt


def sign_qr_token(prefix: str, record_id: str, secret_key: str) -> str:
    sig = hmac.new(
        secret_key.encode("utf-8"),
        f"{prefix}:{record_id}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()[:12].upper()
    return f"{prefix}-{record_id}-{sig}"


def iso_offset(seconds: int = 0) -> str:
    dt = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(seconds=seconds)
    return dt.isoformat().replace("+00:00", "Z")


def time_to_minutes(time_str: str) -> int:
    try:
        hh, mm = time_str.split(":", 1)
        return max(0, min(1439, int(hh) * 60 + int(mm)))
    except Exception:
        return 0


def classify_show_session(start_time: str, configs: list[dict[str, str]] | None = None) -> str:
    mins = time_to_minutes(start_time)
    active = configs if configs else DEFAULT_SHOW_SESSIONS
    for cfg in active:
        start_m = time_to_minutes(cfg["startTime"])
        end_m = time_to_minutes(cfg["endTime"])
        is_last = cfg["id"] == "Night" or end_m >= 1439
        if mins >= start_m and (mins <= end_m if is_last else mins < end_m):
            return cfg["id"]
    if mins < 360:
        return "Night"
    if mins < 720:
        return "Morning"
    if mins < 900:
        return "Matinee"
    if mins < 1080:
        return "Afternoon"
    if mins < 1260:
        return "Evening"
    return "Night"


def get_demo_seed_payload() -> dict[str, Any]:
    now = datetime.datetime.now(datetime.timezone.utc)
    today = now.strftime("%Y-%m-%d")
    tomorrow = (now + datetime.timedelta(days=1)).strftime("%Y-%m-%d")
    day_after = (now + datetime.timedelta(days=2)).strftime("%Y-%m-%d")
    qr_secret = os.environ.get("QR_SIGNING_SECRET", "movie_magic_local_demo_qr_secret_2026")

    pw_hash, pw_salt = hash_password("DemoPass!2026")

    users = [
        ("usr_demo_customer", "Alex Mercer", "alex.demo@moviemagic.local", "customer", "+1 (555) 014-8820", "None", 1, pw_hash, pw_salt, iso_offset(-86400 * 5)),
        ("usr_demo_staff", "Maya Lin (Theatre Staff)", "staff.demo@moviemagic.local", "staff", "+1 (555) 019-4410", None, 1, pw_hash, pw_salt, iso_offset(-86400 * 12)),
        ("usr_demo_admin", "Julian Vance (Cinema Admin)", "admin.demo@moviemagic.local", "admin", "+1 (555) 011-0099", None, 1, pw_hash, pw_salt, iso_offset(-86400 * 20)),
    ]

    def m(
        mid: str,
        title: str,
        tagline: str,
        desc: str,
        genres: list[str],
        lang: str,
        runtime: int,
        rdate: str,
        ryear: int,
        age: str,
        poster: str,
        backdrop: str,
        trailer: str,
        cast: list[str],
        director: str,
        sections: list[str],
        accent: str,
        is_telugu: int = 0,
    ) -> tuple[Any, ...]:
        return (
            mid, title, tagline, desc, json.dumps(genres), lang, runtime, rdate, ryear,
            None, "Demo Catalogue", age, poster, backdrop, trailer, json.dumps(cast),
            director, json.dumps(sections), accent, is_telugu, 1, 1,
        )

    movies = [
        m("mov_eclipse_meridian", "Eclipse of Meridian", "Beyond the violet horizon, time remembers everything.", "When an orbital observatory detects a gravitational halo encircling a rogue moon, astrophysicist Dr. Elena Vos leads a final deep-space descent through folded light to recover a lost expedition.", ["Sci-Fi", "Adventure", "IMAX"], "English", 148, "2026-11-18", 2026, "PG-13", "/src/assets/images/poster_sci_fi_odyssey_1797261456886.jpg", "/src/assets/images/hero_cinema_auditorium_1797261456883.jpg", "https://www.youtube.com/embed/dQw4w9WgXcQ", ["Clara Moreau", "Kenji Takahashi", "Devon Sterling", "Nadia Al-Mansoor"], "Soren Lindqvist", ["trending", "now_showing", "popular", "recommended"], "#8B5CF6"),
        m("mov_rue_saint_honore", "Rain on Rue Saint-Honoré", "Every alibi dissolves after midnight.", "An art archivist in rain-swept Paris uncovers a vanished canvas hidden behind a jazz lounge ledger, pulling an insomniac detective into a nocturnal game of counterfeit loyalty.", ["Thriller", "Mystery", "Neo-Noir"], "French / English", 126, "2026-12-01", 2026, "R", "/src/assets/images/poster_noir_thriller_1797261458103.jpg", "/src/assets/images/theatre_grand_atrium_1797261457511.jpg", "https://www.youtube.com/embed/dQw4w9WgXcQ", ["Camille Laurent", "Marcus Vance", "Henri Delacroix"], "Lucie Beaumont", ["trending", "now_showing", "recommended"], "#D8B56A"),
        m("mov_obsidian_citadel", "The Obsidian Citadel", "Only the oathbound cross the bridge of clouds.", "As winter auroras ignite the sky above the high peaks, a disgraced cartographer rides toward the floating fortress of Valdoria to broker peace before the solstice eclipse.", ["Fantasy", "Epic", "Drama"], "English", 162, "2026-11-24", 2026, "PG-13", "/src/assets/images/poster_mythic_fantasy_1797261458426.jpg", "/src/assets/images/hero_cinema_auditorium_1797261456883.jpg", "https://www.youtube.com/embed/dQw4w9WgXcQ", ["Rowan Thorne", "Anya Kovács", "Idris Okafor"], "Elena Rostova", ["now_showing", "popular", "recommended"], "#B56CFF"),
        m("mov_velvet_frequency", "Velvet Frequency", "One late-night broadcast changed an entire city.", "In 1994 Vienna, a sound engineer discovers an analog reel that captures unspoken memories from callers dialing into a pirate symphony station.", ["Drama", "Music"], "English", 134, "2026-12-06", 2026, "PG", "svg:velvet_frequency", "/src/assets/images/theatre_grand_atrium_1797261457511.jpg", "https://www.youtube.com/embed/dQw4w9WgXcQ", ["Mila Novak", "Theo Albright", "Soraia Mendes"], "Gabriel Ortiz", ["now_showing", "recommended"], "#8B5CF6"),
        m("mov_solaris_protocol", "Solaris Protocol", "Zero latency. Zero margin.", "A quantum courier stranded aboard a maglev ring between Tokyo and Neo-Osaka must outsmart an autonomous dispatch AI before dawn.", ["Action", "Sci-Fi"], "Japanese / English", 141, "2026-12-09", 2026, "PG-13", "svg:solaris_protocol", "/src/assets/images/hero_cinema_auditorium_1797261456883.jpg", "https://www.youtube.com/embed/dQw4w9WgXcQ", ["Haruki Sato", "Zoe Bennett", "Rohan Mehta"], "Taro Watanabe", ["trending", "now_showing", "popular"], "#B56CFF"),
        m("mov_nocturne_violet", "Nocturne in Violet", "Two strangers, one midnight layover.", "Stranded by a coastal storm in Lisbon, an architectural photographer and a cellist spend twelve hours retracing forgotten cinemas across the old quarter.", ["Romance", "Drama"], "English / Portuguese", 118, "2026-11-29", 2026, "PG-13", "svg:nocturne_violet", "/src/assets/images/theatre_grand_atrium_1797261457511.jpg", "https://www.youtube.com/embed/dQw4w9WgXcQ", ["Inês Ribeiro", "Lucas Meyer"], "Sofia Costa", ["popular"], "#D8B56A"),
        m("mov_glass_sea", "Chronicle of the Glass Sea", "Coming to IMAX this winter.", "A deep-ocean cartographer charters an experimental bathysphere beneath a crystalline ice shelf to map a bioluminescent trench older than continents.", ["Adventure", "Sci-Fi"], "English", 152, "2027-01-22", 2027, "PG", "svg:glass_sea", "/src/assets/images/hero_cinema_auditorium_1797261456883.jpg", "https://www.youtube.com/embed/dQw4w9WgXcQ", ["Freya Lind", "Mateo Silva", "Arjun Rao"], "Claire Vance", ["coming_soon"], "#8B5CF6"),
        # 12 Telugu Demo Movies
        m("mov_telugu_rrr", "RRR", "Rise. Roar. Revolt. (Demo Catalogue Entry)", "A fictional historical action drama set in 1920s India following two legendary revolutionaries—Alluri Sitarama Raju and Komaram Bheem—as their paths cross between friendship and duty.", ["Action", "Drama", "Epic"], "Telugu", 187, "2022-03-25", 2022, "UA", "svg:telugu_rrr", "svg:telugu_rrr", "https://www.youtube.com/results?search_query=RRR+Telugu+Official+Trailer", ["N. T. Rama Rao Jr.", "Ram Charan", "Alia Bhatt", "Ajay Devgn"], "S. S. Rajamouli", ["telugu_demo", "trending", "popular", "recommended"], "#F97316", 1),
        m("mov_telugu_baahubali_1", "Baahubali: The Beginning", "Witness the rise of Mahishmati. (Demo Catalogue Entry)", "Raised in a mountain village below a towering waterfall, young Shivudu scales the cliffs and uncovers his royal lineage and the legend of Amarendra Baahubali.", ["Epic", "Action", "Fantasy"], "Telugu", 159, "2015-07-10", 2015, "UA", "svg:telugu_baahubali_1", "svg:telugu_baahubali_1", "https://www.youtube.com/results?search_query=Baahubali+The+Beginning+Telugu+Trailer", ["Prabhas", "Rana Daggubati", "Anushka Shetty", "Tamannaah Bhatia"], "S. S. Rajamouli", ["telugu_demo", "popular", "recommended"], "#D8B56A", 1),
        m("mov_telugu_baahubali_2", "Baahubali 2: The Conclusion", "Why Kattappa killed Baahubali. (Demo Catalogue Entry)", "Amarendra Baahubali wins the hearts of Mahishmati and Princess Devasena, even as palace conspiracies orchestrated by Bhallaladeva reshape the destiny of the kingdom.", ["Epic", "Action", "Drama"], "Telugu", 167, "2017-04-28", 2017, "UA", "svg:telugu_baahubali_2", "svg:telugu_baahubali_2", "https://www.youtube.com/results?search_query=Baahubali+2+Telugu+Trailer", ["Prabhas", "Rana Daggubati", "Anushka Shetty", "Sathyaraj"], "S. S. Rajamouli", ["telugu_demo", "trending", "popular", "recommended"], "#EAB308", 1),
        m("mov_telugu_pushpa_1", "Pushpa: The Rise", "A labourer’s relentless ascent in the Seshachalam forests. (Demo Catalogue Entry)", "Set in the red sanders hills of Andhra Pradesh, Pushpa Raj rises from daily-wage coolie to command the smuggling syndicate through sheer grit and defiance.", ["Action", "Thriller", "Drama"], "Telugu", 179, "2021-12-17", 2021, "UA", "svg:telugu_pushpa_1", "svg:telugu_pushpa_1", "https://www.youtube.com/results?search_query=Pushpa+The+Rise+Telugu+Trailer", ["Allu Arjun", "Rashmika Mandanna", "Fahadh Faasil"], "Sukumar", ["telugu_demo", "popular"], "#EF4444", 1),
        m("mov_telugu_pushpa_2", "Pushpa 2: The Rule", "The rule expands across borders. (Demo Catalogue Entry)", "Pushpa Raj consolidates power over the international syndicate while facing relentless rivalry from SP Bhanwar Singh Shekhawat.", ["Action", "Drama"], "Telugu", 200, "2024-12-05", 2024, "UA", "svg:telugu_pushpa_2", "svg:telugu_pushpa_2", "https://www.youtube.com/results?search_query=Pushpa+2+The+Rule+Telugu+Trailer", ["Allu Arjun", "Rashmika Mandanna", "Fahadh Faasil"], "Sukumar", ["telugu_demo", "trending", "recommended"], "#DC2626", 1),
        m("mov_telugu_arya", "Arya", "Feel my love. (Demo Catalogue Entry)", "A carefree college student falls for Geetha and expresses his love openly, turning a tangled campus triangle with Ajay into a story of devotion.", ["Romance", "Drama"], "Telugu", 150, "2004-05-07", 2004, "U", "svg:telugu_arya", "svg:telugu_arya", "https://www.youtube.com/results?search_query=Arya+2004+Telugu+Trailer", ["Allu Arjun", "Anuradha Mehta", "Siva Balaji"], "Sukumar", ["telugu_demo"], "#EC4899", 1),
        m("mov_telugu_arya_2", "Arya 2", "Friendship tested by unspoken love. (Demo Catalogue Entry)", "Orphaned friends Arya and Ajay enter the corporate world together, where Arya’s erratic loyalty collides with his love for Geetha.", ["Romance", "Action", "Drama"], "Telugu", 155, "2009-11-27", 2009, "UA", "svg:telugu_arya_2", "svg:telugu_arya_2", "https://www.youtube.com/results?search_query=Arya+2+Telugu+Trailer", ["Allu Arjun", "Kajal Aggarwal", "Navdeep"], "Sukumar", ["telugu_demo", "recommended"], "#A855F7", 1),
        m("mov_telugu_magadheera", "Magadheera", "A warrior’s vow across four centuries. (Demo Catalogue Entry)", "A stunt biker discovers flashes of a 17th-century past life as Kala Bhairava, royal guardian of Princess Mithravinda, rekindling an unfinished battle across lifetimes.", ["Fantasy", "Action", "Romance"], "Telugu", 166, "2009-07-31", 2009, "UA", "svg:telugu_magadheera", "svg:telugu_magadheera", "https://www.youtube.com/results?search_query=Magadheera+Telugu+Trailer", ["Ram Charan", "Kajal Aggarwal", "Dev Gill", "Srihari"], "S. S. Rajamouli", ["telugu_demo", "popular", "recommended"], "#D8B56A", 1),
        m("mov_telugu_eega", "Eega", "Even the smallest wing can topple an empire. (Demo Catalogue Entry)", "After a ruthless industrialist murders young Nani over his affection for Bindu, Nani is reincarnated as a housefly determined to protect her and exact revenge.", ["Fantasy", "Thriller", "Action"], "Telugu", 145, "2012-07-06", 2012, "U", "svg:telugu_eega", "svg:telugu_eega", "https://www.youtube.com/results?search_query=Eega+Telugu+Trailer", ["Nani", "Samantha Ruth Prabhu", "Sudeep"], "S. S. Rajamouli", ["telugu_demo", "recommended"], "#38BDF8", 1),
        m("mov_telugu_salaar", "Salaar", "The ceasefire ends in Khansaar. (Demo Catalogue Entry)", "In the dystopian city-state of Khansaar, exiled prince Varadha summons his childhood friend Deva when rival tribes plot a coup.", ["Action", "Drama", "Thriller"], "Telugu", 175, "2023-12-22", 2023, "A", "svg:telugu_salaar", "svg:telugu_salaar", "https://www.youtube.com/results?search_query=Salaar+Telugu+Trailer", ["Prabhas", "Prithviraj Sukumaran", "Shruti Haasan"], "Prashanth Neel", ["telugu_demo", "trending", "popular"], "#94A3B8", 1),
        m("mov_telugu_devara", "Devara", "The Red Sea remembers its guardian. (Demo Catalogue Entry)", "Set along a rugged coastal enclave, fearless protector Devara takes a stand against smuggling syndicates, leaving behind a legacy of fear and justice for his son.", ["Action", "Drama"], "Telugu", 177, "2024-09-27", 2024, "UA", "svg:telugu_devara", "svg:telugu_devara", "https://www.youtube.com/results?search_query=Devara+Part+1+Telugu+Trailer", ["N. T. Rama Rao Jr.", "Janhvi Kapoor", "Saif Ali Khan"], "Koratala Siva", ["telugu_demo", "trending"], "#F43F5E", 1),
        m("mov_telugu_hi_nanna", "Hi Nanna", "A father’s quiet promise and a daughter’s curiosity. (Demo Catalogue Entry)", "A devoted fashion photographer raising his six-year-old daughter Mahi in Mumbai meets Yashna, unlocking memories of love, loss, and forgiveness.", ["Family", "Romance", "Drama"], "Telugu", 155, "2023-12-07", 2023, "U", "svg:telugu_hi_nanna", "svg:telugu_hi_nanna", "https://www.youtube.com/results?search_query=Hi+Nanna+Telugu+Trailer", ["Nani", "Mrunal Thakur", "Kiara Khanna"], "Shouryuv", ["telugu_demo", "recommended"], "#FBBF24", 1),
        # Hindi & Indian Cinema Demo Collection
        m("mov_hindi_3_idiots", "3 Idiots", "Follow excellence, and success follows behind. (Demo Catalogue Entry)", "Two engineering friends embark on a road trip to find their long-lost college companion Rancho, reminiscing about friendship, curiosity, and challenging rigid academic pressure.", ["Comedy", "Drama"], "Hindi", 170, "2009-12-25", 2009, "UA", "svg:hindi_3_idiots", "svg:hindi_3_idiots", "https://www.youtube.com/results?search_query=3+Idiots+Official+Trailer", ["Aamir Khan", "R. Madhavan", "Sharman Joshi", "Kareena Kapoor"], "Rajkumar Hirani", ["popular", "recommended"], "#F59E0B"),
        m("mov_hindi_dangal", "Dangal", "Championship dreams forged on the wrestling mat. (Demo Catalogue Entry)", "Former amateur wrestler Mahavir Singh Phogat trains his daughters Geeta and Babita in rural Haryana to overcome social barriers and compete for world gold medals.", ["Biography", "Drama", "Sports"], "Hindi", 161, "2016-12-23", 2016, "U", "svg:hindi_dangal", "svg:hindi_dangal", "https://www.youtube.com/results?search_query=Dangal+Official+Trailer", ["Aamir Khan", "Fatima Sana Shaikh", "Sanya Malhotra", "Sakshi Tanwar"], "Nitesh Tiwari", ["popular", "recommended"], "#EF4444"),
        m("mov_hindi_znmd", "Zindagi Na Milegi Dobara", "Three friends, one road across Spain, zero regrets. (Demo Catalogue Entry)", "Three childhood friends reunite for a three-week bachelor road trip through Spain, confronting personal fears through deep-sea diving, skydiving, and tomato festivals.", ["Adventure", "Comedy", "Drama"], "Hindi", 155, "2011-07-15", 2011, "UA", "svg:hindi_znmd", "svg:hindi_znmd", "https://www.youtube.com/results?search_query=Zindagi+Na+Milegi+Dobara+Trailer", ["Hrithik Roshan", "Farhan Akhtar", "Abhay Deol", "Katrina Kaif"], "Zoya Akhtar", ["recommended"], "#38BDF8"),
        m("mov_tamil_vikram", "Vikram", "Once upon a time, there lived a ghost. (Demo Catalogue Entry)", "An investigator tasked with solving masked vigilante killings uncovers an intricate underworld syndicate tied to a vanished former black-ops commander.", ["Action", "Thriller"], "Tamil", 175, "2022-06-03", 2022, "UA", "svg:tamil_vikram", "svg:tamil_vikram", "https://www.youtube.com/results?search_query=Vikram+Tamil+Official+Trailer", ["Kamal Haasan", "Vijay Sethupathi", "Fahadh Faasil"], "Lokesh Kanagaraj", ["trending", "popular"], "#D8B56A"),
        m("mov_kannada_kantara", "Kantara", "When greed collides with sacred forest folklore. (Demo Catalogue Entry)", "In a coastal Karnataka village where ancestral traditions guard the forest boundary, a rebellious Kambala champion finds himself drawn into a clash between villagers and authority.", ["Action", "Drama", "Folklore"], "Kannada", 148, "2022-09-30", 2022, "UA", "svg:kannada_kantara", "svg:kannada_kantara", "https://www.youtube.com/results?search_query=Kantara+Official+Trailer", ["Rishab Shetty", "Sapthami Gowda", "Kishore"], "Rishab Shetty", ["trending", "recommended"], "#F97316"),
        m("mov_malayalam_manjummel", "Manjummel Boys", "Brotherhood tested inside the depths of Guna Caves. (Demo Catalogue Entry)", "A group of friends from Kochi vacationing in Kodaikanal launch a desperate rescue when one of them falls into an uncharted cavern pit inside the restricted Devil’s Kitchen caves.", ["Thriller", "Drama", "Adventure"], "Malayalam", 135, "2024-02-22", 2024, "U", "svg:malayalam_manjummel", "svg:malayalam_manjummel", "https://www.youtube.com/results?search_query=Manjummel+Boys+Trailer", ["Soubin Shahir", "Sreenath Bhasi", "Balu Varghese"], "Chidambaram", ["trending", "popular"], "#22C55E"),
    ]

    theatres = [
        (
            "tht_aurelia_grand",
            "Aurelia Grand IMAX (Demo Theatre)",
            "Aurelia Grand",
            "Downtown Arts District",
            "420 Meridian Boulevard, Arts Quarter",
            "Metro City (Demo)",
            37.7795,
            -122.4193,
            "/src/assets/images/theatre_grand_atrium_1797261457511.jpg",
            "/src/assets/images/hero_cinema_auditorium_1797261456883.jpg",
            json.dumps([
                {"id": "fac_ag_ext", "name": "Grand Marquee Exterior & Drop-off", "category": "exterior", "description": "Covered valet arrival lane with heated paving and tactile curb ramps.", "accessible": True, "imageUrl": "/src/assets/images/theatre_grand_atrium_1797261457511.jpg", "has360Panorama": False, "panoramaNote": "Gallery Mode: Curated still photograph (not a 360° panorama)."},
                {"id": "fac_ag_lobby", "name": "Sculpted Basalt Lobby Atrium", "category": "lobby", "description": "Two-story concierge hall with acoustic velvet lounge bays and express QR kiosks.", "accessible": True, "imageUrl": "/src/assets/images/theatre_grand_atrium_1797261457511.jpg", "has360Panorama": False, "panoramaNote": "Gallery Mode: Curated photograph of the lobby atrium."},
                {"id": "fac_ag_aud", "name": "Auditorium Entrance & Laser IMAX Screen", "category": "auditorium", "description": "72-foot curved silver screen, dual 4K laser projection, and 64-channel spatial audio.", "accessible": True, "imageUrl": "/src/assets/images/hero_cinema_auditorium_1797261456883.jpg", "has360Panorama": True, "panoramaNote": "Interactive 360° Three.js 3D spatial viewport with hotspots and zoom."},
                {"id": "fac_ag_seat", "name": "Tiered Velvet & VIP Recliner Seating", "category": "seating", "description": "Generous 46-inch row pitch with heated leather VIP recliners in Rows G–H.", "accessible": True, "imageUrl": "/src/assets/images/hero_cinema_auditorium_1797261456883.jpg", "has360Panorama": True, "panoramaNote": "Inspect exact row sightlines in the interactive 360° 3D viewport."},
                {"id": "fac_ag_food", "name": "Artisanal Food Court & Seat Delivery Kitchen", "category": "food_court", "description": "Fresh popcorn, fries, burgers, wood-fired pizza, and cold drinks delivered to your seat.", "accessible": True, "imageUrl": "/src/assets/images/snacks_cinema_gourmet_1797261460841.jpg", "has360Panorama": False, "panoramaNote": "Gallery Mode: Concession photography."},
                {"id": "fac_ag_lifts", "name": "Scenic Dual Glass Lifts & Wheelchair Ramps", "category": "lifts", "description": "Wide-cabin Braille-equipped elevators connecting garage, lobby, and upper balcony.", "accessible": True, "imageUrl": "/src/assets/images/theatre_grand_atrium_1797261457511.jpg", "has360Panorama": False, "panoramaNote": "Accessibility & circulation directory specification."},
                {"id": "fac_ag_park", "name": "Underground Valet & EV Parking", "category": "parking", "description": "240 sheltered spaces with 18 accessible bays directly beside Elevator Bank A.", "accessible": True, "imageUrl": "/src/assets/images/theatre_grand_atrium_1797261457511.jpg", "has360Panorama": False, "panoramaNote": "Parking facility specification."},
                {"id": "fac_ag_wash", "name": "Accessible Washrooms & Care Suites", "category": "washrooms", "description": "Sensor-operated doors, lowered basins, and emergency call cords on every floor.", "accessible": True, "imageUrl": "/src/assets/images/theatre_grand_atrium_1797261457511.jpg", "has360Panorama": False, "panoramaNote": "Washroom facility specification."},
            ]),
            json.dumps([
                "Step-free elevator access to all auditorium levels",
                "Wheelchair companion seating in Row A & Row F",
                "Accessible gender-neutral restrooms on Level 1 & 2",
                "Closed-caption & assistive listening headsets at concierge",
            ]),
            1,
        ),
        (
            "tht_lumiere_vault",
            "Lumière Vault Cinemas (Demo Theatre)",
            "Lumière Vault",
            "Harborfront Pavilion",
            "88 Pier Walk, West Marina",
            "Metro City (Demo)",
            37.8044,
            -122.4112,
            "/src/assets/images/hero_cinema_auditorium_1797261456883.jpg",
            "/src/assets/images/hero_cinema_auditorium_1797261456883.jpg",
            json.dumps([
                {"id": "fac_lv_aud", "name": "Harborfront Acoustic Auditorium", "category": "auditorium", "description": "Intimate 80-seat boutique theatre with curved acoustic timber baffles.", "accessible": True, "imageUrl": "/src/assets/images/hero_cinema_auditorium_1797261456883.jpg", "has360Panorama": True, "panoramaNote": "Interactive 360° 3D auditorium geometry available."},
                {"id": "fac_lv_food", "name": "Pier Food Court & Seat Service", "category": "food_court", "description": "Fresh popcorn, fries, burgers, nachos, and cold beverages.", "accessible": True, "imageUrl": "/src/assets/images/snacks_cinema_gourmet_1797261460841.jpg", "has360Panorama": False, "panoramaNote": "Gallery Mode: Menu photograph."},
                {"id": "fac_lv_wheelchair", "name": "Wheelchair Concierge & Escort Desk", "category": "wheelchair", "description": "Complimentary escort assistance from waterfront drop-off to seat.", "accessible": True, "imageUrl": "/src/assets/images/theatre_grand_atrium_1797261457511.jpg", "has360Panorama": False, "panoramaNote": "Accessibility service desk."},
            ]),
            json.dumps([
                "Ground-level promenade entrance with automatic doors",
                "Dedicated wheelchair spaces in Row A & Row F",
                "Induction hearing loop installed in Screen 1 & 2",
            ]),
            1,
        ),
        (
            "tht_obsidian_plaza",
            "Obsidian Plaza Multiplex (Demo Theatre)",
            "Obsidian Plaza",
            "Northgate Quarter",
            "1150 Northgate Ave, Suite 300",
            "Metro City (Demo)",
            37.7621,
            -122.435,
            "/src/assets/images/theatre_grand_atrium_1797261457511.jpg",
            "/src/assets/images/hero_cinema_auditorium_1797261456883.jpg",
            json.dumps([
                {"id": "fac_op_lobby", "name": "Northgate Atrium & Ticket Lounge", "category": "lobby", "description": "Spacious pre-show waiting lounge with step-free ramps.", "accessible": True, "imageUrl": "/src/assets/images/theatre_grand_atrium_1797261457511.jpg", "has360Panorama": False, "panoramaNote": "Gallery Mode: Lobby still photograph."},
                {"id": "fac_op_aud", "name": "Dolby Vision Auditorium", "category": "screen", "description": "High-contrast laser projection with deep black levels.", "accessible": True, "imageUrl": "/src/assets/images/hero_cinema_auditorium_1797261456883.jpg", "has360Panorama": True, "panoramaNote": "Interactive 360° 3D auditorium view available."},
            ]),
            json.dumps([
                "Direct mall parking elevator to ticket gate",
                "Wheelchair-accessible bays in Row A & Row F",
                "Accessible restrooms opposite Screen 1 exit",
            ]),
            1,
        ),
    ]

    screens = [
        ("scr_ag_1", "tht_aurelia_grand", "IMAX Laser Hall 1", "IMAX Laser 3D", 80),
        ("scr_ag_2", "tht_aurelia_grand", "Dolby Atmos Suite 2", "Dolby Atmos", 80),
        ("scr_lv_1", "tht_lumiere_vault", "Harbor Screen 1", "4K Laser", 80),
        ("scr_lv_2", "tht_lumiere_vault", "Boutique Lounge 2", "2D Plush", 80),
        ("scr_op_1", "tht_obsidian_plaza", "Northgate Premium 1", "Dolby Vision", 80),
    ]

    seats = [
        ("tht_aurelia_grand::scr_ag_1::C4", "tht_aurelia_grand", "scr_ag_1", "C4", "Needs Cleaning", "Cup holder spill reported after matinee", iso_offset(-3600)),
        ("tht_aurelia_grand::scr_ag_1::E8", "tht_aurelia_grand", "scr_ag_1", "E8", "Damaged", "Recliner actuator awaiting replacement part", iso_offset(-7200)),
        ("tht_lumiere_vault::scr_lv_1::B5", "tht_lumiere_vault", "scr_lv_1", "B5", "Unavailable", "Acoustic sensor calibration bay", iso_offset(-10800)),
    ]

    def p(std: float, exc: float, vip: float) -> str:
        return json.dumps({"Standard": std, "Executive": exc, "VIP Recliner": vip, "Wheelchair": std})

    def shw(
        sid: str,
        mid: str,
        tid: str,
        scid: str,
        scname: str,
        dt: str,
        st: str,
        dur: int,
        ivl: int,
        lang: str,
        fmt: str,
        std: float,
        exc: float,
        vip: float,
        fee: float,
        avail: int = 80,
    ) -> tuple[Any, ...]:
        return (
            sid, mid, tid, scid, scname, dt, st, dur, ivl, lang, fmt,
            p(std, exc, vip), fee, "open", classify_show_session(st, DEFAULT_SHOW_SESSIONS), avail, 1,
        )

    showtimes = [
        # TODAY — Aurelia Grand Screen 1 (E8 maintenance => 79 default available, shw_1 has D5,D6 booked => 77, shw_tel_rrr_1 has G4,G5 booked => 77)
        shw("shw_em_ag1_morn", "mov_eclipse_meridian", "tht_aurelia_grand", "scr_ag_1", "IMAX Laser Hall 1", today, "09:00", 148, 15, "English", "IMAX Laser", 260, 380, 590, 35, 79),
        shw("shw_tel_rrr_1", "mov_telugu_rrr", "tht_aurelia_grand", "scr_ag_1", "IMAX Laser Hall 1", today, "12:30", 187, 15, "Telugu", "IMAX Laser", 290, 420, 650, 35, 77),
        shw("shw_rue_ag1_aft", "mov_rue_saint_honore", "tht_aurelia_grand", "scr_ag_1", "IMAX Laser Hall 1", today, "16:00", 126, 10, "French / English", "IMAX Laser", 280, 400, 620, 35, 79),
        shw("shw_1", "mov_eclipse_meridian", "tht_aurelia_grand", "scr_ag_1", "IMAX Laser Hall 1", today, "18:30", 148, 15, "English", "IMAX Laser", 320, 450, 690, 35, 77),
        shw("shw_tel_pushpa2_1", "mov_telugu_pushpa_2", "tht_aurelia_grand", "scr_ag_1", "IMAX Laser Hall 1", today, "21:45", 200, 15, "Telugu", "IMAX Laser", 320, 450, 690, 35, 79),

        # TODAY — Aurelia Grand Screen 2
        shw("shw_em_ag2_morn", "mov_eclipse_meridian", "tht_aurelia_grand", "scr_ag_2", "Dolby Atmos Suite 2", today, "09:30", 148, 15, "English", "Dolby Atmos", 250, 360, 560, 30, 80),
        shw("shw_hindi_3idiots_1", "mov_hindi_3_idiots", "tht_aurelia_grand", "scr_ag_2", "Dolby Atmos Suite 2", today, "12:45", 170, 15, "Hindi", "Dolby Atmos", 270, 390, 590, 30, 80),
        shw("shw_em_ag2_aft", "mov_eclipse_meridian", "tht_aurelia_grand", "scr_ag_2", "Dolby Atmos Suite 2", today, "16:15", 148, 15, "English", "Dolby Atmos", 290, 410, 640, 30, 80),
        shw("shw_sol_ag2_eve", "mov_solaris_protocol", "tht_aurelia_grand", "scr_ag_2", "Dolby Atmos Suite 2", today, "19:15", 141, 10, "Japanese / English", "Dolby Atmos", 290, 410, 640, 30, 80),
        shw("shw_2", "mov_eclipse_meridian", "tht_aurelia_grand", "scr_ag_2", "Dolby Atmos Suite 2", today, "22:15", 148, 15, "English", "Dolby Atmos", 290, 410, 640, 30, 80),

        # TODAY — Lumiere Vault Screen 1 (B5 unavailable => 79)
        shw("shw_mal_manj_morn", "mov_malayalam_manjummel", "tht_lumiere_vault", "scr_lv_1", "Harbor Screen 1", today, "09:15", 135, 12, "Malayalam", "4K Laser", 210, 300, 480, 28, 79),
        shw("shw_em_lv1_mat", "mov_eclipse_meridian", "tht_lumiere_vault", "scr_lv_1", "Harbor Screen 1", today, "12:15", 148, 12, "English", "4K Laser", 220, 310, 500, 28, 79),
        shw("shw_tel_rrr_2", "mov_telugu_rrr", "tht_lumiere_vault", "scr_lv_1", "Harbor Screen 1", today, "15:30", 187, 15, "Telugu", "4K Laser", 230, 330, 520, 28, 79),
        shw("shw_3", "mov_eclipse_meridian", "tht_lumiere_vault", "scr_lv_1", "Harbor Screen 1", today, "19:45", 148, 12, "English", "4K Laser", 240, 340, 540, 28, 79),
        shw("shw_tel_sal_lv1_ngt", "mov_telugu_salaar", "tht_lumiere_vault", "scr_lv_1", "Harbor Screen 1", today, "22:45", 175, 15, "Telugu", "4K Laser", 240, 340, 540, 28, 79),

        # TODAY — Lumiere Vault Screen 2
        shw("shw_tel_hn_lv2_morn", "mov_telugu_hi_nanna", "tht_lumiere_vault", "scr_lv_2", "Boutique Lounge 2", today, "10:15", 155, 12, "Telugu", "2D Plush", 200, 290, 460, 28, 80),
        shw("shw_vel_lv2_mat", "mov_velvet_frequency", "tht_lumiere_vault", "scr_lv_2", "Boutique Lounge 2", today, "13:30", 134, 12, "English", "2D Plush", 210, 310, 480, 28, 80),
        shw("shw_em_lv2_aft", "mov_eclipse_meridian", "tht_lumiere_vault", "scr_lv_2", "Boutique Lounge 2", today, "16:15", 148, 12, "English", "2D Plush", 220, 320, 500, 28, 80),
        shw("shw_tel_pushpa2_2", "mov_telugu_pushpa_2", "tht_lumiere_vault", "scr_lv_2", "Boutique Lounge 2", today, "19:15", 200, 15, "Telugu", "2D Plush", 240, 340, 520, 28, 80),
        shw("shw_5", "mov_rue_saint_honore", "tht_lumiere_vault", "scr_lv_2", "Boutique Lounge 2", today, "23:00", 126, 10, "French / English", "2D Plush", 240, 340, 520, 28, 80),

        # TODAY — Obsidian Plaza Screen 1
        shw("shw_tel_rrr_morn", "mov_telugu_rrr", "tht_obsidian_plaza", "scr_op_1", "Northgate Premium 1", today, "09:15", 187, 15, "Telugu", "Dolby Vision", 180, 260, 420, 25, 80),
        shw("shw_hindi_3idiots_2", "mov_hindi_3_idiots", "tht_obsidian_plaza", "scr_op_1", "Northgate Premium 1", today, "13:00", 170, 15, "Hindi", "Dolby Vision", 180, 270, 440, 25, 80),
        shw("shw_em_op1_aft", "mov_eclipse_meridian", "tht_obsidian_plaza", "scr_op_1", "Northgate Premium 1", today, "16:15", 148, 15, "English", "Dolby Vision", 195, 285, 460, 25, 80),
        shw("shw_4", "mov_eclipse_meridian", "tht_obsidian_plaza", "scr_op_1", "Northgate Premium 1", today, "19:15", 148, 15, "English", "Dolby Vision", 210, 300, 480, 25, 80),
        shw("shw_tel_rrr_3", "mov_telugu_rrr", "tht_obsidian_plaza", "scr_op_1", "Northgate Premium 1", today, "22:15", 187, 15, "Telugu", "Dolby Vision", 190, 280, 450, 25, 80),

        # TOMORROW — All Screens
        shw("shw_tom_ag1_1", "mov_telugu_baahubali_2", "tht_aurelia_grand", "scr_ag_1", "IMAX Laser Hall 1", tomorrow, "09:15", 167, 15, "Telugu", "IMAX Laser", 270, 390, 610, 35, 79),
        shw("shw_tom_ag1_2", "mov_eclipse_meridian", "tht_aurelia_grand", "scr_ag_1", "IMAX Laser Hall 1", tomorrow, "12:45", 148, 15, "English", "IMAX Laser", 300, 430, 660, 35, 79),
        shw("shw_tom_ag1_3", "mov_obsidian_citadel", "tht_aurelia_grand", "scr_ag_1", "IMAX Laser Hall 1", tomorrow, "15:45", 162, 15, "English", "IMAX Laser", 300, 430, 660, 35, 79),
        shw("shw_7", "mov_obsidian_citadel", "tht_aurelia_grand", "scr_ag_1", "IMAX Laser Hall 1", tomorrow, "19:00", 162, 15, "English", "IMAX Laser", 320, 450, 690, 35, 79),
        shw("shw_tom_ag1_5", "mov_eclipse_meridian", "tht_aurelia_grand", "scr_ag_1", "IMAX Laser Hall 1", tomorrow, "22:15", 148, 15, "English", "IMAX Laser", 310, 440, 670, 35, 79),

        shw("shw_tom_ag2_1", "mov_hindi_3_idiots", "tht_aurelia_grand", "scr_ag_2", "Dolby Atmos Suite 2", tomorrow, "09:00", 170, 15, "Hindi", "Dolby Atmos", 250, 360, 560, 30, 80),
        shw("shw_tom_ag2_2", "mov_telugu_hi_nanna", "tht_aurelia_grand", "scr_ag_2", "Dolby Atmos Suite 2", tomorrow, "12:30", 155, 12, "Telugu", "Dolby Atmos", 270, 390, 600, 30, 80),
        shw("shw_tom_ag2_3", "mov_velvet_frequency", "tht_aurelia_grand", "scr_ag_2", "Dolby Atmos Suite 2", tomorrow, "15:30", 134, 10, "English", "Dolby Atmos", 280, 400, 620, 30, 80),
        shw("shw_tel_bb2_1", "mov_telugu_baahubali_2", "tht_aurelia_grand", "scr_ag_2", "Dolby Atmos Suite 2", tomorrow, "18:00", 167, 15, "Telugu", "Dolby Atmos", 290, 410, 640, 30, 80),
        shw("shw_tel_devara_1", "mov_telugu_devara", "tht_aurelia_grand", "scr_ag_2", "Dolby Atmos Suite 2", tomorrow, "21:15", 177, 15, "Telugu", "Dolby Atmos", 290, 410, 640, 30, 80),

        shw("shw_tom_lv1_1", "mov_kannada_kantara", "tht_lumiere_vault", "scr_lv_1", "Harbor Screen 1", tomorrow, "10:00", 148, 15, "Kannada", "4K Laser", 210, 310, 490, 28, 79),
        shw("shw_tom_lv1_2", "mov_telugu_rrr", "tht_lumiere_vault", "scr_lv_1", "Harbor Screen 1", tomorrow, "13:15", 187, 15, "Telugu", "4K Laser", 230, 330, 520, 28, 79),
        shw("shw_kannada_kantara_1", "mov_kannada_kantara", "tht_lumiere_vault", "scr_lv_1", "Harbor Screen 1", tomorrow, "19:00", 148, 15, "Kannada", "4K Laser", 230, 330, 520, 28, 79),
        shw("shw_tom_lv1_4", "mov_eclipse_meridian", "tht_lumiere_vault", "scr_lv_1", "Harbor Screen 1", tomorrow, "22:00", 148, 12, "English", "4K Laser", 240, 340, 540, 28, 79),

        shw("shw_tom_lv2_1", "mov_telugu_eega", "tht_lumiere_vault", "scr_lv_2", "Boutique Lounge 2", tomorrow, "09:30", 145, 15, "Telugu", "2D Plush", 200, 290, 460, 28, 80),
        shw("shw_tom_lv2_2", "mov_nocturne_violet", "tht_lumiere_vault", "scr_lv_2", "Boutique Lounge 2", tomorrow, "13:00", 118, 12, "English / Portuguese", "2D Plush", 210, 310, 480, 28, 80),
        shw("shw_tel_hinanna_1", "mov_telugu_hi_nanna", "tht_lumiere_vault", "scr_lv_2", "Boutique Lounge 2", tomorrow, "16:30", 155, 12, "Telugu", "2D Plush", 220, 320, 490, 28, 80),
        shw("shw_tom_lv2_4", "mov_telugu_arya_2", "tht_lumiere_vault", "scr_lv_2", "Boutique Lounge 2", tomorrow, "19:45", 155, 10, "Telugu", "2D Plush", 220, 320, 490, 28, 80),
        shw("shw_tom_lv2_5", "mov_telugu_magadheera", "tht_lumiere_vault", "scr_lv_2", "Boutique Lounge 2", tomorrow, "22:45", 166, 14, "Telugu", "2D Plush", 230, 330, 510, 28, 80),

        shw("shw_tom_op1_1", "mov_eclipse_meridian", "tht_obsidian_plaza", "scr_op_1", "Northgate Premium 1", tomorrow, "09:00", 148, 15, "English", "Dolby Vision", 180, 270, 440, 25, 80),
        shw("shw_tom_op1_2", "mov_telugu_salaar", "tht_obsidian_plaza", "scr_op_1", "Northgate Premium 1", tomorrow, "12:15", 175, 15, "Telugu", "Dolby Vision", 190, 280, 450, 25, 80),
        shw("shw_tom_op1_3", "mov_hindi_3_idiots", "tht_obsidian_plaza", "scr_op_1", "Northgate Premium 1", tomorrow, "15:45", 170, 15, "Hindi", "Dolby Vision", 190, 280, 450, 25, 80),
        shw("shw_tel_bb2_2", "mov_telugu_baahubali_2", "tht_obsidian_plaza", "scr_op_1", "Northgate Premium 1", tomorrow, "19:15", 167, 15, "Telugu", "Dolby Vision", 200, 290, 460, 25, 80),
        shw("shw_tel_salaar_1", "mov_telugu_salaar", "tht_obsidian_plaza", "scr_op_1", "Northgate Premium 1", tomorrow, "22:30", 175, 15, "Telugu", "Dolby Vision", 210, 300, 480, 25, 80),

        # DAY AFTER TOMORROW — Highlights
        shw("shw_day3_ag1_1", "mov_eclipse_meridian", "tht_aurelia_grand", "scr_ag_1", "IMAX Laser Hall 1", day_after, "09:00", 148, 15, "English", "IMAX Laser", 260, 380, 590, 35, 79),
        shw("shw_day3_ag1_2", "mov_telugu_rrr", "tht_aurelia_grand", "scr_ag_1", "IMAX Laser Hall 1", day_after, "12:30", 187, 15, "Telugu", "IMAX Laser", 290, 420, 650, 35, 79),
        shw("shw_day3_ag1_3", "mov_tamil_vikram", "tht_aurelia_grand", "scr_ag_1", "IMAX Laser Hall 1", day_after, "16:15", 175, 10, "Tamil", "IMAX Laser", 300, 430, 660, 35, 79),
        shw("shw_day3_ag1_4", "mov_telugu_rrr", "tht_aurelia_grand", "scr_ag_1", "IMAX Laser Hall 1", day_after, "19:45", 187, 15, "Telugu", "IMAX Laser", 320, 450, 690, 35, 79),
        shw("shw_day3_ag2_1", "mov_hindi_dangal", "tht_aurelia_grand", "scr_ag_2", "Dolby Atmos Suite 2", day_after, "16:45", 161, 15, "Hindi", "Dolby Atmos", 270, 390, 590, 30, 80),
        shw("shw_day3_ag2_2", "mov_eclipse_meridian", "tht_aurelia_grand", "scr_ag_2", "Dolby Atmos Suite 2", day_after, "20:00", 148, 15, "English", "Dolby Atmos", 290, 410, 640, 30, 80),
        shw("shw_day3_op1_1", "mov_hindi_znmd", "tht_obsidian_plaza", "scr_op_1", "Northgate Premium 1", day_after, "13:15", 155, 15, "Hindi", "Dolby Vision", 180, 270, 440, 25, 80),
        shw("shw_day3_op1_2", "mov_eclipse_meridian", "tht_obsidian_plaza", "scr_op_1", "Northgate Premium 1", day_after, "17:00", 148, 15, "English", "Dolby Vision", 210, 300, 480, 25, 80),
    ]

    snacks = [
        ("snk_classic_popcorn", "Classic Popcorn", "Freshly popped golden cinema kernels finished with warm salted butter.", "Popcorn", 180, 3, 440, "/src/assets/images/snack_classic_popcorn_1797262597667.jpg", 1, "#D8B56A", None, None, 1),
        ("snk_cheese_popcorn", "Cheese Popcorn", "Crisp gourmet kernels tumbled in aged white & sharp cheddar cheese dust.", "Popcorn", 220, 4, 490, "svg:cheese_popcorn", 1, "#F59E0B", None, None, 1),
        ("snk_caramel_popcorn", "Caramel Popcorn", "Kettle-glazed heirloom corn coated in rich burnt-butter sea salt caramel.", "Popcorn", 240, 4, 530, "svg:caramel_popcorn", 1, "#D8B56A", None, None, 1),
        ("snk_coca_cola", "Coca-Cola / Cold Drink", "Ice-cold classic sparkling cola served over crystal ice with chilled condensation.", "Cold Drinks", 130, 2, 140, "/src/assets/images/snack_cold_drinks_1797262599096.jpg", 1, "#EF4444", None, json.dumps([{"label": "Regular (350ml)", "priceDelta": 0}, {"label": "Large (550ml)", "priceDelta": 50}]), 1),
        ("snk_sprite", "Sprite", "Crisp, caffeine-free lemon-lime sparkling refresher served chilled with lime zest.", "Cold Drinks", 130, 2, 135, "svg:sprite_drink", 1, "#22C55E", None, json.dumps([{"label": "Regular (350ml)", "priceDelta": 0}, {"label": "Large (550ml)", "priceDelta": 50}]), 1),
        ("snk_french_fries", "French Fries", "Golden double-fried shoestring potatoes tossed in flaky sea salt with herb dip.", "Snacks", 170, 6, 380, "/src/assets/images/snack_french_fries_1797262598307.jpg", 1, "#F59E0B", None, None, 1),
        ("snk_veg_burger", "Veg Burger", "Crispy spiced vegetable patty with melted cheddar, crisp lettuce, tomato, and truffle mayo on brioche.", "Snacks", 240, 8, 560, "/src/assets/images/snack_veg_burger_1797262597779.jpg", 1, "#22C55E", None, None, 1),
        ("snk_pizza", "Pizza", "Wood-fired artisan margherita cinema flatbread with mozzarella, San Marzano tomato, and fresh basil.", "Snacks", 340, 10, 720, "/src/assets/images/snack_artisan_pizza_1797262599263.jpg", 1, "#EF4444", None, None, 1),
        ("snk_nachos", "Nachos", "Crunchy tortilla chips layered with warm cheddar queso, sliced jalapeños, salsa, and crema.", "Snacks", 230, 5, 590, "/src/assets/images/snack_loaded_nachos_1797262599225.jpg", 1, "#F59E0B", None, None, 1),
        ("snk_chocolate", "Chocolate", "72% artisan dark chocolate squares & sea-salt caramel truffles crafted for theatre snacking.", "Desserts", 160, 2, 320, "svg:dark_chocolate", 1, "#B56CFF", None, None, 1),
        ("cmb_popcorn_drink", "Popcorn + Cold Drink Combo", "Classic buttered popcorn paired with your choice of ice-cold Coca-Cola or Sprite.", "Combo Meals", 259, 4, 580, "/src/assets/images/snacks_cinema_gourmet_1797261460841.jpg", 1, "#D8B56A", json.dumps(["Coca-Cola / Cold Drink", "Sprite"]), json.dumps([{"label": "Regular (350ml)", "priceDelta": 0}, {"label": "Large (550ml)", "priceDelta": 50}]), 1),
        ("cmb_fries_drink", "French Fries + Cold Drink Combo", "Crispy salted French fries with herb dip and a chilled Coca-Cola or Sprite.", "Combo Meals", 249, 6, 520, "svg:combo_fries_drink", 1, "#F59E0B", json.dumps(["Coca-Cola / Cold Drink", "Sprite"]), json.dumps([{"label": "Regular (350ml)", "priceDelta": 0}, {"label": "Large (550ml)", "priceDelta": 50}]), 1),
        ("cmb_popcorn_fries_drink", "Popcorn + Fries + Cold Drink Trio", "The complete solo cinema trio: Classic Popcorn, golden French Fries, and a chilled Cold Drink.", "Combo Meals", 399, 6, 960, "svg:combo_trio", 1, "#8B5CF6", json.dumps(["Coca-Cola / Cold Drink", "Sprite"]), json.dumps([{"label": "Regular (350ml)", "priceDelta": 0}, {"label": "Large (550ml)", "priceDelta": 50}]), 1),
        ("cmb_burger_fries_drink", "Burger + Fries + Cold Drink Meal", "Gourmet crispy Veg Burger served with sea-salt French Fries and a chilled Cold Drink.", "Combo Meals", 449, 9, 1080, "svg:combo_burger_meal", 1, "#22C55E", json.dumps(["Coca-Cola / Cold Drink", "Sprite"]), json.dumps([{"label": "Regular (350ml)", "priceDelta": 0}, {"label": "Large (550ml)", "priceDelta": 50}]), 1),
        ("cmb_family_feast", "Family Cinema Combo", "Built for 4 guests: 2× Classic Popcorn, 1× Caramel Popcorn, 4× Cold Drinks, 1× Nachos, and 1× French Fries.", "Combo Meals", 1299, 10, 3250, "svg:combo_family", 1, "#D8B56A", json.dumps(["Coca-Cola / Cold Drink", "Sprite", "Mixed (2 Cola + 2 Sprite)"]), json.dumps([{"label": "Regular (350ml)", "priceDelta": 0}, {"label": "Large (550ml)", "priceDelta": 150}]), 1),
    ]

    combos = [
        ("cmb_popcorn_drink", json.dumps([{"snackId": "snk_classic_popcorn", "name": "Classic Popcorn", "quantity": 1, "unitPrice": 180}, {"snackId": "snk_coca_cola", "name": "Cold Drink (Coca-Cola / Sprite)", "quantity": 1, "unitPrice": 130}]), 310, 51),
        ("cmb_fries_drink", json.dumps([{"snackId": "snk_french_fries", "name": "French Fries", "quantity": 1, "unitPrice": 170}, {"snackId": "snk_coca_cola", "name": "Cold Drink (Coca-Cola / Sprite)", "quantity": 1, "unitPrice": 130}]), 300, 51),
        ("cmb_popcorn_fries_drink", json.dumps([{"snackId": "snk_classic_popcorn", "name": "Classic Popcorn", "quantity": 1, "unitPrice": 180}, {"snackId": "snk_french_fries", "name": "French Fries", "quantity": 1, "unitPrice": 170}, {"snackId": "snk_coca_cola", "name": "Cold Drink (Coca-Cola / Sprite)", "quantity": 1, "unitPrice": 130}]), 480, 81),
        ("cmb_burger_fries_drink", json.dumps([{"snackId": "snk_veg_burger", "name": "Veg Burger", "quantity": 1, "unitPrice": 240}, {"snackId": "snk_french_fries", "name": "French Fries", "quantity": 1, "unitPrice": 170}, {"snackId": "snk_coca_cola", "name": "Cold Drink (Coca-Cola / Sprite)", "quantity": 1, "unitPrice": 130}]), 540, 91),
        ("cmb_family_feast", json.dumps([{"snackId": "snk_classic_popcorn", "name": "Classic Popcorn", "quantity": 2, "unitPrice": 180}, {"snackId": "snk_caramel_popcorn", "name": "Caramel Popcorn", "quantity": 1, "unitPrice": 240}, {"snackId": "snk_coca_cola", "name": "Cold Drinks (Coca-Cola / Sprite)", "quantity": 4, "unitPrice": 130}, {"snackId": "snk_nachos", "name": "Nachos", "quantity": 1, "unitPrice": 230}, {"snackId": "snk_french_fries", "name": "French Fries", "quantity": 1, "unitPrice": 170}]), 1520, 221),
    ]

    b1_id = "BKG-2026-8412"
    b2_id = "BKG-2026-8499"
    b3_id = "BKG-2026-8105"

    bookings = [
        (b1_id, "usr_demo_customer", "Alex Mercer", "alex.demo@moviemagic.local", "shw_1", "mov_eclipse_meridian", "Eclipse of Meridian", "tht_aurelia_grand", "Aurelia Grand IMAX (Demo Theatre)", "IMAX Laser Hall 1", today, "18:30", 148, 15, json.dumps(["D5", "D6"]), 900, 70, 174.6, 1144.6, "demo", "demo_paid", "confirmed", sign_qr_token("MM-TKT", b1_id, qr_secret), None, None, json.dumps([{"status": "confirmed", "timestamp": iso_offset(-5400), "note": "Demo booking confirmed & digital QR issued"}]), 1, iso_offset(-5400)),
        (b2_id, "usr_demo_customer", "Alex Mercer", "alex.demo@moviemagic.local", "shw_tel_rrr_1", "mov_telugu_rrr", "RRR", "tht_aurelia_grand", "Aurelia Grand IMAX (Demo Theatre)", "IMAX Laser Hall 1", today, "12:30", 187, 15, json.dumps(["G4", "G5"]), 1300, 70, 246.6, 1616.6, "demo", "demo_paid", "confirmed", sign_qr_token("MM-TKT", b2_id, qr_secret), None, None, json.dumps([{"status": "confirmed", "timestamp": iso_offset(-86400), "note": "Demo booking confirmed & digital QR issued"}]), 1, iso_offset(-86400)),
        (b3_id, "usr_demo_customer", "Alex Mercer", "alex.demo@moviemagic.local", "shw_3", "mov_eclipse_meridian", "Eclipse of Meridian", "tht_lumiere_vault", "Lumière Vault Cinemas (Demo Theatre)", "Harbor Screen 1", today, "19:45", 148, 12, json.dumps(["E4"]), 340, 28, 66.24, 434.24, "demo", "refund_pending", "cancelled", sign_qr_token("MM-TKT", b3_id, qr_secret), None, None, json.dumps([{"status": "confirmed", "timestamp": iso_offset(-172800), "note": "Demo booking confirmed"}, {"status": "cancelled", "timestamp": iso_offset(-43200), "note": "Cancelled by guest — Demo refund pending"}]), 1, iso_offset(-172800)),
    ]

    payments = [
        (f"pay_{b1_id}", b1_id, "usr_demo_customer", 1144.6, "demo", "demo_paid", iso_offset(-5400)),
        (f"pay_{b2_id}", b2_id, "usr_demo_customer", 1616.6, "demo", "demo_paid", iso_offset(-86400)),
        (f"pay_{b3_id}", b3_id, "usr_demo_customer", 434.24, "demo", "refund_pending", iso_offset(-172800)),
    ]

    ord1_id = "SNK-2026-3041"
    ord2_id = "SNK-2026-3048"

    snack_orders = [
        (ord1_id, "usr_demo_customer", "Alex Mercer", b1_id, "tht_aurelia_grand", "Aurelia Grand IMAX (Demo Theatre)", "IMAX Laser Hall 1", json.dumps(["D5", "D6"]), json.dumps([{"snackId": "cmb_popcorn_fries_drink", "name": "Popcorn + Fries + Cold Drink Trio", "quantity": 1, "unitPrice": 399, "isCombo": True, "drinkVariant": "Coca-Cola / Cold Drink", "drinkSize": "Regular (350ml)", "includedBreakdown": [{"name": "Classic Popcorn", "quantity": 1}, {"name": "French Fries", "quantity": 1}, {"name": "Cold Drink (Coca-Cola / Sprite)", "quantity": 1}]}, {"snackId": "snk_chocolate", "name": "Chocolate", "quantity": 1, "unitPrice": 160}]), 559, "preparing", 8, iso_offset(420), "Maya Lin", sign_qr_token("MM-SNK", ord1_id, qr_secret), None, None, "Extra napkins please", 1, iso_offset(-480)),
        (ord2_id, "usr_demo_customer", "Alex Mercer", b2_id, "tht_aurelia_grand", "Aurelia Grand IMAX (Demo Theatre)", "IMAX Laser Hall 1", json.dumps(["G4", "G5"]), json.dumps([{"snackId": "cmb_burger_fries_drink", "name": "Burger + Fries + Cold Drink Meal", "quantity": 1, "unitPrice": 449, "isCombo": True, "drinkVariant": "Sprite", "drinkSize": "Regular (350ml)", "includedBreakdown": [{"name": "Veg Burger", "quantity": 1}, {"name": "French Fries", "quantity": 1}, {"name": "Cold Drink (Coca-Cola / Sprite)", "quantity": 1}]}]), 449, "order_placed", 11, iso_offset(600), None, sign_qr_token("MM-SNK", ord2_id, qr_secret), None, None, None, 1, iso_offset(-90)),
    ]

    delivery_status = [
        (ord1_id, "order_placed", iso_offset(-480)),
        (ord1_id, "order_accepted", iso_offset(-360)),
        (ord1_id, "preparing", iso_offset(-180)),
        (ord2_id, "order_placed", iso_offset(-90)),
    ]

    notifications = [
        ("ntf_1", "usr_demo_customer", "booking", "Demo Booking Confirmed — Eclipse of Meridian", f"Seats D5, D6 reserved at Aurelia Grand IMAX for {today} at 18:30.", 0, json.dumps({"inApp": "delivered", "email": "demo_simulated", "sms": "demo_simulated"}), iso_offset(-5400)),
        ("ntf_2", "usr_demo_customer", "snack", "Snack Order Preparing — SNK-2026-3041", "Maya Lin is preparing your Popcorn + Fries + Cold Drink Trio for Seats D5, D6.", 0, json.dumps({"inApp": "delivered", "email": "demo_simulated", "sms": "demo_simulated"}), iso_offset(-180)),
        ("ntf_3", "usr_demo_customer", "cancellation", "Booking Cancelled — Refund Pending (Demo)", "Booking BKG-2026-8105 was cancelled. Demo refund status is marked as pending.", 1, json.dumps({"inApp": "delivered", "email": "demo_simulated", "sms": "demo_simulated"}), iso_offset(-43200)),
    ]

    accessibility_requests = [
        ("acc_1", "usr_demo_customer", "Alex Mercer", "tht_aurelia_grand", "Aurelia Grand IMAX (Demo Theatre)", b1_id, "assistive_listening", "Closed-caption glasses ready at concierge desk 15 mins prior to show.", "assigned", iso_offset(-3200)),
    ]

    maintenance_records = [
        ("mnt_1", "tht_aurelia_grand", "Aurelia Grand IMAX (Demo Theatre)", "scr_ag_1", "IMAX Laser Hall 1", "E8", "Damaged", "Recliner actuator awaiting replacement part", "Maya Lin (Theatre Staff)", iso_offset(-7200), 0),
        ("mnt_2", "tht_aurelia_grand", "Aurelia Grand IMAX (Demo Theatre)", "scr_ag_1", "IMAX Laser Hall 1", "C4", "Needs Cleaning", "Cup holder spill reported after matinee", "Maya Lin (Theatre Staff)", iso_offset(-3600), 0),
    ]

    return {
        "users": users,
        "movies": movies,
        "theatres": theatres,
        "screens": screens,
        "seats": seats,
        "showtimes": showtimes,
        "snacks": snacks,
        "combos": combos,
        "bookings": bookings,
        "payments": payments,
        "snack_orders": snack_orders,
        "delivery_status": delivery_status,
        "notifications": notifications,
        "accessibility_requests": accessibility_requests,
        "maintenance_records": maintenance_records,
    }


def initialize_database(db_path: Path, reset_demo: bool = False, force: bool = False) -> dict[str, int]:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    if force and db_path.exists():
        db_path.unlink()

    conn = sqlite3.connect(str(db_path))
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.executescript(SCHEMA_SQL)

    # Safe column migrations for pre-v5 databases
    shw_cols = {row[1] for row in conn.execute("PRAGMA table_info(showtimes)").fetchall()}
    if "booking_status" not in shw_cols:
        conn.execute("ALTER TABLE showtimes ADD COLUMN booking_status TEXT NOT NULL DEFAULT 'open'")
    if "session_name" not in shw_cols:
        conn.execute("ALTER TABLE showtimes ADD COLUMN session_name TEXT")
    if "available_seats" not in shw_cols:
        conn.execute("ALTER TABLE showtimes ADD COLUMN available_seats INTEGER")

    bkg_cols = {row[1] for row in conn.execute("PRAGMA table_info(bookings)").fetchall()}
    if "duration_min" not in bkg_cols:
        conn.execute("ALTER TABLE bookings ADD COLUMN duration_min INTEGER")
    if "interval_min" not in bkg_cols:
        conn.execute("ALTER TABLE bookings ADD COLUMN interval_min INTEGER")

    existing_movies = conn.execute("SELECT COUNT(*) FROM movies").fetchone()[0]
    if existing_movies > 0 and not reset_demo:
        counts = {
            "movies": existing_movies,
            "theatres": conn.execute("SELECT COUNT(*) FROM theatres").fetchone()[0],
            "snacks": conn.execute("SELECT COUNT(*) FROM snacks").fetchone()[0],
            "bookings": conn.execute("SELECT COUNT(*) FROM bookings").fetchone()[0],
            "seeded": 0,
        }
        conn.close()
        return counts

    seed = get_demo_seed_payload()
    with conn:
        if reset_demo:
            conn.execute("DELETE FROM delivery_status WHERE order_id IN (SELECT id FROM snack_orders WHERE is_demo = 1)")
            conn.execute("DELETE FROM snack_orders WHERE is_demo = 1")
            conn.execute("DELETE FROM combos WHERE id IN (SELECT id FROM snacks WHERE is_demo = 1)")
            conn.execute("DELETE FROM snacks WHERE is_demo = 1")
            conn.execute("DELETE FROM payments WHERE booking_id IN (SELECT id FROM bookings WHERE is_demo = 1)")
            conn.execute("DELETE FROM bookings WHERE is_demo = 1")
            conn.execute("DELETE FROM seat_locks")
            conn.execute("DELETE FROM showtimes WHERE is_demo = 1")
            conn.execute("DELETE FROM seats")
            conn.execute("DELETE FROM screens WHERE theatre_id IN (SELECT id FROM theatres WHERE is_demo = 1)")
            conn.execute("DELETE FROM theatres WHERE is_demo = 1")
            conn.execute("DELETE FROM movies WHERE is_demo = 1")
            conn.execute("DELETE FROM notifications")
            conn.execute("DELETE FROM accessibility_requests")
            conn.execute("DELETE FROM maintenance_records")
            conn.execute("DELETE FROM users WHERE is_demo = 1")

        conn.execute("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('schema_version', ?)", (str(SCHEMA_VERSION),))
        conn.execute(
            "INSERT OR IGNORE INTO app_meta (key, value) VALUES ('show_sessions_json', ?)",
            (json.dumps(DEFAULT_SHOW_SESSIONS),),
        )
        conn.executemany("INSERT OR IGNORE INTO users VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", seed["users"])
        conn.executemany("INSERT OR IGNORE INTO movies VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", seed["movies"])
        conn.executemany("INSERT OR IGNORE INTO theatres VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", seed["theatres"])
        conn.executemany("INSERT OR IGNORE INTO screens VALUES (?, ?, ?, ?, ?)", seed["screens"])
        conn.executemany("INSERT OR IGNORE INTO seats VALUES (?, ?, ?, ?, ?, ?, ?)", seed["seats"])
        conn.executemany("INSERT OR IGNORE INTO showtimes VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", seed["showtimes"])
        conn.executemany("INSERT OR IGNORE INTO snacks VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", seed["snacks"])
        conn.executemany("INSERT OR IGNORE INTO combos VALUES (?, ?, ?, ?)", seed["combos"])
        conn.executemany("INSERT OR IGNORE INTO bookings VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", seed["bookings"])
        conn.executemany("INSERT OR IGNORE INTO payments VALUES (?, ?, ?, ?, ?, ?, ?)", seed["payments"])
        conn.executemany("INSERT OR IGNORE INTO snack_orders VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", seed["snack_orders"])
        conn.executemany("INSERT OR IGNORE INTO delivery_status (order_id, stage, updated_at) VALUES (?, ?, ?)", seed["delivery_status"])
        conn.executemany("INSERT OR IGNORE INTO notifications VALUES (?, ?, ?, ?, ?, ?, ?, ?)", seed["notifications"])
        conn.executemany("INSERT OR IGNORE INTO accessibility_requests VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", seed["accessibility_requests"])
        conn.executemany("INSERT OR IGNORE INTO maintenance_records VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", seed["maintenance_records"])

    counts = {
        "movies": conn.execute("SELECT COUNT(*) FROM movies").fetchone()[0],
        "theatres": conn.execute("SELECT COUNT(*) FROM theatres").fetchone()[0],
        "snacks": conn.execute("SELECT COUNT(*) FROM snacks").fetchone()[0],
        "bookings": conn.execute("SELECT COUNT(*) FROM bookings").fetchone()[0],
        "seeded": 1,
    }
    conn.close()
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description="Initialize Movie Magic local SQLite database.")
    parser.add_argument("--db", type=str, default=str(DEFAULT_DB_PATH), help="Path to SQLite database file.")
    parser.add_argument("--reset-demo", action="store_true", help="Reset demo dataset while preserving user-created records.")
    parser.add_argument("--force", action="store_true", help="Delete and rebuild SQLite database from scratch.")
    args = parser.parse_args()

    result = initialize_database(Path(args.db), reset_demo=args.reset_demo, force=args.force)
    action = "Seeded / Reset" if result["seeded"] else "Already initialized (no duplicates added)"
    print(f"[Movie Magic SQLite] {action} -> {args.db}")
    print(f"Movies: {result['movies']} | Theatres: {result['theatres']} | Snacks & Combos: {result['snacks']} | Bookings: {result['bookings']}")


if __name__ == "__main__":
    main()
