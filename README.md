# dsh-todo-freshness-guard

English | [简体中文](README.zh-CN.md)

An out-of-tree [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) Guard that keeps an unfinished `todo_write` list current during long agent turns.

## Behavior

After a successful `todo_write` contains unfinished items, the Guard counts non-bookkeeping tool attempts for that Session:

- At `reminderAfterCalls`, it injects one model-visible reminder to reconcile the complete todo list.
- After `blockAfterCalls`, it denies ordinary tools until another complete `todo_write` replaces the list.
- Native calls and Code Mode SDK sub-dispatches share the counter.
- `todo_write` always remains reachable.
- The outer `run_code` transport remains reachable so Code Mode can call `todo_write`.
- A completed or empty todo list disables enforcement.

This plugin fixes stale `todo_write` state. It does not replace or patch the filesystem Write tool.

## Compatibility

- DeepSeek Harness: `0.1.0-rc.6`
- Node.js: `^22.19.0 || >=24.0.0`
- Package status: community preview

## Install

Install the compatible DSH CLI, then add the release archive to the profile that should enforce the Guard:

```sh
npm install --global @deepseek-ai/dsh@0.1.0-rc.6
dsh plugin --profile web add https://github.com/lamost423/dsh-todo-freshness-guard/releases/download/v0.1.1/dsh-todo-freshness-guard-0.1.1.tgz
dsh web
```

To install from a checkout instead:

```sh
git clone https://github.com/lamost423/dsh-todo-freshness-guard.git
cd dsh-todo-freshness-guard
corepack enable
pnpm install --frozen-lockfile
pnpm build
dsh plugin --profile web add .
dsh web
```

The package contributes this default patch layer:

```yaml
- insert:
    - id: todo-freshness-guard
      name: dsh-todo-freshness-guard
      config:
        reminderAfterCalls: 5
        blockAfterCalls: 8
```

Profile and command-line patch layers applied after this bundle may replace the row configuration. `blockAfterCalls` must be an integer greater than `reminderAfterCalls`; both values must be positive integers.

Remove it with:

```sh
dsh plugin --profile web remove dsh-todo-freshness-guard
```

## Verify

```sh
pnpm check
pnpm pack --pack-destination /tmp
```

The test suite covers the native and Code Mode policies, concurrent resets, Loader composition, the packed Bundle contract, and an actual Web startup through official DSH `0.1.0-rc.6`.

## License

MIT. Derived portions retain the DeepSeek Harness license; see [`NOTICE`](NOTICE).
