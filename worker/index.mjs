import { DurableObject } from 'cloudflare:workers';
import schema from '../api/schema.sql';
import updates from '../api/updates.sql';
import seed from '../api/seed.sql';
import ranking from '../api/queries/ranking.sql';
import foods from '../api/queries/foods.sql';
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
        if (this.sql.exec('SELECT 1 FROM catalog_version WHERE version=?', version).toArray().length) continue;
        this.sql.exec(parts[i + 1]);
        this.sql.exec('INSERT INTO catalog_version VALUES (?)', version);
      }
    });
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
      ingredients: rows(ingredients, id),
      related: rows(related, id, id, id),
      same_category: rows(category, id),
      shared: rows(shared, id, term).map(row => ({
        ...row, ingredients: row.ingredients.split(','),
      })),
    };
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
    if (url.pathname === '/api/ranking') {
      return Response.json(await env.CATALOG.getByName('plat').rankingSettings(), {
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    const match = url.pathname.match(/^\/api\/foods(?:\/(\d+))?$/);
    const missing = () => Response.json({ detail: '찾을 수 없습니다' }, { status: 404 });
    if (!match) return missing();
    const id = match[1] ? Number(match[1]) : null;
    if (id !== null && !Number.isSafeInteger(id)) return missing();
    const term = (url.searchParams.get('ingredient') ?? '').trim();
    if (term.length > 80) return Response.json({ detail: '검색어는 80자 이내로 입력하세요.' }, { status: 422 });
    const result = await env.CATALOG.getByName('plat').lookup(id, term);
    return result === null ? missing() : Response.json(result, { headers: { 'X-Plat-Storage': 'sqlite' } });
  },
};
