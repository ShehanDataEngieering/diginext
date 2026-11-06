import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { reminderFixture,insuranceInput } from '../support/reminders'
import { originalPdf } from '../support/billOriginals'
import type { BillContextHistory, BillOriginalContent, MaintenanceHistory, VehicleHistory, Vehicle, DeadlineInput } from '../../src/shared/ipc'

test('deadline edits preserve vehicle stays original bills context audit and separate totals',{timeout:180000},async()=>{
 const r=await reminderFixture({both:true})
 try{
  const p=await r.create<{id:number}>('/v1/projects',{name:'Preserved30',location:null,updatedBy:null,lastUpdatedDate:null})
  const v=await r.create<Vehicle>('/v1/vehicles',{registrationNumber:'PRESERVE30',vehicleType:'Van',owner:'Diginext'}),path=`/v1/vehicles/${v.id}`
  assert.equal((await r.request(path+'/movements','POST',{requestId:randomUUID(),expectedRevision:0,fromProjectId:null,toProjectId:p.id,eventDate:'2026-01-01',eventOrder:1,odometerKm:'100',assignedBy:{kind:'name',name:'Responsible'},reason:''})).status,200)
  const bill=(await r.create<MaintenanceHistory>(path+'/maintenance',{requestId:randomUUID(),maintenanceDate:'2026-01-03',description:'Preserved invoice',invoiceTotal:'750',currency:'SEK'})).bills[0]
  const originalPath=`${path}/maintenance/${bill.id}/original`
  await r.create(originalPath,{extension:'.pdf',dataBase64:originalPdf.toString('base64')})
  const stays=await r.read<VehicleHistory>(path+'/history'),context=await r.read<BillContextHistory>(path+'/bill-context')
  const maintenance=await r.read<MaintenanceHistory>(path+'/maintenance'),original=await r.read<BillOriginalContent>(originalPath)
  await r.create(path+'/deadlines',insuranceInput())
  const completed:DeadlineInput={...insuranceInput(),action:'complete',expectedRevision:1,completionDate:'2026-11-01',facts:{kind:'insurance',company:'Renewed',policyNumber:'NEXT',startDate:'2026-11-01',deadline:'2027-12-19',premium:'1250.50',currency:'SEK'}}
  await r.create(path+'/deadlines',completed)
  await r.create(path+'/deadlines',{...completed,requestId:randomUUID(),expectedRevision:2,action:'correct',reason:'Correct insurer spelling',facts:{...completed.facts,company:'Corrected insurer'}})
  assert.deepEqual(await r.read(path+'/history'),stays,'record edits preserve every original vehicle stay and movement')
  assert.deepEqual(await r.read(path+'/bill-context'),context,'record edits preserve original project context and audit')
  assert.deepEqual(await r.read(path+'/maintenance'),maintenance,'insurance does not rewrite or mix maintenance totals')
  assert.deepEqual(await r.read(originalPath),original,'record edits preserve exact original bill bytes and ownership audit')
  assert.equal(original.dataBase64,originalPdf.toString('base64'))
 }finally{await r.cleanup()}
})
