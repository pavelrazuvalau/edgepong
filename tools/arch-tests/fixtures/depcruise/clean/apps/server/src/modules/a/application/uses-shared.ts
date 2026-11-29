import { AppError } from '../../../shared/errors/app-error.js';
export const fail = (): AppError => new AppError('NOT_FOUND');
