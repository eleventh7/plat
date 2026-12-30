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

-- version 4
-- Japanese, Chinese and Vietnamese dishes. Rows refer to names, not ids, so this also runs on D1.
INSERT INTO country (name) VALUES ('일본'), ('중국'), ('베트남');

INSERT INTO city (country_id, name, lat, lng)
SELECT co.id, v.column2, v.column3, v.column4 FROM (VALUES
  ('일본', '도쿄', 35.6895, 139.6917),
  ('일본', '오사카', 34.6937, 135.5023),
  ('일본', '후쿠오카', 33.5904, 130.4017),
  ('일본', '마이즈루', 35.4748, 135.3859),
  ('중국', '청두', 30.5728, 104.0668),
  ('중국', '베이징', 39.9042, 116.4074),
  ('중국', '란저우', 36.0611, 103.8343),
  ('중국', '양저우', 32.3942, 119.4129),
  ('베트남', '하노이', 21.0285, 105.8542),
  ('베트남', '호찌민', 10.7769, 106.7009),
  ('베트남', '다낭', 16.0544, 108.2022)
) v JOIN country co ON co.name = v.column1;

INSERT INTO ingredient (name) VALUES
  ('생선'), ('식초'), ('와사비'), ('양배추'), ('돼지고기'), ('파'), ('소고기'), ('양파'), ('간장'), ('두부'), ('두반장'), ('화자오'), ('오리고기'), ('고수'), ('새우'), ('라임'), ('느억맘'), ('오이'), ('숙주');

INSERT INTO food (id, name, description, city_id, image_url, map_priority, map_min_zoom, map_max_size, map_icon)
SELECT v.column1, v.column2, v.column3, c.id, 
  -- No freely licensed photo yet for the others; the map shows their icon.
  CASE WHEN v.column1 IN (13, 14, 15, 16, 17, 18, 24) THEN '/images/food-' || v.column1 || '.webp' END, v.column6, v.column7, 96, v.column8 FROM (VALUES
  (13, '초밥', '식초로 간한 밥에 생선이나 해산물을 올려 먹습니다. 도쿄에서는 손으로 쥐어 만드는 니기리즈시가 발달했어요.', '일본', '도쿄', 100, 1, '🍣'),
  (14, '오코노미야키', '밀가루 반죽에 양배추와 달걀 등을 섞어 철판에 부칩니다. 소스와 마요네즈를 뿌려 먹는 오사카의 대표 음식이에요.', '일본', '오사카', 75, 10, '🥞'),
  (15, '돈코츠 라멘', '돼지 뼈를 오래 끓인 뽀얀 국물에 밀가루 면을 말아 먹습니다. 후쿠오카의 하카타 라멘이 유명해요.', '일본', '후쿠오카', 75, 10, '🍜'),
  (16, '니쿠자가', '고기와 감자, 양파를 간장 양념에 조린 가정식입니다. 항구 도시 마이즈루가 발상지 중 하나로 알려져 있어요.', '일본', '마이즈루', 70, 10, '🍲'),
  (17, '마파두부', '두부와 다진 고기를 두반장과 화자오로 얼얼하게 볶아 끓입니다. 청두에서 시작된 쓰촨 음식이에요.', '중국', '청두', 90, 10, '🌶️'),
  (18, '베이징덕', '오리를 껍질이 바삭해지도록 통째로 굽습니다. 얇게 썰어 밀전병에 파, 소스와 함께 싸 먹어요.', '중국', '베이징', 100, 1, '🦆'),
  (19, '란저우 라몐', '손으로 길게 늘여 뽑은 면을 맑은 소고기 국물에 말아 먹는 란저우의 국수입니다.', '중국', '란저우', 75, 10, '🍜'),
  (20, '양저우 볶음밥', '밥에 달걀과 새우, 햄, 채소를 넣고 고슬고슬하게 볶습니다. 양저우의 이름이 붙은 볶음밥이에요.', '중국', '양저우', 75, 10, '🍚'),
  (21, '퍼', '소고기 국물에 납작한 쌀국수를 말고 고수와 라임을 곁들입니다. 하노이를 비롯한 베트남 북부에서 발달했어요.', '베트남', '하노이', 100, 1, '🍜'),
  (22, '분짜', '숯불에 구운 돼지고기를 새콤달콤한 소스에 담그고 쌀국수, 채소와 함께 먹는 하노이 음식입니다.', '베트남', '하노이', 75, 10, '🥢'),
  (23, '반미', '바삭한 바게트에 고기와 절인 채소, 고수를 넣은 샌드위치입니다. 호찌민의 길거리에서 쉽게 만날 수 있어요.', '베트남', '호찌민', 75, 10, '🥖'),
  (24, '반쎄오', '쌀가루 반죽을 얇게 부쳐 새우와 돼지고기, 숙주를 넣고 반으로 접습니다. 채소에 싸서 소스에 찍어 먹어요.', '베트남', '다낭', 75, 10, '🥞')
) v JOIN country co ON co.name = v.column4 JOIN city c ON c.name = v.column5 AND c.country_id = co.id;

INSERT INTO food_ingredient (food_id, ingredient_id, role)
SELECT v.column1, i.id, v.column3 FROM (VALUES
  (13, '쌀', '주재료'), (13, '생선', '주재료'), (13, '식초', '부재료'), (13, '와사비', '부재료'),
  (14, '밀가루', '주재료'), (14, '양배추', '주재료'), (14, '달걀', '주재료'), (14, '돼지고기', '부재료'),
  (15, '밀가루', '주재료'), (15, '돼지고기', '주재료'), (15, '파', '부재료'),
  (16, '감자', '주재료'), (16, '소고기', '주재료'), (16, '양파', '부재료'), (16, '간장', '부재료'),
  (17, '두부', '주재료'), (17, '소고기', '주재료'), (17, '두반장', '부재료'), (17, '화자오', '부재료'),
  (18, '오리고기', '주재료'), (18, '밀가루', '부재료'), (18, '파', '부재료'),
  (19, '밀가루', '주재료'), (19, '소고기', '주재료'), (19, '고수', '부재료'),
  (20, '쌀', '주재료'), (20, '달걀', '주재료'), (20, '새우', '부재료'), (20, '파', '부재료'),
  (21, '쌀', '주재료'), (21, '소고기', '주재료'), (21, '고수', '부재료'), (21, '라임', '부재료'),
  (22, '쌀', '주재료'), (22, '돼지고기', '주재료'), (22, '느억맘', '부재료'), (22, '라임', '부재료'),
  (23, '밀가루', '주재료'), (23, '돼지고기', '주재료'), (23, '고수', '부재료'), (23, '오이', '부재료'),
  (24, '쌀', '주재료'), (24, '새우', '주재료'), (24, '돼지고기', '주재료'), (24, '숙주', '부재료'), (24, '느억맘', '부재료')
) v JOIN ingredient i ON i.name = v.column2;

INSERT INTO food_category (food_id, category) VALUES
  (13, '밥'),
  (14, '전'),
  (15, '면'),
  (16, '조림'),
  (17, '볶음'),
  (18, '구이'),
  (19, '면'),
  (20, '밥'),
  (21, '면'),
  (22, '면'),
  (23, '샌드위치'),
  (24, '전');

-- version 5
UPDATE food SET image_url = '/images/food-' || id || '.webp'
WHERE image_url IS NULL AND (id, name) IN (
  (19, '란저우 라몐'), (20, '양저우 볶음밥'), (21, '퍼'), (22, '분짜'), (23, '반미')
);

-- version 6
CREATE TABLE category_group (
  category TEXT PRIMARY KEY NOT NULL,
  family TEXT NOT NULL
);
INSERT INTO category_group(category, family) VALUES
  ('피자', '피자류'), ('샌드위치', '빵류'), ('식빵', '빵류'),
  ('바게트', '빵류'), ('베이글', '빵류'), ('페이스트리', '빵류'), ('단과자빵', '빵류');
UPDATE food_ingredient SET role='반죽 재료'
WHERE ingredient_id=(SELECT id FROM ingredient WHERE name='밀가루')
  AND food_id IN (SELECT fc.food_id FROM food_category fc JOIN category_group g
                  ON fc.category=g.category WHERE g.family IN ('피자류','빵류'));
