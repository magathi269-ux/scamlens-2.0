// Matches backend masking. Never follows or fetches a link.
export function redactForAnalysis(text) {
  return text.replace(/(?:https?:\/\/|www\.)[^\s<>"']+/gi, match => {
    try {
      const url = new URL(/^www\./i.test(match) ? 'https://'+match : match);
      return 'https://'+url.hostname;
    } catch { return '[link removed]'; }
  }).replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email removed]')
    .replace(/\b(otp|pin|password|passcode|cvv|security code)(\s+(?:is|was|code)\s+|\s*[:=]\s*)(?!\[)([^\s,;.!?]+)/gi, '$1$2[secret removed]')
    .replace(/\d(?:[ -]?\d){3,}/g,'[number removed]');
}
export function getIntent(result, guide) {
  if (!result || result.mode !== 'scam') return {id:'unknown',source:'rules'};
  const semantic = result.intent;
  // Only known intents are allowed to select predefined guidance.
  if (semantic?.source==='llm' && guide.intents[semantic.id] && semantic.id !== 'unknown' && typeof semantic.quote==='string') return semantic;
  for (const [id,intent] of Object.entries(guide.intents)) {
    const match = result.evidence?.find(e=>intent.categories.includes(e.category));
    if (match) return {id,source:'rules',quote:match.text};
  }
  return {id:'unknown',source:'rules'};
}
export function getPlan(result, stage, language, guide) {
  const intent = getIntent(result, guide);
  const entry = guide.intents[intent.id];
  const selected = guide.stages[stage] || guide.stages.before;
  const actions = [...selected.actions[language]];
  if (stage === 'before' && result?.mode === 'scam' && intent.id !== 'unknown') actions.unshift(entry.action[language]);
  return {intent, title:entry.title[language], why:entry.why[language], heading:selected.heading[language], actions:[...new Set(actions)]};
}
export function safetySummary(plan, stage, guide, language) {
  // Intentionally never includes source message, quote, sender or suspicious URL.
  return ['ScamLens 2.0', guide.ui.uncertainty[language], plan.heading, ...plan.actions.map((a,i)=>`${i+1}. ${a}`),
    stage==='paid' ? 'https://cybercrime.gov.in/' : guide.sources.rbi.url].join('\n');
}
