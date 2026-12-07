"""Command line helpers.

  python -m app.cli import <folder>     import Nifty research JSON files into the store
  python -m app.cli coverage            show what is stored
"""
import json
import sys

from .data.service import import_research_dir
from .data.store import get_store


def main(argv):
    if len(argv) >= 2 and argv[0] == "import":
        print(json.dumps(import_research_dir(argv[1]), indent=1))
    elif argv and argv[0] == "coverage":
        for r in get_store().coverage():
            print(f"{r['symbol']:28s} {r['res']:>3s}m {r['bars']:7d} bars  {r['first']} .. {r['last']}")
    else:
        print(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
