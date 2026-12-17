import type { ChapterContent } from '../content/schema'

export interface StudyView {
  /** Short framing shown before the recall dump: the authored preview, else the summary's first paragraph. */
  preview: string
  /** True when the full summary says more than the preview, so a "Show full summary" toggle is worth showing. */
  hasMore: boolean
  /** Full summary and key ideas open by default: once the chapter has been recalled at least once. */
  open: boolean
}

export function firstParagraph(text: string): string {
  return text.trim().split(/\n\s*\n/)[0].trim()
}

/**
 * What the Study tab shows (spec 6.3). Before the recall dump: a short preview plus the
 * pre-reading questions, with the full summary one tap away. After any recall attempt on
 * the chapter (the dump or a later check), everything is open.
 */
export function studyView(content: Pick<ChapterContent, 'preview' | 'summary'>, recalled: boolean): StudyView {
  const preview = content.preview?.trim() || firstParagraph(content.summary)
  return { preview, hasMore: preview !== content.summary.trim(), open: recalled }
}
