import { AppLink } from '@/ui/AppLink'
import { LanguageSelector } from '@/ui/LanguageSelector'
import logo from '@/ui/psychobot.svg'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

const videoId = 'aagaegf7RQ4'
const email = 'norama.matema@gmail.com'

export function AboutScreen() {
  const { t } = useTranslation()
  const name = t('app.name')
  const roles = [
    [t('about.explore'), t('about.exploreText')],
    [t('about.summarize'), t('about.summarizeText')],
    [t('about.formulate'), t('about.formulateText')],
  ]

  return (
    <div className='min-h-screen bg-[#fffcf8] text-[#203b3b]'>
      <main className='mx-auto max-w-4xl px-5 py-8 sm:px-10'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <Link
            to='/'
            aria-label={t('about.openApp')}
            className='inline-flex items-center gap-2 text-3xl font-bold text-[#11645d] no-underline'>
            <img src={logo} width={52} height={52} alt='' />
            <span>
              {name.replace(/Bot$/, '')}
              <span className='text-[#96452c]'>{name.match(/Bot$/)?.[0]}</span>
            </span>
          </Link>
          <LanguageSelector />
        </div>
        <h1 className='mt-6 font-serif text-3xl sm:text-4xl'>{t('about.heading')}</h1>
        <p className='mb-5 text-lg'>{t('about.intro')}</p>
        <iframe
          className='aspect-video w-full rounded-xl bg-[#163f3d]'
          src={`https://www.youtube-nocookie.com/embed/${videoId}`}
          title={t('about.video')}
          referrerPolicy='strict-origin-when-cross-origin'
          allow='encrypted-media; picture-in-picture; fullscreen'
          allowFullScreen
        />
        <div className='mt-3 flex flex-wrap justify-between gap-2 text-sm mt-4'>
          <span>{t('about.duration')}</span>
          <a
            className='font-semibold text-[#11645d] underline'
            href={`https://youtu.be/${videoId}`}>
            {t('about.watch')} ↗
          </a>
          <a
            className='font-semibold text-[#11645d] underline'
            href='/PsychoBot.pdf'
            target='_blank'
            rel='noopener noreferrer'>
            {t('about.leaflet')} ↗
          </a>
        </div>
        <h2 className='mt-9 mb-2 text-xl font-bold text-[#11645d]'>{t('about.spaces')}</h2>
        <p>{t('about.privacy')}</p>
        <h2 className='mt-6 text-xl font-bold text-[#11645d]'>{t('about.roles')}</h2>
        <ol className='mt-3 grid gap-5 sm:grid-cols-3'>
          {roles.map(([title, text], index) => (
            <li key={title}>
              <h3 className='font-bold text-[#96452c]'>
                {index + 1}. {title}
              </h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
        <p className='my-7 border-l-2 border-[#11645d] pl-4 text-lg italic'>{t('about.motto')}</p>
        <section className='rounded-xl bg-[#faf1e9] p-5 sm:p-7'>
          <h2 className='mb-2 text-xl font-bold text-[#96452c]'>{t('about.invite')}</h2>
          <p>{t('about.future')}</p>
          <p className='font-semibold'>{t('about.author')}</p>
          <a className='break-words text-[#11645d] underline' href={`mailto:${email}`}>
            {email}
          </a>
        </section>
        <section className='mt-6'>
          <h2 className='mb-2 text-xl font-bold'>
            <AppLink to='/'>{t('about.openApp')}</AppLink>
          </h2>
          <p>
            <AppLink to='/therapist' className='font-semibold'>
              {t('about.therapistLink')}
            </AppLink>{' '}
            {t('about.therapistHint')}{' '}
            <AppLink to='/client' className='font-semibold'>
              {t('about.clientLink')}
            </AppLink>{' '}
            {t('about.clientHint')}
          </p>
          <p className='mt-2 text-sm'>{t('about.notice')}</p>
        </section>
      </main>
    </div>
  )
}
