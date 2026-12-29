/**
 * Some services send what a model thinks in front of its answer, between marks
 * such as <reasoning> and </reasoning>. Nobody should hear or read that.
 */

const MARKS = ['<reasoning>', '<think>', '<thinking>'];

/** Give it a reply piece by piece, as it comes. It gives back what is meant to be heard. */
export class Aloud {
  private held = '';
  private closing: string | null = null;
  private begun = false;

  push(text: string): string {
    if (this.begun) return text;
    this.held += text;
    for (;;) {
      if (this.closing) {
        const at = this.held.indexOf(this.closing);
        if (at < 0) {
          // The mark may come in two pieces.
          this.held = this.held.slice(-this.closing.length);
          return '';
        }
        this.held = this.held.slice(at + this.closing.length);
        this.closing = null;
      }
      const rest = this.held.trimStart();
      const mark = MARKS.find((m) => rest.startsWith(m));
      if (mark) {
        this.closing = mark.replace('<', '</');
        this.held = rest.slice(mark.length);
        continue;
      }
      // Nothing yet, or perhaps half a mark.
      if (MARKS.some((m) => m.startsWith(rest))) return '';
      this.begun = true;
      return rest;
    }
  }
}

export const aloud = (text: string): string => new Aloud().push(text);
