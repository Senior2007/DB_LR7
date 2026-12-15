import { type FormEvent, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { api, errorText, type User } from './api'
import { Audit } from './audit'
import { Catalogue } from './catalogue'
import { Icon, type IconName } from './icons'
import { Loans } from './loans'
import { Empty, ErrorNotice, formText, useData } from './ui'
import { Users } from './users'
import './styles.css'

type Page = 'catalogue' | 'loans' | 'users' | 'audit'

const navigation: { name: Page; label: string; icon: IconName; admin?: boolean }[] = [
  { name: 'catalogue', label: 'Каталог', icon: 'catalogue' },
  { name: 'loans', label: 'Выдачи', icon: 'loans' },
  { name: 'users', label: 'Пользователи', icon: 'users', admin: true },
  { name: 'audit', label: 'Журнал', icon: 'audit', admin: true },
]

const loadSession = () => api<{ user: User | null }>('/auth/me')

function Brand() {
  return <div className="brand"><span className="brand-mark"><Icon name="brand" size={25} /></span><span>Точка проката</span></div>
}

function SignIn({ onSignIn, message }: { onSignIn: (user: User) => void; message: string }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    setPending(true)
    setError('')
    try {
      const { user } = await api<{ user: User }>('/auth/login', 'POST', {
        username: formText(form, 'username'),
        password: String(form.get('password') ?? ''),
      })
      onSignIn(user)
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setPending(false)
    }
  }

  return <div className="signin">
    <aside className="signin-aside">
      <Brand />
      <div className="signin-aside-copy">
        <div className="crate-art" aria-hidden="true">
          <div className="crate-box"><Icon name="package" size={74} /></div>
          <div className="crate-box small-crate"><Icon name="stock" size={41} /></div>
        </div>
        <div className="signin-tagline">Прокат оборудования<br />для студенческих проектов</div>
      </div>
    </aside>
    <main className="signin-content">
      <div className="signin-form">
        <h1>Вход в систему</h1>
        {message && <div className="notice" role="status">{message}</div>}
        {error && <ErrorNotice text={error} />}
        <form onSubmit={submit}>
          <label className="field">Логин<input name="username" required autoComplete="username" autoCapitalize="none" spellCheck={false} /></label>
          <label className="field">Пароль<input name="password" type="password" required autoComplete="current-password" /></label>
          <button className="button primary" disabled={pending}>{pending ? 'Вход…' : 'Войти'}<Icon name="arrow" size={19} /></button>
        </form>
      </div>
    </main>
  </div>
}

function Dashboard({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const [current, setCurrent] = useState(location.hash.slice(1))
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [signingOut, setSigningOut] = useState(false)
  const pages = navigation.filter(page => !page.admin || user.role === 'admin')
  const page = pages.find(entry => entry.name === current)?.name ?? 'catalogue'

  useEffect(() => {
    function onNavigate() {
      setCurrent(location.hash.slice(1))
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onNavigate)
    return () => window.removeEventListener('hashchange', onNavigate)
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 3500)
    return () => window.clearTimeout(timer)
  }, [notice])

  async function logout() {
    setSigningOut(true)
    setError('')
    try {
      await api('/auth/logout', 'POST')
      onSignOut()
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setSigningOut(false)
    }
  }

  return <div className="dashboard">
    <aside className="sidebar">
      <Brand />
      <nav aria-label="Разделы приложения">
        {pages.map(entry => <a href={'#' + entry.name} key={entry.name} aria-current={page === entry.name ? 'page' : undefined}>
          <Icon name={entry.icon} size={19} /><span>{entry.name === 'loans' && user.role === 'member' ? 'Мои выдачи' : entry.label}</span>
        </a>)}
      </nav>
      <div className="account">
        <span className="account-avatar">{user.displayName[0]?.toLocaleUpperCase('ru')}</span>
        <div className="account-label"><strong>{user.displayName}</strong><span>{user.role === 'admin' ? 'Администратор' : 'Пользователь'}</span></div>
        <button className="icon-button" aria-label="Выйти" title="Выйти" onClick={logout} disabled={signingOut}><Icon name="logout" size={19} /></button>
      </div>
    </aside>
    <main className="workspace">
      {error && <ErrorNotice text={error} />}
      {page === 'catalogue' && <Catalogue user={user} notify={setNotice} />}
      {page === 'loans' && <Loans user={user} notify={setNotice} />}
      {page === 'users' && <Users user={user} notify={setNotice} />}
      {page === 'audit' && <Audit />}
    </main>
    {notice && <div className="toast" role="status"><Icon name="check" size={19} />{notice}</div>}
  </div>
}

function App() {
  const session = useData(loadSession)
  const [user, setUser] = useState<User | null>()
  const [message, setMessage] = useState('')

  useEffect(() => {
    function expire() {
      setUser(null)
      setMessage('Сеанс завершён. Войдите снова.')
    }
    window.addEventListener('session-expired', expire)
    return () => window.removeEventListener('session-expired', expire)
  }, [])

  const activeUser = user === undefined ? session.data?.user : user
  if (activeUser === undefined && session.pending) return <Empty text="Загрузка…" />
  if (activeUser === undefined && session.error) return <div className="startup-error"><ErrorNotice text={session.error} retry={session.reload} /></div>
  if (!activeUser) return <SignIn message={message} onSignIn={nextUser => { setMessage(''); setUser(nextUser) }} />
  return <Dashboard user={activeUser} onSignOut={() => { setUser(null); history.replaceState(null, '', location.pathname) }} />
}

createRoot(document.getElementById('root')!).render(<App />)
