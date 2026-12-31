#!/usr/bin/env python3
"""Fills the test phone's own kept spots (the tracking PointStore, waybi_tracking.db) with made-up points, so a load
test sees what a phone holds after long drives (Nova's OnePlus 12 held 20,070 on Dec 31) and not a fresh phone's few.

Usage (from native/waybi, with the emulator on adb and a development or test build installed):
  python3 scripts/seedPhonePoints.py [--count 20000] [--every 3] [--still-minutes 30] [--lat 40.6782 --lon -73.9442]
  python3 scripts/seedPhonePoints.py --clear      # takes the made-up points off again
  python3 scripts/seedPhonePoints.py --at-least 19000   # fails unless the phone still keeps that many

The points end now and go back `count * every` seconds: driving loops around the start for most of it, then the last
`--still-minutes` standing still at the start, as at home after a drive. Every point is marked uploaded, so none is
sent anywhere, and belongs to no account. Waybi is stopped first and its database copied off, added to and copied back;
the next start reads them. Shared by the map's return timing (#2078) and the CI lane's load-time check.
"""
import argparse
import math
import os
import sqlite3
import subprocess
import sys
import tempfile
import time

PKG = 'dev.moondreams.waybi'
DB = 'databases/waybi_tracking.db'
SCHEMA = (
    'CREATE TABLE IF NOT EXISTS points (at INTEGER PRIMARY KEY, lat REAL NOT NULL, lon REAL NOT NULL, '
    'accuracy REAL NOT NULL, speed REAL, source TEXT NOT NULL, reason TEXT NOT NULL, uploaded INTEGER NOT NULL '
    'DEFAULT 0, uid TEXT)'
)


def adb(*args: str, out=None, check=True) -> subprocess.CompletedProcess:
    return subprocess.run(['adb', *args], stdout=out or subprocess.PIPE, stderr=subprocess.PIPE, check=check,
                          timeout=120)


def points(count: int, every: int, still_minutes: int, lat: float, lon: float, now_ms: int):
    """Oldest first: (at, lat, lon, accuracy, speed, source, reason, uploaded, uid)."""
    still = max(0, min(count, still_minutes * 60 // every))
    for i in range(count):
        at = now_ms - (count - 1 - i) * every * 1000
        if i >= count - still:
            yield (at, lat, lon, 12.0, 0.0, 'gps', 'test-seed', 1, None)
            continue
        # A loop of about 8 km across, driven at about 20 m/s.
        a = i * every * 20 / 4000
        yield (at, lat + 0.036 * math.sin(a), lon + 0.047 * (1 - math.cos(a)), 8.0, 20.0, 'gps', 'test-seed', 1, None)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--count', type=int, default=20000)
    ap.add_argument('--every', type=int, default=3, help='seconds between points')
    ap.add_argument('--still-minutes', type=int, default=30)
    ap.add_argument('--lat', type=float, default=40.6782)
    ap.add_argument('--lon', type=float, default=-73.9442)
    ap.add_argument('--dry-run', action='store_true', help='build the database here and print its count, no phone')
    ap.add_argument('--clear', action='store_true', help='take the made-up points off again, keeping the rest')
    ap.add_argument('--at-least', type=int, default=0,
                    help='only count: stop Waybi, read the phone\'s kept spots, fail if fewer made-up ones than this')
    o = ap.parse_args()

    with tempfile.TemporaryDirectory() as tmp:
        local = os.path.join(tmp, 'waybi_tracking.db')
        if not o.dry_run:
            adb('shell', 'am', 'force-stop', PKG)
            pulled = adb('exec-out', 'run-as', PKG, 'cat', DB, check=False)
            if pulled.returncode == 0 and pulled.stdout[:16] == b'SQLite format 3\x00':
                with open(local, 'wb') as f:
                    f.write(pulled.stdout)
        if o.at_least:
            have = 0
            if os.path.exists(local):
                db = sqlite3.connect(local)
                have = db.execute("SELECT COUNT(*) FROM points WHERE reason = 'test-seed'").fetchone()[0]
                db.close()
            print(f'seedPhonePoints: the phone keeps {have} made-up points')
            return 0 if have >= o.at_least else 1
        db = sqlite3.connect(local)
        db.execute(SCHEMA)
        if db.execute('PRAGMA user_version').fetchone()[0] == 0:
            db.execute('PRAGMA user_version = 3')
        if o.clear:
            db.execute("DELETE FROM points WHERE reason = 'test-seed'")
        else:
            db.executemany('INSERT OR REPLACE INTO points VALUES (?,?,?,?,?,?,?,?,?)',
                           points(o.count, o.every, o.still_minutes, o.lat, o.lon, int(time.time() * 1000)))
        db.commit()
        total = db.execute('SELECT COUNT(*) FROM points').fetchone()[0]
        db.execute('PRAGMA journal_mode = DELETE')
        db.close()
        if o.dry_run:
            print(f'seedPhonePoints: {total} points (dry run)')
            return 0
        adb('push', local, '/data/local/tmp/waybi_tracking.db')
        for cmd in (f'rm -f {DB}-wal {DB}-shm {DB}-journal', f'mkdir -p databases',
                    f'cp /data/local/tmp/waybi_tracking.db {DB}'):
            adb('shell', 'run-as', PKG, 'sh', '-c', f"'{cmd}'")
        adb('shell', 'rm', '-f', '/data/local/tmp/waybi_tracking.db')
    print(f'seedPhonePoints: the phone now keeps {total} points' + ('' if o.clear else f', {o.count} of them made up'))
    return 0


if __name__ == '__main__':
    sys.exit(main())
