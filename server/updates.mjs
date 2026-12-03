const cacheDuration = 5 * 60 * 1000

async function latestRelease(repository) {
  try {
    const response = await fetch(`https://api.github.com/repos/${repository}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) {
      await response.body?.cancel()
      return null
    }
    const release = await response.json()
    if (
      release?.draft !== false ||
      release.prerelease !== false ||
      typeof release.tag_name !== 'string' ||
      !release.tag_name.trim()
    ) {
      return null
    }
    return {
      version: release.tag_name,
      url: `https://github.com/${repository}/releases/tag/${encodeURIComponent(release.tag_name)}`,
    }
  } catch {
    return null
  }
}

export function updateRoutes(app) {
  let cached
  let pending

  app.get('/ui-api/updates', async (c) => {
    if (!cached || Date.now() - cached.checkedAt >= cacheDuration) {
      pending ??= Promise.all([
        latestRelease('NousResearch/hermes-agent'),
        latestRelease('ragnarok22/hermes-ui'),
      ])
        .then(([hermesAgent, hermesUi]) => {
          cached = { hermesAgent, hermesUi, checkedAt: Date.now() }
        })
        .finally(() => {
          pending = undefined
        })
      await pending
    }
    return c.json(cached, 200, { 'Cache-Control': 'no-store' })
  })
}
