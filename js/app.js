let currentType = null;
let toastTimer = null;
let bgCompanySuggestionsPromise = null;

document.addEventListener('DOMContentLoaded', () => {
  loadBGCompanySuggestions();
  document.getElementById('n-company')?.addEventListener('focus', loadBGCompanySuggestions);
});

function loadBGCompanySuggestions() {
  const input = document.getElementById('n-company');
  const list = document.getElementById('bg-company-suggestions');
  const status = document.getElementById('bg-company-suggestion-status');
  if (!input || !list || !CONFIG.APPS_SCRIPT_URL) return;
  if (list.options.length) return Promise.resolve();
  if (bgCompanySuggestionsPromise) return bgCompanySuggestionsPromise;

  if (status) status.textContent = 'Company suggestions are loading…';
  bgCompanySuggestionsPromise = fetchSheetData(CONFIG.TABS.new).then(result => {
    if (result?.error) throw new Error(result.error);
    if (!Array.isArray(result?.data)) throw new Error('The BG Register did not return data.');

    const names = new Map();
    result.data.slice(1).forEach(row => {
      const name = String(row?.[1] ?? '').trim();
      if (name && !names.has(name.toLocaleLowerCase())) {
        names.set(name.toLocaleLowerCase(), name);
      }
    });

    list.replaceChildren(...Array.from(names.values()).map(name => {
      const option = document.createElement('option');
      option.value = name;
      return option;
    }));
    if (status) {
      status.textContent = names.size
        ? `${names.size} company name${names.size === 1 ? '' : 's'} available; type to see matches.`
        : 'No company names found in the BG Register.';
    }
  }).catch(error => {
    console.warn('Could not load BG company suggestions:', error);
    if (status) status.textContent = 'Could not load suggestions. Check your connection or Apps Script access, then focus here to retry.';
    bgCompanySuggestionsPromise = null;
  });

  return bgCompanySuggestionsPromise;
}

function fetchSheetData(tabName) {
  return new Promise((resolve, reject) => {
    const callbackName = `bgCompanies_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const script = document.createElement('script');
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out loading ${tabName}`));
    }, 20000);

    function cleanup() {
      window.clearTimeout(timeout);
      delete window[callbackName];
      script.remove();
    }

    window[callbackName] = result => {
      cleanup();
      resolve(result);
    };
    script.onerror = () => {
      cleanup();
      reject(new Error(`Failed to load ${tabName}`));
    };
    script.src = `${CONFIG.APPS_SCRIPT_URL}?tab=${encodeURIComponent(tabName)}&callback=${callbackName}`;
    document.head.appendChild(script);
  });
}

async function verifySheetWrite(tabName, rowData, action) {
  const retryDelays = [500, 1200, 2500];
  const normalize = value => {
    const text = String(value ?? '').trim();
    const dmy = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
    const isoDate = text.match(/^(\d{4}-\d{2}-\d{2})(?:T.*)?$/);
    return isoDate ? isoDate[1] : text;
  };
  const expectedCompany = normalize(rowData[1]).toLocaleLowerCase();

  for (let attempt = 0; attempt < retryDelays.length; attempt += 1) {
    await new Promise(resolve => window.setTimeout(resolve, retryDelays[attempt]));

    try {
      const result = await fetchSheetData(tabName);
      if (!Array.isArray(result?.data)) continue;

      const rows = result.data.slice(1);
      const matchesRowValues = row => rowData.slice(1).every((value, index) =>
        normalize(row[index + 1]) === normalize(value)
      );

      if (action === 'updateCompany') {
        const companyRows = rows.filter(row =>
          normalize(row[1]).toLocaleLowerCase() === expectedCompany
        );
        const updatedExistingRow = companyRows.some(row =>
          rowData.slice(2).every((value, index) => normalize(row[index + 2]) === normalize(value))
        );
        if (updatedExistingRow || rows.some(matchesRowValues)) return true;
      } else if (rows.some(matchesRowValues)) {
        return true;
      }
    } catch (error) {
      console.warn(`Could not verify the write to ${tabName}:`, error);
    }
  }

  return false;
}

/* STEP 1 — Select letter type */
function selectType(type) {
  currentType = type;

  document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
  document.querySelector(`[data-type="${type}"]`).classList.add('active');

  const titles = {
    new:       'New BG — fill in details',
    extension: 'BG Extension — fill in details',
    releasing: 'BG Releasing — fill in details'
  };
  document.getElementById('form-title').textContent = titles[type];

  // Hide all sub-forms, show the right one
  ['new', 'extension', 'releasing'].forEach(t => {
    document.getElementById(`form-${t}`).classList.add('hidden');
  });
  document.getElementById(`form-${type}`).classList.remove('hidden');

  // Seed one empty row for table letters
  if (type === 'extension' && document.getElementById('ext-rows').children.length === 0) addExtRow();
  if (type === 'releasing' && document.getElementById('rel-rows').children.length === 0) addRelRow();

  document.getElementById('step-form').classList.remove('hidden');
  document.getElementById('step-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/*
   DYNAMIC ROWS — Extension
   Columns: CUSDEC No. | BG No. | Prior Expiry Date | Amount (Rs.)
 */
function addExtRow() {
  const wrap = document.getElementById('ext-rows');

  // Build table header once
  if (!wrap.querySelector('table')) {
    const tbl = document.createElement('table');
    tbl.className = 'row-table';
    tbl.innerHTML = `
      <thead>
        <tr>
          <th>#</th>
          <th>CUSDEC No.</th>
          <th>BG No.</th>
          <th>Prior expiry date</th>
          <th>Amount (Rs.)</th>
          <th></th>
        </tr>
      </thead>
      <tbody></tbody>`;
    wrap.appendChild(tbl);
  }

  const tbody = wrap.querySelector('tbody');
  const n = tbody.children.length + 1;
  const tr = document.createElement('tr');
  tr.innerHTML = `
    <td class="row-num">${n}</td>
    <td><input type="text"  placeholder="S-52284" /></td>
    <td><input type="text"  placeholder="25123BG00331" /></td>
    <td><input type="date" /></td>
    <td><input type="text"  placeholder="2,258,618.00" /></td>
    <td><button class="btn-del" onclick="removeRow(this)" title="Remove row">×</button></td>`;
  tbody.appendChild(tr);
}

/* 
   DYNAMIC ROWS — Releasing
   Columns: CUSDEC No. | CUSDEC Date | BG Amount (Rs.) & Validity Date | Amount (Rs.)
 */
function addRelRow() {
  const wrap = document.getElementById('rel-rows');

  if (!wrap.querySelector('table')) {
    const tbl = document.createElement('table');
    tbl.className = 'row-table';
    tbl.innerHTML = `
      <thead><tr>
        <th>#</th>
        <th>CUSDEC No.</th>
        <th>CUSDEC Date</th>
        <th>BG Amount & Validity Date</th>
        <th>Amount (Rs.)</th>
        <th></th>
      </tr></thead>
      <tbody></tbody>`;
    wrap.appendChild(tbl);
  }

  const tbody = wrap.querySelector('tbody');
  const n = tbody.children.length + 1;
  const tr = document.createElement('tr');
  tr.innerHTML = `
    <td class="row-num">${n}</td>
    <td><input type="text"  placeholder="S-61436" /></td>
    <td><input type="date" /></td>
    <td><input type="text"  placeholder="711020541166-GO & 15/02/2026" /></td>
    <td><input type="text"  placeholder="353,516.00" /></td>
    <td><button class="btn-del" onclick="removeRow(this)" title="Remove row">×</button></td>`;
  tbody.appendChild(tr);
}


function rendeNotifcationsFromthesheet(result) {
  if (!result || !result.data || result.data.length < 2)
    return;

  const rows = result.data
}


function removeRow(btn) {
  const tr  = btn.closest('tr');
  const tbd = tr.closest('tbody');
  tbd.removeChild(tr);
  Array.from(tbd.children).forEach((r, i) => { r.querySelector('.row-num').textContent = i + 1; });
}

/* RESET CURRENT FORM ONLY */
function resetForm() {
  if (!currentType) return;

  const form = document.getElementById(`form-${currentType}`);
  if (!form) return;

  form.querySelectorAll('input, textarea, select').forEach(el => {
    if (el.tagName === 'SELECT') {
      el.selectedIndex = 0;
    } else {
      el.value = '';
    }
  });

  document.getElementById('ext-rows').innerHTML = '';
  document.getElementById('rel-rows').innerHTML = '';

  if (currentType === 'extension') addExtRow();
  if (currentType === 'releasing') addRelRow();
}

function goToStart() {
  currentType = null;
  document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('step-form').classList.add('hidden');
  document.getElementById('ext-rows').innerHTML = '';
  document.getElementById('rel-rows').innerHTML = '';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/*  DATE HELPERS */
// YYYY-MM-DD  -->  DD/MM/YYYY
function fmtDate(v) {
  if (!v) return '';
  const [y, m, d] = v.split('-');
  return `${d}/${m}/${y}`;
}

// YYYY-MM-DD  -->  "15th May 2026"  (for letter body text)
function fmtDateLong(v) {
  if (!v) return '';
  const dt  = new Date(v);
  const d   = dt.getDate();
  const sfx = [,'st','nd','rd'][d % 10 > 3 || ~~(d % 100 / 10) === 1 ? 0 : d % 10] || 'th';
  return `${d}${sfx} ${dt.toLocaleString('default',{month:'long'})} ${dt.getFullYear()}`;
}

function validateRequiredFields(fieldIds, message) {
  const fields = fieldIds.map(id => document.getElementById(id));
  fields.forEach(field => field?.removeAttribute('aria-invalid'));

  const firstMissing = fields.find(field => !field || !field.value.trim());
  if (!firstMissing) return true;

  fields.filter(field => field && !field.value.trim())
    .forEach(field => field.setAttribute('aria-invalid', 'true'));
  showToast(message, 'error');
  firstMissing.scrollIntoView({ behavior: 'smooth', block: 'center' });
  firstMissing.focus({ preventScroll: true });
  return false;
}

document.addEventListener('input', (event) => {
  if (event.target.matches('[aria-invalid="true"]') && event.target.value.trim()) {
    event.target.removeAttribute('aria-invalid');
  }
});
document.addEventListener('change', (event) => {
  if (event.target.matches('[aria-invalid="true"]') && event.target.value.trim()) {
    event.target.removeAttribute('aria-invalid');
  }
});

/*  STEP 2 — Generate letter */
async function generateLetter() {
  const btn = document.getElementById('btn-label');
  btn.textContent = 'Generating…';

  try {
    if      (currentType === 'new')       await handleNew();
    else if (currentType === 'extension') await handleExtension();
    else if (currentType === 'releasing') await handleReleasing();
  } catch(e) {
    console.error(e);
    showToast(`Could not prepare the letter: ${e.message}`, 'error');
  }

  btn.textContent = 'Generate letter (.docx)';
}

function showLetterPreview(letter) {
  const overlay = document.getElementById('letter-preview');
  const content = document.getElementById('preview-content');
  const downloadButton = document.getElementById('preview-download');

  content.innerHTML = '';
  downloadButton.disabled = true;
  downloadButton.textContent = 'Preparing preview…';
  overlay.classList.remove('hidden');
  document.body.classList.add('preview-open');

  if (!window.mammoth) {
    content.textContent = 'The preview service could not be loaded. Close this screen and try again after checking your internet connection.';
    downloadButton.disabled = false;
    downloadButton.textContent = 'Download anyway (.docx)';
  } else {
    letter.blob.arrayBuffer()
      .then(arrayBuffer => window.mammoth.convertToHtml({ arrayBuffer }))
      .then(result => {
        content.innerHTML = result.value || '<p>The document has no previewable text.</p>';
        downloadButton.disabled = false;
        downloadButton.textContent = 'Download letter (.docx)';
      })
      .catch(error => {
        console.error('Unable to render letter preview:', error);
        content.textContent = 'The letter preview could not be rendered. Close this screen and try again.';
        downloadButton.disabled = false;
        downloadButton.textContent = 'Download anyway (.docx)';
      });
  }

  return new Promise(resolve => {
    const finish = (shouldDownload) => {
      overlay.classList.add('hidden');
      document.body.classList.remove('preview-open');
      downloadButton.disabled = false;
      downloadButton.textContent = 'Download letter (.docx)';
      downloadButton.removeEventListener('click', download);
      document.getElementById('preview-edit').removeEventListener('click', cancel);
      document.getElementById('preview-close').removeEventListener('click', cancel);
      overlay.removeEventListener('click', outsideClick);
      document.removeEventListener('keydown', escapeKey);
      resolve(shouldDownload);
    };
    const download = () => finish(true);
    const cancel = () => finish(false);
    const outsideClick = (event) => { if (event.target === overlay) cancel(); };
    const escapeKey = (event) => { if (event.key === 'Escape') cancel(); };

    document.getElementById('preview-download').addEventListener('click', download);
    document.getElementById('preview-edit').addEventListener('click', cancel);
    document.getElementById('preview-close').addEventListener('click', cancel);
    overlay.addEventListener('click', outsideClick);
    document.addEventListener('keydown', escapeKey);
    document.getElementById('preview-download').focus();
  });
}

function downloadLetter(letter) {
  saveAs(letter.blob, letter.filename);
}

/* ── NEW BG ── */
async function handleNew() {
  const date      = document.getElementById('n-date').value;
  const refno     = document.getElementById('n-refno').value.trim();
  const company   = document.getElementById('n-company').value.trim();
  const cusdec    = document.getElementById('n-cusdec').value.trim();
  const reason    = document.getElementById('n-reason').value.trim();
  const taxes     = document.getElementById('n-taxes').value.trim();
  const bgno      = document.getElementById('n-bgno').value.trim();
  const bgamount  = document.getElementById('n-bgamount').value.trim();
  const bgexpiry  = document.getElementById('n-bgexpiry').value;
  const remarks   = document.getElementById('n-remarks').value.trim();
  const category  = document.getElementById('n-category').value.trim();
  const purpose   = document.getElementById('n-purpose').value.trim();
  const items     = document.getElementById('n-items').value.trim();

  if (!validateRequiredFields(
    ['n-date', 'n-refno', 'n-company', 'n-cusdec'],
    'Complete Date, Reference number, Company name, and CUSDEC number to continue.'
  )) return;

  // Data for the Word template placeholders
  const templateData = {
    date:           fmtDate(date),
    ref_no:         refno,
    company_name:   company,
    cusdec_no:      cusdec,
    cusdec_date:    fmtDate(date),   // same date as letter for New BG
    category_type:  category,
    purpose:        purpose,
    items_imported: items,
    taxes_levies:   taxes,
    bg_no:          bgno,
    bg_amount:      bgamount,
    bg_expiry_date: fmtDate(bgexpiry),
    remarks:        remarks
  };

  // No. | Company Name | Date | Ref No. | CUSDEC No. | Reason |
  // Taxes & Levies under BG | BG No. | Amount & Date of expiry | Remarks |
  // BG Extension Yes/No | BG Releasing Date
  const sheetRow = [
    '',                                         // No. — auto-filled by sheet
    company,
    fmtDate(date),
    refno,
    cusdec,
    reason,
    taxes,
    bgno,
    `Rs.${bgamount} & ${fmtDate(bgexpiry)}`,
    remarks,
    'No',                                       // BG Extension Yes/No — default No
    ''                                          // BG Releasing Date — blank for now
  ];

  const letter = await prepareLetter(
    'templates/bg_new_template.docx',
    templateData,
    `BG_New_${company.replace(/\s+/g,'_')}_${fmtDate(date).replace(/\//g,'-')}.docx`
  );
  if (!await showLetterPreview(letter)) return;
  downloadLetter(letter);

  const logged = await logToSheet(CONFIG.TABS.new, sheetRow, 'updateCompany');
  const toastMessage = logged === 'sent'
    ? 'The request was sent, but its result could not be verified yet. Check the BG Register before trying again.'
    : logged
      ? 'Letter downloaded and BG Register updated for this company.'
      : 'Letter downloaded, but the request could not be sent. Check the Apps Script deployment and access settings.';
  showToast(
    toastMessage,
    logged === true ? 'success' : 'warning'
  );
  resetForm();
}

/* ── BG EXTENSION ── */
async function handleExtension() {
  const date      = document.getElementById('e-date').value;
  const refno     = document.getElementById('e-refno').value.trim();
  const company   = document.getElementById('e-company').value.trim();
  const extperiod = document.getElementById('e-extperiod').value.trim();

  if (!validateRequiredFields(
    ['e-date', 'e-refno', 'e-company', 'e-extperiod'],
    'Complete Date, Reference number, Company name, and BG Extension Period to continue.'
  )) return;

  // Collect CUSDEC rows
  const rows = [];
  const tbody = document.querySelector('#ext-rows tbody');
  if (tbody) {
    Array.from(tbody.children).forEach((tr, i) => {
      const inputs = tr.querySelectorAll('input');
      rows.push({
        no:           String(i + 1).padStart(2, '0'),
        cusdec_no:    inputs[0].value.trim(),
        bg_no:        inputs[1].value.trim(),
        prior_expiry: fmtDate(inputs[2].value),
        amount:       inputs[3].value.trim()
      });
    });
  }

  if (rows.length === 0) {
    showToast('Add at least one CUSDEC row before continuing.', 'error');
    return;
  }

  const templateData = {
    date:           fmtDate(date),
    ref_no:         refno,
    company_name:   company,
    extension_date: extperiod,
    rows:           rows
  };

  const letter = await prepareLetter(
    'templates/bg_extension_template.docx',
    templateData,
    `BG_Extension_${company.replace(/\s+/g,'_')}_${fmtDate(date).replace(/\//g,'-')}.docx`
  );
  if (!await showLetterPreview(letter)) return;
  downloadLetter(letter);

  // Log each CUSDEC as a separate row in Google Sheets
  let allRowsLogged = true;
  let hasUnverifiedRows = false;
  for (const row of rows) {
    const sheetRow = [
      '',           // No.
      company,
      fmtDate(date),
      refno,
      row.cusdec_no,
      extperiod,
      row.bg_no,
      row.amount
    ];
    const result = await logToSheet(CONFIG.TABS.extension, sheetRow);
    if (result !== true) allRowsLogged = false;
    if (result === 'sent') hasUnverifiedRows = true;
  }

  showToast(
    allRowsLogged
      ? `Letter downloaded and ${rows.length} row(s) logged to BG Extensions Register.`
      : hasUnverifiedRows
        ? 'The request(s) were sent, but their results could not be verified yet. Check the register before trying again.'
        : 'Letter downloaded, but one or more rows could not be sent to BG Extensions Register.',
    allRowsLogged ? 'success' : 'warning'
  );
  resetForm();
}

/* ── BG RELEASING ── */
async function handleReleasing() {
  const date    = document.getElementById('r-date').value;
  const refno   = document.getElementById('r-refno').value.trim();
  const company = document.getElementById('r-company').value.trim();
  const reason  = document.getElementById('r-reason').value;
  const bgref   = document.getElementById('r-bgref').value.trim();
  const material = document.getElementById('r-material').value.trim();

  if (!validateRequiredFields(
    ['r-date', 'r-refno', 'r-company', 'r-reason'],
    'Complete Date, Reference number, Company name, and Release reason to continue.'
  )) return;

  const rows = [];
  const tbody = document.querySelector('#rel-rows tbody');
  if (tbody) {
    Array.from(tbody.children).forEach((tr, i) => {
      const inputs = tr.querySelectorAll('input');
      rows.push({
        no:           String(i + 1).padStart(2, '0'),
        cusdec_no:    inputs[0].value.trim(),
        cusdec_date:  fmtDate(inputs[1].value),
        bg_validity:  inputs[2].value.trim(),   // user types combined "711020541166-GO & 15/02/2026"
        amount:       inputs[3].value.trim()
      });
    });
  }

  if (rows.length === 0) {
    showToast('Add at least one CUSDEC row before continuing.', 'error');
    return;
  }

  const templateData = {
    date:           fmtDate(date),
    ref_no:         refno,
    company_name:   company,
    release_reason: reason,
    bg_ref:         bgref,
    material_desc:  material,
    rows:           rows
  };

  const letter = await prepareLetter(
    'templates/bg_releasing_template.docx',
    templateData,
    `BG_Releasing_${company.replace(/\s+/g,'_')}_${fmtDate(date).replace(/\//g,'-')}.docx`
  );
  if (!await showLetterPreview(letter)) return;
  downloadLetter(letter);

  // BG Releasing Register columns in the actual sheet:
  // No. | Company Name | Date | Ref No. | CUSDEC No. |
  // Bank Guarantee Amount (Rs.) & Validity Date | Amount (Rs.)
  let allRowsLogged = true;
  let hasUnverifiedRows = false;
  for (const row of rows) {
    const sheetRow = [
      '',           // No.
      company,
      fmtDate(date),
      refno,
      row.cusdec_no,
      row.bg_validity,
      row.amount
    ];
    const result = await logToSheet(CONFIG.TABS.releasing, sheetRow);
    if (result !== true) allRowsLogged = false;
    if (result === 'sent') hasUnverifiedRows = true;
  }

  showToast(
    allRowsLogged
      ? `Letter downloaded and ${rows.length} row(s) logged to BG Releasing Register.`
      : hasUnverifiedRows
        ? 'The request(s) were sent, but the browser cannot verify them because of Apps Script CORS. Check the register before trying again.'
        : 'Letter downloaded, but one or more rows could not be sent to BG Releasing Register.',
    allRowsLogged ? 'success' : 'warning'
  );
  resetForm();
}

/*FILL WORD TEMPLATE & DOWNLOAD */

async function prepareLetter(templatePath, data, filename) {
  const resp = await fetch(templatePath);
  if (!resp.ok) throw new Error(`Template not found: ${templatePath}`);

  const buf = await resp.arrayBuffer();
  const zip = new PizZip(buf); 

  const doc = new window.docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true
  });

  doc.setData(data);
  doc.render();

  const blob = doc.getZip().generate({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  });

  return { blob, filename };
}

/* LOG ROW TO GOOGLE SHEETS */

async function logToSheet(tabName, rowData, action = '') {
  const url = (CONFIG.APPS_SCRIPT_URL || '').trim();

  if (!url || url.includes('YOUR_SCRIPT_ID') || url.includes('PASTE_YOUR_SCRIPT_ID')) {
    console.warn('Apps Script URL not configured.');
    return false;
  }


  try {
    const request = {
      tab: tabName,
      row: rowData
    };
    if (action) request.action = action;

    const payload = JSON.stringify(request);

    const resp = await fetch(url, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain' },
      body: payload
    });

    // Apps Script responses are commonly blocked by browser CORS after the POST.
    // An opaque response means the request was sent, but its result cannot be read.
    if (resp.type === 'opaque') {
      console.info('POST sent to Apps Script; checking the sheet through its JSONP read endpoint.');
      return await verifySheetWrite(tabName, rowData, action) ? true : 'sent';
    }

    let result = null;
    const text = await resp.text();
    if (text) {
      try {
        result = JSON.parse(text);
      } catch {
        result = { raw: text };
      }
    }

    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}: ${result && result.error ? result.error : text || 'Unknown Apps Script error'}`);
    }

    if (result && (result.error || result.success === false)) {
      console.error('Sheet error:', result.error || result.message || 'The request was not successful.');
      return false;
    } else {
      console.log('Row logged successfully to:', tabName);
      return true;
    }

  } catch(err) {
    console.error('Failed to log to sheet:', err);
    return false;
  }
}

/*TOAST*/

function showToast(msg, type = 'success') {
  const t = document.getElementById('toast');
  if (!t) return;
  window.clearTimeout(toastTimer);
  t.textContent = msg;
  t.classList.remove('toast-error', 'toast-warning', 'toast-info');
  if (type !== 'success') t.classList.add(`toast-${type}`);
  t.setAttribute('role', type === 'error' ? 'alert' : 'status');
  t.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
  t.classList.remove('hidden');
  toastTimer = window.setTimeout(() => t.classList.add('hidden'), type === 'error' ? 6500 : 4500);
}
