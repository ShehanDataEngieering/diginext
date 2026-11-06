import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import { reminderFixture } from '../support/reminders'
import type { ReminderAuthorityState,KitCapabilities } from '../../src/shared/ipc'

test('built trusted runtime wires the same verified owner to two independent capability guards',{timeout:180000},async()=>{
 const r=await reminderFixture()
 let directory:string|undefined,child:ReturnType<typeof spawn>|undefined,exit:Promise<void>|undefined
 try{
  directory=mkdtempSync(join(tmpdir(),'diginext30-runtime-'))
  execFileSync(resolve('node_modules/.bin/vite'),['build','--config','service.vite.config.ts','--outDir',directory],{stdio:'pipe',timeout:90000})
  symlinkSync(resolve('node_modules'),join(directory,'node_modules'),'junction')
  child=spawn(process.execPath,[join(directory,'index.cjs'),'--disposable'],{env:{PATH:process.env.PATH,DIGINEXT_TEST_CONFIG:'/home/shehanp12/Projects/test/diginext/.env.test.local',DIGINEXT_TEST_SCHEMA:r.database.schema,DIGINEXT_KIT_AUTHORITY_ISSUER:r.issuer,DIGINEXT_KIT_AUTHORITY_SUBJECT:r.owner.id,PORT:'0'},stdio:['ignore','pipe','ignore']});exit=new Promise<void>(resolve=>{child!.once('exit',()=>resolve());child!.once('error',()=>resolve())})
  const url=await new Promise<string>((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Owned built service did not start')),30000);child!.once('error',()=>{clearTimeout(timer);reject(new Error('Owned built service could not spawn'))});child!.once('exit',()=>{clearTimeout(timer);reject(new Error('Owned built service exited before listen'))});child!.stdout!.on('data',data=>{const m=/Inventory service listening on (http:\/\/127\.0\.0\.1:\d+)/.exec(String(data));if(m){clearTimeout(timer);resolve(m[1])}})})
  const read=async(path:string,who:number)=>{const response=await fetch(url+path,{headers:{Authorization:`Bearer ${r.sessions[who].token}`}});assert.equal(response.status,200,'built runtime uses the guarded real service principal');return response.json()}
  assert.equal((await read('/v1/kit-reviewers',0) as KitCapabilities).canAppoint,true,'trusted runtime kit owner is configured')
  assert.equal((await read('/v1/reminder-authority',0) as ReminderAuthorityState).canAppoint,true,'trusted runtime reminder owner is configured')
  assert.equal((await read('/v1/kit-reviewers',1) as KitCapabilities).canReview,false)
  assert.equal((await read('/v1/reminder-authority',1) as ReminderAuthorityState).canMaintain,false,'runtime owner wiring grants no ordinary staff powers')
 }finally{try{if(child&&child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await exit}}finally{try{await r.cleanup()}finally{if(directory)rmSync(directory,{recursive:true,force:true})}}}
})
