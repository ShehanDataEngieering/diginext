import { originalPdf } from '../support/billOriginals'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { launchTestDesktop } from '../support/desktop'
import { signInDesktop } from '../support/desktopAuthorization'

test('native bill original supports optional Browse PDF and exact authorized reopen', { timeout: 180000 }, async () => {
  const directory = mkdtempSync(join(tmpdir(), 'bill-original18-'))
  const bytes = originalPdf
  const filename = join(directory, 'bill.pdf'); writeFileSync(filename, bytes)
  const d = await launchTestDesktop()
  try {
    await signInDesktop(d)
    const v = await d.page.evaluate(() => window.api.vehicles.create({ registrationNumber: 'ORIGINAL18', vehicleType: 'Van', owner: 'Diginext' }))
    await d.page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    await d.page.getByRole('button', { name: 'ORIGINAL18', exact: true }).click()
    await d.page.getByRole('button', { name: 'Add maintenance bill', exact: true }).click()
    const form = d.page.getByRole('dialog', { name: 'Add maintenance bill', exact: true })
    await form.getByLabel('Maintenance date', { exact: true }).fill('2025-12-31')
    await form.getByLabel('Description', { exact: true }).fill('Original PDF service')
    await form.getByLabel('Invoice total including VAT (SEK)', { exact: true }).fill('1250')
    await expect(form.getByLabel('Original bill (optional)'), 'missing original bill Browse capability').toBeAttached()
    await form.getByLabel('Original bill (optional)').setInputFiles(filename)
    await expect(form.getByText('Selected: bill.pdf', { exact: false })).toBeVisible()
    await form.getByRole('button', { name: 'Save bill', exact: true }).click()
    await expect(form).not.toBeVisible()
    const h = await d.page.evaluate(id => window.api.maintenance.history(id), v.id)
    assert.equal(h.bills.length, 1)
    const original = await d.page.evaluate(([v,b]) => window.api.billOriginals.read(v,b), [v.id,h.bills[0].id])
    assert.equal(original?.dataBase64, bytes.toString('base64'), 'native Browse must preserve exact original PDF bytes')
    const [viewer] = await Promise.all([d.electron.waitForEvent('window'), d.page.getByRole('button', { name: 'Open original bill', exact: true }).click()])
    await viewer.waitForURL(/original[.]pdf$/)
    const { readFileSync, existsSync } = await import('node:fs')
    const { fileURLToPath } = await import('node:url')
    const openedPath = fileURLToPath(viewer.url())
    assert.deepEqual(readFileSync(openedPath), bytes, 'reopened viewer must load exact original PDF bytes')
    assert.equal(await viewer.evaluate(() => typeof Reflect.get(window, 'api')), 'undefined', 'original viewer must have no preload authority')
    await viewer.close()
    await expect.poll(() => existsSync(openedPath), { message: 'closed original viewer must clean owned local bytes' }).toBe(false)
    await d.restart()
    await expect(d.page.getByRole('heading', { name: 'Main inventory', exact: true })).toBeVisible({ timeout: 30000 })
    assert.deepEqual(await d.page.evaluate(([v,b]) => window.api.billOriginals.read(v,b), [v.id,h.bills[0].id]), original, 'original audit and bytes persist after restart')
  } catch (e) { throw d.redact(e) } finally { try { await d.cleanup() } finally { rmSync(directory, { recursive: true, force: true }) } }
})

test('native bill original drop upload failure retains saved bill and selected file through retry and read denial', { timeout: 180000 }, async () => {
  let failUpload=true,failRead=false, rejectedUploads=0,rejectedReads=0
  const storageFetch:typeof fetch=(input,init)=>{
    const url=String(input instanceof Request?input.url:input),method=init?.method??'GET'
    if ((failUpload&&method==='POST'&&url.includes('/object/photos/bill-original-'))||(failRead&&method==='GET'&&url.includes('/object/photos/bill-original-'))) {
      if(method==='POST')rejectedUploads++;else rejectedReads++
      const headers=new Headers(init?.headers);headers.set('Authorization','Bearer deliberately-invalid-original-test');headers.set('apikey','deliberately-invalid-original-test');return fetch(input,{...init,headers})
    }
    return fetch(input,init)
  }
  const dir=mkdtempSync(join(tmpdir(),'bill-drop18-')), filename=join(dir,'bill.png')
  const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');writeFileSync(filename,bytes)
  const d=await launchTestDesktop({storageFetch})
  try {
    await signInDesktop(d)
    const v=await d.page.evaluate(()=>window.api.vehicles.create({registrationNumber:'DROP18',vehicleType:'Van',owner:'Diginext'}))
    await d.page.getByRole('button',{name:'Vehicles',exact:true}).click();await d.page.getByRole('button',{name:'DROP18',exact:true}).click()
    await d.page.getByRole('button',{name:'Add maintenance bill',exact:true}).click()
    const form=d.page.getByRole('dialog',{name:'Add maintenance bill',exact:true})
    await form.getByLabel('Maintenance date',{exact:true}).fill('2025-01-01');await form.getByLabel('Description',{exact:true}).fill('Retained original');await form.getByLabel('Invoice total including VAT (SEK)',{exact:true}).fill('750.01')
    await d.page.evaluate(()=>{const input=document.createElement('input');input.type='file';input.id='native-drop-source';document.body.append(input)})
    await d.page.locator('#native-drop-source').setInputFiles(filename)
    await d.page.evaluate(()=>{const source=document.querySelector<HTMLInputElement>('#native-drop-source')!;const transfer=new DataTransfer();transfer.items.add(source.files![0]);document.querySelector('input[aria-label="Original bill (optional)"]')!.parentElement!.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:transfer}));source.remove()})
    await expect(form.getByText('Selected: bill.png',{exact:false}),'native drop must use approved preload path').toBeVisible()
    await form.getByRole('button',{name:'Save bill',exact:true}).click()
    await expect(form.getByRole('alert'),'failed original upload must retain actionable saved bill state').toContainText('Bill saved. Original upload not confirmed.')
    await expect(form.getByLabel('Description',{exact:true})).toHaveValue('Retained original')
    await expect(form.getByText('Selected: bill.png',{exact:false})).toBeVisible()
    const h=await d.page.evaluate(id=>window.api.maintenance.history(id),v.id)
    assert.equal(h.bills.length,1,'failed original cannot lose saved bill')
    assert.equal(await d.page.evaluate(([v,b])=>window.api.billOriginals.read(v,b),[v.id,h.bills[0].id]),null,'failed original cannot fabricate saved evidence')
    assert.ok(rejectedUploads>0,'failure must reach actual provider upload')
    failUpload=false;await form.getByRole('button',{name:'Retry original',exact:true}).click();await expect(form).not.toBeVisible()
    assert.equal((await d.page.evaluate(id=>window.api.maintenance.history(id),v.id)).bills.length,1,'original retry cannot duplicate saved bill')
    failRead=true;await d.page.getByRole('button',{name:'Open original bill',exact:true}).click()
    await expect(d.page.getByRole('alert'),'failed original read must show retryable failure').toContainText('could not be read intact')
    assert.ok(rejectedReads>0,'failure must reach actual provider read')
    failRead=false;const [viewer]=await Promise.all([d.electron.waitForEvent('window'),d.page.getByRole('button',{name:'Open original bill',exact:true}).click()]);await viewer.waitForURL(/original[.]png$/);await expect(viewer.locator('img')).toBeVisible();await viewer.close()
    assert.equal((await d.page.evaluate(([v,b])=>window.api.billOriginals.read(v,b),[v.id,h.bills[0].id]))?.dataBase64,bytes.toString('base64'))
  }catch(e){throw d.redact(e)}finally{failUpload=false;failRead=false;try{await d.cleanup()}finally{rmSync(dir,{recursive:true,force:true})}}
})

test('native bill original denies signed out expired and untrusted IPC callers before file access', {timeout:180000},async()=>{
 const d=await launchTestDesktop()
 try{
  async function denied(){const errors=await d.page.evaluate(async()=>{const out:string[]=[];for(const action of [()=>window.api.billOriginals.open(1,1),()=>window.api.billOriginals.read(1,1),()=>window.api.billOriginals.upload(1,1,'/must-not-read.pdf')])try{await action();out.push('allowed')}catch(e){out.push(String(e))}return out});for(const e of errors)assert.match(e,/Not authorized/,'original IPC requires trusted live session before file access')}
  await expect(d.page.getByLabel('Email',{exact:true})).toBeVisible();await denied();await signInDesktop(d)
  await d.electron.evaluate(()=>{Reflect.set(globalThis,'__originalClock',Date.now);Date.now=()=>4102444800000});await denied();await d.electron.evaluate(()=>{Date.now=Reflect.get(globalThis,'__originalClock')})
  const appPath=await d.electron.evaluate(({app})=>app.getAppPath())
  const result=await d.electron.evaluate(async({BrowserWindow},path)=>{const w=new BrowserWindow({show:false,webPreferences:{preload:path+'/out/preload/index.js',contextIsolation:true,nodeIntegration:false,sandbox:false}});try{await w.loadURL('data:text/html,<p>untrusted</p>');return await w.webContents.executeJavaScript("window.api.billOriginals.read(1,1).then(()=> 'allowed',e=>e.message)")}finally{w.destroy()}},appPath)
  assert.match(result,/Not authorized/,'untrusted document cannot reopen original')
  await d.page.getByRole('button',{name:'Sign Out',exact:true}).click();await expect(d.page.getByLabel('Email',{exact:true})).toBeVisible();const before=d.service.requests.length;await denied();assert.equal(d.service.requests.length,before,'signed out original IPC must stop before HTTP')
 }catch(e){throw d.redact(e)}finally{try{await d.electron.evaluate(()=>{const clock=Reflect.get(globalThis,'__originalClock');if(clock)Date.now=clock})}finally{await d.cleanup()}}
})

test('native bill original can be omitted and attached later while invalid selections retain bill form', {timeout:180000},async()=>{
 const dir=mkdtempSync(join(tmpdir(),'bill-optional18-')),bad=join(dir,'script.html'),large=join(dir,'large.pdf'),pdf=join(dir,'later.pdf')
 writeFileSync(bad,'<script>bad</script>');writeFileSync(large,Buffer.alloc(8*1024*1024+1));writeFileSync(pdf,originalPdf)
 const d=await launchTestDesktop()
 try{
  await signInDesktop(d)
  await d.page.evaluate(()=>window.api.vehicles.create({registrationNumber:'OPTIONAL18',vehicleType:'Van',owner:'Owner'}))
  await d.page.getByRole('button',{name:'Vehicles',exact:true}).click();await d.page.getByRole('button',{name:'OPTIONAL18',exact:true}).click();await d.page.getByRole('button',{name:'Add maintenance bill',exact:true}).click()
  const form=d.page.getByRole('dialog',{name:'Add maintenance bill',exact:true})
  await form.getByLabel('Maintenance date',{exact:true}).fill('2025-01-01');await form.getByLabel('Description',{exact:true}).fill('Optional bill');await form.getByLabel('Invoice total including VAT (SEK)',{exact:true}).fill('1250')
  for(const file of [bad,large]){await form.getByLabel('Original bill (optional)').setInputFiles(file);await expect(form.getByRole('alert')).toContainText('up to 8 MB');await expect(form.getByLabel('Description',{exact:true})).toHaveValue('Optional bill')}
  await form.getByRole('button',{name:'Save bill',exact:true}).click();await expect(form,'valid bill must save without attachment').not.toBeVisible()
  await expect(d.page.getByTestId('maintenance-lifetime')).toHaveText('Lifetime maintenance including VAT: SEK 1250.00')
  await d.page.getByRole('button',{name:'Open original bill',exact:true}).click();await expect(d.page.getByRole('alert')).toContainText('No original bill attached.')
  await d.page.getByLabel('Original bill (optional)').setInputFiles(pdf);await d.page.getByRole('button',{name:'Attach original bill',exact:true}).click();await expect(d.page.getByRole('alert')).toContainText('Original bill attached.')
  await expect(d.page.getByTestId('maintenance-lifetime')).toHaveText('Lifetime maintenance including VAT: SEK 1250.00')
 }catch(e){throw d.redact(e)}finally{try{await d.cleanup()}finally{rmSync(dir,{recursive:true,force:true})}}
})
