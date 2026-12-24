"""Run the PLAT API and prebuilt web client on one local server."""

from pathlib import Path

from fastapi.staticfiles import StaticFiles

from .main import app

web_dist = Path(__file__).resolve().parents[1] / "web" / "dist"
app.mount("/", StaticFiles(directory=web_dist, html=True), name="web")
