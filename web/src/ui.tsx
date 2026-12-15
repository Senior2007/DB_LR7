import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { errorText } from './api'
import { Icon, type IconName } from './icons'

export const date = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Minsk' })
export const dateTime = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Minsk',
})

export function useData<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(true)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    let current = true
    setPending(true)
    setError('')
    load().then(result => { if (current) setData(result) })
      .catch(cause => { if (current) setError(errorText(cause)) })
      .finally(() => { if (current) setPending(false) })
    return () => { current = false }
  }, [load, revision])

  return { data, error, pending, reload: () => setRevision(value => value + 1) }
}

export function ErrorNotice({ text, retry }: { text: string; retry?: () => void }) {
  return <div className="notice error" role="alert">
    <Icon name="info" size={18} />
    <span>{text}</span>
    {retry && <button type="button" className="button small outline" onClick={retry}>Повторить</button>}
  </div>
}

export function PageHeader({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return <header className="page-header">
    <div><h1>{title}</h1><p>{description}</p></div>
    {children}
  </header>
}

export function IconButton({ icon, label, onClick, danger = false }: {
  icon: IconName
  label: string
  onClick: () => void
  danger?: boolean
}) {
  return <button type="button" className={'icon-button' + (danger ? ' danger' : '')} title={label} aria-label={label} onClick={onClick}>
    <Icon name={icon} size={17} />
  </button>
}

export function Search({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return <label className="search">
    <Icon name="search" size={18} />
    <input type="search" placeholder={placeholder} aria-label={placeholder} value={value}
      onChange={event => onChange(event.target.value)} />
  </label>
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'green' | 'warm' | 'red' | 'slate' }) {
  return <span className={'badge ' + tone}><span className="badge-dot" />{children}</span>
}

export function Empty({ text, icon = 'package' }: { text: string; icon?: IconName }) {
  return <div className="empty"><Icon name={icon} size={26} /><p>{text}</p></div>
}

export function Table({ children }: { children: ReactNode }) {
  return <div className="table-scroll"><table>{children}</table></div>
}

export function Dialog({ title, children, onCancel, action, confirm = 'Сохранить', danger = false }: {
  title: string
  children: ReactNode
  onCancel: () => void
  action: (form: FormData) => Promise<void>
  confirm?: string
  danger?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { dialog.current?.showModal() }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    setPending(true)
    setError('')
    try {
      await action(form)
      onCancel()
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return <dialog ref={dialog} aria-labelledby="dialog-title" onCancel={event => { event.preventDefault(); if (!pending) onCancel() }}>
    <form onSubmit={submit}>
      <header className="dialog-header">
        <h2 id="dialog-title">{title}</h2>
        <button type="button" className="icon-button" aria-label="Закрыть" onClick={onCancel} disabled={pending}>
          <Icon name="close" size={18} />
        </button>
      </header>
      <div className="dialog-content">{children}{error && <ErrorNotice text={error} />}</div>
      <footer className="dialog-footer">
        <button type="button" className="button outline" onClick={onCancel} disabled={pending}>Отмена</button>
        <button className={'button ' + (danger ? 'danger-button' : 'primary')} disabled={pending}>{pending ? 'Подождите…' : confirm}</button>
      </footer>
    </form>
  </dialog>
}

export function localDateTimeIn(days: number) {
  const value = new Date(Date.now() + days * 86_400_000)
  return new Date(value.getTime() + 3 * 3_600_000).toISOString().slice(0, 16)
}

export function formText(form: FormData, key: string) {
  return String(form.get(key) ?? '').trim()
}
