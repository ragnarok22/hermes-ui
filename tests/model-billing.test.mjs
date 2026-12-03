import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isMeteredModel } from '../src/lib/model-billing.ts'

const catalog = {
  model: 'gpt',
  provider: 'openai-codex',
  providers: [
    { slug: 'openai-codex', name: 'ChatGPT', models: ['gpt'], auth_type: 'oauth_external' },
    {
      slug: 'openrouter',
      name: 'OpenRouter',
      models: ['gpt', 'free'],
      source: 'built-in',
      pricing: { free: { free: true } },
    },
    { slug: 'opencode-go', name: 'OpenCode Go', models: ['gpt'], auth_type: 'api_key' },
    { slug: 'anthropic', name: 'Anthropic', models: ['claude'], source: 'built-in' },
    { slug: 'custom', name: 'Custom', models: ['gpt'], source: 'user-config' },
    { slug: 'api', name: 'API', models: ['gpt'], auth_type: 'api_key' },
    { slug: 'plan', name: 'Plan', models: ['gpt'], auth_type: 'api_key', plan_usage: {} },
  ],
}

test('the provider determines billing even when the same model is in multiple catalogs', () => {
  assert.equal(isMeteredModel(catalog, undefined, 'gpt'), false)
  assert.equal(isMeteredModel(catalog, { provider: 'openrouter', model: 'gpt' }, 'gpt'), true)
  assert.equal(isMeteredModel(catalog, { provider: 'api', model: 'gpt' }, 'gpt'), true)
  assert.equal(isMeteredModel(catalog, { provider: 'opencode-go', model: 'gpt' }, 'gpt'), false)
})

test('hides estimates for free models and routes without confirmed per-use billing', () => {
  const apiDefault = { ...catalog, provider: 'openrouter' }
  assert.equal(isMeteredModel(apiDefault, undefined, 'gpt'), true)
  assert.equal(isMeteredModel(apiDefault, undefined, 'free'), false)
  assert.equal(isMeteredModel(apiDefault, undefined, 'claude'), false)
  assert.equal(isMeteredModel(catalog, { provider: 'anthropic', model: 'claude' }), false)
  assert.equal(isMeteredModel(catalog, { provider: 'custom', model: 'gpt' }), false)
  assert.equal(isMeteredModel(catalog, { provider: 'plan', model: 'gpt' }), false)
  assert.equal(isMeteredModel(undefined, undefined, 'gpt'), false)
})
