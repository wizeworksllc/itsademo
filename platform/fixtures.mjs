import { randomUUID } from 'node:crypto'
import { localConfig,pool,migrate } from './database.mjs'

// Test databases always live in this checkout's Compose cluster. Ignore
// deployment URLs completely, including when cleaning up after a failure.
export async function fixture(t) {
  const name='test_'+randomUUID().replaceAll('-','')
  const admin=pool(await localConfig('postgres',true))
  const config=await localConfig(name)
  const db=pool(config)
  let created=false
  async function close() {
    await db.end()
    try {
      if (created) await admin.query('DROP DATABASE '+name)
    } finally {await admin.end()}
  }
  try {
    await admin.query('CREATE DATABASE '+name+' OWNER itsademo')
    created=true
    await migrate(db)
  } catch (error) {await close();throw error}
  if (t) t.after(close)
  return {config,db,close}
}
