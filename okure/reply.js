'use strict';
const $ = id => document.getElementById(id);
const params=new URLSearchParams(location.search);
const token=params.get('t') || '';
let choice=params.has('c') ? params.get('c') : undefined;
let lastChoice=choice;
function label(value,minutes) {
  return {late:`${minutes}分遅らせて行く`,ontime:'予定どおり行く',call:'電話で相談したい'}[value] || '';
}
function minuteText(element,text) {
  element.replaceChildren();
  for(const part of text.split(/(\d+分)/)) {
    if(/^\d+分$/.test(part)) { const span=document.createElement('span'); span.className='nowrap'; span.textContent=part; element.append(span); }
    else element.append(document.createTextNode(part));
  }
}
async function reply(nextChoice) {
  lastChoice=nextChoice;
  $('retry').hidden=true; $('change').hidden=true; $('phone').hidden=true;
  $('reply-badge').hidden=true; $('previous-reply').hidden=true;
  // Apps Scriptの答えは数秒かかるので、待っている間の言葉を出す。
  $('reply-message').textContent=nextChoice!==undefined ? 'ご返事を送っています…' : '読み込んでいます…';
  const controller=new AbortController(), timer=setTimeout(() => controller.abort(),15000);
  try {
    if(!window.OKURE_CONFIG.apiUrl) throw Error('api');
    const data={a:'reply',t:token}; if(nextChoice!==undefined) data.c=nextChoice;
    const response=await fetch(window.OKURE_CONFIG.apiUrl,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify(data),signal:controller.signal,cache:'no-store'});
    if(!response.ok) throw Error('http');
    const result=await response.json();
    if(result.store?.name) $('store-name').textContent=result.store.name;
    if(result.store?.phone) $('phone').href='tel:'+result.store.phone.replace(/[^\d+]/g,'');
    if(!result.ok) {
      if(result.error==='notfound' || result.error==='expired') {
        $('reply-message').textContent=result.error==='expired' ? 'この案内の受付は終わりました。お手数ですが、お店にお電話ください。' : 'この案内が見つかりませんでした。お手数ですが、お店にお電話ください。';
        $('phone').hidden=!result.store?.phone; return;
      }
      if(result.error==='bad_request' && nextChoice!==undefined) {
        history.replaceState(null,'',location.pathname+'?t='+encodeURIComponent(token));
        // 不正なcを記録せず、今の案内を参照して全選択肢へ戻す。
        await reply(undefined); return;
      }
      throw Error('api');
    }
    choice=result.choice;
    const recorded=nextChoice!==undefined;
    if(recorded) {
      minuteText($('reply-badge'),'ご返事:'+label(choice,result.minutes));
      $('reply-badge').className='reply-badge reply-'+choice; $('reply-badge').hidden=false;
      minuteText($('reply-message'),choice==='late' ? `ご返事ありがとうございます。ご予約のお時間より${result.minutes}分ほど遅めにお越しください。お待ちしております。` : choice==='ontime' ? 'ご返事ありがとうございます。予定どおりお越しください。少しお待たせするかもしれません。申し訳ございません。' : 'お手数ですが、お電話でご相談ください。');
    } else {
      $('reply-message').textContent='ご都合をお選びください。';
      $('previous-reply').textContent='前のご返事:'+label(choice,result.minutes); $('previous-reply').hidden=!choice;
    }
    $('phone').hidden=(recorded && choice!=='call') || !result.store?.phone;
    $('choices').replaceChildren();
    for(const [value,label] of [['late',`${result.minutes}分遅らせて行く`],['ontime','予定どおり行く'],['call','電話で相談する']]) {
      if(recorded && value===choice) continue;
      const button=document.createElement('button'); button.type='button'; minuteText(button,label); if(value==='late') button.className='primary'; button.addEventListener('click',() => reply(value)); $('choices').append(button);
    }
    $('change-heading').hidden=!recorded; $('change').hidden=false;
    // URL中の最初のcを残さず、再読み込みで以前の返事に戻さない。
    history.replaceState(null,'',location.pathname+'?t='+encodeURIComponent(token));
    lastChoice=undefined;
  } catch(error) {
    $('reply-message').textContent='通信できませんでした。電波のある所で、もう一度お試しください。'; $('retry').hidden=false;
    // 前に店の電話を受け取れていれば、通信できない時も電話のボタンは出しておく。
    $('phone').hidden=!$('phone').getAttribute('href');
  } finally {clearTimeout(timer);}
}
$('retry').addEventListener('click',() => reply(lastChoice));
reply(choice);
