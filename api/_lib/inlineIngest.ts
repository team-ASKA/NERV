/**
 * In-process resume ingestion, for deployments with no queue and no worker
 * (local development, a single-machine demo).
 *
 * Same contract as the BullMQ path: the API claims a `resume_jobs` row, this
 * advances it through extracting → parsing → persisting → done/failed, and the
 * browser polls `/api/resume/job/:id` exactly as it would against the worker.
 * It runs after the HTTP response has been sent, so the upload never waits on
 * the parse.
 */

import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { admin, RESUME_BUCKET } from './supabaseAdmin.js';
import { countWords, isEmptyParse } from './resume.js';
import { structureResumeText } from './resumeStructure.js';
import { MAX_PDF_PAGES, SCANNED_WORD_FLOOR } from '../../shared/ingestion.js';

const MAX_STORED_RAW = 40_000;
const running = new Set<string>();

interface TextItem {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
}

interface PdfjsLike {
  getDocument(src: Record<string, unknown>): {
    promise: Promise<{
      numPages: number;
      getPage(n: number): Promise<{ getTextContent(): Promise<{ items: unknown[] }>; cleanup(): void }>;
      destroy(): Promise<void>;
    }>;
  };
  GlobalWorkerOptions: { workerSrc: string };
}

let pdfjsPromise: Promise<PdfjsLike> | null = null;
function loadPdfjs(): Promise<PdfjsLike> {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const mod = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfjsLike;
      try {
        const require = createRequire(import.meta.url);
        // A file:// URL, not a path: on Windows a bare `C:\...` is rejected by the ESM loader.
        mod.GlobalWorkerOptions.workerSrc = pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs')).href;
      } catch {
        /* in-process fake worker */
      }
      return mod;
    })();
  }
  return pdfjsPromise;
}

/** Text layer → lines, rebuilt from glyph baselines (same idea as the worker). */
export async function extractPdfText(bytes: Uint8Array): Promise<{ text: string; pageCount: number; wordCount: number }> {
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
  }).promise;
  try {
    const pages: string[] = [];
    const n = Math.min(doc.numPages, MAX_PDF_PAGES);
    for (let p = 1; p <= n; p++) {
      const page = await doc.getPage(p);
      try {
        const content = await page.getTextContent();
        const items = (content.items as TextItem[])
          .filter((i) => typeof i.str === 'string' && i.str && Array.isArray(i.transform))
          .map((i) => ({
            str: i.str as string,
            x: Number(i.transform![4]),
            y: Number(i.transform![5]),
            w: Number(i.width ?? (i.str as string).length * 4),
            h: Number(i.height || 10),
          }));
        items.sort((a, b) => b.y - a.y || a.x - b.x);
        const rows: (typeof items)[] = [];
        for (const it of items) {
          const row = rows[rows.length - 1];
          if (row && Math.abs(row[0]!.y - it.y) <= Math.max(1.5, it.h * 0.5)) row.push(it);
          else rows.push([it]);
        }
        const lines = rows.map((row) => {
          row.sort((a, b) => a.x - b.x);
          let text = row[0]!.str;
          let cursor = row[0]!.x + row[0]!.w;
          for (const it of row.slice(1)) {
            const gap = (it.x - cursor) / Math.max(it.h, 1);
            text += gap > 2.5 ? `  ${it.str}` : gap > 0.18 && !text.endsWith(' ') && !it.str.startsWith(' ') ? ` ${it.str}` : it.str;
            cursor = it.x + it.w;
          }
          return text.trimEnd();
        });
        pages.push(lines.filter((l) => l.trim()).join('\n'));
      } finally {
        page.cleanup();
      }
    }
    const text = pages.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
    return { text, pageCount: doc.numPages, wordCount: countWords(text) };
  } finally {
    await doc.destroy().catch(() => undefined);
  }
}

async function setJob(jobId: string, patch: Record<string, unknown>): Promise<void> {
  await admin().from('resume_jobs').update({ ...patch, heartbeat_at: new Date().toISOString() }).eq('id', jobId);
}

async function readBytes(storagePath: string): Promise<Uint8Array> {
  const { data, error } = await admin().storage.from(RESUME_BUCKET).download(storagePath);
  if (error || !data) throw new Error('The uploaded file could not be read back from storage.');
  return new Uint8Array(await (data as Blob).arrayBuffer());
}

/** How many parsed resumes to keep per user (older ones are pruned). */
function resumesPerUser(): number {
  const n = Number(process.env.RESUMES_PER_USER);
  return Number.isInteger(n) && n > 0 ? n : 3;
}

/**
 * After a successful parse, mirror the worker's storage policy:
 *  - the source PDF is deleted unless RESUME_RETAIN_PDF=true. The structured
 *    parse and raw text are what the product reads; the original is personal
 *    data with no further reader. Re-uploading the same file re-uses the
 *    parse (same content hash), so nothing is lost.
 *  - only the newest RESUMES_PER_USER (default 3) resumes are kept, never
 *    the one just written. Sessions keep their own snapshot, so pruning a
 *    resume never changes an interview or a report.
 * Best-effort: a cleanup failure never fails a completed ingestion.
 */
async function tidyStorage(userId: string, keepId: string, storagePath: string): Promise<void> {
  const db = admin();
  try {
    if (process.env.RESUME_RETAIN_PDF !== 'true') {
      await db.storage.from(RESUME_BUCKET).remove([storagePath]);
    }
  } catch (err) {
    console.warn('[ingest] could not remove the source PDF:', (err as Error)?.message);
  }
  try {
    const { data } = await db
      .from('resumes')
      .select('id,created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    const stale = ((data ?? []) as Array<{ id: string }>)
      .slice(resumesPerUser())
      .map((r) => r.id)
      .filter((id) => id !== keepId);
    if (stale.length) {
      await db.from('resume_jobs').update({ resume_id: null }).in('resume_id', stale);
      await db.from('resumes').delete().in('id', stale);
    }
  } catch (err) {
    console.warn('[ingest] could not prune old resumes:', (err as Error)?.message);
  }
}

export interface InlineIngestInput {
  jobId: string;
  userId: string;
  contentHash: string;
  storagePath: string;
  filename: string;
}

/** Run one ingestion to a terminal state. Never throws. */
export async function runInlineIngest(input: InlineIngestInput): Promise<void> {
  if (running.has(input.jobId)) return;
  running.add(input.jobId);
  const db = admin();
  try {
    await setJob(input.jobId, { status: 'extracting', attempts: 1, error: null });
    const bytes = await readBytes(input.storagePath);
    const actual = createHash('sha256').update(bytes).digest('hex');
    if (actual !== input.contentHash) throw new Error('The uploaded file does not match its checksum. Please upload it again.');

    const { text, pageCount, wordCount } = await extractPdfText(bytes);
    if (wordCount < SCANNED_WORD_FLOOR) {
      throw new Error('This PDF has no readable text layer (it looks like a scan). Please upload a text-based PDF export.');
    }
    await setJob(input.jobId, { status: 'parsing', strategy: 'pdf_text', word_count: wordCount, page_count: pageCount });

    const { parsed, source } = await structureResumeText(text);
    if (isEmptyParse(parsed)) {
      throw new Error('We could not find any skills, projects or experience in this document. Is it definitely a resume?');
    }

    await setJob(input.jobId, { status: 'persisting' });
    const { data: prior } = await db
      .from('resumes')
      .select('id,version')
      .eq('user_id', input.userId)
      .eq('content_hash', input.contentHash)
      .maybeSingle();
    let resumeId: string;
    const row = {
      user_id: input.userId,
      content_hash: input.contentHash,
      resume_data: parsed,
      raw_text: text.slice(0, MAX_STORED_RAW),
      filename: input.filename,
      parse_source: source,
      updated_at: new Date().toISOString(),
    };
    if (prior) {
      resumeId = (prior as { id: string }).id;
      await db.from('resumes').update(row).eq('id', resumeId);
    } else {
      const { data: inserted, error } = await db.from('resumes').insert({ ...row, version: 1 }).select('id').single();
      if (error || !inserted) throw new Error(`Could not save the parsed resume: ${error?.message ?? 'unknown'}`);
      resumeId = (inserted as { id: string }).id;
    }
    await db
      .from('profiles')
      .upsert(
        { user_id: input.userId, current_resume_id: resumeId, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' },
      );
    await setJob(input.jobId, { status: 'done', resume_id: resumeId, finished_at: new Date().toISOString() });
    console.info(`[ingest] ${input.filename}: ${wordCount} words, ${parsed.skills.length} skills, source=${source}`);
    await tidyStorage(input.userId, resumeId, input.storagePath);
  } catch (err) {
    const message = (err as Error)?.message || 'Ingestion failed.';
    console.error('[ingest] failed:', message);
    await setJob(input.jobId, { status: 'failed', error: message.slice(0, 300), finished_at: new Date().toISOString() }).catch(
      () => undefined,
    );
  } finally {
    running.delete(input.jobId);
  }
}
