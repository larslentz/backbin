---
name: Audio worklet clocks
description: Why noise can sound different after a graph rebuild even when seed initialization is correct.
---

Distinguish time since processor creation from the audio context's scheduling clock.

**Why:** First playback near context time zero hid a clock mismatch. Rebuilding after a seed edit made the surface processor treat ordinary playback as an extended lead-in, adding unintended hiss. Isolated offline renders did not reproduce it because their contexts started at zero.

**How to apply:** Diagnose restart-dependent audio differences with an already-running context and the full load/render/playback flow, not just fresh OfflineAudioContexts. Use context-frame time for scheduled source boundaries and track offsets; retain processor-local time only where local modulation phase is intentional. Verify both configured noise and zero-noise settings before and after rebuilding.
