/**
 * Route table for the single API function (api/router.ts). Generated when the
 * handlers were consolidated; add a line here when you add a handler.
 *
 * Why one function: the Vercel Hobby plan deploys at most 12 serverless
 * functions, and every file directly under api/ is one. Handlers live in
 * api/_routes/ (underscore folders are not deployed as functions).
 */
import type { VercelRequest, VercelResponse } from '@vercel/node';
import h0 from './account.js';
import h1 from './capabilities.js';
import h2 from './dashboard.js';
import h3 from './emotion/token.js';
import h4 from './history.js';
import h5 from './interview/next.js';
import h6 from './interview/openers.js';
import h7 from './local-upload.js';
import h8 from './profile.js';
import h9 from './reports/[id].js';
import h10 from './reports/[id]/retry.js';
import h11 from './resume/[id].js';
import h12 from './resume/current.js';
import h13 from './resume/ingest.js';
import h14 from './resume/job/[id].js';
import h15 from './resume/parse.js';
import h16 from './resume/upload-url.js';
import h17 from './sessions.js';
import h18 from './sessions/[id].js';
import h19 from './sessions/[id]/finalize.js';
import h20 from './sessions/[id]/round.js';
import h21 from './stt.js';
import h22 from './summary.js';
import h23 from './training.js';
import h24 from './tts.js';
import h25 from './tutor.js';

export type Handler = (req: VercelRequest, res: VercelResponse) => unknown;

/** Path segments; `[name]` captures a parameter into req.query.name. */
export const ROUTES: Array<{ segments: string[]; handler: Handler }> = [
  { segments: ['account'], handler: h0 as Handler },
  { segments: ['capabilities'], handler: h1 as Handler },
  { segments: ['dashboard'], handler: h2 as Handler },
  { segments: ['emotion', 'token'], handler: h3 as Handler },
  { segments: ['history'], handler: h4 as Handler },
  { segments: ['interview', 'next'], handler: h5 as Handler },
  { segments: ['interview', 'openers'], handler: h6 as Handler },
  { segments: ['local-upload'], handler: h7 as Handler },
  { segments: ['profile'], handler: h8 as Handler },
  { segments: ['reports', '[id]'], handler: h9 as Handler },
  { segments: ['reports', '[id]', 'retry'], handler: h10 as Handler },
  { segments: ['resume', '[id]'], handler: h11 as Handler },
  { segments: ['resume', 'current'], handler: h12 as Handler },
  { segments: ['resume', 'ingest'], handler: h13 as Handler },
  { segments: ['resume', 'job', '[id]'], handler: h14 as Handler },
  { segments: ['resume', 'parse'], handler: h15 as Handler },
  { segments: ['resume', 'upload-url'], handler: h16 as Handler },
  { segments: ['sessions'], handler: h17 as Handler },
  { segments: ['sessions', '[id]'], handler: h18 as Handler },
  { segments: ['sessions', '[id]', 'finalize'], handler: h19 as Handler },
  { segments: ['sessions', '[id]', 'round'], handler: h20 as Handler },
  { segments: ['stt'], handler: h21 as Handler },
  { segments: ['summary'], handler: h22 as Handler },
  { segments: ['training'], handler: h23 as Handler },
  { segments: ['tts'], handler: h24 as Handler },
  { segments: ['tutor'], handler: h25 as Handler },
];
