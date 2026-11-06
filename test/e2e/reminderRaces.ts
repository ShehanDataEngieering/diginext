import { test } from 'node:test'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { expect } from 'playwright/test'
import { launchTestDesktop } from '../support/desktop'
import { signInDesktop } from '../support/desktopAuthorization'
import { createTestAccount } from '../support/authAccount'
import { prepareReminderDatabase } from '../support/reminders'

test('native late real reads cannot overwrite accepted deadline or designation saves',{timeout:240000},async()=>{
  const d=await launchTestDesktop({reminderOwner:true,prepareDatabase:prepareReminderDatabase})
  let staff:Awaited<ReturnType<typeof createTestAccount>>|undefined
  let directoryReplies=0
  let suffix='',release=()=>{},reached=()=>{},flushed=()=>{}
  let atGate=Promise.resolve(),atFlush=Promise.resolve()
  const arm=(path:string)=>{suffix=path;atGate=new Promise<void>(r=>{reached=r});atFlush=new Promise<void>(r=>{flushed=r});return new Promise<void>(r=>{release=r})}
  let gate=Promise.resolve()
  const proxy=createServer(async(request,response)=>{
    try{
      const chunks:Buffer[]=[];for await(const c of request)chunks.push(Buffer.from(c))
      const upstream=await fetch(d.service.url+request.url,{method:request.method,headers:{Authorization:request.headers.authorization??'','Content-Type':'application/json'},body:chunks.length?Buffer.concat(chunks):undefined})
      const bytes=Buffer.from(await upstream.arrayBuffer())
      const held=request.method==='GET'&&suffix!==''&&request.url?.endsWith(suffix)
      if(held){suffix='';reached();await gate}
      response.writeHead(upstream.status,{'Content-Type':'application/json'});response.end(bytes,()=>{if(request.method==='GET'&&request.url==='/v1/users')directoryReplies++;if(held)flushed()})
    }catch{response.writeHead(502).end()}
  })
  try{
    staff=await createTestAccount();d.protectSecret(staff.password)
    await signInDesktop(d)
    await d.page.evaluate(async()=>{
      const v=await window.api.vehicles.create({registrationNumber:'LATE30',vehicleType:'Van',owner:'Diginext'})
      await window.api.deadlines.save(v.id,{requestId:crypto.randomUUID(),expectedRevision:0,action:'record',completionDate:null,reason:'',facts:{kind:'inspection',deadline:'2026-11-01'}})
    })
    await new Promise<void>(r=>proxy.listen(0,'127.0.0.1',r));const address=proxy.address();if(!address||typeof address==='string')throw new Error('No owned proxy address')
    await d.electron.evaluate((_e,url)=>{process.env.DIGINEXT_SERVICE_URL=url},`http://127.0.0.1:${address.port}`)
    await d.page.getByRole('button',{name:'Vehicles',exact:true}).click();await d.page.getByRole('button',{name:'LATE30',exact:true}).click()
    await expect(d.page.getByRole('button',{name:'Complete inspection',exact:true})).toBeVisible()
    gate=arm('/deadlines');await d.page.getByRole('button',{name:'Refresh records',exact:true}).click()
    await Promise.race([atGate,delay(15000).then(()=>{throw new Error('Real deadline read did not reach gate')})])
    await d.page.getByRole('button',{name:'Complete inspection',exact:true}).click();const form=d.page.getByRole('dialog',{name:'Complete inspection',exact:true})
    await form.getByLabel('Official inspection deadline',{exact:true}).fill('2029-01-03');await form.getByLabel('Completion date',{exact:true}).fill('2026-11-01')
    await form.getByRole('button',{name:'Save record',exact:true}).click();await expect(form).not.toBeVisible()
    release();await atFlush;await delay(300)
    await expect(d.page.getByTestId('inspection-current'),'late record read must not replace accepted completion').toHaveText('2029-01-03 / Completed: 2026-11-01')
    await d.page.getByRole('button',{name:'Settings',exact:true}).click();await expect(d.page.getByLabel('Reminder maintainer account',{exact:true})).toBeVisible()
    gate=arm('/v1/reminder-authority');await d.page.getByRole('button',{name:'Refresh reminder authority',exact:true}).click()
    await Promise.race([atGate,delay(15000).then(()=>{throw new Error('Real authority read did not reach gate')})])
    await d.page.getByLabel('Reminder maintainer account',{exact:true}).selectOption(staff.id)
    await d.page.getByRole('button',{name:'Appoint reminder maintainer',exact:true}).click()
    const remove=d.page.getByRole('button',{name:`Remove reminder maintainer ${staff.email}`,exact:true})
    await expect(remove).toBeVisible();const previousDirectoryReplies=directoryReplies;release();await atFlush
    // The authority refresh then loads the real account directory. Wait for that
    // downstream HTTP response too, before checking the accepted UI state.
    await expect.poll(()=>directoryReplies,{timeout:15000}).toBeGreaterThan(previousDirectoryReplies)
    await delay(300)
    await expect(remove,'late authority read must not replace accepted appointment').toBeVisible()
  }catch(e){throw d.redact(e)}finally{release();try{await d.cleanup()}finally{try{await staff?.cleanup()}finally{await new Promise<void>(r=>{proxy.closeAllConnections();proxy.close(()=>r())})}}}
})
