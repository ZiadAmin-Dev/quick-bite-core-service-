import knex from 'knex';
import { describe, expect, it } from 'vitest';
import {
  applyCursorPagination,
  applyFilters,
  buildFilterParams,
  buildPaginationResult,
  decodeCursor,
} from '../src/lib/http/pagination/cursor-pagination';

const db = knex({ client: 'pg' });

describe('cursor pagination (blueprint §12.2)', () => {
  it('decodes valid opaque cursors and rejects malformed ones', () => {
    const raw = Buffer.from(JSON.stringify({ id: 'u1', value: '2026-12-29T10:00:00Z' })).toString(
      'base64',
    );
    expect(decodeCursor(raw)).toEqual({ id: 'u1', value: '2026-12-29T10:00:00Z' });
    expect(decodeCursor('')).toBeUndefined();
    expect(() => decodeCursor('not-base64-json')).toThrow(/Invalid pagination cursor/);
    expect(() => decodeCursor(Buffer.from('{"id":1}').toString('base64'))).toThrow(
      /Invalid pagination cursor/,
    );
  });

  it('composes deterministic keyset SQL with limit + 1', () => {
    const query = applyCursorPagination(
      db('catalog.products').select('*'),
      {
        cursor: { id: 'row-5', value: '2026-12-29T10:00:00Z' },
        limit: 20,
        sortBy: 'createdAt',
        sortOrder: 'desc',
      },
      ['createdAt', 'nameEn'],
    );
    const sql = query.toSQL();
    expect(sql.sql).toContain('where ("created_at" < ? or ("created_at" = ? and "id" < ?))');
    expect(sql.sql).toContain('order by "created_at" desc, "id" desc');
    expect(sql.sql).toContain('limit ?');
    expect(sql.bindings).toEqual(['2026-12-29T10:00:00Z', '2026-12-29T10:00:00Z', 'row-5', 21]);
  });

  it('rejects sortBy outside the allowed whitelist', () => {
    expect(() =>
      applyCursorPagination(
        db('catalog.products').select('*'),
        { limit: 20, sortBy: 'password_hash', sortOrder: 'desc' },
        ['createdAt'],
      ),
    ).toThrow(/Invalid sort field/);
  });

  it('builds nextCursor only when limit + 1 rows were fetched', () => {
    const rows = [
      { id: 'a', createdAt: '2026-12-29T12:00:00Z' },
      { id: 'b', createdAt: '2026-12-29T11:00:00Z' },
    ];
    const page = buildPaginationResult(rows, 2, 'createdAt');
    expect(page.data).toHaveLength(2);
    expect(page.meta.hasMore).toBe(false);
    expect(page.meta.nextCursor).toBeNull();

    const more = buildPaginationResult(
      [...rows, { id: 'c', createdAt: '2026-12-29T10:00:00Z' }],
      2,
      'createdAt',
    );
    expect(more.data).toHaveLength(2);
    expect(more.meta.hasMore).toBe(true);
    expect(decodeCursor(more.meta.nextCursor!)).toEqual({
      id: 'b',
      value: '2026-12-29T11:00:00Z',
    });
  });
});

describe('filters', () => {
  it('escapes like wildcards and composes parameterized SQL', () => {
    const sql = applyFilters(db('catalog.products').select('*'), [
      { field: 'nameEn', operator: 'like', value: '50%' },
      { field: 'basePriceMinor', operator: 'gte', value: 1000 },
    ]).toSQL();
    expect(sql.sql).toContain('"name_en" like ?');
    expect(sql.sql).toContain('"base_price_minor" >= ?');
    expect(sql.bindings).toEqual(['%50\\%%', 1000]);
  });

  it('forces empty result for empty in-list', () => {
    const sql = applyFilters(db('catalog.products').select('*'), [
      { field: 'id', operator: 'in', value: [] },
    ]).toSQL();
    expect(sql.sql).toContain('1 = 0');
  });

  it('whitelists filter fields from DTO to params', () => {
    expect(
      buildFilterParams(
        { nameEn: { like: 'pizza' }, secret: { eq: 'x' } },
        ['nameEn'],
      ),
    ).toEqual([{ field: 'nameEn', operator: 'like', value: 'pizza' }]);
  });
});
