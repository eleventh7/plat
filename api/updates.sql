-- Append new migrations below, starting each with "-- version N".
-- version 2
CREATE INDEX IF NOT EXISTS by_country ON city(country_id);
