import assert from 'node:assert/strict'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { phoneFixture } from '../support/phone'

function networkGate() {
 let active = false, entered!: () => void, release!: () => void
 const received = new Promise<void>(r => { entered = r }), gate = new Promise<void>(r => { release = r })
 const wait = async () => { let timer: ReturnType<typeof setTimeout> | undefined; try { await Promise.race([received, new Promise<never>((_resolve,reject) => { timer=setTimeout(()=>reject(new Error('Owned actual lookup did not reach the network gate')),15000) })]) } finally { if(timer)clearTimeout(timer) } }
 return { received: wait, release, activate: () => { active = true }, afterResponse: async (path: string, status: number) => {
  if (active && path.startsWith('/v1/item-units?serialId=')) { assert.equal(status,200,'delay only an actual successful exact lookup'); active=false; entered(); await gate }
 } }
}

test('real same-staff Auth refresh during a camera lookup leaves scanning usable', { timeout: 180000 }, async () => {
 const gate=networkGate(), f=await phoneFixture({afterResponse:gate.afterResponse})
 try {
  await f.signIn(f.page)
  await f.page.getByRole('combobox',{name:'Destination project',exact:true}).selectOption(String(f.b.id))
  const authTab=await f.context.newPage(); await authTab.goto(f.origin+'/test-auth/')
  await expect(authTab.getByRole('status')).toHaveText('Auth control ready',{timeout:15000})
  await f.page.bringToFront()
  gate.activate(); await f.scan(f.page); await gate.received()
  await authTab.bringToFront()
  await authTab.getByRole('button',{name:'Refresh real session',exact:true}).click()
  await expect(authTab.getByRole('status')).toHaveText('Real session refreshed',{timeout:15000})
  gate.release()
  await expect(f.page.getByRole('button',{name:'Start camera',exact:true}),'same-staff refresh must settle the in-flight scan').toBeEnabled()
  await expect(f.page.getByRole('heading',{name:'HTTP-12',exact:true})).toBeVisible()
  await expect(f.page.getByRole('combobox',{name:'Destination project',exact:true})).toHaveValue(String(f.b.id))
  assert.equal((await f.history()).movements.length,1)
 } catch(e){throw f.redact(e)}finally{gate.release();await f.cleanup()}
})

test('camera lookup refuses an identity renamed between real lookup and history reads', { timeout: 180000 }, async()=>{
 const gate=networkGate(), f=await phoneFixture({afterResponse:gate.afterResponse})
 try{
  await f.signIn(f.page)
  await f.page.getByRole('combobox',{name:'Destination project',exact:true}).selectOption(String(f.b.id))
  gate.activate();await f.scan(f.page);await gate.received()
  await f.json(f.path,'PUT',{...f.unitInput,movement:undefined,serialId:'HTTP-125'})
  gate.release()
  await expect(f.page.getByRole('status'),'camera must reject identity changed by the second public lookup').toContainText('Identity changed.')
  await expect(f.page.getByRole('region',{name:'Scanned unit'})).toHaveCount(0)
  const history=await f.history();assert.equal(history.unit.serialId,'HTTP-125');assert.equal(history.unit.assignedProjectId,f.a.id);assert.equal(history.movements.length,1)
 }catch(e){throw f.redact(e)}finally{gate.release();await f.cleanup()}
})
