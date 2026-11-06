import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { phoneFixture } from '../support/phone'
import { loadTestEnvironment } from '../support/environment'

test('phone setup failure removes local resources despite an uncertain real Auth cleanup response', {timeout:180000},async()=>{
 loadTestEnvironment()
 const actualFetch=globalThis.fetch
 let local='', authManifest='', qualified=0
 globalThis.fetch=async(input,init)=>{
  const response=await actualFetch(input,init)
  const url=new URL(input instanceof Request?input.url:String(input))
  if(qualified===0 && init?.method==='DELETE' && /^\/auth\/v1\/admin\/users\/[a-f0-9-]{36}$/.test(url.pathname)){
   assert.equal(response.status,200,'fault must lose an actual successful owned Auth deletion')
   await response.arrayBuffer();qualified++;throw new Error('Qualified uncertain owned Auth cleanup acknowledgement')
  }
  return response
 }
 try{
  await assert.rejects(()=>phoneFixture({beforeBrowser:async (directory,owned)=>{local=directory;authManifest=owned.authManifest;throw new Error('Controlled owned browser unavailable')}}))
  assert.equal(qualified,1,'positive remote cleanup fault must be reached')
  assert.ok(local,'positive owned TLS/browser directory precondition')
  assert.equal(existsSync(local),false,'setup failure must remove owned TLS/profile/build resources despite remote cleanup failure')
 }finally{
  globalThis.fetch=actualFetch
  if(authManifest && existsSync(authManifest)){const manifest=JSON.parse(readFileSync(authManifest,'utf8'));assert.equal(manifest.kind,'auth');execFileSync(process.execPath,['--import','tsx','test/support/cleanupFixture.ts',authManifest],{stdio:'pipe'})}
  if(local)rmSync(local,{recursive:true,force:true})
 }
})
