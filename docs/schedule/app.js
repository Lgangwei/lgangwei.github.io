import {mountScheduleRibbon} from './schedule-ribbon.mjs?v=20261212dof';
import {waitForUnlock} from './unlock.mjs?v=20261103-personal-center';
import {readPublished, createEncryptedBackup, readEncryptedBackup} from './vault.mjs?v=20261126-quant-v1';
import {createLocalStore, normalizeLocal, validDataset, LocalConflictError, sameLocalValue} from './local-store.mjs?v=20261126-quant-v1';
import {mountQuantDashboard} from './quant-dashboard.mjs?v=20261212dof';
import {CATEGORIES,STATES,plusDays,dayDistance,weekday,hkToday,expandEvents,eventsOverlap,filterEvents,validateEvent,makeICS,HUB_SECTIONS,safeHubURL,validateHubRecord,mergeHubRecords,filterHubRecords} from './schedule-core.mjs?v=20261103-personal-center';
const $=s=>document.querySelector(s),$$=s=>Array.from(document.querySelectorAll(s));
const ICONS={grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',flag:'<path d="M5 21V4m0 0c5-4 9 4 14 0v10c-5 4-9-4-14 0"/>',book:'<path d="M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1v15"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18m-14 4h2m4 0h2"/>',list:'<path d="M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1"/>','check-circle':'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',check:'<path d="m5 12 4 4L19 6"/>','chevron-left':'<path d="m14 6-6 6 6 6"/>','chevron-right':'<path d="m10 6 6 6-6 6"/>','arrow-right':'<path d="M4 12h16m-6-6 6 6-6 6"/>',plus:'<path d="M12 5v14M5 12h14"/>',x:'<path d="m6 6 12 12M6 18 18 6"/>',search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',download:'<path d="M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4"/>',upload:'<path d="M12 16V4m-4 4 4-4 4 4M4 17v4h16v-4"/>',lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4m-4 5v2"/>',database:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>',refresh:'<path d="M20 10a8 8 0 0 0-14-5L3 8m0-5v5h5m-4 6a8 8 0 0 0 14 5l3-3m0 5v-5h-5"/>',alert:'<path d="m12 3 10 18H2L12 3Z"/><path d="M12 9v5m0 3h.01"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'};
const icon=n=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">${ICONS[n]||ICONS.calendar}</svg>`;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeURL=u=>{try{const v=new URL(u);return ['https:','http:'].includes(v.protocol)?v.href:'';}catch{return '';}};
const md=day=>day?`${+day.slice(5,7)}月${+day.slice(8,10)}日`:'时间待确认';
const short=day=>day?`${+day.slice(5,7)}/${+day.slice(8,10)}`:'待确认';
const weekLabels=['日','一','二','三','四','五','六'];
let saveQueue = Promise.resolve(), localRecoveryError = false, pendingWrites = 0, snapshotRevision = 0;
const calendarLocale = { timeZone: 'Asia/Hong_Kong' };
const leafMonth = new Intl.DateTimeFormat('en-GB', { ...calendarLocale, month: 'long' });
const leafWeekday = new Intl.DateTimeFormat('zh-CN', { ...calendarLocale, weekday: 'long' });
const leafTime = new Intl.DateTimeFormat('en-GB', { ...calendarLocale, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function updateDateLeaves() {
  const now = new Date();
  const date = hkToday();
  const values = {
    month: leafMonth.format(now), year: date.slice(0, 4), day: date.slice(8),
    weekday: leafWeekday.format(now), clock: leafTime.format(now) + ' HKT'
  };
  for (const [field, value] of Object.entries(values)) {
    for (const element of document.querySelectorAll('[data-leaf-' + field + ']')) {
      element.textContent = value;
      if (element instanceof HTMLTimeElement) element.dateTime = now.toISOString();
    }
  }
}
updateDateLeaves();
const clockTimer = setInterval(updateDateLeaves, 30000);
const vaultSession=await waitForUnlock();
clearInterval(clockTimer);
let publishedDataset = vaultSession.dataset;
const localStore = createLocalStore(vaultSession);
const defaultMode = matchMedia('(max-width:820px)').matches ? 'list' : 'week';
let hubSection = 'all', currentHubRecord = null, currentHubBase;
let currentEvent = null, currentEventBase, eventSeed = null;
let dataset, local = normalizeLocal(), page = 'quant', category = 'all', query = '', mode = defaultMode;
let cursor = hkToday(), miniMonth = cursor.slice(0, 7), showOptional = false, lookup = new Map(), toastTimer;

try {
  local = await localStore.read();
} catch {
  localRecoveryError = true;
}
mode = local.settings.mode || defaultMode;

function notify(text) {
  $('#toast').textContent = text;
  $('#toast').classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 3500);
}
function saveMessage(error) {
  if (error instanceof LocalConflictError) return error.message;
  if (error?.name === 'QuotaExceededError' || error?.name === 'SecurityError') {
    return '浏览器拒绝保存。这次输入已保留，原有记录仍在。请检查浏览器存储后重试。';
  }
  return error?.message?.startsWith('此浏览器不支持') ? error.message :
    '保存失败。这次输入已保留，原有记录仍在。请重试。';
}

function currentDataset() {
  return local.importedDataset
    ? {...local.importedDataset, personalHub: local.importedDataset.personalHub || publishedDataset.personalHub}
    : publishedDataset;
}
function applyLocal(snapshot) {
  local = snapshot;
  mode = local.settings.mode || defaultMode;
  if (dataset) {
    dataset = currentDataset();
    render();
  }
}
async function refreshLocal() {
  const revision = ++snapshotRevision;
  try {
    const snapshot = await localStore.read();
    if (snapshotRevision === revision) {
      localRecoveryError = false;
      applyLocal(snapshot);
    }
  } catch {
    if (snapshotRevision === revision) {
      localRecoveryError = true;
      notify('无法读取本机加密修改，原有数据已保留。');
    }
  }
}
window.addEventListener('storage', event => {
  if (event.key === localStore.key || event.key === null) void refreshLocal();
});

function saveLocal(change, base = local) {
  clearTimeout(toastTimer);
  $('#toast').classList.remove('visible');
  $('#toast').textContent = '';
  if (localRecoveryError) return Promise.reject(Error('本机加密修改无法读取。'));
  const original = structuredClone(base);
  const draft = structuredClone(base);
  change(draft);
  pendingWrites++;
  $('#lock-button').disabled = true;
  const result = saveQueue.then(async () => {
    const merged = await localStore.commit(original, draft);
    snapshotRevision++;
    applyLocal(merged);
    void refreshLocal();
  });
  saveQueue = result.catch(() => {});
  return result.finally(() => {
    pendingWrites--;
    $('#lock-button').disabled = pendingWrites > 0;
  });
}
function sourceEvents(){return [...dataset.events,...local.additions];}
function allEvents(){return expandEvents(sourceEvents(),local.overrides,plusDays(hkToday(),-180),plusDays(hkToday(),400));}
function visibleEvents(events,completed=false){return filterEvents(events,{category,query,optional:showOptional,completed});}
function track(events){events.forEach(e=>lookup.set(e.id,e));return events;}
function timeLabel(e){if(e.timePending)return e.timeLabel||'时间待定';if(e.start)return e.end?`${e.start}–${e.end}`:e.start;if(e.allDay)return e.isDeadline?'当日截止':'全天';return '时间待定';}
function stateBadge(e){return `<span class="badge ${esc(e.state)}">${esc(STATES[e.state])}</span>`;}
function countdown(e){if(!e.date)return '待确认';const n=dayDistance(hkToday(),e.date);if(n<0)return `${-n}天前`;if(n===0)return '今天';if(n===1)return '明天';return `${n}天后`;}
function empty(title,detail=''){return `<div class="empty-state">${icon('calendar')}<strong>${esc(title)}</strong>${detail?`<p>${esc(detail)}</p>`:''}</div>`;}
const ribbon = mountScheduleRibbon($('#ribbon-hero'), {
  timeLabel, dateLabel: md, states: STATES, jumpToToday: goToToday,
});
function goToToday() {
  cursor = hkToday();
  miniMonth = cursor.slice(0,7);
  ribbon.selectOnRender(cursor);
  render();
}
function setPage(name) {
  const before = page;
  const labels = {quant:'个人量化看板', overview:'日程总览', deadlines:'考试与截止', courses:'我的课程', completed:'已完成', hub:'个人中心'};
  page = Object.hasOwn(labels, name) ? name : 'quant';
  if (before !== page && [before, page].some(value => ['hub', 'quant'].includes(value))) {
    query = '';
    $('#search').value = '';
  }
  document.body.dataset.page = page;
  $('#page-title').textContent = labels[page];
  const showHomeResources = privateReviewOrigin && (page === 'quant' || page === 'overview');
  if (before !== page && matchMedia('(min-width:821px)').matches) {
    $('#month-tray').hidden = showHomeResources;
    $('#mini-toggle').setAttribute('aria-expanded', String(!showHomeResources));
  }
  $('#home-reviews').hidden = !showHomeResources;
  $('#home-paper-reading').hidden = !showHomeResources;
  $('#focus-spread').hidden = page !== 'overview';
  $$('.page-view').forEach(view => {view.hidden = view.id !== page + '-page';});
  $$('button[data-page]').forEach(item => {
    const active = item.dataset.page === page;
    item.classList.toggle('active', active);
    if (active) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  });
  $('#metrics').hidden = page !== 'overview';
  $('#daily-progress').hidden = page !== 'quant';
  $('.filter-bar').hidden = page === 'quant';
  $('#category-chips').hidden = ['hub', 'courses'].includes(page);
  $('#export-button').hidden = ['hub', 'quant'].includes(page);
  $('#add-button').innerHTML = icon('plus') + (page === 'hub' ? '添加资料' : page === 'quant' ? '记一笔' : '添加事项');
  $('#search').placeholder = {
    hub: '搜索平台、账号、设备或申请',
    courses: '搜索课程名称或编号',
  }[page] || '搜索课程、事项或地点';
  $('#search').setAttribute('aria-label', $('#search').placeholder);
  history.replaceState(null, '', '#' + page);
  render();
  if (before !== page) { window.scrollTo(0, 0); $('#sidebar').scrollTop = 0; }
  animatePage();
}
$('.topbar .brand').addEventListener('click',event=>{
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  setPage('quant');
  $('.day-paging [data-board-day]').click();
  window.scrollTo(0,0);
});
window.addEventListener('hashchange', () => setPage(location.hash.slice(1)));
function renderMini(events=allEvents()){const first=miniMonth+'-01';const offset=(weekday(first)+6)%7;const start=plusDays(first,-offset);const eventDates=new Set(events.filter(e=>!e.completed&&!e.optional&&e.date).map(e=>e.date));$('#mini-month').textContent=`${miniMonth.slice(0,4)}年 ${+miniMonth.slice(5)}月`;$('#mini-days').innerHTML=Array.from({length:42},(_,i)=>{const d=plusDays(start,i);return `<button data-day="${d}" class="${d.slice(0,7)!==miniMonth?'outside ':''}${d===cursor?'selected ':''}${d===hkToday()?'is-today ':''}${eventDates.has(d)?'has-event':''}" aria-label="${d}" aria-pressed="${d===cursor}">${+d.slice(8)}</button>`;}).join('');}
const isAssessment = event => event.category === 'exam' || event.isDeadline;

function pendingEvents(active, today) {
  const seen = new Set();
  return active.filter(event => {
    if (event.optional || event.state !== 'pending' || (event.date && event.date < today)) return false;
    const key = event.templateId || event.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function renderMetrics(events, today) {
  const active = events.filter(event => !event.completed && !event.optional);
  const now = leafTime.format(new Date());
  const assessment = active.find(event => event.category === 'exam' && event.state === 'confirmed' &&
    event.date >= today && (event.date !== today || !event.end || event.end > now));
  const deadlines = active.filter(event => isAssessment(event) && event.date >= today && event.date <= plusDays(today, 29));
  const todayEvents = active.filter(event => event.date === today);
  $('#deadline-nav-count').textContent = deadlines.length || '';

  if (page !== 'overview') return;
  const examAction = assessment ? `data-event="${esc(assessment.id)}"` : 'data-goto="deadlines"';
  $('#metrics').innerHTML = `
    <button type="button" class="metric-card metric-feature" ${examAction}>
      <span class="metric-label"><span class="metric-icon">${icon('calendar')}</span>下一场考试</span>
      <span class="metric-value">${assessment ? esc(countdown(assessment)) : '暂无安排'}</span>
      <span class="metric-detail">${assessment ? esc(assessment.title) : '查看考试与截止'}</span>
      ${assessment ? `<span class="metric-meta">${esc(md(assessment.date) + ' · ' + timeLabel(assessment))}</span>` : ''}
    </button>
    <button type="button" class="metric-card" data-jump-today>
      <span class="metric-label"><span class="metric-icon">${icon('clock')}</span>今日安排</span>
      <span class="metric-value">${todayEvents.length}<small>项</small></span>
      <span class="metric-detail">${todayEvents.length ? '查看今天的日程' : '今天暂无待办'}</span>
    </button>
    <button type="button" class="metric-card" data-goto="deadlines">
      <span class="metric-label"><span class="metric-icon">${icon('flag')}</span>未来 30 天</span>
      <span class="metric-value">${deadlines.length}<small>项</small></span>
      <span class="metric-detail">考试与截止</span>
    </button>`;
}

function eventCard(e){return `<button class="calendar-event ${esc(e.category)} ${esc(e.state)}" data-event="${esc(e.id)}" aria-label="${esc(e.title+'，'+timeLabel(e)+'，'+STATES[e.state])}"><span class="event-time">${esc(timeLabel(e))}</span><strong>${esc(e.title)}</strong>${e.location?`<span class="event-location">${esc(e.location)}</span>`:''}<span class="event-state ${esc(e.state)}">${esc(STATES[e.state])}</span></button>`;}
function renderCalendar(){const end=plusDays(cursor,6);$('#range-title').textContent=`${cursor.slice(0,4)}年 ${short(cursor)} – ${short(end)}`;const events=track(visibleEvents(expandEvents(sourceEvents(),local.overrides,cursor,end)).filter(e=>e.date));if(mode==='week'){$('#calendar-content').innerHTML=`<div class="week-grid">${Array.from({length:7},(_,i)=>{const d=plusDays(cursor,i);const items=events.filter(e=>e.date===d);return `<div class="day-column ${[0,6].includes(weekday(d))?'weekend ':''}${d===hkToday()?'selected-day':''}"><div class="day-head"><span>周${weekLabels[weekday(d)]}</span><strong class="${d===hkToday()?'is-today':''}">${+d.slice(8)}</strong></div>${items.length?items.map(eventCard).join(''):`<div class="day-empty">暂无安排</div>`}<button class="add-day" data-add-day="${d}" aria-label="为${d}添加事项">${icon('plus')}</button></div>`;}).join('')}</div>`;}else{$('#calendar-content').innerHTML=events.length?Array.from({length:7},(_,i)=>{const d=plusDays(cursor,i);const items=events.filter(e=>e.date===d);if(!items.length)return '';return `<div class="agenda-day"><div class="agenda-date">${esc(md(d))}<small>周${weekLabels[weekday(d)]}</small></div><div>${items.map(e=>`<button class="agenda-event ${esc(e.category)}" data-event="${esc(e.id)}"><span class="event-time">${esc(timeLabel(e))}</span><strong>${esc(e.title)}</strong>${e.state!=='confirmed'?stateBadge(e):''}<span class="event-location">${esc(e.location)}</span></button>`).join('')}</div></div>`;}).join(''):empty('这个时间段暂无已记录安排','这里只显示已记录的事项，不代表学校一定没有课程。');}$$('[data-mode]').forEach(button => {
  const selected = button.dataset.mode === mode;
  button.classList.toggle('active', selected);
  button.setAttribute('aria-pressed', String(selected));
});return events;}
function row(e,{completed=false}={}){const displayDate=completed?(e.completedAt||e.date):e.date;const days=e.date?dayDistance(hkToday(),e.date):null;return `<div class="item-row"><div class="item-date"><small>${displayDate?+displayDate.slice(5,7)+'月':'日期'}</small><strong>${displayDate?+displayDate.slice(8,10):'待定'}</strong></div><button class="item-main" data-event="${esc(e.id)}"><span class="item-title">${esc(e.title)} ${e.state!=='confirmed'?stateBadge(e):''}</span><span class="item-description">${esc(completed?(e.completionNote||e.notes||'已完成'):timeLabel(e)+(e.location?' · '+e.location:''))}</span></button>${!completed&&e.date?`<span class="countdown ${days<0?'overdue':days<=7?'urgent':''}">${esc(countdown(e))}</span>`:''}<button class="complete-toggle ${e.completed?'done':''}" data-complete="${esc(e.id)}" aria-label="${e.completed?'恢复待办：':'标记完成：'}${esc(e.title)}">${e.completed?icon('check'):''}</button></div>`;}
function renderOverviewLists(events, today) {
  const active = events.filter(event => !event.completed);
  const upcoming = track(visibleEvents(active).filter(event => isAssessment(event) && event.date >= today)).slice(0, 3);
  $('#upcoming-deadlines').innerHTML = upcoming.map(event => row(event)).join('') || empty('近期没有已记录的截止事项');
  const attention = track(pendingEvents(active, today));
  $('#attention-count').textContent = `${attention.length} 项待核对`;
  $('#attention-list').innerHTML = attention.map(event => `
    <div class="attention-row">
      <span class="attention-marker">${icon('alert')}</span>
      <button data-event="${esc(event.id)}"><strong>${esc(event.title)}</strong><p>${esc((event.notes || '具体时间和安排待确认').slice(0, 104))}</p></button>
    </div>`).join('') || empty('暂时没有需要确认的事项');
}

function renderDeadlines(events, today) {
  const assessments = track(visibleEvents(events).filter(isAssessment));
  const history = assessments.filter(event => event.date && event.date < today).reverse();
  const current = assessments.filter(event => !event.date || event.date >= today);
  $('#current-deadline-count').textContent = `${current.length} 项`;
  $('#all-deadlines').innerHTML = current.map(event => row(event)).join('') || empty('没有符合筛选的待办');
  $('#past-deadline-count').textContent = `${history.length} 项`;
  $('#past-deadlines').hidden = !history.length;
  $('#past-deadline-list').innerHTML = history.map(event => row(event)).join('');
}

const privateReviewOrigin = false, reviewHref = () => '';
function renderResources() {}
function renderTodayPanel(events, today, now) {
  $('#today-label').textContent = md(today)+' · 星期'+weekLabels[weekday(today)];
  $('#today-clock').textContent = now;
  $('#today-clock').dateTime = today+'T'+now+':00+08:00';
  if (page !== 'quant') return;
  const next = events.find(e => e.date >= today && e.state==='confirmed' && !e.optional &&
    !e.completed && e.start && !e.timePending && !e.allDay &&
    (e.date > today || (e.end ? e.end > now : e.start >= now)));
  const line = $('#day-next');
  if (!next) {
    line.innerHTML = '<button type="button" data-goto="overview">查看日程总览 '+icon('arrow-right')+'</button>';
    return;
  }
  const active = next.date === today && next.start <= now;
  const when = next.date === today ? '今天' : next.date === plusDays(today,1) ? '明天' : short(next.date);
  line.innerHTML = `<button type="button" data-event="${esc(next.id)}">
      <span>${active ? '进行中' : '下一项'} · ${esc(when)} ${esc(next.start)}</span>
      <strong>${esc(next.title)}</strong>${icon('chevron-right')}</button>`;
}

function renderCourses(all, today) {
  const filtered = dataset.courses.filter(course => !query || [course.code, course.title, course.note].join(' ').toLowerCase().includes(query.toLowerCase()));
  $('#course-grid').innerHTML = filtered.map(course => {
    const events = track(all.filter(event => event.course === course.code && !event.completed && event.date >= today && isAssessment(event))).slice(0, 5);
    const courseSource = safeURL(course.url);
    const reviewLink = reviewHref(course.code);
    const review = reviewLink
      ? `<a class="course-review" href="${reviewLink}" target="_blank" rel="noopener noreferrer" aria-label="打开 ${course.code} 复习资料">复习资料 ↗</a>`
      : '';
    return `<article class="course-card">
      <span class="course-code">${esc(course.code)}</span><h2>${esc(course.title)}</h2><p>${esc(course.note)}</p>
      <div class="course-links">${review}${courseSource ? `<a href="${esc(courseSource)}" target="_blank" rel="noopener noreferrer">打开课程来源 ↗</a>` : ''}</div>
      <div class="course-due">${events.map(event => `<button data-event="${esc(event.id)}"><span>${esc(event.title)}</span><small>${esc(short(event.date))}</small></button>`).join('') || '<span class="muted">暂无已确认的新截止时间</span>'}</div>
    </article>`;
  }).join('') || empty('没有符合搜索的课程');
}
$('#category-chips').innerHTML = Object.entries(CATEGORIES).map(([key, label]) =>
  `<button data-category="${key}" aria-pressed="false">${key === 'all' ? '' : `<i class="dot ${key}"></i>`}${label}</button>`
).join('');

function render() {
  if (!dataset) return;
  lookup = new Map();
  const today = hkToday();
  const events = allEvents();
  const subtitles = {
    overview: `${md(today)} · 星期${weekLabels[weekday(today)]} · 香港时间`,
    deadlines: '考试、作业与项目',
    courses: '课程与考核安排',
    completed: '完成记录与来源',
    hub: '账号、设备与申请',
  };
  $('#page-subtitle').textContent = subtitles[page] || '';
  const stale = dayDistance(dataset.checkedDate, today);
  $('#source-note-text').textContent = page === 'hub'
    ? '每条资料保留来源日期。手动修改仅存在当前浏览器。'
    : `日程快照 ${dataset.checkedDate} · 修改仅在此浏览器保存`;
  $$('[data-category]').forEach(button => {
    const selected = button.dataset.category === category;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-pressed', String(selected));
  });

  document.body.dataset.effects = local.settings.motion === false ? 'off' : 'on';
  const now = leafTime.format(new Date());
  renderResources(events,today,now);
  renderTodayPanel(events,today,now);
  renderMini(events);
  renderMetrics(events, today);

  switch (page) {
    case 'overview': {
      const calendarEvents = renderCalendar();
      ribbon.render({events: calendarEvents, start: cursor, today, currentTime: leafTime.format(new Date()), motion: local.settings.motion !== false});
      renderOverviewLists(events, today);
      break;
    }
    case 'deadlines':
      renderDeadlines(events, today);
      break;
    case 'courses':
      renderCourses(events, today);
      break;
    case 'completed': {
      const completed = track(visibleEvents(events, true)).sort((a, b) =>
        (b.completedAt || b.date || '').localeCompare(a.completedAt || a.date || ''));
      $('#completed-list').innerHTML = completed.map(event => row(event, {completed:true})).join('') ||
        empty('这里记录已完成的事项', '可以在事项详情里标记完成。');
      break;
    }
    case 'hub':
      renderHub();
      break;
    case 'quant':
      quantDashboard.render();
      break;
  }
}
function hubRecords(){return mergeHubRecords(dataset.personalHub,local.hub);}
function hubEdited(id){return !!(local.hub?.overrides?.[id]||local.hub?.additions?.some(r=>r.id===id));}
function hubField(r,key){return r?.fields.find(f=>f.key===key)?.value||'';}
function hubCard(r){const url=safeHubURL(r.url);return `<article class="hub-card"><div class="hub-card-top"><span class="hub-section-label">${esc(HUB_SECTIONS[r.section])}</span><span class="badge ${esc(r.state)}">${esc(r.statusLabel||STATES[r.state])}</span></div><h2>${esc(r.title)}</h2>${r.summary?`<p class="hub-summary">${esc(r.summary)}</p>`:''}${r.account?`<div class="hub-account"><span>${esc(r.account)}</span><button data-hub-copy="${esc(r.id)}" aria-label="复制${esc(r.title)}账号">复制账号</button></div>`:''}${r.fields.length?`<dl class="hub-fields">${r.fields.map(f=>`<div><dt>${esc(f.label)}</dt><dd>${esc(f.value)}</dd></div>`).join('')}</dl>`:''}${r.notes?`<p class="hub-notes">${esc(r.notes)}</p>`:''}<div class="hub-card-actions">${url?`<a class="button secondary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">打开入口 ↗</a>`:''}${r.relatedEventId?`<button class="button secondary" data-event="${esc(r.relatedEventId)}">查看待办</button>`:''}<button class="hub-edit" data-hub-edit="${esc(r.id)}" aria-label="编辑${esc(r.title)}">编辑</button></div><p class="hub-source">${hubEdited(r.id)?'本机修改 · ':''}${esc(r.source.label)}<br>记录日期 ${esc(r.source.verified)}</p></article>`;}
function renderHub(){const records=hubRecords(),profile=records.find(r=>r.id==='profile-main');$('#hub-profile').innerHTML=profile?`<div class="hub-profile-main"><span class="hub-avatar" aria-hidden="true">LI</span><div><h2>${esc(hubField(profile,'english')||profile.title)} <span>${esc(hubField(profile,'chinese'))}</span></h2><p>${esc(profile.summary)}</p></div><button class="button secondary" data-hub-edit="profile-main">编辑资料</button></div><div class="hub-profile-details">${['student','email','phone'].map(key=>{const f=profile.fields.find(f=>f.key===key);return f?`<div><span>${esc(f.label)}</span><button data-hub-copy="profile-main" data-field-key="${key}" title="点击复制">${esc(f.value)} <small>复制</small></button></div>`:'';}).join('')}</div>`:'';$('#hub-filters').innerHTML=Object.entries({all:'全部',...Object.fromEntries(Object.entries(HUB_SECTIONS).filter(([k])=>k!=='profile'))}).map(([key,label])=>`<button data-hub-section="${key}" class="${hubSection===key?'active':''}" aria-pressed="${hubSection===key}">${label}</button>`).join('');const filtered=filterHubRecords(records.filter(r=>r.section!=='profile'),{section:hubSection,query});$('#hub-result-count').textContent=`${filtered.length} 条资料`;$('#hub-grid').innerHTML=filtered.map(hubCard).join('')||empty('没有找到相关资料','换一个关键词，或添加一条新资料。');}
function openHub(id=null){const r=id?hubRecords().find(r=>r.id===id):null;if(id&&!r)return;currentHubRecord=r||null;currentHubBase=local;$('#hub-dialog-title').textContent=r?'编辑个人资料':'添加个人资料';$('#hub-title').value=r?.title||'';$('#hub-section').innerHTML=Object.entries(HUB_SECTIONS).filter(([k])=>k!=='profile'||r?.section==='profile').map(([key,label])=>`<option value="${key}">${label}</option>`).join('');$('#hub-section').value=r?.section||'accounts';$('#hub-section').disabled=r?.section==='profile';$('#hub-summary').value=r?.summary||'';$('#hub-account').value=r?.account||'';$('#hub-url').value=r?.url||'';$('#hub-fields').value=(r?.fields||[]).map(f=>`${f.label}：${f.value}`).join('\n');$('#hub-notes').value=r?.notes||'';$('#hub-state').value=r?.state||'confirmed';$('#hub-status').value=r?.statusLabel||'';$('#hub-error').textContent='';$('#hub-dialog').showModal();}
$('#hub-form').onsubmit=async e=>{e.preventDefault();const old=currentHubRecord;const lines=$('#hub-fields').value.split('\n').map(s=>s.trim()).filter(Boolean);const fields=[];for(const [i,line] of lines.entries()){const m=line.match(/^([^:：]+)[:：]\s*(.*)$/);if(!m){$('#hub-error').textContent='每行补充资料请用“名称：内容”的格式。';return;}const label=m[1].trim();const key=old?.fields.find(f=>f.label===label)?.key||'field-'+i;fields.push({key,label,value:m[2].trim()});}const r={...(old||{}),id:old?.id||'hub-'+crypto.randomUUID(),section:$('#hub-section').value,title:$('#hub-title').value.trim(),summary:$('#hub-summary').value.trim(),account:$('#hub-account').value.trim(),url:$('#hub-url').value.trim(),fields,notes:$('#hub-notes').value.trim(),state:$('#hub-state').value,statusLabel:$('#hub-status').value.trim(),source:{label:'用户在当前浏览器编辑',verified:hkToday(),method:'browser-local'}};if(!validateHubRecord(r)){$('#hub-error').textContent='请检查内容与网址。这里保存账号和资料；密码、令牌、验证码等请放在 Apple「密码」App。补充资料最多16行。';return;}try {
  await saveLocal(draft => {
    draft.hub ??= {overrides:{}, additions:[]};
    const localIndex = draft.hub.additions.findIndex(item => item.id === r.id);
    if (!old) draft.hub.additions.push(r);
    else if (localIndex >= 0) draft.hub.additions[localIndex] = r;
    else draft.hub.overrides[r.id] = r;
  }, currentHubBase);
} catch (error) {
  $('#hub-error').textContent = saveMessage(error);
  return;
}
$('#hub-dialog').close();renderHub();notify('已在当前浏览器加密保存；不会自动同步到其他设备。');};
function getEvent(id){return lookup.get(id)||allEvents().find(e=>e.id===id);}
function openEvent(id=null,date=cursor,seed=null){const e=id?getEvent(id):null;if(id&&!e){notify('找不到这条事项，请重新载入数据。');return;}currentEvent=e||null;currentEventBase=local;eventSeed=e?null:seed;$('#event-dialog-title').textContent=e?'事项详情':'添加事项';$('#event-id').value=e?.id||'';$('#event-title').value=e?.title||seed?.title||'';$('#event-category').value=e?.category||seed?.category||'personal';$('#event-state').value=e?.state||'confirmed';$('#event-date').value=e?.date||(!e?date:'');$('#event-start').value=e?.start||'';$('#event-end').value=e?.end||'';$('#event-deadline').checked=!!e?.isDeadline;$('#event-time-pending').checked=!!e?.timePending;$('#event-location').value=e?.location||'';$('#event-notes').value=e?.notes||'';$('#event-repeat').value=(e?.recurrence||e?.templateId)?'weekly':'none';$('#event-repeat').disabled=!!e?.templateId;$('#event-delete').hidden=!e;$('#event-complete').hidden=!e;$('#event-complete').textContent=e?.completed?'恢复为待办':'标记完成';$('#event-error').textContent='';const s=e?.source;$('#event-source').innerHTML=s?`来源：${safeURL(s.url)?`<a href="${esc(safeURL(s.url))}" target="_blank" rel="noopener noreferrer">${esc(s.label||'打开原始来源')} ↗</a>`:esc(s.label||'个人记录')}<br>最后核验：${esc(s.verified||'未注明')}${e.templateId?'<br>这是每周安排；修改仅影响当前这一次。':''}${e.completed?'<br>状态：已完成；'+esc(e.completionNote||''):''}`:'';$('#event-dialog').showModal();}
async function toggleComplete(id, original = getEvent(id), base = local) {
  if (!original) return false;
  try {
    await saveLocal(draft => {
      draft.overrides[id] = {...draft.overrides[id], completed: !original.completed,
        completedAt: original.completed ? null : hkToday(),
        completionNote: original.completed ? null : '用户在网页中标记完成'};
    }, base);
    notify(original.completed ? '已恢复为待办' : '已标记完成');
    return true;
  } catch (error) {
    const message = saveMessage(error);
    if ($('#event-dialog').open) $('#event-error').textContent = message;
    else notify(message);
    return false;
  }
}
const quantDashboard = mountQuantDashboard($('#quant-dashboard'), {
  icon, notify, progress: $('#daily-progress'),
  getState: () => ({records: local.quant.records, events: dataset ? allEvents() : [], courses:dataset?.courses || [], today: hkToday()}),
  async onSave(record, expected) {
    const base = local;
    if (!sameLocalValue(base.quant.records[record.id], expected ?? undefined)) throw new LocalConflictError();
    try {
      await saveLocal(draft => {draft.quant.records[record.id] = record;}, base);
    } catch (error) {
      throw Error(saveMessage(error));
    }
  },
  onOpenEvent: id => openEvent(id),
  onScheduleRetest: ({course, title, date}) => openEvent(null, date || hkToday(), {
    title: title || `${course} 错题复测`, category: 'course', course
  }),
});
function download(filename,content,type){const u=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=u;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);}
function dataDialog(){$('#motion-check').checked=local.settings.motion!==false;const count=allEvents().filter(e=>!e.completed&&!e.templateId).length;$('#data-summary').textContent=`日程基准：${dataset.checkedDate} · ${count} 条未完成记录 · ${hubRecords().length} 条个人资料 · 香港时间`;$('#coverage-details').innerHTML='<strong>本次数据覆盖</strong>'+dataset.coverage.map(x=>`<p>${esc(x)}</p>`).join('');$('#data-dialog').showModal();}
function loadData() {
  if (!validDataset(publishedDataset)) throw Error('日程数据格式不正确。');
  dataset = currentDataset();
  render();
}
$$('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon));
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.hubEdit)openHub(b.dataset.hubEdit);else if(b.dataset.hubSection){hubSection=b.dataset.hubSection;renderHub();}else if(b.dataset.hubCopy){const r=hubRecords().find(r=>r.id===b.dataset.hubCopy);const value=b.dataset.fieldKey?r?.fields.find(f=>f.key===b.dataset.fieldKey)?.value:r?.account;if(value){try{await navigator.clipboard.writeText(value);notify('已复制');}catch{notify('浏览器未允许复制，请长按账号文字复制。');}}}else if(b.dataset.page)setPage(b.dataset.page);else if(b.dataset.goto)setPage(b.dataset.goto);else if(b.hasAttribute('data-jump-today')){
  goToToday();
  $('#ribbon-date').focus({preventScroll: true});
  $('#focus-spread').scrollIntoView();
}else if(b.dataset.event)openEvent(b.dataset.event);else if(b.dataset.complete)toggleComplete(b.dataset.complete);else if(b.dataset.category){category=b.dataset.category;render();}else if (b.dataset.mode) {
  try { await saveLocal(draft => {draft.settings.mode = b.dataset.mode;}); }
  catch (error) { notify(saveMessage(error)); }
}else if(b.dataset.day){cursor=b.dataset.day;
  miniMonth=cursor.slice(0,7);
  ribbon.selectOnRender(cursor);
  $('#month-tray').hidden=true; $('#mini-toggle').setAttribute('aria-expanded','false');
  setPage('overview');
  $('#focus-spread').scrollIntoView({block:'nearest'});}else if(b.dataset.addDay)openEvent(null,b.dataset.addDay);if(b.classList.contains('dialog-close'))b.closest('dialog').close();});
$('#search').addEventListener('input',e=>{query=e.target.value;render();});
$('#show-optional').addEventListener('change',e=>{showOptional=e.target.checked;render();});
$('#range-prev').onclick=()=>{cursor=plusDays(cursor,-7);miniMonth=cursor.slice(0,7);render();};$('#range-next').onclick=()=>{cursor=plusDays(cursor,7);miniMonth=cursor.slice(0,7);render();};$('#today-button').onclick=goToToday;
function moveMonth(n){const d=new Date(miniMonth+'-15T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);miniMonth=d.toISOString().slice(0,7);renderMini();}$('#mini-prev').onclick=()=>moveMonth(-1);$('#mini-next').onclick=()=>moveMonth(1);
$('#add-button').onclick=()=>page==='hub'?openHub():page==='quant'?quantDashboard.openQuickRecord():openEvent(null,page==='overview' ? ribbon.date || cursor : cursor);$('#data-button').onclick=dataDialog;$('#topbar-data').onclick=dataDialog;$('#source-details').onclick=dataDialog;
$('#motion-check').onchange = async ({target}) => {
  try { await saveLocal(draft => {draft.settings.motion = target.checked;}); }
  catch (error) { target.checked = local.settings.motion !== false; notify(saveMessage(error)); }
};
$('#export-button').onclick=()=>{const events=allEvents().filter(e=>e.date>=hkToday()&&e.date<=plusDays(hkToday(),120));const out=makeICS(events);if(!out.count){notify('没有可导出的已确认日期；时间待定的事项不会导出。');return;}download('Personal-Schedule.ics',out.text,'text/calendar;charset=utf-8');notify(`已导出 ${out.count} 项已确认安排；时间待定、可选和已完成事项未导出。`);};
let pendingBackupFile = null;
const backupCode = $('#backup-passphrase');
const backupError = $('#backup-error');
function backupStatus(text, error = false) {
  backupError.textContent = error ? text : '';
  if (!error) notify(text);
}
$('#backup-button').onclick = async ({currentTarget}) => {
  const code = backupCode.value;
  currentTarget.disabled = true;
  try {
    const fresh = await localStore.read();
    const backup = await createEncryptedBackup(fresh.importedDataset || publishedDataset, fresh, code);
    download('Personal-Schedule-backup-' + hkToday() + '.json', JSON.stringify(backup), 'application/json');
    backupCode.value = '';
    backupStatus('已导出加密备份。');
  } catch (error) {
    backupStatus(error.message || '无法导出备份。', true);
  } finally {
    currentTarget.disabled = false;
  }
};
$('#data-dialog').addEventListener('close', () => {backupCode.value = '';});
$('#import-button').onclick = () => $('#import-file').click();
$('#import-file').onchange = event => {
  pendingBackupFile = event.target.files[0] || null;
  if (pendingBackupFile) void restoreBackup();
};
$('#retry-import').onclick = restoreBackup;
async function restoreBackup() {
  const file = pendingBackupFile;
  const base = local;
  if (!file) return;
  $('#import-button').disabled = $('#retry-import').disabled = true;
  let applying = false;
  try {
    if (file.size > 3000000) throw Error('文件过大，请选择小于 3 MB 的日程备份。');
    const parsed = JSON.parse(await file.text());
    const restored = parsed?.format === 'personal-schedule-backup' ? await readEncryptedBackup(parsed, backupCode.value) : parsed;
    const imported = restored.dataset || restored;
    if (!validDataset(imported)) throw Error('文件不是有效的日程备份。');
    const state = restored.local ? normalizeLocal(restored.local) : base;
    applying = true;
    await saveLocal(draft => {
      Object.assign(draft, state);
      if (restored.local && !Object.hasOwn(state, 'hub')) delete draft.hub;
      draft.importedDataset = imported;
    }, base);
    pendingBackupFile = null;
    backupCode.value = '';
    $('#import-file').value = '';
    backupStatus('已恢复备份并加密保存到当前浏览器。');
  } catch (error) {
    backupStatus(applying ? saveMessage(error) : error.message || '无法恢复这个备份。', true);
  } finally {
    $('#retry-import').hidden = !pendingBackupFile;
    $('#import-button').disabled = $('#retry-import').disabled = false;
  }
}
$('#reload-data').onclick = async ({currentTarget}) => {
  currentTarget.disabled = true;
  try {
    const published = await readPublished(vaultSession);
    if (!validDataset(published)) throw Error('日程数据格式不正确。');
    await saveLocal(draft => {delete draft.importedDataset;});
    publishedDataset = published;
    loadData();
    notify('已读取最新发布的数据，当前浏览器的手动记录已保留。');
  } catch (error) {
    backupStatus(error.message || '重新载入失败。', true);
  } finally {
    currentTarget.disabled = false;
  }
};
$('#event-form').onsubmit=async e=>{e.preventDefault();const old=currentEvent;const id=old?.id||'custom-'+crypto.randomUUID();const date=$('#event-date').value||null;const tp=$('#event-time-pending').checked;const value={...(old||eventSeed||{}),id,title:$('#event-title').value.trim(),category:$('#event-category').value,state:$('#event-state').value,date,start:tp?null:$('#event-start').value||null,end:tp?null:$('#event-end').value||null,isDeadline:$('#event-deadline').checked,timePending:tp,timeLabel:tp?'时间待定':null,allDay:!tp&&!$('#event-start').value,location:$('#event-location').value.trim(),notes:$('#event-notes').value.trim(),source:old?.source||{label:'用户手动添加',verified:hkToday()},completed:old?.completed||false,recurrence:$('#event-repeat').value==='weekly'&&date?{weekdays:[weekday(date)]}:null};if(!validateEvent(value)){$('#event-error').textContent='请填写事项名称，并检查日期与起止时间。结束时间应晚于开始时间。';return;}if(!date&&!tp){$('#event-error').textContent='日期未知时，请勾选“具体时间待定”。';return;}if($('#event-repeat').value==='weekly'&&!date){$('#event-error').textContent='每周重复的事项需要先选择起始日期。';return;}const submit = $('#event-form').querySelector('button[type="submit"]');
submit.disabled = true;
try {
  await saveLocal(draft => {
    if (old) {
      if (old.templateId) value.recurrence = null;
      draft.overrides[id] = {...draft.overrides[id], ...value};
      const localIndex = draft.additions.findIndex(item => item.id === id);
      if (localIndex >= 0) draft.additions[localIndex] = value;
    } else {
      draft.additions.push({...value, custom: true});
    }
  }, currentEventBase);
  $('#event-dialog').close();
  const overlap = allEvents().find(other => eventsOverlap(other, value));
  notify(overlap ? `已保存；与 ${overlap.title} 的时间重叠。` : '事项已在本浏览器保存');
} catch (error) {
  $('#event-error').textContent = saveMessage(error);
} finally {
  submit.disabled = false;
}
};
$('#event-complete').onclick = async () => {
  if (currentEvent && await toggleComplete(currentEvent.id, currentEvent, currentEventBase)) $('#event-dialog').close();
};
$('#event-delete').onclick = async () => {
  if (!currentEvent) return;
  const {id} = currentEvent;
  try {
    await saveLocal(draft => {draft.overrides[id] = {...draft.overrides[id], deleted:true};}, currentEventBase);
    $('#event-dialog').close();
    notify('已从当前日程移除。');
  } catch (error) {
    $('#event-error').textContent = saveMessage(error);
  }
};
$('#lock-button').onclick=async()=>{await saveQueue;location.reload();};
// Use the same event editor and existing resource URLs, without a second data store.
const finder = $('#quick-dialog');
const field = $('#quick-input');
const choices = $('#quick-results');
const normalize = value => String(value||'').trim().toLocaleLowerCase().replace(/\s+/g, ' ');
function searchSpace() {
  const term = normalize(field.value);
  const today = hkToday();
  const matches = info => normalize(info).includes(term);
  const links = privateReviewOrigin ? $$('#home-review-links a, #home-paper-reading a')
    .filter(a => matches(a.innerText+' '+a.textContent+' '+(a.dataset.code || ''))) : [];
  const candidates = allEvents().filter(e => matches([e.title,e.date,e.location,e.course,e.notes].join(' ')));
  const soon = candidates.filter(e => !e.completed && e.date >= today && (!e.optional || term));
  const past = term ? candidates.filter(e => e.completed || !e.date || e.date < today).reverse() : [];
  const group = (label, rows) => rows.length ? '<h3>'+label+'</h3>'+rows.join('') : '';
  const pick = (e) => {
    const state = e.completed ? '已完成' : e.optional ? '可选' : STATES[e.state];
    return `<button type="button" data-open-event="${esc(e.id)}">
      <span>${esc(e.title)}</span><small>${esc([e.date || '待定',timeLabel(e),state].join(' · '))}</small></button>`;
  };
  choices.innerHTML = group('接下来', soon.slice(0, term ? 10 : 4).map(pick)) +
    group('复习资料与论文', links.map(a => {
      const label = a.querySelector('strong')?.textContent || a.textContent.replace('↗','').trim();
      return `<a href="${esc(a.href)}" target="_blank" rel="noopener noreferrer"><span>${esc(label)}</span><small>${esc(a.dataset.code || '论文精读')} ↗</small></a>`;
    })) + group('过往、已完成或日期待定', past.slice(0,10).map(pick)) ||
    '<p role="status">没有找到匹配的事项或资料</p>';
  choices.scrollTop = 0;
}
function openFinder() {
  if (!dataset || document.querySelector('dialog[open]')) return;
  field.value = '';
  finder.showModal();
  searchSpace();
  field.focus();
}
$('#quick-open').onclick = openFinder;
if (!/mac/i.test(navigator.platform)) $('#quick-open kbd').textContent = 'Ctrl K';
field.addEventListener('input', searchSpace);
choices.addEventListener('click', e => {
  const item = e.target.closest('[data-open-event]');
  if (item) { finder.close(); openEvent(item.dataset.openEvent); }
  if (e.target.closest('a')) finder.close();
});
finder.addEventListener('keydown', e => {
  const items = [...choices.querySelectorAll('a,button')];
  if (!items.length || e.isComposing) return;
  if (e.key === 'Enter' && e.target === field) {
    e.preventDefault();
    items[0].click();
  }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const index = items.indexOf(document.activeElement);
  if (index === 0 && e.key === 'ArrowUp') return field.focus();
  const next = e.key === 'ArrowDown' ? (index + 1) % items.length : (index < 0 ? items.length - 1 : index - 1);
  items[next].focus();
});
document.addEventListener('keydown',e=>{
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openFinder(); }
});
document.addEventListener('beforetoggle',e=>{
  if(e.target instanceof HTMLDialogElement && e.newState === 'open') {
    clearTimeout(toastTimer);
    $('#toast').classList.remove('visible');
  }
},true);
$('#mini-toggle').onclick = () => {
  const tray = $('#month-tray');
  tray.hidden = !tray.hidden;
  $('#mini-toggle').setAttribute('aria-expanded',String(!tray.hidden));
};
$('#week-review').onclick = () => quantDashboard.showReview();
let lastDay = hkToday(), lastClock = leafTime.format(new Date());
function advanceClock(){
  if (!dataset || document.hidden) return;
  const today = hkToday(), now = leafTime.format(new Date());
  updateDateLeaves();
  if (today !== lastDay) {
    if (cursor === lastDay) {
      cursor = today;
      miniMonth = today.slice(0,7);
      ribbon.selectOnRender(today);
    }
    lastDay = today;
    lastClock = now;
    render();
  } else if (now !== lastClock) {
    lastClock = now;
    const events = allEvents();
    renderTodayPanel(events, today, now);
    renderResources(events,today,now);
    renderMetrics(events,today);
    if (page === 'overview') ribbon.tick(now);
  }
}
setInterval(advanceClock, 15000);
document.addEventListener('visibilitychange',advanceClock);
try{loadData();const hash=location.hash.slice(1);setPage(hash||'overview');if(localRecoveryError)notify('本机修改暂时无法读取，原数据已保留。');}catch(err){$('#calendar-content').innerHTML=empty('日程暂时无法载入',err.message);$('#source-note-text').textContent='未能载入数据，请使用“数据与备份”重新载入或导入备份。';notify(err.message);}

function animatePage(){
  if(page==='quant'||local.settings.motion===false||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const view=document.querySelector('.page-view:not([hidden])');
  if(view){view.getAnimations().forEach(a=>a.cancel());view.animate([{opacity:.35,transform:'translateY(3px)'},{opacity:1,transform:'translateY(0)'}],{duration:180,easing:'cubic-bezier(.2,.75,.25,1)'});}
}
