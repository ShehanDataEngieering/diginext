import { useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'

export function Camera({ onCode, onStop }: { onCode: (code: string) => void; onStop: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const callback = useRef(onCode)
  callback.current = onCode
  const [error, setError] = useState('')
  useEffect(() => {
    let disposed = false, frame = 0
    let stream: MediaStream | undefined
    const stop = () => {
      disposed = true
      cancelAnimationFrame(frame)
      stream?.getTracks().forEach(t => t.stop())
    }
    const leave = () => { stop(); onStop() }
    const visibility = () => { if (document.hidden) leave() }
    addEventListener('pagehide', leave)
    document.addEventListener('visibilitychange', visibility)
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })
    const decode = () => {
      if (disposed) return
      const v = video.current
      if (v && v.readyState >= 2 && v.videoWidth && context) {
        const scale = Math.min(1, 720 / v.videoWidth)
        canvas.width = Math.round(v.videoWidth * scale); canvas.height = Math.round(v.videoHeight * scale)
        context.drawImage(v, 0, 0, canvas.width, canvas.height)
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
        const result = jsQR(pixels.data, pixels.width, pixels.height)
        if (result?.data) { stop(); callback.current(result.data); return }
      }
      frame = requestAnimationFrame(decode)
    }
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia || !context) throw new Error('unavailable')
        const acquired = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
        if (disposed) { acquired.getTracks().forEach(t => t.stop()); return }
        stream = acquired
        acquired.getVideoTracks().forEach(t => t.addEventListener('ended', () => {
          if (!disposed) { stop(); setError('Camera access ended. Check permission and start again.') }
        }))
        if (video.current) { video.current.srcObject = acquired; await video.current.play() }
        if (!disposed) decode()
      } catch (e) {
        if (disposed) return
        stop()
        setError(e instanceof DOMException && e.name === 'NotAllowedError' ? 'Camera permission denied. Allow camera access in browser settings and start again.' : 'Camera unavailable. Check HTTPS, camera access and browser settings.')
      }
    })()
    return () => { stop(); removeEventListener('pagehide', leave); document.removeEventListener('visibilitychange', visibility) }
  }, [onStop])
  return <section aria-label="Camera scanner"><video ref={video} muted playsInline aria-label="Camera preview" />{error && <p role="alert">{error}</p>}<button onClick={onStop}>Stop camera</button></section>
}
