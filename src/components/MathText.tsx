/**
 * Zero-dependency, CSP-clean inline & display math renderer for IMU-CET / PCM formulas.
 * Supports $...$, $$...$$, \frac{a}{b}, \sqrt{x}, ^{...}, _{...}, Greek letters, and common math operators
 * using pure Tailwind classes (no inline styles, no heavy KaTeX bundle).
 */
import { Fragment, type ReactNode } from 'react';
import { cn } from '../lib/cn';

const SYMBOLS: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', epsilon: 'ε', zeta: 'ζ', eta: 'η',
  theta: 'θ', Theta: 'Θ', lambda: 'λ', Lambda: 'Λ', mu: 'μ', nu: 'ν', pi: 'π', Pi: 'Π',
  rho: 'ρ', sigma: 'σ', Sigma: 'Σ', tau: 'τ', phi: 'φ', Phi: 'Φ', psi: 'ψ', omega: 'ω', Omega: 'Ω',
  times: '×', cdot: '·', div: '÷', pm: '±', mp: '∓', neq: '≠', le: '≤', leq: '≤', ge: '≥', geq: '≥',
  approx: '≈', equiv: '≡', propto: '∝', infty: '∞', to: '→', rightarrow: '→', leftarrow: '←',
  Rightarrow: '⇒', Leftarrow: '⇐', degree: '°', circ: '°', partial: '∂', nabla: '∇',
  int: '∫', sum: '∑', prod: '∏', angle: '∠', perp: '⊥', parallel: '∥', therefore: '∴', because: '∵',
  sin: 'sin', cos: 'cos', tan: 'tan', cot: 'cot', sec: 'sec', csc: 'csc', log: 'log', ln: 'ln', lim: 'lim',
};

function readGroup(src: string, start: number): [string, number] {
  let i = start;
  while (i < src.length && src[i] === ' ') i++;
  if (i >= src.length) return ['', i];
  if (src[i] === '{') {
    let depth = 1;
    let j = i + 1;
    while (j < src.length && depth > 0) {
      if (src[j] === '{') depth++;
      else if (src[j] === '}') depth--;
      j++;
    }
    return [src.slice(i + 1, j - 1), j];
  }
  if (src[i] === '\\') {
    let j = i + 1;
    while (j < src.length && /[a-zA-Z]/.test(src[j]!)) j++;
    return [src.slice(i, j), j];
  }
  return [src[i]!, i + 1];
}

function renderExpr(expr: string, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  let i = 0;
  let buf = '';
  let k = 0;
  const flush = () => {
    if (buf) {
      out.push(<Fragment key={`${keyPrefix}-t-${k++}`}>{buf}</Fragment>);
      buf = '';
    }
  };

  while (i < expr.length) {
    const ch = expr[i]!;
    if (ch === '\\') {
      let j = i + 1;
      while (j < expr.length && /[a-zA-Z]/.test(expr[j]!)) j++;
      const cmd = expr.slice(i + 1, j);
      if (cmd === 'frac') {
        flush();
        const [num, afterNum] = readGroup(expr, j);
        const [den, afterDen] = readGroup(expr, afterNum);
        out.push(
          <span key={`${keyPrefix}-f-${k++}`} className="mx-0.5 inline-flex flex-col items-center align-middle leading-none">
            <span className="border-b border-current px-1 pb-0.5 text-[0.82em]">{renderExpr(num, `${keyPrefix}-fn-${k}`)}</span>
            <span className="px-1 pt-0.5 text-[0.82em]">{renderExpr(den, `${keyPrefix}-fd-${k}`)}</span>
          </span>,
        );
        i = afterDen;
        continue;
      }
      if (cmd === 'sqrt') {
        flush();
        const [inner, next] = readGroup(expr, j);
        out.push(
          <span key={`${keyPrefix}-r-${k++}`} className="inline-flex items-baseline">
            <span className="mr-px">√</span>
            <span className="border-t border-current px-0.5">{renderExpr(inner, `${keyPrefix}-ri-${k}`)}</span>
          </span>,
        );
        i = next;
        continue;
      }
      if (cmd === 'vec' || cmd === 'bar' || cmd === 'hat' || cmd === 'text' || cmd === 'mathrm') {
        flush();
        const [inner, next] = readGroup(expr, j);
        out.push(
          <span key={`${keyPrefix}-d-${k++}`} className={cmd === 'text' || cmd === 'mathrm' ? 'font-sans not-italic' : 'font-semibold'}>
            {cmd === 'bar' ? <span className="border-t border-current">{renderExpr(inner, `${keyPrefix}-di-${k}`)}</span> : renderExpr(inner, `${keyPrefix}-di-${k}`)}
          </span>,
        );
        i = next;
        continue;
      }
      if (cmd && SYMBOLS[cmd]) {
        buf += SYMBOLS[cmd];
        i = j;
        continue;
      }
      if (cmd === '' && j < expr.length) {
        buf += expr[j]!;
        i = j + 1;
        continue;
      }
      buf += cmd;
      i = j;
      continue;
    }

    if (ch === '^' || ch === '_') {
      flush();
      const [inner, next] = readGroup(expr, i + 1);
      if (ch === '^' && (inner === '\\circ' || inner === '\\degree')) {
        buf += '°';
      } else if (ch === '^') {
        out.push(<sup key={`${keyPrefix}-p-${k++}`} className="text-[0.75em] leading-none">{renderExpr(inner, `${keyPrefix}-pi-${k}`)}</sup>);
      } else {
        out.push(<sub key={`${keyPrefix}-s-${k++}`} className="text-[0.75em] leading-none">{renderExpr(inner, `${keyPrefix}-si-${k}`)}</sub>);
      }
      i = next;
      continue;
    }

    if (ch === '{' || ch === '}') {
      i++;
      continue;
    }

    buf += ch === '-' ? '−' : ch;
    i++;
  }
  flush();
  return out;
}

/** Renders plain text seamlessly with inline `$...$` or block `$$...$$` LaTeX expressions. */
export function MathText({ text, className }: { text: string; className?: string }) {
  if (!text) return null;
  if (!text.includes('$') && !text.includes('\\frac') && !text.includes('\\sqrt')) {
    return <span className={className}>{text}</span>;
  }

  const parts: ReactNode[] = [];
  const regex = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let last = 0;
  let idx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) {
      parts.push(<Fragment key={`p-${idx++}`}>{text.slice(last, match.index)}</Fragment>);
    }
    const blockExpr = match[1];
    const inlineExpr = match[2];
    if (blockExpr !== undefined) {
      parts.push(
        <span key={`b-${idx++}`} className="my-1.5 block rounded-lg border border-border bg-primary/50 px-3 py-2 text-center font-mono text-[0.95em] text-white">
          {renderExpr(blockExpr.trim(), `b-${idx}`)}
        </span>,
      );
    } else if (inlineExpr !== undefined) {
      parts.push(
        <span key={`i-${idx++}`} className="font-mono text-[0.95em] tracking-[-0.01em]">
          {renderExpr(inlineExpr.trim(), `i-${idx}`)}
        </span>,
      );
    }
    last = regex.lastIndex;
  }

  if (last < text.length) {
    parts.push(<Fragment key={`tail-${idx}`}>{text.slice(last)}</Fragment>);
  }

  return <span className={className}>{parts}</span>;
}

export function QuestionMedia({ imageUrl, className }: { imageUrl?: string | null; className?: string }) {
  if (!imageUrl) return null;
  return (
    <div className={cn('mt-3 overflow-hidden rounded-xl border border-border bg-primary/40 p-2', className)}>
      <img
        src={imageUrl}
        alt="Question diagram"
        loading="lazy"
        className="mx-auto max-h-64 w-auto rounded-lg object-contain"
      />
    </div>
  );
}
