import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  deleteProjects,
  flush,
  keepMine,
  listProjects,
  newProject,
  openProject,
  useSync,
} from '../../lib/sync';

export function Projects() {
  const { i18n } = useTranslation();
  const tr = (en: string, ar: string) => (i18n.language === 'ar' ? ar : en);
  const { user, binding, status, conflict } = useSync();
  const projects = useQuery({ queryKey: ['homes', user?.id], queryFn: listProjects, enabled: !!user });
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (binding?.version) void projects.refetch();
  }, [binding?.id, binding?.version, projects.refetch]);

  async function run(action: () => Promise<unknown>) {
    setError('');
    setBusy(true);
    try {
      await action();
      await projects.refetch();
    } catch {
      setError(
        tr(
          'Could not complete this action. Check your connection and resolve any unsaved changes first.',
          'تعذر إتمام الطلب. تحقق من الاتصال والتغييرات غير المحفوظة.',
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h3>{tr('My projects', 'مشاريعي')}</h3>
      <p>
        {tr(
          'Changes save automatically to your account. Scan images stay in this visit.',
          'تُحفظ التغييرات تلقائياً في حسابك. تبقى الصور في هذه الزيارة فقط.',
        )}
      </p>
      <p role="status">
        {binding?.name && binding.name + ' · '}
        {status}
      </p>
      {conflict && (
        <div className="actions">
          <button className="btn" disabled={busy} onClick={() => void run(keepMine)}>
            {tr('Keep mine', 'الاحتفاظ بنسختي')}
          </button>
          <button
            className="btn"
            disabled={busy}
            onClick={() => void run(() => openProject(conflict.id, conflict))}
          >
            {tr('Keep server', 'استخدام نسخة الخادم')}
          </button>
        </div>
      )}
      {projects.data?.map((p) => (
        <div className="row" key={p.id}>
          <label>
            <input
              type="checkbox"
              checked={selected.includes(p.id)}
              disabled={busy}
              onChange={(event) =>
                setSelected(event.target.checked ? [...selected, p.id] : selected.filter((id) => id !== p.id))
              }
            />
            {tr('Select', 'اختيار')} {p.name}
          </label>
          <button
            className="btn"
            disabled={busy || binding?.id === p.id}
            onClick={() => void run(() => openProject(p.id))}
          >
            {tr('Open', 'فتح')}
          </button>
        </div>
      ))}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const value = name.trim();
          if (value)
            void run(async () => {
              await newProject(value);
              setName('');
            });
        }}
      >
        <label>
          {tr('New project name', 'اسم المشروع الجديد')}
          <input value={name} maxLength={45} required onChange={(event) => setName(event.target.value)} />
        </label>
        <button className="btn" disabled={busy}>
          {tr('Create project', 'إنشاء مشروع')}
        </button>
      </form>
      {projects.data?.length ? (
        <div className="actions">
          <button
            className="btn"
            disabled={busy || !selected.length}
            onClick={() => {
              if (confirm(tr('Delete selected projects?', 'هل تريد حذف المشاريع المحددة؟')))
                void run(async () => {
                  await deleteProjects(selected);
                  setSelected([]);
                });
            }}
          >
            {tr('Delete selected projects', 'حذف المشاريع المحددة')}
          </button>
          <button
            className="btn"
            disabled={busy}
            onClick={() => {
              if (confirm(tr('Delete all saved projects?', 'هل تريد حذف جميع المشاريع المحفوظة؟')))
                void run(async () => {
                  await deleteProjects();
                  setSelected([]);
                });
            }}
          >
            {tr('Delete all projects', 'حذف جميع المشاريع')}
          </button>
        </div>
      ) : null}
      {binding && !conflict && (
        <button className="btn" disabled={busy} onClick={() => void run(flush)}>
          {tr('Save now', 'حفظ الآن')}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
