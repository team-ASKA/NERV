/**
 * Amazon's services: signed requests to Bedrock, and the clients for voice
 * (Polly) and hearing (Transcribe). There is no key to keep. On the server its
 * own role is used, on a developer's computer the profile named by AWS_PROFILE.
 */

import { Readable } from 'node:stream';
import { Sha256 } from '@aws-crypto/sha256-js';
import { PollyClient, SynthesizeSpeechCommand, type Engine, type VoiceId } from '@aws-sdk/client-polly';
import { StartStreamTranscriptionCommand, TranscribeStreamingClient, type AudioStream } from '@aws-sdk/client-transcribe-streaming';
import { fromNodeProviderChain } from '@aws-sdk/credential-providers';
import { SignatureV4 } from '@smithy/signature-v4';

/** Amazon's voices and ears both work with this many samples a second. */
export const AWS_RATE = 16_000;

/** A few words of a transcript. Until `final` they may still change. */
export interface Words {
  text: string;
  final: boolean;
}

export class Aws {
  private readonly credentials = fromNodeProviderChain();
  private readonly signers = new Map<string, SignatureV4>();
  private readonly polly: PollyClient;
  private readonly ears: TranscribeStreamingClient;
  constructor(private readonly region: string) {
    this.polly = new PollyClient({ region, credentials: this.credentials, maxAttempts: 2 });
    this.ears = new TranscribeStreamingClient({ region, credentials: this.credentials, maxAttempts: 1 });
  }

  /** Finds the credentials ahead of need. The first time takes longest. */
  async warm(): Promise<void> {
    await this.credentials();
  }

  /** The headers that prove who asks, for one JSON request. */
  async sign(service: string, url: string, body: string): Promise<Record<string, string>> {
    let signer = this.signers.get(service);
    if (!signer) this.signers.set(service, (signer = new SignatureV4({ service, region: this.region, credentials: this.credentials, sha256: Sha256 })));
    const { host, hostname, pathname } = new URL(url);
    const { headers } = await signer.sign({ method: 'POST', protocol: 'https:', hostname, path: pathname, headers: { host, 'content-type': 'application/json' }, body });
    return headers;
  }

  /** 16 bit sound at AWS_RATE, as it is made. */
  async say(ssml: string, voice: { name: string; engine: string }, signal: AbortSignal): Promise<Readable> {
    const r = await this.polly.send(
      new SynthesizeSpeechCommand({ Text: ssml, TextType: 'ssml', VoiceId: voice.name as VoiceId, Engine: voice.engine as Engine, OutputFormat: 'pcm', SampleRate: String(AWS_RATE) }),
      { abortSignal: signal },
    );
    const sound = r.AudioStream as Readable;
    const stop = () => void sound.destroy(signal.reason as Error);
    if (signal.aborted) stop();
    signal.addEventListener('abort', stop, { once: true });
    sound.once('close', () => signal.removeEventListener('abort', stop));
    return sound;
  }

  /** Transcribes while `sound` is still being spoken. It ends when `sound` does. */
  async *hear(sound: AsyncIterable<Buffer>, signal: AbortSignal): AsyncGenerator<Words, void> {
    async function* events(): AsyncGenerator<AudioStream, void> {
      for await (const b of sound) yield { AudioEvent: { AudioChunk: b } };
    }
    const r = await this.ears.send(
      new StartStreamTranscriptionCommand({ LanguageCode: 'en-IN', MediaEncoding: 'pcm', MediaSampleRateHertz: AWS_RATE, AudioStream: events() }),
      { abortSignal: signal },
    );
    for await (const e of r.TranscriptResultStream ?? []) {
      for (const x of e.TranscriptEvent?.Transcript?.Results ?? []) yield { text: x.Alternatives?.[0]?.Transcript?.trim() ?? '', final: !x.IsPartial };
    }
  }
}

const known = new Map<string, Aws>();
/** One for each Region, so that everybody shares its connections. */
export function awsIn(region: string): Aws {
  let a = known.get(region);
  if (!a) known.set(region, (a = new Aws(region)));
  return a;
}

/** What to do when AWS will not have us at all. */
export const NOT_ADMITTED = 'AWS refused this server. Check AWS_REGION and the permissions of the server (on your own computer: aws login), and that no spend limit has paused the AWS project.';

/** Whether an error is about us as a whole, about too much at once, or neither. */
export function meaning(err: unknown): 'refused' | 'full' | null {
  const { name = '', message = '' } = (err ?? {}) as { name?: string; message?: string };
  if (/Throttl|LimitExceeded|TooManyRequests|QuotaExceeded/i.test(name)) return 'full';
  if (/AccessDenied|UnrecognizedClient|ExpiredToken|InvalidSignature|InvalidClientToken|IncompleteSignature|Credentials|OptInRequired|SubscriptionRequired/i.test(name) || /session has expired/i.test(message)) return 'refused';
  return null;
}
