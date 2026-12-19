'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { notify } from '@/lib/notifications';
import { updateProjectAccess, type ProjectAccessEmployee } from './actions';
export default function ProjectAccessEditor({ projectId, employees, isOwner, ownerName }: {
    projectId: number;
    employees: ProjectAccessEmployee[];
    isOwner: boolean;
    ownerName?: string;
}) {
    const router = useRouter();
    const [members, setMembers] = useState(employees);
    const [search, setSearch] = useState('');
    const [saving, setSaving] = useState(false);
    const change = (id: number, patch: Partial<ProjectAccessEmployee>) => setMembers(current => current.map(e => e.id === id ? { ...e, ...patch } : e));
    async function save() {
        setSaving(true);
        try {
            const result = await updateProjectAccess(projectId, members.filter(e => e.hasAccess).map(e => ({ employeeId: e.id, projectRole: e.projectRole })));
            if (!result.success) {
                notify(result.error || 'Не удалось сохранить участников');
                return;
            }
            notify('Участники сохранены', 'success');
            router.refresh();
        }
        catch {
            notify('Не удалось сохранить участников');
        }
        finally {
            setSaving(false);
        }
    }
    return <div className="space-y-4 rounded-lg border p-6">
  <h2 className="text-xl font-bold">Участники проекта</h2>
  <p>Владелец компании имеет полный доступ автоматически, независимо от наличия записи сотрудника.</p>
  <div className="rounded border p-3">{ownerName} <span>— Владелец компании</span></div>
  <input type="search" placeholder="Найти сотрудника" value={search} onChange={e => setSearch(e.target.value)} className="w-full rounded border p-2"/>
  <div className="max-h-[480px] space-y-2 overflow-auto">
   {members.filter(e => !e.isOwner).filter(e => e.displayName.toLowerCase().includes(search.toLowerCase())).map(e => {
            const protectedAdmin = !isOwner && e.projectRole === 'admin';
            return <div key={e.id} className="flex items-center gap-3 rounded border p-3">
     <input type="checkbox" aria-label={`Доступ: ${e.displayName}`} checked={e.isOwner || e.hasAccess} disabled={saving || e.isOwner || protectedAdmin} onChange={event => change(e.id, { hasAccess: event.target.checked })}/>
     <span className="flex-1">{e.displayName}</span>
     {e.isOwner ? <span>Владелец компании</span> : isOwner ? <select aria-label={`Роль: ${e.displayName}`} value={e.projectRole} disabled={saving || !e.hasAccess} onChange={event => change(e.id, { projectRole: event.target.value as 'member' | 'admin' })}>
      <option value="member">Участник</option><option value="admin">Администратор</option>
     </select> : <span>{e.projectRole === 'admin' ? 'Администратор' : 'Участник'}</span>}
    </div>;
        })}
  </div>
  <button type="button" disabled={saving} onClick={save} className="rounded bg-blue-700 px-5 py-2 text-white disabled:opacity-50">{saving ? 'Сохранение…' : 'Сохранить участников'}</button>
 </div>;
}
