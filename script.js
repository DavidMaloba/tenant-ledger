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

const STORAGE_KEY = 'tenantLedgerEntries';

// Fixed monthly rent & unit per tenant
const tenantRents = {
  "Alex Kipkoech": 11000,
  "Faith Atieno": 12000,
  "Kevin Otieno": 15000,
  "Linda Wambui": 14000,
  "Zacheus Mabeto": 14000,
  "Alex Nyongesa": 13000,
  "Acholi Nyabuto": 14000,
  "Malesa Nyongesa": 13000
};

const tenantUnits = {
  "Alex Kipkoech": "A1",
  "Faith Atieno": "A2",
  "Kevin Otieno": "B1",
  "Linda Wambui": "B2",
  "Zacheus Mabeto": "C1",
  "Alex Nyongesa": "C2",
  "Acholi Nyabuto": "D1",
  "Malesa Nyongesa": "D2"
};

let entries = loadEntries();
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

// Total paid per tenant per month, across ALL entries
function monthTotals() {
  const totals = {};
  entries.forEach(e => {
    const k = e.name + '|' + monthKey(e.date);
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
    const k = e.name + '|' + monthKey(e.date);
    running[k] = (running[k] || 0) + e.paid;
    return { ...e, balance: e.rent - running[k] };
  });
}

function monthKey(dateStr) {
  return dateStr ? dateStr.slice(0, 7) : '';
}

function monthKeyFromDate(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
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
  const rent = tenantRents[this.value] || '';
  unitField.value = tenantUnits[this.value] || '';
  monthlyRent.value = rent;
});

// ---------- form submit (add or edit) ----------

form.addEventListener('submit', function (e) {
  e.preventDefault();
  clearFormError();

  const name = tenantSelect.value;
  const paidRaw = amountPaid.value;
  const paid = parseFloat(paidRaw);
  const rent = parseFloat(monthlyRent.value) || 0;
  const date = paymentDate.value;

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
    balance: rent - paid,
    date,
    unit: tenantUnits[name] || ''
  };

  if (editingId) {
    const idx = entries.findIndex(en => en.id === editingId);
    if (idx > -1) entries[idx] = { ...entries[idx], ...record };
    exitEditMode();
  } else {
    entries.push({ id: Date.now().toString(), ...record });
  }

  saveEntries();
  onDataChanged();

  form.reset();
  unitField.value = '';
  monthlyRent.value = '';
});

cancelEditBtn.addEventListener('click', function () {
  exitEditMode();
  form.reset();
  unitField.value = '';
  monthlyRent.value = '';
  clearFormError();
});

function startEdit(id) {
  const entry = entries.find(en => en.id === id);
  if (!entry) return;

  editingId = id;
  tenantSelect.value = entry.name;
  unitField.value = entry.unit || tenantUnits[entry.name] || '';
  monthlyRent.value = entry.rent;
  amountPaid.value = entry.paid;
  paymentDate.value = entry.date;

  submitBtn.textContent = 'Update entry';
  formTitle.textContent = 'Edit tenant entry';
  cancelEditBtn.hidden = false;
  clearFormError();

  document.getElementById('add-tenant').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function exitEditMode() {
  editingId = null;
  submitBtn.textContent = 'Record entry';
  formTitle.textContent = 'Add tenant entry';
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
    form.reset();
  }
  saveEntries();
  updateSavedIndicator('Entry removed');
  onDataChanged();
}

function logPaymentFor(name) {
  tenantSelect.value = name;
  tenantSelect.dispatchEvent(new Event('change'));
  paymentDate.value = todayStr;
  document.getElementById('add-tenant').scrollIntoView({ behavior: 'smooth', block: 'start' });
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
  if (month !== 'all') list = list.filter(e => monthKey(e.date) === month);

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
      <td class="amount" data-label="Rent">Ksh ${entry.rent.toLocaleString()}</td>
      <td class="amount" data-label="Balance">Ksh ${entry.balance.toLocaleString()}</td>
      <td data-label="Status"><span class="stamp ${stamp.cls}">${stamp.label}</span></td>
      <td data-label="Date">${entry.date}</td>
      <td class="actions-cell">
        <div class="row-actions">
          <button class="icon-btn edit" data-id="${entry.id}">Edit</button>
          <button class="icon-btn delete" data-id="${entry.id}">Remove</button>
        </div>
      </td>
    `;
  });

  document.getElementById('emptyState').style.display = list.length === 0 ? 'block' : 'none';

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
    const k = e.name + '|' + monthKey(e.date);
    if (seen.has(k)) return;
    seen.add(k);
    const remaining = Math.max(e.rent - totals[k], 0);
    outstanding += remaining;
    totalDue += e.rent;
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
    const mk = e.name + '|' + monthKey(e.date);
    if (!monthsSeen.has(mk)) {
      monthsSeen.add(mk);
      byTenant[e.name].rent += e.rent; // rent due once per month, not once per payment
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
  const months = Array.from(new Set(entries.map(e => monthKey(e.date)))).sort().reverse();
  monthFilter.innerHTML = '<option value="all">All months</option>' +
    months.map(m => `<option value="${m}">${formatMonthLabel(m)}</option>`).join('');
  monthFilter.value = months.includes(current) ? current : 'all';
}

function populateUnitFilterOptions() {
  const current = unitFilter.value;
  const units = Array.from(new Set(Object.values(tenantUnits))).sort();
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
  entries.forEach(e => set.add(monthKey(e.date)));
  return Array.from(set).sort().reverse();
}

function populateUnpaidMonthOptions() {
  const current = unpaidMonthSelect.value;
  const months = getUnpaidMonthOptionsList();
  unpaidMonthSelect.innerHTML = months.map(m => `<option value="${m}">${formatMonthLabel(m)}</option>`).join('');
  unpaidMonthSelect.value = months.includes(current) ? current : monthKeyFromDate(now());
}

function now() { return new Date(); }

function renderUnpaidTracker() {
  const targetMonth = unpaidMonthSelect.value || monthKeyFromDate(now());
  const totals = monthTotals();
  const owing = Object.keys(tenantRents)
    .map(n => {
      const paid = totals[n + '|' + targetMonth] || 0;
      return { name: n, paid, remaining: tenantRents[n] - paid };
    })
    .filter(x => x.remaining > 0);

  const list = document.getElementById('unpaidList');
  list.innerHTML = owing.map(x => `
    <li>
      <div>
        <div class="unpaid-name">${escapeHTML(x.name)}</div>
        <div class="unpaid-meta">${escapeHTML(tenantUnits[x.name] || '')} &middot; ${
          x.paid > 0
            ? `Ksh ${x.paid.toLocaleString()} paid, Ksh ${x.remaining.toLocaleString()} still due`
            : `Ksh ${x.remaining.toLocaleString()} due`
        }</div>
      </div>
      <button class="icon-btn edit log-payment-btn" data-name="${escapeHTML(x.name)}">Log payment</button>
    </li>
  `).join('');

  document.getElementById('unpaidEmptyState').style.display = owing.length === 0 ? 'block' : 'none';

  list.querySelectorAll('.log-payment-btn').forEach(btn => {
    btn.addEventListener('click', () => logPaymentFor(btn.dataset.name));
  });
}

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
  const header = ['Name', 'Unit', 'Paid', 'Rent', 'Balance', 'Status', 'Date'];
  const rows = list.map(e => [e.name, e.unit, e.paid, e.rent, e.balance, stampFor(e).label, e.date]);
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

function onDataChanged() {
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
      { label: 'Rent due (Ksh)', data: [], backgroundColor: '#a23b2e', borderRadius: 6 }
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
const spyTargets = ['top', 'add-tenant', 'unpaid', 'records', 'reports']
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

// ---------- initial render ----------

populateMonthFilterOptions();
populateUnitFilterOptions();
populateUnpaidMonthOptions();
refreshFilteredViews();
renderUnpaidTracker();
updateSavedIndicator(entries.length ? 'Loaded saved data' : 'No saved data yet');
updateActiveNav();
