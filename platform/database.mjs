import { Pool } from 'pg'
import { createHash } from 'node:crypto'
import { readFile,readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

export async function localConfig(database='itsademo',admin=false) {
  const key=new URL(admin?'./.local/postgres-admin.key':'./.local/postgres-app.key',import.meta.url)
  const password=await readFile(key,'utf8').catch(()=>{throw Error('Start the local database with npm run infra:up --prefix platform.')})
  const port=Number(process.env.ITSADEMO_LOCAL_PG_PORT||55432)
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('Choose a valid local PostgreSQL port.')
  return {host:'127.0.0.1',port,user:admin?'postgres':'itsademo',database,password,ssl:false}
}

export async function databaseConfig(env) {
  if (env.ITSADEMO_DATABASE_URL===undefined) return localConfig()
  const url=URL.parse(env.ITSADEMO_DATABASE_URL)
  if (!url || !['postgresql:','postgres:'].includes(url.protocol) || !url.username || !url.password ||
      !url.hostname || url.pathname.length<2 || url.search || url.hash)
    throw Error('Expected ITSADEMO_DATABASE_URL with credentials, host and database, without query parameters.')
  return {host:url.hostname,port:Number(url.port||5432),user:decodeURIComponent(url.username),
    password:decodeURIComponent(url.password),database:decodeURIComponent(url.pathname.slice(1)),
    ssl:{rejectUnauthorized:true}}
}

export function pool(config) {
  const db=new Pool({...config,max:10,connectionTimeoutMillis:8000,application_name:'itsademo'})
  db.on('error',()=>console.error('An idle PostgreSQL connection was lost.'))
  return db
}

export async function row(db,sql,...values) {
  return (await db.query(sql,values)).rows[0]
}

export async function transaction(db,work) {
  const client=await db.connect()
  try {
    await client.query('BEGIN')
    const result=await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(()=>{})
    throw error
  } finally {client.release()}
}

export async function migrate(db) {
  const folder=new URL('./migrations/',import.meta.url)
  const files=(await readdir(folder)).filter(name=>/^\d+_[a-z0-9_]+\.sql$/.test(name)).sort()
  return transaction(db,async client=>{
    await client.query("SELECT pg_advisory_xact_lock(hashtext('itsademo:migrations'))")
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`)
    const applied=(await client.query('SELECT name,checksum FROM schema_migrations ORDER BY name')).rows
    if (applied.some((entry,i)=>files[i]!==entry.name)) throw Error('Migration history differs from the deployed schema.')
    for (const [index,name] of files.entries()) {
      const sql=(await readFile(new URL(name,folder),'utf8')).replaceAll('\r\n','\n')
      const checksum=createHash('sha256').update(sql).digest('hex')
      if (applied[index]) {
        if (applied[index].checksum!==checksum) throw Error('Applied migration changed: '+name)
        continue
      }
      await client.query(sql)
      await client.query('INSERT INTO schema_migrations(name,checksum) VALUES($1,$2)',[name,checksum])
    }
    return files.length-applied.length
  })
}

if (process.argv[1]===fileURLToPath(import.meta.url)) {
  const db=pool(await databaseConfig(process.env))
  try {console.log('Applied PostgreSQL migrations:',await migrate(db))}
  finally {await db.end()}
}
