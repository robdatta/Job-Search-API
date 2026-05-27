const cheerio = require('cheerio');
const { getWithRetry } = require('../utils/http');
const { normalizeJob } = require('../utils/normalize');

const ID = 'indeed';
const LABEL = 'Indeed';
const HOMEPAGE = 'https://www.indeed.com';

async function search({ q, location, limit = 20, remote }) {
  const params = new URLSearchParams({
    q: q || '',
    l: location || '',
    sort: 'date',
  });
  if (remote === true) params.set('sc', '0kf:attr(DSQF7);');

  const url = `${HOMEPAGE}/jobs?${params}`;
  const { data: html } = await getWithRetry(url, {
    headers: {
      'Referer': HOMEPAGE,
      'Sec-Fetch-Site': 'same-origin',
    },
  }, 2);

  const jobs = parseEmbeddedMosaic(html, limit);
  if (jobs.length) return jobs;
  return parseHtmlCards(html, limit);
}

function parseEmbeddedMosaic(html, limit) {
  const m = html.match(/window\.mosaic\.providerData\["mosaic-provider-jobcards"\]\s*=\s*(\{[\s\S]*?\});/);
  if (!m) return [];
  try {
    const data = JSON.parse(m[1]);
    const results = data?.metaData?.mosaicProviderJobCardsModel?.results
      || data?.metaData?.mosaicProviderJobCardsModel?.jobcards
      || [];
    return results.slice(0, limit).map((r) => normalizeJob({
      source_id: r.jobkey,
      title: r.title || r.displayTitle,
      company: r.company,
      location: r.formattedLocation || r.jobLocationCity,
      employment_text: (r.jobTypes || []).join(', '),
      posted_text: r.formattedRelativeTime,
      apply_url: r.jobkey ? `${HOMEPAGE}/viewjob?jk=${r.jobkey}` : null,
      description_snippet: r.snippet,
      remote: !!r.remoteLocation,
      sponsored: !!r.sponsored || !!r.pubDate,
      salary_text: r.salarySnippet?.text || r.estimatedSalary?.formattedRange,
    }, ID));
  } catch (_) {
    return [];
  }
}

function parseHtmlCards(html, limit) {
  const $ = cheerio.load(html);
  const jobs = [];
  $('div.job_seen_beacon, td.resultContent, .jobsearch-SerpJobCard').each((_, el) => {
    const card = $(el);
    const title = card.find('h2.jobTitle a span[title], h2.jobTitle span, .jobTitle a').first().text();
    const company = card.find('[data-testid="company-name"], .companyName, span.companyName').first().text();
    const location = card.find('[data-testid="text-location"], .companyLocation').first().text();
    const snippet = card.find('.job-snippet, [data-testid="belowJobSnippet"]').first().text();
    const salary = card.find('[data-testid="attribute_snippet_testid"], .salary-snippet').first().text();
    const posted = card.find('[data-testid="myJobsStateDate"], .date').first().text();
    const link = card.find('h2.jobTitle a, .jobTitle a').first().attr('href');
    if (!title) return;
    jobs.push(normalizeJob({
      title,
      company,
      location,
      apply_url: link ? (link.startsWith('http') ? link : `${HOMEPAGE}${link}`) : null,
      description_snippet: snippet,
      salary_text: salary,
      posted_text: posted,
    }, ID));
  });
  return jobs.slice(0, limit);
}

module.exports = { id: ID, label: LABEL, homepage: HOMEPAGE, search };
