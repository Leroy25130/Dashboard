import { createContext, useContext, useState, useEffect } from 'react';
import * as XLSX from 'xlsx';
import defaultWO from '../data/wo_data.json';
import defaultAbsorption from '../data/absorption_data.json';
import defaultCycleCount from '../data/cycle_count_data.json';
import defaultDistribution from '../data/distribution_data.json';
import defaultPO from '../data/po_data.json';
import defaultInventory from '../data/inventory_data.json';
import defaultSales from '../data/sales_data.json';

const DataContext = createContext(null);

const LS_WO      = 'caldera_wo_data';
const LS_ABS     = 'caldera_absorption_data';
const LS_CC      = 'caldera_cycle_count_data';
const LS_DIST    = 'caldera_distribution_data';
const LS_PO      = 'caldera_po_data';
const LS_INV     = 'caldera_inventory_data';
const LS_SALES   = 'caldera_sales_data';
const LS_PSI     = 'caldera_psi_data';
const LS_WIP     = 'caldera_wip_data';
const LS_VERSION = 'caldera_data_version';
const CACHE_VERSION = '7';  // bump this whenever default data changes

// Clear stale localStorage if version doesn't match
if (localStorage.getItem(LS_VERSION) !== CACHE_VERSION) {
  [LS_WO, LS_ABS, LS_CC, LS_DIST, LS_PO, LS_INV, LS_SALES, LS_PSI, LS_WIP, 'caldera_last_updated'].forEach(k => localStorage.removeItem(k));
  localStorage.setItem(LS_VERSION, CACHE_VERSION);
}

function loadLS(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}

// ── WO file parser ────────────────────────────────────────────────────────────
function parseWOFile(workbook) {
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const raw = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null });

  // find header row (contains "Work Order Number")
  let headerIdx = raw.findIndex(r => r.some(v => String(v ?? '').includes('Work Order Number')));
  if (headerIdx === -1) throw new Error('Could not find header row in WO file');

  const headers = raw[headerIdx];
  const rows = raw.slice(headerIdx + 1)
    .filter(r => r.some(v => v !== null))
    .map(r => {
      const obj = {};
      headers.forEach((h, i) => {
        let v = r[i] ?? null;
        // Excel dates come as serial numbers
        if (v !== null && typeof v === 'number' && String(h).toLowerCase().includes('date')) {
          const d = XLSX.SSF.parse_date_code(v);
          if (d) v = new Date(d.y, d.m - 1, d.d, d.H || 0, d.M || 0, d.S || 0).toISOString();
        }
        obj[h] = v;
      });
      return obj;
    })
  return rows;
}

// ── Absorption file parser ────────────────────────────────────────────────────
const ABS_MONTHS = ['Jan 2026','Feb 2026','Mar 2026','Apr 2026','May 2026','Jun 2026',
                    'Jul 2026','Aug 2026','Sep 2026','Oct 2026','Nov 2026','Dec 2026'];

function parseAbsorptionFile(workbook) {
  // find the sheet with AOP data
  const sheetName = workbook.SheetNames.find(n => n.toLowerCase().includes('aop') || n.toLowerCase().includes('dem')) || workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const raw = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null });

  function findBlockHeader(label) {
    return raw.findIndex(r => String(r[0] ?? '').trim().startsWith(label));
  }

  const aopHeaderIdx  = findBlockHeader('AOP 2026');
  const ltHeaderIdx   = findBlockHeader('AOP 2026 - Latest');
  const actHeaderIdx  = findBlockHeader('ACT 2026');

  if (aopHeaderIdx === -1) throw new Error('Could not find AOP 2026 block');

  function extractBlock(labelRow, nextLabelRow) {
    const headerRow = raw[labelRow + 1];
    const monthCols = {};
    headerRow.forEach((v, i) => {
      if (v instanceof Date || (typeof v === 'number' && v > 40000)) {
        const d = typeof v === 'number' ? XLSX.SSF.parse_date_code(v) : null;
        const date = d ? new Date(d.y, d.m - 1, 1) : (v instanceof Date ? v : null);
        if (date) {
          const label = date.toLocaleString('en-US', { month: 'short', year: 'numeric' });
          monthCols[label] = i;
        }
      } else if (typeof v === 'string' && v.startsWith('2026')) {
        const date = new Date(v);
        if (!isNaN(date)) {
          const label = date.toLocaleString('en-US', { month: 'short', year: 'numeric' });
          monthCols[label] = i;
        }
      }
    });

    const end = nextLabelRow ?? raw.length;
    const result = [];
    for (let i = labelRow + 2; i < end; i++) {
      const row = raw[i];
      const code = row[0];
      if (!code || String(code).trim() === '') continue;
      const entry = { code: String(code).trim(), description: String(row[1] ?? '').trim() };
      ABS_MONTHS.forEach(m => {
        const idx = monthCols[m];
        entry[m] = idx !== undefined ? (Number(row[idx]) || 0) : 0;
      });
      result.push(entry);
    }
    return result;
  }

  return {
    aop: extractBlock(aopHeaderIdx, ltHeaderIdx !== -1 ? ltHeaderIdx : undefined),
    lt:  ltHeaderIdx  !== -1 ? extractBlock(ltHeaderIdx,  actHeaderIdx !== -1 ? actHeaderIdx : undefined) : defaultAbsorption.lt,
    act: actHeaderIdx !== -1 ? extractBlock(actHeaderIdx, undefined) : defaultAbsorption.act,
  };
}

// ── Cycle Count file parser ───────────────────────────────────────────────────
function parseCycleCountFile(workbook) {
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const raw = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null });

  let headerIdx = raw.findIndex(r => r.some(v => String(v ?? '').includes('Count Sequence') || String(v ?? '').includes('Item Number')));
  if (headerIdx === -1) throw new Error('Could not find header row in Cycle Count file');

  const headers = raw[headerIdx];
  const rows = raw.slice(headerIdx + 1)
    .filter(r => r.some(v => v !== null))
    .map(r => {
      const obj = {};
      headers.forEach((h, i) => {
        let v = r[i] ?? null;
        if (h === 'Count Due Date' && v !== null && typeof v === 'number') {
          const d = XLSX.SSF.parse_date_code(v);
          if (d) v = `${d.y}-${String(d.m).padStart(2,'0')}-${String(d.d).padStart(2,'0')}`;
        }
        obj[h] = v;
      });
      return obj;
    });
  return rows;
}

// ── Distribution file parser ──────────────────────────────────────────────────
function parseDistributionFile(workbook) {
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const raw = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null });

  let headerIdx = raw.findIndex(r =>
    r.some(v => String(v ?? '').includes('Scheduled Shipment Date') ||
                String(v ?? '').includes('Customer Name') ||
                String(v ?? '').includes('Shipment Number'))
  );
  if (headerIdx === -1) throw new Error('Could not find header row in Distribution file');

  const headers = raw[headerIdx];
  const rows = raw.slice(headerIdx + 1)
    .filter(r => r.some(v => v !== null))
    .map(r => {
      const obj = {};
      headers.forEach((h, i) => {
        obj[h] = r[i] ?? null;
      });
      return obj;
    });
  return rows;
}

// ── PO file parser ────────────────────────────────────────────────────────────
function parsePOFile(workbook) {
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const raw = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null });

  let headerIdx = raw.findIndex(r =>
    r.some(v => String(v ?? '').includes('Supplier Name')) &&
    r.some(v => String(v ?? '').includes('Document Number'))
  );
  if (headerIdx === -1) throw new Error('Could not find header row in PO file');

  const headers = raw[headerIdx];
  const rows = raw.slice(headerIdx + 1)
    .filter(r => r.some(v => v !== null))
    .map(r => {
      const obj = {};
      headers.forEach((h, i) => {
        obj[h] = r[i] ?? null;
      });
      return obj;
    });
  return rows;
}

// ── Inventory file parser ─────────────────────────────────────────────────────
const DATE_COLS_INV = new Set(['Origination Date','Expiration Date','Transaction Date','Last Updated Date']);

function parseInventoryFile(workbook) {
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const raw = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null });

  let headerIdx = raw.findIndex(r =>
    r.some(v => String(v ?? '').includes('Subinventory')) &&
    r.some(v => String(v ?? '').includes('Expiration Date'))
  );
  if (headerIdx === -1) throw new Error('Could not find header row in Inventory file');

  const headers = raw[headerIdx];
  const rows = raw.slice(headerIdx + 1)
    .filter(r => r.some(v => v !== null))
    .map(r => {
      const obj = {};
      headers.forEach((h, i) => {
        let v = r[i] ?? null;
        if (v !== null && typeof v === 'number' && h && DATE_COLS_INV.has(h)) {
          const d = XLSX.SSF.parse_date_code(v);
          if (d) v = new Date(d.y, d.m - 1, d.d).toISOString().split('T')[0];
        }
        obj[h] = v;
      });
      return obj;
    });

  // If the file has transaction rows (multiple rows per lot), deduplicate
  const hasTransactions = headers.includes('Transaction Quantity') || headers.includes('Calendar Month');
  if (!hasTransactions) return rows;

  const lotMap = {};
  rows.forEach(r => {
    const key = (r['Item'] || '') + '||' + (r['Lot'] || '') + '||' + (r['Subinventory'] || '');
    const existing = lotMap[key];
    if (!existing) { lotMap[key] = r; return; }
    const betterQty = r['Quantity'] != null && existing['Quantity'] == null;
    const betterExp = r['Expiration Date'] && !existing['Expiration Date'];
    if (betterQty || betterExp) lotMap[key] = r;
  });
  return Object.values(lotMap);
}

// ── Sales / Transfer Orders file parser ──────────────────────────────────────
const DATE_COLS_SALES = new Set(['Scheduled Shipment Date','Shipped Date']);

function parseSalesFile(workbook) {
  const sheetName = workbook.SheetNames.find(n => /shipment/i.test(n)) || workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const raw = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null });

  let headerIdx = raw.findIndex(r =>
    r.some(v => String(v ?? '').includes('Shipped Quantity')) &&
    r.some(v => String(v ?? '').includes('Customer Name'))
  );
  if (headerIdx === -1) throw new Error('Could not find header row in Sales/Transfer Orders file');

  const headers = raw[headerIdx];
  const rows = raw.slice(headerIdx + 1)
    .filter(r => r.some(v => v !== null))
    .map(r => {
      const obj = {};
      headers.forEach((h, i) => {
        let v = r[i] ?? null;
        if (v !== null && h && DATE_COLS_SALES.has(h)) {
          if (typeof v === 'number') {
            const d = XLSX.SSF.parse_date_code(v);
            if (d) v = `${d.y}/${String(d.m).padStart(2,'0')}/${String(d.d).padStart(2,'0')}`;
          } else if (typeof v === 'string') {
            const MON = {JAN:'01',FEB:'02',MAR:'03',APR:'04',MAY:'05',JUN:'06',JUL:'07',AUG:'08',SEP:'09',OCT:'10',NOV:'11',DEC:'12'};
            // DD-MON-YYYY → e.g. "30-SEP-2026"
            const m1 = v.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
            if (m1) { v = `${m1[3]}/${MON[m1[2].toUpperCase()] || '01'}/${String(m1[1]).padStart(2,'0')}`; }
            // MM/DD/YYYY → e.g. "09/30/2026"
            else { const m2 = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
              if (m2) v = `${m2[3]}/${String(m2[1]).padStart(2,'0')}/${String(m2[2]).padStart(2,'0')}`; }
            // YYYY-MM-DD → already parseable, normalise to YYYY/MM/DD
            // (toISOInv in Inventory.jsx converts / to - so both work)
          }
        }
        obj[h] = v;
      });
      return obj;
    });
  return rows;
}

// ── PSI Planning file parser ──────────────────────────────────────────────────
// Returns { item: { 'YYYY-MM-DD': qty } } for all weeks in the PSI high level sheet
function parsePSIFile(workbook) {
  const sheetName = workbook.SheetNames.find(n => /psi high level/i.test(n));
  if (!sheetName) throw new Error('Could not find "PSI high level" sheet in this file');
  const ws = workbook.Sheets[sheetName];

  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
  const result = {};

  // Build week map: col index → ISO date string (cols with numeric CW value in row 1)
  // A week column whose date cell is not a real Excel date (e.g. the current
  // week's header is text such as "12/7/2026") gets its date from the nearest
  // dated week column (± 7 days per column), so its quantities are not lost.
  const cols = [];
  for (let C = 2; C <= range.e.c; C++) {
    const cwCell   = ws[XLSX.utils.encode_cell({ r: 1, c: C })];
    const dateCell = ws[XLSX.utils.encode_cell({ r: 0, c: C })];
    if (!cwCell || typeof cwCell.v !== 'number') continue;
    const serial = dateCell && typeof dateCell.v === 'number' && XLSX.SSF.parse_date_code(dateCell.v) ? Math.floor(dateCell.v) : null;
    cols.push({ col: C, serial });
  }
  cols.forEach((c, i) => {
    if (c.serial !== null) return;
    for (let k = 1; k < cols.length; k++) {
      const prev = cols[i - k], next = cols[i + k];
      if (prev && prev.serial !== null && prev.col === c.col - k) { c.serial = prev.serial + 7 * k; return; }
      if (next && next.serial !== null && next.col === c.col + k) { c.serial = next.serial - 7 * k; return; }
    }
  });
  const weekCols = cols.filter(c => c.serial !== null).map(({ col, serial }) => {
    const d = XLSX.SSF.parse_date_code(serial);
    return { col, dateStr: d.y + '-' + String(d.m).padStart(2, '0') + '-' + String(d.d).padStart(2, '0') };
  });

  if (weekCols.length === 0) throw new Error('No calendar weeks found in PSI high level sheet');

  // From row 2 down: item code in col B (index 1), quantities in week cols.
  // No fixed row limit so new codes (e.g. the *_P3 finished goods) are kept;
  // the first row for a code wins if it appears again further down.
  for (let R = 2; R <= range.e.r; R++) {
    const itemCell = ws[XLSX.utils.encode_cell({ r: R, c: 1 })];
    if (!itemCell || !itemCell.v) continue;
    const item = String(itemCell.v).trim();
    if (!item || item === 'code' || result[item]) continue;
    result[item] = {};
    weekCols.forEach(({ col, dateStr }) => {
      const cell = ws[XLSX.utils.encode_cell({ r: R, c: col })];
      result[item][dateStr] = cell ? (Number(cell.v) || 0) : 0;
    });
  }

  if (Object.keys(result).length === 0) throw new Error('No item data found in PSI high level sheet');
  return result;
}

// ── WIP Completion file parser ────────────────────────────────────────────────
function parseWIPCompletionFile(workbook) {
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const raw = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null });

  // Header row contains 'Transaction Type'
  const headerIdx = raw.findIndex(r => r.some(v => String(v ?? '').trim() === 'Transaction Type'));
  if (headerIdx === -1) throw new Error('Could not find header row in WIP Completion file');

  const headers = raw[headerIdx];
  const rows = raw.slice(headerIdx + 1)
    .filter(r => r.some(v => v !== null))
    .map(r => {
      const obj = {};
      headers.forEach((h, i) => {
        let v = r[i] ?? null;
        if (v !== null && typeof v === 'number' && String(h ?? '').toLowerCase().includes('date')) {
          const d = XLSX.SSF.parse_date_code(v);
          if (d) v = new Date(d.y, d.m - 1, d.d).toISOString();
        }
        obj[h] = v;
      });
      return obj;
    });

  // Keep only "Work in Process Product Completion" rows
  return rows.filter(r => r['Transaction Type'] === 'Work in Process Product Completion');
}

// ── Detect file type and parse ────────────────────────────────────────────────
// Read the raw bytes of a picked/dropped file. FileReader can fail with
// NotReadableError when the browser cannot access the file on disk (Outlook
// drag-and-drop, file locked by Excel, OneDrive "online-only"), so retry
// with Blob.arrayBuffer() and, if both fail, explain what to do.
function readFileBytes(file) {
  if (file.size === 0) {
    return Promise.reject(new Error(
      `"${file.name}" is empty (0 bytes). If you dragged it from Outlook or Teams, save the attachment to your computer first, then select the saved file.`));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  }).catch(firstErr =>
    file.arrayBuffer().catch(() => {
      const why = firstErr?.name ? ` (${firstErr.name})` : '';
      throw new Error(
        `Failed to read file${why}: the browser could not open "${file.name}". ` +
        'Save the attachment from Outlook to your computer (e.g. Downloads), close it in Excel, ' +
        'and if it is on OneDrive choose "Always keep on this device". Then click the upload area and select the saved file.');
    }));
}

export function parseExcelFile(file) {
  return readFileBytes(file).then(bytes => new Promise((resolve, reject) => {
    {
      try {
        const wb = XLSX.read(bytes, { type: 'array', cellDates: false });
        const sheetNames = wb.SheetNames.join(' ').toLowerCase();
        const firstSheet = wb.Sheets[wb.SheetNames[0]];
        const firstCell  = String(XLSX.utils.sheet_to_json(firstSheet, { header: 1 })[0]?.[0] ?? '').toLowerCase();

        if (firstCell.includes('caldera wip completion') || firstCell.includes('wip completion')) {
          resolve({ type: 'wip', data: parseWIPCompletionFile(wb) });
        } else if (wb.SheetNames.some(n => /psi high level/i.test(n))) {
          resolve({ type: 'psi', data: parsePSIFile(wb) });
        } else if (firstCell.includes('inventory management report')) {
          resolve({ type: 'inventory', data: parseInventoryFile(wb) });
        } else if (firstCell.includes('work order') || firstCell.includes('caldera work order')) {
          resolve({ type: 'wo', data: parseWOFile(wb) });
        } else if (sheetNames.includes('aop') || sheetNames.includes('dem') || firstCell.includes('tvt budget')) {
          resolve({ type: 'absorption', data: parseAbsorptionFile(wb) });
        } else if (firstCell.includes('cycle count') || sheetNames.includes('cycle count')) {
          resolve({ type: 'cyclecount', data: parseCycleCountFile(wb) });
        } else if (sheetNames.includes('purchase order')) {
          resolve({ type: 'po', data: parsePOFile(wb) });
        } else if (firstCell.includes('transfer and sales') || firstCell.includes('caldera transfer') || sheetNames.includes('shipment details')) {
          // Same file feeds both distribution and sales — resolve both at once
          resolve({ type: 'sales_and_distribution', sales: parseSalesFile(wb), distribution: parseDistributionFile(wb) });
        } else if (sheetNames.includes('shipment') || firstCell.includes('scheduled shipment') || firstCell.includes('inventory organization')) {
          resolve({ type: 'distribution', data: parseDistributionFile(wb) });
        } else {
          // Try to detect by header content
          const firstSheet2 = wb.Sheets[wb.SheetNames[0]];
          const rows2 = XLSX.utils.sheet_to_json(firstSheet2, { header: 1, defval: null });
          const hasSalesHeaders = rows2.slice(0, 10).some(r =>
            r.some(v => String(v ?? '').includes('Shipped Quantity')) &&
            r.some(v => String(v ?? '').includes('Transfer Order Number'))
          );
          if (hasSalesHeaders) {
            resolve({ type: 'sales', data: parseSalesFile(wb) });
          } else {
            const hasDistHeaders = rows2.slice(0, 10).some(r =>
              r.some(v => String(v ?? '').includes('Scheduled Shipment Date') || String(v ?? '').includes('Shipment Number'))
            );
            if (hasDistHeaders) {
              resolve({ type: 'distribution', data: parseDistributionFile(wb) });
            } else {
              const hasPOHeaders = rows2.slice(0, 10).some(r =>
                r.some(v => String(v ?? '').includes('Supplier Name')) &&
                r.some(v => String(v ?? '').includes('Document Number'))
              );
              if (hasPOHeaders) {
                resolve({ type: 'po', data: parsePOFile(wb) });
              } else {
                const hasInvHeaders = rows2.slice(0, 10).some(r =>
                  r.some(v => String(v ?? '').includes('Subinventory')) &&
                  r.some(v => String(v ?? '').includes('Expiration Date'))
                );
                if (hasInvHeaders) {
                  resolve({ type: 'inventory', data: parseInventoryFile(wb) });
                } else {
                  reject(new Error('File not recognised. Expected a Work Order Detail Report, AOP/ACT volume file, Cycle Count Report, Distribution Report, Purchase Order Report, Inventory Management Report, or Sales/Transfer Orders file.'));
                }
              }
            }
          }
        }
      } catch (err) {
        reject(err);
      }
    }
  }));
}

// ── Provider ──────────────────────────────────────────────────────────────────
export function DataProvider({ children }) {
  const [woData,           setWOData]           = useState(() => loadLS(LS_WO,    defaultWO));
  const [absorptionData,   setAbsorptionData]   = useState(() => loadLS(LS_ABS,   defaultAbsorption));
  const [cycleCountData,   setCycleCountData]   = useState(() => loadLS(LS_CC,    defaultCycleCount));
  const [distributionData, setDistributionData] = useState(() => loadLS(LS_DIST,  defaultDistribution));
  const [poData,           setPOData]           = useState(() => loadLS(LS_PO,    defaultPO));
  const [inventoryData,    setInventoryData]    = useState(() => loadLS(LS_INV,   defaultInventory));
  const [salesData,        setSalesData]        = useState(() => loadLS(LS_SALES, defaultSales));
  const [psiData,          setPSIData]          = useState(() => loadLS(LS_PSI,   null));
  const [wipData,          setWIPData]          = useState(() => loadLS(LS_WIP,   null));
  const [lastUpdated,    setLastUpdated]    = useState(() => {
    try { return JSON.parse(localStorage.getItem('caldera_last_updated') || '{}'); } catch { return {}; }
  });

  const updateWO = (data, filename) => {
    setWOData(data);
    localStorage.setItem(LS_WO, JSON.stringify(data));
    const ts = { ...lastUpdated, wo: { filename, at: new Date().toISOString() } };
    setLastUpdated(ts);
    localStorage.setItem('caldera_last_updated', JSON.stringify(ts));
  };

  const updateAbsorption = (data, filename) => {
    setAbsorptionData(data);
    localStorage.setItem(LS_ABS, JSON.stringify(data));
    const ts = { ...lastUpdated, absorption: { filename, at: new Date().toISOString() } };
    setLastUpdated(ts);
    localStorage.setItem('caldera_last_updated', JSON.stringify(ts));
  };

  const updateCycleCount = (data, filename) => {
    setCycleCountData(data);
    localStorage.setItem(LS_CC, JSON.stringify(data));
    const ts = { ...lastUpdated, cyclecount: { filename, at: new Date().toISOString() } };
    setLastUpdated(ts);
    localStorage.setItem('caldera_last_updated', JSON.stringify(ts));
  };

  const updateDistribution = (data, filename) => {
    setDistributionData(data);
    localStorage.setItem(LS_DIST, JSON.stringify(data));
    const ts = { ...lastUpdated, distribution: { filename, at: new Date().toISOString() } };
    setLastUpdated(ts);
    localStorage.setItem('caldera_last_updated', JSON.stringify(ts));
  };

  const updatePO = (data, filename) => {
    setPOData(data);
    localStorage.setItem(LS_PO, JSON.stringify(data));
    const ts = { ...lastUpdated, po: { filename, at: new Date().toISOString() } };
    setLastUpdated(ts);
    localStorage.setItem('caldera_last_updated', JSON.stringify(ts));
  };

  const updateInventory = (data, filename) => {
    setInventoryData(data);
    localStorage.setItem(LS_INV, JSON.stringify(data));
    const ts = { ...lastUpdated, inventory: { filename, at: new Date().toISOString() } };
    setLastUpdated(ts);
    localStorage.setItem('caldera_last_updated', JSON.stringify(ts));
  };

  const updateSales = (data, filename) => {
    setSalesData(data);
    localStorage.setItem(LS_SALES, JSON.stringify(data));
    const ts = { ...lastUpdated, sales: { filename, at: new Date().toISOString() } };
    setLastUpdated(ts);
    localStorage.setItem('caldera_last_updated', JSON.stringify(ts));
  };

  const updatePSI = (data, filename) => {
    setPSIData(data);
    localStorage.setItem(LS_PSI, JSON.stringify(data));
    const ts = { ...lastUpdated, psi: { filename, at: new Date().toISOString() } };
    setLastUpdated(ts);
    localStorage.setItem('caldera_last_updated', JSON.stringify(ts));
  };

  const updateWIP = (data, filename) => {
    setWIPData(data);
    localStorage.setItem(LS_WIP, JSON.stringify(data));
    const ts = { ...lastUpdated, wip: { filename, at: new Date().toISOString() } };
    setLastUpdated(ts);
    localStorage.setItem('caldera_last_updated', JSON.stringify(ts));
  };

  return (
    <DataContext.Provider value={{ woData, absorptionData, cycleCountData, distributionData, poData, inventoryData, salesData, psiData, wipData, updateWO, updateAbsorption, updateCycleCount, updateDistribution, updatePO, updateInventory, updateSales, updatePSI, updateWIP, lastUpdated }}>
      {children}
    </DataContext.Provider>
  );
}

export function useData() { return useContext(DataContext); }
