import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { loadRuntimeEnvironment, readDesktopEnvironment } from '../../src/main/config/environment'

const publicSettings = { SUPABASE_URL: 'https://desktop-test.supabase.co', VITE_SUPABASE_URL: 'https://desktop-test.supabase.co',
 VITE_SUPABASE_ANON_KEY: 'sb_publishable_synthetic_public_client', DIGINEXT_SERVICE_URL: 'https://service.example.invalid' }

test('packaged runtime uses only its public build selection despite hostile local files and inherited configuration',()=>{
 const directory=mkdtempSync(join(tmpdir(),'diginext09-config-'))
 try {
  writeFileSync(join(directory,'.env'),'trap=true')
  writeFileSync(join(directory,'.env.production.local'),'trap=true')
  const environment: NodeJS.ProcessEnv={SUPABASE_URL:'https://wrong.example.invalid',DIGINEXT_SERVICE_URL:'https://wrong.example.invalid'}
  assert.doesNotThrow(()=>loadRuntimeEnvironment({mode:'production',packaged:true,projectDirectory:directory,resourcesDirectory:directory,publicConfiguration:publicSettings,environment}),'public runtime must not require private configuration')
  assert.deepEqual(environment,{...publicSettings,DIGINEXT_ENV:'production',SEED_XLSX_PATH:'',ADMIN_EMAILS:'',ALLOWED_EMAILS:''})
  for(const key of ['sb_secret_synthetic_server_only',`eyJhbGciOiJIUzI1NiJ9.${Buffer.from('{"role":"service_role"}').toString('base64url')}.synthetic`]) {
   assert.throws(()=>loadRuntimeEnvironment({mode:'production',packaged:true,projectDirectory:directory,resourcesDirectory:directory,publicConfiguration:{...publicSettings,VITE_SUPABASE_ANON_KEY:key},environment:{}}),/public Auth client key/,'privileged keys must be refused as public configuration')
  }
 } finally {rmSync(directory,{recursive:true,force:true})}
})

test('desktop build refuses legacy fallback missing public settings and mixed development targets',()=>{
 const directory=mkdtempSync(join(tmpdir(),'diginext09-selection-'))
 try {
  mkdirSync(join(directory,'resources'))
  const write=(name:string,values:Record<string,string>)=>writeFileSync(join(directory,name),Object.entries(values).map(([k,v])=>`${k}=${JSON.stringify(v)}`).join('\n'))
  write('.env',publicSettings)
  assert.throws(()=>readDesktopEnvironment('production',directory),/public Auth URL/)
  write('.env.development.local',{...publicSettings,DIGINEXT_DEV_PROJECT_REF:'other-test'})
  assert.throws(()=>readDesktopEnvironment('development',directory),/must match/)
  write('.env.development.local',{...publicSettings,DIGINEXT_DEV_PROJECT_REF:'desktop-test'})
  assert.throws(()=>readDesktopEnvironment('development',directory),/production project/)
  for(const service of ['http://service.example.invalid','https://user:password@service.example.invalid','https://service.example.invalid/path']) {
   assert.throws(()=>loadRuntimeEnvironment({mode:'production',packaged:true,projectDirectory:directory,resourcesDirectory:directory,publicConfiguration:{...publicSettings,DIGINEXT_SERVICE_URL:service},environment:{}}),/service origin/)
  }
 } finally {rmSync(directory,{recursive:true,force:true})}
})
