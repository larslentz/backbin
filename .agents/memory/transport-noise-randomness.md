---
name: Seeded transport-noise streams
description: Keep needle and lead-out sounds deterministic without changing surface event timing.
---

Use an independent seeded random stream for transport-only sounds such as needle contact and lead-out groove noise. Do not consume the surface event generator for these textures.

**Why:** Adding transport sound should not perturb the reproducible sequence of scratches and crackle.

**How to apply:** Keep transport transients and beds on their own seeded stream when modifying the record worklet, and reset that stream when the seed changes.
