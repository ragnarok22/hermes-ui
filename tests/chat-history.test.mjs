import assert from 'node:assert/strict'
import test from 'node:test'
import { matchesChatMessage, mergeChatActivity, readChatHistory } from '../src/lib/chat-history.ts'

function call(id, command) {
  return { id, function: { name: 'terminal', arguments: JSON.stringify({ command }) } }
}

test('restores parallel calls, thoughts and progress alongside the saved reply', () => {
  const messages = readChatHistory([
    { id: 1, role: 'user', content: 'Check the workspace.' },
    {
      id: 2,
      role: 'assistant',
      content: 'Checking the repo.',
      reasoning: 'I should inspect the workspace.',
      tool_calls: JSON.stringify([call('a', 'pwd'), call('b', 'git status --short')]),
    },
    {
      id: 3,
      role: 'tool',
      tool_call_id: 'b',
      content: '{"exit_code":1,"output":"not a repository"}',
    },
    { id: 4, role: 'tool', tool_call_id: 'a', content: '/workspace' },
    {
      id: 5,
      role: 'assistant',
      content: 'This is not a Git repository.',
      reasoning_content: 'The Git check failed.',
    },
  ])

  assert.deepEqual(
    messages.map(({ id, text }) => [id, text]),
    [
      ['1', 'Check the workspace.'],
      ['5', 'This is not a Git repository.'],
    ],
  )
  const { activity } = messages[1]
  assert.deepEqual(activity.thoughts, ['I should inspect the workspace.', 'The Git check failed.'])
  assert.deepEqual(activity.updates, ['Checking the repo.'])
  assert.equal(matchesChatMessage(messages[1], '2'), true)
  assert.equal(matchesChatMessage(messages[1], '3'), false)
  assert.deepEqual(
    activity.tools.map(({ status, input, output }) => [status, input, output]),
    [
      ['completed', '{"command":"pwd"}', '/workspace'],
      ['failed', '{"command":"git status --short"}', '{"exit_code":1,"output":"not a repository"}'],
    ],
  )
})

test('reused call IDs, aliases, and hidden rows do not corrupt history', () => {
  const messages = readChatHistory([
    {
      id: 1,
      role: 'assistant',
      display_kind: 'hidden',
      reasoning: 'Hidden stuff',
      tool_calls: [call('hidden', 'hidden')],
    },
    {
      id: 2,
      role: 'assistant',
      content: '',
      tool_calls: [{ ...call('shared', 'pwd'), response_item_id: 'alias' }],
    },
    { id: 3, role: 'tool', tool_call_id: 'alias', content: '/workspace' },
    { id: 4, role: 'assistant', content: null, tool_calls: [call('shared', 'example command')] },
    {
      id: 5,
      role: 'tool',
      tool_call_id: 'shared',
      content: '{"status":"blocked","error":"Denied"}',
    },
    { id: 6, role: 'user', content: 'Continue.' },
  ])

  const [previous, next] = messages
  assert.equal(previous.text, '')
  assert.equal(next.text, 'Continue.')
  assert.deepEqual(previous.activity.thoughts, [])
  assert.deepEqual(
    previous.activity.tools.map(({ status }) => status),
    ['completed', 'denied'],
  )
  assert.equal(new Set(previous.activity.tools.map(({ id }) => id)).size, 2)
})

test('legacy results retire their call aliases without removing aliases reused by a pending call', () => {
  const [message] = readChatHistory([
    {
      id: 1,
      role: 'assistant',
      content: '',
      tool_calls: [
        { ...call('first', 'pwd'), response_item_id: 'shared' },
        { ...call('second', 'ls'), response_item_id: 'shared' },
      ],
    },
    { id: 2, role: 'tool', tool_name: 'terminal', content: '/workspace' },
    { id: 3, role: 'tool', tool_call_id: 'shared', content: 'README.md' },
    { id: 4, role: 'tool', tool_call_id: 'first', content: 'Unmatched result' },
  ])

  assert.deepEqual(
    message.activity.tools.map(({ id, output }) => [id, output]),
    [
      ['tool:first', '/workspace'],
      ['tool:second', 'README.md'],
      ['result:4', 'Unmatched result'],
    ],
  )
})

test('merges the saved result into the live trace without duplicating the action or thought', () => {
  const [message] = readChatHistory([
    {
      id: 1,
      role: 'assistant',
      reasoning_content: 'Checking the path.',
      tool_calls: [call('a', 'pwd')],
    },
    { id: 2, role: 'tool', tool_call_id: 'a', content: '/workspace' },
    { id: 3, role: 'assistant', content: 'Done.' },
  ])
  const merged = mergeChatActivity(message.activity, {
    running: false,
    seconds: 8,
    thoughts: ['Checking the path.'],
    tools: [
      { id: 'tool:a', label: 'terminal', kind: 'terminal', status: 'completed', input: 'pwd' },
    ],
  })
  assert.equal(merged.seconds, 8)
  assert.equal(merged.tools.length, 1)
  assert.equal(merged.tools[0].output, '/workspace')
  assert.deepEqual(merged.thoughts, ['Checking the path.'])
})
