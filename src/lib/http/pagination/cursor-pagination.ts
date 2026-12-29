import type { Knex } from 'knex';
import { ValidationError } from '../../error/errors';
import { camelToSnake } from '../../utils/case';

/** Decoded form of the opaque `nextCursor` string: last row's sort value + unique id tie-breaker. */
export interface DecodedCursor {
  id: string | number;
  value: string | number;
}

export interface PaginationParams {
  cursor?: DecodedCursor;
  limit: number;
  sortBy: string;
  sortOrder: 'asc' | 'desc';
}

export interface PaginationMeta {
  nextCursor: string | null;
  hasMore: boolean;
  count: number;
}

export type FilterValue = string | number | boolean | Date | Array<string | number | boolean | Date>;

export interface FilterParams {
  field: string;
  operator: 'eq' | 'gt' | 'lt' | 'gte' | 'lte' | 'in' | 'nin' | 'like' | 'nlike' | 'between' | 'nbetween';
  value: FilterValue;
}

/** Throws ValidationError (400) on malformed cursors so bad input never reaches SQL. */
export function decodeCursor(raw: unknown): DecodedCursor | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const badCursor = () =>
    new ValidationError('Invalid pagination cursor', [{ field: 'cursor', message: 'Invalid pagination cursor' }]);
  if (typeof raw !== 'string') throw badCursor();

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(raw, 'base64').toString('utf8'));
  } catch {
    throw badCursor();
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw badCursor();
  const { id, value } = parsed as Record<string, unknown>;
  if (typeof id !== 'string' && typeof id !== 'number') throw badCursor();
  if (typeof value !== 'string' && typeof value !== 'number') throw badCursor();
  return { id, value };
}

/** Keyset pagination on (sortColumn, id) with the same direction for both (blueprint §12.2). */
export function applyCursorPagination(
  query: Knex.QueryBuilder,
  params: PaginationParams,
  allowedSortFields: readonly string[] = [],
): Knex.QueryBuilder {
  if (allowedSortFields.length > 0 && !allowedSortFields.includes(params.sortBy)) {
    throw new ValidationError('Invalid sort field', [{ field: 'sortBy', message: 'Field not allowed' }]);
  }
  const dbColumn = camelToSnake(params.sortBy);
  const op = params.sortOrder === 'asc' ? '>' : '<';

  if (params.cursor) {
    const { id, value } = params.cursor;
    query = query.where((qb) => {
      qb.where(dbColumn, op, value).orWhere((tie) => {
        tie.where(dbColumn, value).andWhere('id', op, id);
      });
    });
  }
  return query.orderBy(dbColumn, params.sortOrder).orderBy('id', params.sortOrder).limit(params.limit + 1);
}

/** Filters arrive pre-validated from the DTO layer; this only composes parameterized SQL. */
export function applyFilters(query: Knex.QueryBuilder, filters: FilterParams[]): Knex.QueryBuilder {
  for (const filter of filters) {
    const column = camelToSnake(filter.field);
    switch (filter.operator) {
      case 'eq':
        query.where(column, filter.value as string | number | boolean | Date);
        break;
      case 'gt':
        query.where(column, '>', filter.value as string | number);
        break;
      case 'lt':
        query.where(column, '<', filter.value as string | number);
        break;
      case 'gte':
        query.where(column, '>=', filter.value as string | number);
        break;
      case 'lte':
        query.where(column, '<=', filter.value as string | number);
        break;
      case 'in': {
        const arr = filter.value as Array<string | number | boolean | Date>;
        if (arr.length === 0) query.whereRaw('1 = 0');
        else query.whereIn(column, arr);
        break;
      }
      case 'nin': {
        const arr = filter.value as Array<string | number | boolean | Date>;
        if (arr.length > 0) query.whereNotIn(column, arr);
        break;
      }
      case 'like':
      case 'nlike': {
        const safeValue = String(filter.value).replace(/[%_]/g, '\\$&');
        query.where(column, filter.operator === 'like' ? 'like' : 'not like', `%${safeValue}%`);
        break;
      }
      case 'between':
      case 'nbetween': {
        const [start, end] = filter.value as [string | number, string | number];
        const bounds: [string | number, string | number] =
          typeof start === 'number' && typeof end === 'number' && start > end ? [end, start] : [start, end];
        if (filter.operator === 'between') query.whereBetween(column, bounds);
        else query.whereNotBetween(column, bounds);
        break;
      }
    }
  }
  return query;
}

/** Fetch limit + 1 rows; slice to limit and encode the opaque cursor from the last row. */
export function buildPaginationResult<T extends { id: string | number }>(
  rows: T[],
  limit: number,
  sortBy: string,
): { data: T[]; meta: PaginationMeta } {
  const hasMore = rows.length > limit;
  const data = hasMore ? rows.slice(0, limit) : rows;
  let nextCursor: string | null = null;

  if (hasMore && data.length > 0) {
    const last = data[data.length - 1] as unknown as Record<string, string | number>;
    nextCursor = Buffer.from(JSON.stringify({ id: last.id, value: last[sortBy] })).toString('base64');
  }
  return { data, meta: { nextCursor, hasMore, count: data.length } };
}

/** Generic DTO-to-params mapper; `allowedFields` whitelists which filter keys reach SQL. */
export function buildFilterParams<F extends object>(
  filter: F | undefined,
  allowedFields: readonly string[],
): FilterParams[] {
  if (!filter) return [];
  const out: FilterParams[] = [];
  const byField = filter as Record<string, Record<string, FilterValue | undefined> | undefined>;
  for (const field of allowedFields) {
    const ops = byField[field];
    if (!ops || typeof ops !== 'object') continue;
    for (const [operator, value] of Object.entries(ops)) {
      if (value === undefined) continue;
      out.push({ field, operator: operator as FilterParams['operator'], value });
    }
  }
  return out;
}
