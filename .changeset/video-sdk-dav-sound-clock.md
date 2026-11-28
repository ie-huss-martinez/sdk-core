---
"@hussmartinez/video-sdk": patch
---

A DAV recording's sound no longer stutters. Recorders stamp sound late and unevenly, which made playback and exports repeat or drop a few hundredths of a second of sound several times a second on real recordings. Sound is now placed by its samples, end to end, and the picture follows the sound's clock, so the two stay together over a long recording. Nothing changes in the API; a recording's `duration` is now the length of its sound and picture as played, which can differ from before by a fraction of a second.
