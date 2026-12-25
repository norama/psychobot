import { ParticipantThemes } from '@/ui/ParticipantThemes'
import type { Theme } from '@/db/theme'
import { SharedTopicTimeline } from '@/components/SharedTopicTimeline'
import { WorkspaceTopics } from '@/components/WorkspaceTopics'
import { getSharedWorkspaceParticipants, type SharedWorkspaceParticipants } from '@/db/workspaces'
import { AppLink } from '@/ui/AppLink'
import { Button } from '@/ui/Button'
import { ConnectionCard } from '@/ui/ConnectionCard'
import { HeaderDetails, HeaderMenus } from '@/ui/Layout'
import { Menu } from '@/ui/Menu'
import { ParticipantsCard } from '@/ui/ParticipantsCard'
import { getStoredRole, type Role } from '@/util/roleRoute'
import { validWorkspaceId } from '@/util/workspaceData'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

type SharedWorkspaceState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'error' }
  | { status: 'ready'; role: Role; workspace: SharedWorkspaceParticipants }

type SharedWorkspaceScreenProps = {
  themes: Theme[] | null
  userId: string
  workspaceId: string | null
  // Reports the verified role (or null while unresolved/unavailable) so the
  // header can navigate safely without relying on the remembered role.
  onRoleResolved: (role: Role | null) => void
}

export function SharedWorkspaceScreen({
  themes,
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
        const data = await getSharedWorkspaceParticipants(workspaceId!, controller.signal)
        if (controller.signal.aborted) return

        if (!data || (data.therapist_id !== userId && data.client_id !== userId)) {
          setState({ status: 'unavailable' })
          return
        }

        setState({
          status: 'ready',
          role: data.therapist_id === userId ? 'therapist' : 'client',
          workspace: data,
        })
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

  const { workspace } = state

  return (
    <ParticipantThemes
      shared
      themes={themes}
      userId={userId}
      workspaceId={workspace.id}
      role={state.role}>
      <HeaderDetails>
        <ParticipantsCard
          therapistName={workspace.therapist_name ?? '—'}
          clientName={workspace.client_name ?? '—'}
          currentRole={state.role}
        />
      </HeaderDetails>
      <HeaderMenus>
        <Menu label={t('workspace.infoMenu')}>
          <ConnectionCard
            roleLabel={t(`connections.roles.${state.role}`)}
            counterpartLabel={
              state.role === 'therapist' ? t('connections.yourClient') : t('connections.yourTherapist')
            }
            counterpartName={
              (state.role === 'therapist' ? workspace.client_name : workspace.therapist_name) ?? '—'
            }
          />
        </Menu>
      </HeaderMenus>
      <WorkspaceTopics
        readonly
        workspaceId={workspace.id}
        renderTopicContent={(topicId) => (
          <SharedTopicTimeline
            key={`${workspace.id}:${topicId}:${userId}`}
            topicId={topicId}
            userId={userId}
            therapistId={workspace.therapist_id}
            clientId={workspace.client_id}
            therapistName={workspace.therapist_name}
            clientName={workspace.client_name}
          />
        )}
      />
    </ParticipantThemes>
  )
}
