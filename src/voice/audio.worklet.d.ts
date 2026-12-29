/** What tests see of the audio thread's code. The page only loads it by its address. */
export class Resampler {
  constructor(from: number, to: number);
  room(n: number): number;
  run(input: Float32Array, out: Float32Array): number;
  reset(): void;
}
declare class Processor {
  readonly port: MessagePort;
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
}
export class Ears extends Processor {}
export class Mouth extends Processor {}
