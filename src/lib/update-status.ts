const versionPattern =
  /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[\da-z-]+(?:\.[\da-z-]+)*)?(?:\+[\da-z-]+(?:\.[\da-z-]+)*)?$/i

// The candidate must be stable, so only the installed version can lose a prerelease tiebreak.
export function isUpdateAvailable(installed?: string, latest?: string) {
  const current = installed?.trim().match(versionPattern)
  const candidate = latest?.trim().match(versionPattern)
  if (!current || !candidate || candidate[4]) return undefined

  for (let part = 1; part <= 3; part++) {
    const difference = BigInt(candidate[part]) - BigInt(current[part])
    if (difference !== 0n) return difference > 0n
  }
  return Boolean(current[4])
}
