import { type FormEvent, useCallback, useState } from 'react'
import { api, type AuditEvent } from './api'
import { Icon } from './icons'
import { dateTime, Empty, ErrorNotice, formText, PageHeader, Table, useData } from './ui'

const actionLabels: Record<string, string> = {
  'auth.login': 'Вход в систему',
  'auth.login_failed': 'Неудачный вход',
  'auth.logout': 'Выход из системы',
  'user.create': 'Создание пользователя',
  'user.delete': 'Удаление пользователя',
  'equipment.create': 'Добавление оборудования',
  'equipment.update': 'Изменение оборудования',
  'equipment.delete': 'Удаление оборудования',
  'loan.issue': 'Оформление выдачи',
  'loan.return': 'Возврат оборудования',
}

const entityLabels: Record<string, string> = {
  user: 'Пользователь',
  equipment: 'Оборудование',
  loan: 'Выдача',
  session: 'Сеанс',
  auth: 'Авторизация',
}

type AuditResponse = { events: AuditEvent[]; nextCursor: string | null }

export function Audit() {
  const [filters, setFilters] = useState('')
  const [positions, setPositions] = useState<string[]>([])
  const [formKey, setFormKey] = useState(0)
  const load = useCallback(() => {
    const params = new URLSearchParams(filters)
    params.set('limit', '15')
    const before = positions.at(-1)
    if (before) params.set('before', before)
    return api<AuditResponse>('/audit?' + params)
  }, [filters, positions])
  const { data, error, pending, reload } = useData(load)

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const params = new URLSearchParams()
    for (const key of ['action', 'from', 'to']) {
      const value = formText(form, key)
      if (value) params.set(key, value)
    }
    setPositions([])
    setFilters(params.toString())
  }

  return <>
    <PageHeader title="Журнал действий" description="Входы, изменения записей и операции с выдачами" />
    {error && <ErrorNotice text={error} retry={reload} />}
    <section className="panel" aria-label="Журнал действий">
      <form className="toolbar audit-toolbar" key={formKey} onSubmit={applyFilters}>
        <label className="inline-field">Действие<select name="action"><option value="">Все действия</option>
          {Object.entries(actionLabels).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </select></label>
        <label className="inline-field">С<input type="date" name="from" /></label>
        <label className="inline-field">По<input type="date" name="to" /></label>
        <div className="filter-actions">
          <button className="button primary">Применить</button>
          <button type="button" className="button outline" onClick={() => {
            setFilters('')
            setPositions([])
            setFormKey(value => value + 1)
          }}>Сбросить</button>
        </div>
      </form>
      {pending ? <Empty text="Загрузка событий…" icon="clock" /> : !error && data?.events.length ? <Table>
        <thead><tr><th>Время (Минск)</th><th>Действие</th><th>Кто</th><th>Объект</th><th>Партиция</th><th>Данные</th></tr></thead>
        <tbody>{data.events.map(event => <tr key={event.occurredAt + event.id}>
          <td>{dateTime.format(new Date(event.occurredAt))}</td>
          <td><strong>{actionLabels[event.action] ?? event.action}</strong><span className="table-subtext code">{event.action}</span></td>
          <td>{event.actorName || 'Гость'}</td>
          <td>{entityLabels[event.entityType] ?? event.entityType}{event.entityId !== null ? ' №' + event.entityId : ''}</td>
          <td className="code">{event.partition}</td>
          <td>{Object.keys(event.details).length > 0
            ? <details className="event-details"><summary>Детали</summary><pre>{JSON.stringify(event.details, null, 2)}</pre></details>
            : <span className="muted">—</span>}</td>
        </tr>)}</tbody>
      </Table> : !error && <Empty text="Событий по заданным условиям нет." icon="audit" />}
      {!error && <div className="table-footer pager">
        <span>Страница {positions.length + 1}{!pending && data ? ' · строк: ' + data.events.length : ''}</span>
        <div>
          <button type="button" className="button outline small" disabled={pending || !positions.length}
            onClick={() => setPositions(previous => previous.slice(0, -1))}>Назад</button>
          <button type="button" className="button outline small" disabled={pending || !data?.nextCursor}
            onClick={() => {
              const next = data?.nextCursor
              if (next) setPositions(previous => [...previous, next])
            }}>
            Дальше <Icon name="arrow" size={15} />
          </button>
        </div>
      </div>}
    </section>
  </>
}
