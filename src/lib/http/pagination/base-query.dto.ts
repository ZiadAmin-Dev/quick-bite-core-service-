import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsObject, IsOptional, IsString, Max, Min } from 'class-validator';
import { decodeCursor, DecodedCursor, PaginationParams } from './cursor-pagination';

export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;
export const DEFAULT_SORT_BY = 'createdAt';

/**
 * Shared list-query DTO. Used with Nest's global ValidationPipe({ transform: true });
 * module DTOs extend this and narrow `sortBy` with @IsIn([...]).
 */
export class BasePaginationQueryDTO {
  @IsOptional()
  @Transform(({ value }) => decodeCursor(value))
  @IsObject()
  cursor?: DecodedCursor;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_LIMIT)
  limit: number = DEFAULT_LIMIT;

  @IsOptional()
  @IsString()
  sortBy: string = DEFAULT_SORT_BY;

  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder: 'asc' | 'desc' = 'desc';

  toPaginationParams(): PaginationParams {
    return {
      cursor: this.cursor,
      limit: this.limit,
      sortBy: this.sortBy,
      sortOrder: this.sortOrder,
    };
  }
}
