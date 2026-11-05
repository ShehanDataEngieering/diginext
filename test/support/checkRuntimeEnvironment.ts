import { loadTrustedRuntimeEnvironment } from '../../src/main/config/trustedEnvironment'
loadTrustedRuntimeEnvironment({ mode: 'test', packaged: false, projectDirectory: process.cwd(), resourcesDirectory: process.cwd() })
console.log('test runtime configuration accepted')
