import { readFileSync, statSync } from 'node:fs'
import { basename } from 'node:path'
import { MAX_WORKBOOK_BYTES, type WorkbookFile } from '../../shared/ipc'

/** Read only in trusted desktop main. HTTP receives a basename and original bytes. */
export function readWorkbookFile(filePath: string): WorkbookFile {
  try {
    const stat = statSync(filePath)
    if (!stat.isFile() || stat.size === 0 || stat.size > MAX_WORKBOOK_BYTES) {
      throw new Error('Choose a workbook up to 64 MB.')
    }
    const bytes = readFileSync(filePath)
    if (bytes.length === 0 || bytes.length > MAX_WORKBOOK_BYTES) throw new Error('Choose a workbook up to 64 MB.')
    return { fileName: basename(filePath), dataBase64: bytes.toString('base64') }
  } catch (error) {
    if (error instanceof Error && error.message === 'Choose a workbook up to 64 MB.') throw error
    const failure = new Error('Could not read the workbook. Check the file and try again.')
    // Preserve only the OS error code needed by the existing busy-file fallback.
    if (error && typeof error === 'object' && 'code' in error) Object.assign(failure, { code: error.code })
    throw failure
  }
}
