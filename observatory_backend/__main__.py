"""Entry point for `python -m observatory_backend`."""
from __future__ import annotations

import sys

from observatory_backend.daemon import main

if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
