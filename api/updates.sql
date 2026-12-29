-- Append new migrations below, starting each with "-- version N".
-- version 2
CREATE INDEX IF NOT EXISTS by_country ON city(country_id);

-- version 3
CREATE TABLE ranking_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    direct_points REAL NOT NULL CHECK (direct_points >= 0),
    ingredient_points REAL NOT NULL CHECK (ingredient_points >= 0),
    decay REAL NOT NULL CHECK (decay BETWEEN 0 AND 1)
) STRICT;
INSERT INTO ranking_settings (id, direct_points, ingredient_points, decay)
VALUES (1, 22, 16, 0.75);
