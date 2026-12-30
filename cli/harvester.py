#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
UniLibrary Global Catalog Harvester & Deduplication Auditor
===========================================================
Created by Antigravity & Q.S@RDOR

Dumps all metadata across https://unilibrary.uz into local SQLite DB
and runs high-speed O(N) multi-factor deduplication analysis.
"""

import os
import sys
import re
import json
import time
import sqlite3
import argparse
import urllib.request
import urllib.parse
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, as_completed

DEFAULT_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
    "Origin": "https://unilibrary.uz",
    "Referer": "https://unilibrary.uz/",
}

BASE_URL = "https://api.unilibrary.uz/api"
DB_FILE = Path("unilibrary_catalog.db")

CYR_TO_LAT = {
    'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'yo',
    'ж': 'j', 'з': 'z', 'и': 'i', 'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm',
    'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u',
    'ф': 'f', 'х': 'x', 'ч': 'ch', 'ш': 'sh', 'ъ': '', 'э': 'e', 'ю': 'yu',
    'я': 'ya', 'ў': 'o', 'қ': 'q', 'ғ': 'g', 'ҳ': 'h', 'ц': 'ts'
}

def normalize_phonetic(text: str) -> str:
    if not text:
        return ""
    text = text.lower()
    for c, l in CYR_TO_LAT.items():
        text = text.replace(c, l)
    text = re.sub(r"['ʻʼ`’‘\"«»\.,\-_:;!?\(\)\[\]/\\]", " ", text)
    text = text.replace("x", "h")
    return " ".join(text.split())

def make_canonical_title(title: str) -> str:
    norm = normalize_phonetic(title)
    stop = {"darslik", "qollanma", "oqiv", "metodik", "nashri", "kitob", "toshkent", "nashriyoti"}
    tokens = [t for t in norm.split() if len(t) > 1 and t not in stop]
    return " ".join(sorted(tokens))

def extract_canonical_author(author_str: str) -> str:
    norm = normalize_phonetic(author_str)
    tokens = norm.split()
    if not tokens:
        return ""
    surname = ""
    for t in tokens:
        if any(t.endswith(sfx) for sfx in ("ev", "ov", "eva", "ova", "iy", "zoda", "li")) or len(t) >= 7:
            surname = t
            break
    if not surname:
        tokens_sorted = sorted(tokens, key=len, reverse=True)
        surname = tokens_sorted[0]
    
    other_tokens = [t for t in tokens if t != surname]
    initial = other_tokens[0][0] if other_tokens and len(other_tokens[0]) > 0 else ""
    return f"{surname}_{initial}" if initial else surname

def init_db(db_path: Path):
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()
    cur.execute("PRAGMA journal_mode = WAL;")
    cur.execute("PRAGMA synchronous = NORMAL;")
    cur.execute("""
        CREATE TABLE IF NOT EXISTS resources (
            id INTEGER PRIMARY KEY,
            name TEXT,
            authors TEXT,
            publisher_year INTEGER,
            resource_category_id INTEGER,
            resource_category_name TEXT,
            resource_type_name TEXT,
            resource_field_name TEXT,
            resource_language_name TEXT,
            resource_modifier_id INTEGER,
            country_name TEXT,
            canonical_title TEXT,
            canonical_author TEXT,
            created_by_organization INTEGER,
            count_view INTEGER
        );
    """)
    cur.execute("CREATE INDEX IF NOT EXISTS idx_canon ON resources(canonical_title, canonical_author);")
    cur.execute("CREATE INDEX IF NOT EXISTS idx_year ON resources(publisher_year);")
    cur.execute("CREATE INDEX IF NOT EXISTS idx_cat ON resources(resource_category_name);")
    cur.execute("CREATE INDEX IF NOT EXISTS idx_mod ON resources(resource_modifier_id);")
    cur.execute("""
        CREATE TABLE IF NOT EXISTS scraper_state (
            page INTEGER PRIMARY KEY,
            items_count INTEGER,
            status TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    """)
    conn.commit()
    conn.close()

def fetch_page(page: int, limit: int = 200, retries: int = 3) -> tuple[int, list, int, int]:
    url = f"{BASE_URL}/user/guest-publisher-resources?language=uz&page={page}&limit={limit}"
    req = urllib.request.Request(url, headers=DEFAULT_HEADERS)
    
    for attempt in range(retries):
        try:
            with urllib.request.urlopen(req, timeout=35) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                result = data.get("result", {})
                items = result.get("data", [])
                total = result.get("total", 0)
                last_page = result.get("last_page", 0)
                return page, items, total, last_page
        except Exception:
            if attempt == retries - 1:
                return page, [], 0, 0
            time.sleep(1.0 * (attempt + 1))
    return page, [], 0, 0

def insert_batch(conn: sqlite3.Connection, items: list):
    rows = []
    for it in items:
        res_id = it.get("id")
        if not res_id:
            continue
        name = it.get("name") or ""
        authors = it.get("authors") or ""
        
        canon_title = make_canonical_title(name)
        canon_author = extract_canonical_author(authors)
        
        pyr = it.get("publisher_year")
        try:
            pyr = int(str(pyr)[:4]) if pyr else None
        except Exception:
            pyr = None
            
        rows.append((
            res_id,
            name,
            authors,
            pyr,
            it.get("resource_category_id"),
            it.get("resource_category_name"),
            it.get("resource_type_name"),
            it.get("resource_field_name"),
            it.get("resource_language_name"),
            it.get("resource_modifier_id"),
            it.get("country_name"),
            canon_title,
            canon_author,
            it.get("created_by_organization"),
            it.get("count_view") or 0
        ))
    
    cur = conn.cursor()
    cur.executemany("""
        INSERT OR REPLACE INTO resources (
            id, name, authors, publisher_year, resource_category_id,
            resource_category_name, resource_type_name, resource_field_name,
            resource_language_name, resource_modifier_id, country_name,
            canonical_title, canonical_author, created_by_organization, count_view
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, rows)
    conn.commit()

def run_harvest(workers: int = 12, limit: int = 200, max_pages: int = None):
    init_db(DB_FILE)
    conn = sqlite3.connect(DB_FILE, timeout=60)
    cur = conn.cursor()
    
    # 1. Probe Page 1 for total pages
    print("[*] Probing UniLibrary Catalog metadata...")
    _, items_p1, total_items, last_page = fetch_page(1, limit=limit)
    if not items_p1:
        print("[-] Failed to reach API.")
        return
    
    insert_batch(conn, items_p1)
    cur.execute("INSERT OR REPLACE INTO scraper_state (page, items_count, status) VALUES (1, ?, 'done')", (len(items_p1),))
    conn.commit()
    
    target_pages = min(last_page, max_pages) if max_pages else last_page
    print(f"[+] Total Resources: {total_items:,} | Total Pages (limit={limit}): {target_pages:,}")
    
    # Check already completed pages
    cur.execute("SELECT page FROM scraper_state WHERE status = 'done'")
    completed_pages = set(r[0] for r in cur.fetchall())
    pending_pages = [p for p in range(1, target_pages + 1) if p not in completed_pages]
    
    print(f"[*] Already saved: {len(completed_pages)} pages | Pending: {len(pending_pages)} pages")
    if not pending_pages:
        print("[✓] All metadata already harvested!")
        conn.close()
        return

    print(f"[*] Launching harvester with {workers} concurrent workers...\n")
    
    start_time = time.time()
    saved_items_session = 0
    pages_done = 0

    with ThreadPoolExecutor(max_workers=workers) as executor:
        future_map = {executor.submit(fetch_page, p, limit): p for p in pending_pages}
        
        for future in as_completed(future_map):
            page, items, _, _ = future.result()
            pages_done += 1
            if items:
                insert_batch(conn, items)
                saved_items_session += len(items)
                cur.execute("INSERT OR REPLACE INTO scraper_state (page, items_count, status) VALUES (?, ?, 'done')", (page, len(items)))
                conn.commit()
            
            elapsed = time.time() - start_time
            rate = saved_items_session / elapsed if elapsed > 0 else 0
            eta = (len(pending_pages) - pages_done) / (pages_done / elapsed) if pages_done > 0 else 0
            eta_m, eta_s = divmod(int(eta), 60)
            
            progress = (pages_done / len(pending_pages)) * 100
            sys.stdout.write(
                f"\r[HARVEST] Page {pages_done}/{len(pending_pages)} ({progress:.1f}%) | "
                f"Items: +{saved_items_session:,} ({rate:.0f} items/s) | ETA: {eta_m}m {eta_s:02d}s"
            )
            sys.stdout.flush()

    print("\n\n[✓] Harvest completed successfully!")
    conn.close()

def run_audit():
    if not DB_FILE.exists():
        print("[-] Database not found. Run harvest first: python harvester.py --harvest")
        return

    conn = sqlite3.connect(DB_FILE)
    cur = conn.cursor()
    
    cur.execute("SELECT COUNT(*) FROM resources")
    total_resources = cur.fetchone()[0]
    if total_resources == 0:
        print("[-] Database is empty. Run harvest first.")
        return

    print("=" * 75)
    print("UNILIBRARY GLOBAL AUDIT & DEDUPLICATION REPORT")
    print("===========================================================================")
    print(f"Jami skanerlangan resurslar:      {total_resources:,} ta")
    
    # 1. Canonical grouping (Title + Author)
    cur.execute("""
        SELECT COUNT(*) FROM (
            SELECT canonical_title, canonical_author
            FROM resources
            WHERE canonical_title != ''
            GROUP BY canonical_title, canonical_author
        )
    """)
    unique_titles = cur.fetchone()[0]
    duplicate_count = total_resources - unique_titles
    dup_percent = (duplicate_count / total_resources) * 100
    
    print(f"Haqiqiy betakror (unikal) kitoblar: {unique_titles:,} ta")
    print(f"Aniqlangan DUBLIKATLAR:            {duplicate_count:,} ta ({dup_percent:.1f}% axlat!)")
    print("-" * 75)
    
    # 2. Top 15 Most Duplicated Books
    print("TOP 15 ENG KO'P TAKRORLANIB YUKLANGAN KITOB:")
    print("-" * 75)
    cur.execute("""
        SELECT name, authors, publisher_year, COUNT(*) as copies, GROUP_CONCAT(id) as ids
        FROM resources
        WHERE canonical_title != ''
        GROUP BY canonical_title, canonical_author
        HAVING copies > 1
        ORDER BY copies DESC
        LIMIT 15
    """)
    for rank, (name, authors, year, copies, ids_str) in enumerate(cur.fetchall(), 1):
        sample_ids = ids_str.split(",")[:5]
        print(f"{rank:2d}. [{copies} marta] '{name}'")
        print(f"    Muallif: {authors or 'Noma`lum'} | Yil: {year or 'Noma`lum'}")
        print(f"    Misol ID lar: {', '.join(sample_ids)} ...")
        print()

    # 3. Access Modifier Audit (Yopiq vs Ochiq)
    print("-" * 75)
    print("XAVFSIZLIK VA KIRISH HUQUQLARI (Security Theater Audit):")
    print("-" * 75)
    cur.execute("""
        SELECT 
            resource_modifier_id,
            COUNT(*) as count
        FROM resources
        GROUP BY resource_modifier_id
    """)
    mod_map = {1: "Ochiq (To'liq yuklab olinadi)", 2: "Yopiq (Muallif ruxsati kerak deb ko'rsatilgan)", 3: "OTM uchun (Faqat universitet tarmog'ida)"}
    for mod_id, count in cur.fetchall():
        label = mod_map.get(mod_id, f"Noma'lum modifier #{mod_id}")
        pct = (count / total_resources) * 100
        print(f"  * {label}: {count:,} ta ({pct:.1f}%)")
    
    # 4. Locked Books that have Open Duplicates!
    cur.execute("""
        SELECT COUNT(DISTINCT r1.id)
        FROM resources r1
        JOIN resources r2 ON r1.canonical_title = r2.canonical_title 
                         AND r1.canonical_author = r2.canonical_author
        WHERE r1.resource_modifier_id = 2 AND r2.resource_modifier_id = 1
    """)
    leaked_locks = cur.fetchone()[0]
    print(f"\n[!] 'Yopiq' deb qulflangan, lekin boshqa OTM ochiq qilib yuklagan kitoblar: {leaked_locks:,} ta!")
    print("=" * 75)
    conn.close()

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="UniLibrary Harvester & Auditor")
    parser.add_argument("--harvest", action="store_true", help="Download metadata catalog")
    parser.add_argument("--audit", action="store_true", help="Run deduplication and security audit")
    parser.add_argument("--workers", type=int, default=12, help="Number of download threads (default: 12)")
    parser.add_argument("--limit", type=int, default=200, help="Items per request (default: 200)")
    parser.add_argument("--max-pages", type=int, default=None, help="Max pages to harvest (for testing)")
    
    args = parser.parse_args()
    if args.harvest:
        run_harvest(workers=args.workers, limit=args.limit, max_pages=args.max_pages)
    elif args.audit:
        run_audit()
    else:
        parser.print_help()
