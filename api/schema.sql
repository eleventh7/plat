CREATE TABLE IF NOT EXISTS country (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS city (
    id INTEGER PRIMARY KEY, country_id INTEGER NOT NULL REFERENCES country(id),
    name TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS food (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL,
    city_id INTEGER NOT NULL REFERENCES city(id), image_url TEXT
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
