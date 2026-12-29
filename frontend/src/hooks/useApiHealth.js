import { useCallback, useEffect, useState } from 'react'
import { getHealth } from '../services/api.js'

export function useApiHealthState() {
  const [status, setStatus] = useState('checking')
  const [tick, setTick] = useState(0)

  const retry = useCallback(() => {
    setStatus('checking')
    setTick((n) => n + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    getHealth({ signal: controller.signal })
      .then((health) => {
        setStatus(health.status === 'healthy' ? 'healthy' : 'unavailable')
      })
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setStatus('unavailable')
        }
      })

    return () => controller.abort()
  }, [tick])

  return { status, retry }
}

export function useApiHealth() {
  const { status } = useApiHealthState()
  return status
}
