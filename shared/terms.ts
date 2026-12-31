/**
 * Names that are heard as words which nobody at sea would say. A student who
 * said the right thing must not lose marks for it. Seen from Amazon Transcribe
 * on 30 December 2026; a word list of its own did not change what it wrote.
 */
const MISHEARD: ReadonlyArray<[RegExp, string]> = [[/\bmar\s?pole?s?\b/gi, 'MARPOL'], [/\bsolas\b/gi, 'SOLAS'], [/\bstcw\b/gi, 'STCW']];

export const asWritten = (text: string): string => MISHEARD.reduce((t, [wrong, right]) => t.replace(wrong, right), text);
