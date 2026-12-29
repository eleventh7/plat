"""Upgrade pre-SQL PLAT installations without replacing local records."""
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


