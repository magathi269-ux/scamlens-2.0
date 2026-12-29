// Shared rule definitions are used by both this on-device engine and FastAPI.
const URL_PATTERN = /(?:https?:\/\/|www\.)[^\s<>"']+/gi;
const CONTEXT = /\b(?:quoted|quote|reported|someone said|they said|he said|she said|example of|do not say)\b/i;
const NEGATION = /(?:never|do not|don't|should not)\s+$/i;

export function inspectLinks(text, config) {
  const links = [];
  for (const match of [...text.matchAll(URL_PATTERN)].slice(0, 10)) {
    const raw = match[0].replace(/[.,;!?)]+$/, '');
    try {
      const u = new URL(/^www\./i.test(raw) ? 'https://' + raw : raw);
      const host = u.hostname.toLowerCase().replace(/\.$/, '');
      const reasons = [];
      if (config.url.shorteners.includes(host)) reasons.push('Shortened URL');
      if (u.username || u.password) reasons.push('Hidden destination / user information');
      if (host.includes('xn--')) reasons.push('Internationalized domain; check spelling');
      if (/^\d+\.\d+\.\d+\.\d+$|^\[.*\]$/.test(host)) reasons.push('Numeric IP instead of a domain');
      if (host.split('.').length >= 5) reasons.push('Many subdomains');
      links.push({ host, status: reasons.length ? 'Caution' : 'Not verified', reasons, text: raw });
    } catch { /* malformed link: don't open it */ }
  }
  return links;
}

export function analyzeLocal(text, mode, language, config) {
  const copy = config.copy[language];
  let score = 0;
  const evidence = [];
  const links = inspectLinks(text, config);
  if (mode !== 'claim') {
    for (const rule of config.rules) {
      if (!rule.modes.includes(mode)) continue;
      const matches = rule.patterns.flatMap(p => [...text.matchAll(new RegExp(p, 'gi'))]);
      matches.sort((a, b) => a.index - b.index || b[0].length - a[0].length);
      const found = matches.find(m => !NEGATION.test(text.slice(Math.max(0, m.index - 20), m.index)));
      if (found) {
        score += rule.weight;
        evidence.push({text:found[0], category:rule.category, reason:rule.explanation[language], source:'rule'});
      }
    }
    if (mode === 'scam') {
      const flagged = links.filter(l => l.reasons.length);
      if (flagged.length) {
        score += 35;
        for (const l of flagged.slice(0,3)) evidence.push({text:l.text, category:'URL warning', reason:config.url.explanation[language],source:'url'});
      }
    }
  }
  score = Math.min(100, score);
  const contextual = mode === 'social' && CONTEXT.test(text);
  return {
    mode, language, score: mode === 'claim' ? null : score,
    level:mode === 'claim' ? 'Unverified' : score >= 60 ? 'High' : score >= 30 ? 'Medium' : 'Low',
    category:mode === 'claim' ? 'Claim verification' : evidence[0]?.category || 'No clear signals',
    explanation:mode === 'claim' ? copy.claim : evidence.length ? copy.found : copy.none,
    actions:copy[{scam:'scamActions',social:'socialActions',claim:'claimActions'}[mode]],
    evidence, links:links.map(({text,...rest})=>rest), source:'local-rules',
    review_recommended:!!evidence.length || contextual,
    notices:contextual ? [copy.context] : [],
    ...(mode === 'claim' ? {verification:{status:'unverified',reviews:[],message:'No online evidence has been checked yet.'}} : {})
  };
}
