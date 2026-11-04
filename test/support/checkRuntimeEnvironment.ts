import { loadRuntimeEnvironment } from '../../src/main/config/environment'
loadRuntimeEnvironment({ mode: 'test', packaged: false, projectDirectory: process.cwd(), resourcesDirectory: process.cwd() })
console.log('test runtime configuration accepted')
