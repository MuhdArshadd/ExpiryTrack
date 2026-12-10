import { useCallback, useEffect, useRef, useState } from 'react'
import { repository, type Snapshot } from './repository'
import { DomainError } from './domain'

function message(error: unknown) {
  return error instanceof Error ? error.message : 'The request could not be completed.'
}

export function useInventory() {
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [loadIssue, setLoadIssue] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const running = useRef(false)
  const sequence = useRef(0)

  const load = useCallback(async (interactive = false) => {
    const request = ++sequence.current
    if (interactive) setLoading(true)
    try {
      const latest = await repository.load()
      if (request !== sequence.current) return
      setSnapshot(latest)
      setLoadIssue('')
    } catch (failure) {
      if (request === sequence.current) setLoadIssue(message(failure))
    } finally {
      if (request === sequence.current) setLoading(false)
    }
  }, [])

  const refresh = useCallback(() => {
    if (!running.current) void load(true)
  }, [load])

  useEffect(() => {
    refresh()
    const poll = () => {
      if (!running.current && !document.hidden) void load()
    }
    const timer = window.setInterval(poll, 60_000)
    window.addEventListener('focus', poll)
    return () => {
      ++sequence.current
      window.clearInterval(timer)
      window.removeEventListener('focus', poll)
    }
  }, [load, refresh])

  async function perform<T>(operation: () => Promise<T>, after?: (value: T) => void, reload = true) {
    if (running.current || loading || loadIssue) return
    running.current = true
    ++sequence.current
    setBusy(true)
    setError('')
    try {
      const result = await operation()
      after?.(result)
      if (reload) await load()
    } catch (failure) {
      setError(message(failure))
      if (failure instanceof DomainError && ['CONFLICT', 'CONNECTION_ERROR', 'SERVICE_ERROR', 'SCHEDULE_ERROR'].includes(failure.code)) await load()
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  return { snapshot, acceptSnapshot: setSnapshot, loadIssue, error, clearError: () => setError(''), loading, busy, refresh, perform }
}
