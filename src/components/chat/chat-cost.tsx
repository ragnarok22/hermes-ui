const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 4,
})

export function ChatCost({ estimate }: { estimate?: number | null }) {
  if (typeof estimate !== 'number' || !Number.isFinite(estimate) || estimate < 0) return null

  const amount = estimate > 0 && estimate < 0.0001 ? `<${usd.format(0.0001)}` : usd.format(estimate)
  return (
    <p
      className="self-end pr-2 text-right text-[11px] leading-none tabular-nums text-muted-foreground"
      role="status"
    >
      Estimated cost · {amount} USD
    </p>
  )
}
