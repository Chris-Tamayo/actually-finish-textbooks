const CLOZE = /\{\{c\d+::(.+?)(?:::(.+?))?\}\}/g

/** Front of a cloze card: the hidden part becomes [...] (or [hint]). */
export function clozeFront(text: string): string {
  return text.replace(CLOZE, (_m, _answer, hint) => `**[${hint ?? '…'}]**`)
}

/** Back of a cloze card: the hidden part is shown and emphasized. */
export function clozeBack(text: string): string {
  return text.replace(CLOZE, (_m, answer) => `**${answer}**`)
}

/** Markdown for the two sides of a card. Cloze cards hide their {{c1::...}} parts on the front. */
export function cardSides(card: { type: string; front: string; back: string }): { front: string; back: string } {
  if (card.type === 'cloze') {
    const extra = card.back.trim()
    return { front: clozeFront(card.front), back: clozeBack(card.front) + (extra ? `\n\n---\n\n${extra}` : '') }
  }
  return { front: card.front, back: card.back }
}

/** Plain-words name of each card type, shown on cards and in the card form. */
export const CARD_TYPE_LABEL: Record<string, string> = {
  basic: 'Question',
  cloze: 'Fill in the blank',
  code: 'Code',
  compare: 'Compare',
}

export const cardTypeLabel = (type: string): string => CARD_TYPE_LABEL[type] ?? type
