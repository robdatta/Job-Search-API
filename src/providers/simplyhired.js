const cheerio = require('cheerio');
const { getWithRetry } = require('../utils/http');
const { normalizeJob } = require('../utils/normalize');

const ID = 'simplyhired';
const LABEL = 'SimplyHired';
const HOMEPAGE = 'https://www.simplyhired.com';

async function search({ q, location, limit = 20, remote }) {
  const params = new URLSearchParams({
    q: q || '',
    l: location || '',
  });
  if (remote === true) params.set('fjt', 'remote');

  const url = `${HOMEPAGE}/search?${params}`;
  const { data: html } = await getWithRetry(url, { headers: { Referer: HOMEPAGE } }, 2);
  const $ = cheerio.load(html);

  const jobs = [];
  $('li.css-0, article.SerpJob-jobCard, [data-testid="searchSerpJob"], li[data-jobkey]').each((_, el) => {
    const card = $(el);
    const title = card.find('h2 a, .jobposting-title a, [data-testid="searchSerpJobTitle"] a').first().text();
    const company = card.find('[data-testid="companyName"], .jobposting-company, span.jobposting-company').first().text();
    const location = card.find('[data-testid="searchSerpJobLocation"], .jobposting-location').first().text();
    const snippet = card.find('[data-testid="searchSerpJobSnippet"], .jobposting-snippet, p.jobposting-snippet').first().text();
    const salary = card.find('[data-testid="searchSerpJobSalaryEst"], .jobposting-salary').first().text();
    const posted = card.find('[data-testid="searchSerpJobDateStamp"], time').first().text();
    const link = card.find('h2 a, .jobposting-title a, [data-testid="searchSerpJobTitle"] a').first().attr('href');
    if (!title) return;
    jobs.push(normalizeJob({
      source_id: card.attr('data-jobkey') || link,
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
