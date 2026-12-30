#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
UniLibrary Downloader & Academic Intelligence CLI (Compatibility Forwarder)
=============================================================================
Created by Antigravity & Q.S@RDOR

This module maintains backward compatibility for existing scripts and aliases.
All functionality has evolved into the multi-source 'library.uz' engine (library.py).
"""

import sys
from pathlib import Path

# Ensure directory containing library.py is in sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent))

try:
    import library
except ImportError:
    from . import library

if __name__ == "__main__":
    library.main()
