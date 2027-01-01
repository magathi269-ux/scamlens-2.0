import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {redactForAnalysis,getIntent,getPlan,safetySummary} from './guide.js';
import {analyzeLocal} from './engine.js';
const guide=JSON.parse(readFileSync(new URL('../../shared/guide.json',import.meta.url),'utf8'));
const rules=JSON.parse(readFileSync(new URL('../../shared/rules.json',import.meta.url),'utf8'));

test('mask codes, email, link path and grouped number without altering prose',()=>{
 const input='Send OTP: 123456 to sample@example.test; https://example.test/path?secret=demo or 98765 43210';
 const masked=redactForAnalysis(input);
 for(const invalid of ['123456','sample@example.test','secret=demo','98765','43210'])assert.ok(!masked.includes(invalid),invalid);
 assert.ok(masked.includes('Send OTP'));
 assert.equal(redactForAnalysis(masked),masked);
});
test('rule-derived guide and an LLM interpretation both map to fixed advice',()=>{
 const result=analyzeLocal('Send your OTP immediately','scam','English',rules);
 assert.equal(getIntent(result,guide).id,'credentials');
 result.intent={id:'payment',source:'llm',quote:'payment'};
 assert.equal(getPlan(result,'before','English',guide).intent.id,'payment');
 result.intent={id:'invented',source:'llm',quote:'payment'};
 assert.equal(getIntent(result,guide).id,'credentials');
});
test('recovery steps are usable without a message, all languages and stages',()=>{
 for(const language of rules.languages)for(const stage of Object.keys(guide.stages)){
  const plan=getPlan(null,stage,language,guide);
  assert.ok(plan.heading&&plan.actions.length>=2);
  assert.ok(plan.actions.every(Boolean));
  if(stage==='paid')assert.ok(plan.actions.some(a=>a.includes('1930')));
 }
});
test('share excludes original message, private quote and submitted host',()=>{
 const result=analyzeLocal('Send your OTP at https://not-real.example/123456','scam','English',rules);
 const plan=getPlan(result,'paid','English',guide);
 const summary=safetySummary(plan,'paid',guide,'English');
 assert.ok(summary.includes('1930'));assert.ok(!summary.includes('123456'));assert.ok(!summary.includes('not-real.example'));
});
