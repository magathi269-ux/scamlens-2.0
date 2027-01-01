import React, {useEffect,useState} from 'react';
import {ArrowUpRight, CheckCircle2, Circle, Phone, Volume2, Share2, ShieldCheck, AlertTriangle, Info, Copy} from 'lucide-react';
import guide from '../../shared/guide.json';
import {getPlan,safetySummary} from './guide.js';

const SPEECH_LANG={English:'en-IN',Tamil:'ta-IN',Hindi:'hi-IN',Tanglish:'en-IN',Hinglish:'hi-IN'};
export default function DecisionGuide({result,language,stage,setStage}) {
  const plan = getPlan(result,stage,language,guide);
  const [done,setDone]=useState([]);
  const [feedback,setFeedback]=useState('');
  const [speaking,setSpeaking]=useState(false);
  const ui=guide.ui;
  useEffect(()=>{setDone([]);setFeedback('');},[result,stage,language]);
  useEffect(()=>()=>{if('speechSynthesis' in window)window.speechSynthesis.cancel();},[]);
  const summary=safetySummary(plan,stage,guide,language);
  async function share(){
    setFeedback('');
    try{
      if(navigator.share) {await navigator.share({title:'ScamLens safety steps',text:summary});return;}
      if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(summary);setFeedback('Safety steps copied. Paste them into a message to someone you trust.');return;}
      setFeedback('Copy the safety steps from the box below.');
    }catch(e){if(e.name!=='AbortError')setFeedback('Copy the safety steps from the box below.');}
  }
  function read(){
    if(!('speechSynthesis'in window)){setFeedback('Read aloud is not available on this device.');return;}
    const synth=window.speechSynthesis;
    if(speaking){synth.cancel();setSpeaking(false);return;}
    const lang=SPEECH_LANG[language];
    // Avoid remote voices: speech remains on device when a supported local voice exists.
    const voice=synth.getVoices().find(v=>v.localService && v.lang.toLowerCase()===lang.toLowerCase()) ||
      synth.getVoices().find(v=>v.localService && v.lang.toLowerCase().startsWith(lang.split('-')[0]));
    if(!voice){setFeedback('No matching local voice is available. Enable a device voice for your chosen language.');return;}
    const utterance=new SpeechSynthesisUtterance([plan.heading,...plan.actions].join('. '));
    utterance.lang=lang;utterance.voice=voice;utterance.rate=.9;
    utterance.onend=()=>setSpeaking(false);utterance.onerror=()=>{setSpeaking(false);setFeedback('Could not read aloud on this device.');};
    synth.cancel();setSpeaking(true);synth.speak(utterance);
  }
  return <div className="decision-guide">
    {result?.mode==='scam'&&<div className="intent-card">
      <div className="intent-top"><span><ShieldCheck size={18}/> {ui.intent[language]}</span><small>{plan.intent.source==='llm'?'LLM interpretation':'Rule-based interpretation'}</small></div>
      <h3>{plan.title}</h3><p>{plan.why}</p>
      {plan.intent.quote&&<blockquote>{plan.intent.quote}</blockquote>}
      <small>{ui.uncertainty[language]}</small>
    </div>}
    <div className="stage-heading"><h3>{ui.stage[language]}</h3><p>{ui.chooseStage[language]}</p></div>
    <div className="stage-options" role="group" aria-label={ui.stage[language]}>
      {Object.entries(guide.stages).map(([id,entry])=><button type="button" key={id} className={stage===id?'selected':''} aria-pressed={stage===id} onClick={()=>setStage(id)}>
        {stage===id?<CheckCircle2 size={19}/>:<Circle size={19}/>}<span>{entry.title[language]}</span>
      </button>)}
    </div>
    <section className={'safety-plan '+(stage==='paid'?'urgent-plan':'')}>
      <div className="plan-title"><span className="plan-icon">{stage==='paid'?<AlertTriangle size={21}/>:<ShieldCheck size={21}/>}</span><div><small>{ui.decision[language]}</small><h3>{plan.heading}</h3></div></div>
      <div className="plan-progress"><span>{done.length} / {plan.actions.length} completed</span><div><span style={{width:(done.length/plan.actions.length*100)+'%'}}/></div></div>
      <ol className="step-list">{plan.actions.map((a,i)=><li key={i}><label className={done.includes(i)?'completed':''}><input type="checkbox" checked={done.includes(i)} onChange={e=>setDone(d=>e.target.checked?[...d,i]:d.filter(n=>n!==i))}/><span>{a}</span></label></li>)}</ol>
      {stage==='paid'&&<div className="report-actions"><a className="call-button" href="tel:1930"><Phone size={18}/> 1930 (India)</a><a href={guide.sources.report.url} target="_blank" rel="noopener noreferrer" className="portal-button">Report fraud <ArrowUpRight size={16}/></a></div>}
      <div className="guide-tools"><button type="button" className="secondary" onClick={read}><Volume2 size={18}/>{speaking?'Stop':ui.listen[language]}</button><button type="button" className="secondary" onClick={share}><Share2 size={18}/>{ui.share[language]}</button></div>
      {feedback&&<div className="notice" role="status"><Info size={16}/><span>{feedback}</span></div>}
      <details className="share-details"><summary><Copy size={15}/> Preview shareable steps</summary><textarea aria-label="Shareable safety steps" value={summary} readOnly rows={5}/></details>
      <div className="source-links"><strong>{ui.sources[language]}</strong><a href={guide.sources.rbi.url} target="_blank" rel="noopener noreferrer">RBI <ArrowUpRight size={13}/></a>{stage!=='before'&&<a href={guide.sources.i4c.url} target="_blank" rel="noopener noreferrer">MHA / I4C <ArrowUpRight size={13}/></a>}</div>
    </section>
  </div>
}
