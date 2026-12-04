const form = document.getElementById('tenantForm');
const tbody = document.getElementById('tenantTable').querySelector('tbody');
const tenantSelect = document.getElementById('tenantSelect');
const unitField = document.getElementById('unitField');
const amountPaid = document.getElementById('amountPaid');
const monthlyRent = document.getElementById('monthlyRent');
const paymentDate = document.getElementById('paymentDate');
const submitBtn = document.getElementById('submitBtn');
const cancelEditBtn = document.getElementById('cancelEditBtn');
const formTitle = document.getElementById('formTitle');
const formError = document.getElementById('formError');
const searchInput = document.getElementById('searchInput');
const statusFilter = document.getElementById('statusFilter');
const monthFilter = document.getElementById('monthFilter');
const unitFilter = document.getElementById('unitFilter');
const unpaidMonthSelect = document.getElementById('unpaidMonth');
const forMonth = document.getElementById('forMonth');
const dueBreakdown = document.getElementById('dueBreakdown');

const STORAGE_KEY = 'tenantLedgerEntries';

// Cloud saving is switched on by cloud.js once you are signed in.
// While the app is being filled from the cloud, saves are not sent back.
let cloudSuppressed = false;
function pushToCloud(key) {
  if (cloudSuppressed || !window.cloudPush) return;
  window.cloudPush(key, key === 'entries' ? entries : key === 'tenants' ? tenants : charges);
}

// ---------- tenants (editable from the Tenants section) ----------

const TENANTS_KEY = 'tenantLedgerTenants';

const DEFAULT_TENANTS = [
  { id: 't1', name: 'Alex Kipkoech',   unit: 'A1', rent: 11000, active: true },
  { id: 't2', name: 'Faith Atieno',    unit: 'A2', rent: 12000, active: true },
  { id: 't3', name: 'Kevin Otieno',    unit: 'B1', rent: 15000, active: true },
  { id: 't4', name: 'Linda Wambui',    unit: 'B2', rent: 14000, active: true },
  { id: 't5', name: 'Zacheus Mabeto',  unit: 'C1', rent: 14000, active: true },
  { id: 't6', name: 'Alex Nyongesa',   unit: 'C2', rent: 13000, active: true },
  { id: 't7', name: 'Acholi Nyabuto',  unit: 'D1', rent: 14000, active: true },
  { id: 't8', name: 'Malesa Nyongesa', unit: 'D2', rent: 13000, active: true }
];

// Rent and unit lookups for tenants who live here now (rebuilt whenever tenants change)
const tenantRents = {};
const tenantUnits = {};

function loadTenants() {
  try {
    const raw = localStorage.getItem(TENANTS_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter(t => t && typeof t.name === 'string' && typeof t.rent === 'number')
          .map(t => ({ water: 0, deposit: 0, electricity: 0, moveIn: '', ...t }));
      }
    }
  } catch (err) {
    console.warn('Could not read saved tenants, using the starting list.', err);
  }
  const seeded = DEFAULT_TENANTS.map(t => ({ water: 0, deposit: 0, electricity: 0, moveIn: '', ...t }));
  try { localStorage.setItem(TENANTS_KEY, JSON.stringify(seeded)); } catch (err) { /* ignore */ }
  return seeded;
}

function saveTenants() {
  localStorage.setItem(TENANTS_KEY, JSON.stringify(tenants));
  updateSavedIndicator('Saved');
  pushToCloud('tenants');
}

function sortedTenants() {
  return tenants.slice().sort((a, b) =>
    String(a.unit).localeCompare(String(b.unit), undefined, { numeric: true }));
}

function rebuildTenantMaps() {
  Object.keys(tenantRents).forEach(k => delete tenantRents[k]);
  Object.keys(tenantUnits).forEach(k => delete tenantUnits[k]);
  sortedTenants().filter(t => t.active).forEach(t => {
    tenantRents[t.name] = t.rent;
    tenantUnits[t.name] = t.unit;
  });
}

let tenants = loadTenants();
rebuildTenantMaps();

// ---------- monthly charges (rent + water + electricity + deposit) ----------
// A tenant's bill for a month is saved the first time something touches it
// (a payment, or an electricity amount). After that, changing the tenant's rent
// or water later does not rewrite old months.

const CHARGES_KEY = 'tenantLedgerCharges';

function loadCharges() {
  try {
    const raw = localStorage.getItem(CHARGES_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (err) {
    console.warn('Could not read saved charges, starting fresh.', err);
    return {};
  }
}

function saveCharges() {
  localStorage.setItem(CHARGES_KEY, JSON.stringify(charges));
  pushToCloud('charges');
}

let charges = loadCharges();
let entries = loadEntries();
migrateCharges();
let editingId = null;
let sortState = { key: 'date', dir: 'desc' };

const todayStr = localDateStr(new Date());
paymentDate.max = todayStr;

document.getElementById('todayDate').textContent = new Date().toLocaleDateString('en-KE', {
  day: 'numeric', month: 'long', year: 'numeric'
});

// ---------- helpers ----------

function localDateStr(d) {
  return d.getFullYear() + '-' +
    String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
}

function money(n) {
  return 'Ksh ' + Number(n).toLocaleString();
}

// Which month a payment counts towards (falls back to the payment date for older entries)
function entryMonth(e) {
  return e.forMonth || monthKey(e.date);
}

function chargeKey(name, month) {
  return name + '|' + month;
}

function tenantByName(name) {
  return tenants.find(t => t.name === name);
}

function defaultCharge(name, month) {
  const t = tenantByName(name);
  if (!t) return { rent: 0, water: 0, electricity: 0, deposit: 0 };
  const depositMonth = t.moveIn && monthKey(t.moveIn) === month;
  return {
    rent: t.rent,
    water: t.water || 0,
    electricity: depositMonth ? (t.electricity || 0) : 0,
    deposit: depositMonth ? (t.deposit || 0) : 0
  };
}

function chargeFor(name, month, fallbackRent) {
  const saved = charges[chargeKey(name, month)];
  if (saved) return saved;
  const t = tenantByName(name);
  if (t && t.active) return defaultCharge(name, month);
  return { rent: fallbackRent || 0, water: 0, electricity: 0, deposit: 0 };
}

function chargeTotal(c) {
  return (c.rent || 0) + (c.water || 0) + (c.electricity || 0) + (c.deposit || 0);
}

function ensureCharge(name, month, fallbackRent) {
  const k = chargeKey(name, month);
  if (!charges[k]) {
    charges[k] = { ...chargeFor(name, month, fallbackRent) };
    saveCharges();
  }
  return charges[k];
}

// Older payments (before water/electricity existed) were rent-only: keep them exactly as they were
function migrateCharges() {
  let changed = false;
  entries.forEach(e => {
    const k = chargeKey(e.name, entryMonth(e));
    if (!charges[k]) {
      charges[k] = { rent: e.rent || 0, water: 0, electricity: 0, deposit: 0 };
      changed = true;
    }
  });
  if (changed) saveCharges();
}

// Total paid per tenant per month, across ALL entries
function monthTotals() {
  const totals = {};
  entries.forEach(e => {
    const k = chargeKey(e.name, entryMonth(e));
    totals[k] = (totals[k] || 0) + e.paid;
  });
  return totals;
}

// Each entry gets a running balance for its tenant + month,
// so two part-payments add up instead of each being judged alone
function entriesWithBalances() {
  const sorted = entries.slice().sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return a.id < b.id ? -1 : 1;
  });
  const running = {};
  return sorted.map(e => {
    const month = entryMonth(e);
    const k = chargeKey(e.name, month);
    running[k] = (running[k] || 0) + e.paid;
    const due = chargeTotal(chargeFor(e.name, month, e.rent));
    return { ...e, due, balance: due - running[k] };
  });
}

function monthKey(dateStr) {
  return dateStr ? dateStr.slice(0, 7) : '';
}

function monthKeyFromDate(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

function formatMonthShort(key) {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-KE', { month: 'short', year: 'numeric' });
}

function formatMonthLabel(key) {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-KE', { month: 'long', year: 'numeric' });
}

function stampFor(entry) {
  if (entry.balance <= 0) return { label: 'Paid', cls: 'paid' };
  if (entry.paid > 0) return { label: 'Partial', cls: 'partial' };
  return { label: 'Due', cls: 'due' };
}

function escapeHTML(str) {
  return String(str).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function showFormError(msg) {
  formError.textContent = msg;
  formError.classList.add('visible');
}

function clearFormError() {
  formError.textContent = '';
  formError.classList.remove('visible');
}

// ---------- storage ----------

function saveEntries() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  updateSavedIndicator('Saved');
  pushToCloud('entries');
}

function loadEntries() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.warn('Could not read saved entries, starting fresh.', err);
    return [];
  }
}

function updateSavedIndicator(msg) {
  const el = document.getElementById('savedIndicator');
  const time = new Date().toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' });
  el.textContent = `${msg} at ${time}`;
}

// ---------- tenant select behaviour ----------

tenantSelect.addEventListener('change', function () {
  unitField.value = tenantUnits[this.value] || '';
  updateDueDisplay();
});

// ---------- "paying for" month + amount due ----------

let forMonthTouched = false;

function populateForMonthSelect(selected) {
  const base = new Date();
  const months = [];
  for (let i = -1; i < 6; i++) {
    months.push(monthKeyFromDate(new Date(base.getFullYear(), base.getMonth() - i, 1)));
  }
  const want = selected || monthKeyFromDate(base);
  if (!months.includes(want)) {
    months.push(want);
    months.sort().reverse();
  }
  forMonth.innerHTML = months.map(m =>
    `<option value="${m}"${m === want ? ' selected' : ''}>${formatMonthLabel(m)}</option>`).join('');
  forMonth.value = want;
}

function updateDueDisplay() {
  const name = tenantSelect.value;
  const month = forMonth.value;
  if (!name || !month) {
    monthlyRent.value = '';
    dueBreakdown.textContent = '';
    return;
  }
  const editing = editingId ? entries.find(e => e.id === editingId) : null;
  const c = chargeFor(name, month, editing ? editing.rent : 0);
  const total = chargeTotal(c);
  monthlyRent.value = total;

  const parts = [`Rent ${money(c.rent)}`];
  if (c.water) parts.push(`Water ${money(c.water)}`);
  if (c.electricity) parts.push(`Electricity ${money(c.electricity)}`);
  if (c.deposit) parts.push(`Deposit ${money(c.deposit)}`);
  let text = parts.join(' + ');

  const alreadyPaid = entries
    .filter(e => e.name === name && entryMonth(e) === month && e.id !== editingId)
    .reduce((sum, e) => sum + e.paid, 0);
  if (alreadyPaid > 0) text += ` \u00b7 already paid ${money(alreadyPaid)}`;

  const t = tenantByName(name);
  if (t && t.moveIn && monthKey(t.moveIn) > month) text += ' \u00b7 note: moved in after this month';
  dueBreakdown.textContent = text;
}

function resetPaymentForm() {
  form.reset();
  unitField.value = '';
  monthlyRent.value = '';
  forMonthTouched = false;
  populateForMonthSelect();
  updateDueDisplay();
}

forMonth.addEventListener('change', () => {
  forMonthTouched = true;
  updateDueDisplay();
});

paymentDate.addEventListener('change', () => {
  if (!forMonthTouched && paymentDate.value) {
    populateForMonthSelect(monthKey(paymentDate.value));
    updateDueDisplay();
  }
});

// ---------- form submit (add or edit) ----------

form.addEventListener('submit', function (e) {
  e.preventDefault();
  clearFormError();

  const name = tenantSelect.value;
  const paidRaw = amountPaid.value;
  const paid = parseFloat(paidRaw);
  const date = paymentDate.value;
  const month = forMonth.value || monthKey(paymentDate.value);
  const charge = chargeFor(name, month, parseFloat(monthlyRent.value) || 0);
  const rent = charge.rent;

  if (!name) {
    showFormError('Please select a tenant.');
    return;
  }
  if (paidRaw === '' || isNaN(paid) || paid < 0) {
    showFormError('Enter a valid payment amount (0 or more).');
    return;
  }
  if (!date) {
    showFormError('Please choose a payment date.');
    return;
  }
  if (date > todayStr) {
    showFormError('Payment date cannot be in the future.');
    return;
  }

  const duplicate = entries.find(en => en.name === name && en.date === date && en.id !== editingId);
  if (duplicate) {
    const proceed = confirm(`There's already an entry for ${name} on ${date}. Save this one anyway?`);
    if (!proceed) return;
  }

  const record = {
    name,
    paid,
    rent,
    balance: chargeTotal(charge) - paid,
    date,
    forMonth: month,
    unit: unitField.value || tenantUnits[name] || ''
  };

  ensureCharge(name, month, rent);

  if (editingId) {
    const idx = entries.findIndex(en => en.id === editingId);
    if (idx > -1) entries[idx] = { ...entries[idx], ...record };
    exitEditMode();
  } else {
    entries.push({ id: Date.now().toString(), ...record });
  }

  saveEntries();
  onDataChanged();

  resetPaymentForm();
});

cancelEditBtn.addEventListener('click', function () {
  exitEditMode();
  populateTenantSelect();
  resetPaymentForm();
  clearFormError();
});

function startEdit(id) {
  const entry = entries.find(en => en.id === id);
  if (!entry) return;

  editingId = id;
  if (![...tenantSelect.options].some(o => o.value === entry.name)) {
    const opt = document.createElement('option');
    opt.value = entry.name;
    opt.textContent = entry.name + ' (moved out)';
    tenantSelect.appendChild(opt);
  }
  tenantSelect.value = entry.name;
  unitField.value = entry.unit || tenantUnits[entry.name] || '';
  amountPaid.value = entry.paid;
  paymentDate.value = entry.date;
  populateForMonthSelect(entryMonth(entry));
  forMonthTouched = true;
  updateDueDisplay();

  submitBtn.textContent = 'Update payment';
  formTitle.textContent = 'Edit payment';
  cancelEditBtn.hidden = false;
  clearFormError();

  document.getElementById('add-payment').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function exitEditMode() {
  editingId = null;
  submitBtn.textContent = 'Record payment';
  formTitle.textContent = 'Record a payment';
  cancelEditBtn.hidden = true;
}

function deleteEntry(id) {
  const entry = entries.find(en => en.id === id);
  if (!entry) return;
  const confirmed = confirm(`Remove ${entry.name}'s entry from ${entry.date}? This cannot be undone.`);
  if (!confirmed) return;

  entries = entries.filter(en => en.id !== id);
  if (editingId === id) {
    exitEditMode();
    resetPaymentForm();
  }
  saveEntries();
  updateSavedIndicator('Entry removed');
  onDataChanged();
}

function logPaymentFor(name, month) {
  tenantSelect.value = name;
  unitField.value = tenantUnits[name] || '';
  paymentDate.value = todayStr;
  populateForMonthSelect(month || monthKeyFromDate(new Date()));
  forMonthTouched = true;
  updateDueDisplay();
  document.getElementById('add-payment').scrollIntoView({ behavior: 'smooth', block: 'start' });
  amountPaid.focus();
}

// ---------- filtering & sorting ----------

function getFilteredSortedEntries() {
  let list = entriesWithBalances();

  const search = searchInput.value.trim().toLowerCase();
  if (search) list = list.filter(e => e.name.toLowerCase().includes(search));

  const status = statusFilter.value;
  if (status !== 'all') list = list.filter(e => stampFor(e).cls === status);

  const month = monthFilter.value;
  if (month !== 'all') list = list.filter(e => entryMonth(e) === month);

  const unit = unitFilter.value;
  if (unit !== 'all') list = list.filter(e => e.unit === unit);

  const { key, dir } = sortState;
  list.sort((a, b) => {
    let av = a[key], bv = b[key];
    if (typeof av === 'string') av = av.toLowerCase();
    if (typeof bv === 'string') bv = bv.toLowerCase();
    if (av < bv) return dir === 'asc' ? -1 : 1;
    if (av > bv) return dir === 'asc' ? 1 : -1;
    return 0;
  });

  return list;
}

document.querySelectorAll('th[data-sort]').forEach(th => {
  th.addEventListener('click', () => {
    const key = th.dataset.sort;
    if (sortState.key === key) {
      sortState.dir = sortState.dir === 'asc' ? 'desc' : 'asc';
    } else {
      sortState.key = key;
      sortState.dir = key === 'date' ? 'desc' : 'asc';
    }
    renderTable();
    updateSortArrows();
  });
});

function updateSortArrows() {
  document.querySelectorAll('th[data-sort]').forEach(th => {
    const arrow = th.querySelector('.sort-arrow');
    if (th.dataset.sort === sortState.key) {
      arrow.textContent = sortState.dir === 'asc' ? '▲' : '▼';
    } else {
      arrow.textContent = '';
    }
  });
}

[searchInput, statusFilter, monthFilter, unitFilter].forEach(el => {
  el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', refreshFilteredViews);
});

unpaidMonthSelect.addEventListener('change', renderUnpaidTracker);

// ---------- rendering ----------

function renderTable() {
  const list = getFilteredSortedEntries();
  tbody.innerHTML = '';

  list.forEach(entry => {
    const stamp = stampFor(entry);
    const row = tbody.insertRow();
    row.innerHTML = `
      <td data-label="Name">${escapeHTML(entry.name)}</td>
      <td data-label="Unit">${escapeHTML(entry.unit || '—')}</td>
      <td class="amount" data-label="Paid">Ksh ${entry.paid.toLocaleString()}</td>
      <td class="amount" data-label="Due">Ksh ${entry.due.toLocaleString()}</td>
      <td class="amount" data-label="Balance">Ksh ${entry.balance.toLocaleString()}</td>
      <td data-label="Status"><span class="stamp ${stamp.cls}">${stamp.label}</span></td>
      <td data-label="For">${formatMonthShort(entryMonth(entry))}</td>
      <td data-label="Date">${entry.date}</td>
      <td class="actions-cell">
        <div class="row-actions">
          <button class="icon-btn edit" data-id="${entry.id}">Edit</button>
          <button class="icon-btn delete" data-id="${entry.id}">Remove</button>
        </div>
      </td>
    `;
  });

  const emptyEl = document.getElementById('emptyState');
  emptyEl.textContent = entries.length === 0
    ? 'No payments recorded yet. Your first one will appear here.'
    : 'No entries match this view. Add or adjust your filters above.';
  emptyEl.style.display = list.length === 0 ? 'block' : 'none';

  tbody.querySelectorAll('.icon-btn.edit').forEach(btn => {
    btn.addEventListener('click', () => startEdit(btn.dataset.id));
  });
  tbody.querySelectorAll('.icon-btn.delete').forEach(btn => {
    btn.addEventListener('click', () => deleteEntry(btn.dataset.id));
  });
}

function renderStats() {
  const list = getFilteredSortedEntries();
  const collected = list.reduce((sum, e) => sum + e.paid, 0);
  const totals = monthTotals();
  const seen = new Set();
  let outstanding = 0;
  let totalDue = 0;
  let openBalances = 0;
  list.forEach(e => {
    const k = chargeKey(e.name, entryMonth(e));
    if (seen.has(k)) return;
    seen.add(k);
    const remaining = Math.max(e.due - totals[k], 0);
    outstanding += remaining;
    totalDue += e.due;
    if (remaining > 0) openBalances++;
  });

  document.getElementById('statCollected').textContent = `Ksh ${collected.toLocaleString()}`;
  document.getElementById('statOutstanding').textContent = `Ksh ${outstanding.toLocaleString()}`;
  document.getElementById('statCount').textContent = list.length;

  document.getElementById('statOutstandingSub').textContent = list.length === 0
    ? ''
    : openBalances === 0
      ? 'All clear in this view'
      : `${openBalances} open balance${openBalances === 1 ? '' : 's'}`;
  document.getElementById('statCollectedSub').textContent = totalDue > 0
    ? `of Ksh ${totalDue.toLocaleString()} due`
    : '';
}

function renderCharts() {
  const list = getFilteredSortedEntries();

  const paidByTenant = {};
  list.forEach(e => { paidByTenant[e.name] = (paidByTenant[e.name] || 0) + e.paid; });
  const tenantNames = Object.keys(paidByTenant);
  tenantChart.data.labels = tenantNames;
  tenantChart.data.datasets[0].data = tenantNames.map(n => paidByTenant[n]);
  tenantChart.update();
  document.getElementById('chartEmpty1').classList.toggle('visible', list.length === 0);

  const byTenant = {};
  const monthsSeen = new Set();
  list.forEach(e => {
    if (!byTenant[e.name]) byTenant[e.name] = { paid: 0, rent: 0 };
    byTenant[e.name].paid += e.paid;
    const mk = chargeKey(e.name, entryMonth(e));
    if (!monthsSeen.has(mk)) {
      monthsSeen.add(mk);
      byTenant[e.name].rent += e.due; // amount due counted once per month, not once per payment
    }
  });
  const names = Object.keys(byTenant);

  comparisonChart.data.labels = names;
  comparisonChart.data.datasets[0].data = names.map(n => byTenant[n].paid);
  comparisonChart.data.datasets[1].data = names.map(n => byTenant[n].rent);
  comparisonChart.update();
  document.getElementById('chartEmpty2').classList.toggle('visible', names.length === 0);
}

function refreshFilteredViews() {
  renderTable();
  renderStats();
  try {
    renderCharts();
  } catch (err) {
    console.error('Charts failed to update', err);
  }
  updateSortArrows();
}

// ---------- filter option lists ----------

function populateMonthFilterOptions() {
  const current = monthFilter.value;
  const months = Array.from(new Set(entries.map(e => entryMonth(e)))).sort().reverse();
  monthFilter.innerHTML = '<option value="all">All months</option>' +
    months.map(m => `<option value="${m}">${formatMonthLabel(m)}</option>`).join('');
  monthFilter.value = months.includes(current) ? current : 'all';
}

function populateUnitFilterOptions() {
  const current = unitFilter.value;
  const units = Array.from(new Set(
    tenants.map(t => t.unit).concat(entries.map(e => e.unit)).filter(Boolean)
  )).sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
  unitFilter.innerHTML = '<option value="all">All units</option>' +
    units.map(u => `<option value="${u}">${u}</option>`).join('');
  unitFilter.value = units.includes(current) ? current : 'all';
}

function getUnpaidMonthOptionsList() {
  const set = new Set();
  const now = new Date();
  for (let i = 0; i < 6; i++) {
    set.add(monthKeyFromDate(new Date(now.getFullYear(), now.getMonth() - i, 1)));
  }
  entries.forEach(e => set.add(entryMonth(e)));
  return Array.from(set).sort().reverse();
}

function populateUnpaidMonthOptions() {
  const current = unpaidMonthSelect.value;
  const months = getUnpaidMonthOptionsList();
  unpaidMonthSelect.innerHTML = months.map(m => `<option value="${m}">${formatMonthLabel(m)}</option>`).join('');
  unpaidMonthSelect.value = months.includes(current) ? current : monthKeyFromDate(now());
}

function now() { return new Date(); }

function billedTenants(month) {
  return sortedTenants().filter(t => t.active && (!t.moveIn || monthKey(t.moveIn) <= month));
}

function renderUnpaidTracker() {
  const month = unpaidMonthSelect.value || monthKeyFromDate(now());
  const totals = monthTotals();

  const rows = billedTenants(month).map(t => {
    const c = chargeFor(t.name, month);
    const due = chargeTotal(c);
    const paid = totals[chargeKey(t.name, month)] || 0;
    return { t, c, due, paid, remaining: due - paid };
  });
  rows.sort((a, b) => (b.remaining > 0) - (a.remaining > 0)); // who still owes comes first

  const list = document.getElementById('unpaidList');
  list.innerHTML = rows.map(r => {
    const { t, c, due, paid, remaining } = r;
    const parts = [`Rent ${money(c.rent)}`];
    if (c.water) parts.push(`Water ${money(c.water)}`);
    if (c.electricity) parts.push(`Electricity ${money(c.electricity)}`);
    if (c.deposit) parts.push(`Deposit ${money(c.deposit)}`);

    const stamp = remaining <= 0 ? { label: 'Paid', cls: 'paid' }
      : paid > 0 ? { label: 'Partial', cls: 'partial' }
      : { label: 'Due', cls: 'due' };
    const status = remaining <= 0 ? `${money(paid)} paid in full`
      : paid > 0 ? `${money(paid)} paid, ${money(remaining)} still due`
      : `${money(remaining)} due`;

    return `
    <li class="bill-row ${remaining <= 0 ? 'is-paid' : ''}" data-name="${escapeHTML(t.name)}" data-month="${month}">
      <div class="bill-main">
        <div class="unpaid-name">${escapeHTML(t.name)} <span class="stamp ${stamp.cls}">${stamp.label}</span></div>
        <div class="unpaid-meta">${escapeHTML(t.unit)} &middot; ${parts.join(' &middot; ')}</div>
        <div class="unpaid-meta">${status}</div>
      </div>
      ${remaining > 0 ? '<div class="row-actions"><button class="icon-btn edit" data-act="log">Log payment</button></div>' : ''}
    </li>`;
  }).join('');

  const unpaidEmpty = document.getElementById('unpaidEmptyState');
  unpaidEmpty.textContent = Object.keys(tenantRents).length === 0
    ? 'No tenants yet. Add one in the Tenants section.'
    : 'No tenants were living here yet in this month.';
  unpaidEmpty.style.display = rows.length === 0 ? 'block' : 'none';
}

function handleBillAction(e) {
  const btn = e.target.closest('button[data-act]');
  if (!btn || btn.dataset.act !== 'log') return;
  const li = btn.closest('li');
  logPaymentFor(li.dataset.name, li.dataset.month);
}

document.getElementById('unpaidList').addEventListener('click', handleBillAction);

// ---------- CSV export ----------

function csvEscape(val) {
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

function exportCSV() {
  const list = getFilteredSortedEntries();
  if (list.length === 0) {
    alert('No entries to export in the current view.');
    return;
  }
  const header = ['Name', 'Unit', 'Paid', 'Due', 'Balance', 'Status', 'For month', 'Date'];
  const rows = list.map(e => [e.name, e.unit, e.paid, e.due, e.balance, stampFor(e).label, entryMonth(e), e.date]);
  const csv = [header, ...rows].map(r => r.map(csvEscape).join(',')).join('\n');

  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tenant-ledger-${todayStr}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

document.getElementById('exportBtn').addEventListener('click', exportCSV);

// ---------- data change orchestration ----------

function renderWelcome() {
  const card = document.getElementById('welcomeCard');
  card.hidden = entries.length > 0;
  if (entries.length > 0) return;
  const count = Object.keys(tenantRents).length;
  document.getElementById('welcomeTenantsTitle').textContent =
    count === 0 ? 'Add your first tenant' : 'Check your tenants';
  document.getElementById('welcomeTenantsText').textContent = count === 0
    ? 'Add a name, unit and monthly rent so you can record payments.'
    : `${count} tenant${count === 1 ? '' : 's'} set up. Add, edit or remove them any time.`;
  document.getElementById('welcomeTenantsBtn').textContent =
    count === 0 ? 'Add a tenant' : 'Review tenants';
}

function onDataChanged() {
  renderWelcome();
  populateTenantSelect();
  renderTenantsList();
  populateMonthFilterOptions();
  populateUnitFilterOptions();
  populateUnpaidMonthOptions();
  refreshFilteredViews();
  renderUnpaidTracker();
}

// ---------- chart setup ----------

const ctx = document.getElementById('paymentChart').getContext('2d');
const tenantChart = new Chart(ctx, {
  type: 'bar',
  data: {
    labels: [],
    datasets: [{
      label: 'Amount paid (Ksh)',
      data: [],
      backgroundColor: '#b8863c',
      borderRadius: 6
    }]
  },
  options: {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: { y: { beginAtZero: true } }
  }
});

const ctx2 = document.getElementById('comparisonChart').getContext('2d');
const comparisonChart = new Chart(ctx2, {
  type: 'bar',
  data: {
    labels: [],
    datasets: [
      { label: 'Collected (Ksh)', data: [], backgroundColor: '#2f6b4f', borderRadius: 6 },
      { label: 'Amount due (Ksh)', data: [], backgroundColor: '#a23b2e', borderRadius: 6 }
    ]
  },
  options: {
    responsive: true,
    maintainAspectRatio: false,
    scales: { y: { beginAtZero: true } }
  }
});

// ---------- theme (light / dark) ----------

const THEME_KEY = 'tenantLedgerTheme';
const themeToggle = document.getElementById('themeToggle');

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function styleCharts() {
  try {
    Chart.defaults.color = cssVar('--ink-soft');
    Chart.defaults.borderColor = cssVar('--rule');
    tenantChart.data.datasets[0].backgroundColor = cssVar('--gold');
    comparisonChart.data.datasets[0].backgroundColor = cssVar('--paid');
    comparisonChart.data.datasets[1].backgroundColor = cssVar('--due');
    tenantChart.update();
    comparisonChart.update();
  } catch (err) {
    console.warn('Could not restyle charts', err);
  }
}

function applyTheme(theme) {
  if (theme === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
  themeToggle.textContent = theme === 'dark' ? '☀️ Light' : '🌙 Dark';
  styleCharts();
}

themeToggle.addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(THEME_KEY, next); } catch (err) { /* storage blocked, theme just won't be remembered */ }
  applyTheme(next);
});

applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');

// ---------- tenants section ----------

const tenantForm = document.getElementById('tenantManageForm');
const tName = document.getElementById('tName');
const tUnit = document.getElementById('tUnit');
const tRent = document.getElementById('tRent');
const tMoveIn = document.getElementById('tMoveIn');
const tWater = document.getElementById('tWater');
const tDeposit = document.getElementById('tDeposit');
const tElectricity = document.getElementById('tElectricity');
const tSubmit = document.getElementById('tSubmit');
const tCancel = document.getElementById('tCancel');
const tenantFormTitle = document.getElementById('tenantFormTitle');
const tenantError = document.getElementById('tenantError');
const tenantListEl = document.getElementById('tenantList');
const movedOutListEl = document.getElementById('movedOutList');
const movedOutWrap = document.getElementById('movedOutWrap');
let editingTenantId = null;

function showTenantError(msg) {
  tenantError.textContent = msg;
  tenantError.classList.add('visible');
}

function clearTenantError() {
  tenantError.textContent = '';
  tenantError.classList.remove('visible');
}

function tenantHasPayments(name) {
  return entries.some(e => e.name === name);
}

function populateTenantSelect() {
  const current = tenantSelect.value;
  const names = Object.keys(tenantRents);
  tenantSelect.innerHTML = '<option value="">-- Select tenant --</option>' +
    names.map(n => `<option value="${escapeHTML(n)}">${escapeHTML(n)}</option>`).join('');
  if (names.includes(current)) {
    tenantSelect.value = current;
    if (!editingId) {
      unitField.value = tenantUnits[current] || '';
      updateDueDisplay();
    }
  } else if (!editingId) {
    tenantSelect.value = '';
    unitField.value = '';
    updateDueDisplay();
  }
}

function tenantRow(t, buttons) {
  const monthly = [`${money(t.rent)} rent`];
  if (t.water) monthly.push(`${money(t.water)} water`);
  const moveInCosts = [];
  if (t.deposit) moveInCosts.push(`Deposit ${money(t.deposit)}`);
  if (t.electricity) moveInCosts.push(`Electricity ${money(t.electricity)}`);
  const moved = t.moveIn
    ? `Moved in ${new Date(t.moveIn + 'T00:00:00').toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}`
    : '';
  const line3 = [moved, moveInCosts.length ? 'Paid once: ' + moveInCosts.join(' + ') : ''].filter(Boolean).join(' &middot; ');
  return `
    <li>
      <div>
        <div class="unpaid-name">${escapeHTML(t.name)}</div>
        <div class="unpaid-meta">${escapeHTML(t.unit)} &middot; Every month: ${monthly.join(' + ')}</div>
        ${line3 ? `<div class="unpaid-meta">${line3}</div>` : ''}
      </div>
      <div class="row-actions">${buttons}</div>
    </li>`;
}

function renderTenantsList() {
  const all = sortedTenants();
  const current = all.filter(t => t.active);
  const gone = all.filter(t => !t.active);

  tenantListEl.innerHTML = current.map(t => {
    const hasPay = tenantHasPayments(t.name);
    return tenantRow(t, `
      <button class="icon-btn edit" data-act="edit" data-id="${t.id}">Edit</button>
      <button class="icon-btn delete" data-act="${hasPay ? 'moveout' : 'delete'}" data-id="${t.id}">${hasPay ? 'Move out' : 'Delete'}</button>`);
  }).join('');
  document.getElementById('tenantEmptyState').style.display = current.length === 0 ? 'block' : 'none';

  movedOutWrap.hidden = gone.length === 0;
  movedOutListEl.innerHTML = gone.map(movedOutRow).join('');
}

function resetTenantForm() {
  tenantForm.reset();
  tMoveIn.value = todayStr; // new tenants usually move in today
}

function tenantsChanged() {
  saveTenants();
  rebuildTenantMaps();
  onDataChanged();
}

function exitTenantEdit() {
  editingTenantId = null;
  tSubmit.textContent = 'Add tenant';
  tenantFormTitle.textContent = 'Add a tenant';
  tCancel.hidden = true;
}

function handleTenantAction(e) {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const t = tenants.find(x => x.id === btn.dataset.id);
  if (!t) return;
  const act = btn.dataset.act;

  if (act === 'edit') {
    editingTenantId = t.id;
    tName.value = t.name;
    tUnit.value = t.unit;
    tRent.value = t.rent;
    tWater.value = t.water || '';
    tDeposit.value = t.deposit || '';
    tElectricity.value = t.electricity || '';
    tMoveIn.value = t.moveIn || '';
    tSubmit.textContent = 'Update tenant';
    tenantFormTitle.textContent = 'Edit tenant';
    tCancel.hidden = false;
    clearTenantError();
    tenantForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
    tName.focus();
  } else if (act === 'moveout') {
    openSettlement(t);
  } else if (act === 'delete') {
    if (!confirm(`Delete ${t.name}? They have no payments recorded, so nothing else is affected.`)) return;
    tenants = tenants.filter(x => x.id !== t.id);
    if (editingTenantId === t.id) { exitTenantEdit(); resetTenantForm(); }
    tenantsChanged();
  } else if (act === 'restore') {
    const clash = tenants.find(x => x.active && x.unit.toLowerCase() === t.unit.toLowerCase());
    if (clash) {
      alert(`Unit ${t.unit} now belongs to ${clash.name}. Change one of them first.`);
      return;
    }
    t.active = true;
    delete t.settlement;
    delete t.movedOutOn;
    tenantsChanged();
  }
}

tenantListEl.addEventListener('click', handleTenantAction);
movedOutListEl.addEventListener('click', handleTenantAction);

tenantForm.addEventListener('submit', function (e) {
  e.preventDefault();
  clearTenantError();

  const name = tName.value.trim().replace(/\s+/g, ' ');
  const unit = tUnit.value.trim();
  const rent = parseFloat(tRent.value);

  if (!name) { showTenantError('Please enter the tenant\u2019s name.'); return; }
  if (!unit) { showTenantError('Please enter the unit, for example E1.'); return; }
  if (isNaN(rent) || rent <= 0) { showTenantError('Enter a monthly rent above 0.'); return; }

  const water = tWater.value.trim() === '' ? 0 : parseFloat(tWater.value);
  const deposit = tDeposit.value.trim() === '' ? 0 : parseFloat(tDeposit.value);
  const electricity = tElectricity.value.trim() === '' ? 0 : parseFloat(tElectricity.value);
  const moveIn = tMoveIn.value;
  if (isNaN(water) || water < 0) { showTenantError('Water should be 0 or more.'); return; }
  if (isNaN(deposit) || deposit < 0) { showTenantError('Deposit should be 0 or more.'); return; }
  if (isNaN(electricity) || electricity < 0) { showTenantError('Electricity should be 0 or more.'); return; }
  if ((deposit > 0 || electricity > 0) && !moveIn) { showTenantError('Add the move-in date so the app knows which month the deposit and electricity are for.'); return; }

  const sameName = tenants.find(t => t.name.toLowerCase() === name.toLowerCase() && t.id !== editingTenantId);
  if (sameName) {
    showTenantError(sameName.active
      ? `There is already a tenant called ${sameName.name}.`
      : `${sameName.name} is in the Moved out list. Use Restore there instead.`);
    return;
  }
  const unitClash = tenants.find(t => t.active && t.unit.toLowerCase() === unit.toLowerCase() && t.id !== editingTenantId);
  if (unitClash) {
    showTenantError(`Unit ${unit} already belongs to ${unitClash.name}.`);
    return;
  }

  if (editingTenantId) {
    const t = tenants.find(x => x.id === editingTenantId);
    if (t) {
      const oldName = t.name;
      t.name = name;
      t.unit = unit;
      t.rent = rent;
      t.water = water;
      t.deposit = deposit;
      t.electricity = electricity;
      t.moveIn = moveIn;
      if (oldName !== name) {
        // keep their payment history attached to the new name
        entries.forEach(en => { if (en.name === oldName) en.name = name; });
        saveEntries();
        Object.keys(charges).forEach(k => {
          if (k.startsWith(oldName + '|')) {
            charges[name + k.slice(oldName.length)] = charges[k];
            delete charges[k];
          }
        });
        saveCharges();
      }
    }
    exitTenantEdit();
  } else {
    tenants.push({ id: 't' + Date.now(), name, unit, rent, water, deposit, electricity, moveIn, active: true });
  }

  resetTenantForm();
  tenantsChanged();
});

tCancel.addEventListener('click', function () {
  exitTenantEdit();
  resetTenantForm();
  clearTenantError();
});

// ---------- move-out settlement ----------

const settleDialog = document.getElementById('settleDialog');
const settleForm = document.getElementById('settleForm');
const settleTitle = document.getElementById('settleTitle');
const settleSub = document.getElementById('settleSub');
const settleError = document.getElementById('settleError');
const sDeposit = document.getElementById('sDeposit');
const sElecHeld = document.getElementById('sElecHeld');
const sElecBill = document.getElementById('sElecBill');
const sDate = document.getElementById('sDate');
const sDeductions = document.getElementById('sDeductions');
const sResult = document.getElementById('sResult');
const sOwing = document.getElementById('sOwing');
let settlingTenantId = null;

function niceDate(str) {
  return new Date(str + 'T00:00:00').toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
}

function numOf(input) {
  const v = parseFloat(input.value);
  return isNaN(v) ? 0 : v;
}

function showSettleError(msg) {
  settleError.textContent = msg;
  settleError.classList.add('visible');
}

function clearSettleError() {
  settleError.textContent = '';
  settleError.classList.remove('visible');
}

// Unpaid rent and bills for a tenant (months on record, plus this month)
function tenantOwing(name) {
  const totals = monthTotals();
  const months = new Set(
    Object.keys(charges).filter(k => k.startsWith(name + '|')).map(k => k.slice(name.length + 1))
  );
  const t = tenantByName(name);
  const current = monthKeyFromDate(new Date());
  if (t && (!t.moveIn || monthKey(t.moveIn) <= current)) months.add(current);
  let owed = 0;
  months.forEach(m => {
    owed += Math.max(chargeTotal(chargeFor(name, m)) - (totals[chargeKey(name, m)] || 0), 0);
  });
  return owed;
}

function deductionRowHTML(note, amount) {
  return `
    <li class="deduction-row">
      <input type="text" class="d-note" placeholder="e.g. Repainting" value="${escapeHTML(note || '')}" autocomplete="off">
      <input type="number" class="d-amt" min="0" step="1" inputmode="numeric" placeholder="Ksh" value="${amount || ''}">
      <button type="button" class="icon-btn delete d-del" aria-label="Remove this deduction">&times;</button>
    </li>`;
}

function readDeductions() {
  return [...sDeductions.querySelectorAll('li')]
    .map(li => ({
      note: li.querySelector('.d-note').value.trim(),
      amount: parseFloat(li.querySelector('.d-amt').value)
    }))
    .filter(d => d.note || !isNaN(d.amount));
}

function settlementLines(held, bill, deds, result) {
  return `
    <div class="settle-line"><span>Money you are holding</span><span>${money(held)}</span></div>
    <div class="settle-line"><span>Final electricity bill</span><span>- ${money(bill)}</span></div>
    <div class="settle-line"><span>Other deductions</span><span>- ${money(deds)}</span></div>
    <div class="settle-total ${result < 0 ? 'owes' : 'refund'}">
      <span>${result < 0 ? 'Tenant still owes you' : 'Refund to tenant'}</span>
      <span>${money(Math.abs(result))}</span>
    </div>`;
}

function updateSettlement() {
  const held = numOf(sDeposit) + numOf(sElecHeld);
  const bill = numOf(sElecBill);
  const deds = readDeductions().reduce((sum, d) => sum + (isNaN(d.amount) ? 0 : d.amount), 0);
  sResult.innerHTML = settlementLines(held, bill, deds, held - bill - deds);
}

function openSettlement(t) {
  settlingTenantId = t.id;
  settleTitle.textContent = 'Move out: ' + t.name;
  settleSub.textContent = 'Unit ' + t.unit;
  clearSettleError();
  sDeposit.value = t.deposit || '';
  sElecHeld.value = t.electricity || '';
  sElecBill.value = '';
  sDate.value = todayStr;
  sDeductions.innerHTML = deductionRowHTML();
  const owed = tenantOwing(t.name);
  sOwing.hidden = owed <= 0;
  sOwing.textContent = owed > 0
    ? `Heads up: ${t.name} still owes ${money(owed)} in unpaid rent or bills. Your agreement says the deposit cannot be used to pay rent, so this is not taken off the refund above. Collect it separately.`
    : '';
  updateSettlement();
  settleDialog.showModal();
}

settleForm.addEventListener('input', updateSettlement);

sDeductions.addEventListener('click', e => {
  const del = e.target.closest('.d-del');
  if (!del) return;
  del.closest('li').remove();
  updateSettlement();
});

document.getElementById('sAddDeduction').addEventListener('click', () => {
  sDeductions.insertAdjacentHTML('beforeend', deductionRowHTML());
  const notes = sDeductions.querySelectorAll('.d-note');
  notes[notes.length - 1].focus();
});

document.getElementById('sCancel').addEventListener('click', () => settleDialog.close());

settleForm.addEventListener('submit', e => {
  e.preventDefault();
  clearSettleError();
  const t = tenants.find(x => x.id === settlingTenantId);
  if (!t) { settleDialog.close(); return; }

  const deposit = numOf(sDeposit);
  const electricityHeld = numOf(sElecHeld);
  const electricityBill = numOf(sElecBill);
  if (deposit < 0 || electricityHeld < 0 || electricityBill < 0) {
    showSettleError('Amounts cannot be negative.');
    return;
  }
  if (!sDate.value) { showSettleError('Pick the move-out date.'); return; }

  const deductions = [];
  for (const d of readDeductions()) {
    if (isNaN(d.amount)) { showSettleError(`Add an amount for \u201c${d.note}\u201d, or remove that line.`); return; }
    if (d.amount < 0) { showSettleError('Deduction amounts cannot be negative.'); return; }
    if (d.amount === 0) continue;
    deductions.push({ note: d.note || 'Deduction', amount: d.amount });
  }

  const dedTotal = deductions.reduce((sum, d) => sum + d.amount, 0);
  t.active = false;
  t.movedOutOn = sDate.value;
  t.settlement = {
    date: sDate.value,
    deposit,
    electricityHeld,
    electricityBill,
    deductions,
    refund: deposit + electricityHeld - electricityBill - dedTotal
  };

  if (editingTenantId === t.id) { exitTenantEdit(); resetTenantForm(); }
  settlingTenantId = null;
  settleDialog.close();
  tenantsChanged();
});

function movedOutRow(t) {
  const s = t.settlement;
  let details;
  if (s) {
    const dedTotal = s.deductions.reduce((sum, d) => sum + d.amount, 0);
    const itemised = s.deductions.map(d =>
      `<div class="settle-line sub"><span>${escapeHTML(d.note)}</span><span>- ${money(d.amount)}</span></div>`).join('');
    details = `
      <div class="unpaid-meta">Moved out ${niceDate(s.date)} &middot; ${s.refund >= 0 ? 'Refund ' + money(s.refund) : 'Owes ' + money(-s.refund)}</div>
      <details class="settle-details">
        <summary>See breakdown</summary>
        <div class="settle-line"><span>Deposit held</span><span>${money(s.deposit)}</span></div>
        <div class="settle-line"><span>Electricity held</span><span>${money(s.electricityHeld)}</span></div>
        <div class="settle-line"><span>Final electricity bill</span><span>- ${money(s.electricityBill)}</span></div>
        ${itemised}
        <div class="settle-total ${s.refund < 0 ? 'owes' : 'refund'}">
          <span>${s.refund < 0 ? 'Tenant owed you' : 'Refund to tenant'}</span>
          <span>${money(Math.abs(s.refund))}</span>
        </div>
      </details>`;
  } else {
    details = `<div class="unpaid-meta">${money(t.rent)} / month</div>`;
  }
  return `
    <li class="bill-row">
      <div class="bill-main">
        <div class="unpaid-name">${escapeHTML(t.name)}</div>
        <div class="unpaid-meta">${escapeHTML(t.unit)}</div>
        ${details}
      </div>
      <div class="row-actions"><button class="icon-btn edit" data-act="restore" data-id="${t.id}">Restore</button></div>
    </li>`;
}

// ---------- phone sort dropdown ----------

const sortSelect = document.getElementById('sortSelect');
sortSelect.addEventListener('change', () => {
  const [key, dir] = sortSelect.value.split(':');
  sortState = { key, dir };
  renderTable();
  updateSortArrows();
});

// ---------- sidebar highlight follows the page ----------

const navLinks = document.querySelectorAll('.sidebar nav a');
const spyTargets = ['top', 'unpaid', 'add-payment', 'records', 'reports', 'tenants']
  .map(id => document.getElementById(id));
let spyQueued = false;

function updateActiveNav() {
  spyQueued = false;
  const probe = window.innerHeight * 0.35;
  let current = 0;
  spyTargets.forEach((el, i) => {
    if (el.getBoundingClientRect().top <= probe) current = i;
  });
  const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
  if (atBottom) current = spyTargets.length - 1;
  navLinks.forEach((a, i) => a.classList.toggle('active', i === current));
}

function queueNavUpdate() {
  if (spyQueued) return;
  spyQueued = true;
  requestAnimationFrame(updateActiveNav);
}

window.addEventListener('scroll', queueNavUpdate, { passive: true });
window.addEventListener('resize', queueNavUpdate);

// ---------- hooks used by cloud.js ----------

function normalizeTenant(t) {
  return { water: 0, deposit: 0, electricity: 0, moveIn: '', ...t };
}

window.LedgerApp = {
  getData() {
    return { tenants, entries, charges };
  },

  // Does this device hold anything beyond the starting list of tenants?
  hasLocalData() {
    const starting = JSON.stringify(DEFAULT_TENANTS.map(normalizeTenant));
    return entries.length > 0 || Object.keys(charges).length > 0 || JSON.stringify(tenants) !== starting;
  },

  freshData() {
    return { tenants: DEFAULT_TENANTS.map(normalizeTenant), entries: [], charges: {} };
  },

  // Fill the app from the cloud copy
  setData(d) {
    cloudSuppressed = true;
    try {
      tenants = (Array.isArray(d.tenants) ? d.tenants : DEFAULT_TENANTS).map(normalizeTenant);
      entries = Array.isArray(d.entries) ? d.entries : [];
      charges = d.charges && typeof d.charges === 'object' && !Array.isArray(d.charges) ? d.charges : {};
      try {
        localStorage.setItem(TENANTS_KEY, JSON.stringify(tenants));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
        localStorage.setItem(CHARGES_KEY, JSON.stringify(charges));
      } catch (err) { /* storage blocked: the cloud copy is still the real one */ }
      rebuildTenantMaps();
      migrateCharges();
      onDataChanged();
    } finally {
      cloudSuppressed = false;
    }
  },

  setStatus(text) {
    document.getElementById('savedIndicator').textContent = text;
  },

  clearLocal() {
    [TENANTS_KEY, STORAGE_KEY, CHARGES_KEY].forEach(k => {
      try { localStorage.removeItem(k); } catch (err) { /* ignore */ }
    });
  }
};

// ---------- initial render ----------

resetTenantForm();
populateForMonthSelect();
renderWelcome();
populateTenantSelect();
renderTenantsList();
populateMonthFilterOptions();
populateUnitFilterOptions();
populateUnpaidMonthOptions();
refreshFilteredViews();
renderUnpaidTracker();
if (entries.length) {
  updateSavedIndicator('Loaded saved data');
} else {
  document.getElementById('savedIndicator').textContent = 'Nothing saved yet';
}
updateActiveNav();
