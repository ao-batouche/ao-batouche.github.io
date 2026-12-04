import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createPlanService, DEFAULT_ORIGINS} from '../lib/service.mjs';
import {blobStore} from '../lib/blob-store.mjs';

const require = createRequire(import.meta.url);
const {validatePlan, applyChanges} = require('../lib/plan-data.cjs');
const seedPlan = JSON.parse(readFileSync(new URL('../seed-plan.json',import.meta.url),'utf8'));
const allowedOrigins = process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',').map(value => value.trim()).filter(Boolean) : DEFAULT_ORIGINS;
const handle = createPlanService({store:blobStore,seedPlan,validatePlan,applyChanges,allowedOrigins});

export const GET = handle;
export const PATCH = handle;
export const OPTIONS = handle;
