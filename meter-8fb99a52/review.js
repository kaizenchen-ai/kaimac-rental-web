'use strict';
(async function(){
 const response=await fetch('data.json',{cache:'no-store'});if(!response.ok)return;
 const data=await response.json();if(data.owner!==true)return;
 const key='rental-review-drafts-v2';let drafts={},storageOK=true;
 try{drafts=JSON.parse(localStorage.getItem(key)||'{}');if(!drafts||typeof drafts!=='object'||Array.isArray(drafts))drafts={};}catch{storageOK=false;}
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const list=data.buildings||[];let active=list[0]?.code;
 const actions=['尚未回覆','已核對正確','照片不清楚，請重核','讀數需更正','已付現金／另有匯款','曾經空租／換房客','起算日／前次結清需調整','預繳方式需調整','其他補充'];
 const host=document.createElement('section');host.id='review-queue';host.setAttribute('aria-labelledby','review-title');
 document.getElementById('date-review').before(host);
 function save(){try{localStorage.setItem(key,JSON.stringify(drafts));storageOK=true;}catch{storageOK=false;}status();}
 function status(msg){const x=document.getElementById('review-feedback');if(x)x.textContent=msg||(storageOK?'草稿只保存在這個瀏覽器，尚未送出、尚未改動讀數或金額。':'瀏覽器無法保存草稿，離開前請複製或下載回報。');}
 function itemId(b,r){return b.code+':'+r.room;}
 function issues(b,r){const v=[];
  if(r.gross_range||r.usage_range)v.push('讀數範圍需確認');
  if(!r.start?.cumulative&&r.start?.cumulative!==0)v.push('起點累計需確認');
  if(!r.end?.cumulative&&r.end?.cumulative!==0)v.push('終點累計需確認');
  if(['LB2F:2D','FN:1C','FN:3B'].includes(itemId(b,r)))v.push('空租／換租期間需補');
  if(b.code==='LB3F'&&r.room==='305B')v.push('26,000元用途與月份需確認');
  if(b.code==='XZ')v.push(r.room==='1A'?'10月底退租；退款及結清待核':'預繳起月、金額及帳號對房號待核');
  if(!r.payments?.length)v.push('歷史預繳／已付紀錄待補');
  if(!v.length)v.push('請確認承租起訖、前次結清及已付紀錄');
  return v;
 }
 function draw(){const b=list.find(x=>x.code===active)||list[0];if(!b)return;
  const ordered=[...b.rooms].sort((a,z)=>Number(!!z.gross_range)-Number(!!a.gross_range));
  host.innerHTML=`<div class="section-head"><h2 id="review-title">房東待查核與回報</h2><p>${esc(b.name)} · ${ordered.length} 戶</p></div><p>逐戶點選情況，可用手機鍵盤的麥克風補充。先保留查核意見，核對後才改讀數及計費。</p><div class="review-actions"><button type="button" class="secondary" id="review-copy">複製整批回報</button><button type="button" class="secondary" id="review-download">下載回報備份</button></div><p class="footnote">完成後按「複製整批回報」，一次貼到目前對話即可交給我核對。網站尚未直接連線到這段對話；不會自動送出。可一次回報不同棟的多戶。</p><p id="review-feedback" class="notice" role="status" aria-live="polite"></p><div class="review-items">${ordered.map(r=>{const id=itemId(b,r),d=drafts[id]||{};return `<details class="review-item"><summary><strong>${esc(r.room)}</strong> · ${esc(issues(b,r).join('；'))}<span class="review-draft-status">${d.action&&d.action!=='尚未回覆'?'已有草稿':'待回覆'}</span></summary><div class="review-fields"><label>查核情況<select data-review-id="${esc(id)}" data-field="action">${actions.map(a=>`<option${a===d.action?' selected':''}>${esc(a)}</option>`).join('')}</select></label><label>補充說明<textarea rows="3" data-review-id="${esc(id)}" data-field="text" placeholder="例如：六月那筆26000元是補二月至六月；或用手機鍵盤麥克風說明。">${esc(d.text||'')}</textarea></label><button type="button" class="secondary review-speak" data-speak="${esc(id)}">語音補充</button><p class="footnote">語音辨識由瀏覽器提供；不支援時請用手機鍵盤麥克風。辨識文字可再修正。</p></div></details>`;}).join('')}</div>`;
  if(!window.SpeechRecognition&&!window.webkitSpeechRecognition){for(const b of host.querySelectorAll('.review-speak'))b.hidden=true;}
  host.querySelector('#review-copy').onclick=copy;
  host.querySelector('#review-download').onclick=download;
  status();
 }
 function content(){const all=[];for(const b of list)for(const r of b.rooms){const id=itemId(b,r),d=drafts[id];if(!d||((!d.action||d.action==='尚未回覆')&&!d.text?.trim()))continue;all.push({id,building:b.code,room:r.room,period:{start:r.start?.date,end:r.end?.date},displayed_readings:{start:r.start?.raw,end:r.end?.raw},issues:issues(b,r),action:d.action||'其他補充',note:d.text||'',draft_updated_at:d.updated_at});}return {version:2,kind:'owner_review_request',source_updated_at:data.updated_at,created_at:new Date().toISOString(),apply_automatically:false,items:all};}
 function text(){const c=content();return `請核對以下房東查核回報，再更新原資料及重新驗算，未確定事項不要直接定案。\n來源版本：${c.source_updated_at}\n${c.items.map(x=>`\n${x.building} ${x.room}（${x.period.start||'待核'}～${x.period.end||'待核'}；起${x.displayed_readings.start??'待核'}／終${x.displayed_readings.end??'待核'}）\n情況：${x.action}\n說明：${x.note||'無補充'}`).join('\n')}`;}
 async function copy(){if(!content().items.length){status('請先選一戶的查核情況或補充說明。');return;}try{await navigator.clipboard.writeText(text());status('已複製整批回報。請一次貼到目前對話；草稿仍保留，尚未自動修改帳務。');}catch{const area=document.createElement('textarea');area.value=text();area.readOnly=true;area.style.width='100%';area.rows=8;host.querySelector('.review-actions').after(area);area.focus();area.select();status('無法自動複製，請長按選取以上回報內容後複製。');}}
 function download(){const payload=content();if(!payload.items.length){status('尚無回報內容。');return;}const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='房東查核回報_'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('已下載回報備份；將檔案附到目前對話即可整批核對。');}
 host.addEventListener('input',e=>{const el=e.target;if(!el.dataset.reviewId)return;const id=el.dataset.reviewId;drafts[id]={...drafts[id],[el.dataset.field]:el.value,updated_at:new Date().toISOString()};save();el.closest('details').querySelector('.review-draft-status').textContent='已有草稿';});
 host.addEventListener('click',e=>{const button=e.target.closest('[data-speak]');if(!button)return;const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;if(!Recognition){status('請使用手機鍵盤上的麥克風輸入。');return;}const recognition=new Recognition();recognition.lang='zh-TW';recognition.interimResults=false;recognition.continuous=false;button.disabled=true;const id=button.dataset.speak;const area=[...host.querySelectorAll('textarea')].find(x=>x.dataset.reviewId===id);recognition.onresult=e=>{area.value=(area.value?area.value+'\n':'')+[...e.results].map(x=>x[0].transcript).join('');area.dispatchEvent(new Event('input',{bubbles:true}));};recognition.onerror=()=>status('未能完成語音辨識；可改用手機鍵盤麥克風，原有草稿仍保留。');recognition.onend=()=>{button.disabled=false;button.textContent='語音補充';};try{recognition.start();button.textContent='正在聆聽…';}catch{button.disabled=false;status('語音未啟動，請改用手機鍵盤麥克風。');}});
 window.addEventListener('meter-building-change',e=>{active=e.detail.code;draw();});draw();
})();
