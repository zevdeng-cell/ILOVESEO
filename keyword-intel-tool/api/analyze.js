const { isIP } = require("node:net");

const DATAFORSEO_BASE_URL = process.env.DATAFORSEO_BASE_URL || "https://api.dataforseo.com/v3";
const INTENT_LANGUAGES = new Set([
  "english",
  "german",
  "french",
  "italian",
  "spanish",
  "dutch",
  "portuguese",
  "chinese traditional",
  "japanese",
  "korean"
]);

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

function sendJson(res, statusCode, payload) {
  setCors(res);
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  let raw = "";
  for await (const chunk of req) raw += chunk;
  if (!raw) return {};
  return JSON.parse(raw);
}

function normalizeText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function normalizeKeyword(value) {
  return normalizeText(value).toLowerCase();
}

function decodeHtml(value) {
  if (!value) return "";
  const named = {
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&#39;": "'",
    "&nbsp;": " "
  };

  return value
    .replace(/&(amp|lt|gt|quot|nbsp);|&#39;/g, (match) => named[match] || match)
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)));
}

function extractFirstMatch(html, pattern) {
  const match = html.match(pattern);
  return normalizeText(decodeHtml(match?.[1] || "").replace(/<[^>]+>/g, " "));
}

function isPrivateIp(hostname) {
  if (!isIP(hostname)) return false;
  if (hostname === "::1") return true;
  if (hostname.startsWith("fc") || hostname.startsWith("fd") || hostname.startsWith("fe80")) return true;
  if (hostname.startsWith("10.")) return true;
  if (hostname.startsWith("127.")) return true;
  if (hostname.startsWith("169.254.")) return true;
  if (hostname.startsWith("192.168.")) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(hostname)) return true;
  return false;
}

function validateUrl(input) {
  const value = normalizeText(input);
  if (!value) throw new Error("Missing target URL.");
  const parsed = new URL(value);
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Only http and https targets are allowed.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Credentials are not allowed in the URL.");
  }
  const hostname = parsed.hostname.toLowerCase();
  if (hostname === "localhost" || hostname.endsWith(".local") || isPrivateIp(hostname)) {
    throw new Error("Local or private network targets are not allowed.");
  }
  parsed.hash = "";
  return parsed.toString();
}

function normalizeLanguageName(value) {
  return normalizeText(value)
    .toLowerCase()
    .replace(/\s*\((.*?)\)\s*/g, " $1 ")
    .replace(/\s+/g, " ")
    .trim();
}

function isIntentLanguageSupported(languageName) {
  return INTENT_LANGUAGES.has(normalizeLanguageName(languageName));
}

async function fetchPageSnapshot(targetUrl) {
  const response = await fetch(targetUrl, {
    method: "GET",
    redirect: "follow",
    headers: {
      "User-Agent": "KeywordEntryFinder/1.0 (+https://vercel.com)",
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
    }
  });

  const html = await response.text();
  return {
    httpStatus: response.status,
    finalUrl: response.url || targetUrl,
    title: extractFirstMatch(html, /<title[^>]*>([\s\S]*?)<\/title>/i),
    metaDescription: extractFirstMatch(html, /<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["'][^>]*>/i),
    h1: extractFirstMatch(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i)
  };
}

async function callDataForSeo(path, payload) {
  const login = process.env.DATAFORSEO_LOGIN;
  const password = process.env.DATAFORSEO_PASSWORD;

  if (!login || !password) {
    throw new Error("Missing DATAFORSEO_LOGIN or DATAFORSEO_PASSWORD.");
  }

  const response = await fetch(`${DATAFORSEO_BASE_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Basic ${Buffer.from(`${login}:${password}`).toString("base64")}`
    },
    body: JSON.stringify([payload])
  });

  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    throw new Error("DataForSEO request failed.");
  }

  const task = Array.isArray(data.tasks) ? data.tasks[0] : null;
  if (!task) {
    throw new Error("DataForSEO did not return a task result.");
  }
  if (task.status_code !== 20000) {
    throw new Error(task.status_message || "DataForSEO task failed.");
  }
  return task.result?.[0] || {};
}

function safeNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeCompetition(item) {
  let score = safeNumber(item?.competition_index);
  if (score === null) {
    const raw = safeNumber(item?.competition);
    if (raw !== null) {
      score = raw <= 1 ? Math.round(raw * 100) : Math.round(raw);
    }
  }

  let label = typeof item?.competition === "string"
    ? normalizeText(item.competition).toLowerCase()
    : "";

  if (label) {
    label = `${label.slice(0, 1).toUpperCase()}${label.slice(1)}`;
  }
  if (!label && score !== null) {
    label = score >= 70 ? "High" : score >= 40 ? "Medium" : "Low";
  }

  return { score, label: label || "Unknown" };
}

function buildBidRange(low, high) {
  const min = safeNumber(low);
  const max = safeNumber(high);
  if (min === null && max === null) return "N/A";
  if (min !== null && max !== null) return `$${min.toFixed(2)} - $${max.toFixed(2)}`;
  return `$${(min ?? max).toFixed(2)}`;
}

function tokenizeEnglish(text) {
  return normalizeText(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function buildMatch(keyword, crawl) {
  const text = [
    crawl?.title || "",
    crawl?.metaDescription || "",
    crawl?.h1 || "",
    crawl?.finalUrl || ""
  ].join(" ").toLowerCase();

  const title = (crawl?.title || "").toLowerCase();
  const meta = (crawl?.metaDescription || "").toLowerCase();
  const h1 = (crawl?.h1 || "").toLowerCase();
  const normalizedKeyword = normalizeKeyword(keyword);

  if (!normalizedKeyword) {
    return { score: 0, reason: "Not enough page text for matching" };
  }

  if (/[\u4e00-\u9fff]/.test(normalizedKeyword)) {
    let score = 0;
    const hits = [];
    if (title.includes(normalizedKeyword)) {
      score += 45;
      hits.push("Title");
    }
    if (h1.includes(normalizedKeyword)) {
      score += 30;
      hits.push("H1");
    }
    if (meta.includes(normalizedKeyword)) {
      score += 20;
      hits.push("Meta");
    }
    if (text.includes(normalizedKeyword)) {
      score += 10;
      hits.push("URL/Body");
    }
    return {
      score: Math.max(8, Math.min(score, 100)),
      reason: hits.length ? `Matched ${hits.join(" + ")}` : "Weak thematic relation"
    };
  }

  const tokens = tokenizeEnglish(normalizedKeyword);
  if (!tokens.length) {
    return { score: 0, reason: "Keyword could not be tokenized" };
  }

  let score = 0;
  const hits = [];
  const tokenHits = tokens.filter((token) => text.includes(token)).length;
  score += Math.round((tokenHits / tokens.length) * 45);
  if (title.includes(normalizedKeyword)) {
    score += 28;
    hits.push("Title");
  }
  if (h1.includes(normalizedKeyword)) {
    score += 20;
    hits.push("H1");
  }
  if (meta.includes(normalizedKeyword)) {
    score += 16;
    hits.push("Meta");
  }
  if ((crawl?.finalUrl || "").toLowerCase().includes(normalizedKeyword.replace(/\s+/g, "-"))) {
    score += 10;
    hits.push("URL");
  }

  return {
    score: Math.max(8, Math.min(score, 100)),
    reason: hits.length ? `Matched ${hits.join(" + ")}` : `Matched ${tokenHits}/${tokens.length} core terms`
  };
}

function translateIntent(intent) {
  const value = normalizeText(intent).toLowerCase();
  if (!value) return "Unavailable";
  if (value === "transactional") return "Transactional";
  if (value === "commercial") return "Commercial";
  if (value === "informational") return "Informational";
  if (value === "navigational") return "Navigational";
  return intent;
}

function buildEntryLabel(matchScore, intent) {
  const intentValue = normalizeText(intent).toLowerCase();
  if (matchScore >= 82 && intentValue === "transactional") return "Strong buy-in term";
  if (matchScore >= 82) return "Strong page match";
  if (matchScore >= 62 && intentValue === "commercial") return "Comparison term";
  if (matchScore >= 62) return "Relevant page term";
  if (intentValue === "informational") return "Research term";
  return "Expansion term";
}

function buildPriority(matchScore, searchVolume, intent, competitionScore) {
  const volume = safeNumber(searchVolume) || 0;
  const volumeFactor = volume > 0 ? Math.min(24, Math.round(Math.log10(volume + 1) * 9)) : 0;
  const intentValue = normalizeText(intent).toLowerCase();
  const intentBonus = intentValue === "transactional"
    ? 12
    : intentValue === "commercial"
      ? 8
      : intentValue === "informational"
        ? 4
        : 2;
  const competitionAdjustment = competitionScore === null
    ? 0
    : competitionScore >= 80
      ? -7
      : competitionScore <= 35
        ? 5
        : 0;
  return Math.max(1, Math.min(100, matchScore + volumeFactor + intentBonus + competitionAdjustment));
}

async function getKeywordMetrics({ url, targetType, locationName, languageName }) {
  return callDataForSeo("/keywords_data/google_ads/keywords_for_site/live", {
    target: url,
    target_type: targetType,
    location_name: locationName,
    language_name: languageName
  });
}

async function getIntentMap(keywords, languageName) {
  if (!keywords.length) return { map: new Map(), notice: null };
  if (!isIntentLanguageSupported(languageName)) {
    return {
      map: new Map(),
      notice: `Language ${languageName} is not supported by Search Intent, so intent enrichment was skipped.`
    };
  }

  try {
    const result = await callDataForSeo("/dataforseo_labs/google/search_intent/live", {
      keywords,
      language_name: languageName
    });
    const items = Array.isArray(result.items) ? result.items : [];
    const map = new Map();
    items.forEach((item) => {
      map.set(normalizeKeyword(item.keyword), {
        intent: translateIntent(item.main_intent),
        lastUpdated: item.last_updated_time || null
      });
    });
    return { map, notice: null };
  } catch (error) {
    return {
      map: new Map(),
      notice: `Search Intent enrichment failed: ${error.message}`
    };
  }
}

module.exports = async function handler(req, res) {
  if (req.method === "OPTIONS") {
    setCors(res);
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method === "GET") {
    sendJson(res, 200, {
      ok: true,
      name: "I ❤️ SEO",
      message: "POST /api/analyze with { url, targetType, limit, locationName, languageName }"
    });
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method not allowed" });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const url = validateUrl(body.url);
    const targetType = body.targetType === "site" ? "site" : "page";
    const limit = Math.max(1, Math.min(100, Number(body.limit) || 30));
    const locationName = normalizeText(body.locationName || "United States");
    const languageName = normalizeText(body.languageName || "English");
    const notices = [];

    let crawl;
    try {
      crawl = await fetchPageSnapshot(url);
    } catch (error) {
      crawl = {
        httpStatus: null,
        finalUrl: url,
        title: "",
        metaDescription: "",
        h1: ""
      };
      notices.push(`Page snapshot fetch failed: ${error.message}`);
    }

    const keywordResult = await getKeywordMetrics({
      url,
      targetType,
      locationName,
      languageName
    });

    const rawItems = Array.isArray(keywordResult.items) ? keywordResult.items : [];
    const slicedItems = rawItems.slice(0, limit * 3);
    const uniqueKeywords = Array.from(new Set(slicedItems.map((item) => normalizeKeyword(item.keyword)).filter(Boolean)));
    const { map: intentMap, notice: intentNotice } = await getIntentMap(uniqueKeywords, languageName);
    if (intentNotice) notices.push(intentNotice);

    const results = slicedItems.map((item) => {
      const keyword = normalizeText(item.keyword);
      const intentInfo = intentMap.get(normalizeKeyword(keyword));
      const { score: competitionScore, label: competitionLabel } = normalizeCompetition(item);
      const match = buildMatch(keyword, crawl);
      const intent = intentInfo?.intent || "Unavailable";
      const priorityScore = buildPriority(match.score, item.search_volume, intent, competitionScore);
      return {
        keyword,
        searchVolume: safeNumber(item.search_volume) || 0,
        cpc: safeNumber(item.cpc),
        lowTopOfPageBid: safeNumber(item.low_top_of_page_bid),
        highTopOfPageBid: safeNumber(item.high_top_of_page_bid),
        topOfPageBidRange: buildBidRange(item.low_top_of_page_bid, item.high_top_of_page_bid),
        competitionScore,
        competitionLabel,
        intent,
        matchScore: match.score,
        matchReason: match.reason,
        entryLabel: buildEntryLabel(match.score, intent),
        priorityScore,
        lastUpdated: intentInfo?.lastUpdated || item.last_updated_time || null
      };
    })
      .sort((left, right) => right.priorityScore - left.priorityScore || right.searchVolume - left.searchVolume)
      .slice(0, limit);

    const avgSearchVolume = results.length
      ? Math.round(results.reduce((sum, item) => sum + (item.searchVolume || 0), 0) / results.length)
      : 0;
    const avgCpcRaw = results.filter((item) => item.cpc !== null);
    const avgCpc = avgCpcRaw.length
      ? avgCpcRaw.reduce((sum, item) => sum + item.cpc, 0) / avgCpcRaw.length
      : 0;
    const highCompetitionShare = results.length
      ? Math.round((results.filter((item) => (item.competitionScore || 0) >= 70).length / results.length) * 100)
      : 0;

    sendJson(res, 200, {
      success: true,
      source: "DataForSEO",
      target: {
        url,
        targetType,
        locationName,
        languageName
      },
      crawl,
      overview: {
        keywordCount: results.length,
        avgSearchVolume,
        avgCpc: Number(avgCpc.toFixed(2)),
        highCompetitionShare,
        analyzedAt: new Date().toISOString()
      },
      notices,
      results
    });
  } catch (error) {
    sendJson(res, 500, {
      error: error.message || "Analysis failed"
    });
  }
};
