# dsh-todo-freshness-guard

[English](README.md) | 简体中文

这是一个仓库外的 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) Guard，用于避免 Agent 在长任务中长期不更新未完成的 `todo_write` 列表。

## 行为

一次成功的 `todo_write` 包含未完成事项后，Guard 会按 Session 统计非记账类工具调用：

- 达到 `reminderAfterCalls` 时，向模型注入一次提醒，要求重新同步完整 Todo 列表。
- 超过 `blockAfterCalls` 后，拒绝普通工具，直到新的完整 `todo_write` 替换旧列表。
- 原生调用与 Code Mode SDK 子调用共用计数器。
- `todo_write` 始终可用。
- 外层 `run_code` 始终可用，保证 Code Mode 能调用 `todo_write`。
- Todo 列表为空或全部完成时，约束自动关闭。

本插件修复的是 `todo_write` 状态长期不更新的问题，不会替换或修改文件系统 Write 工具。

## 兼容范围

- DeepSeek Harness：`0.1.0-rc.6`
- Node.js：`^22.19.0 || >=24.0.0`
- 当前状态：社区预览版

## 安装

先安装兼容版本的 DSH CLI，再把 Release 压缩包添加到需要启用 Guard 的 Profile：

```sh
npm install --global @deepseek-ai/dsh@0.1.0-rc.6
dsh plugin --profile web add https://github.com/lamost423/dsh-todo-freshness-guard/releases/download/v0.1.0/dsh-todo-freshness-guard-0.1.0.tgz
dsh web
```

也可以从工作副本安装：

```sh
git clone https://github.com/lamost423/dsh-todo-freshness-guard.git
cd dsh-todo-freshness-guard
corepack enable
pnpm install --frozen-lockfile
pnpm build
dsh plugin --profile web add .
dsh web
```

插件默认贡献以下 Patch：

```yaml
- insert:
    - id: todo-freshness-guard
      name: dsh-todo-freshness-guard
      config:
        reminderAfterCalls: 5
        blockAfterCalls: 8
```

后加载的 Profile 或命令行 Patch 可以覆盖这一行配置。两个参数都必须是正整数，且 `blockAfterCalls` 必须大于 `reminderAfterCalls`。

移除插件：

```sh
dsh plugin --profile web remove dsh-todo-freshness-guard
```

## 验证

```sh
pnpm check
pnpm pack --pack-destination /tmp
```

测试覆盖原生模式、Code Mode、并发重置、Loader 组合、发布压缩包 Bundle 契约，以及通过官方 DSH `0.1.0-rc.6` 完成真实 Web 启动。

## 许可证

MIT。衍生部分继续遵守 DeepSeek Harness 许可证，详见 [`NOTICE`](NOTICE)。
