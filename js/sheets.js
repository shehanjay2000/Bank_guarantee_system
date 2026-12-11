
/* GOOGLE SHEETS API INTEGRATION */

const SHEETS_API =
  'https://sheets.googleapis.com/v4/spreadsheets';

// Get Google OAuth access token
function getSheetsToken() {
  const token = JSON.parse(
    sessionStorage.getItem('bg_token') || 'null'
  );

  if (!token?.value || token.expires <= Date.now()) {
    throw new Error(
      'Google Sheets session expired. Please sign in with Google again.'
    );
  }

  return token.value;
}

// Send authenticated API requests
async function sheetsRequest(url, method = 'GET', body = null) {
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${getSheetsToken()}`,
      'Content-Type': 'application/json'
    },
    ...(body !== null && {
      body: JSON.stringify(body)
    })
  });

  const result = await response.json();

  if (!response.ok) {
    if (response.status === 401) {
      sessionStorage.removeItem('bg_token');
      throw new Error(
        'Google session expired. Sign out and sign in again.'
      );
    }

    throw new Error(
      result.error?.message || 'Google Sheets request failed'
    );
  }

  return result;
}

// Construct Google Sheets API URL
function sheetsRangeUrl(tabName, range) {
  const safeName = tabName.replace(/'/g, "''");
  const fullRange = `'${safeName}'!${range}`;

  return `${SHEETS_API}/${CONFIG.SHEET_ID}/values/` +
    encodeURIComponent(fullRange);
}

// Read existing sheet records
async function sheetsGet(tabName) {
  const url = sheetsRangeUrl(tabName, 'A:M');

  const result = await sheetsRequest(url);

  return {
    data: result.values || []
  };
}

// Append a new record
async function sheetsAppend(tabName, rowData) {
  const url = sheetsRangeUrl(tabName, 'A:M') +
    ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS';

  return await sheetsRequest(url, 'POST', {
    values: [rowData]
  });
}

// Update an existing company row
async function sheetsUpdateCompany(tabName, rowData) {
  const result = await sheetsGet(tabName);
  const rows = result.data;

  const normalize = value =>
    String(value ?? '').trim().toLowerCase();

  const companyName = normalize(rowData[1]);

  if (!companyName) {
    throw new Error('Company name is required.');
  }

  // Find rows containing the selected company
  const matchingRows = [];

  for (let i = 1; i < rows.length; i++) {
    if (normalize(rows[i][1]) === companyName) {
      matchingRows.push(i);
    }
  }

  if (matchingRows.length === 0) {
    throw new Error(
      'Company not found in BG Register: ' + rowData[1]
    );
  }

  // Find a company row without existing guarantee details
  const availableRows = matchingRows.filter(index =>
    rows[index].slice(2, 10).every(
      cell => String(cell ?? '').trim() === ''
    ) &&
    ['', 'no'].includes(normalize(rows[index][10])) &&
    normalize(rows[index][11]) === ''
  );

  if (availableRows.length === 0) {
    throw new Error(
      'This company already has bank guarantee details.'
    );
  }

  if (availableRows.length > 1) {
    throw new Error(
      'Multiple empty rows found for this company. ' +
      'Please check the BG Register.'
    );
  }

  const sheetRowNumber = availableRows[0] + 1;

  // Update columns C to L only
  // Preserve company name, serial number and email
  const url = sheetsRangeUrl(
    tabName,
    `C${sheetRowNumber}:L${sheetRowNumber}`
  ) + '?valueInputOption=RAW';

  const response = await sheetsRequest(url, 'PUT', {
    values: [rowData.slice(2, 12)]
  });

  console.log(
    'Company updated successfully at row:',
    sheetRowNumber
  );

  return response;
}


async function markBGAsExtended(company, bgNo, cusdec) {

  const result = await sheetsGet(CONFIG.TABS.new);
  const rows = result.data;

  const normalize = value =>
    String(value ?? '').trim().toLowerCase();

  const matchingRows = [];

  for (let i = 2; i < rows.length; i++) {

    const row = rows[i];

    if (
      normalize(row[1]) === normalize(company) &&
      normalize(row[7]) === normalize(bgNo) &&
      normalize(row[4]) === normalize(cusdec)
    ) {
      matchingRows.push(i + 1);
    }
  }

  if (matchingRows.length !== 1) {
    throw new Error(
      'Expected exactly one matching original BG record.'
    );
  }

  const sheetRow = matchingRows[0];

  const url = sheetsRangeUrl(
    CONFIG.TABS.new,
    `K${sheetRow}`
  ) + '?valueInputOption=RAW';

  return await sheetsRequest(url, 'PUT', {
    values: [['Yes']]
  });
}
