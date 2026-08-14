# Repository guidance

This repository contains one out-of-tree DeepSeek Harness Guard. Preserve standalone installation through `dsh.bundle.patch`, keep `todo_write` and the outer `run_code` transport reachable, and test native plus Loader-composed tool execution. Do not publish under the `@deepseek-ai` scope.

Run `pnpm check` before every push. Do not commit generated `lib/`, credentials, DSH profiles, or user Session data.
