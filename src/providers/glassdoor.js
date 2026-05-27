const cheerio = require('cheerio');
const { getWithRetry } = require('../utils/http');
const { normalizeJob } = require('../utils/normalize');

const ID = 'glassdoor';
const LABEL = 'Glassdoor';
const HOMEPAGE = 'https://www.glassdoor.com';

async function search({ q, location, limit = 20, remote }) {
  const params = new URLSearchParams({
    sc: 'keyword',
    sc_keyword: q || '',
  });
  if (location) params.set('locKeyword', location);
  if (remote === true) params.set('remoteWorkType', '1');

  const url = `${HOMEPAGE}/Job/jobs.htm?${params}`;
  const { data: html } = await getWithRetry(url, { headers: { Referer: HOMEPAGE } }, 2);

  const jobs = parseEmbeddedJson(html, limit);
  if (jobs.length) return jobs;
  return parseHtmlCards(html, limit);
}

function parseEmbeddedJson(html, limit) {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return [];
  try {
    const data = JSON.parse(m[1]);
    const queries = data?.props?.pageProps?.dehydratedState?.queries || [];
    let jobListings = [];
    for (const q of queries) {
      const j = q?.state?.data?.jobListings?.jobListings;
      if (Array.isArray(j)) { jobListings = j; break; }
    }
    return jobListings.slice(0, limit).map((j) => {
      const jv = j.jobview || j;
      const header = jv.header || {};
      const job = jv.job || {};
      return normalizeJob({
        source_id: jv.jobListingId || header.adOrderId,
        title: header.jobTitleText || job.jobTitleText,
        company: header.employerNameFromSearch || header.employer?.name,
        location: header.locationName || header.locationCity,
        posted_text: header.ageInDays != null ? `${header.ageInDays} days ago` : null,
        apply_url: header.jobLink ? (header.jobLink.startsWith('http') ? header.jobLink : `${HOMEPAGE}${header.jobLink}`) : null,
        description_snippet: job.description,
        company_rating: header.rating || header.employer?.shortName ? header.rating : null,
        company_logo: header.employerLogo || null,
        salary_text: header.payPeriodAdjustedPay?.p10 && header.payPeriodAdjustedPay?.p90
          ? `${header.payPeriodAdjustedPay.p10}-${header.payPeriodAdjustedPay.p90}` : null,
        easy_apply: !!header.easyApply,
        sponsored: !!header.sponsored,
      }, ID);
    }).filter((j) => j.title);
  } catch (_) {
    return [];
  }
}

function parseHtmlCards(html, limit) {
  const $ = cheerio.load(html);
  const jobs = [];
  $('li.react-job-listing, [data-test="jobListing"]').each((_, el) => {
    const card = $(el);
    const title = card.find('[data-test="job-title"], a.jobLink').first().text();
    const company = card.find('[data-test="employer-name"], .jobEmpolyerName').first().text();
    const location = card.find('[data-test="emp-location"], .loc').first().text();
    const salary = card.find('[data-test="detailSalary"], .salaryEstimate').first().text();
    const link = card.find('a.jobLink, [data-test="job-title"]').first().attr('href');
    if (!title) return;
    jobs.push(normalizeJob({
      source_id: card.attr('data-id'),
      title,
      company,
      location,
      apply_url: link ? (link.startsWith('http') ? link : `${HOMEPAGE}${link}`) : null,
      salary_text: salary,
    }, ID));
  });
  return jobs.slice(0, limit);
}

module.exports = { id: ID, label: LABEL, homepage: HOMEPAGE, search };
