function getStoredUser(): { institutionId?: string } | null {
  if (typeof window === "undefined") return null
  try {
    const raw = localStorage.getItem("elmkusoma_current_user")
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

/**
 * The thrown Error carries the HTTP status so callers can distinguish cases that share a
 * message shape - most importantly a 404 ("this article does not exist", a real state to render)
 * from a 500 ("something broke", an error to report). Before this was added the status was lost
 * whenever the body had an `error` field, because `body.error` replaced it entirely.
 */
export interface ApiError extends Error {
  status: number
}

export function isApiError(error: unknown, status: number): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { status?: unknown }).status === status
  )
}

export async function appFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const token = typeof window !== "undefined" ? localStorage.getItem("elmkusoma_access_token") : null
  const user = getStoredUser()
  const institutionId = user?.institutionId
  const res = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      // Institution context is OPTIONAL: an independent teacher/learner has no school and
      // must never be sent a fabricated one (the old hardcoded HQ fallback made their
      // requests look school-affiliated). Without the header the server resolves context
      // from the account's own membership instead.
      ...(institutionId ? { "X-Institution-Id": institutionId } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options?.headers,
    },
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw Object.assign(
      new Error(body.error || body.message || `Request failed: ${res.status}`),
      {
        status: res.status,
        // The validation handler answers with a generic message ("Validation failed") plus a
        // field->reason map in `data`. That map used to be dropped here, so a form could only
        // ever tell the visitor "Validation failed" instead of which field was wrong and why.
        // It is attached, not substituted: `message` keeps its previous value for every
        // existing caller.
        fieldErrors:
          body.data && typeof body.data === "object" && !Array.isArray(body.data)
            ? (body.data as Record<string, string>)
            : undefined,
      },
    )
  }
  const json = await res.json()
  return json.data ?? json
}
