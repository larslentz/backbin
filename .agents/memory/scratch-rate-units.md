---
name: Scratch rate units
description: User intent behind changing scratch frequency and existing preset semantics.
---

Existing scratch frequency preset numbers are to be reinterpreted as events per minute, not converted to preserve their previous per-second rate.

**Why:** The user explicitly said, "Reinterpret the existing presets," after being offered a compatibility-preserving seconds-to-minutes display conversion, and later confirmed, "Scratch Frequency works well."

**How to apply:** Do not add an automatic ×60 migration for old custom presets. The user supplied a guide with 0 Off, 1–2/min Rare, 3–6/min Occasional, 8–15/min Frequent, and 20–30/min Heavy.
