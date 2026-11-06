import { useId, useState } from 'react'
import { BILL_ORIGINAL_MIME, MAX_PHOTO_BYTES } from '@shared/ipc'
import { Button } from './ui/button'
import { operationErrorMessage } from '@/lib/errors'

export function OriginalBillField({ disabled, selected, onSelect }: { disabled: boolean; selected: string; onSelect: (path: string) => void }): React.JSX.Element {
  const inputId = useId()
  const [error, setError] = useState<string | null>(null)
  function choose(file?: File): void {
    if (!file || disabled) return
    setError(null)
    const extension = '.' + file.name.split('.').at(-1)?.toLowerCase()
    if (!Object.hasOwn(BILL_ORIGINAL_MIME, extension) || !file.size || file.size > MAX_PHOTO_BYTES) { setError('Choose an original PDF, JPG, PNG, GIF, WEBP or BMP bill up to 8 MB.'); return }
    const path = window.api.photos.pathForFile(file)
    if (!path) { setError('This file has no trusted desktop path. Browse for a local original bill.'); return }
    onSelect(path)
  }
  return <div onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); choose(e.dataTransfer.files[0]) }} className="rounded border p-3">
    <label htmlFor={inputId}>Original bill (optional)</label>
    <input id={inputId} type="file" aria-label="Original bill (optional)" accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,.bmp" disabled={disabled} onChange={e => { choose(e.target.files?.[0]); e.target.value = '' }} />
    <p>Browse or drop an original, up to 8 MB. {selected && `Selected: ${selected.split(/[\\/]/).at(-1)}`}</p>
    {selected && <Button disabled={disabled} variant="outline" onClick={() => onSelect('')}>Remove selection</Button>}
    {error && <p role="alert">{error}</p>}
  </div>
}

export function BillOriginal({ vehicleId, billId }: { vehicleId: number; billId: number }): React.JSX.Element {
  const [attach, setAttach] = useState(false)
  const [path, setPath] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  async function reopen(): Promise<void> {
    setMessage(null); setLoading(true)
    try {
      const original = await window.api.billOriginals.open(vehicleId, billId)
      setAttach(original === null)
      setMessage(original ? 'Original bill opened.' : 'No original bill attached.')
    } catch (e) { setMessage(operationErrorMessage(e)) } finally { setLoading(false) }
  }
  async function saveOriginal(): Promise<void> {
    setLoading(true); setMessage(null)
    try { await window.api.billOriginals.upload(vehicleId, billId, path); setAttach(false); setPath(''); setMessage('Original bill attached.') }
    catch (e) { setMessage(operationErrorMessage(e)) } finally { setLoading(false) }
  }
  return <div><Button disabled={loading} variant="outline" onClick={reopen}>Open original bill</Button>{message && <p role="alert">{message}</p>}{attach && <><OriginalBillField disabled={loading} selected={path} onSelect={setPath} /><Button disabled={loading || !path} onClick={saveOriginal}>Attach original bill</Button></>}</div>
}
