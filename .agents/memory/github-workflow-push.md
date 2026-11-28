---
name: GitHub workflow push permissions
description: Why a fine-grained token can still appear to use the Replit OAuth connection when pushing workflows.
---

For token-authorized GitHub workflow updates, check Git URL rewrites if GitHub still reports missing OAuth workflow scope.

**Why:** This environment rewrites GitHub HTTPS remotes to an internal proxy. An authorization header scoped to github.com does not reach that proxy, so the push can use the existing OAuth credential despite a valid fine-grained token.

**How to apply:** For the explicitly authorized push only, use a process-scoped, longer-match Git URL rewrite for the exact repository URL to keep the request on github.com. Supply token authentication through child-process environment configuration, never command-line token literals, logs, stored Git config, or remote URLs. Preserve normal remote settings. Ask the user to revoke the temporary token and remove its secret when finished.
