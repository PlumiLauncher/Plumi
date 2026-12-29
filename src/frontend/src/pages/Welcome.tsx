import { useEffect } from 'react'
import { ArrowRight, ArrowLeft, Check, ChevronRight, Globe2, ShieldCheck } from '../icons'
import { Brand, Button, Field, Plumi, Select, Spinner, Toggle } from '../components/ui'
import { Avatar } from '../components/ui/Avatar'
import { Landscape } from '../components/ui/Landscape'
import { Themes } from '../components/ui/Themes'
import { languages, t } from '../locales'
import { desktop, api } from '../services/native'
import { fail, pref, scan, set, useApp } from '../stores/app'
import { platforms } from '../types'
const steps = [
  '',
  'Choose a language',
  'Choose a theme',
  'Find your platforms',
  'Startup preferences',
  'You’re ready to play',
]
export function Welcome() {
  const { p, setupStep: step, scanning, platforms: found, config, games } = useApp()
  const move = (n: number) => set({ setupStep: n })
  const next = () => move(step + 1)
  useEffect(() => {
    if (step === 3) void scan(undefined, false, true)
  }, [step])
  function finish() {
    pref({ setup: true, username: p.username.trim() })
    if (step < 3) void scan(undefined, true)
    move(0)
  }
  const detected = found.filter((x) => x.detected)
  return (
    <main className={'welcome step' + step}>
      <div className="scene">
        <Landscape />
        <div className="float">
          <Plumi size={205} />
        </div>
      </div>
      <section className="welcome-body">
        <div className="language">
          <Globe2 size={15} />
          <Select
            label="Language"
            value={p.language}
            options={languages}
            onChange={(language) => pref({ language })}
          />
        </div>
        <div className="step-body" key={step}>
          {!step ? (
            <form
              className="intro"
              onSubmit={(e) => {
                e.preventDefault()
                next()
              }}
            >
              <h1>{t('Welcome to Plumi')}</h1>
              <p>
                {t('Find your installed games, organize your library, and pick up where you left off.')}
              </p>
              <div className="setup-name">
                <Avatar />
                <Field label="Display name">
                  <input
                    autoFocus
                    value={p.username}
                    autoComplete="nickname"
                    placeholder={t('Guest')}
                    maxLength={48}
                    onChange={(e) => pref({ username: e.target.value })}
                  />
                </Field>
              </div>
              <Button type="submit" className="primary full">
                {t('Get started')}
                <ArrowRight />
              </Button>
              <button type="button" className="quiet full" onClick={finish}>
                {t('Skip setup')}
                <ChevronRight />
              </button>
              <small className="fine">
                <ShieldCheck size={16} />
                {t('Your profile and library are saved on this PC.')}
              </small>
            </form>
          ) : (
            <>
              <div className="steps">
                {steps.slice(1).map((s, i) => (
                  <i key={s} className={i < step ? 'active' : ''} />
                ))}
              </div>
              <h1>{t(steps[step])}</h1>
              {step === 1 && (
                <div className="language-grid">
                  {Object.entries(languages).map(([k, v]) => (
                    <button
                      key={k}
                      aria-pressed={p.language === k}
                      onClick={() => pref({ language: k })}
                    >
                      {v}
                      {p.language === k && <Check size={16} />}
                    </button>
                  ))}
                </div>
              )}
              {step === 2 && <Themes />}
              {step === 3 && (
                <div className="stack">
                  {scanning ? (
                    <>
                      <div className="row">
                        <Spinner />
                        {t('Looking for games…')}
                      </div>
                      <div className="skeleton" />
                      <button className="link" onClick={() => void api({ op: 'cancel' })}>
                        {t('Cancel')}
                      </button>
                    </>
                  ) : (
                    <>
                      <p>
                        {detected.length
                          ? games.length +
                            ' ' +
                            t('games in your library') +
                            ' · ' +
                            detected.length +
                            ' ' +
                            t('platforms detected')
                          : t('No platforms detected yet. You can add games manually.')}
                      </p>
                      <div className="platform-list">
                        {detected
                          .map((v) => v.id)
                          .map((id) => (
                            <div key={id}>
                              <Brand id={id} />
                              {platforms[id]}
                              {detected.length > 0 && (
                                <small>{found.find((p) => p.id === id)?.count}</small>
                              )}
                            </div>
                          ))}
                      </div>
                    </>
                  )}
                </div>
              )}
              {step === 4 && (
                <div className="stack">
                  <label className="row">
                    {t('Run on Windows startup')}
                    <Toggle
                      label="Run on Windows startup"
                      value={config.autostart}
                      onChange={(v) =>
                        void desktop('autostart', String(v))
                          .then(() => set({ config: { ...config, autostart: v } }))
                          .catch(fail)
                      }
                    />
                  </label>
                  {(['refresh', 'closeTray', 'minimize'] as const).map((k, i) => {
                    const label = [
                      'Refresh library on startup',
                      'Close to system tray',
                      'Minimize when a game starts',
                    ][i]
                    return (
                      <label className="row" key={k}>
                        {t(label)}
                        <Toggle label={label} value={p[k]} onChange={(v) => pref({ [k]: v })} />
                      </label>
                    )
                  })}
                </div>
              )}
              {step === 5 && (
                <p>
                  {games.length
                    ? games.length + ' ' + t('games in your library')
                    : t('Add your first game from the sidebar whenever you’re ready.')}
                </p>
              )}
              <Button className="primary full" disabled={scanning} onClick={step === 5 ? finish : next}>
                {t(step === 5 ? 'Open Plumi' : 'Continue')}
                <ArrowRight size={17} />
              </Button>
              <footer className="row">
                <button className="quiet" disabled={scanning} onClick={() => move(step - 1)}>
                  <ArrowLeft />
                  {t('Back')}
                </button>
                {step < 5 && step !== 3 && (
                  <button
                    className="quiet"
                    onClick={() => {
                      if (step === 1) finish()
                      else next()
                    }}
                  >
                    {t(step === 1 ? 'Skip setup' : 'Skip')}
                    <ChevronRight />
                  </button>
                )}
              </footer>
            </>
          )}
        </div>
      </section>
    </main>
  )
}
