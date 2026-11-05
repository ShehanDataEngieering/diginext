import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import ExcelJS from 'exceljs'
import { launchTestDesktop } from '../support/desktop'
import { signInDesktop } from '../support/desktopAuthorization'
import { loadTestEnvironment } from '../support/environment'

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII='

test('Linux unpacked package signs in and persists inventory photo workbook and Settings using public configuration', { timeout: 240_000 }, async () => {
 const desktop = await launchTestDesktop({ packaged: true })
 try {
  assert.equal(await desktop.electron.evaluate(({ app }) => app.isPackaged), true, 'smoke must run the actual packaged application')
  const values = loadTestEnvironment()
  const forbidden = [values.POSTGRES_CONNECTION_STRING, new URL(values.POSTGRES_CONNECTION_STRING).password, values.SUPABASE_SERVICE_ROLE_KEY, 'private-package-canary']
  const extracted=join(desktop.profile,'extracted-release')
  const asarTool=require('@electron/asar') as {extractAll:(archive:string,directory:string)=>void}
  asarTool.extractAll(join(desktop.packageDirectory!,'resources','app.asar'),extracted)
  const files: string[] = []
  const walk = (dir: string): void => { for (const name of readdirSync(dir)) { const path=join(dir,name); if(statSync(path).isDirectory()) walk(path); else files.push(path) } }
  walk(desktop.packageDirectory!)
  walk(extracted)
  for (const path of files) {
   assert.equal(/(?:^|\/)\.env(?:\.|$)/.test(path), false, 'release must contain no environment file')
   const bytes=readFileSync(path)
   assert.equal(forbidden.some((secret) => secret && bytes.includes(Buffer.from(secret))), false, 'release resource contains privileged material; values withheld')
  }
  const asar=join(desktop.packageDirectory!, 'resources', 'app.asar')
  console.log('packaged ASAR sha256',createHash('sha256').update(readFileSync(asar)).digest('hex'), 'scanned files',files.length)
  const privateRuntime = await desktop.electron.evaluate(() => ['DATABASE_TYPE','POSTGRES_CONNECTION_STRING','SUPABASE_SERVICE_ROLE_KEY'].filter((name)=>Boolean(process.env[name])))
  assert.deepEqual(privateRuntime, [], 'distributed main must run without private environment values')
  await signInDesktop(desktop)
  const page=desktop.page
  await page.getByRole('button',{name:'Items',exact:true}).click()
  await page.getByRole('button',{name:'Add item',exact:true}).first().click()
  const sheet=page.getByRole('dialog')
  await sheet.getByLabel('Category',{exact:true}).fill('Test')
  await sheet.getByLabel('Name',{exact:true}).fill('Public package kit')
  await sheet.getByLabel('Initial stock',{exact:true}).fill('0')
  await sheet.getByRole('button',{name:'Create',exact:true}).click()
  await expect(sheet).not.toBeVisible()
  const photo=join(desktop.profile,'package.png'); writeFileSync(photo,Buffer.from(png,'base64'))
  const saved=await page.evaluate(async(path)=>{
   const item=(await window.api.items.list()).find((i)=>i.name==='Public package kit')!
   const project=await window.api.projects.create({name:'Public package site',location:null,updatedBy:null,lastUpdatedDate:null})
   const image=await window.api.photos.import(path)
   const unit=await window.api.itemUnits.create({itemId:item.id,serialId:'PUBLIC-PACKAGE-1',assignedProjectId:project.id,status:'In Use',auditDate:null,remarks:null,photoEvidenceRef:image.reference,photoRefs:[image.reference],movement:{requestId:crypto.randomUUID(),expectedRevision:0,fromProjectId:null,eventDate:'2026-11-01',eventOrder:1,assignedBy:{kind:'name',name:'Synthetic package responsible person'},reason:''}})
   return {project,unit,image}
  },photo)
  await page.getByRole('button',{name:/^Item units/}).click()
  const row=page.getByRole('row').filter({hasText:'PUBLIC-PACKAGE-1'})
  await expect(row).toContainText('Public package site')
  await expect(row.getByRole('img',{name:'PUBLIC-PACKAGE-1',exact:true})).toBeVisible()
  const history=await page.evaluate((id)=>window.api.itemUnits.history(id),saved.unit.id)
  assert.equal(history.movements.length,1,'packaged assignment must retain its dated stay')
  assert.equal(history.movements[0].eventDate,'2026-11-01')
  assert.equal(await page.evaluate((ref)=>window.api.photos.read(ref),saved.image.reference),`data:image/png;base64,${png}`)
  const exported=await page.evaluate((id)=>window.api.excel.exportProject(id),saved.project.id)
  assert.ok(exported?.filePath,'packaged workbook must be written to fixed Documents')
  assert.ok(exported.filePath.startsWith(desktop.documents))
  const workbook=new ExcelJS.Workbook(); await workbook.xlsx.readFile(exported.filePath)
  assert.ok(workbook.worksheets.some((s)=>JSON.stringify(s.getSheetValues()).includes('PUBLIC-PACKAGE-1')),'actual workbook must contain saved serial')
  assert.ok(workbook.model.media?.some((m)=>m.buffer && Buffer.from(m.buffer).equals(Buffer.from(png,'base64'))),'actual workbook must preserve original photo bytes')
  await page.getByRole('button',{name:'Settings',exact:true}).click()
  await expect(page.getByText(desktop.email,{exact:true}).last()).toBeVisible()
  const users=await page.evaluate(()=>window.api.users.list('ignored-label'))
  assert.ok(users.some((u)=>u.email===desktop.email),'Settings must read the real provider account via service')
  assert.equal((await page.evaluate(()=>window.api.itemUnits.list())).length,1)
  for(const path of ['/v1/items','/v1/photos','/v1/users',`/v1/workbooks/projects/${saved.project.id}`]) assert.ok(desktop.service.requests.some((r)=>r.path===path&&r.bearer),`packaged operation must cross authenticated ${path}`)
  assert.equal(desktop.service.requests.some((r)=>r.privilegedHeader),false)
  const artifactDirectory=process.env.DIGINEXT_PUBLIC_PACKAGE_ARTIFACT_DIRECTORY
  if(artifactDirectory) {
   mkdirSync(artifactDirectory,{recursive:false})
   cpSync(desktop.packageDirectory!,join(artifactDirectory,'linux-unpacked'),{recursive:true})
   const inputs=Object.fromEntries(files.map((path)=>[path.startsWith(extracted)?'extracted/'+relative(extracted,path):'package/'+relative(desktop.packageDirectory!,path),createHash('sha256').update(readFileSync(path)).digest('hex')]))
   writeFileSync(join(artifactDirectory,'resources-manifest.json'),JSON.stringify({platform:process.platform,packaged:true,privilegedHits:0,environmentFiles:0,inputs},null,2)+'\n')
  }
 } catch(error){throw desktop.redact(error)} finally {await desktop.cleanup()}
})
