import { useState } from 'react'
import { api, type User } from './api'
import { Icon } from './icons'
import { Badge, date, Dialog, Empty, ErrorNotice, formText, IconButton, PageHeader, Search, Table, useData } from './ui'

const loadUsers = async () => (await api<{ users: User[] }>('/users')).users

export function Users({ user, notify }: { user: User; notify: (message: string) => void }) {
  const { data, error, pending, reload } = useData(loadUsers)
  const [query, setQuery] = useState('')
  const [role, setRole] = useState('')
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<User>()
  const term = query.trim().toLocaleLowerCase('ru')
  const rows = (data ?? []).filter(person => (!role || role === person.role) &&
    (person.displayName + ' ' + person.username).toLocaleLowerCase('ru').includes(term))

  return <>
    <PageHeader title="Пользователи" description="Управление учётными записями и доступом">
      <button className="button primary" onClick={() => setAdding(true)}><Icon name="plus" size={18} /> Добавить пользователя</button>
    </PageHeader>
    {error && <ErrorNotice text={error} retry={reload} />}
    {data && <section className="panel" aria-label="Пользователи">
      <div className="toolbar">
        <Search value={query} onChange={setQuery} placeholder="Поиск по имени или логину" />
        <div className="toolbar-filters">
          <select aria-label="Роль" value={role} onChange={event => setRole(event.target.value)}>
            <option value="">Все роли</option><option value="admin">Администратор</option><option value="member">Пользователь</option>
          </select>
        </div>
      </div>
      {rows.length ? <Table>
        <thead><tr><th>Имя</th><th>Логин</th><th>Роль</th><th>Создан</th><th className="actions-heading">Действия</th></tr></thead>
        <tbody>{rows.map(person => <tr key={person.id}>
          <td><div className="item-cell"><span className="person-icon">{person.displayName[0]?.toLocaleUpperCase('ru')}</span>
            <div><strong>{person.displayName}</strong>{person.id === user.id && <span className="table-subtext">Ваша учётная запись</span>}</div>
          </div></td>
          <td className="code">{person.username}</td>
          <td>{person.role === 'admin' ? <Badge tone="slate">Администратор</Badge> : <Badge>Пользователь</Badge>}</td>
          <td>{date.format(new Date(person.createdAt))}</td>
          <td><div className="row-actions">{person.id === user.id
            ? <span className="muted">—</span>
            : <IconButton icon="delete" label={'Удалить ' + person.displayName} danger onClick={() => setRemoving(person)} />}</div></td>
        </tr>)}</tbody>
      </Table> : <Empty text="Подходящих пользователей нет." icon="users" />}
      <div className="table-footer">{rows.length} из {data.length} пользователей</div>
    </section>}
    {pending && !data && <Empty text="Загрузка пользователей…" icon="users" />}

    {adding && <Dialog title="Добавить пользователя" confirm="Создать" onCancel={() => setAdding(false)} action={async form => {
      await api('/users', 'POST', {
        displayName: formText(form, 'displayName'),
        username: formText(form, 'username'),
        password: String(form.get('password') ?? ''),
        role: formText(form, 'role'),
      })
      notify('Пользователь создан.')
      reload()
    }}>
      <label className="field">Имя<input name="displayName" required maxLength={80} /></label>
      <label className="field">Логин<input name="username" required autoComplete="off" minLength={3} maxLength={32} pattern="[a-zA-Z0-9._\-]{3,32}" />
        <small>Латинские буквы, цифры, точка, дефис или подчёркивание.</small>
      </label>
      <label className="field">Пароль<input name="password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" />
        <small>Минимум 8 символов.</small>
      </label>
      <label className="field">Роль
        <select name="role" defaultValue="member"><option value="member">Пользователь</option><option value="admin">Администратор</option></select>
      </label>
    </Dialog>}

    {removing && <Dialog title="Удалить пользователя?" confirm="Удалить" danger onCancel={() => setRemoving(undefined)} action={async () => {
      await api('/users/' + removing.id, 'DELETE')
      notify('Пользователь удалён.')
      reload()
    }}>
      <p>Пользователь «{removing.displayName}» потеряет доступ к системе. Завершённые выдачи и записи журнала сохранятся.</p>
    </Dialog>}
  </>
}
