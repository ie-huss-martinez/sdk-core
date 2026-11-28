import { createWorkerClient } from "@hussmartinez/sdk-core";
import { afterEach, describe, expect, it } from "vitest";
import { FLUSH_STALL_TIMEOUT } from "../../src/adapters/bounded-flush.js";
import {
  MAX_DECODE_QUEUE,
  MAX_STALLED_DECODE_QUEUE,
} from "../../src/adapters/mediabunny/video-decoder.js";
import { isVideoError, VideoError } from "../../src/index.js";
import landscapeMp4 from "../fixtures/video/landscape.mp4?url";
import landscapeVp8 from "../fixtures/video/landscape-vp8.webm?url";
import numberedDav from "../fixtures/video/numbered.dav?url";
import recorderDav from "../fixtures/video/recorder.dav?url";
import type { AudioDecodeContract, AudioDecodeRequest } from "./audio-decode.worker.js";

// Decoding audio in a worker (docs/adr/0002), on Opus, which every engine
// decodes. After every call, whatever its outcome, no AudioData is open.
describe("decoding audio in a worker", () => {
  const client = createWorkerClient<AudioDecodeContract>({
    createWorker: () =>
      new Worker(new URL("./audio-decode.worker.ts", import.meta.url), { type: "module" }),
    errorClasses: { VideoError },
  });
  const decode = async (request: Omit<AudioDecodeRequest, "file">, url = landscapeVp8) =>
    client.call("decode", { file: await (await fetch(url)).blob(), ...request });
  const failure = async (request: Omit<AudioDecodeRequest, "file">) => {
    try {
      await decode(request);
    } catch (error) {
      return error;
    }
    throw new Error("expected the decode to fail");
  };

  afterEach(async () => {
    const ledger = await client.call("ledger", undefined);
    expect(ledger.open, "audio left open").toBe(0);
    // The queue grows past its bound only by one packet per stall, and never past the hard cap.
    expect(ledger.peakDecodeQueue).toBeLessThanOrEqual(
      Math.min(MAX_DECODE_QUEUE + ledger.stalls, MAX_STALLED_DECODE_QUEUE),
    );
  });

  it("decodes the whole track: two seconds at 48 kHz", async () => {
    const { frames } = await decode({});
    // Opus's pre-skip and padding can shift the count by a frame either way.
    expect(Math.abs(frames - 96_000)).toBeLessThanOrEqual(5_760);
  });

  // G.711 as a recorder writes it, plain samples, from the SDK's own DHAV
  // reader (docs/adr/0009).
  it("decodes a DAV recording's A-law: three seconds at 8 kHz, end to end", async () => {
    const { frames, first, firstPacket, placed } = await decode({}, numberedDav);
    expect(frames).toBe(24_000);
    expect(first).toBe(0);
    expect(firstPacket).toBe(0);
    expect(placed).toEqual(Array.from({ length: 75 }, (_, n) => [n * 40_000, 40_000]));
    const part = await decode({ from: 1_000_000, to: 2_000_000 }, numberedDav);
    expect(part.frames).toBe(8_000);
  });

  // A real recorder stamps its sound frames late and unevenly. Playback and
  // export decode sound a tenth of a second at a time, each from the frame at
  // its start, so every window must put the same samples at the same time
  // (docs/adr/0009).
  it("places a DAV recording's sound the same in every window, whatever its frames' stamps", async () => {
    const whole = await decode({}, recorderDav);
    expect(whole.frames).toBe(24_000);
    for (let from = 0; from < 3_000_000; from += 100_000) {
      const { placed } = await decode({ from, to: from + 100_000 }, recorderDav);
      expect(placed.length).toBeGreaterThanOrEqual(3);
      // Every frame of the sound is 40 ms: each is where its samples put
      // it in the stream, whichever window decodes it.
      for (const [time, length] of placed) {
        expect(length).toBe(40_000);
        expect(time % 40_000, `window at ${from}`).toBe(0);
      }
      // And the window is covered from its start to its end.
      expect((placed[0] as readonly [number, number])[0]).toBeLessThanOrEqual(from);
      const [last, length] = placed.at(-1) as readonly [number, number];
      expect(last + length).toBeGreaterThanOrEqual(from + 100_000);
    }
  });

  it.for([
    ["Opus in WebM", landscapeVp8, "opus"],
    ["AAC in MP4", landscapeMp4, "mp4a.40.2"],
  ] as const)(
    "places each chunk where the stream puts it, from its first packet: %s",
    async ([, url, codec], context) => {
      const config = { codec, sampleRate: 48_000, numberOfChannels: 2 };
      if (!(await AudioDecoder.isConfigSupported(config)).supported) {
        context.skip(`this browser doesn't decode ${codec} here`);
      }
      const { placed, firstPacket } = await decode({}, url);
      expect(placed.length).toBeGreaterThan(10);
      // The first chunk where its packet is, within one chunk; WebKit's own
      // timestamps for AAC are seconds away.
      const [first] = placed;
      expect(Math.abs((first?.[0] as number) - firstPacket)).toBeLessThanOrEqual(
        first?.[1] as number,
      );
      // Then end to end, within a microsecond. Opus's first chunk is short by
      // its pre-skip, which the decoder drops, so the count starts after it.
      for (let index = 2; index < placed.length; index += 1) {
        const [time] = placed[index] as [number, number];
        const [before, length] = placed[index - 1] as [number, number];
        expect(Math.abs(time - (before + length)), `chunk ${index}`).toBeLessThanOrEqual(1);
      }
    },
  );

  it("gives a decoder that holds more chunks than the queue more, rather than deadlocking", async () => {
    // Holding MAX_DECODE_QUEUE chunks or more without output deadlocked the
    // first audio window, and with it the start of playback (issue #73).
    const { frames } = await decode({ lag: MAX_DECODE_QUEUE + 4 });
    expect(frames).toBeGreaterThan(90_000);
    expect((await client.call("ledger", undefined)).stalls).toBeGreaterThanOrEqual(4);
  });

  it("fails fast with DECODE_FAILED when a decoder holds the hard cap without output", async () => {
    const started = performance.now();
    const error = await failure({ lag: MAX_STALLED_DECODE_QUEUE + 8 });
    expect(isVideoError(error, "DECODE_FAILED")).toBe(true);
    expect((error as VideoError).details).toMatchObject({ reason: "stalled", track: "audio" });
    // 24 stalls of 50 ms each.
    expect(performance.now() - started).toBeLessThan(5_000);
  });

  it("fails with DECODE_FAILED when the decoder stops altogether, even on a short range", async () => {
    // A range shorter than the hard cap reaches the flush, which a stopped
    // decoder never settles: a playback window is a quarter of a second.
    const started = performance.now();
    const error = await failure({ stuck: true, from: 0, to: 250_000 });
    expect(isVideoError(error, "DECODE_FAILED")).toBe(true);
    expect((error as VideoError).details).toMatchObject({ reason: "stalled", track: "audio" });
    expect(performance.now() - started).toBeLessThan(FLUSH_STALL_TIMEOUT + 3_000);
  });

  it("drains output that comes while it waits for room, rather than waiting forever", async () => {
    // Four outputs while the queue is full, as while the next packet was
    // read: with them waiting, the wait for room could never end.
    const started = performance.now();
    const result = await decode({ lag: MAX_DECODE_QUEUE, burst: true });
    expect(result.chunks).toBeGreaterThan(4);
    expect(performance.now() - started).toBeLessThan(10_000);
  });

  it("goes on when the decoder's dequeue never comes, rather than waiting for it", async () => {
    const started = performance.now();
    const { frames } = await decode({ dequeue: false });
    expect(frames).toBeGreaterThan(90_000);
    expect(performance.now() - started).toBeLessThan(10_000);
  });

  it("delivers only the chunks of a range", async () => {
    const { first, frames } = await decode({ from: 1_000_000, to: 1_500_000 });
    expect(first).toBeLessThan(1_000_000 + 120_000);
    expect(frames).toBeLessThan(48_000);
  });

  it("passes on what the consumer throws, and closes everything", async () => {
    expect(await failure({ throwAt: 3 })).toMatchObject({
      message: expect.stringContaining("the consumer failed"),
    });
  });

  it("closes a chunk the decoder delivers after it's closed, as Firefox can after a cancel", async () => {
    expect(isVideoError(await failure({ abortAt: 5, lateOutput: true }), "ABORTED")).toBe(true);
    // The late chunk arrives on a task after the call settles.
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

  it("stops when cancelled, with ABORTED", async () => {
    expect(isVideoError(await failure({ abortAt: 5 }), "ABORTED")).toBe(true);
  });

  it("refuses chunks that don't match the track, with INVALID_VIDEO", async () => {
    const error = await failure({ wrongChannels: true });
    // A decoder may also refuse the mismatched configuration outright.
    expect(isVideoError(error, "INVALID_VIDEO") || isVideoError(error, "DECODE_FAILED")).toBe(true);
  });

  it("maps a browser that fails to decode to DECODE_FAILED", async () => {
    // Vorbis can't decode without its setup headers, which a description
    // carries; every engine refuses it.
    expect(isVideoError(await failure({ codec: "vorbis" }), "DECODE_FAILED")).toBe(true);
  });
});
