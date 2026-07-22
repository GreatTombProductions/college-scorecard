// College Scorecard — Frontend
// Letter-sharded search + state browse + MD5 detail shards

const DATA_BASE = "data/";
const INDEX_DIR = DATA_BASE + "indices/name/";
const STATE_DIR = DATA_BASE + "indices/state/";
const DETAIL_DIR = DATA_BASE + "detail/";
const NUM_SHARDS = 256;

const DEMO_COLORS = {
  "White": "#e8d4a8", "Black": "#4a90d9", "Hispanic": "#e8744a",
  "Asian": "#e8558a", "Native": "#7ec8a0", "Pacific": "#c48ae0",
  "Two+": "#b0b0b0", "International": "#5a8ac0", "Unknown": "#707070"
};

let currentMode = "search";
let stateData = null;
let stateSummary = null;
let stateSchoolsCache = {};

// ── Mode switching ──

function setMode(mode) {
  currentMode = mode;
  document.getElementById("mode-search").classList.toggle("active", mode === "search");
  document.getElementById("mode-state").classList.toggle("active", mode === "state");
  document.getElementById("search-section").style.display = mode === "search" ? "block" : "none";
  document.getElementById("state-section").style.display = mode === "state" ? "block" : "none";
  hideDetail();
  
  if (mode === "state" && !stateSummary) {
    loadStateSummary();
  }
}

// ── Search ──

async function handleSearch() {
  const q = document.getElementById("search-input").value.trim();
  if (q.length < 1) {
    document.getElementById("search-results").innerHTML = "";
    return;
  }
  
  const firstChar = q[0].toUpperCase();
  const letter = /[A-Z]/.test(firstChar) ? firstChar : "#";
  
  try {
    const resp = await fetch(INDEX_DIR + letter + ".json");
    if (!resp.ok) {
      document.getElementById("search-results").innerHTML = '<div class="no-results">No schools found</div>';
      return;
    }
    const schools = await resp.json();
    
    // Filter by query
    const qLower = q.toLowerCase();
    const filtered = schools.filter(s => 
      s.name.toLowerCase().includes(qLower)
    ).slice(0, 50);
    
    if (filtered.length === 0) {
      document.getElementById("search-results").innerHTML = '<div class="no-results">No schools matching "' + escapeHtml(q) + '"</div>';
      return;
    }
    
    document.getElementById("search-results").innerHTML = filtered.map(s => resultItemHTML(s)).join("");
  } catch (e) {
    document.getElementById("search-results").innerHTML = '<div class="loading">Error loading results</div>';
  }
}

function resultItemHTML(s) {
  const earnings = s.earnings_10yr ? "$" + s.earnings_10yr.toLocaleString() : "—";
  const completion = s.completion_rate_4yr != null ? s.completion_rate_4yr + "%" : "—";
  const admission = s.admission_rate != null ? s.admission_rate + "%" : "—";
  
  return `
    <div class="result-item" onclick="showDetail('${s._md5}')">
      <div>
        <div class="name">${escapeHtml(s.name)}</div>
        <div class="location">${escapeHtml(s.city)}, ${s.state}</div>
      </div>
      <div class="metrics">
        <div class="metric"><div class="val">${earnings}</div><div class="label">10yr Earnings</div></div>
        <div class="metric"><div class="val">${completion}</div><div class="label">Graduation</div></div>
        <div class="metric"><div class="val">${admission}</div><div class="label">Admission</div></div>
      </div>
    </div>`;
}

// ── State browse ──

async function loadStateSummary() {
  try {
    const resp = await fetch(STATE_DIR + "_summary.json");
    stateSummary = await resp.json();
    renderStateList();
  } catch (e) {
    document.getElementById("state-list").innerHTML = '<div class="loading">Error loading states</div>';
  }
}

function renderStateList() {
  if (!stateSummary) return;
  
  const states = Object.entries(stateSummary).sort((a, b) => {
    // Sort by school count descending
    return b[1].school_count - a[1].school_count;
  });
  
  document.getElementById("state-list").innerHTML = states.map(([st, info]) => {
    const avgEarnings = info.avg_earnings ? "$" + info.avg_earnings.toLocaleString() : "—";
    const avgCompletion = info.avg_completion ? info.avg_completion + "%" : "—";
    return `
      <div class="state-card" onclick="loadStateSchools('${st}')">
        <div class="st-name">${st} <span style="color:var(--text2);font-weight:400;font-size:0.85em">${info.school_count} schools</span></div>
        <div class="st-stats">
          <span>Avg earnings: ${avgEarnings}</span>
          <span>Avg graduation: ${avgCompletion}</span>
        </div>
      </div>`;
  }).join("");
}

async function loadStateSchools(st) {
  if (stateSchoolsCache[st]) {
    renderStateSchools(st, stateSchoolsCache[st]);
    return;
  }
  
  try {
    const resp = await fetch(STATE_DIR + st + ".json");
    const schools = await resp.json();
    stateSchoolsCache[st] = schools;
    renderStateSchools(st, schools);
  } catch (e) {
    document.getElementById("state-schools").innerHTML = '<div class="loading">Error loading schools for ' + st + '</div>';
  }
}

function renderStateSchools(st, schools) {
  document.getElementById("state-list").style.display = "none";
  const el = document.getElementById("state-schools");
  el.style.display = "block";
  el.innerHTML = `
    <div style="margin-bottom:16px">
      <button class="back" onclick="document.getElementById('state-list').style.display='';document.getElementById('state-schools').style.display='none';">← Back to states</button>
      <h3 style="margin-bottom:4px">${st} — ${schools.length} schools</h3>
    </div>
    ${schools.map(s => resultItemHTML(s)).join("")}`;
}

// ── Detail view ──

async function showDetail(md5) {
  const shardId = parseInt(md5.substring(0, 2), 16) % NUM_SHARDS;
  const shardHex = shardId.toString(16).padStart(2, "0");
  
  const panel = document.getElementById("detail-panel");
  panel.innerHTML = '<div class="loading">Loading...</div>';
  panel.classList.add("active");
  panel.scrollIntoView({ behavior: "smooth" });
  
  try {
    const resp = await fetch(DETAIL_DIR + shardHex + ".json");
    const shard = await resp.json();
    const school = shard[md5];
    
    if (!school) {
      panel.innerHTML = '<div class="loading">School not found</div>';
      return;
    }
    
    panel.innerHTML = detailHTML(school);
  } catch (e) {
    panel.innerHTML = '<div class="loading">Error loading school details</div>';
  }
}

function hideDetail() {
  document.getElementById("detail-panel").classList.remove("active");
}

function detailHTML(s) {
  const earnings = s.earnings_10yr ? "$" + s.earnings_10yr.toLocaleString() : null;
  const completion = s.completion_rate_4yr != null ? s.completion_rate_4yr + "%" : null;
  const admission = s.admission_rate != null ? s.admission_rate + "%" : null;
  const retention = s.retention_rate != null ? s.retention_rate + "%" : null;
  const netPrice = s.net_price_public || s.net_price_private;
  const netPriceStr = netPrice ? "$" + netPrice.toLocaleString() : null;
  const costStr = s.cost_per_year ? "$" + s.cost_per_year.toLocaleString() : null;
  const debt = s.median_debt ? "$" + s.median_debt.toLocaleString() : null;
  const pell = s.pell_rate != null ? s.pell_rate + "%" : null;
  const loanRate = s.loan_rate != null ? s.loan_rate + "%" : null;
  const defaultRate = s.default_rate != null ? s.default_rate + "%" : null;
  const femaleShare = s.female_share != null ? s.female_share + "%" : null;
  const firstGen = s.first_gen_share != null ? s.first_gen_share + "%" : null;
  
  // Earnings by income bracket
  const earnLow = s.earnings_10yr_low_income ? "$" + s.earnings_10yr_low_income.toLocaleString() : null;
  const earnMid = s.earnings_10yr_mid_income ? "$" + s.earnings_10yr_mid_income.toLocaleString() : null;
  const earnHigh = s.earnings_10yr_high_income ? "$" + s.earnings_10yr_high_income.toLocaleString() : null;
  
  // SAT/ACT
  let testHTML = "";
  if (s.sat_math && s.sat_math.low) {
    testHTML += `<div class="metric-card"><div class="big">${s.sat_math.low}–${s.sat_math.high}</div><div class="small">SAT Math (25th–75th)</div></div>`;
  }
  if (s.act && s.act.low) {
    testHTML += `<div class="metric-card"><div class="big">${s.act.low}–${s.act.high}</div><div class="small">ACT Composite (25th–75th)</div></div>`;
  }
  
  // Tags
  let tags = [];
  if (s.control) tags.push(s.control);
  if (s.locale) tags.push(s.locale);
  if (s.carnegie) tags.push(s.carnegie);
  if (s.online_only) tags.push("Online Only");
  (s.minority_serving || []).forEach(ms => tags.push(`<span class="tag ms">${ms}</span>`));
  
  // Demographics bar
  let demoHTML = "";
  if (s.demographics && Object.keys(s.demographics).length > 0) {
    const entries = Object.entries(s.demographics).filter(([k, v]) => v > 0);
    demoHTML = `
      <div class="demographics">
        ${entries.map(([race, pct]) => 
          `<div class="bar" style="width:${pct}%;background:${DEMO_COLORS[race] || '#888'}" title="${race}: ${pct}%"></div>`
        ).join("")}
      </div>
      <div class="demo-legend">
        ${entries.map(([race, pct]) =>
          `<span><span class="swatch" style="background:${DEMO_COLORS[race] || '#888'}"></span> ${race} ${pct}%</span>`
        ).join("")}
      </div>`;
  }
  
  return `
    <button class="back" onclick="hideDetail()">← Back to results</button>
    <h2>${escapeHtml(s.name)}</h2>
    <div class="subtitle">${escapeHtml(s.city)}, ${s.state}${s.url ? ' · <a href="https://' + escapeHtml(s.url) + '" target="_blank" style="color:var(--accent)">Website</a>' : ''}</div>
    
    <div class="tags">${tags.join(" ")}</div>
    
    <div class="section"><h3>Key Metrics</h3></div>
    <div class="metrics-grid">
      ${earnings ? `<div class="metric-card"><div class="big good">${earnings}</div><div class="small">Median Earnings (10yr)</div></div>` : ""}
      ${completion ? `<div class="metric-card"><div class="big ${parseFloat(s.completion_rate_4yr) >= 60 ? 'good' : parseFloat(s.completion_rate_4yr) >= 35 ? 'warn' : 'bad'}">${completion}</div><div class="small">Graduation Rate</div></div>` : ""}
      ${retention ? `<div class="metric-card"><div class="big ${parseFloat(s.retention_rate) >= 80 ? 'good' : parseFloat(s.retention_rate) >= 60 ? 'warn' : 'bad'}">${retention}</div><div class="small">Retention Rate</div></div>` : ""}
      ${admission ? `<div class="metric-card"><div class="big">${admission}</div><div class="small">Admission Rate</div></div>` : ""}
      ${netPriceStr ? `<div class="metric-card"><div class="big">${netPriceStr}</div><div class="small">Net Price / Year</div></div>` : ""}
      ${costStr ? `<div class="metric-card"><div class="big">${costStr}</div><div class="small">Avg Annual Cost</div></div>` : ""}
      ${debt ? `<div class="metric-card"><div class="big ${s.median_debt < 25000 ? 'good' : s.median_debt < 35000 ? 'warn' : 'bad'}">${debt}</div><div class="small">Median Debt</div></div>` : ""}
      ${defaultRate ? `<div class="metric-card"><div class="big ${parseFloat(s.default_rate) <= 7 ? 'good' : parseFloat(s.default_rate) <= 12 ? 'warn' : 'bad'}">${defaultRate}</div><div class="small">Default Rate (3yr)</div></div>` : ""}
      ${pell ? `<div class="metric-card"><div class="big">${pell}</div><div class="small">Pell Grant Recipients</div></div>` : ""}
      ${loanRate ? `<div class="metric-card"><div class="big">${loanRate}</div><div class="small">Federal Loan Rate</div></div>` : ""}
    </div>
    
    ${testHTML ? `<div class="section"><h3>Test Scores</h3></div><div class="metrics-grid">${testHTML}</div>` : ""}
    
    ${earnLow ? `
    <div class="section"><h3>Earnings by Family Income</h3></div>
    <div class="metrics-grid">
      <div class="metric-card"><div class="big">${earnLow}</div><div class="small">Low Income</div></div>
      <div class="metric-card"><div class="big">${earnMid}</div><div class="small">Middle Income</div></div>
      <div class="metric-card"><div class="big">${earnHigh}</div><div class="small">High Income</div></div>
    </div>` : ""}
    
    <div class="section"><h3>Student Body</h3></div>
    ${s.enrollment ? `<p style="margin-bottom:8px"><strong>${s.enrollment.toLocaleString()}</strong> students${s.part_time_share ? ' · ' + s.part_time_share + '% part-time' : ''}</p>` : ""}
    ${demoHTML}
    <div style="display:flex;gap:20px;font-size:0.85em;margin-top:6px;color:var(--text2)">
      ${femaleShare ? `<span>${femaleShare} female</span>` : ""}
      ${firstGen ? `<span>${firstGen} first-generation</span>` : ""}
      ${s.age_at_entry ? `<span>Avg age at entry: ${s.age_at_entry}</span>` : ""}
    </div>
    
    ${s.accreditor ? `<div class="section" style="margin-top:16px"><h3>Accreditation</h3><p style="font-size:0.85em;color:var(--text2)">${escapeHtml(s.accreditor)}</p></div>` : ""}
  `;
}

// ── Utils ──

function escapeHtml(str) {
  if (!str) return "";
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// ── Init ──

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("search-input").focus();
});

// Allow keyboard shortcut for search
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && document.activeElement !== document.getElementById("search-input")) {
    e.preventDefault();
    document.getElementById("search-input").focus();
  }
  if (e.key === "Escape") {
    hideDetail();
    document.getElementById("search-input").focus();
  }
});
