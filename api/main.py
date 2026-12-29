"""Small, local-first Korean food API for PLAT."""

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


# Editorial display defaults for the example foods: priority, minimum zoom, maximum pixels, emoji.
MAP_DEFAULTS = [
    (70, 18, 96, "🍲", 1, "감자수제비"),
    (55, 24, 80, "🍜", 2, "칼국수"),
    (85, 10, 112, "🥣", 3, "감자옹심이"),
    (40, 36, 72, "🍲", 4, "감자 된장찌개"),
    (60, 26, 88, "🥔", 5, "감자전"),
    (100, 1, 128, "🍚", 6, "비빔밥"),
    (90, 8, 120, "🍗", 7, "닭갈비"),
    (80, 6, 112, "🍲", 8, "김치찌개"),
]
MAP_COLUMNS = {
    "map_priority": "INTEGER NOT NULL DEFAULT 50 CHECK (map_priority BETWEEN 0 AND 100)",
    "map_min_zoom": "REAL NOT NULL DEFAULT 18 CHECK (map_min_zoom BETWEEN 1 AND 80)",
    "map_max_size": "INTEGER NOT NULL DEFAULT 96 CHECK (map_max_size BETWEEN 48 AND 128)",
    "map_icon": "TEXT NOT NULL DEFAULT '🍽️'",
}


def migrate_map_settings(connection):
    existing = {row["name"] for row in connection.execute("PRAGMA table_info(food)")}
    for index, (column, definition) in enumerate(MAP_COLUMNS.items()):
        if column not in existing:
            connection.execute(f"ALTER TABLE food ADD COLUMN {column} {definition}")
            connection.executemany(
                f"UPDATE food SET {column} = ? WHERE id = ? AND name = ?",
                [(row[index], row[-2], row[-1]) for row in MAP_DEFAULTS],
            )


# Roles are specific to each dish, including ingredients previously marked 사용 재료.
MAIN_INGREDIENTS = {
    "감자 된장찌개": {"감자", "된장"},
    "감자 뇨끼": {"감자", "밀가루"},
    "마르게리타 피자": {"밀가루", "토마토", "모차렐라"},
    "카르보나라": {"밀가루", "달걀", "관찰레", "페코리노"},
    "밀라노식 리소토": {"쌀", "사프란"},
}


def seed_italy(connection):
    connection.execute("INSERT OR IGNORE INTO country(name) VALUES ('이탈리아')")
    country = connection.execute("SELECT id FROM country WHERE name='이탈리아'").fetchone()[0]
    dishes = [
        ("베로나", 45.4384, 10.9916, "감자 뇨끼", "🥔", "파스타", "감자 밀가루 버터 세이지",
         "삶아 으깬 감자와 밀가루를 한입 크기로 빚어 삶고 세이지 버터에 버무립니다. 베로나에서는 카니발에 뇨끼를 즐겨요."),
        ("나폴리", 40.8518, 14.2681, "마르게리타 피자", "🍕", "피자", "밀가루 토마토 모차렐라 바질",
         "나폴리의 피자입니다. 얇게 편 반죽에 토마토와 모차렐라, 바질을 올려 뜨거운 화덕에서 구워요."),
        ("로마", 41.9028, 12.4964, "카르보나라", "🍝", "파스타", "밀가루 달걀 관찰레 페코리노 후추",
         "로마식 파스타입니다. 관찰레를 볶아 낸 기름에 달걀과 페코리노 치즈를 더하고 면의 잔열로 부드럽게 섞어요."),
        ("밀라노", 45.4642, 9.19, "밀라노식 리소토", "🍚", "리소토", "쌀 사프란 버터 육수",
         "쌀에 육수를 조금씩 부어 익히고 사프란으로 황금빛과 향을 더한 밀라노의 리소토입니다."),
    ]
    for image, (city, lat, lng, name, icon, category, ingredients, description) in enumerate(dishes, 9):
        if connection.execute("SELECT 1 FROM food WHERE name=?", (name,)).fetchone():
            continue
        city_id = connection.execute(
            "INSERT INTO city(country_id,name,lat,lng) VALUES (?,?,?,?)",
            (country, city, lat, lng),
        ).lastrowid
        food_id = connection.execute(
            """INSERT INTO food(name,description,city_id,image_url,map_icon,map_min_zoom,map_priority)
               VALUES (?,?,?,?,?,?,?)""",
            (name, description, city_id, f"/images/food-{image}.webp", icon,
             1 if icon == "🍕" else 10, 100 if icon == "🍕" else 75),
        ).lastrowid
        connection.execute("INSERT INTO food_category VALUES (?,?)", (food_id, category))
        for ingredient in ingredients.split():
            connection.execute("INSERT OR IGNORE INTO ingredient(name) VALUES (?)", (ingredient,))
            connection.execute(
                "INSERT INTO food_ingredient SELECT ?,id,? FROM ingredient WHERE name=?",
                (food_id, "주재료" if ingredient in MAIN_INGREDIENTS[name] else "부재료", ingredient),
            )


def seed_categories(connection):
    seed_italy(connection)
    for name, primary in MAIN_INGREDIENTS.items():
        connection.executemany(
            """UPDATE food_ingredient SET role='주재료' WHERE role='사용 재료'
               AND food_id IN (SELECT id FROM food WHERE name=?)
               AND ingredient_id IN (SELECT id FROM ingredient WHERE name=?)""",
            [(name, item) for item in primary],
        )
        connection.execute(
            """UPDATE food_ingredient SET role='부재료' WHERE role='사용 재료'
               AND food_id IN (SELECT id FROM food WHERE name=?)""", (name,),
        )
    connection.executemany(
        """INSERT OR IGNORE INTO food_category (food_id, category)
           SELECT id, ? FROM food WHERE name = ?""",
        [("수제비", "감자수제비"), ("면", "칼국수"), ("옹심이", "감자옹심이"),
         ("찌개", "감자 된장찌개"), ("전", "감자전"), ("밥", "비빔밥"),
         ("볶음", "닭갈비"), ("찌개", "김치찌개")],
    )


def bootstrap():
    with db() as connection:
        connection.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))
        connection.execute("BEGIN IMMEDIATE")
        migrate_map_settings(connection)
        if connection.execute("SELECT COUNT(*) FROM food").fetchone()[0]:
            connection.execute(
                "UPDATE food SET image_url = '/images/food-' || id || '.webp' "
                "WHERE id BETWEEN 1 AND 8 AND image_url IS NULL"
            )
            seed_categories(connection)
            return
        connection.execute("INSERT INTO country (id, name) VALUES (1, '대한민국')")
        connection.executemany(
            "INSERT INTO city (id, country_id, name, lat, lng) VALUES (?, 1, ?, ?, ?)",
            [
                (1, "서울", 37.5665, 126.9780),
                (2, "강릉", 37.7519, 128.8761),
                (3, "전주", 35.8242, 127.1480),
                (4, "춘천", 37.8813, 127.7298),
            ],
        )
        connection.executemany(
            "INSERT INTO ingredient (id, name) VALUES (?, ?)",
            [(1, "감자"), (2, "밀가루"), (3, "된장"), (4, "쌀"), (5, "닭고기"), (6, "배추김치")],
        )
        connection.executemany(
            "INSERT INTO food (id, name, description, city_id) VALUES (?, ?, ?, ?)",
            [
                (1, "감자수제비", "감자와 밀가루 반죽을 넣어 끓이는 수제비의 한 형태입니다.", 1),
                (2, "칼국수", "밀가루 반죽을 얇게 밀어 썬 면으로 끓이는 음식입니다.", 1),
                (3, "감자옹심이", "감자를 갈아 빚은 옹심이를 끓여 먹는 음식입니다.", 2),
                (4, "감자 된장찌개", "감자를 넣어 끓이는 된장찌개의 한 형태입니다.", 1),
                (5, "감자전", "감자를 갈거나 채 썰어 부쳐 먹는 음식입니다.", 2),
                (6, "비빔밥", "밥에 여러 재료를 곁들여 비벼 먹는 음식입니다.", 3),
                (7, "닭갈비", "닭고기와 채소를 함께 익혀 먹는 음식입니다.", 4),
                (8, "김치찌개", "김치를 넣어 끓이는 찌개입니다.", 1),
            ],
        )
        connection.executemany(
            "UPDATE food SET map_priority = ?, map_min_zoom = ?, map_max_size = ?, map_icon = ? WHERE id = ? AND name = ?",
            MAP_DEFAULTS,
        )
        connection.execute(
            "UPDATE food SET image_url = '/images/food-' || id || '.webp' "
            "WHERE id BETWEEN 1 AND 8"
        )
        connection.executemany(
            "INSERT INTO food_ingredient (food_id, ingredient_id, role) VALUES (?, ?, ?)",
            [
                (1, 1, "주재료"), (1, 2, "주재료"), (2, 2, "주재료"),
                (3, 1, "주재료"), (4, 1, "주재료"), (4, 3, "주재료"),
                (5, 1, "주재료"), (6, 4, "주재료"), (7, 5, "주재료"),
                (8, 6, "주재료"),
            ],
        )
        connection.executemany(
            "INSERT INTO food_relation (food_id, related_food_id, reason) VALUES (?, ?, ?)",
            [
                (1, 2, "반죽을 이용한 국물 음식"),
                (1, 3, "감자를 활용한 국물 음식"),
                (1, 4, "감자가 들어가는 국물 음식"),
                (1, 5, "감자를 활용한 음식"),
                (4, 8, "찌개 음식"),
            ],
        )
        seed_categories(connection)


bootstrap()


@app.get("/api/foods")
def foods(ingredient: str = Query(default="", max_length=80)):
    with db() as connection:
        records = connection.execute(
            """
            SELECT DISTINCT f.id, f.name, f.description, f.image_url,
                   f.map_priority, f.map_min_zoom, f.map_max_size, f.map_icon,
                   c.name AS city, c.lat, c.lng, co.name AS country
            FROM food f
            JOIN city c ON c.id = f.city_id
            JOIN country co ON co.id = c.country_id
            LEFT JOIN food_ingredient fi ON fi.food_id = f.id
            LEFT JOIN ingredient i ON i.id = fi.ingredient_id
            WHERE ?1 = '' OR instr(i.name, ?1) OR instr(f.name, ?1) OR instr(co.name, ?1) OR instr(c.name, ?1)
            ORDER BY f.id
            """,
            (ingredient.strip(),),
        ).fetchall()
    return [dict(record) for record in records]


@app.get("/api/foods/{food_id}")
def food_detail(food_id: int, ingredient: str = ""):
    with db() as connection:
        food = connection.execute("SELECT * FROM food WHERE id = ?", (food_id,)).fetchone()
        if food is None:
            raise HTTPException(status_code=404, detail="음식을 찾을 수 없습니다")
        ingredients = connection.execute(
            """SELECT i.name, fi.role FROM food_ingredient fi
               JOIN ingredient i ON i.id = fi.ingredient_id
               WHERE fi.food_id = ? ORDER BY fi.role, i.name""",
            (food_id,),
        ).fetchall()
        related = connection.execute(
            """SELECT f.id, f.name, r.reason, c.lat, c.lng
               FROM food_relation r
               JOIN food f ON f.id = CASE WHEN r.food_id = ? THEN r.related_food_id ELSE r.food_id END
               JOIN city c ON c.id = f.city_id
               WHERE r.food_id = ? OR r.related_food_id = ? ORDER BY f.id""",
            (food_id, food_id, food_id),
        ).fetchall()
        same_category = connection.execute(
            """SELECT f.id, f.name, c.lat, c.lng, GROUP_CONCAT(mine.category) AS categories
               FROM food_category mine JOIN food_category other
                 ON other.category = mine.category AND other.food_id != mine.food_id
               JOIN food f ON f.id = other.food_id JOIN city c ON c.id = f.city_id
               WHERE mine.food_id = ? GROUP BY f.id ORDER BY f.id""",
            (food_id,),
        ).fetchall()
        shared = connection.execute(
            """SELECT f.id, f.name, c.lat, c.lng, GROUP_CONCAT(i.name, ',') AS ingredients
               FROM (SELECT mine.ingredient_id, other.food_id
                     FROM food_ingredient mine
                     JOIN food_ingredient other
                       ON other.ingredient_id = mine.ingredient_id AND other.food_id != mine.food_id
                     WHERE mine.food_id = ?
                       AND ((mine.role='주재료' AND other.role='주재료')
                            OR mine.ingredient_id IN (SELECT id FROM ingredient WHERE name=?))
                     ORDER BY mine.ingredient_id) s
               JOIN ingredient i ON i.id = s.ingredient_id
               JOIN food f ON f.id = s.food_id
               JOIN city c ON c.id = f.city_id
               GROUP BY f.id ORDER BY COUNT(*) DESC, f.id""",
            (food_id, ingredient.strip()),
        ).fetchall()
    return {
        **dict(food),
        "ingredients": [dict(i) for i in ingredients],
        "related": [dict(r) for r in related],
        "same_category": [dict(row) for row in same_category],
        "shared": [{**dict(s), "ingredients": s["ingredients"].split(",")} for s in shared],
    }
