const form = document.getElementById("analysisForm");
const targetUrlInput = document.getElementById("targetUrl");
const targetTypeInput = document.getElementById("targetType");
const limitInput = document.getElementById("limit");
const locationNameInput = document.getElementById("locationName");
const languageNameInput = document.getElementById("languageName");
const apiBaseUrlInput = document.getElementById("apiBaseUrl");
const fillSampleButton = document.getElementById("fillSample");
const exportCsvButton = document.getElementById("exportCsv");
const analyzeButton = document.getElementById("analyzeButton");
const statusBox = document.getElementById("statusBox");
const noticeList = document.getElementById("noticeList");
const snapshotGrid = document.getElementById("snapshotGrid");
const resultsBody = document.getElementById("resultsBody");
const resultsMeta = document.getElementById("resultsMeta");
const metricCount = document.getElementById("metricCount");
const metricVolume = document.getElementById("metricVolume");
const metricCpc = document.getElementById("metricCpc");
const metricCompetition = document.getElementById("metricCompetition");

let latestPayload = null;
const API_STORAGE_KEY = "i-love-seo-api-base-url";

function normalizeBaseUrl(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  return text.replace(/\/+$/, "");
}

function getApiEndpoint() {
  const configured = normalizeBaseUrl(apiBaseUrlInput?.value || "");
  if (configured) return `${configured}/api/analyze`;
  return "/api/analyze";
}

function persistApiBaseUrl() {
  if (!apiBaseUrlInput) return;
  const value = normalizeBaseUrl(apiBaseUrlInput.value);
  window.localStorage.setItem(API_STORAGE_KEY, value);
}

function restoreApiBaseUrl() {
  if (!apiBaseUrlInput) return;
  const stored = window.localStorage.getItem(API_STORAGE_KEY) || "";
  apiBaseUrlInput.value = stored;
}

function setStatus(message, state) {
  statusBox.textContent = message;
  statusBox.dataset.state = state;
}

function clip(text, maxLength = 140) {
  if (!text) return "N/A";
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}...` : text;
}

function formatNumber(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "N/A";
  return new Intl.NumberFormat("en-US").format(Number(value));
}

function formatPercent(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "N/A";
  return `${Math.round(Number(value))}%`;
}

function formatCurrency(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "N/A";
  return `$${Number(value).toFixed(2)}`;
}

function formatDate(value) {
  if (!value) return "N/A";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function scoreTag(score) {
  if (score >= 70) return "tag tag-bad";
  if (score >= 40) return "tag tag-warn";
  return "tag tag-good";
}

function intentTag(intent) {
  if (!intent || intent === "Unavailable") return "tag";
  const value = intent.toLowerCase();
  if (value.includes("transaction")) return "tag tag-good";
  if (value.includes("commercial")) return "tag tag-warn";
  if (value.includes("inform")) return "tag";
  return "tag";
}

function renderSnapshot(crawl) {
  const cards = [
    ["Final URL", crawl?.finalUrl || "Not available"],
    ["Page Title", crawl?.title || "Not available"],
    ["Meta Description", crawl?.metaDescription || "Not available"],
    ["First H1", crawl?.h1 || "Not available"]
  ];

  snapshotGrid.innerHTML = cards.map(([label, value]) => `
    <div>
      <dt>${escapeHtml(label)}</dt>
      <dd title="${escapeHtml(value || "")}">${escapeHtml(clip(value, 180))}</dd>
    </div>
  `).join("");
}

function renderNotices(notices) {
  const values = Array.isArray(notices) && notices.length
    ? notices
    : ["No extra notices for this request."];
  noticeList.innerHTML = values.map((notice) => `<li>${escapeHtml(notice)}</li>`).join("");
}

function renderMetrics(overview) {
  metricCount.textContent = formatNumber(overview?.keywordCount || 0);
  metricVolume.textContent = formatNumber(overview?.avgSearchVolume || 0);
  metricCpc.textContent = formatCurrency(overview?.avgCpc || 0);
  metricCompetition.textContent = formatPercent(overview?.highCompetitionShare || 0);
}

function renderResults(items) {
  if (!Array.isArray(items) || !items.length) {
    resultsBody.innerHTML = '<tr><td colspan="9" class="empty-cell">No results returned. Check the URL, market settings, or your API configuration.</td></tr>';
    exportCsvButton.disabled = true;
    return;
  }

  resultsBody.innerHTML = items.map((item) => `
    <tr>
      <td class="keyword-cell">
        <strong>${escapeHtml(item.keyword)}</strong>
        <span class="subline">Priority ${formatNumber(item.priorityScore)} / volume source DataForSEO</span>
      </td>
      <td>
        <span class="tag">${escapeHtml(item.entryLabel || "Related entry")}</span>
        <span class="subline">${escapeHtml(item.matchReason || "Computed from title, meta, H1, and URL")}</span>
      </td>
      <td>
        ${formatPercent(item.matchScore)}
        <div class="score-bar"><span style="width:${Math.max(0, Math.min(100, Number(item.matchScore) || 0))}%"></span></div>
      </td>
      <td>${formatNumber(item.searchVolume)}</td>
      <td>${formatCurrency(item.cpc)}</td>
      <td>${escapeHtml(item.topOfPageBidRange || "N/A")}</td>
      <td><span class="${intentTag(item.intent)}">${escapeHtml(item.intent || "Unavailable")}</span></td>
      <td>
        <span class="${scoreTag(item.competitionScore)}">${escapeHtml(item.competitionLabel || "Unknown")} ${item.competitionScore !== null ? `(${formatNumber(item.competitionScore)})` : ""}</span>
      </td>
      <td>${escapeHtml(formatDate(item.lastUpdated))}</td>
    </tr>
  `).join("");

  exportCsvButton.disabled = false;
}

function toCsvRow(values) {
  return values.map((value) => {
    const text = value === null || value === undefined ? "" : String(value);
    return `"${text.replaceAll('"', '""')}"`;
  }).join(",");
}

function exportCsv() {
  if (!latestPayload?.results?.length) return;
  const header = [
    "keyword",
    "entry_label",
    "match_score",
    "search_volume",
    "cpc",
    "top_of_page_bid_range",
    "intent",
    "competition_label",
    "competition_score",
    "last_updated"
  ];
  const rows = latestPayload.results.map((item) => [
    item.keyword,
    item.entryLabel,
    item.matchScore,
    item.searchVolume,
    item.cpc,
    item.topOfPageBidRange,
    item.intent,
    item.competitionLabel,
    item.competitionScore,
    item.lastUpdated
  ]);
  const csv = [toCsvRow(header), ...rows.map(toCsvRow)].join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "keyword-entry-results.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function buildNetworkError(error, endpoint) {
  if (window.location.protocol === "file:") {
    return `The page is running as a local file, so ${endpoint} does not exist. Deploy the project or enter a live API base URL.`;
  }
  return `Could not reach ${endpoint}. Check whether your serverless backend is deployed and reachable.`;
}

async function analyzePage(payload) {
  const endpoint = getApiEndpoint();
  let response;

  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });
  } catch (error) {
    throw new Error(buildNetworkError(error, endpoint));
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `API request failed: ${response.status}`);
  }
  return data;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const payload = {
    url: targetUrlInput.value.trim(),
    targetType: targetTypeInput.value,
    limit: Number(limitInput.value),
    locationName: locationNameInput.value.trim(),
    languageName: languageNameInput.value.trim()
  };

  if (!payload.url) {
    setStatus("Enter a target page URL first.", "error");
    return;
  }

  analyzeButton.disabled = true;
  exportCsvButton.disabled = true;
  persistApiBaseUrl();
  setStatus("Fetching page snapshot and calling DataForSEO...", "loading");
  resultsMeta.textContent = "Analyzing";

  try {
    const data = await analyzePage(payload);
    latestPayload = data;
    renderSnapshot(data.crawl);
    renderMetrics(data.overview);
    renderNotices(data.notices);
    renderResults(data.results);
    resultsMeta.textContent = `Scope: ${payload.targetType === "page" ? "page" : "site"} | Location: ${payload.locationName} | Language: ${payload.languageName} | Analyzed: ${formatDate(data.overview?.analyzedAt)}`;
    setStatus(`Completed. ${formatNumber(data.overview?.keywordCount || 0)} keywords returned.`, "success");
  } catch (error) {
    latestPayload = null;
    renderSnapshot({});
    renderMetrics({});
    renderResults([]);
    renderNotices(["Request failed. Check your DataForSEO env vars, URL accessibility, or serverless deployment."]);
    setStatus(error.message || "Analysis failed.", "error");
    resultsMeta.textContent = "Request failed";
  } finally {
    analyzeButton.disabled = false;
  }
});

fillSampleButton.addEventListener("click", () => {
  targetUrlInput.value = "https://www.hydroflask.com/shop/bottles";
  targetTypeInput.value = "page";
  limitInput.value = "30";
  locationNameInput.value = "United States";
  languageNameInput.value = "English";
  setStatus("Sample values loaded. Click analyze to request live data.", "idle");
});

restoreApiBaseUrl();
exportCsvButton.addEventListener("click", exportCsv);
