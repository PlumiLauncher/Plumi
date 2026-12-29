import { Pause, Play, X } from '../../icons'
import { IconBtn } from './index'
import { useApp, fail } from '../../stores/app'
import { api } from '../../services/native'
import { size } from '../../utils/library'
import { t } from '../../locales'
export function Transfer() {
  const v = useApp((s) => s.transfer)
  function control(action: string) {
    void api({ op: 'transfer', action }).catch(fail)
  }
  return (
    <div className="transfer">
      <div className="row">
        <progress aria-label={t('Artwork')} max={v?.total || 1} value={v?.total ? v.done : undefined} />
        <small>{v?.total ? v.done + ' / ' + v.total : ''}</small>
        <IconBtn
          label={v?.paused ? 'Resume' : 'Pause'}
          disabled={v?.auto}
          onClick={() => control(v?.paused ? 'resume' : 'pause')}
        >
          {v?.paused ? <Play /> : <Pause />}
        </IconBtn>
        <IconBtn label="Cancel" onClick={() => control('cancel')}>
          <X />
        </IconBtn>
      </div>
      <small>
        {v?.paused
          ? t(v.auto ? 'Paused while playing' : 'Paused')
          : v?.rate
            ? size(v.rate) + '/s' + (v.eta ? ' · ~' + v.eta + 's' : '')
            : t('Downloading artwork…')}
      </small>
    </div>
  )
}
