/** Stable, globally unique DI tokens (Symbol.for pattern). */
export const TOKENS = {
  // lib / infra
  Knex: Symbol.for('Knex'),
  CacheProvider: Symbol.for('CacheProvider'),
  Logger: Symbol.for('Logger'),
  // EmailProvider: Symbol.for('EmailProvider'),
  // MessageBroker: Symbol.for('MessageBroker'),

  // services (added as modules are introduced)
  // AuthService: Symbol.for('AuthService'),

  // controllers (added as modules are introduced)
  // HealthController: Symbol.for('HealthController'),
} as const;
