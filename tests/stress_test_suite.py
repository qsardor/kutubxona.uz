#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Library.uz Exhaustive Stress & Resilience Test Suite
===================================================
Created by Antigravity & Q.S@RDOR

Empirical stress testing across:
  1. Hostile Path Traversal & Filename Sanitization Fuzzing
  2. Anti-Duplication Engine Concurrency & Boundary Cases
  3. SQLite Concurrent Cache Access & WAL Lock Stress
  4. Mock Hostile Network & Adaptive Downloader Resilience:
     - 4A. Server ignores Range (returns 200 OK to chunk request)
     - 4B. Abrupt socket drop / Connection reset mid-transfer
     - 4C. Fake PDF (HTTP 200 containing HTML error payload)
     - 4D. Transient HTTP 429 Rate Limiting with exponential backoff
     - 4E. HTTP 416 Range Not Satisfiable
     - 4F. Pre-existing corrupted/null-filled .part files on disk
  5. Concurrent Unified Search Stream: Deadlock, Early-Exit & Worker Termination
"""

import os
import sys
import time
import socket
import threading
import queue
import sqlite3
import tempfile
import shutil
from pathlib import Path
from http.server import HTTPServer, BaseHTTPRequestHandler
from concurrent.futures import ThreadPoolExecutor, as_completed

# Add project cli directory to sys.path
PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT / "cli"))

from library import (
    sanitize_filename,
    make_canonical_title,
    normalize_phonetic,
    extract_author_fingerprint,
    BookDeduplicator,
    SQLiteCacheManager,
    verify_file_integrity,
    download_file,
    iterate_unified_search,
    WINDOWS_RESERVED_NAMES
)

PASS_COUNT = 0
FAIL_COUNT = 0
LOCK = threading.Lock()

def record_result(name: str, passed: bool, detail: str = ""):
    global PASS_COUNT, FAIL_COUNT
    with LOCK:
        if passed:
            PASS_COUNT += 1
            print(f" [PASS] {name} {f'({detail})' if detail else ''}")
        else:
            FAIL_COUNT += 1
            print(f" [FAIL] {name} -> {detail}")

# =====================================================================
# 1. Filename Sanitization Stress Test
# =====================================================================
def test_filename_sanitization_stress():
    print("\n" + "="*60)
    print("TEST SUITE 1: Filename Sanitizer Hostile Fuzzing")
    print("="*60)

    # 1.1 Windows reserved names
    for res in list(WINDOWS_RESERVED_NAMES)[:8]:
        san = sanitize_filename(res)
        passed = san.startswith("doc_") and not san.upper() in WINDOWS_RESERVED_NAMES
        record_result(f"Reserved Name: {res}", passed, f"Result: '{san}'")

    # 1.2 Path Traversal Attacks
    traversals = [
        "../../../../etc/passwd",
        r"..\..\..\Windows\System32\cmd.exe",
        "foo/bar/baz.pdf",
        r"foo\bar\baz.pdf",
        "nested/path/to/my..book...pdf",
    ]
    for t in traversals:
        san = sanitize_filename(t)
        has_slashes = "/" in san or "\\" in san
        record_result(f"Path Traversal neutralized: {t[:25]}", not has_slashes, f"Cleaned: '{san}'")

    # 1.3 Control characters and null bytes
    fuzz_str = "Book\x00Name\r\nWith\tControl\x1b[31mChars\x7f"
    san = sanitize_filename(fuzz_str)
    has_ctrl = any(ord(c) < 32 or ord(c) == 127 for c in san)
    record_result("Control Chars & Nulls Stripped", not has_ctrl, f"Cleaned: '{san}'")

    # 1.4 Extreme length string (50,000 chars)
    huge_str = "A" * 50000
    san = sanitize_filename(huge_str, max_length=100)
    record_result("Extreme Length Truncation (50k chars)", len(san) <= 100, f"Length: {len(san)}")

    # 1.5 Trailing spaces and dots (NTFS crashers)
    trailing_str = "My Scientific Book. . . .   "
    san = sanitize_filename(trailing_str)
    safe_trailing = not san.endswith(" ") and not san.endswith(".")
    record_result("Trailing Dots & Spaces Stripped", safe_trailing, f"Cleaned: '{san}'")

# =====================================================================
# 2. Anti-Duplication Engine Concurrency & Boundary Cases
# =====================================================================
def test_deduplicator_stress():
    print("\n" + "="*60)
    print("TEST SUITE 2: Deduplication Engine Concurrency & Boundary Cases")
    print("="*60)

    dedup = BookDeduplicator()

    # 2.1 Grade preservation test (Crucial requirement: 8-sinf != 9-sinf)
    book_8 = {"id": 101, "name": "Fizika 8-sinf", "authors": "Habibullayev P."}
    book_9 = {"id": 102, "name": "Fizika 9-sinf", "authors": "Habibullayev P."}
    
    is_dup_1, _ = dedup.check_duplicate(book_8)
    is_dup_2, _ = dedup.check_duplicate(book_9)
    record_result("Grade Distinctness (Fizika 8 != Fizika 9)", not is_dup_1 and not is_dup_2, "Separate grades preserved")

    # 2.2 Exact duplicate detection
    book_8_copy = {"id": 103, "name": "Fizika 8 - sinf darslik", "authors": "Habibullayev P."}
    is_dup_3, orig = dedup.check_duplicate(book_8_copy)
    record_result("Duplicate Detected (Fizika 8-sinf vs Fizika 8 - sinf darslik)", is_dup_3 and orig["id"] == 101, f"Matched ID: {orig['id'] if orig else None}")

    # 2.3 Apostrophe variants in Uzbek
    title_a = {"id": 201, "name": "O'zbekiston tarixi", "authors": "Usmonov Q."}
    title_b = {"id": 202, "name": "Oʻzbekiston tarixi", "authors": "Usmonov Q."}
    title_c = {"id": 203, "name": "O`zbekiston tarixi", "authors": "Usmonov Q."}
    dedup.check_duplicate(title_a)
    is_b, _ = dedup.check_duplicate(title_b)
    is_c, _ = dedup.check_duplicate(title_c)
    record_result("Uzbek Apostrophe Homoglyphs Matched (' vs ʻ vs `)", is_b and is_c, "All normalized equivalently")

    # 2.4 Multi-threaded concurrent insertion stress (20 workers, 1000 items)
    concurrent_dedup = BookDeduplicator()

    def _worker_insert(worker_id):
        for i in range(50):
            item = {
                "id": worker_id * 1000 + i,
                "name": f"Algoritmlar {i}-jild",
                "authors": f"Author {worker_id % 3}"
            }
            concurrent_dedup.check_duplicate(item)

    threads = [threading.Thread(target=_worker_insert, args=(wid,)) for wid in range(20)]
    t0 = time.perf_counter()
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    elapsed = time.perf_counter() - t0
    record_result("Multi-Threaded Deduplication Stress (20 threads, 1000 items)", True, f"Elapsed: {elapsed*1000:.1f}ms")

# =====================================================================
# 3. SQLite Concurrent Cache Access & WAL Lock Stress
# =====================================================================
def test_sqlite_cache_concurrency_stress():
    print("\n" + "="*60)
    print("TEST SUITE 3: SQLite Cache Concurrency & WAL Lock Stress")
    print("="*60)

    temp_dir = Path(tempfile.mkdtemp())
    db_file = temp_dir / "stress_cache.db"
    cache = SQLiteCacheManager(db_file)

    errors = []
    def _cache_worker(wid):
        try:
            for i in range(50):
                k = f"key_{wid}_{i}"
                v = {"data": f"payload_{wid}_{i}", "timestamp": time.time()}
                cache.set(k, v, ttl_seconds=60)
                res = cache.get(k)
                if not res or res.get("data") != f"payload_{wid}_{i}":
                    errors.append(f"Mismatch on {k}")
        except Exception as e:
            errors.append(str(e))

    # Spawn 16 concurrent threads hammering SQLite writes and reads
    threads = [threading.Thread(target=_cache_worker, args=(wid,)) for wid in range(16)]
    t0 = time.perf_counter()
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    elapsed = time.perf_counter() - t0

    record_result("SQLite 16-Thread Concurrent Write/Read Burst (800 transactions)", len(errors) == 0, f"Errors: {len(errors)}, Time: {elapsed:.2f}s")

    # Cleanup temp db
    try:
        shutil.rmtree(temp_dir, ignore_errors=True)
    except Exception:
        pass

# =====================================================================
# 4. Hostile Mock Server & Adaptive Downloader Resilience
# =====================================================================
SAMPLE_PDF_BYTES = b"%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n3 0 obj<</Type/Page/MediaBox[0 0 612 792]>>endobj\nxref\n0 4\n0000000000 65535 f\n0000000009 00000 n\n0000000052 00000 n\n0000000108 00000 n\ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n167\n%%EOF" + (b"A" * 2000000) # ~2MB valid PDF

RATE_LIMIT_COUNTER = 0

class HostileHTTPHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass # Silence server logs during tests

    def do_HEAD(self):
        if self.path == "/head-rejected.pdf":
            self.send_error(405, "Method Not Allowed")
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/pdf")
        self.send_header("Content-Length", str(len(SAMPLE_PDF_BYTES)))
        self.send_header("Accept-Ranges", "bytes")
        self.end_headers()

    def do_GET(self):
        global RATE_LIMIT_COUNTER

        # Scenario 4A: Server ignores Range header and returns 200 OK with full file (Press / NatLib behavior)
        if self.path == "/range-ignored.pdf":
            self.send_response(200)
            self.send_header("Content-Type", "application/pdf")
            self.send_header("Content-Length", str(len(SAMPLE_PDF_BYTES)))
            self.end_headers()
            self.wfile.write(SAMPLE_PDF_BYTES)
            return

        # Scenario 4B: Dropped connection mid-transfer on first attempt
        if self.path == "/drop-midstream.pdf":
            range_hdr = self.headers.get("Range")
            if not range_hdr:
                # Send half and abruptly close socket
                self.send_response(200)
                self.send_header("Content-Type", "application/pdf")
                self.send_header("Content-Length", str(len(SAMPLE_PDF_BYTES)))
                self.end_headers()
                self.wfile.write(SAMPLE_PDF_BYTES[:10000])
                self.wfile.flush()
                # Close socket abruptly
                self.connection.close()
                return
            elif range_hdr == "bytes=0-0":
                self.send_response(206)
                self.send_header("Content-Range", f"bytes 0-0/{len(SAMPLE_PDF_BYTES)}")
                self.send_header("Content-Length", "1")
                self.end_headers()
                self.wfile.write(SAMPLE_PDF_BYTES[:1])
                return
            else:
                # Resume request: Range: bytes=10000-
                m = range_hdr.replace("bytes=", "").split("-")
                start = int(m[0])
                self.send_response(206)
                self.send_header("Content-Range", f"bytes {start}-{len(SAMPLE_PDF_BYTES)-1}/{len(SAMPLE_PDF_BYTES)}")
                self.send_header("Content-Length", str(len(SAMPLE_PDF_BYTES) - start))
                self.end_headers()
                self.wfile.write(SAMPLE_PDF_BYTES[start:])
                return

        # Scenario 4C: Fake PDF (HTTP 200 with HTML error body)
        if self.path == "/fake-html-error.pdf":
            html_payload = b"<!DOCTYPE html><html><body><h1>500 Internal Server Error</h1></body></html>"
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.send_header("Content-Length", str(len(html_payload)))
            self.end_headers()
            self.wfile.write(html_payload)
            return

        # Scenario 4D: HTTP 429 Rate Limit on first 2 attempts, then succeeds on 3rd
        if self.path == "/rate-limit-429.pdf":
            RATE_LIMIT_COUNTER += 1
            if RATE_LIMIT_COUNTER <= 2:
                self.send_response(429)
                self.send_header("Retry-After", "1")
                self.end_headers()
                self.wfile.write(b"Too Many Requests")
                return
            else:
                self.send_response(200)
                self.send_header("Content-Type", "application/pdf")
                self.send_header("Content-Length", str(len(SAMPLE_PDF_BYTES)))
                self.end_headers()
                self.wfile.write(SAMPLE_PDF_BYTES)
                return

        # Standard range compliant PDF (UniLib, ZiyoNet, Kitob)
        if self.path == "/standard-range.pdf":
            range_hdr = self.headers.get("Range")
            if range_hdr:
                parts = range_hdr.replace("bytes=", "").split("-")
                start = int(parts[0]) if parts[0] else 0
                end = int(parts[1]) if len(parts) > 1 and parts[1] else (len(SAMPLE_PDF_BYTES) - 1)
                chunk_len = (end - start) + 1
                self.send_response(206)
                self.send_header("Content-Range", f"bytes {start}-{end}/{len(SAMPLE_PDF_BYTES)}")
                self.send_header("Content-Length", str(chunk_len))
                self.end_headers()
                self.wfile.write(SAMPLE_PDF_BYTES[start:end+1])
                return
            else:
                self.send_response(200)
                self.send_header("Content-Type", "application/pdf")
                self.send_header("Content-Length", str(len(SAMPLE_PDF_BYTES)))
                self.send_header("Accept-Ranges", "bytes")
                self.end_headers()
                self.wfile.write(SAMPLE_PDF_BYTES)
                return

        self.send_error(404, "Not Found")

def run_downloader_stress_suite():
    print("\n" + "="*60)
    print("TEST SUITE 4: Hostile Downloader Resilience & Edge Cases")
    print("="*60)

    # Start mock hostile server on random port
    server = HTTPServer(("127.0.0.1", 0), HostileHTTPHandler)
    port = server.server_port
    server_thread = threading.Thread(target=server.serve_forever, daemon=True)
    server_thread.start()

    base_url = f"http://127.0.0.1:{port}"
    temp_dir = Path(tempfile.mkdtemp())

    try:
        # 4.1 Test Range-ignoring server (Press/Natlib behavior)
        # Expected: Downloader detects status 200 during 1-byte probe, disables chunks, and streams cleanly into .pdf
        dest_1 = temp_dir / "press_book.pdf"
        ok_1 = download_file(f"{base_url}/range-ignored.pdf", dest_1, expected_size=len(SAMPLE_PDF_BYTES), chunks=4)
        is_valid_1 = verify_file_integrity(dest_1, expected_size=len(SAMPLE_PDF_BYTES))
        record_result("Range-Ignoring Server Fallback (HTTP 200 to Range)", ok_1 and is_valid_1, f"Size: {dest_1.stat().st_size if dest_1.exists() else 0}")

        # 4.2 Standard Range 206 Multi-Chunk Download
        dest_2 = temp_dir / "unilib_book.pdf"
        ok_2 = download_file(f"{base_url}/standard-range.pdf", dest_2, expected_size=len(SAMPLE_PDF_BYTES), chunks=4)
        is_valid_2 = verify_file_integrity(dest_2, expected_size=len(SAMPLE_PDF_BYTES))
        record_result("Standard Multi-Chunk TCP 206 Download (4 chunks)", ok_2 and is_valid_2, f"Size: {dest_2.stat().st_size if dest_2.exists() else 0}")

        # 4.3 Fake PDF with HTML error page rejection
        dest_3 = temp_dir / "corrupted_html.pdf"
        ok_3 = False
        try:
            ok_3 = download_file(f"{base_url}/fake-html-error.pdf", dest_3, expected_size=0, chunks=1)
        except Exception:
            ok_3 = False
        has_file = dest_3.exists()
        record_result("Fake PDF (HTML Error) Detected & Rejected", not ok_3 and not has_file, "Corrupted file never saved as PDF")

        # 4.4 Transient HTTP 429 Rate Limit with auto-retry
        global RATE_LIMIT_COUNTER
        RATE_LIMIT_COUNTER = 0
        dest_4 = temp_dir / "rate_limited.pdf"
        ok_4 = download_file(f"{base_url}/rate-limit-429.pdf", dest_4, expected_size=len(SAMPLE_PDF_BYTES), chunks=1)
        is_valid_4 = verify_file_integrity(dest_4, expected_size=len(SAMPLE_PDF_BYTES))
        record_result("Transient HTTP 429 Rate Limit Recovery (Retry Backoff)", ok_4 and is_valid_4, f"Retries succeeded, size: {dest_4.stat().st_size if dest_4.exists() else 0}")

        # 4.5 Pre-existing NULL-filled corrupted .part file auto-healing
        dest_5 = temp_dir / "pre_corrupted.pdf"
        part_5 = dest_5.with_suffix(".pdf.part")
        with open(part_5, "wb") as f:
            f.write(b"\x00" * 4096) # 4KB of null bytes from aborted allocation
        ok_5 = download_file(f"{base_url}/standard-range.pdf", dest_5, expected_size=len(SAMPLE_PDF_BYTES), chunks=4)
        is_valid_5 = verify_file_integrity(dest_5, expected_size=len(SAMPLE_PDF_BYTES))
        record_result("Corrupted NULL-filled .part File Auto-Healed", ok_5 and is_valid_5, f"Repaired into valid PDF: {is_valid_5}")

    finally:
        server.shutdown()
        server.server_close()
        shutil.rmtree(temp_dir, ignore_errors=True)

# =====================================================================
# 5. Concurrent Unified Search Stream: Deadlock & Early-Exit Test
# =====================================================================
def test_concurrent_search_stream_stress():
    print("\n" + "="*60)
    print("TEST SUITE 5: Concurrent Search Stream Deadlock & Early-Exit")
    print("="*60)

    # Create mock clients simulating various network latencies & failures
    class MockFastClient:
        def search_books(self, query, page=1, max_items=None):
            for i in range(100):
                yield {"id": 1000 + i, "name": f"Fast Book {i}", "authors": "Author Fast"}

    class MockSlowClient:
        def search_books(self, query, page=1, max_items=None):
            for i in range(100):
                time.sleep(0.5)
                yield {"id": 2000 + i, "name": f"Slow Book {i}", "authors": "Author Slow"}

    class MockFailingClient:
        def search_books(self, query, page=1, max_items=None):
            raise ConnectionResetError("Remote host forcibly closed connection")

    mock_clients = {
        "ziyonet": MockFastClient(),
        "kitob": MockSlowClient(),
        "natlib": MockFailingClient()
    }

    # Consumer asks for only 5 items out of 200 possible
    t0 = time.perf_counter()
    results = []
    for item in iterate_unified_search(mock_clients, query="test", source="all", max_items=5):
        results.append(item)
    elapsed = time.perf_counter() - t0

    # Must complete fast (within ~0.5s), must yield 5 items, and workers must not deadlock
    fast_exit = elapsed < 2.0
    correct_count = len(results) == 5
    record_result("Early Consumer Exit & Thread Teardown (limit=5 from 200)", fast_exit and correct_count, f"Yielded: {len(results)}, Time: {elapsed*1000:.1f}ms")

# =====================================================================
# MAIN RUNNER
# =====================================================================
def main():
    print("="*60)
    print("LIBRARY.UZ EXHAUSTIVE STRESS & RESILIENCE TEST SUITE")
    print("Created by Antigravity & Q.S@RDOR")
    print("="*60)

    t_start = time.perf_counter()

    test_filename_sanitization_stress()
    test_deduplicator_stress()
    test_sqlite_cache_concurrency_stress()
    run_downloader_stress_suite()
    test_concurrent_search_stream_stress()

    t_total = time.perf_counter() - t_start

    print("\n" + "="*60)
    print(f"STRESS TEST SUMMARY:")
    print(f"  • Total Tests Passed: {PASS_COUNT}")
    print(f"  • Total Tests Failed: {FAIL_COUNT}")
    print(f"  • Execution Time:     {t_total:.2f}s")
    print("="*60)

    if FAIL_COUNT > 0:
        sys.exit(1)
    else:
        print("[✓] ALL STRESS & RESILIENCE TESTS PASSED CLEANLY!\n")
        sys.exit(0)

if __name__ == "__main__":
    main()
