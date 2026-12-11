import React, { useMemo, useState, useCallback, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { formatCurrency, resolveCategory } from '../../utils/helpers';
import Icon from '../common/Icon';

const PIE_COLORS = ['#ef4444','#f59e0b','#10b981','#3b82f6','#8b5cf6','#ec4899','#14b8a6','#f97316','#6366f1','#84cc16','#a1a1aa'];

const PERIODS = [
  { id: 'month', label: 'Mes' },
  { id: 'quarter', label: 'Trimestre' },
  { id: 'year', label: 'Año' },
  { id: 'all', label: 'Todo' },
  { id: 'custom', label: 'Personalizado' }
];

const getBounds = (p) => {
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  if (p === 'day') return { start: startOfDay, end: endOfDay };
  if (p === 'week') {
    const dow = (now.getDay() + 6) % 7;
    const start = new Date(startOfDay); start.setDate(start.getDate() - dow);
    return { start, end: endOfDay };
  }
  if (p === 'month') return { start: new Date(now.getFullYear(), now.getMonth(), 1), end: new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59) };
  if (p === 'quarter') {
    const q = Math.floor(now.getMonth() / 3);
    return { start: new Date(now.getFullYear(), q * 3, 1), end: new Date(now.getFullYear(), q * 3 + 3, 0, 23, 59, 59) };
  }
  if (p === 'year') return { start: new Date(now.getFullYear(), 0, 1), end: new Date(now.getFullYear(), 11, 31, 23, 59, 59) };
  return { start: new Date(0), end: new Date(8640000000000000) };
};

const inPeriod = (dateStr, period, customFrom, customTo) => {
  if (period === 'all') return true;
  const d = new Date(dateStr + 'T00:00:00');
  if (period === 'custom') {
    if (customFrom && d < new Date(customFrom + 'T00:00:00')) return false;
    if (customTo && d > new Date(customTo + 'T23:59:59')) return false;
    return true;
  }
  const { start, end } = getBounds(period);
  return d >= start && d <= end;
};

const StatCard = ({ label, value, tone }) => {
  const tones = {
    green: 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300',
    red: 'bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300',
    blue: 'bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300',
    gray: 'bg-gray-50 dark:bg-gray-800/60 text-gray-700 dark:text-gray-200'
  };
  const labelTones = { green: 'text-green-600', red: 'text-red-600', blue: 'text-blue-600', gray: 'text-gray-500 dark:text-gray-400' };
  return (
    <div className={`p-3 rounded-2xl ${tones[tone]}`}>
      <p className={`text-xs font-bold ${labelTones[tone]}`}>{label}</p>
      <p className="font-bold mt-1 text-sm break-words">{value}</p>
    </div>
  );
};

const StatisticsView = () => {
  const { transactions, categories, settings, currencies, wallets, selectedAccountId } = useApp();
  const getCurrency = useCallback((code) => currencies.find(c => c.code === code) || { code, decimals: 2 }, [currencies]);
  const getWallet = useCallback((id) => wallets.find(w => w.id === id), [wallets]);

  const [period, setPeriod] = useState('month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [distType, setDistType] = useState('expense');
  const [showAll, setShowAll] = useState(false);
  const [currencyFilter, setCurrencyFilter] = useState('');
  const [summaryOpen, setSummaryOpen] = useState(true);

  const accountWalletIds = useMemo(() => wallets.filter(w => w.accountId === selectedAccountId).map(w => w.id), [wallets, selectedAccountId]);

  const accountTx = useMemo(
    () => transactions.filter(t => accountWalletIds.includes(t.walletId)),
    [transactions, accountWalletIds]
  );

  const filteredTx = useMemo(
    () => accountTx.filter(t => inPeriod(t.date, period, customFrom, customTo)),
    [accountTx, period, customFrom, customTo]
  );

  const txCurrency = useCallback((tx) => {
    if (tx.type === 'transfer') {
      return getWallet(tx.fromWalletId)?.currency || getWallet(tx.walletId)?.currency || settings.currency || 'USD';
    }
    return getWallet(tx.walletId)?.currency || settings.currency || 'USD';
  }, [getWallet, settings.currency]);

  const availableCurrencies = useMemo(() => {
    const set = new Set();
    filteredTx.forEach(t => { if (t.type !== 'transfer') set.add(txCurrency(t)); });
    // ensure we show at least the account's wallet currencies when there are no txs
    if (set.size === 0) {
      wallets.filter(w => w.accountId === selectedAccountId).forEach(w => set.add(w.currency || 'USD'));
    }
    if (set.size === 0) set.add(settings.currency || 'USD');
    return Array.from(set);
  }, [filteredTx, txCurrency, wallets, selectedAccountId, settings.currency]);

  useEffect(() => {
    if (!availableCurrencies.length) return;
    if (!currencyFilter || !availableCurrencies.includes(currencyFilter)) {
      const preferred = availableCurrencies.includes(settings.currency) ? settings.currency : availableCurrencies[0];
      setCurrencyFilter(preferred);
    }
  }, [availableCurrencies, currencyFilter, settings.currency]);

  const totalsByCurrency = useMemo(() => {
    const map = {};
    filteredTx.forEach(t => {
      if (t.type === 'transfer') return;
      const code = txCurrency(t);
      if (!map[code]) map[code] = { income: 0, expense: 0, count: 0 };
      const amount = parseFloat(t.amount) || 0;
      if (t.type === 'income') map[code].income += amount;
      else if (t.type === 'expense') map[code].expense += amount;
      map[code].count += 1;
    });
    return Object.entries(map).map(([code, v]) => ({ code, ...v, net: v.income - v.expense, currency: getCurrency(code) }));
  }, [filteredTx, txCurrency, getCurrency]);

  const distStats = useMemo(() => {
    const byCategory = {};
    let total = 0;
    let count = 0;
    filteredTx.forEach(t => {
      if (t.type !== distType) return;
      const code = txCurrency(t);
      if (currencyFilter && code !== currencyFilter) return;
      const amount = parseFloat(t.amount) || 0;
      total += amount;
      count += 1;
      const { cat, sub } = resolveCategory(t, categories);
      const key = sub ? `${cat?.id || 'other'}:${sub.id}` : (cat?.id || 'other');
      if (!byCategory[key]) {
        const color = sub?.color || cat?.color || null;
        const label = sub ? `${cat?.name || 'Otros'} · ${sub.name}` : (cat?.name || 'Sin categoría');
        byCategory[key] = { key, amount: 0, label, color, icon: sub?.icon || cat?.icon || 'Tag' };
      }
      byCategory[key].amount += amount;
    });
    const sorted = Object.values(byCategory).sort((a, b) => b.amount - a.amount).map((item, i) => ({
      ...item,
      color: item.color || PIE_COLORS[i % PIE_COLORS.length],
      percent: total ? (item.amount / total) * 100 : 0
    }));
    // reassign palette for items without explicit color to keep stable by rank
    const paletteAssigned = sorted.map((item, i) => item.color ? item : { ...item, color: PIE_COLORS[i % PIE_COLORS.length] });
    return { total, count, items: paletteAssigned };
  }, [filteredTx, distType, currencyFilter, txCurrency, categories]);

  useEffect(() => { setShowAll(false); }, [distType, currencyFilter, period, customFrom, customTo]);

  const visibleItems = showAll ? distStats.items : distStats.items.slice(0, 8);
  const activeCurrency = getCurrency(currencyFilter || settings.currency || 'USD');
  const hasMultiCurrency = availableCurrencies.length > 1;
  const periodLabel = PERIODS.find(p => p.id === period)?.label || 'Periodo';

  return (
    <div className="p-4 sm:p-6 pb-28 space-y-5 view-enter">
      <header className="space-y-3">
        <div>
          <h1 className="text-2xl font-bold">Estadísticas</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">Resumen de la cuenta activa</p>
        </div>
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          {PERIODS.map(p => (
            <button
              key={p.id}
              onClick={() => setPeriod(p.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-colors ${period === p.id ? 'bg-blue-600 text-white border-blue-600' : 'bg-white dark:bg-carddark text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700'}`}
            >
              {p.label}
            </button>
          ))}
        </div>
        {period === 'custom' && (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-gray-500 mb-1">Desde</label>
              <input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)} className="w-full p-2.5 bg-white dark:bg-carddark rounded-xl border border-gray-200 dark:border-gray-700 text-sm" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-gray-500 mb-1">Hasta</label>
              <input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)} className="w-full p-2.5 bg-white dark:bg-carddark rounded-xl border border-gray-200 dark:border-gray-700 text-sm" />
            </div>
          </div>
        )}
      </header>

      <section className="space-y-3">
        <div className="bg-white dark:bg-carddark rounded-2xl border border-gray-100 dark:border-gray-800 overflow-hidden">
          <button onClick={() => setSummaryOpen(v => !v)} className="w-full p-4 flex items-center justify-between gap-3 text-left">
            <div>
              <h3 className="font-bold">Resumen ({periodLabel.toLowerCase()})</h3>
              <p className="text-[11px] text-gray-400 dark:text-gray-500">{filteredTx.filter(t => t.type !== 'transfer').length} mov. · {summaryOpen ? 'Ocultar' : 'Mostrar'}</p>
            </div>
            <Icon name={summaryOpen ? 'ChevronUp' : 'ChevronDown'} size={18} className="text-gray-400 flex-shrink-0" />
          </button>
          {summaryOpen && (
            <div className="px-4 pb-4 space-y-3">
              {totalsByCurrency.length === 0 ? (
                <div className="text-sm text-gray-400 text-center">Sin movimientos en este periodo</div>
              ) : (
                totalsByCurrency.map((row, idx) => (
                  <div key={row.code} className={`space-y-2 ${idx > 0 ? 'pt-3 border-t border-gray-100 dark:border-gray-700' : ''}`}>
                    {hasMultiCurrency && <p className="text-xs font-bold text-gray-500 dark:text-gray-400 mb-1">{row.code}</p>}
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-gray-500 dark:text-gray-400">Ingresos</span>
                      <span className="font-semibold text-green-600 dark:text-green-400">{formatCurrency(row.income, row.currency)}</span>
                    </div>
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-gray-500 dark:text-gray-400">Gastos</span>
                      <span className="font-semibold text-red-500 dark:text-red-400">{formatCurrency(row.expense, row.currency)}</span>
                    </div>
                    <div className="border-t border-gray-100 dark:border-gray-700 my-1" />
                    <div className="flex justify-between items-center text-sm">
                      <span className="font-semibold text-gray-700 dark:text-gray-200">Total</span>
                      <span className={`font-bold ${row.net >= 0 ? 'text-blue-600 dark:text-blue-400' : 'text-red-500 dark:text-red-400'}`}>{formatCurrency(row.net, row.currency)}</span>
                    </div>
                  </div>
                ))
              )}
              {hasMultiCurrency && <p className="text-[11px] text-gray-400 dark:text-gray-500">Totales separados por moneda (sin conversión).</p>}
            </div>
          )}
        </div>
      </section>

      <section className="bg-white dark:bg-carddark p-5 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-800 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-bold">Distribución</h3>
          <div className="flex bg-gray-100 dark:bg-gray-800 rounded-lg p-1">
            {[
              { id: 'expense', label: 'Gastos' },
              { id: 'income', label: 'Ingresos' }
            ].map(opt => (
              <button
                key={opt.id}
                onClick={() => setDistType(opt.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${distType === opt.id ? 'bg-white dark:bg-carddark shadow-sm text-gray-800 dark:text-gray-100' : 'text-gray-500 dark:text-gray-400'}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {hasMultiCurrency && (
          <div>
            <label className="block text-[11px] font-semibold text-gray-500 mb-1">Moneda de la distribución</label>
            <select value={currencyFilter} onChange={e => setCurrencyFilter(e.target.value)} className="w-full p-2.5 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 text-sm">
              {availableCurrencies.map(code => <option key={code} value={code}>{code}</option>)}
            </select>
          </div>
        )}

        {distStats.items.length === 0 ? (
          <div className="py-8 text-center">
            <div className="w-14 h-14 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center mx-auto mb-3">
              <Icon name="PieChart" size={24} className="text-gray-300 dark:text-gray-600" />
            </div>
            <p className="text-gray-400 text-sm">Sin {distType === 'expense' ? 'gastos' : 'ingresos'} en este periodo</p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <div className="relative w-36 h-36 flex-shrink-0 mx-auto">
                <svg viewBox="0 0 36 36" className="w-36 h-36">
                  {distStats.items.map((item, i) => {
                    const prev = distStats.items.slice(0, i).reduce((s, it) => s + it.percent, 0);
                    return (
                      <circle
                        key={item.key}
                        cx="18" cy="18" r="15.915"
                        fill="none"
                        stroke={item.color}
                        strokeWidth="3.5"
                        strokeDasharray={`${item.percent} ${100 - item.percent}`}
                        strokeDashoffset={-prev}
                        transform="rotate(-90 18 18)"
                        strokeLinecap="butt"
                      />
                    );
                  })}
                  <circle cx="18" cy="18" r="12.5" fill="none" className="stroke-transparent" />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
                  <p className="text-[10px] uppercase tracking-wide text-gray-400 font-semibold">{distType === 'expense' ? 'Gastos' : 'Ingresos'}</p>
                  <p className="text-xs font-bold text-gray-700 dark:text-gray-200 leading-tight mt-0.5">{formatCurrency(distStats.total, activeCurrency)}</p>
                  <p className="text-[10px] text-gray-400 mt-0.5">{distStats.count} mov.</p>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              {visibleItems.map((item) => (
                <div key={item.key}>
                  <div className="flex items-center justify-between text-sm mb-1 gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: item.color }} />
                      <span className="truncate">{item.label}</span>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="text-xs text-gray-500 dark:text-gray-400">{formatCurrency(item.amount, activeCurrency)}</span>
                      <span className="font-semibold text-gray-600 dark:text-gray-300 w-12 text-right">{item.percent.toFixed(1)}%</span>
                    </div>
                  </div>
                  <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-2">
                    <div className="h-2 rounded-full transition-all" style={{ width: `${Math.max(item.percent, item.percent > 0 ? 1.5 : 0)}%`, backgroundColor: item.color }} />
                  </div>
                </div>
              ))}
            </div>

            {distStats.items.length > 8 && (
              <button onClick={() => setShowAll(!showAll)} className="flex items-center gap-1.5 text-sm font-semibold text-blue-600 dark:text-blue-400 press-effect transition-colors mx-auto hover:text-blue-700 dark:hover:text-blue-300">
                {showAll ? 'Mostrar menos' : `Ver más (${distStats.items.length - 8} restantes)`}
                <Icon name={showAll ? 'ChevronUp' : 'ChevronDown'} size={14} />
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
};

export default StatisticsView;
