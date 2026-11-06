import assert from 'node:assert/strict'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { launchTestDesktop } from '../support/desktop'
import { signInDesktop } from '../support/desktopAuthorization'
import { createTestAccount, signInTestAccount } from '../support/authAccount'

test('project bill context loads only for the explicitly selected vehicle', { timeout: 180000 }, async () => {
 const d=await launchTestDesktop()
 try {
  await signInDesktop(d)
  const ids=await d.page.evaluate(async()=>{
   const p=await window.api.projects.create({name:'Selected vehicle project',location:null,updatedBy:null,lastUpdatedDate:null})
   const ids:number[]=[]
   for(const registrationNumber of ['SELECT19-A','SELECT19-B']){
    const v=await window.api.vehicles.create({registrationNumber,vehicleType:'Van',owner:'Diginext'});ids.push(v.id)
    await window.api.vehicles.move(v.id,{requestId:crypto.randomUUID(),expectedRevision:0,fromProjectId:null,toProjectId:p.id,eventDate:'2025-01-01',eventOrder:1,odometerKm:'1',assignedBy:{kind:'name',name:'Responsible'},reason:''})
   }
   return ids
  })
  await d.page.getByRole('button',{name:/^Projects/}).click()
  await d.page.getByRole('button',{name:'Vehicles at Selected vehicle project',exact:true}).click()
  const project=d.page.getByRole('region',{name:'Project vehicles',exact:true})
  await expect(project.getByRole('heading',{name:'SELECT19-B',exact:true})).toBeVisible()
  await expect(project.getByRole('region',{name:'Historical bill context',exact:true}),'project context must wait for explicit vehicle selection').toHaveCount(0)
  assert.equal(d.service.requests.filter(r=>r.path.endsWith('/bill-context')).length,0,'project listing must not issue eager context requests')
  await project.getByRole('button',{name:'Bill context for SELECT19-A',exact:true}).click()
  await expect(project.getByRole('region',{name:'Historical bill context',exact:true}).getByText('Bill context status and selection history',{exact:true})).toBeVisible()
  assert.equal(d.service.requests.filter(r=>r.path===`/v1/vehicles/${ids[0]}/bill-context`).length,1)
  assert.equal(d.service.requests.filter(r=>r.path===`/v1/vehicles/${ids[1]}/bill-context`).length,0,'unselected vehicle must not fetch context')
  await project.getByRole('button',{name:'Bill context for SELECT19-B',exact:true}).click()
  await expect(project.getByRole('region',{name:'Historical bill context',exact:true})).toHaveCount(1)
  await expect(project.getByRole('region',{name:'Historical bill context',exact:true}).getByText('Bill context status and selection history',{exact:true})).toBeVisible()
  assert.equal(d.service.requests.filter(r=>r.path===`/v1/vehicles/${ids[1]}/bill-context`).length,1)
 }catch(e){throw d.redact(e)}finally{await d.cleanup()}
})

test('project refresh shows unresolved selected context after another staff corrects movement', { timeout: 180000 }, async()=>{
 const d=await launchTestDesktop();let other:Awaited<ReturnType<typeof createTestAccount>>|undefined
 try{
  await signInDesktop(d)
  const seeded=await d.page.evaluate(async()=>{
   const p=await window.api.projects.create({name:'Refreshed context project',location:null,updatedBy:null,lastUpdatedDate:null})
   const v=await window.api.vehicles.create({registrationNumber:'REFRESH19',vehicleType:'Van',owner:'Diginext'})
   const moved=await window.api.vehicles.move(v.id,{requestId:crypto.randomUUID(),expectedRevision:0,fromProjectId:null,toProjectId:p.id,eventDate:'2025-01-01',eventOrder:1,odometerKm:'1',assignedBy:{kind:'name',name:'Responsible'},reason:''})
   const h=await window.api.maintenance.create(v.id,{requestId:crypto.randomUUID(),maintenanceDate:'2025-01-02',description:'Selected work',invoiceTotal:'1250',currency:'SEK'})
   await window.api.maintenance.selectContext(v.id,h.bills[0].id,{requestId:crypto.randomUUID(),expectedBillRevision:0,expectedMovementRevision:1,expectedContextRevision:0,stayId:moved.stays[0].arrival.id,reason:'Original site confirmed'})
   return {v:v.id,b:h.bills[0].id,movement:moved.movements[0]}
  })
  await d.page.getByRole('button',{name:/^Projects/}).click()
  await d.page.getByRole('button',{name:'Vehicles at Refreshed context project',exact:true}).click()
  const project=d.page.getByRole('region',{name:'Project vehicles',exact:true})
  await expect(project.getByRole('heading',{name:'REFRESH19',exact:true})).toBeVisible()
  const choose=project.getByRole('button',{name:'Bill context for REFRESH19',exact:true})
  if(await choose.count())await choose.click()
  const context=project.getByRole('region',{name:'Historical bill context',exact:true})
  await expect(context.getByTestId('bill-context-status')).toContainText('MATCHED')
  await expect(context.getByTestId('bill-project-total')).toContainText('SEK 1250.00')
  other=await createTestAccount();const session=await signInTestAccount(other.email,other.password)
  const response=await fetch(`${d.service.url}/v1/vehicles/${seeded.v}/corrections`,{method:'POST',headers:{Authorization:`Bearer ${session.token}`,'Content-Type':'application/json'},body:JSON.stringify({requestId:crypto.randomUUID(),expectedRevision:1,movementId:seeded.movement.id,replacement:{...seeded.movement,eventDate:'2025-01-03'},reason:'Another staff checked actual arrival'})})
  assert.equal(response.status,200)
  assert.equal((await d.page.evaluate(id=>window.api.maintenance.context(id),seeded.v)).bills[0].status,'UNRESOLVED')
  await project.getByRole('button',{name:'Refresh project vehicles',exact:true}).click()
  await expect(project.getByRole('region',{name:'Project stays',exact:true})).toContainText('2025-01-03')
  await expect(context.getByTestId('bill-context-status'),'project refresh must refresh invalidated selected bill context').toContainText('UNRESOLVED')
  await expect(context.getByTestId('bill-project-total')).toContainText('SEK 0.00')
  await context.getByText('Context audit history',{exact:true}).click()
  await expect(context).toContainText('Another staff checked actual arrival')
  await expect(context).toContainText(other.email)
 }catch(e){throw d.redact(e)}finally{try{await other?.cleanup()}finally{await d.cleanup()}}
})
