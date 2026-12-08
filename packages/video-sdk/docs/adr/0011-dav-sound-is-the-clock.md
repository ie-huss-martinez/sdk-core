# 0011. DAV timing: sound is the clock, and the pictures follow it

- **Status:** Accepted; refines [0009](0009-dhav-reader.md)
- **Date:** 2026-11-29

## Context

[ADR 0009](0009-dhav-reader.md) gave a DAV recording one timeline, from the millisecond counter each frame carries, for the picture and the sound together. It was decided on generated files, whose stamps are exact, and said so: no real recording had been read.

On 2026-11-29 the maintainer supplied one, and it showed what a recorder's sound stamps are really like:

- **A sound frame is stamped when it's written, not when its sound was heard.** In the recording that's 0 to 100 ms late, unevenly, in bursts; 13 pairs of frames share one stamp.
- **The recorder's clock drifts from the one the samples are counted by:** 250 ms in ten minutes, 417 parts in a million.

Playback and export decode sound a tenth of a second at a time, each from the frame at its start ([ADR 0005](0005-playback-and-export.md)). Placed by their stamps, 15 % of those windows in the recording start 10 to 100 ms off the one before, so that much sound is repeated or dropped at each. The pictures' stamps are regular, 40 ms apart.

Everything else ADR 0009 decided held on the recording, and stays: the walk, the strict frames, the picture and sound streams, and the closing of jumps.

## Decision

**Sound is the timeline's clock.** Sound frames are placed by their samples, and the pictures' times are moved to follow.

- **Sound frames are placed end to end, by their samples alone.** A frame starts where the one before ended, whatever its stamp.
- **The stamps say only how far the two clocks have drifted.** The recorder's clock is followed from one sound frame to the next by a thousandth of the frame's length at most. That's more than twice the drift measured, and none of the jitter.
- **The pictures' times are moved by that drift.** A picture's time is just a number, so moving it costs nothing; moving sound would mean a gap or an overlap of samples. So a picture stays with the sound recorded with it over any length of recording, and leads it by at most the stamps' usual lateness: 0 to 28 ms in the recording, less than a frame.
- **The frame rate is measured with that allowed for.** A second is counted with two thousandths to spare, so pictures brought 0.04 % closer together aren't measured as 26 a second.
- **Sound starts again from the clock** in three cases, and otherwise never:
  - after a jump ADR 0009 closes, whichever kind of frame it was first seen at, and never before the sound already placed ends;
  - after a gap of more than the jump's threshold in the sound alone;
  - for sound the SDK doesn't play, which has no length it knows, and keeps its stamps.
- **A recording without sound is unchanged:** its pictures keep the recorder's clock.

## Alternatives considered

- **Keeping the stamps, as ADR 0009 did:** right on generated files, and audibly wrong on a real one.
- **Easing each sound frame towards its stamp, a little at a time:** it follows the drift without touching the pictures, and was built first. But a sound frame moved by 40 µs leaves that much between it and the one before, which Firefox's and WebKit's decoders pass on as gaps between chunks, and which becomes a dropped or doubled sample every few frames.
- **Sound end to end, and the pictures left on the recorder's clock:** no artefacts, but the sound falls behind the picture by the drift: a quarter of a second in ten minutes, a second and a half in an hour.
- **Resampling the sound to the recorder's clock:** what a broadcast chain would do. It's a different order of work, for a difference the pictures absorb for nothing.

## Consequences

- **A real recording's sound plays and exports without stutter,** and stays with its picture however long it is.
- **A recording's length is its sound's,** where it has sound: the ten-minute recording measures 600.02 s, its 15,000 sound frames, where the stamps said 600.27 s.
- **Pictures aren't exactly 40 ms apart any more** in a recording whose clocks drift: 39.98 ms in this one. Nothing shows it; an export at 25 frames a second drops one picture in about 2,400.
- **The picture leads its sound by up to the stamps' usual lateness,** under a frame here. A recorder that stamps sound much later than this one would show more, and would need its own measurement.
- **Proved on one recording,** and on `recorder.dav`, a generated fixture with that recording's framing and its sound stamps' lateness and drift, over the same synthetic picture and tone as the other fixtures. The recording itself is a real camera's, which may show a person or a place, so nothing was cut from it.

## What the real recording showed

On 2026-11-29 the maintainer supplied a recording from a Dahua camera: ten minutes, 321 MB, H.264 Main at 1920 × 1080 and 25 frames a second, with G.711 A-law at 8 kHz, one channel. It was read where it lay and never committed. It went through the SDK's own path in the pinned image, on Chromium, Firefox and WebKit, with every limit at its default.

- **The layout is as ADR 0009 took it to be.** All 30,294 frames start with `DHAV`, with nothing between them or after the last. Every picture and sound frame ends with its `dhav` trailer, whose length is the frame's. So the strict trailer check refuses nothing here. The header's last byte is the low byte of the sum of the 23 before it. Neither that nor the trailer's length is checked, still: one recorder's file isn't a specification, and a refusal there would protect nothing.
- **Every key picture carries its parameter sets,** 302 of them, one every two seconds. Each is followed by a data frame (`0xF1`), which is skipped.
- **Picture frames carry a tag no reader names, `0xB8`,** last in the extension area. Reading the tags stops there, having read everything it uses.
- **It hits no limit and raises no warning.** The probe takes 0.8 to 3.5 s, about what reading the file takes, and the index is 615 kB.
- **It decodes, plays and exports.** Pictures decode at 1920 × 1080 from any key picture; playback draws 25 frames a second with one to three dropped in four seconds of a loaded test machine; a five-second trim from the middle exports to MP4 with every frame on the grid, as H.264 with Opus, or AAC in WebKit.
- **The jump thresholds hold.** From one frame to the next in the file, the counter steps between −50 and +100 ms, and the dates never disagree with it: nothing is taken for a jump, against a threshold of 500 ms. The eleven longer steps between pictures, 80 to 120 ms, are pictures the camera dropped, and are kept.
- **The sound's stamps were the one thing it broke,** and the reason for this record. With the decision above, every sound window lines up with the one before in all three engines, and the recording measures 600.02 s, which is its 15,000 sound frames.
- **Still unsettled:** it's one recorder and one continuous recording. It has no gap, no clock change, no AAC, and one channel, so the closing of jumps, and the codecs named but not played, are as provisional as before.

