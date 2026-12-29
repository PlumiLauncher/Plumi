import { Check } from '../../icons'
import { names, previews } from '../../themes'
import { pref, useApp } from '../../stores/app'
import { t } from '../../locales'
export function Themes() {
  const theme = useApp((s) => s.p.theme)
  return (
    <div className="themes">
      {names.map((n) => (
        <button key={n} aria-pressed={theme === n} onClick={() => pref({ theme: n, accent: '' })}>
          <span>
            {n === 'System' ? (
              <>
                <img src={previews['../assets/themes/midnight.svg']} alt="" />
                <img className="split" src={previews['../assets/themes/arctic.svg']} alt="" />
              </>
            ) : (
              <img src={previews['../assets/themes/' + n.toLowerCase() + '.svg']} alt="" />
            )}
          </span>
          <b>
            {t(n)}
            {theme === n && <Check size={14} />}
          </b>
        </button>
      ))}
    </div>
  )
}
