import { readDisposableEnvironment } from '../../src/main/config/disposableEnvironment'

export function loadTestEnvironment(): Record<string, string> {
  const filename = process.env.DIGINEXT_TEST_CONFIG
  const values = readDisposableEnvironment(filename)
  Object.assign(process.env, values, { SEED_XLSX_PATH: '', ADMIN_EMAILS: '', ALLOWED_EMAILS: '' })
  return values
}
