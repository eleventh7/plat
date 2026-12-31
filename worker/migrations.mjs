// SQLite strings and comments can contain semicolons. Split only at SQL boundaries.
export function parseUpdates(source) {
  const migrations = [];
  let statement = '';
  const tokens = /--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*"|`(?:``|[^`])*`|\[[^\]]*\]|;|[^'"`[;\/-]+|[\/-]/gy;
  const sql = source.replace(/\r\n?/g, '\n');
  while (tokens.lastIndex < sql.length) {
    const token = tokens.exec(sql);
    if (!token) throw new Error('Invalid SQL quotation');
    const [text] = token;
    if (text.startsWith('--')) {
      const header = /^-- version ([1-9]\d*)[ \t]*$/.exec(text);
      if (header && (token.index === 0 || sql[token.index - 1] === '\n')) {
        const version = Number(header[1]);
        if (statement.trim() || version !== migrations.length + 2) {
          throw new Error('Missing semicolon or unexpected version ' + version);
        }
        migrations.push({ version, statements: [] });
      } else if (/^--\s*version\b/i.test(text)) throw new Error('Invalid version header');
      statement += ' ';
    } else if (text.startsWith('/*')) {
      statement += ' ';
    } else if (text === ';') {
      const query = statement.trim();
      if (!migrations.length || !query || /^(BEGIN|COMMIT|ROLLBACK|END|SAVEPOINT|RELEASE|CREATE\s+(TEMP\s+)?TRIGGER)\b/i.test(query)) {
        throw new Error('Expected a single SQL statement inside a version');
      }
      migrations.at(-1).statements.push(query);
      statement = '';
    } else statement += text;
  }
  if (statement.trim() || !migrations.length || migrations.some(m => !m.statements.length)) {
    throw new Error('Incomplete migration');
  }
  return migrations;
}

export async function migrate(db, source) {
  // Recipes make this file large. Skip reading all of it when the last version is already in place.
  const last = Number([...source.matchAll(/^-- version ([1-9]\d*)[ \t]*\r?$/gm)].at(-1)?.[1]);
  const { results } = await db.prepare('SELECT version FROM catalog_version').all();
  const applied = new Set(results.map(row => row.version));
  let complete = last > 0;
  for (let version = 1; version <= last; version++) complete &&= applied.has(version);
  if (complete) return last;
  const migrations = parseUpdates(source);
  for (const { version, statements } of migrations) {
    if (applied.has(version)) continue;
    try {
      // Claim the unique version in the same atomic D1 batch as its changes.
      await db.batch([
        db.prepare('INSERT INTO catalog_version(version) VALUES (?)').bind(version),
        ...statements.map(sql => db.prepare(sql)),
      ]);
    } catch (error) {
      const wonElsewhere = await db.prepare('SELECT 1 FROM catalog_version WHERE version=?').bind(version).first();
      if (!wonElsewhere) throw new Error('D1 migration failed at version ' + version, { cause: error });
    }
  }
  return migrations.at(-1).version;
}
