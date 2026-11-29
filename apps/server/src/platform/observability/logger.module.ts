import { Module, type DynamicModule } from '@nestjs/common';
import { LoggerModule as PinoModule } from 'nestjs-pino';
import type { AppConfig } from '../config/config.schema.js';
import { buildLoggerOptions } from './logger-options.js';

@Module({})
export class LoggerModule {
  static forRoot(config: AppConfig, stream?: NodeJS.WritableStream): DynamicModule {
    return {
      module: LoggerModule,
      imports: [PinoModule.forRoot(buildLoggerOptions(config, stream))],
      exports: [PinoModule],
    };
  }
}
