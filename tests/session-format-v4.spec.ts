import { describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { CallId, createUserMessage } from '@deepseek-ai/dsh-llm'
import { SessionId, type SessionEvent } from '@deepseek-ai/dsh-session'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { mountAgentLoopTestDependencies } from '@deepseek-ai/dsh-agent-loop-testkit'
import { defineTool } from '@deepseek-ai/dsh-tools'
import * as ToolTodo from '@deepseek-ai/dsh-tool-todo'
import * as TodoFreshness from '../src/index.ts'
import type { Config } from '../src/index.ts'
import { MockAdapter, textResponse, toolCallResponse } from './mock-adapter.ts'

// Host 0.1.7 writes Session format 4, which refuses `source.kind === 'plugin'`;
// the pinned rc.6 packages write format 0, so only the guard sees version 4 here.
vi.mock('@deepseek-ai/dsh-session', async importOriginal => ({
  ...await importOriginal<typeof import('@deepseek-ai/dsh-session')>(),
  SESSION_FORMAT_VERSION: 4,
}))

const ACTIVE_TODOS = [{ content: 'ship the fix', status: 'in_progress' as const }]

function waitForIdle(ctx: Context, agent: Agent): Promise<void> {
  return new Promise((resolve) => {
    const dispose = ctx.on('agent/status', ({ agent: subject, status }) => {
      if (subject === agent && status === 'idle') {
        dispose()
        resolve()
      }
    })
  })
}

async function harness(config: Config) {
  const ctx = new Context()
  await mountAgentLoopTestDependencies(ctx)
  await ctx.plugin(AgentLoop, { agents: [] })
  await ctx.plugin(ToolTodo, { allowParallelInProgress: true })
  await ctx.plugin(TodoFreshness, config)
  ctx.tools.register(defineTool({
    name: 'probe',
    description: 'Record one work call.',
    parameters: { label: { type: 'string', required: true } },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    execute: args => Promise.resolve(args.label),
  }))
  return ctx
}

describe('Session format 4 attribution', () => {
  it('attributes the reminder to the guard\'s own producer kind', async () => {
    const ctx = await harness({ reminderAfterCalls: 1, blockAfterCalls: 3 })
    const agent = ctx.agentLoop.create(SessionId('format-v4-direct'), { provider: 'mock', model: 'mock' })
    const signal = new AbortController().signal
    await ctx.tools.execute({
      signal, callId: CallId('todo'), name: 'todo_write', arguments: { todos: ACTIVE_TODOS }, agent,
    })

    const result = await ctx.tools.execute({
      signal, callId: CallId('probe'), name: 'probe', arguments: { label: 'one' }, agent,
    })

    // The V3-to-V4 migration maps `{ kind: 'plugin', plugin: 'todo-freshness-guard' }`
    // to exactly this source, so migrated and newly written reminders agree.
    expect(result.additionalContexts?.map(context => context.source)).toEqual([
      { kind: 'plugin:todo-freshness-guard', form: 'notice', summary: 'Todo status stale after 1 calls' },
    ])
  })

  it('appends the attributed reminder through the agent loop', async () => {
    const ctx = await harness({ reminderAfterCalls: 2, blockAfterCalls: 3 })
    ctx.llm.registerAdapter(['mock'], new MockAdapter([
      toolCallResponse('todo-1', 'todo_write', { todos: ACTIVE_TODOS }),
      toolCallResponse('p1', 'probe', { label: 'one' }),
      toolCallResponse('p2', 'probe', { label: 'two' }),
      textResponse('done'),
    ]))
    const agent = ctx.agentLoop.create(SessionId('format-v4-loop'), { provider: 'mock', model: 'mock' })
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'go' }], source: { kind: 'user' } }))
    await waitForIdle(ctx, agent)

    const reminders = [...agent.session.events].filter((event): event is Extract<SessionEvent, { type: 'user/message' }> =>
      event.type === 'user/message'
      && event.data.content.some(block => block.type === 'text' && block.text.startsWith('Task status is stale')))
    expect(reminders.map(event => event.data.source)).toEqual([
      { kind: 'plugin:todo-freshness-guard', form: 'notice', summary: 'Todo status stale after 2 calls' },
    ])
  })
})
