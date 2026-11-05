import type { IpcMainInvokeEvent, WebContents } from 'electron'
import { verifySession } from './verifySession'

const NOT_AUTHORIZED = 'Not authorized — a valid session in the trusted app window is required.'

function documentUrl(value: string): string {
  const url = new URL(value)
  url.hash = ''
  return url.href
}

/** Bind verified staff sessions to an approved main frame, never to caller-supplied identity. */
export class DesktopSessions {
  private readonly documents = new WeakMap<WebContents, string>()
  private readonly tokens = new WeakMap<WebContents, string>()
  private readonly revisions = new WeakMap<WebContents, number>()

  private invalidate(contents: WebContents): number {
    this.tokens.delete(contents)
    const revision = (this.revisions.get(contents) ?? 0) + 1
    this.revisions.set(contents, revision)
    return revision
  }

  registerWindow(contents: WebContents, url: string): void {
    this.documents.set(contents, documentUrl(url))
    contents.on('did-start-navigation', (details) => {
      if (details.isMainFrame && !details.isSameDocument) this.invalidate(contents)
    })
    contents.on('render-process-gone', () => this.invalidate(contents))
    contents.once('destroyed', () => { this.invalidate(contents); this.documents.delete(contents) })
  }

  private requireTrustedSender(event: IpcMainInvokeEvent): void {
    const expected = this.documents.get(event.sender)
    const frame = event.senderFrame
    if (!expected || event.sender.isDestroyed() || !frame ||
        frame.processId !== event.sender.mainFrame.processId || frame.routingId !== event.sender.mainFrame.routingId ||
        documentUrl(frame.url) !== expected || documentUrl(event.sender.getURL()) !== expected) {
      throw new Error(NOT_AUTHORIZED)
    }
  }

  async verify(event: IpcMainInvokeEvent, token: string): Promise<boolean> {
    this.requireTrustedSender(event)
    const revision = this.invalidate(event.sender)
    if (!(await verifySession(token))) return false
    this.requireTrustedSender(event)
    if (this.revisions.get(event.sender) !== revision) return false
    this.tokens.set(event.sender, token)
    return true
  }

  clear(event: IpcMainInvokeEvent): void {
    this.requireTrustedSender(event)
    this.invalidate(event.sender)
  }

  async requireSession(event: IpcMainInvokeEvent): Promise<string> {
    this.requireTrustedSender(event)
    const token = this.tokens.get(event.sender)
    const revision = this.revisions.get(event.sender)
    if (!token || !(await verifySession(token))) {
      if (this.revisions.get(event.sender) === revision) this.invalidate(event.sender)
      throw new Error(NOT_AUTHORIZED)
    }
    this.requireTrustedSender(event)
    if (this.revisions.get(event.sender) !== revision || this.tokens.get(event.sender) !== token) throw new Error(NOT_AUTHORIZED)
    return token
  }
}
