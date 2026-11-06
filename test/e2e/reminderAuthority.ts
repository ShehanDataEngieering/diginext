import assert from 'node:assert/strict'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { launchTestDesktop } from '../support/desktop'
import { createTestAccount } from '../support/authAccount'
import { prepareReminderDatabase } from '../support/reminders'

test('native appointment revocation ordinary denial and protected IPC follow verified sessions', {timeout:240000},async()=>{
  const d=await launchTestDesktop({reminderOwner:true,prepareDatabase:prepareReminderDatabase})
  const authRequests:string[]=[]
  d.page.on('response',response=>{const url=new URL(response.url());if(url.pathname.startsWith('/auth/v1/'))authRequests.push(`${response.request().method()} ${url.pathname} ${response.status()}`)})
  let phase='initial setup'
  let staff: Awaited<ReturnType<typeof createTestAccount>>|undefined
  try {
    staff=await createTestAccount(); d.protectSecret(staff.password)
    async function signInAs(email:string,password:string):Promise<void>{
      phase = email===d.email ? 'owner sign-in' : 'staff sign-in'
      await expect(d.page.getByRole('heading',{name:'Sign in to Inventory Manager',exact:true})).toBeVisible()
      await d.page.getByLabel('Email',{exact:true}).fill(email);await d.page.getByLabel('Password',{exact:true}).fill(password)
      await expect(d.page.getByLabel('Email',{exact:true})).toHaveValue(email)
      await expect(d.page.getByLabel('Password',{exact:true})).toHaveValue(password)
      authRequests.push(phase)
      await d.page.getByRole('button',{name:'Sign In',exact:true}).click()
      await expect(d.page.getByRole('button',{name:'Vehicles',exact:true})).toBeVisible({timeout:30000})
    }
    async function ipcDenied():Promise<void>{
      const outcomes=await d.page.evaluate(async()=>{
        const result:string[]=[]
        for(const call of [()=>window.api.deadlines.history(1),()=>window.api.deadlines.save(1,{requestId:crypto.randomUUID(),expectedRevision:0,action:'record',completionDate:null,reason:'',facts:{kind:'inspection',deadline:'2027-01-01'}}),()=>window.api.reminders.authority(),()=>window.api.reminders.designate({requestId:crypto.randomUUID(),expectedRevision:0,subject:'00000000-0000-0000-0000-000000000000',active:true})])try{await call();result.push('allowed')}catch(e){result.push(String(e))}
        return result
      })
      for(const result of outcomes)assert.match(result,/Not authorized/,'every new IPC operation requires a verified trusted frame session')
    }
    await expect(d.page.getByLabel('Email',{exact:true})).toBeVisible()
    await ipcDenied()
    await signInAs(d.email,d.password)
    const v=await d.page.evaluate(()=>window.api.vehicles.create({registrationNumber:'CAP30',vehicleType:'Van',owner:'Diginext'}))
    await d.page.getByRole('button',{name:'Settings',exact:true}).click()
    await d.page.getByLabel('Reminder maintainer account',{exact:true}).selectOption(staff.id)
    await d.page.getByRole('button',{name:'Appoint reminder maintainer',exact:true}).click()
    await expect(d.page.getByRole('button',{name:`Remove reminder maintainer ${staff.email}`,exact:true})).toBeVisible()
    await d.page.getByRole('button',{name:'Sign Out',exact:true}).click()
    await expect(d.page.getByLabel('Email',{exact:true})).toBeVisible()
    await ipcDenied()
    await signInAs(staff.email,staff.password)
    await d.page.getByRole('button',{name:'Vehicles',exact:true}).click()
    await d.page.getByRole('button',{name:'CAP30',exact:true}).click()
    await expect(d.page.getByRole('button',{name:'Record inspection',exact:true})).toBeVisible()
    await d.page.getByRole('button',{name:'Record inspection',exact:true}).click()
    const form=d.page.getByRole('dialog',{name:'Record inspection',exact:true})
    await form.getByLabel('Official inspection deadline',{exact:true}).fill('2029-02-17')
    await form.getByRole('button',{name:'Save record',exact:true}).click();await expect(form).not.toBeVisible()
    const before=await d.page.evaluate(id=>window.api.deadlines.history(id),v.id)
    assert.equal(before.inspection.records[0].entryActor,staff.email)
    await d.page.getByRole('button',{name:'Sign Out',exact:true}).click()
    await signInAs(d.email,d.password)
    await d.page.getByRole('button',{name:'Settings',exact:true}).click()
    await d.page.getByRole('button',{name:`Remove reminder maintainer ${staff.email}`,exact:true}).click()
    await expect(d.page.getByRole('button',{name:`Remove reminder maintainer ${staff.email}`,exact:true})).toHaveCount(0)
    await d.page.getByRole('button',{name:'Sign Out',exact:true}).click()
    await expect(d.page.getByLabel('Email',{exact:true})).toBeVisible()
    await signInAs(staff.email,staff.password)
    await d.page.getByRole('button',{name:'Vehicles',exact:true}).click();await d.page.getByRole('button',{name:'CAP30',exact:true}).click()
    await expect(d.page.getByRole('button',{name:'Complete inspection',exact:true})).toHaveCount(0)
    const denied=await d.page.evaluate(async id=>{try{await window.api.deadlines.save(id,{requestId:crypto.randomUUID(),expectedRevision:1,action:'correct',completionDate:null,reason:'Forged actor',facts:{kind:'inspection',deadline:'2030-01-01'}});return 'allowed'}catch(e){return String(e)}},v.id)
    assert.notEqual(denied,'allowed','revoked staff cannot bypass visible UI through typed IPC')
    assert.deepEqual((await d.page.evaluate(id=>window.api.deadlines.history(id),v.id)).inspection.records,before.inspection.records)
  }catch(e){const safe=d.redact(e);safe.message=`${phase}: ${safe.message}\nAuth metadata: ${authRequests.join('; ')}\nOwned UI: ${await d.page.locator('body').innerText()}`;throw safe}finally{try{await d.cleanup()}finally{await staff?.cleanup()}}
})
