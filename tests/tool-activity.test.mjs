import assert from 'node:assert/strict'
import test from 'node:test'
import {
  approvalToolId,
  denyTool,
  describeToolError,
  settleTools,
  storedToolStatus,
  updateTools,
} from '../src/lib/tool-activity.ts'

const terminal = { tool: 'terminal' }

test('matches overlapping tool calls by ID and keeps input separate from the result', () => {
  let tools = updateTools([], {
    ...terminal,
    event: 'tool.started',
    tool_call_id: 'first',
    preview: 'pwd',
  })
  tools = updateTools(tools, {
    ...terminal,
    event: 'tool.started',
    tool_call_id: 'second',
    preview: 'git status',
  })
  tools = updateTools(tools, {
    ...terminal,
    event: 'tool.completed',
    tool_call_id: 'second',
    preview: 'clean',
  })
  tools = updateTools(tools, {
    ...terminal,
    event: 'tool.completed',
    tool_call_id: 'first',
    error: true,
    preview: '',
  })

  assert.deepEqual(
    tools.map(({ status, input, output }) => [status, input, output]),
    [
      ['failed', 'pwd', undefined],
      ['completed', 'git status', 'clean'],
    ],
  )
})

test('legacy completions consume pending starts in order', () => {
  let tools = updateTools([], { ...terminal, event: 'tool.started', preview: 'pwd' })
  tools = updateTools(tools, { ...terminal, event: 'tool.started', preview: 'git status' })
  tools = updateTools(tools, { ...terminal, event: 'tool.completed', preview: '/workspace' })
  tools = updateTools(tools, { ...terminal, event: 'tool.completed', preview: 'clean' })
  assert.deepEqual(
    tools.map(({ input, output }) => [input, output]),
    [
      ['pwd', '/workspace'],
      ['git status', 'clean'],
    ],
  )
})

test('keeps an explicitly denied action denied when the result preview is missing', () => {
  const call = { ...terminal, tool_call_id: 'call' }
  let tools = updateTools([], { ...call, event: 'tool.started', preview: 'example command' })
  tools = denyTool(tools, approvalToolId(tools, 'example command'))
  tools = updateTools(tools, { ...call, event: 'tool.completed', error: true, preview: '' })
  assert.equal(tools.length, 1)
  assert.equal(tools[0].status, 'denied')
})

test('distinguishes a blocked result, a tool failure, and a run ending without a result', () => {
  const tools = updateTools([], {
    ...terminal,
    event: 'tool.completed',
    error: true,
    preview: '{"status": "blocked", "error": "Command denied"}',
  })
  const pending = updateTools(tools, { ...terminal, event: 'tool.started', preview: 'pwd' })
  assert.deepEqual(
    settleTools(pending, 'cancelled').map(({ status }) => status),
    ['denied', 'interrupted'],
  )
  assert.equal(settleTools(pending, 'completed')[1].status, 'unconfirmed')
})

test('uses the same outcome for live and saved results without an explicit event status', () => {
  for (const [preview, expected] of [
    ['{"success":false}', 'failed'],
    ['{"exit_code":2}', 'failed'],
    ['{"status":"cancelled"}', 'interrupted'],
    ['BLOCKED: action denied', 'denied'],
    ['{"success":true,"exit_code":0}', 'completed'],
  ]) {
    const [tool] = updateTools([], { ...terminal, event: 'tool.completed', preview })
    assert.equal(tool.status, expected)
    assert.equal(storedToolStatus(preview), expected)
  }
})

test('extracts real stack frames from previews and leaves message-only errors without frames', () => {
  assert.deepEqual(describeToolError('Missing file\nTry a different path'), {
    title: 'Missing file',
  })
  const jsFrame = '    at run (src/task.js:3:14)'
  const jsError = 'TypeError: missing value'
  assert.deepEqual(describeToolError(JSON.stringify({ error: [jsError, jsFrame].join('\n') })), {
    title: jsError,
    trace: { message: jsError, frames: [jsFrame] },
  })
  const pythonFrames = ['Traceback (most recent call last):', '  File "main.py", line 3, in run']
  const pythonError = 'ValueError: missing value'
  assert.deepEqual(
    describeToolError(JSON.stringify({ output: [...pythonFrames, pythonError].join('\n') })),
    {
      title: pythonError,
      trace: { message: pythonError, frames: pythonFrames },
    },
  )
})
