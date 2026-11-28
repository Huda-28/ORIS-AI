import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.js';
import { usePreferences } from '../context/PreferencesContext.js';
import { User } from '../types/index.js';

export const AdminPage: React.FC = () => {
  const { token } = useAuth();
  const { dir, isRtl, t } = usePreferences();
  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [units, setUnits] = useState<any[]>([]);
  const [selectedEmployee, setSelectedEmployee] = useState('');
  const [selectedUnit, setSelectedUnit] = useState('');
  const [newRole, setNewRole] = useState('MAKER');
  const [roleMessage, setRoleMessage] = useState('');
  const [grantingRole, setGrantingRole] = useState(false);

  const reloadDirectory = async () => {
    if (!token) return;
    const response = await fetch('/api/admin/users', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new Error('تعذر تحميل بيانات المستخدمين.');
    const data = await response.json();
    setUsers(data.users || []);
  };

  const submitRole = async (event: React.FormEvent) => {
    event.preventDefault();
    setRoleMessage('');
    if (!selectedEmployee || !selectedUnit || !token) return;
    setGrantingRole(true);
    try {
      const response = await fetch(
        `/api/admin/users/${encodeURIComponent(selectedEmployee)}/roles`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ unit_id: selectedUnit, role: newRole }),
        }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذر منح الصلاحية.');
      await reloadDirectory();
      setRoleMessage('تم حفظ الصلاحية وتسجيلها في سجل التعديلات.');
    } catch (error: any) {
      setRoleMessage(error.message);
    } finally {
      setGrantingRole(false);
    }
  };

  useEffect(() => {
    fetch('/api/admin/users', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => setUsers(data.users || []))
      .catch((err) => console.error(err))
      .finally(() => setIsLoading(false));

    fetch('/api/business-units', { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => res.json())
      .then((data) => setUnits(data.business_units || []))
      .catch(() => {});
  }, [token]);

  if (isLoading) {
    return (
      <div dir={dir} className="p-8 text-center text-slate-600 dark:text-slate-300 font-['Cairo'] bg-white dark:bg-slate-900 rounded-2xl border border-[#DCDAD5] dark:border-slate-700">
        <div className="w-8 h-8 border-4 border-[#006547] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <div>{t('جارٍ تحميل دليل المستخدمين والصلاحيات...', 'Loading users and permissions directory...')}</div>
      </div>
    );
  }

  return (
    <div dir={dir} className="space-y-5 sm:space-y-6 animate-in fade-in duration-300 font-['Cairo']">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold text-[#09331F] dark:text-emerald-200">
            {t('إدارة المستخدمين والصلاحيات', 'User & Role Management')}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
            {t('عرض الحسابات وتحديد صلاحيات الموظفين لكل وحدة تنظيمية.', 'View accounts and assign employee permissions per business unit.')}
          </p>
        </div>
        <div className="text-xs font-mono font-bold text-[#09331F] dark:text-emerald-300 tabular-nums">
          {t('المستخدمين:', 'Users:')} {users.length}
        </div>
      </div>

      <form
        onSubmit={submitRole}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 shadow-xs p-4 sm:p-5 space-y-4"
      >
        <h3 className="text-sm font-extrabold text-[#09331F] dark:text-emerald-200">{t('تخصيص صلاحية لموظف', 'Assign Role to Employee')}</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
            {t('الموظف', 'Employee')}
            <select
              required
              value={selectedEmployee}
              onChange={(e) => setSelectedEmployee(e.target.value === 'OTHER' ? (users[0]?.employee_id || '') : e.target.value)}
              className="block w-full min-h-10 mt-1.5 rounded-xl px-3 py-2 bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#006547]"
            >
              <option value="">{t('اختر موظفًا', 'Select employee')}</option>
              {users.map((u) => (
                <option key={u.employee_id} value={u.employee_id}>
                  {u.full_name} — {u.employee_id}
                </option>
              ))}
              <option value="OTHER">{t('أخرى', 'Other')}</option>
            </select>
          </label>
          <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
            {t('الوحدة التنظيمية', 'Business Unit')}
            <select
              required
              value={selectedUnit}
              onChange={(e) => setSelectedUnit(e.target.value === 'OTHER' ? (units[0]?.id || '') : e.target.value)}
              className="block w-full min-h-10 mt-1.5 rounded-xl px-3 py-2 bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#006547]"
            >
              <option value="">{t('اختر الوحدة', 'Select business unit')}</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name_ar}
                </option>
              ))}
              <option value="OTHER">{t('أخرى', 'Other')}</option>
            </select>
          </label>
          <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
            {t('الصلاحية', 'Role')}
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value === 'OTHER' ? 'AUDITOR' : e.target.value)}
              className="block w-full min-h-10 mt-1.5 rounded-xl px-3 py-2 bg-[#F8F8F6] dark:bg-slate-800 border border-[#DCDAD5] dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#006547]"
            >
              <option value="MAKER">{t('مُعد التقييم (MAKER)', 'Maker')}</option>
              <option value="CHECKER">{t('المراجع المستقل (CHECKER)', 'Checker')}</option>
              <option value="AUDITOR">{t('مدقق (قراءة فقط)', 'Auditor (Read-Only)')}</option>
              <option value="OTHER">{t('أخرى', 'Other')}</option>
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            disabled={grantingRole || !selectedEmployee || !selectedUnit}
            type="submit"
            className="min-h-10 bg-[#006547] hover:bg-[#09331F] text-white rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-60 transition-colors cursor-pointer"
          >
            {grantingRole ? t('جارٍ الحفظ...', 'Saving...') : t('إضافة الصلاحية', 'Grant Role')}
          </button>
          {roleMessage && (
            <p role="status" className="text-xs font-bold text-[#006547] dark:text-emerald-400">
              {roleMessage}
            </p>
          )}
        </div>
      </form>

      {/* Users Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-[#DCDAD5] dark:border-slate-700 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className={`w-full ${isRtl ? 'text-right' : 'text-left'} text-xs`}>
            <thead className="bg-[#09331F] text-white">
              <tr>
                <th className="p-3.5 font-bold whitespace-nowrap">{t('الرقم الوظيفي', 'Employee ID')}</th>
                <th className="p-3.5 font-bold whitespace-nowrap">{t('الاسم الكامل', 'Full Name')}</th>
                <th className="p-3.5 font-bold whitespace-nowrap">{t('البريد الإلكتروني', 'Email')}</th>
                <th className="p-3.5 font-bold whitespace-nowrap">{t('الصلاحيات والوحدات المخصصة', 'Assigned Roles & Units')}</th>
                <th className="p-3.5 font-bold whitespace-nowrap">{t('إلزامية تغيير كلمة المرور', 'Password Reset')}</th>
                <th className="p-3.5 font-bold whitespace-nowrap">{t('الحالة', 'Status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E3DE] dark:divide-slate-700">
              {users.map((u) => (
                <tr key={u.employee_id} className="hover:bg-[#F8F8F6] dark:hover:bg-slate-800/70 transition-colors">
                  <td className="p-3.5 font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                    {u.employee_id}
                  </td>
                  <td className="p-3.5 font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">{u.full_name}</td>
                  <td className="p-3.5 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap" dir="ltr">
                    {u.email}
                  </td>
                  <td className="p-3.5">
                    <div className="flex flex-wrap gap-1.5">
                      {u.roles?.map((r) => (
                        <span
                          key={r.id}
                          className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#F8F8F6] dark:bg-slate-800 text-[#09331F] dark:text-emerald-200 border border-[#DCDAD5] dark:border-slate-700 flex items-center gap-1 whitespace-nowrap"
                        >
                          <span className="font-semibold">{r.unit_name_ar}:</span>
                          <span className="text-[#006547] dark:text-emerald-400 font-mono">{r.role}</span>
                        </span>
                      ))}
                      {(!u.roles || u.roles.length === 0) && (
                        <span className="text-slate-500 dark:text-slate-400 italic">{t('بدون وحدات', 'No assigned units')}</span>
                      )}
                    </div>
                  </td>
                  <td className="p-3.5 whitespace-nowrap">
                    {u.must_reset_password ? (
                      <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300">{t('نعم (مؤقتة)', 'Required (Temp)')}</span>
                    ) : (
                      <span className="text-[11px] font-bold text-[#006547] dark:text-emerald-400">{t('تم التعيين', 'Set')}</span>
                    )}
                  </td>
                  <td className="p-3.5 whitespace-nowrap">
                    <span className="text-[11px] font-bold text-[#006547] dark:text-emerald-400">{t('نشط', 'Active')}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
