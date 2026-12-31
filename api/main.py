"""Small, local-first Korean food API for PLAT."""

import re
import sqlite3
from contextlib import contextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query

DB_PATH = Path(__file__).with_name("foods.sqlite3")
SCHEMA_PATH = Path(__file__).with_name("schema.sql")

app = FastAPI(title="PLAT 세계 음식 API")


@contextmanager
def db():
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    try:
        yield connection
        connection.commit()
    finally:
        connection.close()


def run_sql(connection, script):
    # executescript would commit the migration transaction prematurely.
    statement = ""
    for char in script:
        statement += char
        if char == ";" and sqlite3.complete_statement(statement):
            connection.execute(statement)
            statement = ""
    if statement.strip():
        connection.execute(statement)


def bootstrap():
    with db() as connection:
        connection.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))
        connection.execute("BEGIN IMMEDIATE")
        if not connection.execute("SELECT 1 FROM catalog_version").fetchone():
            if connection.execute("SELECT 1 FROM food LIMIT 1").fetchone():
                from .legacy import migrate_map_settings, seed_categories
                migrate_map_settings(connection)
                connection.execute(
                    "UPDATE food SET image_url = '/images/food-' || id || '.webp' "
                    "WHERE id BETWEEN 1 AND 8 AND image_url IS NULL"
                )
                seed_categories(connection)
            else:
                run_sql(connection, SCHEMA_PATH.with_name("seed.sql").read_text(encoding="utf-8"))
            connection.execute("INSERT INTO catalog_version VALUES (1)")
        updates = SCHEMA_PATH.with_name("updates.sql").read_text(encoding="utf-8")
        parts = re.split(r"^-- version ([0-9]+)\s*$", updates, flags=re.MULTILINE)
        for expected, (version, script) in enumerate(zip(parts[1::2], parts[2::2]), 2):
            if int(version) != expected or not script.strip():
                raise ValueError(f"Invalid catalog version {version}, expected {expected}")
            if not connection.execute("SELECT 1 FROM catalog_version WHERE version=?", (version,)).fetchone():
                run_sql(connection, script)
                connection.execute("INSERT INTO catalog_version VALUES (?)", (version,))


QUERIES = {p.stem: p.read_text(encoding="utf-8") for p in SCHEMA_PATH.with_name("queries").glob("*.sql")}


bootstrap()


@app.get("/api/foods")
def foods(ingredient: str = Query(default="", max_length=80)):
    with db() as connection:
        records = connection.execute(
            QUERIES["foods"],
            (ingredient.strip(),),
        ).fetchall()
    return [dict(record) for record in records]


@app.get("/api/foods/{food_id}")
def food_detail(food_id: int, ingredient: str = ""):
    with db() as connection:
        food = connection.execute("SELECT * FROM food WHERE id = ?", (food_id,)).fetchone()
        if food is None:
            raise HTTPException(status_code=404, detail="음식을 찾을 수 없습니다")
        recipe = connection.execute(QUERIES["recipe"], (food_id,)).fetchall()
        english = connection.execute(QUERIES["translation"], ("en", food_id)).fetchall()
        french = connection.execute(QUERIES["translation"], ("fr", food_id)).fetchall()
        step_images = connection.execute(QUERIES["step_images"], (food_id,)).fetchall()
        ingredients = connection.execute(
            QUERIES["ingredients"],
            (food_id,),
        ).fetchall()
        related = connection.execute(
            QUERIES["related"],
            (food_id, food_id, food_id),
        ).fetchall()
        same_category = connection.execute(
            QUERIES["category"],
            (food_id,),
        ).fetchall()
        shared = connection.execute(
            QUERIES["shared"],
            (food_id, ingredient.strip()),
        ).fetchall()
    return {
        **dict(food),
        "recipe": [dict(step) for step in recipe],
        "english": [dict(step) for step in english],
        "french": [dict(step) for step in french],
        "step_images": [dict(image) for image in step_images],
        "ingredients": [dict(i) for i in ingredients],
        "related": [dict(r) for r in related],
        "same_category": [dict(row) for row in same_category],
        "shared": [{**dict(s), "ingredients": s["ingredients"].split(",")} for s in shared],
    }


@app.get("/api/ranking")
def ranking():
    with db() as connection:
        return dict(connection.execute(QUERIES["ranking"]).fetchone())
