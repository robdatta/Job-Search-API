const cheerio = require('cheerio');
const { getWithRetry } = require('../utils/http');
const { normalizeJob } = require('../utils/normalize');

const ID = 'dice';
const LABEL = 'Dice';
const HOMEPAGE = 'https://www.dice.com';

async function search({ q, location, limit = 20, remote }) {
  const params = new URLSearchParams({
    q: q || '',
    countryCode: 'US',
    radius: '30',
    radiusUnit: 'mi',
    page: '1',
    pageSize: String(Math.min(limit, 50)),
    language: 'en',
  });
  if (location) params.set('location', location);
  if (remote === true) params.set('filters.isRemote', 'true');

  const url = `${HOMEPAGE}/jobs?${params}`;
  const { data: html } = await getWithRetry(url, { headers: { Referer: HOMEPAGE } }, 2);

  const jobs = parseEmbedded(html, limit);
  if (jobs.length) return jobs;
  return parseHtmlCards(html, limit);
}

function parseEmbedded(html, limit) {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return [];
  try {
    const data = JSON.parse(m[1]);
    const stack = [data];
    let results = null;
    while (stack.length && !results) {
      const n = stack.pop();
      if (!n || typeof n !== 'object') continue;
      if (Array.isArray(n.data) && n.data[0]?.title && (n.data[0]?.jobLocation || n.data[0]?.companyName)) {
        results = n.data;
        break;
      }
      for (const k of Object.keys(n)) stack.push(n[k]);
    }
    if (!Array.isArray(results)) return [];
    return results.slice(0, limit).map((it) => normalizeJob({
      source_id: it.id || it.jobId || it.guid,
      title: it.title,
      company: it.companyName,
      location: it.jobLocation?.displayName || it.jobLocation,
      employment_text: it.employmentType,
      employment_type: mapEmployment(it.employmentType),
      posted_date_iso: it.postedDate,
      apply_url: it.detailsPageUrl ? (it.detailsPageUrl.startsWith('http') ? it.detailsPageUrl : `${HOMEPAGE}${it.detailsPageUrl}`) : null,
      description_snippet: it.summary,
      remote: !!it.isRemote,
      easy_apply: !!it.easyApply,
      sponsored: !!it.isHighlighted,
    }, ID)).filter((j) => j.title);
  } catch (_) {
    return [];
  }
}

function parseHtmlCards(html, limit) {
  const $ = cheerio.load(html);
  const jobs = [];
  $('[data-testid="job-card"]').each((_, el) => {
    if (jobs.length >= limit) return false;
    const card = $(el);
    const titleLink = card.find('[data-testid="job-search-job-detail-link"]').first();
    const title = titleLink.text().trim();
    const href = titleLink.attr('href') || card.find('[data-testid="job-search-job-card-link"]').attr('href');
    const company = card.find('img').first().attr('alt') || '';
    const texts = [];
    card.find('div').each((_, d) => {
      const t = $(d).clone().children('div,a,img,svg,button').remove().end().text().trim();
      if (t && t.length < 80) texts.push(t);
    });
    const location = texts.find((t) => /,/.test(t) && !/apply|sponsored|full|part|contract|today|hour|ago|remote/i.test(t)) || texts.find((t) => /remote/i.test(t)) || '';
    const posted = texts.find((t) => /(today|hour|day|week|month|ago|posted)/i.test(t)) || '';
    const empType = texts.find((t) => /(full[- ]?time|part[- ]?time|contract|internship)/i.test(t)) || '';
    const sponsored = texts.some((t) => /sponsored/i.test(t));
    const remote = /remote/i.test(location) || texts.some((t) => /remote/i.test(t));
    if (!title) return;
    jobs.push(normalizeJob({
      title,
      company: company.trim(),
      location: location.trim(),
      apply_url: href ? (href.startsWith('http') ? href : `${HOMEPAGE}${href}`) : null,
      posted_text: posted,
      employment_text: empType,
      employment_type: mapEmployment(empType),
      sponsored,
      remote,
    }, ID));
  });
  return jobs;
}

function mapEmployment(s) {
  if (!s) return null;
  const t = String(s).toLowerCase();
  if (t.includes('intern')) return 'internship';
  if (t.includes('contract')) return 'contract';
  if (t.includes('part')) return 'part_time';
  if (t.includes('full')) return 'full_time';
  return null;
}

module.exports = { id: ID, label: LABEL, homepage: HOMEPAGE, search };
