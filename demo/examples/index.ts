import { BASIC_RUNNERS } from './basic';
import { SERVICE_EXT_RUNNERS } from './services-ext';

export type { ExampleContext, ExampleRunner } from './basic';
export const RUNNERS = { ...BASIC_RUNNERS, ...SERVICE_EXT_RUNNERS };
