const prefix = 'hermes-ui:active-run:'

export function trackedRun(sessionId: string) {
  try {
    return localStorage.getItem(prefix + sessionId) || undefined
  } catch {
    return undefined
  }
}

export function trackRun(sessionId: string, runId: string) {
  try {
    localStorage.setItem(prefix + sessionId, runId)
  } catch {
    // The run can still be followed in the current tab.
  }
}

export function forgetRun(sessionId: string, runId: string) {
  try {
    if (trackedRun(sessionId) === runId) localStorage.removeItem(prefix + sessionId)
  } catch {
    // Storage may be unavailable in this browser.
  }
}
