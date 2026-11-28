---
name: Spindown preset compatibility
description: Why fixing the spindown slider kept it an on/off effect rather than making it a duration setting.
---

Keep existing spindown preset values as off/on, not a duration in seconds.

**Why:** The unresponsive-slider fix deliberately retained the existing two-second ending and numeric off/on preset values, rather than silently reinterpreting users' saved enabled effects as a one-second duration.

**How to apply:** If adjustable spindown length is requested later, add a separate duration parameter or an explicit compatible migration instead of changing the meaning of the existing value.
