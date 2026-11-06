// External camera seam. Pixels are independently generated QR matrices; decoding,
// identity resolution and all HTTP writes execute in the application unchanged.
(() => {
  const state = { code: 'HTTP-12', permission: 'granted', tracks: [] }
  window.phoneCameraFixture = state
  Object.defineProperty(window, 'BarcodeDetector', { value: undefined, configurable: true })
  Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async () => {
    if (state.permission === 'denied') throw new DOMException('Fixture permission denied', 'NotAllowedError')
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 400
    const ctx = canvas.getContext('2d'), qr = window.phoneQrMatrices[state.code]
    ctx.fillStyle = 'white'; ctx.fillRect(0, 0, 400, 400)
    if (qr) {
      const scale = Math.floor(360 / (qr.size + 8)), offset = Math.floor((400 - qr.size * scale) / 2)
      ctx.fillStyle = 'black'
      qr.data.forEach((v, i) => { if (v) ctx.fillRect(offset + i % qr.size * scale, offset + Math.floor(i / qr.size) * scale, scale, scale) })
    }
    const stream = canvas.captureStream(10)
    const timer = setInterval(() => { ctx.fillStyle = 'white'; ctx.fillRect(0, 0, 1, 1) }, 80)
    stream.getTracks().forEach(track => track.addEventListener('ended', () => clearInterval(timer)))
    state.tracks.push(...stream.getTracks())
    return stream
  } })
})()
