CREATE TABLE IF NOT EXISTS country (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS city (
    id INTEGER PRIMARY KEY, country_id INTEGER NOT NULL REFERENCES country(id),
    name TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS food (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL,
    city_id INTEGER NOT NULL REFERENCES city(id), image_url TEXT,
    map_priority INTEGER NOT NULL DEFAULT 50 CHECK (map_priority BETWEEN 0 AND 100),
    map_min_zoom REAL NOT NULL DEFAULT 18 CHECK (map_min_zoom BETWEEN 1 AND 80),
    map_max_size INTEGER NOT NULL DEFAULT 96 CHECK (map_max_size BETWEEN 48 AND 128),
    map_icon TEXT NOT NULL DEFAULT '🍽️'
);
CREATE TABLE IF NOT EXISTS ingredient (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS food_ingredient (
    food_id INTEGER NOT NULL REFERENCES food(id), ingredient_id INTEGER NOT NULL REFERENCES ingredient(id),
    role TEXT NOT NULL, PRIMARY KEY (food_id, ingredient_id)
);
CREATE TABLE IF NOT EXISTS food_relation (
    food_id INTEGER NOT NULL REFERENCES food(id), related_food_id INTEGER NOT NULL REFERENCES food(id),
    reason TEXT NOT NULL, PRIMARY KEY (food_id, related_food_id),
    CHECK (food_id < related_food_id)
);
CREATE TABLE IF NOT EXISTS recipe (
    id INTEGER PRIMARY KEY, food_id INTEGER NOT NULL REFERENCES food(id),
    title TEXT NOT NULL, source_url TEXT
);
CREATE TABLE IF NOT EXISTS recipe_step (
    recipe_id INTEGER NOT NULL REFERENCES recipe(id), step_no INTEGER NOT NULL,
    instruction TEXT NOT NULL, PRIMARY KEY (recipe_id, step_no)
);
CREATE TABLE IF NOT EXISTS food_category (
    food_id INTEGER NOT NULL REFERENCES food(id), category TEXT NOT NULL,
    PRIMARY KEY (food_id, category)
);
CREATE TABLE IF NOT EXISTS catalog_version (version INTEGER PRIMARY KEY);
CREATE INDEX IF NOT EXISTS by_ingredient ON food_ingredient(ingredient_id, food_id, role);
CREATE INDEX IF NOT EXISTS by_category ON food_category(category, food_id);
CREATE INDEX IF NOT EXISTS by_related ON food_relation(related_food_id, food_id);
CREATE INDEX IF NOT EXISTS by_city ON food(city_id);
