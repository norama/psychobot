import { useParticipantStyles } from '@/ui/ParticipantThemes'
import type { Role } from '@/util/roleRoute'
import { useTranslation } from 'react-i18next'

export function ParticipantsCard({
  therapistName,
  clientName,
  currentRole,
}: {
  therapistName: string
  clientName: string
  currentRole: Role
}) {
  const { t } = useTranslation()
  const styles = useParticipantStyles()
  const counterpartRole: Role = currentRole === 'therapist' ? 'client' : 'therapist'
  const roles: Role[] = [counterpartRole, currentRole]
  return (
    <section className='flex flex-wrap gap-2 text-sm items-center'>
      {roles.map((role) => {
        const isCurrent = role === currentRole
        return (
          <div
            key={role}
            style={isCurrent ? styles.viewer : styles.counterpart}
            className={`flex items-baseline gap-2 rounded-lg border px-3 py-1 ${
              isCurrent
                ? 'border-brand-200 bg-brand-100'
                : 'border-brand-300 border-l-4 border-l-brand-500 bg-white'
            }`}>
            <span className='text-xs font-semibold uppercase tracking-wide text-brand-700'>
              {t(`connections.roles.${role}`)}
            </span>
            <span className='font-semibold text-brand-950'>{role === 'therapist' ? therapistName : clientName}</span>
          </div>
        )
      })}
      <p className='ml-2 text-sm font-semibold text-brand-700'>{t('workspace.title')}</p>
    </section>
  )
}
