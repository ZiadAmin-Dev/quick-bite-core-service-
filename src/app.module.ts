import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { CoreContainerModule } from './lib/di/container';
import { CorrelationMiddleware } from './lib/correlation/middleware';
import { HealthModule } from './app/health/health.module';

/** Root module: imports feature modules and installs request-scoped middleware. */
@Module({
  imports: [CoreContainerModule, HealthModule],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CorrelationMiddleware).forRoutes('*');
  }
}
