import alibaba from '@lobehub/icons-static-svg/icons/alibabacloud.svg?no-inline'
import anthropic from '@lobehub/icons-static-svg/icons/anthropic.svg?no-inline'
import arcee from '@lobehub/icons-static-svg/icons/arcee.svg?no-inline'
import azureFoundry from '@lobehub/icons-static-svg/icons/azureai.svg?no-inline'
import bedrock from '@lobehub/icons-static-svg/icons/bedrock.svg?no-inline'
import commandCode from '@lobehub/icons-static-svg/icons/commandcode.svg?no-inline'
import deepinfra from '@lobehub/icons-static-svg/icons/deepinfra.svg?no-inline'
import deepseek from '@lobehub/icons-static-svg/icons/deepseek.svg?no-inline'
import fireworks from '@lobehub/icons-static-svg/icons/fireworks.svg?no-inline'
import gmi from '@lobehub/icons-static-svg/icons/gmicloud.svg?no-inline'
import google from '@lobehub/icons-static-svg/icons/google.svg?no-inline'
import huggingface from '@lobehub/icons-static-svg/icons/huggingface.svg?no-inline'
import kilo from '@lobehub/icons-static-svg/icons/kilocode.svg?no-inline'
import kimi from '@lobehub/icons-static-svg/icons/kimi.svg?no-inline'
import lmstudio from '@lobehub/icons-static-svg/icons/lmstudio.svg?no-inline'
import meta from '@lobehub/icons-static-svg/icons/meta.svg?no-inline'
import minimax from '@lobehub/icons-static-svg/icons/minimax.svg?no-inline'
import nebius from '@lobehub/icons-static-svg/icons/nebius.svg?no-inline'
import nous from '@lobehub/icons-static-svg/icons/nousresearch.svg?no-inline'
import novita from '@lobehub/icons-static-svg/icons/novita.svg?no-inline'
import nvidia from '@lobehub/icons-static-svg/icons/nvidia.svg?no-inline'
import ollama from '@lobehub/icons-static-svg/icons/ollama.svg?no-inline'
import openai from '@lobehub/icons-static-svg/icons/openai.svg?no-inline'
import opencode from '@lobehub/icons-static-svg/icons/opencode.svg?no-inline'
import openrouter from '@lobehub/icons-static-svg/icons/openrouter.svg?no-inline'
import qwen from '@lobehub/icons-static-svg/icons/qwen.svg?no-inline'
import stepfun from '@lobehub/icons-static-svg/icons/stepfun.svg?no-inline'
import tencent from '@lobehub/icons-static-svg/icons/tencentcloud.svg?no-inline'
import upstage from '@lobehub/icons-static-svg/icons/upstage.svg?no-inline'
import vercel from '@lobehub/icons-static-svg/icons/vercel.svg?no-inline'
import vertex from '@lobehub/icons-static-svg/icons/vertexai.svg?no-inline'
import vllm from '@lobehub/icons-static-svg/icons/vllm.svg?no-inline'
import xai from '@lobehub/icons-static-svg/icons/xai.svg?no-inline'
import xiaomi from '@lobehub/icons-static-svg/icons/xiaomimimo.svg?no-inline'
import zai from '@lobehub/icons-static-svg/icons/zai.svg?no-inline'
import { Server } from 'lucide-react'

const logos = new Map([
  ['ai-gateway', vercel],
  ['alibaba', alibaba],
  ['alibaba-cn', alibaba],
  ['alibaba-coding-plan', alibaba],
  ['alibaba-coding-plan-cn', alibaba],
  ['alibaba-token-plan', alibaba],
  ['alibaba-token-plan-cn', alibaba],
  ['anthropic', anthropic],
  ['arcee', arcee],
  ['azure-foundry', azureFoundry],
  ['bedrock', bedrock],
  ['commandcode', commandCode],
  ['deepinfra', deepinfra],
  ['deepseek', deepseek],
  ['fireworks', fireworks],
  ['gmi', gmi],
  ['google', google],
  ['huggingface', huggingface],
  ['kilo', kilo],
  ['kilocode', kilo],
  ['kimi-coding', kimi],
  ['kimi-coding-cn', kimi],
  ['kimi-for-coding', kimi],
  ['lmstudio', lmstudio],
  ['meta-ai', meta],
  ['minimax', minimax],
  ['minimax-cn', minimax],
  ['minimax-oauth', minimax],
  ['moonshot', kimi],
  ['nebius', nebius],
  ['nebius-token-factory', nebius],
  ['nous', nous],
  ['novita', novita],
  ['novita-ai', novita],
  ['nvidia', nvidia],
  ['ollama', ollama],
  ['ollama-cloud', ollama],
  ['openai', openai],
  ['openai-api', openai],
  ['openai-codex', openai],
  ['opencode', opencode],
  ['opencode-go', opencode],
  ['opencode-zen', opencode],
  ['openrouter', openrouter],
  ['qwen-oauth', qwen],
  ['stepfun', stepfun],
  ['tencent-tokenhub', tencent],
  ['tencent-tokenplan', tencent],
  ['upstage', upstage],
  ['vercel', vercel],
  ['vertex', vertex],
  ['vllm', vllm],
  ['xai', xai],
  ['xai-oauth', xai],
  ['xiaomi', xiaomi],
  ['zai', zai],
])

export function ProviderLogo({ provider }: { provider?: string }) {
  if (!provider) return null

  const logo = logos.get(
    provider
      .trim()
      .toLowerCase()
      .replace(/^custom:/, ''),
  )
  return logo ? (
    <img src={logo} alt="" width={16} height={16} className="size-4 shrink-0 dark:invert" />
  ) : (
    <Server aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
  )
}
