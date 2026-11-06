import { app, BrowserWindow } from 'electron'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { join, basename } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readBillOriginal } from '../service/billOriginalClient'
import type { BillOriginal } from '../../shared/ipc'

/** A verified original opens without exposing privileged APIs or navigating the app. */
export async function openBillOriginal(token: string, vehicleId: number, billId: number): Promise<BillOriginal | null> {
  const original = await readBillOriginal(token, vehicleId, billId)
  if (!original) return null
  const directory = await mkdtemp(join(app.getPath('temp'), 'diginext-bill-original-'))
  let viewer: BrowserWindow | undefined
  try {
    const filename = join(directory, `original${original.extension}`)
    await writeFile(filename, Buffer.from(original.dataBase64, 'base64'), { mode: 0o600, flag: 'wx' })
    viewer = new BrowserWindow({ width: 900, height: 800, title: 'Original bill', webPreferences: {
      sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, partition: `original-${basename(directory)}`
    } })
    const allowedFile = pathToFileURL(filename).href
    viewer.webContents.session.webRequest.onBeforeRequest((details, callback) => {
      callback({ cancel: details.url !== allowedFile && !details.url.startsWith('chrome-extension:') && !details.url.startsWith('blob:') && !details.url.startsWith('data:') })
    })
    viewer.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    viewer.webContents.on('will-navigate', event => event.preventDefault())
    viewer.webContents.on('will-attach-webview', event => event.preventDefault())
    viewer.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
    viewer.webContents.session.setPermissionCheckHandler(() => false)
    viewer.webContents.session.on('will-download', event => event.preventDefault())
    viewer.once('closed', () => { void rm(directory, { recursive: true, force: true }).catch(() => { /* owned private temporary copy remains if OS cleanup fails */ }) })
    await viewer.loadFile(filename)
    const { dataBase64: _bytes, ...metadata } = original
    return metadata
  } catch (error) {
    viewer?.destroy()
    await rm(directory, { recursive: true, force: true })
    throw error
  }
}
