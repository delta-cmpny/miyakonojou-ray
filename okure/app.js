'use strict';
const $ = id => document.getElementById(id);
const PASS_KEY = 'ray-okure-pass';
const ROSTER_KEY = 'ray-okure-roster';
const SEND_ERROR = '送れませんでした。電波のある所で、もう一度「送る」を押してください';
const STALE_ERROR = '送れませんでした。もう一度「送る」を押してください';
const TODAY_ERROR = '一覧を読み込めませんでした。「更新」を押してください';
const ROSTER_ERROR = '名簿を読み込めませんでした。電波のある所で、開き直してください';
const LOGIN_ERROR = '通信できませんでした。電波のある所で、もう一度お試しください。';
const LINE_ERROR = 'LINEに送れませんでした。もう一度押すか、お電話でお知らせください';
const LOCKED = '何度も違ったため、10分ほど待ってからもう一度入れてください';
const TRIAL = '試し(LINEはまだつないでいません)';
function saved(key) { try { return localStorage.getItem(key); } catch (error) { return null; } }
function save(key,value) { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key,value); } catch (error) { /* 端末の保存が使えなくても、この画面では動かす。 */ } }
let pass = saved(PASS_KEY) || '';
let roster = null, person = null, minutes = null, requestId = '', sending = false, loadingToday = false, noticeTimer;
function newRequestId() { return crypto.randomUUID(); }
function resetLogin(message = '') {
  pass = ''; save(PASS_KEY,null); person=null; minutes=null; requestId='';
  $('staff').hidden = true; $('login').hidden = false; $('mode').hidden=true;
  $('pass').value=''; $('login-message').textContent=message;
}
async function api(data) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(),15000);
  try {
    const url = window.OKURE_CONFIG.apiUrl;
    if (!url) throw Error('api');
    const response = await fetch(url,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify({...data,pass}),signal:controller.signal,cache:'no-store'});
    if (!response.ok) throw Error('http');
    const result = await response.json();
    if (result.error === 'pass') resetLogin('合言葉が違います');
    if (result.error === 'locked') resetLogin(LOCKED);
    return result;
  } finally { clearTimeout(timeout); }
}
function setMode(mode) { $('mode').textContent = TRIAL; $('mode').hidden = mode !== 'trial'; }
function showStaff() { $('login').hidden=true; $('staff').hidden=false; }
function revealOnMobile(id) {
  if (window.innerWidth > 767) return;
  const target=$(id), rect=target.getBoundingClientRect();
  if(rect.top < 0 || rect.bottom > window.innerHeight) target.scrollIntoView({behavior:'smooth',block:'start'});
}
function normalizeKana(value) { return String(value || '').normalize('NFKC').replace(/\s/g,'').replace(/[ァ-ヶ]/g,char => String.fromCharCode(char.charCodeAt(0)-0x60)); }
function renderPeople() {
  const query = normalizeKana($('search-kana').value);
  const phone = $('search-phone').disabled ? '' : $('search-phone').value.normalize('NFKC').replace(/\D/g,'');
  $('people').replaceChildren();
  if (!roster) return;
  const people = roster.people.filter(p => (normalizeKana(p.name).includes(query) || normalizeKana(p.kana).includes(query)) && (!phone || (p.phone || '').includes(phone)))
    .sort((a,b) => normalizeKana(a.kana).localeCompare(normalizeKana(b.kana),'ja'));
  if (!people.length) appendText($('people'),'見つかりません。よみか電話番号を変えてください');
  people.forEach(p => {
    const button=document.createElement('button'), name=document.createElement('span'), channel=document.createElement('small');
    button.type='button'; name.textContent=p.name; channel.textContent=p.channel+(p.phone ? '・'+p.phone.slice(-4) : '');
    button.append(name,channel); button.setAttribute('aria-pressed',String(person?.id===p.id));
    button.addEventListener('click',() => { if(sending) return; if(person?.id!==p.id) requestId=newRequestId(); person=p; renderPeople(); renderSelection(); revealOnMobile('minutes-heading'); });
    button.disabled=sending;
    $('people').append(button);
  });
}
function fill(template, values) { return template.replace(/\{([^{}]+)\}/g,(all,key) => Object.hasOwn(values,key) ? values[key] : all); }
function renderSelection() {
  document.querySelectorAll('[data-minutes]').forEach(button => { button.setAttribute('aria-pressed',String(Number(button.dataset.minutes)===minutes)); button.disabled=sending; });
  $('send').disabled = sending || !person || !minutes;
  $('send').textContent = sending ? '送っています…' : person && minutes ? `${person.name}様に「+${minutes}分」を送る` : '送る';
  $('sms-note').hidden = person?.channel !== 'SMS';
  $('preview').hidden = !person || !minutes;
  $('preview-text').textContent = person && minutes && roster ? fill(roster.template[person.channel==='LINE'?'line':'sms'],{'名前':person.name,'分':minutes}) : '';
}
async function loadRoster() {
  try {
    const data=await api({a:'roster'});
    if (!data.ok) { if(pass) $('login-message').textContent=ROSTER_ERROR; return; }
    roster=data;
    const cached={...data,people:data.people.map(({phone,...person}) => person)};
    save(ROSTER_KEY,JSON.stringify(cached)); $('offline').hidden=true;
    $('search-phone').disabled=false; $('search-phone').placeholder='電話番号の一部';
  } catch (error) {
    try { roster=JSON.parse(saved(ROSTER_KEY)); } catch (ignored) { roster=null; }
    if (!pass) return;
    if (!roster) { $('login-message').textContent=ROSTER_ERROR; return; }
    $('offline').hidden=false;
    $('search-phone').disabled=true; $('search-phone').placeholder='電波のある時だけ';
  }
  if (!pass) return;
  showStaff(); setMode(roster.mode); renderPeople(); renderSelection(); await loadToday();
}
function appendText(parent,text,className) { const p=document.createElement('p'); p.textContent=text; if(className) p.className=className; parent.append(p); }
function renderToday(sends) {
  $('sends').replaceChildren();
  sends.forEach(send => {
    const card=document.createElement('article'); card.className='send-card';
    appendText(card,`${send.sentAt.slice(11,16)}　${send.name}様　+${send.minutes}分`);
    appendText(card,send.reply ? '返事:'+send.replyLabel : '返事:まだありません',send.reply ? 'reply-badge reply-'+send.reply : 'reply-empty');
    appendText(card,send.statusLabel,'send-status');
    if(send.replyLinks) {
      appendText(card,'返事を試す:');
      for(const [choice,label] of [['late',`${send.minutes}分遅らせて行く`],['ontime','予定どおり行く'],['call','電話で相談する']]) {
        const link=document.createElement('a'); link.className='reply-link'; link.href=send.replyLinks[choice]; link.textContent=label; link.target='_blank'; link.rel='noopener noreferrer'; card.append(link);
      }
    }
    if(send.status==='sms_trial') {const details=document.createElement('details'),summary=document.createElement('summary'),pre=document.createElement('pre'); summary.textContent='SMSで送る文'; pre.textContent=send.smsText; details.append(summary,pre); card.append(details);}
    $('sends').append(card);
  });
}
async function loadToday() {
  if(!pass || loadingToday) return;
  loadingToday=true;
  try { const data=await api({a:'today'}); if(data.ok && pass) {setMode(data.mode);renderToday(data.sends);$('today-message').textContent='';} else if(pass) $('today-message').textContent=TODAY_ERROR; }
  catch(error) { if(pass) $('today-message').textContent=TODAY_ERROR; }
  finally { loadingToday=false; }
}
$('login-form').addEventListener('submit',async event => {
  event.preventDefault(); const button=event.submitter || $('login-form').querySelector('button'); button.disabled=true; button.textContent='確かめています…'; pass=$('pass').value; $('login-message').textContent='';
  try { const data=await api({a:'login'}); if(data.ok) {save(PASS_KEY,pass); await loadRoster();} else if(pass) $('login-message').textContent=LOGIN_ERROR; }
  catch(error) { $('login-message').textContent=LOGIN_ERROR; }
  finally {button.disabled=false; button.textContent='はじめる';}
});
$('search-kana').addEventListener('input',renderPeople);
$('search-phone').addEventListener('input',renderPeople);
$('minutes').addEventListener('click',event => {
  const button=event.target.closest('[data-minutes]'); if(!button || sending) return;
  const next=Number(button.dataset.minutes); if(minutes!==next) requestId=newRequestId(); minutes=next; renderSelection(); revealOnMobile('send');
});
$('send').addEventListener('click',async () => {
  if(!person || !minutes || sending) return;
  sending=true; clearTimeout(noticeTimer); $('send-message').textContent=''; renderPeople(); renderSelection();
  try {
    const data=await api({a:'send',personId:person.id,minutes,requestId});
    if(data.ok && pass) {
      // LINEで本当に送った時だけ「送りました」。試し・SMS(試作)は状態の言葉をそのまま出す。
      $('send-message').textContent=data.send && data.send.status!=='sent' ? data.send.statusLabel : '送りました'; person=null; minutes=null; requestId=''; $('preview').open=false;
      $('search-kana').value=''; $('search-phone').value='';
      renderPeople(); renderSelection();
      noticeTimer=setTimeout(() => { $('send-message').textContent=''; },4000);
      await loadToday();
    } else if(pass) {
      if(data.error==='stale') requestId=newRequestId();
      $('send-message').textContent=data.error==='stale' ? STALE_ERROR : data.error==='line' ? LINE_ERROR : SEND_ERROR;
    }
  } catch(error) {if(pass) $('send-message').textContent=SEND_ERROR;}
  finally {sending=false;renderPeople();renderSelection();}
});
$('refresh').addEventListener('click',loadToday);
$('logout').addEventListener('click',() => resetLogin());
setInterval(() => {if(document.visibilityState==='visible' && !$('staff').hidden) loadToday();},10000);
document.addEventListener('visibilitychange',() => {if(document.visibilityState==='visible' && !$('staff').hidden) loadToday();});
// 覚えた合言葉で開く時は、名簿が届くまで(数秒)待っていると分かるようにする。
if(pass) { $('login-message').textContent='名簿を読み込んでいます…'; loadRoster(); }
if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
