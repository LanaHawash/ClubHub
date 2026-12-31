// In-memory only: never persist private drafts or credentials in browser storage.
export type PendingMessage = {
  clientMessageId: string
  body: string
}

let activeToken: string | null = null
let activeAccount: string | null = null
const attempts = new Map<string, PendingMessage>()

export function setMessagingSession(token: string | null, accountId: string | null = null) {
  if (!token || !accountId || activeAccount !== accountId) attempts.clear()
  activeToken = token
  activeAccount = token ? accountId : null
}

export function getPendingMessage(token: string, key: string) {
  return activeToken === token ? attempts.get(key) ?? null : null
}

export function retainPendingMessage(token: string, key: string, attempt: PendingMessage) {
  if (activeToken === token) attempts.set(key, attempt)
}

export function clearPendingMessage(token: string, key: string, attempt: PendingMessage) {
  if (activeToken === token && attempts.get(key) === attempt) attempts.delete(key)
}

export function clearMessagingScope(token: string, side: string, clubId?: string) {
  if (activeToken !== token) return
  for (const key of attempts.keys()) {
    const [keySide, keyClub] = JSON.parse(key)
    if (keySide === side && keyClub === (clubId ?? null)) attempts.delete(key)
  }
}
export function clearExpandedMessagingScope(
  token: string,
  context: string,
  clubId?: string,
) {
  if (activeToken !== token) return

  for (const key of attempts.keys()) {
    const [keySide, keyClub] = JSON.parse(key)

    const privateMatch =
      keySide === `PRIVATE:${context}` &&
      keyClub === (clubId ?? null)

    const groupMatch =
      keySide === `GROUP:${context}` &&
      (
        clubId === undefined ||
        keyClub === clubId
      )

    if (privateMatch || groupMatch) {
      attempts.delete(key)
    }
  }
}