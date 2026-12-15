import { useState } from 'react'
import { api, type Category, type Equipment, type User } from './api'
import { Icon, type IconName } from './icons'
import { Badge, Dialog, Empty, ErrorNotice, formText, IconButton, localDateTimeIn, PageHeader, Search, Table, useData } from './ui'

type Mode =
  | { kind: 'new' }
  | { kind: 'edit' | 'delete' | 'issue'; item: Equipment }

const loadCatalogue = async () => {
  const [{ equipment }, { categories }] = await Promise.all([
    api<{ equipment: Equipment[] }>('/equipment'),
    api<{ categories: Category[] }>('/categories'),
  ])
  return { equipment, categories }
}

const loadUsers = async () => (await api<{ users: User[] }>('/users')).users

function stockStatus(item: Equipment) {
  if (!item.active) return 'archived'
  return item.available ? 'available' : 'issued'
}

function StockStatus({ item }: { item: Equipment }) {
  if (!item.active) return <Badge>Архив</Badge>
  return item.available ? <Badge tone="green">В наличии</Badge> : <Badge tone="warm">Выдано</Badge>
}

function Stat({ icon, label, value, tone }: { icon: IconName; label: string; value: number; tone: string }) {
  return <div className="stat">
    <span className={'stat-icon ' + tone}><Icon name={icon} size={21} /></span>
    <div><span className="stat-label">{label}</span><strong>{value}</strong></div>
  </div>
}

function EquipmentEditor({ item, categories, onCancel, onSave }: {
  item?: Equipment
  categories: Category[]
  onCancel: () => void
  onSave: (message: string) => void
}) {
  return <Dialog title={item ? 'Изменить оборудование' : 'Добавить оборудование'} onCancel={onCancel} action={async form => {
    await api(item ? '/equipment/' + item.id : '/equipment', item ? 'PUT' : 'POST', {
      name: formText(form, 'name'),
      inventoryCode: formText(form, 'inventoryCode'),
      categoryId: Number(form.get('categoryId')),
      description: formText(form, 'description'),
      active: form.has('active'),
    })
    onSave(item ? 'Изменения сохранены.' : 'Оборудование добавлено.')
  }}>
    <label className="field">Название<input name="name" required maxLength={100} defaultValue={item?.name} /></label>
    <div className="form-grid">
      <label className="field">Инвентарный код<input name="inventoryCode" required maxLength={24} defaultValue={item?.inventoryCode} /></label>
      <label className="field">Категория
        <select name="categoryId" required defaultValue={item?.categoryId ?? ''}>
          <option value="" disabled>Выберите категорию</option>
          {categories.map(category => <option value={category.id} key={category.id}>{category.name}</option>)}
        </select>
      </label>
    </div>
    <label className="field">Описание<textarea name="description" rows={3} maxLength={500} defaultValue={item?.description} /></label>
    <label className="checkbox"><input type="checkbox" name="active" defaultChecked={item?.active ?? true} /> Показывать в каталоге и разрешать выдачу</label>
  </Dialog>
}

function BorrowerSelect({ user }: { user: User }) {
  const { data, error, pending, reload } = useData(loadUsers)
  return <>
    <label className="field">Кому выдать
      <select name="borrowerId" defaultValue={user.id} required disabled={!data}>
        <option value={user.id}>{user.displayName} (себе)</option>
        {data?.filter(person => person.id !== user.id).map(person =>
          <option value={person.id} key={person.id}>{person.displayName} · {person.username}</option>)}
      </select>
    </label>
    {pending && !data && <p className="muted">Загрузка списка пользователей…</p>}
    {error && <ErrorNotice text={error} retry={reload} />}
  </>
}

function IssueDialog({ item, user, onCancel, onSave }: {
  item: Equipment; user: User; onCancel: () => void; onSave: (message: string) => void
}) {
  return <Dialog title="Выдать оборудование" confirm="Выдать" onCancel={onCancel} action={async form => {
    const borrower = form.get('borrowerId')
    await api('/loans', 'POST', {
      equipmentId: item.id,
      borrowerId: borrower ? Number(borrower) : undefined,
      dueAt: new Date(formText(form, 'dueAt') + ':00+03:00').toISOString(),
    })
    onSave('Выдача оформлена.')
  }}>
    <div className="selection-summary"><strong>{item.name}</strong><span>{item.inventoryCode}</span></div>
    {user.role === 'admin' && <BorrowerSelect user={user} />}
    <label className="field">Срок возврата <small>по Минску</small>
      <input name="dueAt" type="datetime-local" required defaultValue={localDateTimeIn(3)} min={localDateTimeIn(0)} />
    </label>
  </Dialog>
}

export function Catalogue({ user, notify }: { user: User; notify: (message: string) => void }) {
  const { data, error, pending, reload } = useData(loadCatalogue)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const [mode, setMode] = useState<Mode>()
  const admin = user.role === 'admin'
  const equipment = data?.equipment ?? []
  const active = equipment.filter(item => item.active)
  const available = active.filter(item => item.available).length
  const term = query.trim().toLocaleLowerCase('ru')
  const rows = equipment.filter(item => {
    const label = (item.name + ' ' + item.inventoryCode).toLocaleLowerCase('ru')
    return label.includes(term) && (!category || String(item.categoryId) === category) && (!status || stockStatus(item) === status)
  })

  function saved(message: string) {
    notify(message)
    reload()
  }

  return <>
    <PageHeader title="Каталог оборудования" description="Позиции, которые можно взять напрокат">
      {admin && <button className="button primary" onClick={() => setMode({ kind: 'new' })} disabled={!data}>
        <Icon name="plus" size={18} /> Добавить оборудование
      </button>}
    </PageHeader>

    {error && <ErrorNotice text={error} retry={reload} />}
    {data && <>
      <div className="stats">
        <Stat icon="package" label="Позиций в каталоге" value={active.length} tone="slate" />
        <Stat icon="check" label="В наличии" value={available} tone="green" />
        <Stat icon="loans" label="На руках" value={active.length - available} tone="warm" />
      </div>
      <section className="panel" aria-label="Оборудование">
        <div className="toolbar">
          <Search value={query} onChange={setQuery} placeholder="Поиск по названию или коду" />
          <div className="toolbar-filters">
            <select aria-label="Категория" value={category} onChange={event => setCategory(event.target.value)}>
              <option value="">Все категории</option>
              {data.categories.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
            </select>
            <select aria-label="Состояние" value={status} onChange={event => setStatus(event.target.value)}>
              <option value="">Все состояния</option>
              <option value="available">В наличии</option>
              <option value="issued">Выдано</option>
              {admin && <option value="archived">Архив</option>}
            </select>
          </div>
        </div>

        {rows.length ? <Table>
          <thead><tr><th>Оборудование</th><th>Код</th><th>Категория</th><th>Состояние</th><th className="actions-heading">Действия</th></tr></thead>
          <tbody>{rows.map(item =>
            <tr key={item.id}>
              <td><div className="item-cell">
                <span className="item-icon"><Icon name="package" size={18} /></span>
                <div><strong>{item.name}</strong>{item.description && <span className="table-subtext">{item.description}</span>}</div>
              </div></td>
              <td className="code">{item.inventoryCode}</td>
              <td>{item.categoryName}</td>
              <td><StockStatus item={item} /></td>
              <td><div className="row-actions">
                {item.active && item.available && <button className="button small outline" onClick={() => setMode({ kind: 'issue', item })}>{admin ? 'Выдать' : 'Взять'}</button>}
                {admin && <IconButton icon="edit" label={'Изменить ' + item.name} onClick={() => setMode({ kind: 'edit', item })} />}
                {admin && <IconButton icon="delete" label={'Удалить ' + item.name} danger onClick={() => setMode({ kind: 'delete', item })} />}
                {!admin && !item.available && <span className="muted">—</span>}
              </div></td>
            </tr>,
          )}</tbody>
        </Table> : <Empty text="По заданным условиям ничего нет." />}
        <div className="table-footer">{rows.length} из {equipment.length} позиций</div>
      </section>
    </>}
    {pending && !data && <Empty text="Загрузка оборудования…" />}

    {(mode?.kind === 'new' || mode?.kind === 'edit') && data &&
      <EquipmentEditor item={mode.kind === 'edit' ? mode.item : undefined} categories={data.categories} onCancel={() => setMode(undefined)} onSave={saved} />}
    {mode?.kind === 'issue' && <IssueDialog item={mode.item} user={user} onCancel={() => setMode(undefined)} onSave={saved} />}
    {mode?.kind === 'delete' && <Dialog title="Удалить оборудование?" confirm="Удалить" danger onCancel={() => setMode(undefined)}
      action={async () => {
        await api('/equipment/' + mode.item.id, 'DELETE')
        saved('Оборудование удалено.')
      }}>
      <p>Позиция «{mode.item.name}» будет удалена из каталога. Позицию с историей выдач можно перевести в архив через редактирование.</p>
    </Dialog>}
  </>
}
