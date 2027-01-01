import { useEffect, useState } from 'react';
import { Calendar, Building2 } from 'lucide-react';
import { rangePreset } from '../lib/date';
import { useStore } from '../app/store';

export type DateRange = { from: string; to: string; preset: string };

const PRESETS = [
  { key: 'today', label: 'Hôm nay' },
  { key: 'yesterday', label: 'Hôm qua' },
  { key: '7d', label: '7 ngày' },
  { key: '30d', label: '30 ngày' },
  { key: 'thisWeek', label: 'Tuần này' },
  { key: 'thisMonth', label: 'Tháng này' },
  { key: 'lastMonth', label: 'Tháng trước' },
  { key: 'thisQuarter', label: 'Quý này' },
  { key: 'thisYear', label: 'Năm nay' },
];

export function useFilterBar(initialPreset = '30d') {
  const { db } = useStore();
  const [preset, setPreset] = useState(initialPreset);
  const [branchId, setBranchId] = useState('');
  const initial = rangePreset(initialPreset, db.settings.demoDate);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  return { preset, setPreset, branchId, setBranchId, from, setFrom, to, setTo, anchor: db.settings.demoDate };
}

export function FilterBar({
  filter, onChange, compact,
}: {
  filter: { preset: string; branchId: string; from: string; to: string };
  onChange: (v: { preset: string; branchId: string; from: string; to: string }) => void;
  compact?: boolean;
}) {
  const { db } = useStore();
  const anchor = db.settings.demoDate;
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const p = rangePreset(filter.preset, anchor);
    if (filter.from !== p.from || filter.to !== p.to) {
      onChange({ ...filter, from: p.from, to: p.to });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter.preset, anchor]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-1">
        <Calendar size={14} className="text-muted" />
        <select className="cursor-pointer bg-transparent py-0.5 text-[13px] font-medium outline-none" value={filter.preset}
          onChange={(e) => onChange({ ...filter, preset: e.target.value })}>
          {PRESETS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
          <option value="custom">Tùy chọn…</option>
        </select>
      </div>
      <div className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-1">
        <Building2 size={14} className="text-muted" />
        <select className="cursor-pointer bg-transparent py-0.5 text-[13px] font-medium outline-none" value={filter.branchId}
          onChange={(e) => onChange({ ...filter, branchId: e.target.value })}>
          <option value="">Tất cả chi nhánh</option>
          {db.branches.filter((b) => !b.deleted).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </div>
      {!compact && (
        <button className="btn btn-ghost btn-sm" onClick={() => setExpanded((v) => !v)}>
          {expanded ? 'Ẩn khoảng ngày' : `${filter.from.slice(5)} → ${filter.to.slice(5)}`}
        </button>
      )}
      {(expanded || filter.preset === 'custom') && (
        <div className="flex items-center gap-2">
          <input type="date" className="input input-sm w-auto" value={filter.from} onChange={(e) => onChange({ ...filter, from: e.target.value, preset: 'custom' })} />
          <span className="text-muted">→</span>
          <input type="date" className="input input-sm w-auto" value={filter.to} onChange={(e) => onChange({ ...filter, to: e.target.value, preset: 'custom' })} />
        </div>
      )}
    </div>
  );
}
