/* 
   notif.js — BG Expiry Notifications
   - Checks BG Register on page load
   - Shows badge with count of BGs expiring within 30 days
   - Dropdown lists each expiring BG with company, BG no, days left
   - Emails are sent via Apps Script (not from this file)
*/

/* LOAD & CHECK ON PAGE OPEN */
window.addEventListener('DOMContentLoaded', async () => {
  try {
    await checkExpiringBGs();
  } catch(e) {
    console.error('Expiry check failed:', e);
  }
});

/* MAIN CHECK FUNCTION */

async function checkExpiringBGs() {

  const [bgResult, extResult] = await Promise.all([
    sheetsGet(CONFIG.TABS.new),
    sheetsGet(CONFIG.TABS.extension)
  ]);

  // Skip title and column heading rows
  const bgRows = bgResult.data.slice(2);
  const extRows = extResult.data.slice(2);

  const normalize = value =>
    String(value ?? '').trim().toLowerCase();

  const today = parseExpiryDate(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Colombo'
    }).format(new Date())
  );

  const expiring = [];

  bgRows.forEach(row => {

    const company = String(row[1] ?? '').trim();
    const cusdec = String(row[4] ?? '').trim();
    const bgNo = String(row[7] ?? '').trim();
    const email = String(row[12] ?? '').trim();

    if (!company || !bgNo || !cusdec) return;

    // Ignore released BGs
    const released = normalize(row[11]);

    if (!['', '—', '-', 'no', 'n/a'].includes(released)) {
      return;
    }

    let expiryDate = parseExpiryDate(row[8]);

    if (!expiryDate) return;

    let bgType = 'New BG';

    // Find extensions for this BG
    const matchingExtensions = extRows.filter(ext =>
      normalize(ext[1]) === normalize(company) &&
      normalize(ext[4]) === normalize(cusdec) &&
      normalize(ext[6]) === normalize(bgNo)
    );

    // Use the latest expiry date
    matchingExtensions.forEach(ext => {

      const extendedExpiry = parseExpiryDate(ext[5]);

      if (extendedExpiry && extendedExpiry > expiryDate) {
        expiryDate = extendedExpiry;
        bgType = 'Extended BG';
      }
    });

    const daysLeft = Math.round(
      (expiryDate - today) / 86400000
    );

    if (daysLeft >= 0 && daysLeft <= 30) {

      const expiryStr = new Intl.DateTimeFormat(
        'en-GB',
        { timeZone: 'UTC' }
      ).format(expiryDate);

      expiring.push({
        company: company,
        bgNo: bgNo,
        cusdec: cusdec,
        cusdecNo: cusdec,
        email: email,
        expiryDate: expiryDate,
        expiryStr: expiryStr,
        daysLeft: daysLeft,
        bgType: bgType
      });
    }
  });

  expiring.sort((a, b) => a.daysLeft - b.daysLeft);

  renderNotifications(expiring);
}


/* 
   PARSE EXPIRY DATE
   Handles: "Rs.85,000.00 & 15/02/2027" or plain "15/02/2027"
*/

function parseExpiryDate(value) {
  if (!value) return null;

  
  const str = String(value).trim();

  function createValidDate(year, month, day) {
    const date = new Date(
      Date.UTC(year, month - 1, day)
    );

    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return null;
    }

    return date;
  }

  // ISO format: 2027-05-13
  const iso = str.match(
    /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/
  );

  if (iso) {
    return createValidDate(
      Number(iso[1]),
      Number(iso[2]),
      Number(iso[3])
    );
  }

  // Numerical dates: 13/05/2027 or 13-05-2027
  const numeric = str.match(
    /\b(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})\b/
  );

  if (numeric) {
    return createValidDate(
      Number(numeric[3]),
      Number(numeric[2]),
      Number(numeric[1])
    );
  }

  // Written dates: up to 13th May 2027
  const written = str.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-zA-Z]+)\s*,?\s*(\d{4})\b/i
  );

  if (written) {
    const months = {
      jan: 1,
      feb: 2,
      mar: 3,
      apr: 4,
      may: 5,
      jun: 6,
      jul: 7,
      aug: 8,
      sep: 9,
      oct: 10,
      nov: 11,
      dec: 12
    };

    const month = months[
      written[2].toLowerCase().slice(0, 3)
    ];

    if (!month) return null;

    return createValidDate(
      Number(written[3]),
      month,
      Number(written[1])
    );
  }

  return null;
}


/*  FORMAT DATE → DD/MM/YYYY  */
function formatDate(date) {
  const d = String(date.getDate()).padStart(2,'0');
  const m = String(date.getMonth()+1).padStart(2,'0');
  const y = date.getFullYear();
  return `${d}/${m}/${y}`;
}

/* 
   RENDER BADGE + DROPDOWN */
function renderNotifications(expiring) {
  const badge    = document.getElementById('notif-badge');
  const list     = document.getElementById('notif-list');

  if (expiring.length === 0) {
    // No expiring BGs — hide badge, show all clear
    badge.classList.add('hidden');
    list.innerHTML = `<div class="notif-empty"><i class="material-icons" aria-hidden="true">check_circle</i> No BGs expiring within 30 days.</div>`;
    return;
  }

  // Show badge with count
  badge.textContent = expiring.length;
  badge.classList.remove('hidden');

  // Build dropdown items
  list.innerHTML = expiring.map(item => {
    const urgencyClass = item.daysLeft <= 7 ? 'urgent' : 'warning';
    const urgencyText  = item.daysLeft === 0 ? 'Expires today!'
      : item.daysLeft === 1 ? '1 day left'
      : `${item.daysLeft} days left`;

    const emailStatus = item.email
      ? `<span class="notif-email-sent"><i class="material-icons" aria-hidden="true">email</i> Email will be sent to ${item.email}</span>`
      : `<span class="notif-email-missing"><i class="material-icons" aria-hidden="true">warning</i> No email address on record</span>`;

    return `
      <div class="notif-item">
        <div class="notif-company">${item.company}</div>
        <div class="notif-meta">
          BG No: <strong>${item.bgNo || '—'}</strong> &nbsp;|&nbsp;
          CUSDEC: <strong>${item.cusdecNo || '—'}</strong>
        </div>
        <div class="notif-meta">
          Type: <strong>${item.bgType}</strong>
        </div>

        <div class="notif-meta">
          Expires: <strong>${item.expiryStr}</strong>
        </div>
        <span class="notif-days ${urgencyClass}">${urgencyText}</span>
        <div class="notif-email-row">${emailStatus}</div>
      </div>`;
  }).join('');
}

/*   TOGGLE DROPDOWN  */
function toggleNotifDropdown() {
  const dropdown = document.getElementById('notif-dropdown');
  dropdown.classList.toggle('hidden');
}

// Close dropdown when clicking outside
document.addEventListener('click', (e) => {
  const wrap = document.getElementById('notif-wrap');
  if (wrap && !wrap.contains(e.target)) {
    document.getElementById('notif-dropdown').classList.add('hidden');
  }
});
