import { useState } from 'react'
import { api, type Loan, type User } from './api'
import { Icon } from './icons'
import { Badge, dateTime, Dialog, Empty, ErrorNotice, PageHeader, Search, Table, useData } from './ui'

const loadLoans = async () => (await api<{ loans: Loan[] }>('/loans')).loans

function statusOf(loan: Loan) {
  if (loan.returnedAt) return 'returned'
  return new Date(loan.dueAt).getTime() < Date.now() ? 'overdue' : 'active'
}

function LoanStatus({ loan }: { loan: Loan }) {
  const status = statusOf(loan)
  if (status === 'returned') return <Badge tone="green">Возвращено</Badge>
  return status === 'overdue' ? <Badge tone="red">Просрочено</Badge> : <Badge tone="warm">На руках</Badge>
}

export function Loans({ user, notify }: { user: User; notify: (message: string) => void }) {
  const { data, pending, error, reload } = useData(loadLoans)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [returning, setReturning] = useState<Loan>()
  const term = query.trim().toLocaleLowerCase('ru')
  const rows = (data ?? []).filter(loan => {
    const searchable = (loan.equipmentName + ' ' + loan.inventoryCode + ' ' + loan.borrowerName).toLocaleLowerCase('ru')
    return (!status || statusOf(loan) === status) && searchable.includes(term)
  })

  return <>
    <PageHeader title={user.role === 'admin' ? 'Выдачи' : 'Мои выдачи'}
      description={user.role === 'admin' ? 'Активные выдачи, сроки и история возвратов' : 'Сроки и история вашего проката'} />
    {error && <ErrorNotice text={error} retry={reload} />}
    {data && <section className="panel" aria-label="Выдачи">
      <div className="toolbar">
        <Search value={query} onChange={setQuery} placeholder="Поиск по оборудованию или получателю" />
        <div className="toolbar-filters"><select aria-label="Состояние выдачи" value={status} onChange={event => setStatus(event.target.value)}>
          <option value="">Все выдачи</option>
          <option value="active">На руках</option>
          <option value="overdue">Просрочено</option>
          <option value="returned">Возвращено</option>
        </select></div>
      </div>
      {rows.length ? <Table>
        <thead><tr><th>Оборудование</th>{user.role === 'admin' && <th>Получатель</th>}<th>Выдано</th><th>Срок возврата</th><th>Факт возврата</th><th>Состояние</th><th className="actions-heading">Действия</th></tr></thead>
        <tbody>{rows.map(loan => <tr key={loan.id}>
          <td><strong>{loan.equipmentName}</strong><span className="table-subtext code">{loan.inventoryCode}</span></td>
          {user.role === 'admin' && <td>{loan.borrowerName}</td>}
          <td>{dateTime.format(new Date(loan.issuedAt))}</td>
          <td className={statusOf(loan) === 'overdue' ? 'overdue-text' : ''}>{dateTime.format(new Date(loan.dueAt))}</td>
          <td>{loan.returnedAt ? dateTime.format(new Date(loan.returnedAt)) : '—'}</td>
          <td><LoanStatus loan={loan} /></td>
          <td><div className="row-actions">{loan.returnedAt
            ? <span className="muted">—</span>
            : <button className="button outline small" onClick={() => setReturning(loan)}><Icon name="return" size={15} /> Вернуть</button>}</div></td>
        </tr>)}</tbody>
      </Table> : <Empty text="Подходящих выдач нет." icon="loans" />}
      <div className="table-footer">{rows.length} из {data.length} выдач</div>
    </section>}
    {pending && !data && <Empty text="Загрузка выдач…" icon="loans" />}
    {returning && <Dialog title="Подтвердить возврат?" confirm="Вернуть" onCancel={() => setReturning(undefined)} action={async () => {
      await api('/loans/' + returning.id + '/return', 'PATCH')
      notify('Возврат зарегистрирован.')
      reload()
    }}>
      <p>У позиции «{returning.equipmentName}» появится фактическое время возврата.</p>
    </Dialog>}
  </>
}
