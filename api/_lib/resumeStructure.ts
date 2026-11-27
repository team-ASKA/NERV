/**
 * Resume text → structured record, for the API runtime.
 *
 * The deterministic heading parser always runs and is merged under the model's
 * output, so a model outage degrades the parse instead of failing it. Shared by
 * `/api/resume/parse` (client-extracted text) and the in-process ingestion path
 * (`inlineIngest`) used when no queue/worker is deployed.
 */

import { completeReply, hasAnyProvider } from './llm.js';
import { chunkResume, mergeParsed, regexExtract, type ParsedResume } from './resume.js';

export const STRUCTURE_SYSTEM = `You extract structured data from one section of a resume. Output ONLY a single minified JSON object, no prose, no code fences. Use this exact shape:
{"name":string,"title":string,"summary":string,"skills":string[],"projects":string[],"achievements":string[],"experience":string[],"education":string[]}

Rules:
- Use "" or [] when a field is absent from THIS text. Never invent data, never carry over examples.
- Infer categories even without explicit headings: something built or shipped is a project; an internship, freelance or salaried role is experience; a quantified result, rank or award is an achievement.
- skills: short tokens ("React", "PostgreSQL"), not sentences.
- projects / experience / achievements: one concise line each, e.g. "Project Name — what it does and the stack".
- education: "Degree in Field, Institution (Year)".
- Output nothing outside the JSON object.`;

/** Extract the first balanced JSON object from a possibly-decorated string. */
export function extractJsonObject(raw: string): Partial<ParsedResume> | null {
  const fenced = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
  const start = fenced.indexOf('{');
  const end = fenced.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(fenced.slice(start, end + 1));
    return parsed && typeof parsed === 'object' ? (parsed as Partial<ParsedResume>) : null;
  } catch {
    return null;
  }
}

export async function parseResumeChunk(chunk: string, index: number, total: number): Promise<Partial<ParsedResume> | null> {
  const position =
    total > 1 ? `This is part ${index + 1} of ${total} of one resume. Extract only what appears here.\n\n` : '';
  const user = `${position}Resume text:\n"""\n${chunk}\n"""\n\nReturn the JSON object now.`;
  try {
    const { text } = await completeReply(STRUCTURE_SYSTEM, user, { temperature: 0.1, maxTokens: 1500 });
    return text ? extractJsonObject(text) : null;
  } catch (err) {
    console.warn(`[resume] chunk ${index + 1}/${total} failed:`, (err as Error)?.message);
    return null;
  }
}

export interface StructureOutcome {
  parsed: ParsedResume;
  source: 'model' | 'partial' | 'heuristic';
  chunks: number;
}

export async function structureResumeText(rawText: string): Promise<StructureOutcome> {
  const baseline = regexExtract(rawText);
  if (!hasAnyProvider()) return { parsed: baseline, source: 'heuristic', chunks: 0 };

  const chunks = chunkResume(rawText);
  if (chunks.length === 0) return { parsed: baseline, source: 'heuristic', chunks: 0 };

  const results = await Promise.all(chunks.map((chunk, i) => parseResumeChunk(chunk, i, chunks.length)));
  const parts = results.filter(Boolean) as Array<Partial<ParsedResume>>;
  if (parts.length === 0) return { parsed: baseline, source: 'heuristic', chunks: chunks.length };

  return {
    parsed: mergeParsed(...parts, baseline),
    source: parts.length === chunks.length ? 'model' : 'partial',
    chunks: chunks.length,
  };
}
