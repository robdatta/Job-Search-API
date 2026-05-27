const pLimit = require('p-limit');
const { PROVIDERS, ALL_IDS } = require('./providers');
const { dedupe } = require('./utils/normalize');
const { withCache } = require('./utils/cache');

const maxConcurrency = parseInt(process.env.MAX_CONCURRENCY, 10) || 4;

function parseSources(raw) {
  if (!raw) return ALL_IDS;
  const list = Array.isArray(raw) ? raw : String(raw).split(',');
  return list.map((s) => s.trim().toLowerCase()).filter((s) => ALL_IDS.includes(s));
}

function annualize(value, period) {
  if (value == null) return null;
  switch (period) {
    case 'HOUR':  return value * 2080;
    case 'WEEK':  return value * 52;
    case 'MONTH': return value * 12;
    case 'YEAR':  return value;
    default:
      return value < 1000 ? value * 2080 : value;
  }
}

function applySalaryFilter(jobs, salary_min, salary_max) {
  const minF = salary_min != null && salary_min !== '' ? parseFloat(salary_min) : null;
  const maxF = salary_max != null && salary_max !== '' ? parseFloat(salary_max) : null;
  if ((minF == null || isNaN(minF)) && (maxF == null || isNaN(maxF))) return { jobs, dropped: 0 };

  let dropped = 0;
  const filtered = jobs.filter((j) => {
    if (j.salary_min == null && j.salary_max == null) { dropped++; return false; }
    const jMinAnnual = annualize(j.salary_min, j.salary_period);
    const jMaxAnnual = annualize(j.salary_max, j.salary_period) ?? jMinAnnual;
    if (minF != null && !isNaN(minF) && jMaxAnnual != null && jMaxAnnual < minF) { dropped++; return false; }
    if (maxF != null && !isNaN(maxF) && jMinAnnual != null && jMinAnnual > maxF) { dropped++; return false; }
    return true;
  });
  return { jobs: filtered, dropped };
}

async function searchSource(id, params) {
  const provider = PROVIDERS[id];
  const started = Date.now();
  try {
    const fetchParams = { q: params.q, location: params.location, remote: params.remote, limit: params.limit };
    const result = await withCache(id, fetchParams, async () => ({
      jobs: await provider.search(fetchParams),
    }));
    const { jobs: filtered, dropped } = applySalaryFilter(result.jobs, params.salary_min, params.salary_max);
    return {
      source: id,
      label: provider.label,
      status: 'ok',
      cached: !!result.cached,
      response_time_ms: Date.now() - started,
      job_count: filtered.length,
      salary_filtered_out: dropped,
      jobs: filtered,
    };
  } catch (err) {
    return {
      source: id,
      label: provider.label,
      status: 'error',
      cached: false,
      response_time_ms: Date.now() - started,
      job_count: 0,
      salary_filtered_out: 0,
      jobs: [],
      error: errorSummary(err),
    };
  }
}

function errorSummary(err) {
  if (!err) return 'unknown';
  if (err.response) return `http_${err.response.status}`;
  if (err.code) return err.code;
  return err.message ? err.message.slice(0, 120) : 'unknown';
}

async function searchAll(params) {
  const sources = parseSources(params.sources);
  const limit = pLimit(maxConcurrency);
  const perSource = Math.min(parseInt(params.results_per_source, 10) || 10, 50);
  const started = Date.now();

  const results = await Promise.all(
    sources.map((id) => limit(() => searchSource(id, {
      q: params.q,
      location: params.location,
      remote: params.remote === true || params.remote === 'true',
      limit: perSource,
      salary_min: params.salary_min,
      salary_max: params.salary_max,
    })))
  );

  const merged = [];
  for (const r of results) merged.push(...r.jobs);
  const deduped = params.dedupe === false || params.dedupe === 'false' ? merged : dedupe(merged);

  return {
    query: params.q || '',
    location: params.location || '',
    salary_min: params.salary_min ? parseFloat(params.salary_min) : null,
    salary_max: params.salary_max ? parseFloat(params.salary_max) : null,
    sources_queried: sources,
    response_time_ms: Date.now() - started,
    total_results: deduped.length,
    total_raw: merged.length,
    duplicates_removed: merged.length - deduped.length,
    source_status: results.map(({ jobs, ...meta }) => meta),
    jobs: deduped,
  };
}

module.exports = { searchAll, searchSource, parseSources, applySalaryFilter, annualize };
