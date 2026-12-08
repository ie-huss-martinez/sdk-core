import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  concat,
  DHAV_TYPES,
  type DhavFrameSpec,
  dahuaPrefix,
  dhavClock,
  dhavFrame,
  dhavTags,
} from "../../../test/builders/dhav.js";
import { isVideoError } from "../../core/errors/video-error.js";
import { type VideoFilePolicyOverrides, videoLimits } from "../../core/errors/video-limits.js";
import { checkProbe } from "../../core/model/probe-limits.js";
import { frontCheck } from "../front-check/front-check.js";
import { probeFile } from "../probe.js";
import { openDhavTracks } from "./tracks.js";

const blob = (bytes: Uint8Array) => new Blob([new Uint8Array(bytes)]);
const fixture = async (name: string) =>
  new Uint8Array(await readFile(`test/fixtures/video/${name}`));
const probe = (bytes: Uint8Array, overrides: VideoFilePolicyOverrides = {}) =>
  probeFile(blob(bytes), videoLimits.resolve(overrides));

/** The index the front check builds, with each track's times in milliseconds. */
async function index(bytes: Uint8Array) {
  const front = await frontCheck(blob(bytes), videoLimits.resolve());
  if (front.family !== "dhav") throw new Error("not a DHAV file");
  const milliseconds = (times: Float64Array) => Array.from(times, (time) => time / 1_000);
  return {
    front,
    video: milliseconds(front.index.video.times),
    audio: front.index.audio ? milliseconds(front.index.audio.times) : null,
  };
}

async function failure(bytes: Uint8Array, overrides: VideoFilePolicyOverrides = {}) {
  try {
    await probe(bytes, overrides);
  } catch (error) {
    if (!isVideoError(error)) throw error;
    return { code: error.code, ...(error.details as { reason?: string; codec?: string }) };
  }
  throw new Error("expected the probe to fail");
}

/** The fixture's first key picture: real H.264, with its parameter sets. */
const keyPayload = (async () => {
  const bytes = await fixture("numbered.dav");
  const extension = bytes[22] as number;
  const length = new DataView(bytes.buffer).getUint32(12, true);
  return bytes.slice(24 + extension, length - 8);
})();
/** A picture that isn't a key picture: one slice's start, never decoded here. */
const DELTA = Uint8Array.of(0, 0, 0, 1, 0x41, 0x9a, 0x00, 0x10);
const SOUND = new Uint8Array(320).fill(0xd5);

/** A picture at a time in milliseconds on the recorder's clock; the first is a key picture. */
async function picture(time: number, spec: Partial<DhavFrameSpec> = {}): Promise<Uint8Array> {
  const key = spec.type === DHAV_TYPES.key;
  return dhavFrame({
    type: DHAV_TYPES.delta,
    payload: key ? await keyPayload : DELTA,
    timestamp: time,
    date: dhavClock(time / 1_000),
    ...(key ? { extension: dhavTags.video(0x08, 25) } : {}),
    ...spec,
  });
}
const key = (time: number, spec: Partial<DhavFrameSpec> = {}) =>
  picture(time, { type: DHAV_TYPES.key, ...spec });
const sound = (time: number, spec: Partial<DhavFrameSpec> = {}) =>
  dhavFrame({
    type: DHAV_TYPES.audio,
    payload: SOUND,
    timestamp: time,
    date: dhavClock(time / 1_000),
    extension: dhavTags.audio(1, 0x0e, 2),
    ...spec,
  });
const file = async (...frames: (Uint8Array | Promise<Uint8Array>)[]) =>
  concat(...(await Promise.all(frames)));

describe("probing the generated DAV fixtures", () => {
  it("reads numbered.dav: H.264 without a description, and A-law sound", async () => {
    const probed = await probe(await fixture("numbered.dav"));
    expect(probed).toMatchObject({ container: "dav", tracks: 2, start: 0, duration: 3_000_000 });
    expect(probed.video).toEqual({
      codec: "avc1.64000a",
      codedWidth: 256,
      codedHeight: 32,
      displayWidth: 256,
      displayHeight: 32,
      rotation: 0,
      frameRate: 25,
      packets: 75,
    });
    expect(probed.audio).toEqual({ codec: "alaw", sampleRate: 8_000, channels: 1 });
    // 75 pictures of 21 bytes and 75 sound frames of 20, and the parameter sets.
    const { front } = await index(await fixture("numbered.dav"));
    if (front.family !== "dhav") throw new Error("not a DHAV file");
    const sets = front.index.video.parameterSets.length;
    expect(sets).toBeGreaterThan(0);
    expect(probed.indexSize).toBe(75 * 21 + 75 * 20 + sets);
    expect(probed.peakBitrate).toBeGreaterThan(0);
    expect(probed.maxPacketSize).toBeGreaterThan(320);
    expect(checkProbe(videoLimits.resolve(), probed)).toEqual([]);
  });

  it("reads recorder.dav, framed and stamped as a real recorder does, like numbered.dav", async () => {
    const probed = await probe(await fixture("recorder.dav"));
    // The data frames aren't a track, and the tag no reader names ends nothing that matters.
    expect(probed).toMatchObject({ container: "dav", tracks: 2, start: 0 });
    expect(probed.video).toMatchObject({ codec: "avc1.64000a", frameRate: 25, packets: 75 });
    expect(probed.audio).toEqual({ codec: "alaw", sampleRate: 8_000, channels: 1 });
    const { audio, front } = await index(await fixture("recorder.dav"));
    if (front.family !== "dhav") throw new Error("not a DHAV file");
    expect(front.index.video.period).toBe(40_000);
    // Stamped up to 100 ms late, in bursts; placed by its samples, 40 ms apart.
    expect(audio).toEqual(Array.from({ length: 75 }, (_, n) => n * 40));
    // Three seconds of sound, whatever the last stamp says.
    expect(probed.duration).toBe(3_000_000);
  });

  it("reads hevc.dav: HEVC, and no sound", async () => {
    const probed = await probe(await fixture("hevc.dav"));
    expect(probed).toMatchObject({ container: "dav", tracks: 1, duration: 480_000, audio: null });
    expect(probed.video).toMatchObject({
      codec: "hev1.1.6.L30.90",
      codedWidth: 256,
      codedHeight: 32,
      // All twelve pictures are within one second.
      frameRate: 12,
      packets: 12,
    });
  });
});

describe("a DHAV file's structure", () => {
  it("is recognised by its first frame, or by the DAHUA header before it", async () => {
    const frames = await file(key(0), picture(40));
    expect((await index(frames)).video).toEqual([0, 40]);
    expect((await index(concat(dahuaPrefix(), frames))).video).toEqual([0, 40]);
    expect(await failure(dahuaPrefix())).toEqual({
      code: "UNSUPPORTED_FORMAT",
      container: "dav",
      reason: "signature",
    });
  });

  it("skips data frames, unknown types, empty frames and bytes between frames", async () => {
    const bytes = await file(
      dhavFrame({ type: DHAV_TYPES.data, payload: new Uint8Array(40) }),
      key(0),
      Uint8Array.of(1, 2, 3, 0x44, 0x48, 0x41, 5),
      dhavFrame({ type: 0x7a, payload: new Uint8Array(9) }),
      picture(40, { payload: new Uint8Array(0) }),
      picture(80),
      Uint8Array.of(0x44, 0x48),
    );
    expect((await index(bytes)).video).toEqual([0, 80]);
  });

  it("starts at the first key picture, and keeps to its channel", async () => {
    const bytes = await file(
      picture(0),
      key(40, { channel: 2 }),
      picture(80, { channel: 2 }),
      picture(80, { channel: 3 }),
      key(120, { channel: 3 }),
      sound(120, { channel: 2 }),
      sound(160, { channel: 5 }),
    );
    const { front, video, audio } = await index(bytes);
    expect(video).toEqual([0, 40]);
    expect(audio).toEqual([80]);
    // Pictures on channels 0, 2 and 3, and sound on channels 2 and 5.
    expect(front.tracks).toBe(5);
  });

  it.each([
    ["cut inside its header", async () => (await key(0)).subarray(0, 20), "truncated"],
    ["cut inside its payload", async () => (await key(0)).subarray(0, 100), "truncated"],
    ["shorter than a header", () => key(0, { length: 23 }), "frame-size"],
    [
      "too short for its extension area",
      () => dhavFrame({ type: DHAV_TYPES.key, extension: new Uint8Array(40), length: 60 }),
      "frame-size",
    ],
    ["without its trailer", () => key(0, { trailer: new Uint8Array(8) }), "frame-trailer"],
    ["whose key picture has no parameter set", () => key(0, { payload: DELTA }), "parameter-sets"],
  ])("refuses a frame %s as malformed", async (_, frame, reason) => {
    // After a whole frame, so the file is recognised, and before another.
    const bytes = await file(
      dhavFrame({ type: DHAV_TYPES.data }),
      frame(),
      new Uint8Array(reason === "truncated" ? 0 : 64),
    );
    expect(await failure(bytes)).toEqual({ code: "INVALID_VIDEO", container: "dav", reason });
  });

  it("refuses a file without a key picture, and a codec it doesn't read", async () => {
    expect(await failure(await file(picture(0), sound(0)))).toMatchObject({
      code: "UNSUPPORTED_FORMAT",
      reason: "no-video",
    });
    const mpeg4 = await key(0, { extension: dhavTags.video(0x01, 25) });
    expect(await failure(mpeg4)).toMatchObject({ code: "UNSUPPORTED_CODEC", codec: "mp4v" });
  });

  it("reads the codec from the stream, whatever number the recorder declares", async () => {
    // The fixture's H.264, declared as HEVC, and with no declaration at all.
    for (const extension of [dhavTags.video(0x0c, 25), new Uint8Array(0)]) {
      const probed = await probe(await key(0, { extension }));
      expect(probed.video.codec).toBe("avc1.64000a");
    }
  });

  it("ends the reading of an extension area at a tag it doesn't know", async () => {
    const extension = concat(
      dhavTags.video(0x08, 10),
      Uint8Array.of(0xee, 1),
      dhavTags.video(0x01, 50),
    );
    const { front } = await index(await key(0, { extension }));
    if (front.family !== "dhav") throw new Error("not a DHAV file");
    expect(front.index.video.period).toBe(100_000);
  });
});

describe("a DHAV file's limits", () => {
  it("stops once a track has more packets than the limits allow", async () => {
    // 100 ms at 120 frames a second allows 12 pictures, and 100 sound frames.
    const pictures = Array.from({ length: 14 }, (_, n) => (n === 0 ? key(0) : picture(n * 40)));
    expect(await failure(await file(...pictures), { maxDuration: 100 })).toMatchObject({
      code: "FRAME_RATE_TOO_HIGH",
    });
    const sounds = Array.from({ length: 102 }, (_, n) => sound(n * 40));
    expect(await failure(await file(key(0), ...sounds), { maxDuration: 100 })).toMatchObject({
      code: "DURATION_TOO_LONG",
    });
  });

  it("stops once the index is larger than maxIndexSize", async () => {
    const bytes = await file(key(0), picture(40), picture(80));
    // Three pictures of 21 bytes, and the parameter sets kept from the first.
    const { front } = await index(bytes);
    if (front.family !== "dhav") throw new Error("not a DHAV file");
    const size = 63 + front.index.video.parameterSets.length;
    expect((await probe(bytes, { maxIndexSize: size })).indexSize).toBe(size);
    expect(await failure(bytes, { maxIndexSize: size - 1 })).toMatchObject({
      code: "INDEX_TOO_LARGE",
    });
    // The index holds what it reports, not the room its columns grew into.
    expect(front.index.video.times.buffer.byteLength).toBe(3 * 8);
  });

  it("stops after as many frames as the limits allow packets, plus the margin", async () => {
    const data = dhavFrame({ type: DHAV_TYPES.data });
    const many = concat(await key(0), ...Array.from({ length: 10_112 }, () => data));
    expect(await failure(many, { maxDuration: 100 })).toMatchObject({
      code: "INVALID_VIDEO",
      reason: "too-many-elements",
    });
  });
});

describe("a DHAV file's timeline", () => {
  it("follows the millisecond counter through its wrap", async () => {
    const bytes = await file(key(65_480), picture(65_520), picture(65_560), picture(65_600));
    expect((await index(bytes)).video).toEqual([0, 40, 80, 120]);
  });

  it("keeps a short gap, such as a dropped picture", async () => {
    expect((await index(await file(key(0), picture(40), picture(160)))).video).toEqual([
      0, 40, 160,
    ]);
  });

  it("closes a gap in the recording to one picture's length, as the recorder declares it", async () => {
    const bytes = await file(key(0), picture(40), picture(10_040), picture(10_080));
    expect((await index(bytes)).video).toEqual([0, 40, 80, 120]);
    const slow = dhavTags.video(0x08, 10);
    const tenASecond = await file(key(0, { extension: slow }), picture(100), picture(60_100));
    expect((await index(tenASecond)).video).toEqual([0, 100, 200]);
  });

  it("closes a jump the counter hides but the dates show", async () => {
    // Two wraps of the counter later, less 32 ms: the counter alone says 40 ms.
    const later = picture(80, { date: dhavClock(131.112) });
    expect((await index(await file(key(0), picture(40), later))).video).toEqual([0, 40, 80]);
  });

  it("closes a clock that goes back", async () => {
    const bytes = await file(key(30_000), picture(30_040), picture(1_000), picture(1_040));
    expect((await index(bytes)).video).toEqual([0, 40, 80, 120]);
  });

  it("never gives two pictures one time", async () => {
    const bytes = await file(key(0), picture(0), picture(40), picture(40), picture(80));
    expect((await index(bytes)).video).toEqual([0, 1, 40, 41, 80]);
  });

  it("places the picture and the sound on one clock, and closes a gap for both", async () => {
    const bytes = await file(
      key(0),
      sound(0),
      picture(40),
      sound(40),
      sound(20_000),
      picture(20_000),
      sound(20_040),
      picture(20_040),
    );
    const { video, audio } = await index(bytes);
    expect(audio).toEqual([0, 40, 80, 120]);
    expect(video).toEqual([0, 40, 80, 120]);
  });

  it("places sound end to end, whatever the stamps of its frames", async () => {
    // 40 ms frames, stamped late and unevenly, two of them at one time.
    const stamps = [0, 60, 70, 130, 130, 220, 240];
    const bytes = await file(key(0), ...stamps.map((time) => sound(time)));
    const { audio } = await index(bytes);
    for (const [n, time] of (audio ?? []).entries()) {
      // Each starts where the last ended, exactly.
      expect(time).toBe(n * 40);
    }
    expect(audio).toHaveLength(7);
  });

  it("moves the pictures, slowly, when the recorder's clock drifts from the sample clock", async () => {
    // A clock that counts 41 ms for every 40 ms of samples: far more than is followed at once.
    const frames = Array.from({ length: 50 }, (_, n) => [picture(n * 41), sound(n * 41)]).flat();
    const { audio, video } = await index(await file(key(0), ...frames.slice(1)));
    // The sound is its samples, end to end.
    expect(audio).toEqual(Array.from({ length: 50 }, (_, n) => n * 40));
    // Each sound frame says the clocks are 1 ms further apart, and the
    // pictures are moved 40 µs for it: a thousandth of the frame.
    const steps = video.slice(2).map((time, n) => time - (video[n + 1] as number));
    for (const step of steps) expect(step).toBeCloseTo(40.96, 6);
  });

  it("keeps the pictures where the recorder put them when the stamps are only late", async () => {
    // Sound stamped 0 to 30 ms late, by a clock that doesn't drift.
    const late = [0, 30, 10, 20, 0, 30, 20, 10];
    const frames = Array.from({ length: 100 }, (_, n) => [
      picture(n * 40),
      sound(n * 40 + (late[n % late.length] as number)),
    ]).flat();
    const { audio, video } = await index(await file(key(0), ...frames.slice(1)));
    expect(audio).toEqual(Array.from({ length: 100 }, (_, n) => n * 40));
    // The lateness is followed a little, and never by more than it is: the
    // pictures stay within a frame of the sound recorded with them.
    for (const [n, time] of video.entries()) {
      expect(time).toBeLessThanOrEqual(n * 40);
      expect(time).toBeGreaterThan(n * 40 - 30);
    }
  });

  it("starts sound again from its stamp after a gap in the sound alone", async () => {
    const pictures = Array.from({ length: 50 }, (_, n) => picture(40 + n * 40));
    const bytes = await file(key(0), sound(0), sound(40), ...pictures, sound(2_000), sound(2_050));
    const { audio, video } = await index(bytes);
    expect(video.at(-1)).toBe(2_000);
    expect(audio?.[2]).toBe(2_000);
    expect(audio?.[3]).toBeCloseTo(2_040, 1);
  });

  it("starts sound again after a jump, even one first seen at a picture", async () => {
    // The sound stops 400 ms before the pictures do; then both jump ten seconds.
    const pictures = Array.from({ length: 10 }, (_, n) => picture(40 + n * 40));
    const bytes = await file(
      key(0),
      sound(0),
      ...pictures,
      picture(10_000),
      sound(10_000),
      sound(10_040),
    );
    const { audio, video } = await index(bytes);
    // The jump is closed where the pictures ended, for the sound too: not 400 ms before it.
    expect(video.slice(-2)).toEqual([400, 440]);
    expect(audio).toEqual([0, 440, 480]);
  });

  it("measures the file from its first picture to the end of the longer track", async () => {
    const bytes = await file(sound(0), key(40), sound(40), picture(80), sound(80));
    const probed = await probe(bytes);
    expect(probed.start).toBe(40_000);
    // The sound ends 40 ms after its last frame starts, as the pictures do.
    expect(probed.duration).toBe(80_000);
  });
});

describe("a DHAV file's sound", () => {
  it.each([
    [0x0e, "alaw", 40_000],
    [0x0a, "ulaw", 40_000],
    [0x16, "ulaw", 40_000],
    [0x10, "pcm-s16", 20_000],
  ])("plays codec %d as %s", async (codec, name, duration) => {
    const bytes = await file(key(0), sound(0, { extension: dhavTags.audio(1, codec, 2) }));
    const { front } = await index(bytes);
    if (front.family !== "dhav") throw new Error("not a DHAV file");
    expect(front.index.audio).toMatchObject({ codec: name, sampleRate: 8_000, playable: true });
    expect(front.index.audio?.duration(320)).toBe(duration);
    const tracks = openDhavTracks(blob(bytes), front.index);
    expect(await tracks.audio?.config()).toEqual({
      codec: name,
      sampleRate: 8_000,
      numberOfChannels: 1,
    });
  });

  it("names sound it doesn't play, without a decoder configuration", async () => {
    const bytes = await file(key(0), sound(0, { extension: dhavTags.audio(2, 0x1a, 4) }));
    expect((await probe(bytes)).audio).toEqual({ codec: "aac", sampleRate: 16_000, channels: 2 });
    const { front } = await index(bytes);
    if (front.family !== "dhav") throw new Error("not a DHAV file");
    expect(await openDhavTracks(blob(bytes), front.index).audio?.config()).toBeNull();
  });

  it.each([
    ["a codec the format doesn't name", dhavTags.audio(1, 0x55, 2)],
    ["a sample rate the format doesn't name", dhavTags.audio(1, 0x0e, 13)],
    ["no channels", dhavTags.audio(0, 0x0e, 2)],
    ["no parameters", new Uint8Array(0)],
  ])("leaves out sound with %s, and still counts its track", async (_, extension) => {
    const probed = await probe(await file(key(0), sound(0, { extension })));
    expect(probed.audio).toBeNull();
    expect(probed.tracks).toBe(2);
  });

  it("reads the second kind of sound tag too", async () => {
    const extension = Uint8Array.of(0x8c, 0, 1, 0x0e, 4, 0, 0, 0);
    const probed = await probe(await file(key(0), sound(0, { extension })));
    expect(probed.audio).toEqual({ codec: "alaw", sampleRate: 16_000, channels: 1 });
  });
});

describe("reading a DHAV file's packets", () => {
  const open = async () => {
    const bytes = await fixture("numbered.dav");
    const { front } = await index(bytes);
    if (front.family !== "dhav") throw new Error("not a DHAV file");
    return openDhavTracks(blob(bytes), front.index);
  };

  it("walks the pictures in order, a key picture each second", async () => {
    const packets = (await open()).video.packets();
    const seen: [string, number][] = [];
    for (let packet = await packets.getFirstPacket(); packet; ) {
      seen.push([packet.type, packet.microsecondTimestamp]);
      packet = await packets.getNextPacket(packet);
    }
    expect(seen).toHaveLength(75);
    expect(seen.filter(([type]) => type === "key").map(([, time]) => time)).toEqual([
      0, 1_000_000, 2_000_000,
    ]);
    expect(seen.map(([, time]) => time)).toEqual(Array.from({ length: 75 }, (_, n) => n * 40_000));
  });

  it("finds the key picture at or before a time, and none before the first", async () => {
    const packets = (await open()).video.packets();
    expect((await packets.getKeyPacket(1.5))?.microsecondTimestamp).toBe(1_000_000);
    expect((await packets.getKeyPacket(2))?.microsecondTimestamp).toBe(2_000_000);
    expect((await packets.getKeyPacket(99))?.microsecondTimestamp).toBe(2_000_000);
    expect(await packets.getKeyPacket(-1)).toBeNull();
  });

  it("finds the sound at or before a time", async () => {
    const packets = (await open()).audio?.packets();
    expect((await packets?.getPacket(1.05))?.microsecondTimestamp).toBe(1_040_000);
    expect(await packets?.getPacket(-1)).toBeNull();
    const last = await packets?.getPacket(99);
    expect(last?.microsecondTimestamp).toBe(2_960_000);
    expect(last && (await packets?.getNextPacket(last))).toBeNull();
  });

  it("gives a key picture without parameter sets the first key picture's, ahead of it", async () => {
    // A key picture that is one coded slice, as a recorder that sends its
    // parameter sets once would write the later ones.
    const bare = Uint8Array.of(0, 0, 0, 1, 0x65, 0x88, 0x84, 0x00);
    const bytes = await file(key(0), picture(40), key(80, { payload: bare }), picture(120));
    const { front } = await index(bytes);
    if (front.family !== "dhav") throw new Error("not a DHAV file");
    const sets = front.index.video.parameterSets;
    const packets = openDhavTracks(blob(bytes), front.index).video.packets();
    const payload = async (seconds: number) =>
      ((await packets.getKeyPacket(seconds)) as unknown as { data: Uint8Array }).data;
    // The first carries its own, and goes to the decoder as it is.
    expect([...(await payload(0))]).toEqual([...(await keyPayload)]);
    // The later one starts a decode too: it gets the sets, then its slice.
    expect([...(await payload(0.08))]).toEqual([...sets, ...bare]);
    // H.264's two sets, each after a start code.
    expect([...sets.subarray(0, 5)]).toEqual([0, 0, 0, 1, 0x67]);
    const first = await packets.getFirstPacket();
    const delta =
      first && ((await packets.getNextPacket(first)) as unknown as { data: Uint8Array });
    expect([...(delta?.data ?? [])]).toEqual([...DELTA]);
  });

  it("starts from the first of several sound frames that share a time", async () => {
    // Sound the SDK doesn't play keeps its stamps, so two frames can share one.
    const extension = dhavTags.audio(1, 0x1a, 2);
    const bytes = await file(
      key(0),
      sound(0, { extension, payload: new Uint8Array(320).fill(1) }),
      sound(0, { extension, payload: new Uint8Array(320).fill(2) }),
      sound(40, { extension, payload: new Uint8Array(320).fill(3) }),
    );
    const { front, audio } = await index(bytes);
    if (front.family !== "dhav") throw new Error("not a DHAV file");
    expect(audio).toEqual([0, 0, 40]);
    const packets = openDhavTracks(blob(bytes), front.index).audio?.packets();
    const data = (packet: unknown) => (packet as { data: Uint8Array }).data[0];
    // A decode from the start asks for the packet at 0: none is skipped.
    const first = await packets?.getPacket(0);
    expect(data(first)).toBe(1);
    const second = first && (await packets?.getNextPacket(first));
    expect(data(second)).toBe(2);
    expect(data(await packets?.getPacket(0.04))).toBe(3);
  });

  it("fails with INVALID_VIDEO when the file is shorter than when it was indexed", async () => {
    const bytes = await fixture("numbered.dav");
    const { front } = await index(bytes);
    if (front.family !== "dhav") throw new Error("not a DHAV file");
    const packets = openDhavTracks(blob(bytes.subarray(0, 100)), front.index).video.packets();
    await expect(packets.getFirstPacket()).rejects.toMatchObject({ code: "INVALID_VIDEO" });
  });
});
