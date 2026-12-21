import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { can, rpc, ROLE_LABELS, supabase, type Me } from './api';
import { readRoute, setHashParam, type Route } from './router';
import { Avatar, ANIMALS, AVATAR_KEYS } from './ui/Avatar';
import { Button, Message } from './ui/kit';
import { HomePage } from './pages/Home';
import { GlossaryPage } from './pages/Glossary';
import { WorkPage } from './pages/Work';
import { ProposePage } from './pages/Propose';
import { MyRequestsPage } from './pages/MyRequests';
import { ArchivePage } from './pages/Archive';
import { ExportPage } from './pages/Export';
import { LogPage } from './pages/Log';
import { AdminPage } from './pages/Admin';
import { FeedbackPage } from './pages/Feedback';
import { HelpPage } from './pages/Help';
import { ImportTranslationsPage } from './pages/ImportTranslations';
import { FeedbackModal } from './ui/FeedbackModal';
import { TermDrawer } from './ui/TermDrawer';
import { Toasts } from './ui/Toasts';
import { Icon } from './ui/Icon';
import { menuHint } from './menuHints';
import { ThemeChoice } from './theme';
import type { IconName } from './ui/Icon';
import type { DashCard } from './api';

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [me, setMe] = useState<Me | null>(null);
  const [meError, setMeError] = useState<string | null>(null);
  const [route, setRoute] = useState<Route>(readRoute());
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [counts, setCounts] = useState<DashCard[]>([]);
  // ссылка на карточку (…#/glossary?term=TB-00123) открывает термин поверх любой страницы
  const [linkTb, setLinkTb] = useState<string | null>(readRoute().params.get('term'));
  useEffect(() => { setLinkTb(route.params.get('term')); }, [route]);

  useEffect(() => {
    const onHash = () => setRoute(readRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    // Только для локальной проверки с подменой Supabase (scripts/dev-mock.ts): ?as=ven — вход тестовым пользователем
    const init = async () => {
      const as = new URLSearchParams(window.location.search).get('as');
      if (import.meta.env.DEV && as && import.meta.env.VITE_SUPABASE_URL.startsWith('http://localhost')) {
        const s = await (await fetch(`${import.meta.env.VITE_SUPABASE_URL}/dev/session?as=${as}`)).json();
        await supabase.auth.setSession({ access_token: s.access_token, refresh_token: s.refresh_token });
        window.history.replaceState(null, '', window.location.pathname + window.location.hash);
        window.location.reload(); // чистый старт под новым пользователем
        return;
      }
      setSession((await supabase.auth.getSession()).data.session);
    };
    init();
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const loadMe = useCallback(async () => {
    try { setMe(await rpc<Me>('me')); setMeError(null); }
    catch (e) { setMe(null); setMeError((e as Error).message); }
  }, []);
  useEffect(() => { if (session) loadMe(); else setMe(null); }, [session, loadMe]);
  // счётчики для меню — те же, что на Главной; обновляем при переходах между разделами
  useEffect(() => { if (me) rpc<DashCard[]>('dashboard').then(setCounts).catch(() => setCounts([])); }, [me, route.page]);
  useEffect(() => { setProfileOpen(false); setMoreOpen(false); }, [route.page]);

  if (session === undefined) return <div className="center">Загрузка…</div>;
  if (!session) return <Login />;
  if (meError) {
    return (
      <div className="center">
        <div className="login-card">
          <h1>Глоссарий</h1>
          <Message kind="error">{meError}</Message>
          <p className="muted">Вы вошли как {session.user.email}.</p>
          <Button onClick={() => supabase.auth.signOut()}>Выйти</Button>
        </div>
      </div>
    );
  }
  if (!me) return <div className="center">Загрузка…</div>;

  const showWork = can.work(me) || me.role === 'owner' || can.directLangs(me).length > 0;
  const sum = (pred: (k: string) => boolean) => counts.filter((c) => pred(c.key)).reduce((n, c) => n + c.count, 0);
  const lead = me.role === 'owner' || me.role === 'manager';
  // число на пункте меню — сколько там ждёт именно этого человека
  const badge: Record<string, number> = {
    work: me.role === 'contractor' ? sum((k) => k.startsWith('direct-'))
      : sum((k) => ['requests-', 'obsolete-', 'review-'].some((p) => k.startsWith(p)) || (k.startsWith('draft-') && can.validator(me))
        || (!lead && k.startsWith('need-'))),
    'my-requests': sum((k) => k === 'allrequests'),
    feedback: sum((k) => k === 'feedback' || k === 'fb-answers')
  };
  type Item = { page: string; label: string; icon: IconName; show: boolean };
  const groups: { title: string | null; items: Item[] }[] = [
    { title: null, items: [
      { page: 'home', label: 'Главная', icon: 'home', show: true },
      { page: 'glossary', label: 'Глоссарий', icon: 'book', show: true },
      { page: 'work', label: 'Рабочая область', icon: 'pen', show: showWork },
      { page: 'propose', label: 'Предложить термин', icon: 'plus', show: can.submit(me) },
      { page: 'my-requests', label: can.allRequests(me) ? 'Заявки' : 'Мои заявки', icon: 'inbox', show: can.submit(me) || can.allRequests(me) }
    ] },
    { title: 'Данные', items: [
      { page: 'archive', label: 'Архив', icon: 'archive', show: can.archive(me) },
      { page: 'export', label: 'Выгрузка', icon: 'download', show: can.export(me) },
      { page: 'import', label: 'Загрузка терминов', icon: 'upload', show: lead }
    ] },
    { title: 'Система', items: [
      { page: 'log', label: 'Журнал изменений', icon: 'history', show: can.log(me) },
      { page: 'admin', label: 'Администрирование', icon: 'sliders', show: can.admin(me) },
      { page: 'help', label: 'Инструкция', icon: 'help', show: true },
      { page: 'feedback', label: 'Обратная связь', icon: 'comment', show: true }
    ] }
  ];
  const visible = groups.flatMap((g) => g.items.filter((m) => m.show));
  const current = visible.find((m) => m.page === route.page) ? route.page : 'home';
  const props = { me, route, reloadMe: loadMe };
  const langName = me.lang ? me.languages.find((l) => l.code === me.lang)?.name : null;
  const roleText = me.langs.length > 1
    ? me.langs.map((l) => `${l.role === 'validator' ? 'Валидатор' : 'Переводчик'} ${l.code}`).join(' · ')
    : `${ROLE_LABELS[me.role]}${langName ? ` (${langName})` : ''}${me.role === 'contractor' ? ` ${me.contractor_no}` : ''}`;
  const roleLine = roleText + (me.ru_validator ? ' · Валидатор RU' : '');

  const navGroups = (
    <>{groups.map((g, gi) => {
          const items = g.items.filter((m) => m.show);
          if (!items.length) return null;
          return (
            <div key={gi} className="nav-group">
              {g.title ? <div className="nav-title">{g.title}</div> : null}
              {items.map((m) => {
                const hint = menuHint(m.page, me);
                const n = badge[m.page] ?? 0;
                return (
                  <a key={m.page} href={`#/${m.page}`} className={current === m.page ? 'active' : ''} aria-current={current === m.page ? 'page' : undefined}
                    aria-describedby={hint ? `hint-${m.page}` : undefined}>
                    <Icon name={m.icon} size={17} />
                    <span className="nav-label">{m.label}</span>
                    {n > 0 ? <span className="nav-badge" aria-label={`${n} ждут`}>{n > 999 ? '999+' : n}</span> : null}
                    {hint ? <span className="nav-hint" role="tooltip" id={`hint-${m.page}`}>{hint}</span> : null}
                  </a>
                );
              })}
            </div>
          );
        })}</>
  );
  // телефон: снизу 4 главных раздела и «Ещё»
  const tabPages = ['home', 'glossary', 'work', 'my-requests', 'propose'].filter((p) => visible.some((m) => m.page === p)).slice(0, 4);
  const moreActive = !tabPages.includes(current);

  return (
    <div className="layout">
      <nav className="side" aria-label="Разделы">
        <div className="logo"><i /> Глоссарий</div>
        {navGroups}
      </nav>
      <div className="main">
        <header className="top">
          <div className="top-logo"><i /> Глоссарий</div>
          <div className="profile">
            <button className="profile-btn" aria-haspopup="menu" aria-expanded={profileOpen} onClick={() => setProfileOpen(!profileOpen)}>
              <Avatar name={me.avatar} size={30} />
              <span className="profile-text"><b>{me.name}</b><span className="muted small">{roleLine}</span></span>
              <Icon name="down" size={16} />
            </button>
            {profileOpen ? (
              <>
                <div className="profile-back" onMouseDown={() => setProfileOpen(false)} />
                <div className="profile-menu" role="menu">
                  <button role="menuitem" onClick={() => { setProfileOpen(false); setAvatarOpen(true); }}><Icon name="smile" size={16} /> Сменить аватар</button>
                  <div className="profile-sec">Тема оформления</div>
                  <ThemeChoice />
                  <hr />
                  <button role="menuitem" className="danger" onClick={() => { if (window.confirm('Выйти из глоссария?')) supabase.auth.signOut(); }}><Icon name="logout" size={16} /> Выйти</button>
                </div>
              </>
            ) : null}
          </div>
        </header>
        <section className="work" key={current}>
          {current === 'home' && <HomePage {...props} />}
          {current === 'glossary' && <GlossaryPage {...props} />}
          {current === 'work' && <WorkPage {...props} />}
          {current === 'propose' && <ProposePage {...props} />}
          {current === 'my-requests' && <MyRequestsPage {...props} />}
          {current === 'archive' && <ArchivePage {...props} />}
          {current === 'export' && <ExportPage {...props} />}
          {current === 'import' && <ImportTranslationsPage {...props} />}
          {current === 'log' && <LogPage {...props} />}
          {current === 'admin' && <AdminPage {...props} />}
          {current === 'help' && <HelpPage {...props} />}
          {current === 'feedback' && <FeedbackPage {...props} />}
          {linkTb ? <TermDrawer me={me} id={null} tb={linkTb} onClose={() => { setHashParam('term', null); setLinkTb(null); }} /> : null}
        </section>
      </div>
      <Toasts />
      <nav className="tabbar" aria-label="Главные разделы">
        {tabPages.map((p) => { const m = visible.find((x) => x.page === p)!; const n = badge[p] ?? 0; return (
          <a key={p} href={`#/${p}`} className={current === p ? 'active' : ''} aria-current={current === p ? 'page' : undefined}>
            <span className="tab-ico"><Icon name={m.icon} size={20} />{n > 0 ? <span className="tab-dot" aria-label={`${n} ждут`}>{n > 99 ? '99+' : n}</span> : null}</span>
            <span>{p === 'work' ? 'Работа' : p === 'my-requests' ? 'Заявки' : p === 'propose' ? 'Предложить' : m.label}</span>
          </a>); })}
        <button className={moreOpen || moreActive ? 'active' : ''} aria-expanded={moreOpen} onClick={() => setMoreOpen(!moreOpen)}>
          <span className="tab-ico"><Icon name="sliders" size={20} /></span><span>Ещё</span>
        </button>
      </nav>
      {moreOpen ? (
        <div className="more-back" onMouseDown={() => setMoreOpen(false)}>
          <nav className="more-sheet side" aria-label="Все разделы" onMouseDown={(e) => e.stopPropagation()}>
            <div className="more-grip" aria-hidden="true" />
            {navGroups}
          </nav>
        </div>
      ) : null}
      <button className="fb-fab" onClick={() => setFeedbackOpen(true)} aria-label="Обратная связь: вопрос, проблема или идея" title="Обратная связь: вопрос, проблема или идея">
        <Icon name="comment" size={20} />
      </button>
      {feedbackOpen ? <FeedbackModal page={current} pageLabel={visible.find((m) => m.page === current)?.label ?? ''} onClose={() => setFeedbackOpen(false)} /> : null}
      {avatarOpen ? (
        <div className="modal-back" onMouseDown={() => setAvatarOpen(false)}>
          <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
            <h3>Выберите аватар</h3>
            <div className="avatars">
              {AVATAR_KEYS.map((k) => (
                <button key={k} className={me.avatar === k ? 'on' : ''}
                  onClick={async () => { await rpc('set_avatar', { p_avatar: k }); await loadMe(); setAvatarOpen(false); }}>
                  <Avatar name={k} size={48} />{ANIMALS[k].name}
                </button>
              ))}
            </div>
            <div className="modal-actions"><Button onClick={() => setAvatarOpen(false)}>Закрыть</Button></div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Login() {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    // Ошибка входа приходит в адресе. Чужой адрес почты база не пускает.
    const p = new URLSearchParams(window.location.search + '&' + window.location.hash.replace(/^#/, ''));
    const d = p.get('error_description');
    if (d) {
      setError(/Database error|не добавлен/i.test(d)
        ? 'Этот адрес почты не добавлен в глоссарий. Попросите владельца добавить вас и войдите снова тем же аккаунтом Google.'
        : 'Не получилось войти. Попробуйте ещё раз.');
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);
  const login = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin + window.location.pathname, queryParams: { prompt: 'select_account' } }
    });
    if (error) setError('Не получилось открыть вход через Google. Попробуйте ещё раз.');
  };
  return (
    <div className="center">
      <div className="login-card">
        <div className="row gap"><Avatar name="cat" size={44} /><h1>Глоссарий</h1></div>
        <p className="muted">Войдите своим Google-аккаунтом. Доступ есть только у тех, кого добавил владелец.</p>
        {error ? <Message kind="error">{error}</Message> : null}
        <button className="btn primary google" onClick={login}>Войти через Google</button>
      </div>
    </div>
  );
}
