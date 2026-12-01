import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');

// Load .env if present, then fall back to h.env (existing workspace env file)
const standardEnv = path.join(ROOT_DIR, '.env');
const legacyEnv = path.join(ROOT_DIR, 'h.env');
if (fs.existsSync(standardEnv)) {
  dotenv.config({ path: standardEnv });
}
if (fs.existsSync(legacyEnv)) {
  dotenv.config({ path: legacyEnv, override: false });
}

export const config = {
  port: Number(process.env.PORT || 3000),
  jwtSecret: process.env.JWT_SECRET || 'loop-danang-dev-secret-change-in-prod',
  demoAuthEnabled:
    process.env.ENABLE_DEMO_AUTH !== undefined
      ? process.env.ENABLE_DEMO_AUTH === 'true'
      : process.env.NODE_ENV !== 'production',
  dbPath: process.env.DB_PATH || path.join(ROOT_DIR, 'data', 'loop.db'),
  uploadsDir: path.join(ROOT_DIR, 'uploads'),
  synapseOne: {
    baseUrl: (process.env.SYNAPSEONE_BASE_URL || 'https://api.synapseone.space').replace(/\/+$/, ''),
    apiKey: (process.env.SYNAPSEONE_API_KEY || '').trim(),
    baseCollection: process.env.SYNAPSEONE_BASE_COLLECTION || 'loop_stores_geo',
    warehouseDataset: process.env.SYNAPSEONE_WAREHOUSE_DATASET || 'loop_rescue_analytics'
  }
};
