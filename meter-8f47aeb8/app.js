'use strict';
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = v => (typeof v === 'number' && Number.isFinite(v)) ? v : (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : null);
const fmt = (v, digits=1) => num(v) === null ? '待確認' : num(v).toLocaleString('zh-TW',{maximumFractionDigits:digits});
const money = v => num(v) === null ? '待確認' : `NT$ ${fmt(v,0)}`;
const ranged = (v,range,isMoney=false) => num(v)!==null ? (isMoney?money(v):fmt(v)) : Array.isArray(range)&&range.every(x=>num(x)!==null) ? `${isMoney?'NT$ ':''}${fmt(range[0],isMoney?0:1)}–${fmt(range[1],isMoney?0:1)}（範圍）` : '待確認';
const first = (...args) => args.find(x => x !== null && x !== undefined);
const note = x => Array.isArray(x) ? x.filter(Boolean).join('；') : String(x || '');
const safeHref = s => typeof s === 'string' && (/^https:\/\//.test(s) || /^(assets|photos|legacy|downloads)\/[a-zA-Z0-9_./%-]+$/.test(s)) ? s : '';
let data, buildings, building, room;
let activeDateView=null;const dateGalleries=new Map();
function roundMoney(n){ return Math.round((n + Number.EPSILON) * 100) / 100; }
function days360(start,end){
  const a=/^(\d{4})-(\d{2})-(\d{2})$/.exec(start||''); const b=/^(\d{4})-(\d{2})-(\d{2})$/.exec(end||'');
  if(!a||!b)return null;
  return (+b[1]-+a[1])*360+(+b[2]-+a[2])*30+(+b[3]-+a[3]);
}
function rows(r){ return (r.readings||[]).map((x,i)=>({...x,_id:i})).sort((a,b)=>String(a.date).localeCompare(String(b.date)) || a._id-b._id); }
function endpoint(r,key){const x=r[key];return typeof x==='object'&&x ? x : {date: typeof x==='string'?x:'',raw:key==='start'?r.base:r.latest};}
function period(r){return `${endpoint(r,'start').date||'待確認'} 至 ${endpoint(r,'end').date||'待確認'}`;}
function paymentTotal(r){return first(r.known_payment,r.known_payments);}
function trial(r){return first(r.trial,r.trial_after_known_payment,r.trial_600);}
function photo(x){const href=safeHref(first(x.photo,x.photo_url));return href?`<a class="photo-link" href="${esc(href)}" target="_blank" rel="noopener">查看照片</a>`:'—';}
function drawBuilding(){
  $('title').textContent=`${building.name||building.label||building.code}｜電費查核`;
  document.title=$('title').textContent+'｜寓所';
  $('subtitle').textContent=`${(building.rooms||[]).length} 戶 · 各戶獨立計算 · 可依日期查看照片與讀數`;
  const guestLink=$('guest-building-link');if(guestLink)guestLink.remove();if(data.owner===true&&safeHref(building.guest_url)){const a=document.createElement('a');a.id='guest-building-link';a.href=building.guest_url;a.target='_blank';a.rel='noopener';a.textContent='本棟房客查核網址';$('subtitle').after(a);}
  const n=note(building.notice||data.notice);$('notice').hidden=!n;$('notice').textContent=n;
  $('building-links').innerHTML=data.owner===true?(safeHref(data.collections_url)?`<a href="${esc(data.collections_url)}">租金入帳與催收查核</a>${safeHref(building.workbook_url)?` · <a href="${esc(building.workbook_url)}" target="_blank" rel="noopener">本棟試算 Excel（私用）</a>`:''}${safeHref(data.ledger_url)?` · <a href="${esc(data.ledger_url)}" target="_blank" rel="noopener">全案核讀明細（私用）</a>`:''}`:''):'<a href="查核數字.csv" download>下載本棟查核數字</a>';
  const excel=document.createElement('a');excel.href=data.owner===true?building.reading_download:'電錶讀數查核_V2.xlsx';excel.download='';excel.textContent='下載電錶讀數 Excel（含照片連結）';$('building-links').append(document.createTextNode(' · '),excel);
  $('overview-photos').innerHTML=(building.overview_photos||[]).length?`<details><summary>全景與整體照片（${building.overview_photos.length}）</summary><div class="photo-list">${building.overview_photos.map(p=>`<a href="${esc(safeHref(p.photo))}" target="_blank" rel="noopener">${esc(p.date)} 整體照</a>`).join('')}</div></details>`:'';
  $('overview').innerHTML=(building.rooms||[]).map(r=>`<tr><td><button class="room-link" data-room="${esc(r.room)}">${esc(r.room)}</button></td><td>${esc(period(r))}</td><td>${ranged(first(r.usage,r.kwh),r.usage_range)} 度</td><td class="money">${ranged(first(r.gross,r.gross_600),r.gross_range,true)}</td><td>${num(paymentTotal(r))===null?'待核':money(paymentTotal(r))}</td><td class="money">${ranged(trial(r),r.trial_range,true)}</td><td><span class="status">${esc(r.status||'初步試算，待核對')}</span></td></tr>`).join('');
  drawDateOverview();
  window.dispatchEvent(new CustomEvent('meter-building-change',{detail:{code:building.code}}));
  $('room-select').innerHTML=(building.rooms||[]).map(r=>`<option value="${esc(r.room)}">${esc(r.room)}</option>`).join('');
  if(!building.rooms?.length){$('room-content').innerHTML='<p class="empty">尚無逐戶資料。</p>';return;}
  room=building.rooms[0];drawRoom();
}
function paymentView(r){
  const payments=r.payments||r.payment_evidence||[];
  if(!payments.length)return '<p class="empty">尚未列出完整收款與預繳紀錄，最後應收金額待核對。</p>';
  return `<div class="table-wrap"><table><thead><tr><th>日期</th><th>電費部分</th><th>用途／核對狀態</th></tr></thead><tbody>${payments.map(p=>`<tr><td>${esc(p.date||'待確認')}</td><td>${money(p.amount)}</td><td>${esc(note(p.note||p.notes||p.description)||'待核對')}</td></tr>`).join('')}</tbody></table></div>`;
}
function drawRoom(){
  $('room-select').value=room.room;
  const n=note(room.notes), hs=rows(room);
  $('room-content').innerHTML=`<div class="cards"><div class="card"><p class="label">用電度數</p><div class="value">${ranged(first(room.usage,room.kwh),room.usage_range)} <small>度</small></div><div class="sub">${esc(period(room))}</div></div><div class="card"><p class="label">電費試算</p><div class="value">${ranged(first(room.gross,room.gross_600),room.gross_range,true)}</div><div class="sub">依該戶額度與單價</div></div><div class="card"><p class="label">扣已知款後暫算</p><div class="value">${ranged(trial(room),room.trial_range,true)}</div><div class="sub">最後應收 ${money(room.final_due)}</div></div></div>${n?`<p class="notes">${esc(n)}</p>`:''}${num(room.finalized_amount)!==null?`<p class="notes">前期原訂結算 ${money(room.finalized_amount)}，僅保留歷史記錄，不併入本次新期間試算；實收另核。</p>`:''}<div class="panel"><h3>本期計算明細</h3>${summaryFormula(room)}<p class="footnote">${esc(note(room.water)||'本頁僅列電費試算。')}</p></div><div class="panel"><h3>選擇時段核對用電</h3><p class="muted">選取兩次抄錶紀錄，查看該時段的讀數差與公式。這項試算不會更動本期結算。</p><div class="selectors"><label>起點<select id="start-reading" aria-label="選擇起點讀數">${readingOptions(hs)}</select></label><label>終點<select id="end-reading" aria-label="選擇終點讀數">${readingOptions(hs)}</select></label></div><label class="provisional-option"><input id="allow-raw-trial" type="checkbox"> 暫按未回繞、未換錶試算</label><div id="custom-result" aria-live="polite"></div></div><div class="panel"><h3>預繳、已付與折抵紀錄</h3>${paymentView(room)}<p class="footnote">僅列出目前已有依據的項目；其餘款項待補後再更新。</p></div><div class="panel"><div class="section-head"><h3>歷次電錶紀錄</h3><button type="button" class="secondary" id="download-csv">下載查核數字 CSV</button></div><div class="history-tools"><label>從<input type="date" id="history-from" aria-label="歷史紀錄起日"></label><label>至<input type="date" id="history-to" aria-label="歷史紀錄迄日"></label><button type="button" class="secondary" id="reset-dates">全部日期</button></div><div id="history-table"></div></div>`;
  $('start-reading').value=hs.length?String(hs[0]._id):'';$('end-reading').value=hs.length?String(hs[hs.length-1]._id):'';
  $('start-reading').addEventListener('change',drawCustom);$('end-reading').addEventListener('change',drawCustom);$('allow-raw-trial').addEventListener('change',drawCustom);$('download-csv').addEventListener('click',downloadCsv);
  $('history-from').addEventListener('change',drawHistory);$('history-to').addEventListener('change',drawHistory);
  $('reset-dates').addEventListener('click',()=>{$('history-from').value='';$('history-to').value='';drawHistory();});
  drawCustom();drawHistory();
}
function summaryFormula(r){
 const a=endpoint(r,'start'),b=endpoint(r,'end');
 const half=first(r.allowance_half_year,r.half_year_allowance,building.allowance_half_year,600),base=first(r.rate_base,building.rate_base,4.5),excess=first(r.rate_excess,building.rate_excess,6.99);
 return `<div class="formula"><dl><dt>起點讀數（${esc(a.event_kind||'一般抄表')}）</dt><dd>${esc(a.date||'待確認')} · 原始 ${ranged(a.raw,a.range)} ／ 累計 ${fmt(a.cumulative)} 度 ${photo(a)}</dd><dt>終點讀數（${esc(b.event_kind||'一般抄表')}）</dt><dd>${esc(b.date||'待確認')} · 原始 ${ranged(b.raw,b.range)} ／ 累計 ${fmt(b.cumulative)} 度 ${photo(b)}</dd><dt>計費天數</dt><dd>${fmt(r.days,0)} 天（${esc(r.days_method||building.days_method||'30/360')}）</dd><dt>本期額度</dt><dd>${fmt(half)} ÷ ${fmt(first(r.allowance_days,building.allowance_days,180),0)} × ${fmt(r.days,0)} = ${fmt(r.allowance,3)} 度</dd><dt>電費公式</dt><dd>額度內用電 × ${fmt(base,2)} ＋ 超額用電 × ${fmt(excess,2)}</dd><dt>電費試算</dt><dd>${ranged(first(r.gross,r.gross_600),r.gross_range,true)}</dd><dt>已知折抵</dt><dd>${money(paymentTotal(r))}（完整性待核）</dd><dt>折抵後暫算</dt><dd>${ranged(trial(r),r.trial_range,true)}</dd>${num(r.monthly_prepayment_formula_reference)!==null?`<dt>原表月預繳參考</dt><dd>${money(r.monthly_prepayment_reference)} × ${fmt(r.monthly_prepayment_months_reference,0)} 月 = ${money(r.monthly_prepayment_formula_reference)}</dd><dt>僅扣原月預繳暫算</dt><dd>${ranged(r.trial_after_formula_reference,r.formula_reference_range,true)}（假設按月繳納；其他款項另核，避免重複扣款）</dd>`:''}</dl></div>`;
}
function readingOptions(hs){return hs.length?hs.map(x=>`<option value="${x._id}">${esc(x.date)} · 原始 ${esc(x.range?ranged(x.raw,x.range):(x.display||fmt(x.raw)))} · 累計 ${fmt(x.cumulative)}</option>`).join(''):'<option value="">尚無讀數</option>';}
function drawCustom(){
 const hs=rows(room),a=hs.find(x=>String(x._id)===$('start-reading').value),b=hs.find(x=>String(x._id)===$('end-reading').value),target=$('custom-result');
 if(!a||!b){target.innerHTML='<p class="empty">待補起訖讀數。</p>';return;}
 const mode=room.days_method||building.days_method||'30/360';const days=mode==='實際日'?Math.round((Date.parse(b.date+'T00:00:00Z')-Date.parse(a.date+'T00:00:00Z'))/86400000):days360(a.date,b.date);
 if(days===null||days<=0){target.innerHTML='<p class="empty">請選擇晚於起點的終點日期。</p>';return;}
 const unconfirmed=num(a.cumulative)===null||num(b.cumulative)===null||a.confirmed!==true||b.confirmed!==true;
 const rawTrial=unconfirmed&&$('allow-raw-trial').checked;
 if(unconfirmed&&!rawTrial){target.innerHTML='<p class="empty">所選紀錄的累計讀數尚未確認，暫不計算差額。可先核對原照與備註；若要查看假設未回繞、未換錶的暫算，可勾選上方選項。</p>';return;}
 if(rawTrial&&(num(a.raw)===null||num(b.raw)===null)){target.innerHTML='<p class="empty">兩端原始讀數尚未完整辨識，無法暫算。範圍或不明讀數不代入計算。</p>';return;}
 const startValue=rawTrial?num(a.raw):num(a.cumulative),endValue=rawTrial?num(b.raw):num(b.cumulative);
 const kwh=endValue-startValue;
 if(kwh<0){target.innerHTML='<p class="empty">累計讀數下降，須先核對回繞、換錶或讀數，暫不計算金額。</p>';return;}
 const half=num(first(room.allowance_half_year,room.half_year_allowance,building.allowance_half_year,600)),base=num(first(room.rate_base,building.rate_base,4.5)),over=num(first(room.rate_excess,building.rate_excess,6.99));
 if(half===null||base===null||over===null){target.innerHTML='<p class="empty">計算參數待確認。</p>';return;}
 const allowance=half/num(first(room.allowance_days,building.allowance_days,180))*days,inside=Math.min(kwh,allowance),outside=Math.max(0,kwh-allowance),gross=inside*base+outside*over;
 target.innerHTML=`<div class="formula"><dl><dt>天數</dt><dd>${days} 天（${esc(mode)}）</dd><dt>用電差額</dt><dd>${fmt(endValue)} − ${fmt(startValue)} = ${fmt(kwh)} 度${rawTrial?'（原始讀數差）':''}</dd><dt>本期額度</dt><dd>${fmt(half)} ÷ ${fmt(first(room.allowance_days,building.allowance_days,180),0)} × ${days} = ${fmt(allowance,3)} 度</dd><dt>分段計算</dt><dd>${fmt(inside,3)} × ${fmt(base,2)} ＋ ${fmt(outside,3)} × ${fmt(over,2)}</dd><dt class="total">該時段電費試算</dt><dd class="total">${money(Math.round(Math.round(gross*1000000)/1000000))}</dd></dl><p class="footnote">${rawTrial?'暫按未回繞、未換錶計算；圈數尚未確認。':''}未扣預繳及折抵，不是正式應繳款。</p></div>`;
}
function drawHistory(){
 const from=$('history-from').value,to=$('history-to').value,hs=rows(room).filter(x=>(!from||x.date>=from)&&(!to||x.date<=to));
 $('history-table').innerHTML=hs.length?`<div class="table-wrap"><table><thead><tr><th>拍照／紀錄日期</th><th>原始讀數</th><th>累計讀數</th><th>照片</th><th>備註</th></tr></thead><tbody>${hs.map(x=>`<tr><td>${esc(x.date)}</td><td>${esc(x.range?ranged(x.raw,x.range):first(x.display,fmt(x.raw)))}</td><td>${fmt(x.cumulative)}</td><td>${photo(x)}</td><td style="white-space:normal;min-width:180px">${esc(note(x.note||x.notes)|| (x.confirmed===false?'待確認':''))}</td></tr>`).join('')}</tbody></table></div>`:'<p class="empty">此日期範圍尚無紀錄。</p>';
}
function downloadCsv(){
 const cell=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
 const header=['房號','日期','原始讀數','累計讀數','確認狀態','備註'];
 const content=[header,...rows(room).map(x=>[room.room,x.date,first(x.display,x.raw,''),x.cumulative,x.confirmed===true?'已確認':'待確認',note(x.note||x.notes)])].map(r=>r.map(cell).join(',')).join('\r\n');
 const link=document.createElement('a'),url=URL.createObjectURL(new Blob(['\ufeff'+content],{type:'text/csv;charset=utf-8'}));link.href=url;link.download='查核數字.csv';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function dateViews(){
 return (building.date_views||[]).filter(v=>v&&v.date).slice().sort((a,b)=>String(b.date).localeCompare(String(a.date)));
}
function drawDateOverview(){
 const views=dateViews();activeDateView=views[0]||null;dateGalleries.clear();
 $('date-view-select').innerHTML=views.length?views.map((v,i)=>`<option value="${i}">${esc(v.date)}</option>`).join(''):'<option value="">尚無拍照紀錄</option>';
 $('date-view-select').disabled=!views.length;drawDateTable();
}
function dateReadingLabel(r){
 const reading=r.reading&&typeof r.reading==='object'?r.reading:{raw:r.reading};
 return reading.range?ranged(reading.raw,reading.range):String(first(reading.display,r.display,num(reading.raw)!==null?fmt(reading.raw):null,'待確認'));
}
function datePhotoItems(r,kind){
 const v=activeDateView;if(!v)return [];
 const items=kind==='overview'?[v.overview,...(v.overviews||[])]:Array.isArray(r.readings)?r.readings:[];
 const seen=new Set();return items.filter(Boolean).filter(x=>(!x.date||x.date===v.date)&&safeHref(x.photo||x.photo_url)).filter(x=>{const href=x.photo||x.photo_url;if(seen.has(href))return false;seen.add(href);return true;});
}
function drawDateTable(){
 dateGalleries.clear();const v=activeDateView;
 if(!v){$('date-view-content').innerHTML='<p class="empty">尚未建立按日期整理的電錶資料。</p>';return;}
 const rs=v.rooms||[];
 $('date-view-content').innerHTML=`<div class="date-table-wrap"><table class="date-table"><caption>${esc(v.date)} 全棟讀數</caption><thead><tr><th scope="col">房號／當日整體照</th><th scope="col">電錶讀數／分表照</th></tr></thead><tbody>${rs.map((r,i)=>{const label=dateReadingLabel(r),rd=r.reading&&typeof r.reading==='object'?r.reading:{},n=note(r.note||r.notes||rd.note||rd.notes);return `<tr><th scope="row"><button class="date-room-button" type="button" data-date-kind="overview" data-date-room="${i}" aria-expanded="false" aria-controls="date-photo-${i}-overview">${esc(r.room)}</button></th><td><button class="date-reading-button" type="button" data-date-kind="reading" data-date-room="${i}" aria-expanded="false" aria-controls="date-photo-${i}-reading">${esc(label)}${num(rd.raw)!==null||num(r.reading)!==null?' 度':''}</button>${n?`<p class="date-reading-note">${esc(n)}</p>`:''}</td></tr><tr class="date-photo-row" id="date-photo-${i}-overview" hidden><td colspan="2"></td></tr><tr class="date-photo-row" id="date-photo-${i}-reading" hidden><td colspan="2"></td></tr>`;}).join('')}</tbody></table></div>${rs.length?'':'<p class="empty">此日期尚無逐戶讀數。</p>'}`;
}
function galleryMarkup(key){
 const g=dateGalleries.get(key),p=g.items[g.index],kind=g.kind==='overview'?'代表整體照':'分表照',href=safeHref(p.photo||p.photo_url),alt=`${building.name||building.label||building.code} ${g.date} ${g.room} ${kind}，第 ${g.index+1} 張，共 ${g.items.length} 張`;
 return `<div class="inline-gallery"><div class="gallery-header"><strong>${esc(g.date)} · ${esc(g.room)} · ${kind}</strong><button type="button" class="gallery-close" data-gallery-close="${esc(key)}" aria-label="收起${esc(g.room)}${kind}">收起</button></div><figure><a href="${esc(href)}" target="_blank" rel="noopener"><img src="${esc(href)}" alt="${esc(alt)}" loading="lazy" decoding="async"></a><figcaption>${esc(note(p.note||p.notes)||'點照片可另開原圖檢視。')}</figcaption></figure>${g.items.length>1?`<div class="gallery-controls"><button type="button" class="secondary" data-gallery-key="${esc(key)}" data-gallery-step="-1" ${g.index===0?'disabled':''}>上一張</button><span aria-live="polite">${g.index+1} / ${g.items.length}</span><button type="button" class="secondary" data-gallery-key="${esc(key)}" data-gallery-step="1" ${g.index===g.items.length-1?'disabled':''}>下一張</button></div><div class="gallery-thumbs" aria-label="選擇${esc(g.room)}${kind}">${g.items.map((x,i)=>`<button type="button" data-gallery-key="${esc(key)}" data-gallery-index="${i}" aria-pressed="${g.index===i}" aria-label="查看第 ${i+1} 張${kind}"><img src="${esc(safeHref(x.photo||x.photo_url))}" alt="第 ${i+1} 張${kind}縮圖" loading="lazy" decoding="async"></button>`).join('')}</div>`:''}</div>`;
}
function toggleDateGallery(button){
 const i=Number(button.dataset.dateRoom),kind=button.dataset.dateKind,key=`date-photo-${i}-${kind}`,row=$(key),r=activeDateView?.rooms?.[i];if(!row||!r)return;
 if(!row.hidden){row.hidden=true;button.setAttribute('aria-expanded','false');return;}
 const items=datePhotoItems(r,kind);dateGalleries.set(key,{items,index:0,kind,room:r.room,date:activeDateView.date});
 row.firstElementChild.innerHTML=items.length?galleryMarkup(key):`<p class="empty">${esc(activeDateView.date)} 尚無可顯示的${kind==='overview'?'代表整體照':'分表照'}。不以其他日期照片替代。</p>`;
 row.hidden=false;button.setAttribute('aria-expanded','true');
}
function dateGalleryClick(e){
 const toggle=e.target.closest('[data-date-kind]');if(toggle){toggleDateGallery(toggle);return;}
 const close=e.target.closest('[data-gallery-close]');if(close){const key=close.dataset.galleryClose,row=$(key);row.hidden=true;const button=$('date-view-content').querySelector(`[aria-controls="${key}"]`);button?.setAttribute('aria-expanded','false');button?.focus();return;}
 const change=e.target.closest('[data-gallery-key]');if(!change)return;
 const key=change.dataset.galleryKey,g=dateGalleries.get(key);if(!g)return;
 const next=change.hasAttribute('data-gallery-index')?Number(change.dataset.galleryIndex):g.index+Number(change.dataset.galleryStep);g.index=Math.max(0,Math.min(g.items.length-1,next));
 $(key).firstElementChild.innerHTML=galleryMarkup(key);
 const controls=$(key).querySelectorAll('[data-gallery-key]');const focus=Array.from(controls).find(b=>change.hasAttribute('data-gallery-index')?b.dataset.galleryIndex===String(g.index):b.dataset.galleryStep===change.dataset.galleryStep);if(focus&&!focus.disabled)focus.focus();else Array.from(controls).find(b=>b.dataset.galleryIndex===String(g.index))?.focus();
}
function init(d){
 data=d;buildings=d.owner===true?(Array.isArray(d.buildings)?d.buildings:Object.entries(d.buildings||{}).map(([code,b])=>({code,...b}))):[d.building];
 buildings=buildings.filter(Boolean);if(!buildings.length)throw new Error('未提供建物資料');building=buildings[0];
 if(d.owner===true){$('building-switch').innerHTML=`<div class="building-control"><label for="building-select">房東查閱</label><select id="building-select">${buildings.map((b,i)=>`<option value="${i}">${esc(b.name||b.label||b.code)}</option>`).join('')}</select>${safeHref(d.legacy_url)?`<a href="${esc(d.legacy_url)}">原管理工具</a>`:''}</div>`;$('building-select').addEventListener('change',e=>{building=buildings[+e.target.value];drawBuilding();});}
 $('date-view-select').addEventListener('change',e=>{activeDateView=dateViews()[Number(e.target.value)]||null;drawDateTable();});
 $('date-view-content').addEventListener('click',dateGalleryClick);
 $('overview').addEventListener('click',e=>{const btn=e.target.closest('[data-room]');if(btn){room=building.rooms.find(r=>r.room===btn.dataset.room);drawRoom();$('detail').scrollIntoView({behavior:'smooth',block:'start'});}});
 $('room-select').addEventListener('change',e=>{room=building.rooms.find(r=>r.room===e.target.value);drawRoom();});
 const date=new Date(d.updated_at||Date.now());$('updated').textContent=`Updated ${Number.isNaN(date.getTime())?'November 22, 2026':date.toLocaleDateString('en-US',{year:'numeric',month:'long',day:'numeric',timeZone:'Asia/Taipei'})}`;
 if(safeHref(d.live_url)){$('live-url').hidden=false;$('live-url').href=d.live_url;$('live-url').textContent=d.live_url;}
 drawBuilding();
}
fetch('data.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error(`HTTP ${r.status}`);return r.json();}).then(init).catch(err=>{$('subtitle').textContent='資料暫時無法讀取';$('error').hidden=false;$('error').textContent=`無法載入查核資料，請稍後重新整理。${err.message}`;});
