import React, { useEffect, useRef, useState } from 'react';
import { ShieldCheck, MessageSquareWarning, MessagesSquare, SearchCheck, Globe2, FileAudio, FileText, LockKeyhole, ChevronRight, AlertCircle, Wifi, WifiOff, CheckCircle2, ExternalLink, ArrowRight, X, ScanLine, Link2, LoaderCircle, Clock3, Info, UploadCloud, Copy, Check } from 'lucide-react';
import rules from '../../shared/rules.json';
import { analyzeLocal } from './engine';

const API = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const MODES = [
  {id:'scam', title:'Scam inspector', sub:'Fraud, phishing & suspicious links', icon:MessageSquareWarning, placeholder:'Paste a suspicious SMS, chat or email here…', example:'Your account will be blocked today. Send your OTP immediately.'},
  {id:'social', title:'Social inspector', sub:'Hate speech, abuse & harassment', icon:MessagesSquare, placeholder:'Paste a message, comment or conversation excerpt…', example:'You are worthless. You better stay silent.'},
  {id:'claim', title:'Claim checker', sub:'Find related published fact checks', icon:SearchCheck, placeholder:'Paste a claim or forwarded news message…', example:'Drinking warm water prevents all viral infections.'},
];
const SOURCES = {'local-rules':'On-device rules','server-rules':'Server rules','rules+ai':'Rules + AI context','factcheck-search':'Published fact-check search'};
const formatTime = sec => Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0');
function safeLink(value) { try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password ? u.href : null; } catch { return null; } }

async function request(path, options={}, timeout=35000) {
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(), timeout);
  try {
    const res = await fetch(API+path,{...options,signal:controller.signal,cache:'no-store'});
    if (!res.ok) {
      const body = await res.json().catch(()=>({}));
      throw new Error(typeof body.detail === 'string' ? body.detail : 'The service could not complete the request.');
    }
    return await res.json();
  } finally { clearTimeout(timer); }
}

function Result({result, onCopy}) {
  const [copied,setCopied] = useState(false);
  const tone = result.level.toLowerCase();
  return <div className="result-content">
    <div className={'verdict '+tone}>
      <div className="verdict-summary">
        <div className="verdict-top"><span className="verdict-label">{result.mode==='claim'?'Verification status':'Risk indicators'}</span><span className="source-tag">{SOURCES[result.source] || result.source}</span></div>
        <h2>{result.mode==='claim' ? 'Unverified claim' : result.level==='Low' ? 'Few or no warning signs' : result.level+' warning signs'}</h2>
        <p>{result.explanation}</p>
      </div>
      {result.score!==null && <div className="score"><strong>{result.score}</strong><span>/ 100</span><small>Heuristic score</small></div>}
    </div>
    {result.score!==null && <div className="risk-track" aria-label={'Heuristic score '+result.score+' out of 100'}><div style={{width:result.score+'%'}} className={tone}/></div>}
    {result.notices?.map((notice,i)=><div className="notice" key={i}><Info size={17}/><span>{notice}</span></div>)}
    {result.transcript && <div className="result-section"><h3><FileAudio size={19}/> Transcribed audio</h3><div className="transcript">{result.transcript}</div></div>}
    {result.verification && <div className="result-section"><h3><SearchCheck size={19}/> Related evidence</h3><p className="muted">{result.verification.message}</p>
      {result.verification.reviews.map((review,i)=><article className="review" key={i}><div className="review-meta">{review.publisher}{review.date?' · '+review.date:''}</div><p>{review.claim}</p><div className="review-bottom"><span>{review.rating}</span>{safeLink(review.url)&&<a href={safeLink(review.url)} target="_blank" rel="noopener noreferrer">Read review <ExternalLink size={14}/></a>}</div></article>)}
    </div>}
    {result.mode!=='claim' && <div className="result-section"><h3><ScanLine size={19}/> What we noticed <span className="count">{result.evidence.length}</span></h3>
      {result.evidence.length===0 ? <p className="muted empty-evidence">No matching indicators. This is not a guarantee of safety.</p> : result.evidence.map((e,i)=><article className="evidence" key={i}><div className="evidence-heading"><span>{e.category}</span><small>{e.source==='ai'?'AI context':'Rule'}</small></div><div className="quote">“{e.text}”</div><p>{e.reason}</p>{typeof e.start_time==='number'&&<span className="timestamp"><Clock3 size={14}/> {formatTime(e.start_time)} – {formatTime(e.end_time)}</span>}</article>)}
    </div>}
    {!!result.links?.length && <div className="result-section"><h3><Link2 size={19}/> Link inspection</h3><p className="muted">Links are inspected by their structure, never opened.</p>{result.links.map((l,i)=><div className="link-result" key={i}><strong>{l.host}</strong><span>{l.status}</span>{l.reasons.length>0&&<p>{l.reasons.join(' · ')}</p>}</div>)}</div>}
    <div className="result-section next-actions"><h3><ShieldCheck size={19}/> What you can do next</h3>{result.actions.map((action,i)=><div className="action-row" key={i}><CheckCircle2 size={18}/><span>{action}</span></div>)}</div>
    <div className="result-footer"><span>Decision support, not a final verdict.</span><button className="text-button" onClick={async()=>{ try{await onCopy();setCopied(true);setTimeout(()=>setCopied(false),1800)}catch{setCopied(false)}}}>{copied?<Check size={16}/>:<Copy size={16}/>} {copied?'Copied':'Copy summary'}</button></div>
  </div>;
}

export default function App() {
  const [mode,setMode]=useState('scam'), [language,setLanguage]=useState('English'), [inputType,setInputType]=useState('text');
  const [text,setText]=useState(''), [audio,setAudio]=useState(null), [online,setOnline]=useState(false);
  const [network,setNetwork]=useState(navigator.onLine), [health,setHealth]=useState(null), [result,setResult]=useState(null);
  const [busy,setBusy]=useState(false), [error,setError]=useState('');
  const fileRef=useRef(null);
  const current=MODES.find(m=>m.id===mode);
  useEffect(()=>{
    const connected=()=>setNetwork(navigator.onLine);
    window.addEventListener('online',connected);window.addEventListener('offline',connected);
    return()=>{window.removeEventListener('online',connected);window.removeEventListener('offline',connected);};
  },[]);
  useEffect(()=>{
    let active=true;
    if(network) request('/api/health',{},3500).then(h=>active&&setHealth(h)).catch(()=>active&&setHealth(null));
    else setHealth(null);
    return()=>{active=false;};
  },[network]);
  const clearResult=()=>{setResult(null);setError('');};
  const selectMode=id=>{setMode(id);clearResult();};
  const chooseType=type=>{setInputType(type);clearResult();if(type==='audio')setOnline(false);};
  const selectFile=file=>{clearResult();if(!file)return;if(file.size>10*1024*1024){setAudio(null);setError('Choose an audio file no larger than 10 MB.');return;}setAudio(file);};
  async function inspect(){
    setError('');setResult(null);
    if(inputType==='text'&&!text.trim()){setError('Paste a message or claim to inspect.');return;}
    if(inputType==='audio'&&(!audio||!online)){setError('Select an audio file and give permission for online transcription.');return;}
    setBusy(true);
    try{
      if(inputType==='text'){
        let local=analyzeLocal(text.trim(),mode,language,rules);
        if(online&&network){
          try { local=await request('/api/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:text.trim(),mode,language,allow_online:true})}); }
          catch { local.notices.push('Online service is unavailable. Showing on-device analysis.'); }
        }else if(online&&!network){local.notices.push('Offline: showing on-device analysis.');}
        setResult(local);
      }else{
        if(!network) throw new Error('Audio transcription requires an internet connection.');
        const data=new FormData();data.append('file',audio);data.append('mode',mode);data.append('language',language);data.append('consent','true');
        setResult(await request('/api/audio',{method:'POST',body:data},100000));
      }
    }catch(e){setError(e.message||'Unable to complete analysis.');}
    finally{setBusy(false);}
  }
  const reset=()=>{setText('');setAudio(null);setOnline(false);if(fileRef.current)fileRef.current.value='';clearResult();};
  async function copySummary(){
    const summary=[`ScamLens • ${result.level}`,result.explanation,...result.actions].join('\n');
    await navigator.clipboard.writeText(summary);
  }
  return <div className="app">
    <header className="topbar"><div className="topbar-inner"><a className="brand" href="/" aria-label="ScamLens home"><div className="brand-symbol"><ShieldCheck size={27} strokeWidth={2.25}/></div><div><strong>ScamLens<span> 2.0</span></strong><small>Scam & Social Safety Inspector</small></div></a><div className="connection"><span className={'status-dot '+(network?'on':'off')}/>{network?(health?'Backend connected':'On-device ready'):'Offline ready'}{network?<Wifi size={17}/>:<WifiOff size={17}/>}</div></div></header>
    <main className="main">
      <section className="intro"><div><div className="eyebrow"><ShieldCheck size={16}/> DIGITAL SAFETY, MADE SIMPLE</div><h1>Think before you trust.</h1><p>Check suspicious messages, harmful conversations and forwarded claims — in a language you understand.</p></div><div className="privacy"><LockKeyhole size={19}/><div><strong>Private by default</strong><span>Text stays on your device unless you choose online analysis.</span></div></div></section>
      <div className="mode-tabs" role="group" aria-label="Choose inspection mode">
        {MODES.map(m=><button type="button" disabled={busy} key={m.id} onClick={()=>selectMode(m.id)} className={'mode-tab '+(mode===m.id?'active':'')} aria-pressed={mode===m.id}><span className="mode-icon"><m.icon size={23}/></span><span><strong>{m.title}</strong><small>{m.sub}</small></span>{mode===m.id&&<ChevronRight size={18} className="selected-chevron"/>}</button>)}
      </div>
      <div className="workspace">
        <section className="panel input-panel">
          <div className="panel-heading"><div><h2><current.icon size={22}/> {current.title}</h2><p>Choose how you want to inspect the content.</p></div><div className="input-toggle" role="group" aria-label="Input type"><button disabled={busy} className={inputType==='text'?'active':''} onClick={()=>chooseType('text')}><FileText size={17}/> Text</button><button disabled={busy} className={inputType==='audio'?'active':''} onClick={()=>chooseType('audio')}><FileAudio size={17}/> Audio</button></div></div>
          <div className="input-pad">
            <div className="language-row"><label htmlFor="language"><Globe2 size={17}/> Result language</label><select id="language" value={language} disabled={busy} onChange={e=>{setLanguage(e.target.value);clearResult();}}>{rules.languages.map(l=><option key={l}>{l}</option>)}</select></div>
            {inputType==='text'?<>
              <label className="field-label" htmlFor="message">{mode==='claim'?'Claim to check':'Message to inspect'}</label>
              <textarea id="message" disabled={busy} value={text} onChange={e=>{setText(e.target.value);clearResult();}} maxLength={5000} placeholder={current.placeholder}/>
              <div className="field-bottom"><button disabled={busy} className="text-button" onClick={()=>{setText(current.example);clearResult();}}>Try a sample <ArrowRight size={15}/></button><small>{text.length}/5000</small></div>
            </>:<>
              <label className="field-label" htmlFor="audio-file">Audio to inspect</label>
              <div className="upload-zone"><UploadCloud size={30}/><strong>{audio?audio.name:'Upload a voice message'}</strong><span>MP3, WAV, M4A, OGG, WebM or FLAC · max 10 MB</span><input id="audio-file" ref={fileRef} type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.flac" disabled={busy} onChange={e=>selectFile(e.target.files[0])}/></div>
              <p className="muted audio-info">Speech is converted to text before analysis. Audio cannot be analyzed offline, and timestamps are shown only when available.</p>
            </>}
            <label className="consent"><input type="checkbox" disabled={busy} checked={online} onChange={e=>{setOnline(e.target.checked);clearResult();}}/><div><strong>{inputType==='audio'?'Allow online audio transcription':mode==='claim'?'Search online fact-checks':'Allow online AI context'}</strong><span>{inputType==='audio'?'Sends your selected audio to Groq, then optionally checks its transcript.':mode==='claim'?'Sends the claim to the configured backend and Google Fact Check service.':'Sends this message to the configured backend and Groq for contextual analysis.'}</span></div></label>
            {online&&health&&!(inputType==='audio'?health.audio:mode==='claim'?health.factcheck:health.online_ai)&&<div className="notice"><Info size={16}/><span>Online service is not configured on this backend. Text rules remain available.</span></div>}
            {error&&<div className="error" role="alert"><AlertCircle size={19}/>{error}</div>}
            <div className="button-row"><button type="button" className="primary" disabled={busy||(inputType==='text'?!text.trim():!audio||!online)} onClick={inspect}>{busy?<LoaderCircle className="spinning" size={21}/>:<ScanLine size={21}/>} {busy?'Inspecting…':'Inspect '+(inputType==='audio'?'audio':mode==='claim'?'claim':'message')} {!busy&&<ArrowRight size={18}/>}</button><button className="secondary" disabled={busy} onClick={reset}><X size={17}/> Clear</button></div>
          </div>
        </section>
        <section className="panel report-panel" aria-live="polite"><div className="panel-heading"><div><h2><ShieldCheck size={22}/> Inspection report</h2><p>Understand the evidence and choose your next step.</p></div></div>
          {result?<Result result={result} onCopy={copySummary}/>:<div className="empty-report"><div className="empty-icon"><ShieldCheck size={48}/></div><h3>{busy?'Inspecting your content…':'Your report will appear here'}</h3><p>{busy?'Please wait while the selected analysis completes.':'You’ll see warning signs, understandable explanations and practical next steps.'}</p><div className="empty-features"><span><CheckCircle2 size={15}/> Explainable results</span><span><CheckCircle2 size={15}/> No automatic reporting</span></div></div>}
        </section>
      </div>
      <footer><span><ShieldCheck size={17}/> ScamLens 2.0 · Team AMNEX</span><span>Always verify independently. Results may miss harm or flag harmless content.</span></footer>
    </main>
  </div>;
}
