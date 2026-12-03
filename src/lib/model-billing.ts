import type { ModelInventory, ModelSelection } from '@/api/models'

// Hermes doesn't identify the active plan on these routes. Some accept API keys
// for subscriptions too, so a key or a catalog price alone doesn't prove metered billing.
const ambiguousOrIncludedProviders = new Set([
  'alibaba-coding-plan',
  'alibaba-coding-plan-cn',
  'alibaba-token-plan',
  'alibaba-token-plan-cn',
  'kimi-coding',
  'kimi-coding-cn',
  'kimi-for-coding',
  'minimax',
  'minimax-cn',
  'minimax-oauth',
  'nous',
  'openai-codex',
  'opencode-go',
  'qwen-oauth',
  'stepfun',
  'tencent-tokenplan',
  'xai-oauth',
  'zai',
])

export function isMeteredProvider(provider: ModelInventory['providers'][number]) {
  if (
    provider.authenticated === false ||
    provider.plan_usage ||
    ambiguousOrIncludedProviders.has(provider.slug)
  ) {
    return false
  }

  if (provider.auth_type != null) return provider.auth_type === 'api_key'

  // Active API-key providers can be marked "built-in" without auth_type.
  // Anthropic can appear in that group with a Claude subscription credential.
  return provider.source === 'built-in' && provider.slug !== 'anthropic'
}

export function isMeteredModel(
  catalog: ModelInventory | undefined,
  selection: ModelSelection | undefined,
  sessionModel: string | null | undefined,
) {
  if (!catalog) return false

  const provider = catalog.providers.find(({ slug }) => slug === (selection ?? catalog).provider)
  if (!provider || !isMeteredProvider(provider)) return false

  const model = selection?.model || sessionModel || catalog.model
  // A stored session exposes the model name but not its provider. Don't borrow
  // the default provider's billing when the saved model isn't in its catalog.
  if (!selection && model !== catalog.model && !provider.models.includes(model)) return false
  return provider.pricing?.[model]?.free !== true
}
