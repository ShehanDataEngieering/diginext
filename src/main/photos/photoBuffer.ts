export interface WorkbookPhoto {
  buffer: Buffer
  extension: 'jpeg' | 'png' | 'gif'
}

/** Workbook builders receive authenticated object reads from their caller. */
export type WorkbookPhotoReader = (reference: string) => Promise<WorkbookPhoto | null>
