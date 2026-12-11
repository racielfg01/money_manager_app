import React, { useState, useCallback, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { useToast } from '../../context/ToastContext';
import { formatCurrency, generateId } from '../../utils/helpers';
import Modal from '../common/Modal';
import Icon from '../common/Icon';

const RecurringAdmin = () => {
  const { recurring, setRecurring, wallets, categories, settings, currencies, selectedAccountId } = useApp();
  const { show } = useToast();
  const getCurrency = useCallback((code) => currencies.find(c => c.code === code) || { code, decimals: 2 }, [currencies]);
  const accountWallets = useMemo(() => wallets.filter(w => w.accountId === selectedAccountId), [wallets, selectedAccountId]);
  const [editing, setEditing] = useState(null);
  const emptyForm = useCallback((type = 'expense') => ({
    description: '',
    amount: 0,
    frequency: 'monthly',
    categoryId: '',
    walletId: accountWallets[0]?.id || '',
    type
  }), [accountWallets]);
  const [formData, setFormData] = useState(() => emptyForm('expense'));

  const filteredRecurring = recurring.filter(r => r.accountId === selectedAccountId);
  const filteredCats = useMemo(() => categories.filter(c => c.accountId === selectedAccountId && c.type === formData.type), [categories, selectedAccountId, formData.type]);

  const openEdit = (r) => {
    setEditing(r ? r.id : 'new');
    const base = r || emptyForm('expense');
    const fallbackWallet = accountWallets.some(w => w.id === base.walletId) ? base.walletId : (accountWallets[0]?.id || '');
    setFormData({ ...emptyForm(base.type || 'expense'), ...base, walletId: fallbackWallet });
  };

  const save = () => {
    if (!formData.description) return show('Descripción requerida', 'error');
    if (!formData.walletId) return show('Selecciona una billetera', 'error');
    if (!accountWallets.some(w => w.id === formData.walletId)) return show('La billetera no pertenece a la cuenta activa', 'error');
    if (editing === 'new') {
      setRecurring([...recurring, { ...formData, id: generateId(), accountId: selectedAccountId }]);
      show('Transacción recurrente creada', 'success');
    } else {
      setRecurring(recurring.map(r => r.id === editing ? { ...r, ...formData, accountId: selectedAccountId } : r));
      show('Actualizada', 'success');
    }
    setEditing(null);
  };

  const freqLabels = { daily: 'Diario', weekly: 'Semanal', monthly: 'Mensual', yearly: 'Anual' };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button onClick={() => openEdit(null)} className="text-sm font-bold text-blue-600 flex items-center gap-1 press-effect">
          <Icon name="PlusCircle" size={16} /> Nueva Regla
        </button>
      </div>
      <div className="space-y-2">
        {filteredRecurring.length === 0 && <p className="text-center text-gray-400 py-4">Sin transacciones recurrentes</p>}
        {filteredRecurring.map(r => (
          <div key={r.id} className="bg-white dark:bg-carddark p-4 rounded-2xl border border-gray-100 dark:border-gray-800 flex justify-between items-center">
            <div>
              <p className="font-bold text-sm">{r.description}</p>
              <p className="text-xs text-gray-500">{freqLabels[r.frequency]} • {formatCurrency(r.amount, getCurrency(settings.currency))}</p>
            </div>
            <div className="flex gap-1">
              <button onClick={() => openEdit(r)} className="p-1.5 text-blue-600"><Icon name="Pencil" size={14}/></button>
              <button onClick={() => { setRecurring(recurring.filter(x=>x.id!==r.id)); show('Eliminado','success'); }} className="p-1.5 text-red-600"><Icon name="Trash2" size={14}/></button>
            </div>
          </div>
        ))}
      </div>
      <Modal isOpen={!!editing} onClose={() => setEditing(null)} title="Transacción Recurrente">
        <div className="space-y-4">
          <div><label className="block text-xs font-semibold text-gray-500 mb-1">Descripción</label><input value={formData.description} onChange={e => setFormData({...formData, description: e.target.value})} className="w-full p-3 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700" /></div>
          <div><label className="block text-xs font-semibold text-gray-500 mb-1">Monto</label><input type="number" value={formData.amount} onChange={e => setFormData({...formData, amount: parseFloat(e.target.value)})} className="w-full p-3 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700" /></div>
          <div>
            <label className="block text-xs font-semibold text-gray-500 mb-1">Tipo</label>
            <select value={formData.type} onChange={e => setFormData({...formData, type: e.target.value, categoryId: ''})} className="w-full p-3 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700">
              <option value="expense">Gasto</option>
              <option value="income">Ingreso</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-500 mb-1">Frecuencia</label>
            <select value={formData.frequency} onChange={e => setFormData({...formData, frequency: e.target.value})} className="w-full p-3 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700">
              <option value="daily">Diario</option>
              <option value="weekly">Semanal</option>
              <option value="monthly">Mensual</option>
              <option value="yearly">Anual</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-500 mb-1">Billetera (cuenta activa)</label>
            <select value={formData.walletId} onChange={e => setFormData({...formData, walletId: e.target.value})} className="w-full p-3 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700">
              <option value="">Seleccionar...</option>
              {accountWallets.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-500 mb-1">Categoría (opcional)</label>
            <select value={formData.categoryId} onChange={e => setFormData({...formData, categoryId: e.target.value})} className="w-full p-3 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700">
              <option value="">Sin categoría</option>
              {filteredCats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <button onClick={save} className="w-full py-3 bg-blue-600 text-white rounded-xl font-bold press-effect">Guardar</button>
        </div>
      </Modal>
    </div>
  );
};

export default RecurringAdmin;
