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

const todayStr = new Date().toISOString().slice(0, 10);
paymentDate.max = todayStr;

document.getElementById('todayDate').textContent = new Date().toLocaleDateString('en-KE', {
  day: 'numeric', month: 'long', year: 'numeric'
});

// ---------- helpers ----------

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
  let list = entries.slice();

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
      <td>${escapeHTML(entry.name)}</td>
      <td>${escapeHTML(entry.unit || '—')}</td>
      <td class="amount">Ksh ${entry.paid.toLocaleString()}</td>
      <td class="amount">Ksh ${entry.rent.toLocaleString()}</td>
      <td class="amount">Ksh ${entry.balance.toLocaleString()}</td>
      <td><span class="stamp ${stamp.cls}">${stamp.label}</span></td>
      <td>${entry.date}</td>
      <td>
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
  const outstanding = list.reduce((sum, e) => sum + Math.max(e.balance, 0), 0);

  document.getElementById('statCollected').textContent = `Ksh ${collected.toLocaleString()}`;
  document.getElementById('statOutstanding').textContent = `Ksh ${outstanding.toLocaleString()}`;
  document.getElementById('statCount').textContent = list.length;
}

function renderCharts() {
  const list = getFilteredSortedEntries();

  tenantChart.data.labels = list.map(e => e.name);
  tenantChart.data.datasets[0].data = list.map(e => e.paid);
  tenantChart.update();
  document.getElementById('chartEmpty1').classList.toggle('visible', list.length === 0);

  const byTenant = {};
  list.forEach(e => {
    if (!byTenant[e.name]) byTenant[e.name] = { paid: 0, rent: e.rent };
    byTenant[e.name].paid += e.paid;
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
  renderCharts();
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
  const paidNames = new Set(
    entries.filter(e => monthKey(e.date) === targetMonth).map(e => e.name)
  );
  const unpaidNames = Object.keys(tenantRents).filter(n => !paidNames.has(n));

  const list = document.getElementById('unpaidList');
  list.innerHTML = unpaidNames.map(n => `
    <li>
      <div>
        <div class="unpaid-name">${escapeHTML(n)}</div>
        <div class="unpaid-meta">${escapeHTML(tenantUnits[n] || '')} &middot; Ksh ${tenantRents[n].toLocaleString()} due</div>
      </div>
      <button class="icon-btn edit log-payment-btn" data-name="${escapeHTML(n)}">Log payment</button>
    </li>
  `).join('');

  document.getElementById('unpaidEmptyState').style.display = unpaidNames.length === 0 ? 'block' : 'none';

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
      backgroundColor: '#b8863c'
    }]
  },
  options: {
    responsive: true,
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
      { label: 'Collected (Ksh)', data: [], backgroundColor: '#2f6b4f' },
      { label: 'Rent due (Ksh)', data: [], backgroundColor: '#a23b2e' }
    ]
  },
  options: {
    responsive: true,
    scales: { y: { beginAtZero: true } }
  }
});

// ---------- initial render ----------

populateMonthFilterOptions();
populateUnitFilterOptions();
populateUnpaidMonthOptions();
refreshFilteredViews();
renderUnpaidTracker();
updateSavedIndicator(entries.length ? 'Loaded saved data' : 'No saved data yet');
