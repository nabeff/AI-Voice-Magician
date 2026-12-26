import { execSync } from 'node:child_process';

// e2e tests wipe their tables, so they run in their own schema and never touch dev data.
export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL || 'postgresql://magician:magician@localhost:54330/magician?schema=e2e';

export default function setup() {
  process.env.DATABASE_URL = E2E_DATABASE_URL;
  execSync('prisma migrate deploy', { stdio: 'inherit', env: process.env });
}
