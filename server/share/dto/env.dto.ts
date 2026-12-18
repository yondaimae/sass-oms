import {envSchema} from './env.schema';

export const envDto = envSchema.parse(process.env);
