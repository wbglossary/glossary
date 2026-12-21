import { useState } from 'react';
import { fmtDate, rpc, type Role } from '../api';
import type { PageProps } from '../router';
import { Avatar } from '../ui/Avatar';
import { Button, Empty, Message, SearchBox, useAsync } from '../ui/kit';
import { HelpLink } from '../ui/HelpLink';
import { Icon } from '../ui/Icon';

type LangRole = { code: string; role: 'translator' | 'validator' };
interface AUser { id: number; email: string; name: string; role: Role; role_label: string; lang: string | null; langs: LangRole[]; contractor_no: number | null; avatar: string; active: boolean; last_seen: string | null; joined: boolean; ru_validator: boolean }
interface ALang { code: string; name: string; smartcat: string; kind: 'full' | 'short'; active: boolean; validator: string | null; unchecked: number }

// «Переводчик / валидатор» — одна роль в форме; на каждом языке своя роль (например, валидатор UZ и переводчик KY)
const ROLES: { v: Role; l: string }[] = [
  { v: 'translator', l: 'Переводчик / валидатор' }, { v: 'manager', l: 'Менеджер' },
  { v: 'contractor', l: 'Подрядчик' }, { v: 'reader', l: 'Читатель' }, { v: 'owner', l: 'Владелец' }
];
const needsLang = (r: Role) => r === 'validator' || r === 'translator';
const formRole = (r: Role): Role => (r === 'validator' ? 'translator' : r);
/** Что отправить в базу: роль-сводка и список языков с ролями */
const payload = (role: Role, langs: LangRole[]) => needsLang(role)
  ? { p_role: langs.some((l) => l.role === 'validator') ? 'validator' : 'translator', p_lang: null, p_langs: langs.filter((l) => l.code).map((l) => ({ lang: l.code, role: l.role })) }
  : { p_role: role, p_lang: null, p_langs: null };

/** Языки человека: каждая строка — язык и роль на нём */
function LangRolesEditor({ value, onChange, langs }: { value: LangRole[]; onChange: (v: LangRole[]) => void; langs: { code: string; name: string }[] }) {
  const used = new Set(value.map((l) => l.code));
  return (
    <div className="field">
      <span>Языки и роль на каждом</span>
      {value.map((l, i) => (
        <div key={i} className="row gap lang-role">
          <select value={l.code} aria-label="Язык" onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, code: e.target.value } : x)))}>
            <option value="">— язык —</option>
            {langs.filter((x) => x.code === l.code || !used.has(x.code)).map((x) => <option key={x.code} value={x.code}>{x.code} — {x.name}</option>)}
          </select>
          <select value={l.role} aria-label="Роль на языке" onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, role: e.target.value as LangRole['role'] } : x)))}>
            <option value="translator">переводчик</option><option value="validator">валидатор</option>
          </select>
          {value.length > 1 ? <Button small kind="link" onClick={() => onChange(value.filter((_, j) => j !== i))}>убрать</Button> : null}
        </div>
      ))}
      <Button small kind="link" onClick={() => onChange([...value, { code: '', role: 'translator' }])}>+ ещё язык</Button>
      <span className="muted small">Валидатор утверждает переводы своего языка; у языка может быть только один валидатор.</span>
    </div>
  );
}

export function AdminPage({ me, reloadMe }: PageProps) {
  const [tab, setTab] = useState<'users' | 'langs' | 'projects'>('users');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const act = async (fn: () => Promise<unknown>, ok: string, after?: () => void) => {
    setMsg(null);
    try { await fn(); setMsg({ kind: 'ok', text: ok }); after?.(); reloadMe(); } catch (e) { setMsg({ kind: 'error', text: (e as Error).message }); }
  };
  return (
    <div>
      <h1>Администрирование <HelpLink topics={['Добавить человека']} /></h1>
      <div className="page-tabs" role="tablist">
        {([['users', 'Пользователи'], ['langs', 'Языки'], ['projects', 'Проекты']] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {msg ? <Message kind={msg.kind} onClose={() => setMsg(null)}>{msg.text}</Message> : null}
      {tab === 'users' ? <Users me={me} act={act} /> : tab === 'langs' ? <Langs act={act} /> : <Projects me={me} act={act} />}
    </div>
  );
}

type Act = (fn: () => Promise<unknown>, ok: string, after?: () => void) => Promise<void>;

function Users({ me, act }: { me: PageProps['me']; act: Act }) {
  const { data, reload } = useAsync(() => rpc<AUser[]>('admin_users'), []);
  const emptyForm = { email: '', name: '', role: 'translator' as Role, langs: [{ code: '', role: 'translator' }] as LangRole[], ru: false };
  const [form, setForm] = useState(emptyForm);
  const [edit, setEdit] = useState<(AUser & { formLangs: LangRole[] }) | null>(null);
  const langs = me.languages.filter((l) => l.active);
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState('');
  const [roleF, setRoleF] = useState('');
  const ql = q.trim().toLowerCase();
  const users = (data ?? []).filter((u) => (!ql || u.name.toLowerCase().includes(ql) || u.email.toLowerCase().includes(ql) || u.langs.some((l) => l.code.toLowerCase() === ql))
    && (!roleF || (roleF === 'off' ? !u.active : roleF === 'ru' ? u.ru_validator : u.role === roleF)));
  return (
    <>
      <div className="toolbar">
        <SearchBox value={q} onChange={setQ} placeholder="Имя, почта или язык (EN)" />
        <select value={roleF} onChange={(e) => setRoleF(e.target.value)} aria-label="Роль">
          <option value="">Все роли</option>
          <option value="owner">Владельцы</option><option value="manager">Менеджеры</option>
          <option value="validator">Валидаторы</option><option value="translator">Переводчики</option>
          <option value="contractor">Подрядчики</option><option value="reader">Читатели</option><option value="ru">Валидаторы русского</option>
          <option value="off">Отключённые</option>
        </select>
        <span className="muted small">{data ? `Показано ${users.length} из ${data.length}` : ''}</span>
        <span style={{ flex: 1 }} />
        <Button kind="primary" onClick={() => setAdding(!adding)}><Icon name={adding ? 'close' : 'plus'} size={15} /> {adding ? 'Скрыть форму' : 'Добавить человека'}</Button>
      </div>
      {adding ? (
      <div className="card">
        <h3>Добавить человека</h3>
        <div className="two-steps">
          <Icon name="alert" size={18} />
          <div><b>Нужно два шага, иначе человек не сможет войти:</b>
            <ol>
              <li>Google Cloud → Google Auth Platform → Audience → <b>Test users → Add users</b> — впишите почту.</li>
              <li>Здесь: та же почта, имя и роль.</li>
            </ol></div>
        </div>
        <div className="row gap wrap">
          <label className="field"><span>Почта Google</span><input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
          <label className="field"><span>Имя</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="field"><span>Роль</span>
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>{ROLES.map((r) => <option key={r.v} value={r.v}>{r.l}</option>)}</select>
          </label>
        </div>
        {needsLang(form.role) ? <LangRolesEditor value={form.langs} onChange={(v) => setForm({ ...form, langs: v })} langs={langs} /> : null}
        <RuCheck checked={form.ru} onChange={(v) => setForm({ ...form, ru: v })} />
        <Button kind="primary" onClick={() => act(async () => {
            const id = await rpc<number>('admin_create_user', { p_email: form.email, p_name: form.name, ...payload(form.role, form.langs) });
            if (form.ru) await rpc('admin_set_ru_validator', { p_user: id, p_on: true });
          },
          'Человек добавлен. Пока приложение Google в тестовом режиме, добавьте эту почту и в «Test users» Google.', () => { setForm(emptyForm); reload(); })}>Добавить</Button>
        <p className="muted small">Подрядчик получает постоянный номер («Подрядчик 3») и видит остальных только по роли и языку.</p>
      </div>
      ) : null}
      <div className="table-wrap">
        <table className="grid">
          <thead><tr><th /><th>Имя</th><th>Почта</th><th>Роль и языки</th><th>Входил</th><th /></tr></thead>
          <tbody>{users.map((u) => (
            <tr key={u.id} className={u.active ? '' : 'off'}>
              <td><Avatar name={u.avatar} size={28} /></td>
              <td><b>{u.name}</b>{u.contractor_no ? <span className="muted"> · Подрядчик {u.contractor_no}</span> : null}{u.active ? null : <span className="badge st-unused">отключён</span>}</td>
              <td>{u.email}</td><td>{u.langs.length
                ? <span className="role-list">{u.langs.map((l) => <span key={l.code} className={`role-badge r-${l.role}`}>{l.role === 'validator' ? 'Валидатор' : 'Переводчик'} {l.code}</span>)}</span>
                : <span className={`role-badge r-${u.role}`}>{u.role_label}</span>}
                {u.ru_validator ? <span className="role-badge r-ru">Валидатор RU</span> : null}</td>
              <td className="small">{u.last_seen ? fmtDate(u.last_seen) : u.joined ? 'да' : 'ещё не входил'}</td>
              <td className="nowrap">
                <Button small onClick={() => setEdit({ ...u, role: formRole(u.role), formLangs: u.langs.length ? u.langs : [{ code: '', role: 'translator' }] })}>Изменить</Button>
                {u.id !== me.id ? <Button small kind={u.active ? 'danger' : 'primary'} onClick={() => act(() => rpc('admin_set_active', { p_user: u.id, p_active: !u.active }),
                  u.active ? 'Пользователь отключён.' : 'Пользователь включён.', reload)}>{u.active ? 'Отключить' : 'Включить'}</Button> : null}
              </td>
            </tr>
          ))}</tbody>
        </table>
        {data && !users.length ? <Empty icon="search">Никого не нашлось. Поменяйте поиск или роль.</Empty> : null}
      </div>
      {edit ? (
        <div className="modal-back" onClick={() => setEdit(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <h3>{edit.email}</h3>
            <label className="field"><span>Имя</span><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
            <label className="field"><span>Роль</span>
              <select value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value as Role })}>{ROLES.map((r) => <option key={r.v} value={r.v}>{r.l}</option>)}</select>
            </label>
            {needsLang(edit.role) ? <LangRolesEditor value={edit.formLangs} onChange={(v) => setEdit({ ...edit, formLangs: v })} langs={langs} /> : null}
            <RuCheck checked={edit.ru_validator} onChange={(v) => setEdit({ ...edit, ru_validator: v })} />
            <div className="actions">
              <Button kind="primary" onClick={() => act(async () => {
                  await rpc('admin_update_user', { p_user: edit.id, p_name: edit.name, ...payload(edit.role, edit.formLangs) });
                  await rpc('admin_set_ru_validator', { p_user: edit.id, p_on: edit.ru_validator });
                },
                'Сохранено.', () => { setEdit(null); reload(); })}>Сохранить</Button>
              <Button onClick={() => setEdit(null)}>Отмена</Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

function Langs({ act }: { act: Act }) {
  const { data, reload } = useAsync(() => rpc<ALang[]>('admin_languages'), []);
  const [form, setForm] = useState({ code: '', name: '', smartcat: '', kind: 'full' as 'full' | 'short' });
  const [rows, setRows] = useState<Record<string, ALang>>({});
  const row = (l: ALang) => rows[l.code] ?? l;
  const setRow = (l: ALang, patch: Partial<ALang>) => setRows({ ...rows, [l.code]: { ...row(l), ...patch } });
  return (
    <>
      <div className="table-wrap">
        <table className="grid">
          <thead><tr><th>Код</th><th>Название</th><th>Код Smartcat</th><th>Тип</th><th>Валидатор</th><th>Без проверки</th><th>Включён</th><th /></tr></thead>
          <tbody>{data?.map((l) => { const r = row(l); return (
            <tr key={l.code}>
              <td><b>{l.code}</b></td>
              <td><input value={r.name} onChange={(e) => setRow(l, { name: e.target.value })} /></td>
              <td><input value={r.smartcat} size={8} onChange={(e) => setRow(l, { smartcat: e.target.value })} /></td>
              <td><select value={r.kind} onChange={(e) => setRow(l, { kind: e.target.value as 'full' | 'short' })}>
                <option value="full">полный</option><option value="short">сокращённый</option></select></td>
              <td>{l.validator ?? <span className="muted">нет</span>}</td>
              <td>{l.unchecked || ''}</td>
              <td><input type="checkbox" checked={r.active} onChange={(e) => setRow(l, { active: e.target.checked })} /></td>
              <td>{rows[l.code] ? <Button small kind="primary" onClick={() => act(() => rpc('admin_update_language', { p_code: l.code, p_name: r.name, p_smartcat: r.smartcat, p_kind: r.kind, p_active: r.active }),
                `Язык ${l.code} сохранён.`, () => { const n = { ...rows }; delete n[l.code]; setRows(n); reload(); })}>Сохранить</Button> : null}</td>
            </tr>); })}</tbody>
        </table>
      </div>
      <p className="muted small">Полные языки выгружаются в Smartcat, пустые ячейки у них красные. Сокращённые — глоссарии подрядчиков, в Smartcat не выгружаются. Если у языка нет валидатора, подрядчик добавляет переводы сразу со статусом «Без проверки»; когда валидатор появится, они попадут ему во вкладку «На пересмотр».</p>
      <div className="card">
        <h3>Добавить язык</h3>
        <div className="row gap wrap">
          <label className="field"><span>Код</span><input value={form.code} placeholder="FR" onChange={(e) => setForm({ ...form, code: e.target.value })} /></label>
          <label className="field"><span>Название</span><input value={form.name} placeholder="Французский" onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="field"><span>Код Smartcat</span><input value={form.smartcat} placeholder="fr" onChange={(e) => setForm({ ...form, smartcat: e.target.value })} /></label>
          <label className="field"><span>Тип</span><select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as 'full' | 'short' })}>
            <option value="full">полный</option><option value="short">сокращённый</option></select></label>
        </div>
        <Button kind="primary" onClick={() => act(() => rpc('admin_add_language', { p_code: form.code, p_name: form.name, p_smartcat: form.smartcat, p_kind: form.kind }),
          'Язык добавлен.', () => { setForm({ code: '', name: '', smartcat: '', kind: 'full' }); reload(); })}>Добавить язык</Button>
      </div>
    </>
  );
}

function Projects({ me, act }: { me: PageProps['me']; act: Act }) {
  const [name, setName] = useState('');
  const [names, setNames] = useState<Record<number, string>>({});
  return (
    <>
      <div className="table-wrap">
        <table className="grid">
          <thead><tr><th>Проект</th><th>Состояние</th><th /></tr></thead>
          <tbody>{me.projects.map((p) => (
            <tr key={p.id}>
              <td><input value={names[p.id] ?? p.name} onChange={(e) => setNames({ ...names, [p.id]: e.target.value })} /></td>
              <td>{p.closed ? 'закрыт' : 'открыт'}</td>
              <td className="nowrap">
                {names[p.id] !== undefined && names[p.id] !== p.name ? <Button small kind="primary" onClick={() => act(() => rpc('admin_update_project', { p_project: p.id, p_name: names[p.id], p_closed: p.closed }), 'Проект переименован.')}>Сохранить</Button> : null}
                <Button small onClick={() => act(() => rpc('admin_update_project', { p_project: p.id, p_name: p.name, p_closed: !p.closed }), p.closed ? 'Проект открыт.' : 'Проект закрыт.')}>{p.closed ? 'Открыть' : 'Закрыть'}</Button>
                {p.closed ? <Button small kind="danger" onClick={() => {
                  if (!window.confirm(`Удалить проект «${p.name}» навсегда? Термины останутся в глоссарии, у них просто пропадёт этот проект. Отменить нельзя.`)) return;
                  act(() => rpc<number>('admin_delete_project', { p_project: p.id }), `Проект «${p.name}» удалён.`);
                }}>Удалить</Button> : null}
              </td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="muted small">Закрытый проект нельзя выбрать в новых заявках, но его термины остаются в глоссарии и выгрузке. Удалить можно только закрытый проект: термины останутся, у них пропадёт этот проект.</p>
      <div className="card row gap">
        <input placeholder="Название нового проекта" value={name} onChange={(e) => setName(e.target.value)} />
        <Button kind="primary" onClick={() => act(() => rpc('admin_add_project', { p_name: name }), 'Проект добавлен.', () => setName(''))}>Добавить проект</Button>
      </div>
    </>
  );
}

/** Валидатор русского — дополнительная роль: совмещается с любой другой, таких людей может быть несколько */
function RuCheck({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="check-line">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span><b>Ещё и валидатор русского</b> — проверяет русские термины по желанию: правит термин, определение и примеры
        и ставит отметку «Русский проверен». Совмещается с любой ролью.</span>
    </label>
  );
}
