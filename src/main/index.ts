import { app, shell, BrowserWindow } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { pathToFileURL } from 'node:url'
import { DesktopSessions } from './auth/desktopSessions'
import { closeDb, initDb } from './db/connection'
import { maybeSeedFromMasterInventory } from './db/maybeSeed'
import { registerDataHandlers } from './ipc/dataHandlers'
import { loadRuntimeEnvironment } from './config/environment'

loadRuntimeEnvironment({
  mode: import.meta.env.MODE,
  packaged: app.isPackaged,
  projectDirectory: app.getAppPath(),
  resourcesDirectory: process.resourcesPath
})

if (import.meta.env.MODE === 'test') {
  app.setPath('userData', process.env.DIGINEXT_TEST_PROFILE_DIRECTORY!)
  app.setPath('documents', process.env.DIGINEXT_TEST_DOCUMENTS_DIRECTORY!)
}

if (process.platform === 'linux') {
  app.commandLine.appendSwitch('no-sandbox')
  app.commandLine.appendSwitch('disable-gpu')
  app.commandLine.appendSwitch('disable-gpu-compositing')
  app.commandLine.appendSwitch('disable-software-rasterizer')
  app.commandLine.appendSwitch('disable-dev-shm-usage')
  app.disableHardwareAcceleration()
}

const sessions = new DesktopSessions()

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    autoHideMenuBar: true,
    icon: join(__dirname, '../../resources/icon.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  const developmentUrl = is.dev ? process.env['ELECTRON_RENDERER_URL'] : undefined
  const rendererFile = join(__dirname, '../renderer/index.html')
  sessions.registerWindow(mainWindow.webContents, developmentUrl || pathToFileURL(rendererFile).href)
  if (developmentUrl) mainWindow.loadURL(developmentUrl)
  else mainWindow.loadFile(rendererFile)
}

app.whenReady().then(async () => {
  electronApp.setAppUserModelId('com.diginext.inventory')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  try {
    const db = await initDb()

    await maybeSeedFromMasterInventory(db)

    registerDataHandlers(db, sessions)

    createWindow()
  } catch (error) {
    const { dialog } = await import('electron')
    dialog.showErrorBox('Startup Error', `Failed to initialize: ${error instanceof Error ? error.message : String(error)}`)
    app.quit()
  }

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  closeDb()
})
