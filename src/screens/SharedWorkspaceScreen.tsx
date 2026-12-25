import { getWorkspaceParticipants } from '@/db/workspaces'
import { AppLink } from '@/ui/AppLink'
import { Button } from '@/ui/Button'
import { getStoredRole, type Role } from '@/util/roleRoute'
import { validWorkspaceId } from '@/util/workspaceData'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

type SharedWorkspaceState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'error' }
  | { status: 'ready'; role: Role }

type SharedWorkspaceScreenProps = {
  userId: string
  workspaceId: string | null
  // Reports the verified role (or null while unresolved/unavailable) so the
  // header can navigate safely without relying on the remembered role.
  onRoleResolved: (role: Role | null) => void
}

export function SharedWorkspaceScreen({
  userId,
  workspaceId,
  onRoleResolved,
}: SharedWorkspaceScreenProps) {
  const { t } = useTranslation()
  const [state, setState] = useState<SharedWorkspaceState>({ status: 'loading' })
  // Bumped on every load attempt so a stale async result (after a workspace
  // or account change, or a retry) can never overwrite a newer one.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    setState({ status: 'loading' })

    if (!workspaceId || !validWorkspaceId.test(workspaceId)) {
      setState({ status: 'unavailable' })
      return
    }

    const controller = new AbortController()

    async function load() {
      try {
        const data = await getWorkspaceParticipants(workspaceId!, controller.signal)
        if (controller.signal.aborted) return

        if (!data || (data.therapist_id !== userId && data.client_id !== userId)) {
          setState({ status: 'unavailable' })
          return
        }

        setState({ status: 'ready', role: data.therapist_id === userId ? 'therapist' : 'client' })
      } catch (error) {
        if (controller.signal.aborted) return

        console.error('Failed to load shared workspace', error)
        setState({ status: 'error' })
      }
    }

    void load()
    return () => controller.abort()
  }, [workspaceId, userId, attempt])

  useEffect(() => {
    onRoleResolved(state.status === 'ready' ? state.role : null)
  }, [state, onRoleResolved])

  if (state.status === 'loading') {
    return (
      <p role='status' className='p-6 sm:p-10'>
        {t('shared.loading')}
      </p>
    )
  }

  if (state.status === 'error') {
    return (
      <div className='p-6 sm:p-10'>
        <p role='alert'>{t('shared.loadFailed')}</p>
        <Button className='mt-4' onClick={() => setAttempt((value) => value + 1)}>
          {t('shared.retry')}
        </Button>
      </div>
    )
  }

  if (state.status === 'unavailable') {
    return (
      <div className='p-6 sm:p-10'>
        <h1>{t('shared.unavailableTitle')}</h1>
        <p>{t('shared.unavailableText')}</p>
        <AppLink className='mt-4 inline-block' to={`/${getStoredRole() ?? 'client'}?shared=1`}>
          {t('workspace.backToOverview')}
        </AppLink>
      </div>
    )
  }

  return (
    <div className='p-6 sm:p-10'>
      <h1>{t('shared.title')}</h1>
      <p>{t('shared.placeholderText')}</p>
      <AppLink className='mt-4 inline-block' to={`/${state.role}?shared=1`}>
        {t('workspace.backToOverview')}
      </AppLink>
    </div>
  )
}
