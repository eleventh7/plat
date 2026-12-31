import { migrate } from './migrations.mjs';
import { DurableObject } from 'cloudflare:workers';
import schema from '../api/schema.sql';
import updates from '../api/updates.sql';
import seed from '../api/seed.sql';
import ranking from '../api/queries/ranking.sql';
import foods from '../api/queries/foods.sql';
import translation from '../api/queries/translation.sql';
import recipe from '../api/queries/recipe.sql';
import stepImages from '../api/queries/step_images.sql';
import ingredients from '../api/queries/ingredients.sql';
import related from '../api/queries/related.sql';
import category from '../api/queries/category.sql';
import shared from '../api/queries/shared.sql';

export class FoodCatalog extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.storage.transactionSync(() => {
      this.sql.exec(schema);
      if (!this.sql.exec('SELECT 1 FROM catalog_version LIMIT 1').toArray().length) {
        this.sql.exec(seed);
        this.sql.exec('INSERT INTO catalog_version VALUES (1)');
      }
      const parts = updates.split(/^-- version ([0-9]+)\s*$/m);
      for (let i = 1; i < parts.length; i += 2) {
        const version = Number(parts[i]);
        if (version > 7) break; // Frozen legacy snapshot, including category_group.
        if (this.sql.exec('SELECT 1 FROM catalog_version WHERE version=?', version).toArray().length) continue;
        this.sql.exec(parts[i + 1]);
        this.sql.exec('INSERT INTO catalog_version VALUES (?)', version);
      }
    });
  }

  // Internal RPC only. Copy the live records, including priorities and recipes.
  async snapshot() {
    const tables = ['country', 'city', 'ingredient', 'food', 'food_ingredient',
      'category_group', 'food_category', 'food_relation', 'recipe', 'recipe_step', 'ranking_settings', 'catalog_version'];
    const definitions = this.sql.exec(
      "SELECT name, tbl_name, sql FROM sqlite_master WHERE type IN ('table','index') AND sql IS NOT NULL ORDER BY type DESC"
    ).toArray().filter(row => tables.includes(row.tbl_name));
    return {
      definitions: definitions.map(row => row.sql),
      data: tables.map(table => [table, this.sql.exec('SELECT * FROM ' + table).toArray()]),
    };
  }

  async rankingSettings() {
    return this.sql.exec(ranking).one();
  }

  async lookup(id, term) {
    const rows = (query, ...args) => this.sql.exec(query, ...args).toArray();
    if (id === null) return rows(foods, term);
    const [food] = rows('SELECT * FROM food WHERE id = ?', id);
    if (!food) return null;
    return {
      ...food,
      recipe: rows(recipe, id),
      ingredients: rows(ingredients, id),
      related: rows(related, id, id, id),
      same_category: rows(category, id),
      shared: rows(shared, id, term).map(row => ({
        ...row, ingredients: row.ingredients.split(','),
      })),
    };
  }
}

// Only the initial cutover reads the Durable Object. D1 edits survive restarts.
const marker = 'plat_d1_import';
const imported = db => db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").bind(marker).first();
let ready = false;

async function initialize(env) {
  const db = env.DB;
  if (ready || await imported(db)) {
    ready = true;
    return;
  }
  const snapshot = await env.CATALOG.getByName('plat').snapshot();
  const statements = [db.prepare('CREATE TABLE plat_d1_import (imported_at TEXT DEFAULT CURRENT_TIMESTAMP)')];
  for (const sql of snapshot.definitions) statements.push(db.prepare(sql));
  for (const [table, records] of snapshot.data) {
    if (!records.length) continue;
    const columns = Object.keys(records[0]);
    const params = columns.map(() => '?').join(',');
    const insert = db.prepare(`INSERT INTO ${table} (${columns.join(',')}) VALUES (${params})`);
    for (const row of records) statements.push(insert.bind(...columns.map(key => row[key])));
  }
  statements.push(db.prepare('INSERT INTO plat_d1_import DEFAULT VALUES'));
  // D1 batches are atomic. A concurrent first request may win the import race.
  try {
    await db.batch(statements);
  } catch (error) {
    if (!await imported(db)) throw error;
  }
  ready = true;
}

let catalogVersion;
let retryAfter = 0;

async function checkCatalog(env, hostname) {
  // Preview builds can share production bindings. Never initialize or migrate there.
  if (![env.PRODUCTION_HOST, 'localhost', '127.0.0.1', '[::1]'].includes(hostname)) return 'preview';
  if (catalogVersion) return String(catalogVersion);
  if (Date.now() < retryAfter) return 'failed';
  await initialize(env);
  try {
    catalogVersion = await migrate(env.DB, updates);
    return String(catalogVersion);
  } catch (error) {
    console.error('D1 migration rolled back', error);
    retryAfter = Date.now() + 60000;
    return 'failed';
  }
}

// Tables added by later catalog versions are only read once that version is applied.
async function lookup(db, id, term, version) {
  const translated = version >= 14;
  const illustrated = version >= 24;
  if (id === null) return (await db.prepare(foods).bind(term).all()).results;
  const [row, items, relations, categories, common, steps, ...extra] = await db.batch([
    db.prepare('SELECT * FROM food WHERE id=?').bind(id),
    db.prepare(ingredients).bind(id),
    db.prepare(related).bind(id, id, id),
    db.prepare(category).bind(id),
    db.prepare(shared).bind(id, term),
    db.prepare(recipe).bind(id),
    ...(translated ? [db.prepare(translation).bind('en', id), db.prepare(translation).bind('fr', id)] : []),
    ...(illustrated ? [db.prepare(stepImages).bind(id)] : []),
  ]);
  if (!row.results.length) return null;
  const images = illustrated ? extra.pop() : undefined;
  const [en, fr] = extra;
  return {
    ...row.results[0], recipe: steps.results, english: en?.results ?? [], french: fr?.results ?? [], step_images: images?.results ?? [], ingredients: items.results, related: relations.results,
    same_category: categories.results,
    shared: common.results.map(item => ({ ...item, ingredients: item.ingredients.split(',') })),
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
    const settings = url.pathname === '/api/ranking';
    const match = url.pathname.match(/^\/api\/foods(?:\/(\d+))?$/);
    const missing = () => Response.json({ detail: '찾을 수 없습니다' }, { status: 404 });
    if (!settings && !match) return missing();
    const id = match?.[1] ? Number(match[1]) : null;
    if (id !== null && !Number.isSafeInteger(id)) return missing();
    const term = (url.searchParams.get('ingredient') ?? '').trim();
    if (term.length > 80) return Response.json({ detail: '검색어는 80자 이내로 입력하세요.' }, { status: 422 });
    let result, version;
    try {
      version = await checkCatalog(env, url.hostname);
    } catch (error) {
      console.error('D1 import failed', error);
      const old = env.CATALOG.getByName('plat');
      result = settings ? await old.rankingSettings() : await old.lookup(id, term);
      return result === null ? missing() : Response.json(result, { headers: { 'X-Plat-Storage': 'legacy' } });
    }
    result = settings ? await env.DB.prepare(ranking).first() : await lookup(env.DB, id, term, Number(version));
    return result === null ? missing() : Response.json(result, {
      headers: { 'X-Plat-Storage': 'd1', 'X-Plat-Catalog-Version': version, 'Cache-Control': 'no-store' },
    });
  },
};
