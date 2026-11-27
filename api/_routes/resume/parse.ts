import type { VercelRequest, VercelResponse } from '@vercel/node';
import { hasAnyProvider } from '../../_lib/llm.js';
import { parseResumeChunk as parseChunk } from '../../_lib/resumeStructure.js';
import { requireUser } from '../../_lib/auth.js';
import { enforce } from '../../_lib/rateLimit.js';
import {
  chunkResume,
  isEmptyParse,
  mergeParsed,
  regexExtract,
  toResumeContext,
  type ParsedResume,
} from '../../_lib/resume.js';

/**
 * Server-side resume parser. The client sends text extracted from the PDF; we
 * split it into sections, ask the LLM (Groq → Gemini) for strict JSON per
 * chunk, merge the results, and return a normalized ResumeContext. No AI key
 * ever reaches the browser.
 *
 * Every failure path still returns 200 with a usable resume: a deterministic
 * heading/keyword extraction runs alongside the model and is merged underneath
 * it, so a model outage degrades quality rather than breaking the interview.
 */

/** Cap on stored raw text — enough for the evaluator, bounded for storage. */
const MAX_RAW = 60000;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // One request here fans out to one model call per resume chunk, so an open
  // endpoint multiplies an attacker's effort by the chunk count.
  const authedUser = await requireUser(req, res);
  if (!authedUser) return;

  if (!(await enforce(req, res, 'resumeParse', authedUser.uid))) return;

  const { text } = (req.body || {}) as { text?: string };
  if (!text || typeof text !== 'string' || text.trim().length < 20) {
    return res.status(400).json({ error: 'Resume text is required (min 20 chars).' });
  }

  const rawText = text.trim().slice(0, MAX_RAW);
  // Deterministic baseline — always computed, merged under the model output.
  const baseline = regexExtract(rawText);

  if (!hasAnyProvider()) {
    return res.status(200).json({
      resume: toResumeContext(baseline, rawText),
      degraded: true,
      source: 'heuristic',
      reason: 'No AI provider configured; used heading-based extraction.',
    });
  }

  const chunks = chunkResume(rawText);
  if (chunks.length === 0) {
    return res.status(400).json({ error: 'Resume text is empty after trimming.' });
  }

  try {
    const results = await Promise.all(chunks.map((chunk, i) => parseChunk(chunk, i, chunks.length)));
    const modelParts = results.filter(Boolean) as Array<Partial<ParsedResume>>;

    if (modelParts.length === 0) {
      return res.status(200).json({
        resume: toResumeContext(baseline, rawText),
        degraded: true,
        source: 'heuristic',
        chunks: chunks.length,
        reason: 'The model returned no usable JSON; used heading-based extraction.',
      });
    }

    // Model output first (higher quality wins scalar fields), heuristics merged
    // underneath so items the model skipped are still available.
    const merged = mergeParsed(...modelParts, baseline);
    const empty = isEmptyParse(merged);

    return res.status(200).json({
      resume: toResumeContext(merged, rawText),
      degraded: empty,
      source: modelParts.length === chunks.length ? 'model' : 'partial',
      chunks: chunks.length,
      ...(empty ? { reason: 'Nothing extractable was found in this document.' } : {}),
    });
  } catch (err) {
    console.error('[resume/parse] error:', (err as Error)?.message);
    return res.status(200).json({
      resume: toResumeContext(baseline, rawText),
      degraded: true,
      source: 'heuristic',
      error: (err as Error)?.message,
    });
  }
}
