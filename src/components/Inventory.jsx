import { useMemo, useState } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell, LabelList, ReferenceLine,
} from 'recharts';
import SectionHeader from './SectionHeader';
import MultiSelect from './MultiSelect';
import stdCost from '../data/std_cost_data.json';
import { monthLabel, sortedMonths } from '../utils/dataHelpers';

const FG_BASE_CODES = new Set([
  '810051','810061','810081','830041',
  '810041A','810041B','810041BL','810081L',
  '830041B','830041BL','TVTOML','TVTRL',
]);

// New-generation finished goods use the base code + "_P3" (e.g. TVTRL → TVTRL_P3).
const FG_SUFFIX = '_P3';
function fgBase(item) {
  const s = String(item ?? '');
  return s.endsWith(FG_SUFFIX) ? s.slice(0, -FG_SUFFIX.length) : s;
}
function isFG(item) {
  return item != null && FG_BASE_CODES.has(fgBase(item));
}
// Std cost lookup; a _P3 code without its own cost falls back to its base code's cost.
function stdCostOf(item) {
  return stdCost[item]?.cost ?? stdCost[fgBase(item)]?.cost ?? 0;
}

const TODAY = new Date();
TODAY.setHours(0, 0, 0, 0);

function daysUntil(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  return isNaN(d) ? null : Math.floor((d - TODAY) / 86400000);
}

function expiryColor(days) {
  if (days === null) return '#64748b';
  if (days < 0)   return '#ef4444';   // expired
  if (days <= 30) return '#ef4444';   // critical
  if (days <= 90) return '#f59e0b';   // warning
  if (days <= 180) return '#f97316';  // watch
  return '#10b981';                   // ok
}

function expiryLabel(days) {
  if (days === null) return '—';
  if (days < 0) return `Expired ${Math.abs(days)}d ago`;
  if (days === 0) return 'Expires today';
  return `${days}d`;
}

const BUCKET_DEFS = [
  { label: 'Expired',   min: -Infinity, max: -1,  color: '#ef4444' },
  { label: '0–30 days', min: 0,         max: 30,  color: '#ef4444' },
  { label: '31–60 days',min: 31,        max: 60,  color: '#f59e0b' },
  { label: '61–90 days',min: 61,        max: 90,  color: '#f59e0b' },
  { label: '91–180 days',min: 91,       max: 180, color: '#f97316' },
];

function bucketIdx(days) {
  if (days === null) return -1;
  return BUCKET_DEFS.findIndex(b => days >= b.min && days <= b.max);
}

function Pill({ label, value, color, active, onClick }) {
  return (
    <div onClick={onClick} style={{
      background: active ? color + '22' : '#1e293b',
      borderRadius: 8, padding: '8px 16px',
      borderLeft: `3px solid ${color || '#475569'}`,
      cursor: onClick ? 'pointer' : 'default',
      outline: active ? `1px solid ${color}` : 'none',
      minWidth: 110,
    }}>
      <div style={{ color: '#94a3b8', fontSize: 12 }}>{label}</div>
      <div style={{ color: '#f1f5f9', fontSize: 20, fontWeight: 700 }}>{value}</div>
    </div>
  );
}

const th = { padding: '8px 12px', textAlign: 'left', color: '#94a3b8', fontWeight: 600, borderBottom: '1px solid #334155' };
const td = { padding: '7px 12px', color: '#e2e8f0', borderBottom: '1px solid #1e293b' };
const TOOLTIP = { background: '#0f172a', border: '1px solid #334155', borderRadius: 8 };
const clearBtn = { background: '#334155', color: '#94a3b8', border: 'none', borderRadius: 6, padding: '5px 12px', cursor: 'pointer', fontSize: 13 };

// ── Stock Overview ────────────────────────────────────────────────────────────
function StockOverview({ data }) {
  const allSubs     = useMemo(() => [...new Set(data.map(r => r['Subinventory']).filter(Boolean))].sort(), [data]);
  const allStatuses = useMemo(() => [...new Set(data.map(r => r['Material Status']).filter(Boolean))].sort(), [data]);

  const [selSubs,     setSelSubs]     = useState(new Set());
  const [selStatuses, setSelStatuses] = useState(new Set());

  const filtered = useMemo(() => data.filter(r => {
    if (selSubs.size     > 0 && !selSubs.has(r['Subinventory']))      return false;
    if (selStatuses.size > 0 && !selStatuses.has(r['Material Status'])) return false;
    return r['Quantity'] > 0;
  }), [data, selSubs, selStatuses]);

  // Group by item for chart (top 20 by qty)
  const byItem = useMemo(() => {
    const map = {};
    filtered.forEach(r => {
      const k = r['Item'] || 'Unknown';
      if (!map[k]) map[k] = { item: k, desc: r['Item Description'] || '', qty: 0 };
      map[k].qty += Number(r['Quantity']) || 0;
    });
    return Object.values(map).sort((a, b) => b.qty - a.qty);
  }, [filtered]);

  const top20 = byItem.slice(0, 20);

  // Group by subinventory for pills
  const bySub = useMemo(() => {
    const map = {};
    filtered.forEach(r => {
      const k = r['Subinventory'] || 'Unknown';
      map[k] = (map[k] || 0) + (Number(r['Quantity']) || 0);
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [filtered]);

  const totalQty   = filtered.reduce((s, r) => s + (Number(r['Quantity']) || 0), 0);
  const uniqueLots  = new Set(filtered.map(r => r['Lot'])).size;
  const uniqueItems = new Set(filtered.map(r => r['Item'])).size;

  return (
    <div id="inv-stock">
      <SectionHeader title="Stock Overview" icon="📦" />

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 20 }}>
        <Pill label="Total Qty on Hand" value={totalQty.toLocaleString()} color="#3b82f6" />
        <Pill label="Unique Items"      value={uniqueItems}               color="#10b981" />
        <Pill label="Lots"              value={uniqueLots}                color="#8b5cf6" />
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16, alignItems: 'center' }}>
        <MultiSelect options={allSubs}     selected={selSubs}     onChange={setSelSubs}     label="Subinventory"     minWidth={180} />
        <MultiSelect options={allStatuses} selected={selStatuses} onChange={setSelStatuses} label="Material Status"  minWidth={160} />
        {(selSubs.size > 0 || selStatuses.size > 0) && (
          <button onClick={() => { setSelSubs(new Set()); setSelStatuses(new Set()); }} style={clearBtn}>Clear filters</button>
        )}
      </div>

      {/* Subinventory breakdown pills */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        {bySub.map(([sub, qty]) => (
          <div key={sub} style={{ background: '#1e293b', borderRadius: 6, padding: '5px 12px', fontSize: 13 }}>
            <span style={{ color: '#94a3b8' }}>{sub}: </span>
            <span style={{ color: '#e2e8f0', fontWeight: 600 }}>{qty.toLocaleString()}</span>
          </div>
        ))}
      </div>

      <div style={{ background: '#1e293b', borderRadius: 10, padding: 20, marginBottom: 20 }}>
        <div style={{ color: '#94a3b8', fontSize: 13, marginBottom: 12 }}>Top 20 items by quantity on hand</div>
        <ResponsiveContainer width="100%" height={320}>
          <BarChart data={top20} layout="vertical" margin={{ top: 4, right: 60, bottom: 4, left: 140 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#334155" horizontal={false} />
            <XAxis type="number" tick={{ fill: '#94a3b8', fontSize: 12 }} />
            <YAxis type="category" dataKey="item" tick={{ fill: '#94a3b8', fontSize: 11 }} width={135} />
            <Tooltip contentStyle={TOOLTIP} formatter={(v) => [v.toLocaleString(), 'Qty']}
              labelFormatter={(l, p) => `${l} — ${p?.[0]?.payload?.desc || ''}`} />
            <Bar dataKey="qty" name="Qty" fill="#3b82f6" radius={[0,3,3,0]}>
              <LabelList dataKey="qty" position="right" style={{ fill: '#94a3b8', fontSize: 11 }} formatter={v => v.toLocaleString()} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div style={{ background: '#1e293b', borderRadius: 10, overflow: 'hidden', marginBottom: 8 }}>
        <div style={{ padding: '12px 16px', color: '#94a3b8', fontSize: 13, borderBottom: '1px solid #334155' }}>
          {filtered.length} lot lines shown
        </div>
        <div style={{ overflowX: 'auto', maxHeight: 420, overflowY: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead style={{ position: 'sticky', top: 0, background: '#1e293b', zIndex: 1 }}>
              <tr>
                <th style={th}>Item</th>
                <th style={th}>Description</th>
                <th style={th}>Lot</th>
                <th style={th}>Subinventory</th>
                <th style={th}>Material Status</th>
                <th style={{ ...th, textAlign: 'right' }}>Quantity</th>
                <th style={th}>UOM</th>
                <th style={th}>Expiration Date</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, 300).map((r, i) => (
                <tr key={i} style={{ background: i % 2 === 0 ? 'transparent' : '#162032' }}>
                  <td style={td}>{r['Item']}</td>
                  <td style={{ ...td, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r['Item Description']}</td>
                  <td style={td}>{r['Lot']}</td>
                  <td style={td}>{r['Subinventory']}</td>
                  <td style={td}>{r['Material Status']}</td>
                  <td style={{ ...td, textAlign: 'right', fontWeight: 600 }}>{r['Quantity']?.toLocaleString() ?? '—'}</td>
                  <td style={td}>{r['Item Primary Unit of Measure']}</td>
                  <td style={td}>{r['Expiration Date'] ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length > 300 && <div style={{ padding: '10px 16px', color: '#64748b', fontSize: 12 }}>Showing 300 of {filtered.length} rows</div>}
        </div>
      </div>
    </div>
  );
}

// ── Expiry Section (shared by Components and FG) ──────────────────────────────
function ExpirySection({ id, title, icon, rows }) {
  const allSubs   = useMemo(() => [...new Set(rows.map(r => r['Subinventory']).filter(Boolean))].sort(), [rows]);
  const allItems  = useMemo(() => [...new Set(rows.map(r => r['Item']).filter(Boolean))].sort(), [rows]);

  const [selSubs,  setSelSubs]  = useState(new Set());
  const [selItems, setSelItems] = useState(new Set());
  const [activeBucket, setActiveBucket] = useState(null);

  // Enrich with days/bucket
  const enriched = useMemo(() => rows
    .map(r => {
      const days = daysUntil(r['Expiration Date']);
      return { ...r, _days: days, _bucket: bucketIdx(days) };
    })
    .filter(r => r._bucket >= 0)       // only within-180-days or expired
    .sort((a, b) => (a._days ?? 999) - (b._days ?? 999)),
  [rows]);

  const bucketCounts = useMemo(() =>
    BUCKET_DEFS.map((b, i) => ({ ...b, count: enriched.filter(r => r._bucket === i).length })),
  [enriched]);

  const filtered = useMemo(() => enriched.filter(r => {
    if (selSubs.size   > 0 && !selSubs.has(r['Subinventory']))  return false;
    if (selItems.size  > 0 && !selItems.has(r['Item']))         return false;
    if (activeBucket !== null && r._bucket !== activeBucket)    return false;
    return true;
  }), [enriched, selSubs, selItems, activeBucket]);

  const expired   = enriched.filter(r => r._days !== null && r._days < 0).length;
  const critical  = enriched.filter(r => r._days !== null && r._days >= 0 && r._days <= 30).length;
  const expiring  = enriched.filter(r => r._days !== null && r._days > 30 && r._days <= 180).length;
  const withQty   = enriched.filter(r => r['Quantity'] > 0).length;

  return (
    <div id={id}>
      <SectionHeader title={title} icon={icon} />

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 20 }}>
        <Pill label="Expired Lots"       value={expired}  color="#ef4444" />
        <Pill label="Critical (≤30d)"    value={critical} color="#ef4444" />
        <Pill label="Expiring (31–180d)" value={expiring} color="#f97316" />
        <Pill label="With Qty > 0"       value={withQty}  color="#f59e0b" />
      </div>

      {/* Bucket pills */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 20 }}>
        {bucketCounts.map((b, i) => (
          <Pill key={b.label} label={b.label} value={b.count} color={b.color}
            active={activeBucket === i} onClick={() => setActiveBucket(prev => prev === i ? null : i)} />
        ))}
        {activeBucket !== null && (
          <button onClick={() => setActiveBucket(null)} style={{ ...clearBtn, alignSelf: 'center' }}>Clear</button>
        )}
      </div>

      {/* Chart by item */}
      <div style={{ background: '#1e293b', borderRadius: 10, padding: 20, marginBottom: 20 }}>
        <div style={{ color: '#94a3b8', fontSize: 13, marginBottom: 12 }}>Lots expiring / expired within 180 days by item</div>
        <ResponsiveContainer width="100%" height={Math.max(180, Math.min(400, enriched.length * 22 + 40))}>
          <BarChart
            data={Object.entries(
              enriched.reduce((acc, r) => {
                const k = r['Item'] || 'Unknown';
                if (!acc[k]) acc[k] = { item: k, lots: 0 };
                acc[k].lots++;
                return acc;
              }, {})
            ).map(([, v]) => v).sort((a, b) => b.lots - a.lots).slice(0, 20)}
            layout="vertical"
            margin={{ top: 4, right: 50, bottom: 4, left: 120 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#334155" horizontal={false} />
            <XAxis type="number" tick={{ fill: '#94a3b8', fontSize: 12 }} allowDecimals={false} />
            <YAxis type="category" dataKey="item" tick={{ fill: '#94a3b8', fontSize: 11 }} width={115} />
            <Tooltip contentStyle={TOOLTIP} formatter={v => [v, 'Lots']} />
            <Bar dataKey="lots" name="Lots" fill="#f59e0b" radius={[0,3,3,0]}>
              <LabelList dataKey="lots" position="right" style={{ fill: '#94a3b8', fontSize: 11 }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16, alignItems: 'center' }}>
        <MultiSelect options={allSubs}  selected={selSubs}  onChange={setSelSubs}  label="Subinventory" minWidth={180} />
        <MultiSelect options={allItems} selected={selItems} onChange={setSelItems} label="Item"         minWidth={180} />
        {(selSubs.size > 0 || selItems.size > 0) && (
          <button onClick={() => { setSelSubs(new Set()); setSelItems(new Set()); }} style={clearBtn}>Clear filters</button>
        )}
      </div>

      <div style={{ background: '#1e293b', borderRadius: 10, overflow: 'hidden', marginBottom: 8 }}>
        <div style={{ padding: '12px 16px', color: '#94a3b8', fontSize: 13, borderBottom: '1px solid #334155' }}>
          {filtered.length} lots{activeBucket !== null ? ` — ${BUCKET_DEFS[activeBucket].label}` : ''}
        </div>
        <div style={{ overflowX: 'auto', maxHeight: 440, overflowY: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead style={{ position: 'sticky', top: 0, background: '#1e293b', zIndex: 1 }}>
              <tr>
                <th style={th}>Item</th>
                <th style={th}>Description</th>
                <th style={th}>Lot</th>
                <th style={th}>Subinventory</th>
                <th style={th}>Material Status</th>
                <th style={{ ...th, textAlign: 'right' }}>Quantity</th>
                <th style={th}>Expiration Date</th>
                <th style={{ ...th, textAlign: 'right' }}>Days</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, 300).map((r, i) => {
                const color = expiryColor(r._days);
                return (
                  <tr key={i} style={{ background: i % 2 === 0 ? 'transparent' : '#162032' }}>
                    <td style={td}>{r['Item']}</td>
                    <td style={{ ...td, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r['Item Description']}</td>
                    <td style={td}>{r['Lot']}</td>
                    <td style={td}>{r['Subinventory']}</td>
                    <td style={td}>{r['Material Status']}</td>
                    <td style={{ ...td, textAlign: 'right', fontWeight: 600 }}>{r['Quantity']?.toLocaleString() ?? '—'}</td>
                    <td style={{ ...td, color, fontWeight: 600 }}>{r['Expiration Date']}</td>
                    <td style={{ ...td, textAlign: 'right', color, fontWeight: 700 }}>{expiryLabel(r._days)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filtered.length > 300 && <div style={{ padding: '10px 16px', color: '#64748b', fontSize: 12 }}>Showing 300 of {filtered.length} rows</div>}
        </div>
      </div>
    </div>
  );
}

// ── Quarantine ────────────────────────────────────────────────────────────────
function QuarantineSection({ data }) {
  const quarRows = useMemo(() => data.filter(r => r['Material Status'] === 'Quarantine'), [data]);

  const allSubs  = useMemo(() => [...new Set(quarRows.map(r => r['Subinventory']).filter(Boolean))].sort(), [quarRows]);
  const allItems = useMemo(() => [...new Set(quarRows.map(r => r['Item']).filter(Boolean))].sort(), [quarRows]);

  const [selSubs,  setSelSubs]  = useState(new Set());
  const [selItems, setSelItems] = useState(new Set());

  const filtered = useMemo(() => quarRows.filter(r => {
    if (selSubs.size  > 0 && !selSubs.has(r['Subinventory'])) return false;
    if (selItems.size > 0 && !selItems.has(r['Item']))        return false;
    return true;
  }), [quarRows, selSubs, selItems]);

  const totalQty    = quarRows.reduce((s, r) => s + (Number(r['Quantity']) || 0), 0);
  const uniqueItems = new Set(quarRows.map(r => r['Item'])).size;
  const uniqueLots  = new Set(quarRows.map(r => r['Lot'])).size;

  // By item chart
  const byItem = useMemo(() => {
    const map = {};
    quarRows.forEach(r => {
      const k = r['Item'] || 'Unknown';
      if (!map[k]) map[k] = { item: k, qty: 0, lots: 0 };
      map[k].qty  += Number(r['Quantity']) || 0;
      map[k].lots += 1;
    });
    return Object.values(map).sort((a, b) => b.qty - a.qty).slice(0, 20);
  }, [quarRows]);

  return (
    <div id="inv-quar">
      <SectionHeader title="Quarantine" icon="⚠️" />

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 20 }}>
        <Pill label="Quarantine Lots"  value={uniqueLots}              color="#ef4444" />
        <Pill label="Unique Items"     value={uniqueItems}             color="#f59e0b" />
        <Pill label="Total Qty"        value={totalQty.toLocaleString()} color="#8b5cf6" />
      </div>

      <div style={{ background: '#1e293b', borderRadius: 10, padding: 20, marginBottom: 20 }}>
        <div style={{ color: '#94a3b8', fontSize: 13, marginBottom: 12 }}>Top 20 items in Quarantine by quantity</div>
        <ResponsiveContainer width="100%" height={320}>
          <BarChart data={byItem} layout="vertical" margin={{ top: 4, right: 60, bottom: 4, left: 120 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#334155" horizontal={false} />
            <XAxis type="number" tick={{ fill: '#94a3b8', fontSize: 12 }} />
            <YAxis type="category" dataKey="item" tick={{ fill: '#94a3b8', fontSize: 11 }} width={115} />
            <Tooltip contentStyle={TOOLTIP} formatter={(v, n) => [v.toLocaleString(), n]} />
            <Bar dataKey="qty" name="Qty" fill="#ef4444" radius={[0,3,3,0]}>
              <LabelList dataKey="qty" position="right" style={{ fill: '#94a3b8', fontSize: 11 }} formatter={v => v.toLocaleString()} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16, alignItems: 'center' }}>
        <MultiSelect options={allSubs}  selected={selSubs}  onChange={setSelSubs}  label="Subinventory" minWidth={180} />
        <MultiSelect options={allItems} selected={selItems} onChange={setSelItems} label="Item"         minWidth={180} />
        {(selSubs.size > 0 || selItems.size > 0) && (
          <button onClick={() => { setSelSubs(new Set()); setSelItems(new Set()); }} style={clearBtn}>Clear filters</button>
        )}
      </div>

      <div style={{ background: '#1e293b', borderRadius: 10, overflow: 'hidden', marginBottom: 8 }}>
        <div style={{ padding: '12px 16px', color: '#94a3b8', fontSize: 13, borderBottom: '1px solid #334155' }}>
          {filtered.length} lots in quarantine
        </div>
        <div style={{ overflowX: 'auto', maxHeight: 440, overflowY: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead style={{ position: 'sticky', top: 0, background: '#1e293b', zIndex: 1 }}>
              <tr>
                <th style={th}>Item</th>
                <th style={th}>Description</th>
                <th style={th}>Lot</th>
                <th style={th}>Subinventory</th>
                <th style={{ ...th, textAlign: 'right' }}>Quantity</th>
                <th style={th}>UOM</th>
                <th style={th}>Expiration Date</th>
                <th style={th}>Origination Date</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, 300).map((r, i) => (
                <tr key={i} style={{ background: i % 2 === 0 ? 'transparent' : '#162032' }}>
                  <td style={td}>{r['Item']}</td>
                  <td style={{ ...td, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r['Item Description']}</td>
                  <td style={td}>{r['Lot']}</td>
                  <td style={td}>{r['Subinventory']}</td>
                  <td style={{ ...td, textAlign: 'right', fontWeight: 600 }}>{r['Quantity']?.toLocaleString() ?? '—'}</td>
                  <td style={td}>{r['Item Primary Unit of Measure']}</td>
                  <td style={{ ...td, color: expiryColor(daysUntil(r['Expiration Date'])), fontWeight: 600 }}>{r['Expiration Date'] ?? '—'}</td>
                  <td style={td}>{r['Origination Date'] ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length > 300 && <div style={{ padding: '10px 16px', color: '#64748b', fontSize: 12 }}>Showing 300 of {filtered.length} rows</div>}
        </div>
      </div>
    </div>
  );
}

// ── Inventory Value ───────────────────────────────────────────────────────────
const SUBASSY_CODES = new Set(['P18244','P18122','P24244','P25244']);

function fmtVal(v) {
  if (v >= 1_000_000) return (v / 1_000_000).toFixed(2) + 'M';
  if (v >= 1_000)     return (v / 1_000).toFixed(1) + 'K';
  return v.toLocaleString();
}

const BAR_COLORS = {
  Total: '#e2e8f0',
  'Finished Goods': '#3b82f6',
  'Sub-Assembly': '#10b981',
  Components: '#f59e0b',
};

function InventoryValue({ data }) {
  const values = useMemo(() => {
    let total = 0, fg = 0, subassy = 0, comp = 0;
    data.filter(r => r['Quantity'] > 0).forEach(r => {
      const cost = stdCostOf(r['Item']);
      const val  = (r['Quantity'] || 0) * cost;
      total += val;
      if (isFG(r['Item']))      fg      += val;
      else if (SUBASSY_CODES.has(r['Item'])) subassy += val;
      else                              comp    += val;
    });
    return {
      total:   Math.round(total),
      fg:      Math.round(fg),
      subassy: Math.round(subassy),
      comp:    Math.round(comp),
    };
  }, [data]);

  const chartData = [
    { category: 'Total',          value: values.total   },
    { category: 'Finished Goods', value: values.fg      },
    { category: 'Sub-Assembly',   value: values.subassy },
    { category: 'Components',     value: values.comp    },
  ];

  return (
    <div id="inv-value">
      <SectionHeader title="Inventory Value" icon="💰" />

      {/* Summary pills */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 20 }}>
        {chartData.map(r => (
          <Pill key={r.category} label={r.category}
            value={'CHF ' + fmtVal(r.value)}
            color={BAR_COLORS[r.category]} />
        ))}
      </div>

      <div style={{ background: '#1e293b', borderRadius: 10, padding: 20, marginBottom: 20 }}>
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={chartData} margin={{ top: 20, right: 30, bottom: 5, left: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
            <XAxis dataKey="category" tick={{ fill: '#94a3b8', fontSize: 13 }} />
            <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={fmtVal}
              label={{ value: 'CHF', angle: -90, position: 'insideLeft', fill: '#64748b', fontSize: 11 }} />
            <Tooltip
              contentStyle={TOOLTIP}
              labelStyle={{ color: '#e2e8f0', fontWeight: 600 }}
              formatter={v => ['CHF ' + v.toLocaleString(), 'Value']}
            />
            <Bar dataKey="value" radius={[4,4,0,0]}>
              {chartData.map((entry, i) => (
                <Cell key={i} fill={BAR_COLORS[entry.category]} />
              ))}
              <LabelList dataKey="value" position="top"
                formatter={v => 'CHF ' + fmtVal(v)}
                style={{ fill: '#e2e8f0', fontSize: 12, fontWeight: 600 }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Summary table */}
      <div style={{ background: '#1e293b', borderRadius: 10, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: '#0f172a' }}>
                <th style={th}>Category</th>
                <th style={{ ...th, textAlign: 'right' }}>Value (CHF)</th>
                <th style={{ ...th, textAlign: 'right' }}>% of Total</th>
              </tr>
            </thead>
            <tbody>
              {chartData.map((r, i) => (
                <tr key={i} style={{ background: i % 2 === 0 ? 'transparent' : '#162032' }}>
                  <td style={{ ...td, color: BAR_COLORS[r.category], fontWeight: 600 }}>{r.category}</td>
                  <td style={{ ...td, textAlign: 'right', fontWeight: 600 }}>{'CHF ' + r.value.toLocaleString()}</td>
                  <td style={{ ...td, textAlign: 'right', color: '#94a3b8' }}>
                    {r.category === 'Total' ? '100%' : values.total > 0 ? ((r.value / values.total) * 100).toFixed(1) + '%' : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ── Components at Risk ────────────────────────────────────────────────────────
const SUBASSY_CODES_SET = new Set(['P18244','P18122','P24244','P25244']);

const RISK_FLAGS = [
  { key: 'Expired',        label: 'Expired',           color: '#ef4444' },
  { key: 'Expiring ≤30d',  label: 'Expiring ≤ 30 days', color: '#ef4444' },
  { key: 'Expiring ≤90d',  label: 'Expiring ≤ 90 days', color: '#f59e0b' },
  { key: 'Quarantine',     label: 'Quarantine',         color: '#8b5cf6' },
  { key: 'Restricted (I)', label: 'Status I',           color: '#f97316' },
  { key: 'Restricted (E)', label: 'Status E',           color: '#f97316' },
  { key: 'Restricted (N)', label: 'Status N',           color: '#64748b' },
  { key: 'Below Min Stock',label: 'Below Min Stock',    color: '#3b82f6' },
  { key: 'Lead Time Risk', label: 'Lead Time Risk',     color: '#06b6d4' },
];

function riskLevel(flags) {
  if (flags.has('Expired') || flags.has('Expiring ≤30d') || flags.has('Below Min Stock')) return 'HIGH';
  if (flags.has('Quarantine') || flags.has('Restricted (I)') || flags.has('Restricted (E)') || flags.has('Expiring ≤90d')) return 'MEDIUM';
  return 'LOW';
}
const RISK_LEVEL_COLOR = { HIGH: '#ef4444', MEDIUM: '#f59e0b', LOW: '#10b981' };

function ComponentsAtRisk({ data }) {
  const today = new Date(); today.setHours(0,0,0,0);
  const allSubs  = useMemo(() => [...new Set(data.map(r => r['Subinventory']).filter(Boolean))].sort(), [data]);
  const [selSubs,       setSelSubs]       = useState(new Set());
  const [activeFlag,    setActiveFlag]    = useState(null);
  const [activeLevel,   setActiveLevel]   = useState(null);

  // Aggregate risk per item
  const atRiskItems = useMemo(() => {
    const compRows = data.filter(r => !isFG(r['Item']) && !SUBASSY_CODES_SET.has(r['Item']));
    const map = {};
    compRows.forEach(r => {
      const k = r['Item'];
      if (!map[k]) map[k] = {
        item: k, desc: r['Item Description'] || '', qty: 0, lots: 0,
        flags: new Set(), nearestExp: null, subinventories: new Set(),
        minQty: null, leadTime: null,
      };
      const entry = map[k];
      entry.qty  += Number(r['Quantity']) || 0;
      entry.lots += 1;
      entry.subinventories.add(r['Subinventory']);

      // Expiry flags (only on lots with qty > 0)
      if (r['Expiration Date'] && (r['Quantity'] || 0) > 0) {
        const days = Math.floor((new Date(r['Expiration Date']) - today) / 86400000);
        if (days < 0)        entry.flags.add('Expired');
        else if (days <= 30) entry.flags.add('Expiring ≤30d');
        else if (days <= 90) entry.flags.add('Expiring ≤90d');
        if (!entry.nearestExp || r['Expiration Date'] < entry.nearestExp) entry.nearestExp = r['Expiration Date'];
      }

      // Status flags
      const s = r['Material Status'];
      if (s === 'Quarantine')              entry.flags.add('Quarantine');
      if (s === 'I')                       entry.flags.add('Restricted (I)');
      if (s === 'E')                       entry.flags.add('Restricted (E)');
      if (s === 'N')                       entry.flags.add('Restricted (N)');

      // Min stock / lead time (populate when data available)
      if (r['Minimum Quantity'] != null && r['Minimum Quantity'] > 0) {
        entry.minQty = r['Minimum Quantity'];
        if (entry.qty < r['Minimum Quantity']) entry.flags.add('Below Min Stock');
      }
      const lt = r['Variable Lead Time'] || r['Processing Lead Time'] || r['Fixed Lead Time'];
      if (lt != null) entry.leadTime = lt;
    });

    return Object.values(map)
      .filter(e => e.flags.size > 0)
      .map(e => ({ ...e, level: riskLevel(e.flags), subinventories: [...e.subinventories].join(', '), flags: e.flags }))
      .sort((a, b) => {
        const order = { HIGH: 0, MEDIUM: 1, LOW: 2 };
        return order[a.level] - order[b.level] || a.nearestExp?.localeCompare(b.nearestExp || '') || 0;
      });
  }, [data, today]);

  const flagCounts = useMemo(() => RISK_FLAGS.map(f => ({
    ...f, count: atRiskItems.filter(r => r.flags.has(f.key)).length,
  })), [atRiskItems]);

  const filtered = useMemo(() => atRiskItems.filter(r => {
    if (selSubs.size   > 0 && ![...r.subinventories.split(', ')].some(s => selSubs.has(s))) return false;
    if (activeFlag  && !r.flags.has(activeFlag))  return false;
    if (activeLevel && r.level !== activeLevel)    return false;
    return true;
  }), [atRiskItems, selSubs, activeFlag, activeLevel]);

  const highCount   = atRiskItems.filter(r => r.level === 'HIGH').length;
  const mediumCount = atRiskItems.filter(r => r.level === 'MEDIUM').length;

  const chartData = flagCounts.filter(f => f.count > 0);

  return (
    <div id="inv-atrisk">
      <SectionHeader title="Components at Risk" icon="🚨" />

      {/* Level pills */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 20 }}>
        <Pill label="Total at Risk"  value={atRiskItems.length} color="#e2e8f0" />
        <Pill label="HIGH risk"      value={highCount}          color="#ef4444"
          active={activeLevel === 'HIGH'}   onClick={() => setActiveLevel(p => p === 'HIGH'   ? null : 'HIGH')} />
        <Pill label="MEDIUM risk"    value={mediumCount}        color="#f59e0b"
          active={activeLevel === 'MEDIUM'} onClick={() => setActiveLevel(p => p === 'MEDIUM' ? null : 'MEDIUM')} />
      </div>

      {/* Risk flag bar chart */}
      <div style={{ background: '#1e293b', borderRadius: 10, padding: 20, marginBottom: 20 }}>
        <div style={{ color: '#94a3b8', fontSize: 13, marginBottom: 12 }}>Items at risk by flag (click bar to filter)</div>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={chartData} margin={{ top: 4, right: 20, bottom: 40, left: 0 }}
            onClick={e => e?.activePayload && setActiveFlag(p => p === e.activePayload[0].payload.key ? null : e.activePayload[0].payload.key)}>
            <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
            <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} angle={-30} textAnchor="end" interval={0} />
            <YAxis tick={{ fill: '#94a3b8', fontSize: 12 }} allowDecimals={false} />
            <Tooltip contentStyle={TOOLTIP} cursor={{ fill: '#334155' }} formatter={v => [v, 'Items']} />
            <Bar dataKey="count" radius={[4,4,0,0]}>
              {chartData.map((entry, i) => (
                <Cell key={i} fill={activeFlag === entry.key ? entry.color : entry.color + '99'} />
              ))}
              <LabelList dataKey="count" position="top" style={{ fill: '#94a3b8', fontSize: 11 }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Pending data notice */}
      {atRiskItems.every(r => !r.flags.has('Below Min Stock') && !r.flags.has('Lead Time Risk')) && (
        <div style={{ background: '#1e293b', borderRadius: 8, padding: '10px 16px', marginBottom: 16, borderLeft: '3px solid #334155', color: '#64748b', fontSize: 13 }}>
          ℹ️ <strong style={{ color: '#94a3b8' }}>Below Min Stock</strong> and <strong style={{ color: '#94a3b8' }}>Lead Time Risk</strong> flags will activate once a file with min/max quantities and lead times is uploaded.
        </div>
      )}

      {/* Filters */}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16, alignItems: 'center' }}>
        <MultiSelect options={allSubs} selected={selSubs} onChange={setSelSubs} label="Subinventory" minWidth={180} />
        {(selSubs.size > 0 || activeFlag || activeLevel) && (
          <button onClick={() => { setSelSubs(new Set()); setActiveFlag(null); setActiveLevel(null); }} style={clearBtn}>Clear filters</button>
        )}
      </div>

      <div style={{ background: '#1e293b', borderRadius: 10, overflow: 'hidden' }}>
        <div style={{ padding: '12px 16px', color: '#94a3b8', fontSize: 13, borderBottom: '1px solid #334155' }}>
          {filtered.length} at-risk component{filtered.length !== 1 ? 's' : ''}
          {activeFlag ? ` — ${activeFlag}` : ''}
          {activeLevel ? ` — ${activeLevel} risk` : ''}
        </div>
        <div style={{ overflowX: 'auto', maxHeight: 500, overflowY: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead style={{ position: 'sticky', top: 0, background: '#1e293b', zIndex: 1 }}>
              <tr>
                <th style={th}>Risk Level</th>
                <th style={th}>Item</th>
                <th style={th}>Description</th>
                <th style={th}>Risk Flags</th>
                <th style={{ ...th, textAlign: 'right' }}>Total Qty</th>
                <th style={th}>Nearest Expiry</th>
                <th style={th}>Subinventory</th>
                <th style={th}>Min Stock</th>
                <th style={th}>Lead Time</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r, i) => (
                <tr key={i} style={{ background: i % 2 === 0 ? 'transparent' : '#162032' }}>
                  <td style={td}>
                    <span style={{ background: RISK_LEVEL_COLOR[r.level] + '22', color: RISK_LEVEL_COLOR[r.level], borderRadius: 4, padding: '2px 8px', fontSize: 12, fontWeight: 700 }}>
                      {r.level}
                    </span>
                  </td>
                  <td style={td}>{r.item}</td>
                  <td style={{ ...td, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.desc}</td>
                  <td style={td}>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {[...r.flags].map(f => {
                        const meta = RISK_FLAGS.find(rf => rf.key === f);
                        return (
                          <span key={f} style={{ background: (meta?.color || '#64748b') + '22', color: meta?.color || '#64748b', borderRadius: 4, padding: '1px 7px', fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap' }}>
                            {f}
                          </span>
                        );
                      })}
                    </div>
                  </td>
                  <td style={{ ...td, textAlign: 'right', fontWeight: 600 }}>{r.qty.toLocaleString()}</td>
                  <td style={{ ...td, color: r.nearestExp ? expiryColor(daysUntil(r.nearestExp)) : '#64748b', fontWeight: 600 }}>{r.nearestExp ?? '—'}</td>
                  <td style={td}>{r.subinventories}</td>
                  <td style={{ ...td, color: '#64748b' }}>{r.minQty != null ? r.minQty.toLocaleString() : '—'}</td>
                  <td style={{ ...td, color: '#64748b' }}>{r.leadTime != null ? `${r.leadTime}d` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
// ── Inventory FG Safety Stock ────────────────────────────────────────────────
const SS_GREEN_MIN = 2.0;
const SS_GREEN_MAX = 2.5;
const SS_ORA_LOW   = 1.5;
const SS_ORA_HIGH  = 3.0;

function coverageColor(c) {
  if (c === null || c === undefined) return '#64748b';
  if (c >= SS_GREEN_MIN && c <= SS_GREEN_MAX) return '#10b981'; // green
  if (c >= SS_ORA_LOW   && c <  SS_GREEN_MIN) return '#f59e0b'; // orange low
  if (c >  SS_GREEN_MAX && c <= SS_ORA_HIGH)  return '#f59e0b'; // orange high
  return '#8b5cf6'; // purple
}
function coverageStatus(c) {
  if (c === null || c === undefined) return '—';
  if (c >= SS_GREEN_MIN && c <= SS_GREEN_MAX) return '🟢 On target';
  if (c >= SS_ORA_LOW   && c <  SS_GREEN_MIN) return '🟡 Below target';
  if (c >  SS_GREEN_MAX && c <= SS_ORA_HIGH)  return '🟡 Above target';
  return '🟣 Critical';
}

function toISOInv(d) { return d?.replace(/\//g, '-'); }

// WIP planned releases per item, keyed by ISO date of the week's Monday (CW40–CW1 2027)
// Source: PSI high level sheet, TVT Planning review W40 2026 (non-FINAL)
const WIP_RELEASES = {
  "810081":   {"2026-09-28":0,"2026-10-05":0,"2026-10-12":0,"2026-10-19":0,"2026-10-26":842,"2026-11-02":0,"2026-11-09":0,"2026-11-16":0,"2026-11-23":0,"2026-11-30":416,"2026-12-07":0,"2026-12-14":0,"2026-12-21":700,"2026-12-28":0,"2027-01-04":0},
  "810081L":  {"2026-09-28":0,"2026-10-05":0,"2026-10-12":0,"2026-10-19":0,"2026-10-26":1694,"2026-11-02":0,"2026-11-09":0,"2026-11-16":0,"2026-11-23":558,"2026-11-30":0,"2026-12-07":700,"2026-12-14":0,"2026-12-21":0,"2026-12-28":0,"2027-01-04":0},
  "TVTRL":    {"2026-09-28":0,"2026-10-05":700,"2026-10-12":1410,"2026-10-19":700,"2026-10-26":0,"2026-11-02":0,"2026-11-09":1694,"2026-11-16":0,"2026-11-23":1126,"2026-11-30":842,"2026-12-07":984,"2026-12-14":984,"2026-12-21":700,"2026-12-28":0,"2027-01-04":0},
  "TVTOML":   {"2026-09-28":0,"2026-10-05":710,"2026-10-12":0,"2026-10-19":710,"2026-10-26":0,"2026-11-02":0,"2026-11-09":0,"2026-11-16":0,"2026-11-23":0,"2026-11-30":426,"2026-12-07":0,"2026-12-14":426,"2026-12-21":0,"2026-12-28":0,"2027-01-04":0},
  "810051":   {"2026-09-28":0,"2026-10-05":0,"2026-10-12":0,"2026-10-19":0,"2026-10-26":0,"2026-11-02":0,"2026-11-09":0,"2026-11-16":0,"2026-11-23":0,"2026-11-30":0,"2026-12-07":0,"2026-12-14":0,"2026-12-21":0,"2026-12-28":0,"2027-01-04":0},
  "810061":   {"2026-09-28":0,"2026-10-05":0,"2026-10-12":0,"2026-10-19":0,"2026-10-26":0,"2026-11-02":0,"2026-11-09":0,"2026-11-16":0,"2026-11-23":0,"2026-11-30":0,"2026-12-07":0,"2026-12-14":0,"2026-12-21":0,"2026-12-28":0,"2027-01-04":0},
  "810041A":  {"2026-09-28":0,"2026-10-05":0,"2026-10-12":0,"2026-10-19":0,"2026-10-26":0,"2026-11-02":0,"2026-11-09":0,"2026-11-16":0,"2026-11-23":0,"2026-11-30":0,"2026-12-07":0,"2026-12-14":0,"2026-12-21":0,"2026-12-28":0,"2027-01-04":0},
  "810041B":  {"2026-09-28":0,"2026-10-05":0,"2026-10-12":0,"2026-10-19":0,"2026-10-26":0,"2026-11-02":0,"2026-11-09":0,"2026-11-16":0,"2026-11-23":0,"2026-11-30":0,"2026-12-07":0,"2026-12-14":0,"2026-12-21":0,"2026-12-28":0,"2027-01-04":0},
  "830041B":  {"2026-09-28":0,"2026-10-05":0,"2026-10-12":0,"2026-10-19":0,"2026-10-26":0,"2026-11-02":0,"2026-11-09":0,"2026-11-16":0,"2026-11-23":0,"2026-11-30":0,"2026-12-07":0,"2026-12-14":0,"2026-12-21":0,"2026-12-28":0,"2027-01-04":0},
  "810041BL": {"2026-09-28":0,"2026-10-05":0,"2026-10-12":0,"2026-10-19":0,"2026-10-26":723,"2026-11-02":0,"2026-11-09":0,"2026-11-16":0,"2026-11-23":0,"2026-11-30":0,"2026-12-07":0,"2026-12-14":0,"2026-12-21":0,"2026-12-28":0,"2027-01-04":0},
  "830041BL": {"2026-09-28":0,"2026-10-05":0,"2026-10-12":0,"2026-10-19":0,"2026-10-26":0,"2026-11-02":0,"2026-11-09":0,"2026-11-16":0,"2026-11-23":0,"2026-11-30":0,"2026-12-07":0,"2026-12-14":0,"2026-12-21":0,"2026-12-28":0,"2027-01-04":0},
  "830041":   {"2026-09-28":0,"2026-10-05":0,"2026-10-12":0,"2026-10-19":0,"2026-10-26":0,"2026-11-02":0,"2026-11-09":0,"2026-11-16":0,"2026-11-23":0,"2026-11-30":0,"2026-12-07":0,"2026-12-14":0,"2026-12-21":0,"2026-12-28":0,"2027-01-04":0},
};

function addMonths(date, n) {
  const d = new Date(date);
  d.setMonth(d.getMonth() + n);
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d;
}

function thisOrNextMonday(from) {
  const d = new Date(from);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay(); // 0=Sun,1=Mon,...
  // Always return the Monday of the current week (go back to Monday, never forward)
  const diff = day === 0 ? -6 : 1 - day; // Sunday → back 6; others → back to Monday
  d.setDate(d.getDate() + diff);
  return d;
}

function isoWeek(d) {
  // Use UTC to avoid DST errors (local midnight - local midnight can differ by 1h across DST boundary)
  const utc = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const jan4 = Date.UTC(d.getFullYear(), 0, 4);
  const jan4Day = new Date(jan4).getUTCDay();
  const w1Start = jan4 - ((jan4Day + 6) % 7) * 86400000;
  let wk = Math.floor((utc - w1Start) / (7 * 86400000)) + 1;
  if (wk < 1) {
    const prevJan4 = Date.UTC(d.getFullYear() - 1, 0, 4);
    const prevJan4Day = new Date(prevJan4).getUTCDay();
    const prevW1Start = prevJan4 - ((prevJan4Day + 6) % 7) * 86400000;
    wk = Math.floor((utc - prevW1Start) / (7 * 86400000)) + 1;
  }
  return wk;
}

function weekLabel(d) {
  const wk = isoWeek(d);
  const mon = d.toLocaleString('en-US', { month: 'short' });
  const day = d.getDate();
  return `CW${wk}\n${mon} ${day}`;
}

function isoDate(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

// Stateful FEFO projection: lots are filtered at projection start (≥195 days
// shelf life) and re-filtered each week, then weeklyDemand is consumed
// earliest-expiry-first. Planned WIP (and optional manual WIP from the PSI
// Simulator) is added as a non-expiring lot in the week it arrives.
function runProjection({ items, kpiRows, fgLots, projWeeks, wip, manualWip = {}, avgOverride = {} }) {
  const projStart = projWeeks[0];
  const minExpiryAtStart = new Date(projStart.getTime() + 195 * 24 * 60 * 60 * 1000);

  return items.map(item => {
    const avgDemand    = avgOverride[item] ?? (kpiRows.find(r => r.item === item)?.avgDemand || 0);
    const weeklyDemand = avgDemand * 12 / 52;
    const itemWIP      = wip[item] || {};
    const itemManual   = manualWip[item] || {};

    let runningLots = fgLots
      .filter(l => l.item === item && (l.expiry === null || l.expiry > minExpiryAtStart))
      .map(l => ({ qty: l.qty, expiry: l.expiry }));

    const weeks = projWeeks.map((weekStart) => {
      const weekDateStr = isoDate(weekStart);

      const weekThreshold = new Date(weekStart.getTime() + 195 * 24 * 60 * 60 * 1000);
      runningLots = runningLots.filter(l => l.expiry === null || l.expiry > weekThreshold);

      const wipThisWeek    = itemWIP[weekDateStr] || 0;
      const manualThisWeek = itemManual[weekDateStr] || 0;
      // Positive manual qty = extra WIP arriving; negative = units removed (scrap, extra pull…)
      const arriving = wipThisWeek + Math.max(0, manualThisWeek);
      const removed  = Math.max(0, -manualThisWeek);
      if (arriving > 0) runningLots.push({ qty: arriving, expiry: null });

      runningLots.sort((a, b) => {
        if (a.expiry === null && b.expiry === null) return 0;
        if (a.expiry === null) return 1;
        if (b.expiry === null) return -1;
        return a.expiry - b.expiry;
      });

      let toConsume = weeklyDemand + removed;
      for (const lot of runningLots) {
        if (toConsume <= 0) break;
        const consumed = Math.min(lot.qty, toConsume);
        lot.qty -= consumed;
        toConsume -= consumed;
      }
      runningLots = runningLots.filter(l => l.qty > 0);

      const qualifyingStock = runningLots.reduce((s, l) => s + l.qty, 0);
      const coverage = avgDemand > 0 ? +(qualifyingStock / avgDemand).toFixed(2) : null;
      return { netStock: +qualifyingStock.toFixed(0), coverage, wipThisWeek, manualThisWeek, weekDateStr };
    });
    return { item, avgDemand, weeklyDemand: +weeklyDemand.toFixed(1), weeks };
  });
}

const LS_PSI_SIM = 'caldera_psi_sim_manual_wip';
function loadManualWip() {
  try { return JSON.parse(localStorage.getItem(LS_PSI_SIM) || '{}') || {}; } catch { return {}; }
}
function saveManualWip(v) {
  try { localStorage.setItem(LS_PSI_SIM, JSON.stringify(v)); } catch { /* storage unavailable */ }
}

const LS_PSI_SIM_AVG = 'caldera_psi_sim_avg_override';
function loadAvgOverride() {
  try { return JSON.parse(localStorage.getItem(LS_PSI_SIM_AVG) || '{}') || {}; } catch { return {}; }
}
function saveAvgOverride(v) {
  try { localStorage.setItem(LS_PSI_SIM_AVG, JSON.stringify(v)); } catch { /* storage unavailable */ }
}

// Editable Avg/m cell: keeps a local draft while typing so the field can be
// emptied and retyped; commits every valid (≥ 0) number immediately.
function AvgInput({ item, original, value, onCommit }) {
  const [draft, setDraft] = useState(null);
  const overridden = value !== undefined;
  const shown = draft ?? String(overridden ? value : original);
  return (
    <input
      type="number"
      min="0"
      step="any"
      aria-label={`Avg monthly demand for ${item}`}
      title={overridden ? `Original: ${original.toLocaleString()} /month` : 'Type a new monthly demand to simulate'}
      value={shown}
      onChange={e => {
        const v = e.target.value;
        setDraft(v);
        const n = Number(v);
        if (v !== '' && Number.isFinite(n) && n >= 0) onCommit(item, n);
      }}
      onBlur={() => setDraft(null)}
      style={{
        width: 72, padding: '3px 5px', fontSize: 12, fontWeight: 600, textAlign: 'right',
        background: overridden ? '#3b0764' : '#0f172a',
        color: overridden ? '#e9d5ff' : '#e2e8f0',
        border: `1px solid ${overridden ? '#c084fc' : '#334155'}`, borderRadius: 4,
      }}
    />
  );
}

function InventoryFGSS({ data, salesData, psiData }) {
  // Use uploaded PSI data when available, fall back to hardcoded releases
  const WIP = psiData || WIP_RELEASES;
  // ── State ────────────────────────────────────────────────────────────────
  const [ssMonths, setSsMonths] = useState(new Set());
  const shelfLifeMonths = 6;

  // ── Available demand months from sales data ───────────────────────────────
  const availableMonths = useMemo(() => {
    const ms = new Set();
    (salesData || []).forEach(r => {
      const raw = r['Shipped Date'] || r['Scheduled Shipment Date'];
      const m = monthLabel(toISOInv(raw));
      if (m && m !== 'Unknown') ms.add(m);
    });
    return sortedMonths([...ms]);
  }, [salesData]);

  // Default: all months from Jan 2026 onward (user can override manually)
  const defaultDemandMonths = useMemo(() =>
    availableMonths.filter(m => {
      const yr = parseInt(m.split(' ')[1] || '0');
      const mo = m.split(' ')[0];
      if (yr > 2026) return true;
      if (yr === 2026) return true; // all 2026 months
      return false;
    }).filter(m => {
      // exclude current partial month
      const cur = new Date().toLocaleString('en-US', { month: 'short', year: 'numeric' });
      return m !== cur;
    }),
    [availableMonths]);

  const effectiveMonths = ssMonths.size > 0 ? [...ssMonths] : defaultDemandMonths;
  const numMonths = effectiveMonths.length;

  // ── Lot-level FG inventory at selected locations (Active only) ────────────
  const fgLots = useMemo(() =>
    (data || []).filter(r =>
      isFG(r['Item']) &&
      (r['Subinventory'] === 'DCNTL' || r['Subinventory'] === 'EQABE') &&
      r['Material Status'] === 'Active'
    ).map(r => ({
      item:   r['Item'],
      qty:    Number(r['Quantity']) || 0,
      expiry: r['Expiration Date'] ? (() => { const [y,m,d] = r['Expiration Date'].split('-'); return new Date(+y, +m-1, +d); })() : null,
    })),
    [data]);

  // Current total stock per FG item (no shelf-life filter — today's snapshot)
  const currentStock = useMemo(() => {
    const map = {};
    fgLots.forEach(l => { map[l.item] = (map[l.item] || 0) + l.qty; });
    return map;
  }, [fgLots]);

  // Item descriptions
  const itemDesc = useMemo(() => {
    const map = {};
    (data || []).forEach(r => { if (r['Item'] && r['Item Description'] && !map[r['Item']]) map[r['Item']] = r['Item Description']; });
    (salesData || []).forEach(r => { if (r['Item'] && r['Description'] && !map[r['Item']]) map[r['Item']] = r['Description']; });
    // A _P3 code with no description yet borrows its base code's, e.g. "GYNECARE TVT EXACT (P3)"
    Object.keys(WIP || {}).forEach(item => {
      if (!map[item] && item.endsWith(FG_SUFFIX) && map[fgBase(item)]) map[item] = `${map[fgBase(item)]} (P3)`;
    });
    return map;
  }, [data, salesData, WIP]);

  // ── Monthly shipments per FG item (within effective demand months) ─────────
  const fgShipments = useMemo(() => {
    const map = {};
    const monthSet = new Set(effectiveMonths);
    (salesData || []).forEach(r => {
      if (!isFG(r['Item'])) return;
      if (!r['Shipped Date'] || r['Shipped Quantity'] == null) return;
      const m = monthLabel(toISOInv(r['Shipped Date']));
      if (!monthSet.has(m)) return;
      if (!map[r['Item']]) map[r['Item']] = { total: 0, byMonth: {} };
      const qty = Number(r['Shipped Quantity']) || 0;
      map[r['Item']].total += qty;
      map[r['Item']].byMonth[m] = (map[r['Item']].byMonth[m] || 0) + qty;
    });
    return map;
  }, [salesData, effectiveMonths]);

  // ── All FG items ──────────────────────────────────────────────────────────
  const FG_ORDER = ['TVTRL','TVTOML','810081','810081L','810041A','810041B','810041BL','830041BL','830041','810051','810061'];
  const allFGItems = useMemo(() => {
    // Codes with stock, shipments, or a row in the PSI plan (new _P3 codes may
    // only have planned WIP at first)
    const s = new Set([...Object.keys(currentStock), ...Object.keys(fgShipments), ...Object.keys(WIP || {})]);
    const items = [...s].filter(i => isFG(i));
    // Each _P3 code is listed right after its base code (TVTRL, TVTRL_P3, TVTOML, …)
    const rank = i => {
      const idx = FG_ORDER.indexOf(fgBase(i));
      return (idx === -1 ? FG_ORDER.length : idx) * 2 + (i.endsWith(FG_SUFFIX) ? 1 : 0);
    };
    return items.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  }, [currentStock, fgShipments, WIP]);

  // ── Current-state KPI rows ────────────────────────────────────────────────
  const kpiRows = useMemo(() => allFGItems.map(item => {
    const stock     = currentStock[item] || 0;
    const total     = fgShipments[item]?.total || 0;
    const avgDemand = numMonths > 0 ? total / numMonths : 0;
    const ssTarget  = +(avgDemand * SS_GREEN_MAX).toFixed(0);
    const coverage  = avgDemand > 0 ? +(stock / avgDemand).toFixed(2) : null;
    return { item, desc: itemDesc[item] || '', stock, avgDemand: +avgDemand.toFixed(1), ssTarget, coverage, byMonth: fgShipments[item]?.byMonth || {} };
  }), [allFGItems, currentStock, fgShipments, numMonths, itemDesc]);

  // ── 26-week forward projection (~6 months, week by week) ─────────────────
  const projWeeks = useMemo(() => {
    const start = thisOrNextMonday(new Date());
    return Array.from({ length: 26 }, (_, n) => {
      const d = new Date(start);
      d.setDate(d.getDate() + n * 7);
      return d;
    });
  }, []);

  const projWeekLabels = useMemo(() => projWeeks.map(weekLabel), [projWeeks]);

  // Weekly demand = avgMonthlyDemand × 12 / 52 — see runProjection() for FEFO logic
  const projectionRows = useMemo(
    () => runProjection({ items: allFGItems, kpiRows, fgLots, projWeeks, wip: WIP }),
    [allFGItems, kpiRows, fgLots, projWeeks, WIP]);

  // ── PSI Simulator: manual WIP quantities per item × week (persisted locally) ──
  const [manualWip, setManualWip] = useState(loadManualWip);
  const updateManualWip = (item, dateStr, raw) => {
    setManualWip(prev => {
      const next = { ...prev, [item]: { ...(prev[item] || {}) } };
      const qty = Number(raw);
      if (raw === '' || !Number.isFinite(qty) || qty === 0) delete next[item][dateStr];
      else next[item][dateStr] = qty;
      if (Object.keys(next[item]).length === 0) delete next[item];
      saveManualWip(next);
      return next;
    });
  };
  // Avg/m overrides per item (simulated monthly demand)
  const [avgOverride, setAvgOverride] = useState(loadAvgOverride);
  const updateAvgOverride = (item, n) => {
    const original = kpiRows.find(r => r.item === item)?.avgDemand || 0;
    setAvgOverride(prev => {
      const next = { ...prev };
      if (n === original) delete next[item]; else next[item] = n;
      saveAvgOverride(next);
      return next;
    });
  };
  const resetAvgOverride = item => updateAvgOverride(item, kpiRows.find(r => r.item === item)?.avgDemand || 0);

  const clearManualWip = () => {
    const nWip = Object.values(manualWip).reduce((c, byWeek) => c + Object.keys(byWeek).length, 0);
    const nAvg = Object.keys(avgOverride).length;
    if (nWip + nAvg === 0) return;
    const parts = [];
    if (nWip) parts.push(`${nWip} quantity adjustment${nWip !== 1 ? 's' : ''}`);
    if (nAvg) parts.push(`${nAvg} Avg/m change${nAvg !== 1 ? 's' : ''} (restored to original)`);
    if (!window.confirm(`Reset the simulation? This removes ${parts.join(' and ')}.`)) return;
    setManualWip({});
    saveManualWip({});
    setAvgOverride({});
    saveAvgOverride({});
  };
  const manualEntries = Object.values(manualWip).flatMap(byWeek => Object.values(byWeek));
  const manualAdded   = manualEntries.filter(q => q > 0).reduce((a, b) => a + b, 0);
  const manualRemoved = manualEntries.filter(q => q < 0).reduce((a, b) => a - b, 0);
  const avgChangeCount = Object.keys(avgOverride).length;
  const manualWipTotal = manualEntries.length + avgChangeCount;

  const simRows = useMemo(
    () => runProjection({ items: allFGItems, kpiRows, fgLots, projWeeks, wip: WIP, manualWip, avgOverride }),
    [allFGItems, kpiRows, fgLots, projWeeks, WIP, manualWip, avgOverride]);

  // ── PSI Simulator: summary of changes ──────────────────────────────────────
  const simChanges = useMemo(() => {
    const weekIdx = Object.fromEntries(projWeeks.map((d, n) => [isoDate(d), n]));
    const rows = [];
    Object.entries(manualWip).forEach(([item, byWeek]) => {
      Object.entries(byWeek).forEach(([dateStr, qty]) => {
        const n = weekIdx[dateStr];
        const inHorizon = n !== undefined;
        const base = inHorizon ? projectionRows.find(r => r.item === item)?.weeks[n] : null;
        const sim  = inHorizon ? simRows.find(r => r.item === item)?.weeks[n] : null;
        const [y, m, d] = dateStr.split('-').map(Number);
        rows.push({
          item, dateStr, qty, inHorizon,
          weekLabel: weekLabel(new Date(y, m - 1, d)).replace('\n', ' · '),
          baseStock: base?.netStock ?? null, simStock: sim?.netStock ?? null,
          baseCov: base?.coverage ?? null,   simCov: sim?.coverage ?? null,
        });
      });
    });
    const order = item => { const i = allFGItems.indexOf(item); return i === -1 ? 999 : i; };
    return rows.sort((a, b) => order(a.item) - order(b.item) || a.dateStr.localeCompare(b.dateStr));
  }, [manualWip, projWeeks, projectionRows, simRows, allFGItems]);

  const simImpactByItem = useMemo(() => {
    const last = projWeeks.length - 1;
    return allFGItems.filter(item => manualWip[item] || avgOverride[item] !== undefined).map(item => {
      const qtys = Object.values(manualWip[item] || {});
      const base = projectionRows.find(r => r.item === item);
      const sim  = simRows.find(r => r.item === item);
      const below   = row => row.weeks.filter(w => w.coverage !== null && w.coverage < SS_ORA_LOW).length;
      const outWeeks = row => row.weeks.filter(w => w.netStock <= 0).length;
      const firstOut = row => { const n = row.weeks.findIndex(w => w.netStock <= 0); return n === -1 ? null : projWeekLabels[n].split('\n')[0]; };
      return {
        item,
        baseAvg: base.avgDemand, simAvg: sim.avgDemand, avgChanged: avgOverride[item] !== undefined,
        added:   qtys.filter(q => q > 0).reduce((a, b) => a + b, 0),
        removed: qtys.filter(q => q < 0).reduce((a, b) => a - b, 0),
        baseEnd: base.weeks[last].netStock, simEnd: sim.weeks[last].netStock,
        baseBelow: below(base), simBelow: below(sim),
        baseOut: outWeeks(base), simOut: outWeeks(sim),
        baseFirstOut: firstOut(base), simFirstOut: firstOut(sim),
      };
    });
  }, [manualWip, avgOverride, allFGItems, projWeeks, projWeekLabels, projectionRows, simRows]);

  const simDemandChanges = useMemo(() =>
    allFGItems.filter(item => avgOverride[item] !== undefined).map(item => {
      const original = kpiRows.find(r => r.item === item)?.avgDemand || 0;
      const sim = avgOverride[item];
      return {
        item, original, sim,
        originalWk: +(original * 12 / 52).toFixed(1), simWk: +(sim * 12 / 52).toFixed(1),
        pct: original > 0 ? +(((sim - original) / original) * 100).toFixed(1) : null,
      };
    }), [allFGItems, avgOverride, kpiRows]);

  // ── Summary counts ────────────────────────────────────────────────────────
  const critical  = kpiRows.filter(r => r.coverage !== null && (r.coverage < SS_ORA_LOW || r.coverage > SS_ORA_HIGH)).length;
  const belowTgt  = kpiRows.filter(r => r.coverage !== null && r.coverage >= SS_ORA_LOW && r.coverage < SS_GREEN_MIN).length;
  const onTarget  = kpiRows.filter(r => r.coverage !== null && r.coverage >= SS_GREEN_MIN && r.coverage <= SS_GREEN_MAX).length;
  const excess    = kpiRows.filter(r => r.coverage !== null && r.coverage > SS_GREEN_MAX && r.coverage <= SS_ORA_HIGH).length;
  const noData    = kpiRows.filter(r => r.coverage === null).length;
  const chartRows = kpiRows.filter(r => r.avgDemand > 0).sort((a, b) => (a.coverage ?? 999) - (b.coverage ?? 999));

  // ── Monthly demand chart data ─────────────────────────────────────────────
  const demandChartData = useMemo(() => effectiveMonths.map(m => {
    const row = { month: m };
    allFGItems.forEach(item => { row[item] = fgShipments[item]?.byMonth[m] || 0; });
    return row;
  }), [effectiveMonths, allFGItems, fgShipments]);

  const th2 = { padding: '8px 12px', textAlign: 'left', color: '#94a3b8', fontWeight: 600, borderBottom: '1px solid #334155', fontSize: 12 };
  const td2 = { padding: '7px 12px', color: '#e2e8f0', borderBottom: '1px solid #1e293b', fontSize: 13 };
  const clearBtn = { background: '#334155', color: '#94a3b8', border: 'none', borderRadius: 6, padding: '5px 12px', cursor: 'pointer', fontSize: 12 };

  return (
    <div id="inv-fgss">
      <SectionHeader title="FG Coverage" icon="📊" />

      {/* Info band */}
      <div style={{ background: '#0f172a', borderRadius: 8, padding: '10px 16px', marginBottom: 16, fontSize: 12, color: '#64748b', display: 'flex', gap: 24, flexWrap: 'wrap' }}>
        <span>Green: <strong style={{ color: '#10b981' }}>2–2.5 months</strong></span>
        <span>Orange: <strong style={{ color: '#f59e0b' }}>1.5–2 or 2.5–3 months</strong></span>
        <span>Purple: <strong style={{ color: '#8b5cf6' }}>&lt; 1.5 or &gt; 3 months</strong></span>
        <span>Material Status: <strong style={{ color: '#f1f5f9' }}>Active only</strong></span>
        <span>Projection: <strong style={{ color: '#f1f5f9' }}>26 weeks · DCNTL + EQABE stock + WIP releases (W40 plan, CW40–CW1 2027) · ≥{shelfLifeMonths}m shelf life · cumulative demand deducted</strong></span>
      </div>

      {/* Summary pills */}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <Pill label="Critical (< 1.5m or > 3m)" value={critical}  color="#8b5cf6" />
        <Pill label="Low 1.5–2 m"             value={belowTgt}  color="#f59e0b" />
        <Pill label="On target 2–2.5 m"       value={onTarget}  color="#10b981" />
        <Pill label="High 2.5–3 m"            value={excess}    color="#f59e0b" />
        {noData > 0 && <Pill label="No demand data" value={noData} color="#475569" />}
      </div>

      {/* ── Controls ────────────────────────────────────────────────────── */}
      <div style={{ background: '#1e293b', borderRadius: 10, padding: '14px 18px', marginBottom: 20, display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>

        {/* Demand month selector */}
        <div style={{ flex: 1, minWidth: 260 }}>
          <div style={{ color: '#94a3b8', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
            Avg Monthly Demand — months used for calculation
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <MultiSelect
              options={availableMonths}
              selected={ssMonths}
              onChange={setSsMonths}
              label=""
              allLabel="Default (Jan 2026 → present)"
              minWidth={240}
            />
            {ssMonths.size > 0 && (
              <button onClick={() => setSsMonths(new Set())} style={clearBtn}>Reset to default</button>
            )}
          </div>
          <div style={{ color: '#64748b', fontSize: 11, marginTop: 6 }}>
            {numMonths} month{numMonths !== 1 ? 's' : ''}: {effectiveMonths.join(' · ')}
          </div>
        </div>
      </div>

      {/* ── Coverage bar chart ─────────────────────────────────────────── */}
      <div style={{ background: '#1e293b', borderRadius: 12, padding: 20, marginBottom: 16 }}>
        <div style={{ color: '#94a3b8', fontSize: 12, marginBottom: 4 }}>
          Current coverage = DCNTL + EQABE Active stock ÷ avg monthly demand
        </div>
        <ResponsiveContainer width="100%" height={Math.max(280, chartRows.length * 40)}>
          <BarChart layout="vertical" data={chartRows} margin={{ top: 16, right: 90, bottom: 4, left: 84 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#334155" horizontal={false} />
            <XAxis type="number" domain={[0, 'auto']} tick={{ fill: '#94a3b8', fontSize: 11 }} unit="m" />
            <YAxis type="category" dataKey="item" tick={{ fill: '#e2e8f0', fontSize: 12 }} width={80} />
            <Tooltip
              content={({ payload, label }) => payload?.length ? (
                <div style={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, padding: '8px 12px', fontSize: 12 }}>
                  <div style={{ color: '#f1f5f9', fontWeight: 700, marginBottom: 4 }}>{label}</div>
                  <div style={{ color: '#94a3b8' }}>{payload[0]?.payload?.desc}</div>
                  <div style={{ marginTop: 6, color: coverageColor(payload[0]?.payload?.coverage), fontWeight: 700 }}>
                    {payload[0]?.payload?.coverage !== null ? `${payload[0].payload.coverage}m coverage` : 'No demand'}
                  </div>
                  <div style={{ color: '#94a3b8', marginTop: 2 }}>Stock: {payload[0]?.payload?.stock?.toLocaleString()}</div>
                  <div style={{ color: '#94a3b8' }}>Avg demand: {payload[0]?.payload?.avgDemand?.toLocaleString()}/month</div>
                  <div style={{ color: '#94a3b8' }}>SS target (×2.5): {payload[0]?.payload?.ssTarget?.toLocaleString()}</div>
                </div>
              ) : null}
            />
            <ReferenceLine x={SS_ORA_LOW}   stroke="#8b5cf6" strokeDasharray="5 4" label={{ value: '1.5m', fill: '#8b5cf6', fontSize: 10, position: 'insideTopRight' }} />
            <ReferenceLine x={SS_GREEN_MIN} stroke="#f59e0b" strokeDasharray="5 4" label={{ value: '2.0m', fill: '#f59e0b', fontSize: 10, position: 'insideTopRight' }} />
            <ReferenceLine x={SS_GREEN_MAX} stroke="#10b981" strokeDasharray="5 4" label={{ value: '2.5m', fill: '#10b981', fontSize: 10, position: 'insideTopRight' }} />
            <ReferenceLine x={SS_ORA_HIGH}  stroke="#8b5cf6" strokeDasharray="5 4" label={{ value: '3.0m', fill: '#8b5cf6', fontSize: 10, position: 'insideTopRight' }} />
            <Bar dataKey="coverage" radius={[0,3,3,0]}>
              <LabelList dataKey="coverage" position="right" formatter={v => v !== null ? `${v}m` : '—'} style={{ fill: '#94a3b8', fontSize: 11 }} />
              {chartRows.map((row, i) => <Cell key={i} fill={coverageColor(row.coverage)} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* ── Monthly demand chart ───────────────────────────────────────── */}
      <div style={{ background: '#1e293b', borderRadius: 12, padding: 20, marginBottom: 16 }}>
        <div style={{ color: '#94a3b8', fontSize: 12, marginBottom: 4 }}>Monthly shipments by FG item — demand period selected</div>
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={demandChartData} margin={{ top: 4, right: 20, bottom: 4, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
            <XAxis dataKey="month" tick={{ fill: '#94a3b8', fontSize: 11 }} />
            <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
            <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8 }} labelStyle={{ color: '#e2e8f0', fontWeight: 600 }} formatter={v => [v.toLocaleString(), '']} />
            {allFGItems.map((item, idx) => {
              const colors = ['#3b82f6','#10b981','#f59e0b','#8b5cf6','#ef4444','#06b6d4','#ec4899','#84cc16','#f97316','#14b8a6','#a78bfa'];
              return <Bar key={item} dataKey={item} stackId="a" fill={colors[idx % colors.length]} name={item} />;
            })}
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* ── Current snapshot table ─────────────────────────────────────── */}
      <div style={{ color: '#94a3b8', fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
        Current snapshot — DCNTL + EQABE Active stock
      </div>
      <div style={{ overflowX: 'auto', marginBottom: 32 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#1e293b' }}>
              {['Item','Description','Current Stock','Avg Monthly Demand','SS Target (×2.5)','Coverage','Status'].map(h => (
                <th key={h} style={th2}>{h}</th>
              ))}
              {effectiveMonths.map(m => <th key={m} style={{ ...th2, whiteSpace: 'nowrap' }}>{m}</th>)}
            </tr>
          </thead>
          <tbody>
            {kpiRows.map((r, i) => (
              <tr key={i} style={{ background: i % 2 === 0 ? '#0f172a' : '#1e293b' }}>
                <td style={{ ...td2, fontWeight: 700 }}>{r.item}</td>
                <td style={{ ...td2, color: '#94a3b8' }}>{r.desc}</td>
                <td style={{ ...td2, fontWeight: 700, color: '#f1f5f9' }}>{r.stock.toLocaleString()}</td>
                <td style={td2}>{r.avgDemand.toLocaleString()}</td>
                <td style={td2}>{r.ssTarget.toLocaleString()}</td>
                <td style={{ ...td2, fontWeight: 700, color: coverageColor(r.coverage), fontSize: 14 }}>
                  {r.coverage !== null ? `${r.coverage}m` : '—'}
                </td>
                <td style={{ ...td2, fontWeight: 600, color: coverageColor(r.coverage) }}>{coverageStatus(r.coverage)}</td>
                {effectiveMonths.map(m => (
                  <td key={m} style={{ ...td2, textAlign: 'right', color: r.byMonth[m] ? '#e2e8f0' : '#475569' }}>
                    {(r.byMonth[m] || 0).toLocaleString()}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ── 26-week forward projection table ─────────────────────────── */}
      <div style={{ color: '#94a3b8', fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
        26-week coverage projection (calendar week by calendar week)
      </div>
      <div style={{ color: '#64748b', fontSize: 11, marginBottom: 10 }}>
        Per week: FEFO consumption (earliest expiry first) · remaining stock with ≥{shelfLifeMonths}m shelf life shown · <span style={{ color: '#34d399' }}>green = WIP arriving that week</span>
      </div>
      <div style={{ overflowX: 'auto', marginBottom: 32 }}>
        <table style={{ borderCollapse: 'collapse', minWidth: 'max-content' }}>
          <thead>
            <tr style={{ background: '#1e293b' }}>
              <th style={{ ...th2, position: 'sticky', left: 0, background: '#1e293b', zIndex: 2 }}>Item</th>
              <th style={{ ...th2, position: 'sticky', left: 80, background: '#1e293b', zIndex: 2, minWidth: 160 }}>Description</th>
              <th style={{ ...th2, whiteSpace: 'nowrap' }}>Avg/m</th>
              <th style={{ ...th2, whiteSpace: 'nowrap' }}>Avg/wk</th>
              {projWeekLabels.map((lbl, n) => (
                <th key={n} style={{ ...th2, whiteSpace: 'pre', textAlign: 'center', minWidth: 72, lineHeight: 1.3 }}>{lbl}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {projectionRows.map((r, i) => (
              <tr key={i} style={{ background: i % 2 === 0 ? '#0f172a' : '#1e293b' }}>
                <td style={{ ...td2, fontWeight: 700, position: 'sticky', left: 0, background: i % 2 === 0 ? '#0f172a' : '#1e293b', zIndex: 1 }}>{r.item}</td>
                <td style={{ ...td2, color: '#94a3b8', position: 'sticky', left: 80, background: i % 2 === 0 ? '#0f172a' : '#1e293b', zIndex: 1, minWidth: 160 }}>{itemDesc[r.item] || ''}</td>
                <td style={{ ...td2, whiteSpace: 'nowrap' }}>{r.avgDemand.toLocaleString()}</td>
                <td style={{ ...td2, whiteSpace: 'nowrap' }}>{r.weeklyDemand.toLocaleString()}</td>
                {r.weeks.map((w, n) => (
                  <td key={n} style={{ ...td2, textAlign: 'center', padding: '4px 6px' }}>
                    <div style={{
                      background: w.coverage !== null ? coverageColor(w.coverage) + '22' : 'transparent',
                      borderRadius: 5, padding: '3px 6px',
                      border: `1px solid ${w.coverage !== null ? coverageColor(w.coverage) + '55' : '#334155'}`,
                      minWidth: 60,
                    }}>
                      <div style={{ color: coverageColor(w.coverage), fontWeight: 700, fontSize: 12 }}>
                        {w.coverage !== null ? `${w.coverage}m` : '—'}
                      </div>
                      <div style={{ color: '#64748b', fontSize: 10 }}>
                        {w.netStock.toLocaleString()} u
                      </div>
                      {w.wipThisWeek > 0 && (
                        <div style={{ color: '#34d399', fontSize: 10, fontWeight: 600 }}>
                          +{w.wipThisWeek.toLocaleString()} WIP
                        </div>
                      )}
                    </div>
                  </td>
                ))}
              </tr>
            ))}
            {/* Total row */}
            {(() => {
              const weekTotals = projWeeks.map((_, n) =>
                projectionRows.reduce((sum, r) => sum + (r.weeks[n]?.netStock || 0), 0)
              );
              return (
                <tr style={{ background: '#1e3a5f', borderTop: '2px solid #3b82f6' }}>
                  <td style={{ ...td2, fontWeight: 700, color: '#93c5fd', position: 'sticky', left: 0, background: '#1e3a5f', zIndex: 1 }}>TOTAL</td>
                  <td style={{ ...td2, position: 'sticky', left: 80, background: '#1e3a5f', zIndex: 1 }} />
                  <td style={{ ...td2 }} />
                  <td style={{ ...td2 }} />
                  {weekTotals.map((total, n) => (
                    <td key={n} style={{ ...td2, textAlign: 'center', padding: '4px 6px' }}>
                      <div style={{ fontWeight: 700, fontSize: 12, color: '#93c5fd' }}>
                        {total.toLocaleString()} u
                      </div>
                    </td>
                  ))}
                </tr>
              );
            })()}
          </tbody>
        </table>
      </div>

      {/* ── PSI Simulator: duplicate of the 26-week projection with manual WIP inputs ── */}
      <div id="inv-psi-sim" style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 4, flexWrap: 'wrap' }}>
        <div style={{ color: '#f1f5f9', fontSize: 15, fontWeight: 700 }}>🧮 PSI Simulator</div>
        <div style={{ color: '#64748b', fontSize: 12 }}>
          {manualWipTotal > 0
            ? <>Manual adjustments: <strong style={{ color: '#38bdf8' }}>+{manualAdded.toLocaleString()} u added</strong>
                {' · '}<strong style={{ color: '#f87171' }}>−{manualRemoved.toLocaleString()} u removed</strong>
                {' · '}<strong style={{ color: '#c084fc' }}>{avgChangeCount} Avg/m change{avgChangeCount !== 1 ? 's' : ''}</strong></>
            : 'No manual adjustments entered'}
        </div>
        <div style={{ flex: 1 }} />
        <button
          onClick={clearManualWip}
          disabled={manualWipTotal === 0}
          title={manualWipTotal === 0 ? 'Nothing to clear' : 'Remove all manual quantities and restore the original Avg/m'}
          style={{
            background: manualWipTotal > 0 ? '#7f1d1d' : '#1e293b',
            color: manualWipTotal > 0 ? '#fecaca' : '#475569',
            border: `1px solid ${manualWipTotal > 0 ? '#ef4444' : '#334155'}`,
            borderRadius: 6, padding: '6px 14px', fontSize: 12, fontWeight: 600,
            cursor: manualWipTotal > 0 ? 'pointer' : 'not-allowed',
          }}>
          ↺ Clear simulation
        </button>
      </div>
      <div style={{ color: '#64748b', fontSize: 11, marginBottom: 10 }}>
        Same projection as above, plus your manual adjustments per code and per week · type a positive quantity to add WIP or a negative quantity (e.g. -500) to remove units ·
        edit <span style={{ color: '#c084fc' }}>Avg/m</span> to simulate a different demand (Avg/wk = Avg/m × 12 ÷ 52) ·
        <span style={{ color: '#34d399' }}> green = planned WIP</span> ·
        <span style={{ color: '#38bdf8' }}> blue = manual add</span> ·
        <span style={{ color: '#f87171' }}> red = manual remove</span> · Δ = change vs. baseline projection · entries are saved in this browser
      </div>
      <div style={{ overflowX: 'auto', marginBottom: 32 }}>
        <table style={{ borderCollapse: 'collapse', minWidth: 'max-content' }}>
          <thead>
            <tr style={{ background: '#1e293b' }}>
              <th style={{ ...th2, position: 'sticky', left: 0, background: '#1e293b', zIndex: 2 }}>Item</th>
              <th style={{ ...th2, position: 'sticky', left: 80, background: '#1e293b', zIndex: 2, minWidth: 160 }}>Description</th>
              <th style={{ ...th2, whiteSpace: 'nowrap' }}>Avg/m</th>
              <th style={{ ...th2, whiteSpace: 'nowrap' }}>Avg/wk</th>
              {projWeekLabels.map((lbl, n) => (
                <th key={n} style={{ ...th2, whiteSpace: 'pre', textAlign: 'center', minWidth: 80, lineHeight: 1.3 }}>{lbl}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {simRows.map((r, i) => {
              const base = projectionRows[i];
              const rowBg = i % 2 === 0 ? '#0f172a' : '#1e293b';
              return (
                <tr key={r.item} style={{ background: rowBg }}>
                  <td style={{ ...td2, fontWeight: 700, position: 'sticky', left: 0, background: rowBg, zIndex: 1 }}>{r.item}</td>
                  <td style={{ ...td2, color: '#94a3b8', position: 'sticky', left: 80, background: rowBg, zIndex: 1, minWidth: 160 }}>{itemDesc[r.item] || ''}</td>
                  <td style={{ ...td2, whiteSpace: 'nowrap', padding: '4px 8px' }}>
                    <AvgInput item={r.item} original={base?.avgDemand ?? 0} value={avgOverride[r.item]} onCommit={updateAvgOverride} />
                    {avgOverride[r.item] !== undefined && (
                      <div style={{ fontSize: 10, color: '#64748b', marginTop: 2, display: 'flex', gap: 4, alignItems: 'center' }}>
                        <span>was {(base?.avgDemand ?? 0).toLocaleString()}</span>
                        <button onClick={() => resetAvgOverride(r.item)} title="Restore original Avg/m"
                          aria-label={`Restore original Avg/m for ${r.item}`}
                          style={{ background: 'transparent', border: 'none', color: '#c084fc', cursor: 'pointer', fontSize: 11, padding: 0 }}>↺</button>
                      </div>
                    )}
                  </td>
                  <td style={{ ...td2, whiteSpace: 'nowrap', color: avgOverride[r.item] !== undefined ? '#e9d5ff' : td2.color, fontWeight: avgOverride[r.item] !== undefined ? 700 : 400 }}>
                    {r.weeklyDemand.toLocaleString()}
                  </td>
                  {r.weeks.map((w, n) => {
                    const delta = w.netStock - (base?.weeks[n]?.netStock || 0);
                    return (
                      <td key={n} style={{ ...td2, textAlign: 'center', padding: '4px 6px', verticalAlign: 'top' }}>
                        <div style={{
                          background: w.coverage !== null ? coverageColor(w.coverage) + '22' : 'transparent',
                          borderRadius: 5, padding: '3px 6px',
                          border: `1px solid ${w.manualThisWeek > 0 ? '#38bdf8' : w.manualThisWeek < 0 ? '#f87171' : (w.coverage !== null ? coverageColor(w.coverage) + '55' : '#334155')}`,
                          minWidth: 68,
                        }}>
                          <div style={{ color: coverageColor(w.coverage), fontWeight: 700, fontSize: 12 }}>
                            {w.coverage !== null ? `${w.coverage}m` : '—'}
                          </div>
                          <div style={{ color: '#64748b', fontSize: 10 }}>
                            {w.netStock.toLocaleString()} u
                          </div>
                          {w.wipThisWeek > 0 && (
                            <div style={{ color: '#34d399', fontSize: 10, fontWeight: 600 }}>
                              +{w.wipThisWeek.toLocaleString()} WIP
                            </div>
                          )}
                          {delta !== 0 && (
                            <div style={{ color: delta > 0 ? '#38bdf8' : '#f87171', fontSize: 10, fontWeight: 600 }}>
                              Δ {delta > 0 ? '+' : ''}{delta.toLocaleString()}
                            </div>
                          )}
                          <input
                            type="number"
                            step="1"
                            placeholder="± qty"
                            aria-label={`Manual adjustment for ${r.item} week of ${w.weekDateStr}`}
                            value={w.manualThisWeek || ''}
                            onChange={e => updateManualWip(r.item, w.weekDateStr, e.target.value)}
                            style={{
                              width: 60, marginTop: 3, padding: '2px 4px', fontSize: 11, textAlign: 'center',
                              background: w.manualThisWeek > 0 ? '#0c4a6e' : w.manualThisWeek < 0 ? '#450a0a' : '#0f172a',
                              color: w.manualThisWeek < 0 ? '#f87171' : '#38bdf8', fontWeight: 600,
                              border: `1px solid ${w.manualThisWeek > 0 ? '#38bdf8' : w.manualThisWeek < 0 ? '#f87171' : '#334155'}`, borderRadius: 4,
                            }}
                          />
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {(() => {
              const weekTotals = projWeeks.map((_, n) =>
                simRows.reduce((sum, r) => sum + (r.weeks[n]?.netStock || 0), 0));
              const manualTotals = projWeeks.map((_, n) =>
                simRows.reduce((sum, r) => sum + (r.weeks[n]?.manualThisWeek || 0), 0));
              return (
                <tr style={{ background: '#1e3a5f', borderTop: '2px solid #3b82f6' }}>
                  <td style={{ ...td2, fontWeight: 700, color: '#93c5fd', position: 'sticky', left: 0, background: '#1e3a5f', zIndex: 1 }}>TOTAL</td>
                  <td style={{ ...td2, position: 'sticky', left: 80, background: '#1e3a5f', zIndex: 1 }} />
                  <td style={{ ...td2 }} />
                  <td style={{ ...td2 }} />
                  {weekTotals.map((total, n) => (
                    <td key={n} style={{ ...td2, textAlign: 'center', padding: '4px 6px' }}>
                      <div style={{ fontWeight: 700, fontSize: 12, color: '#93c5fd' }}>{total.toLocaleString()} u</div>
                      {manualTotals[n] !== 0 && (
                        <div style={{ fontSize: 10, fontWeight: 600, color: manualTotals[n] > 0 ? '#38bdf8' : '#f87171' }}>
                          {manualTotals[n] > 0 ? '+' : ''}{manualTotals[n].toLocaleString()} manual
                        </div>
                      )}
                    </td>
                  ))}
                </tr>
              );
            })()}
          </tbody>
        </table>
      </div>

      {/* ── PSI Simulator: summary of changes ───────────────────────────── */}
      <div id="inv-psi-summary" style={{ background: '#1e293b', borderRadius: 12, padding: 20, marginBottom: 32 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
          <div style={{ color: '#f1f5f9', fontSize: 14, fontWeight: 700 }}>📝 Simulation summary — changes made</div>
          <div style={{ color: '#64748b', fontSize: 12 }}>
            {simChanges.length} quantity change{simChanges.length !== 1 ? 's' : ''} · {simDemandChanges.length} Avg/m change{simDemandChanges.length !== 1 ? 's' : ''} · {simImpactByItem.length} code{simImpactByItem.length !== 1 ? 's' : ''} impacted
          </div>
        </div>

        {simChanges.length === 0 && simDemandChanges.length === 0 ? (
          <div style={{ color: '#64748b', fontSize: 13, padding: '8px 0' }}>
            No changes yet. Enter a quantity in the simulator above to see it listed here.
          </div>
        ) : (
          <>
            <div style={{ color: '#94a3b8', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Impact by code</div>
            <div style={{ overflowX: 'auto', marginBottom: 20 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#0f172a' }}>
                    {['Item', 'Description', 'Avg/m (original → simulated)', 'Added', 'Removed', 'Net', `Stock at ${projWeekLabels[projWeekLabels.length - 1].split('\n')[0]} (original → simulated)`, 'Weeks < 1.5m coverage (original → simulated)', 'Weeks at stock-out (original → simulated)', 'First stock-out (original → simulated)'].map(h => (
                      <th key={h} style={th2}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {simImpactByItem.map((r, i) => {
                    const net = r.added - r.removed;
                    return (
                      <tr key={r.item} style={{ background: i % 2 === 0 ? '#1e293b' : '#0f172a' }}>
                        <td style={{ ...td2, fontWeight: 700 }}>{r.item}</td>
                        <td style={{ ...td2, color: '#94a3b8' }}>{itemDesc[r.item] || ''}</td>
                        <td style={td2}>
                          {r.avgChanged
                            ? <>{r.baseAvg.toLocaleString()} → <strong style={{ color: '#c084fc' }}>{r.simAvg.toLocaleString()}</strong></>
                            : <span style={{ color: '#475569' }}>{r.baseAvg.toLocaleString()} (unchanged)</span>}
                        </td>
                        <td style={{ ...td2, color: r.added ? '#38bdf8' : '#475569' }}>{r.added ? `+${r.added.toLocaleString()}` : '—'}</td>
                        <td style={{ ...td2, color: r.removed ? '#f87171' : '#475569' }}>{r.removed ? `−${r.removed.toLocaleString()}` : '—'}</td>
                        <td style={{ ...td2, fontWeight: 700, color: net > 0 ? '#38bdf8' : net < 0 ? '#f87171' : '#94a3b8' }}>{net > 0 ? '+' : ''}{net.toLocaleString()}</td>
                        <td style={td2}>{r.baseEnd.toLocaleString()} → <strong style={{ color: '#f1f5f9' }}>{r.simEnd.toLocaleString()}</strong></td>
                        <td style={td2}>{r.baseBelow} → <strong style={{ color: r.simBelow < r.baseBelow ? '#10b981' : r.simBelow > r.baseBelow ? '#f87171' : '#f1f5f9' }}>{r.simBelow}</strong> wks</td>
                        <td style={td2}>{r.baseOut} → <strong style={{ color: r.simOut < r.baseOut ? '#10b981' : r.simOut > r.baseOut ? '#f87171' : '#f1f5f9' }}>{r.simOut}</strong> wks</td>
                        <td style={td2}>{r.baseFirstOut || 'none'} → <strong style={{ color: '#f1f5f9' }}>{r.simFirstOut || 'none'}</strong></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {simDemandChanges.length > 0 && (
              <>
                <div style={{ color: '#94a3b8', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Demand changes (Avg/m)</div>
                <div style={{ overflowX: 'auto', marginBottom: 20 }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: '#0f172a' }}>
                        {['Item', 'Description', 'Action', 'Avg/m (original → simulated)', 'Avg/wk (original → simulated)', 'Change', ''].map(h => (
                          <th key={h} style={th2}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {simDemandChanges.map((c, i) => (
                        <tr key={c.item} style={{ background: i % 2 === 0 ? '#1e293b' : '#0f172a' }}>
                          <td style={{ ...td2, fontWeight: 700 }}>{c.item}</td>
                          <td style={{ ...td2, color: '#94a3b8' }}>{itemDesc[c.item] || ''}</td>
                          <td style={td2}>
                            <span style={{ background: '#3b0764', color: '#c084fc', borderRadius: 4, padding: '2px 8px', fontSize: 11, fontWeight: 700 }}>DEMAND</span>
                          </td>
                          <td style={td2}>{c.original.toLocaleString()} → <strong style={{ color: '#c084fc' }}>{c.sim.toLocaleString()}</strong></td>
                          <td style={td2}>{c.originalWk.toLocaleString()} → <strong style={{ color: '#c084fc' }}>{c.simWk.toLocaleString()}</strong></td>
                          <td style={{ ...td2, fontWeight: 700, color: c.sim > c.original ? '#f87171' : '#10b981' }}>
                            {c.pct === null ? 'n/a' : `${c.pct > 0 ? '+' : ''}${c.pct}%`}
                          </td>
                          <td style={{ ...td2, textAlign: 'right' }}>
                            <button onClick={() => resetAvgOverride(c.item)} title="Restore original Avg/m"
                              aria-label={`Restore Avg/m for ${c.item}`}
                              style={{ background: 'transparent', color: '#94a3b8', border: '1px solid #334155', borderRadius: 4, padding: '2px 8px', cursor: 'pointer', fontSize: 12 }}>
                              ✕
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {simChanges.length > 0 && (<>
            <div style={{ color: '#94a3b8', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Detail of quantity changes</div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#0f172a' }}>
                    {['Item', 'Description', 'Week', 'Action', 'Quantity', 'Stock that week (original → simulated)', 'Coverage that week (original → simulated)', ''].map(h => (
                      <th key={h} style={th2}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {simChanges.map((c, i) => (
                    <tr key={c.item + c.dateStr} style={{ background: i % 2 === 0 ? '#1e293b' : '#0f172a' }}>
                      <td style={{ ...td2, fontWeight: 700 }}>{c.item}</td>
                      <td style={{ ...td2, color: '#94a3b8' }}>{itemDesc[c.item] || ''}</td>
                      <td style={{ ...td2, whiteSpace: 'nowrap' }}>{c.weekLabel}</td>
                      <td style={td2}>
                        <span style={{
                          background: c.qty > 0 ? '#0c4a6e' : '#450a0a', color: c.qty > 0 ? '#38bdf8' : '#f87171',
                          borderRadius: 4, padding: '2px 8px', fontSize: 11, fontWeight: 700,
                        }}>{c.qty > 0 ? 'ADD' : 'REMOVE'}</span>
                      </td>
                      <td style={{ ...td2, fontWeight: 700, color: c.qty > 0 ? '#38bdf8' : '#f87171' }}>
                        {c.qty > 0 ? '+' : '−'}{Math.abs(c.qty).toLocaleString()} u
                      </td>
                      {c.inHorizon ? (
                        <>
                          <td style={td2}>{c.baseStock.toLocaleString()} → <strong style={{ color: '#f1f5f9' }}>{c.simStock.toLocaleString()}</strong></td>
                          <td style={td2}>
                            <span style={{ color: coverageColor(c.baseCov) }}>{c.baseCov !== null ? `${c.baseCov}m` : '—'}</span>
                            {' → '}<strong style={{ color: coverageColor(c.simCov) }}>{c.simCov !== null ? `${c.simCov}m` : '—'}</strong>
                          </td>
                        </>
                      ) : (
                        <td colSpan={2} style={{ ...td2, color: '#64748b', fontStyle: 'italic' }}>Outside the 26-week window — not applied</td>
                      )}
                      <td style={{ ...td2, textAlign: 'right' }}>
                        <button
                          onClick={() => updateManualWip(c.item, c.dateStr, '')}
                          title="Remove this change"
                          aria-label={`Remove change for ${c.item} ${c.weekLabel}`}
                          style={{ background: 'transparent', color: '#94a3b8', border: '1px solid #334155', borderRadius: 4, padding: '2px 8px', cursor: 'pointer', fontSize: 12 }}>
                          ✕
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>)}
          </>
        )}
      </div>
    </div>
  );
}

export default function Inventory({ data, salesData, psiData }) {
  if (!data || data.length === 0) {
    return <div style={{ padding: 40, color: '#64748b', fontSize: 15 }}>No inventory data available. Upload an Inventory Management Report via "Update Data".</div>;
  }

  const compRows = data.filter(r => !isFG(r['Item']));
  const fgRows   = data.filter(r =>  isFG(r['Item']));

  return (
    <div>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700, color: '#f1f5f9' }}>Inventory KPIs</h1>
        <div style={{ color: '#64748b', fontSize: 13, marginTop: 4 }}>{data.length} lot lines</div>
      </div>

      <InventoryFGSS data={data} salesData={salesData || []} psiData={psiData} />
      <div style={{ marginTop: 32 }}><InventoryValue data={data} /></div>
      <div style={{ marginTop: 32 }}><StockOverview data={data} /></div>
      <div style={{ marginTop: 32 }}>
        <ExpirySection id="inv-comp-exp" title="Components Expiry / Shelf Life" icon="🧪" rows={compRows} />
      </div>
      <div style={{ marginTop: 32 }}>
        <ExpirySection id="inv-fg-exp" title="FG Expiry / Shelf Life" icon="✅" rows={fgRows} />
      </div>
      <div style={{ marginTop: 32 }}>
        <QuarantineSection data={data} />
      </div>
      <div style={{ marginTop: 32 }}>
        <ComponentsAtRisk data={data} />
      </div>
      <div style={{ height: 60 }} />
    </div>
  );
}
