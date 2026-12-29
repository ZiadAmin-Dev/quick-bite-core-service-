/** Pure provider contract — no framework or env dependencies (blueprint §16.1). */
export interface ICacheProvider {
  get<T = unknown>(key: string): Promise<T | null>;
  set<T>(key: string, value: T, ttlSeconds?: number): Promise<T>;
  /** Atomic SET-if-not-exists; used for idempotency in-flight locks. */
  setNx(key: string, value: string, ttlSeconds: number): Promise<boolean>;
  del(key: string): Promise<boolean>;
  ping(): Promise<boolean>;
}
