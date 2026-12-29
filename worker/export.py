"""Export only the bundled examples, never the local user's SQLite data."""
import json
import shutil
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

here = Path(__file__).resolve().parent
with TemporaryDirectory() as tmp:
    for filename in ("main.py", "schema.sql"):
        shutil.copy(here.parent / "api" / filename, tmp)
    sys.path.insert(0, tmp)
    from main import foods, food_detail

    rows = foods("")
    catalog = {"foods": rows, "details": {r["id"]: food_detail(r["id"]) for r in rows}}
    (here / "catalog.json").write_text(
        json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
