const CLOZE = /\{\{c\d+::(.+?)(?:::(.+?))?\}\}/g

/** Front of a cloze card: the hidden part becomes [...] (or [hint]). */
export function clozeFront(text: string): string {
  return text.replace(CLOZE, (_m, _answer, hint) => `**[${hint ?? '…'}]**`)
}

/** Back of a cloze card: the hidden part is shown and emphasized. */
export function clozeBack(text: string): string {
  return text.replace(CLOZE, (_m, answer) => `**${answer}**`)
}
