import {compareExperiments, safeEvidenceURL, summarizeQuant, validateQuantRecord} from './quant-core.mjs';
import {plusDays, dayDistance, weekday} from './schedule-core.mjs';

const sections = {
  attempt: '课程',
  experiment: '科研',
  opportunity: '职业',
  finance: '财务',
  energy: '精力',
  review: '周复盘',
};
const recordNames = {...sections, focus:'今日最重要的一件事', log:'产出 / 卡点'};
const text = value => String(value ?? '').replace(/[&<>"']/g, char => (
  {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]
));
const ed = value => text(value || '未记录');
const changeLabel = (day, today) => {
  if (!day) return '未记录';
  const days = dayDistance(today, day);
  return days === 0 ? '今天' : days < 0 ? '已过 ' + -days + ' 天' : '还有 ' + days + ' 天';
};
const dateLabel = day => day ? day.slice(5).replace('-', '/') : '未记录';
const timeLabel = event => event.start ? event.start + (event.end ? '–' + event.end : '') : event.allDay ? '全天' : '时间待定';
const money = value => value == null ? '未记录' : Number(value).toLocaleString('zh-HK', {maximumFractionDigits:2});
const count = value => value == null ? '未记录' : text(value);
const duration = value => {
  if (value == null) return '未记录';
  const minutes = Math.round(value);
  return Math.floor(minutes / 60) + ' 小时 ' + minutes % 60 + ' 分钟';
};
const metric = (label, value, detail = '') => '<div class="q-metric"><span>' + text(label) + '</span><strong>' + value + '</strong>' + (detail ? '<small>' + detail + '</small>' : '') + '</div>';
const action = (label, attrs, primary = false) => '<button type="button" class="q-button' + (primary ? ' q-primary' : '') + '" ' + attrs + '>' + text(label) + '</button>';
const edit = record => action('编辑', 'data-q-edit="' + text(record.id) + '"');
const empty = label => '<p class="q-empty">' + text(label || '未记录') + '</p>';
const heading = (title, tools = '') => '<header class="q-card-head"><h2>' + text(title) + '</h2>' + tools + '</header>';
const evidence = (url, label = '证据') => {
  const safe = safeEvidenceURL(url);
  return safe ? '<a class="q-evidence" href="' + text(safe) + '" target="_blank" rel="noopener noreferrer">' + text(label) + '</a>' : '';
};
const ratio = pair => pair?.total ? '<b>' + text((100 * pair.correct / pair.total).toLocaleString('zh-HK', {maximumFractionDigits:1})) + '%</b><small>' + text(pair.correct) + ' / ' + text(pair.total) + '</small>' : '<span>未记录</span>';
const trackNames = {ra:'RA', phd:'PhD', job:'求职'};
const financeNames = {income:'收入', expense:'支出', balance:'可动用现金', repayment:'待还款'};
const energyNames = {sleep:'睡眠', exercise:'运动', deep:'深度工作'};


function outcome(record, state) {
  const linked = record.eventId && state.events.find(event => event.id === record.eventId);
  return linked ? '<button type="button" class="q-link" data-q-event="' + text(linked.id) + '">' + text(linked.title) + '</button>'
    : (record.eventId ? '<span class="q-muted">关联事项暂不可见</span>' : '');
}

function agenda(events, today, deadlines = false, emptyLabel = '未记录') {
  if (!events.length) return empty(emptyLabel);
  return '<ul class="q-agenda' + (deadlines ? ' q-agenda-deadlines' : '') + '">' + events.map(event => {
    const planned = !event.completed && event.date >= today;
    const state = event.completed ? '已完成' : planned ? (event.state === 'pending' ? '待确认' : event.state === 'suggested' ? '建议' : '计划') : '未记录完成';
    const when = deadlines ? dateLabel(event.date) + ' · ' + changeLabel(event.date, today) : timeLabel(event);
    const detail = (deadlines && event.category === 'exam'
      ? [timeLabel(event), event.location] : [event.course, deadlines ? '' : event.location]).filter(Boolean).join(' · ');
    return '<li data-type="'+text(event.category)+'"><span class="q-agenda-time">' + text(when) + '</span><button class="q-link" type="button" data-q-event="' + text(event.id) + '">' + text(event.title) +
      (detail ? '<small class="q-agenda-detail">' + text(detail) + '</small>' : '') +
    '</button><small class="q-state' + (event.completed ? ' q-done' : event.state === 'pending' && planned ? ' q-pending' : '') + '">' + text(state) + '</small></li>';
  }).join('') + '</ul>';
}

function recordList(records, renderer, missing = '未记录') {
  return records.length ? '<ul class="q-list">' + records.map(r => '<li>' + renderer(r) + '</li>').join('') + '</ul>' : empty(missing);
}

function recordTitle(record, title, details = '') {
  return '<div class="q-record-title"><div><strong>' + ed(title) + '</strong>' + (details ? '<small>' + details + '</small>' : '') + '</div>' + edit(record) + '</div>';
}

const weeks = ['日','一','二','三','四','五','六'];

// The strip is a view of the same expanded events as the calendar.
function boardDays(state, summary, offset, icon) {
  const today = summary.today;
  const start = plusDays(today, Math.floor(offset / 7) * 7);
  const picked = plusDays(today, offset);
  const events = state.events.filter(e => !e.optional && !e.deleted && e.date && e.date >= start && e.date <= plusDays(start, 6));
  const days = Array.from({length:7}, (_,i) => {
    const date = plusDays(start,i);
    const count = events.filter(e => e.date === date && !e.completed).length;
    const label = (date === today ? '今天' : '周'+weeks[weekday(date)]);
    return `<button data-board-day="${date}" aria-label="${date} ${label}，${count} 项待办" aria-pressed="${date===picked}" ${date===today?'aria-current="date"':''}>
      <span>${label}</span><strong>${Number(date.slice(8))}</strong><i class="${count ? 'marked' : ''}"></i></button>`;
  }).join('');
  const selected = events.filter(e => e.date === picked).sort((a,b) => (a.start||'99:99').localeCompare(b.start||'99:99'));
  const dayTitle = offset === 0 ? '今日日程' : Number(picked.slice(5,7))+' 月 '+Number(picked.slice(8))+' 日';
  return `<div class="schedule-sheet">
    <header class="board-head">
      <div><span class="sheet-label">${picked.replaceAll('-',' / ')}</span><h1>${dayTitle}</h1></div>
      <div class="day-paging">
        <button aria-label="前七天" data-move-week="-7" ${offset < -168 ? 'disabled':''}>${icon('chevron-left')}</button>
        <button data-board-day="${today}">今天</button>
        <button aria-label="后七天" data-move-week="7" ${offset >= 385 ? 'disabled':''}>${icon('chevron-right')}</button>
      </div>
    </header>
    <div class="day-picker" role="group" aria-label="选择日期">${days}</div>
    <section class="q-today-agenda">
      ${heading('当天安排', action('＋ 添加事项', 'data-add-day="'+picked+'"'))}
      ${agenda(selected, today, false, offset === 0 ? '今天暂无已记录的日程' : '这一天暂无已记录的日程')}
    </section>
    <section class="q-today-deadlines">
      ${heading('未来 7 天关键截止',action('查看全部','data-goto="deadlines"'))}
      ${agenda(summary.deadlines, today, true, '未来 7 天暂无已记录的截止事项')}
    </section>
  </div>`;
}

function renderProgress(events, progress) {
  const items = events.filter(e => !e.optional);
  const n = items.length, finished = items.filter(e => e.completed).length;
  const waiting = items.filter(e=>!e.completed && e.state === 'pending').length;
  progress.innerHTML = `<div class="progress-title">今日进度<span>${finished} / ${n}</span></div>
    <div class="ticks" aria-hidden="true" style="--portion:${n?finished/n*100:0}%;--parts:${Math.max(1,Math.min(n,18))}"></div>
    <div class="progress-states"><span>完成 ${finished}</span><span>计划 ${n-finished-waiting}</span><span>待确认 ${waiting}</span></div>`;
}

function inspector(icon) {
  return `<aside class="q-inspector" aria-label="今日记录">
    <section class="q-focus"></section>
    <section class="next-panel"><div class="inspector-line"><h2>接下来</h2><button data-goto="overview">日程总览 ${icon('chevron-right')}</button></div><div id="day-next"></div></section>
    <section class="q-today-logs">
      <div class="inspector-line"><h2>随手记</h2><span id="log-count"></span></div>
      <form id="day-notes">
        <div class="log-kind" role="group" aria-label="记录类型"><button type="button" data-kind="output" aria-pressed="true">产出</button><button type="button" data-kind="blocker" aria-pressed="false">卡点</button></div>
        <div class="note-compose">
          <textarea name="output" rows="3" maxlength="1200" aria-label="产出" placeholder="今天完成了什么？"></textarea>
          <textarea hidden name="blocker" rows="3" maxlength="1200" aria-label="卡点" placeholder="今天遇到了什么问题？"></textarea>
          <div class="note-foot"><span>⌘ / Ctrl + Enter</span><button type="submit" disabled>保存记录</button></div>
        </div>
        <p role="alert" hidden></p>
      </form>
      <div class="q-log-entries"></div>
    </section>
    <div class="inspector-foot"><span>${icon('lock')}本机加密</span><button type="button" id="week-review">周复盘 ${icon('arrow-right')}</button></div>
  </aside>`;
}

function renderInspector(rail,summary,state) {
  const {focus, logs} = summary;
  rail.querySelector('.q-focus').innerHTML =
    '<div class="inspector-line"><span class="sheet-label">01 / FOCUS</span>' +
    (focus ? edit(focus) : action('设定重点','data-q-new="focus"')) + '</div><h2>今日重点</h2>' +
    '<p class="q-focus-value">' + (focus ? text(focus.title) : '未记录') + '</p>' +
    (focus ? outcome(focus,state) : '');
  rail.querySelector('#log-count').textContent = logs.length+' 条记录';
  rail.querySelector('.q-log-entries').innerHTML = logs.map(r =>
    '<article>'+recordTitle(r, r.output || r.blocker) +
    (r.blocker && r.output ? '<p class="q-secondary-text">卡点 · '+text(r.blocker)+'</p>' : '') +
    '<div class="q-meta">' + (!r.output?'卡点':'') + outcome(r,state) + evidence(r.evidence) + '</div></article>').join('');
}

// Keep both drafts in the form while the calendar re-renders, including on cross-tab edits.
function mountNotes(form, onSave, getState, notify) {
  const fields = [...form.querySelectorAll('textarea')];
  const submit = form.querySelector('[type=submit]');
  const error = form.querySelector('[role=alert]');
  const isEmpty = () => !fields.some(field => field.value.trim());
  function update() {
    submit.disabled = isEmpty();
    for (const b of form.querySelectorAll('[data-kind]')) b.classList.toggle('has-text',!!form.elements[b.dataset.kind].value.trim());
  }
  form.addEventListener('click', event=>{
    const target = event.target.closest('[data-kind]');
    if (!target) return;
    for (const b of form.querySelectorAll('[data-kind]')) b.setAttribute('aria-pressed', String(target === b));
    for (const field of fields) field.hidden = field.name !== target.dataset.kind;
    form.elements[target.dataset.kind].focus();
  });
  form.addEventListener('input',update);
  form.addEventListener('keydown',e=>{
    if (e.isComposing || !(e.metaKey||e.ctrlKey) || e.key!=='Enter') return;
    e.preventDefault();
    if (!submit.disabled) form.requestSubmit();
  });
  form.addEventListener('submit', async event=>{
    event.preventDefault();
    if (submit.disabled || isEmpty()) return;
    const record = {id:'quant-'+Date.now()+'-'+crypto.randomUUID(),type:'log',date:getState().today,
      output:form.elements.output.value.trim(),blocker:form.elements.blocker.value.trim()};
    submit.disabled=true;
    fields.forEach(field=>field.readOnly=true);
    error.hidden=true;
    try {
      if (!validateQuantRecord(record)) throw Error('请检查输入的内容。');
      await onSave(record, null);
      form.reset();
      notify('记录已加密保存');
    } catch (failure) {
      error.textContent=failure?.message || '保存失败，输入已保留。';
      error.hidden=false;
    } finally {
      fields.forEach(field=>field.readOnly=false);
      update();
    }
  });
}

function renderAttempts(summary, state) {
  const records = Object.values(state.records).filter(r => r.type === 'attempt').sort((a,b) => b.date.localeCompare(a.date));
  const schedules = summary.exams;
  const knownCourses = state.courses.concat(schedules.filter(e => e.course && !state.courses.some(c => c.code === e.course)).map(e => ({code:e.course,title:e.course})));
  const uniqueCourses = [...new Map(knownCourses.map(c => [c.code,c])).values()];
  const firstCourse = uniqueCourses[0]?.code || '';
  return '<article class="q-card">' + heading('课程', '<div class="q-actions">' +
    action('记录闭卷首答', 'data-q-new="attempt" data-q-kind="first"') +
    action('记录复测', 'data-q-new="attempt" data-q-kind="retest"', true) + '</div>') +
    '<div class="q-stats q-two">' + metric('闭卷首答正确率', ratio(summary.attempts.first)) +
    metric('错题复测正确率', ratio(summary.attempts.retest)) + '</div><div class="q-section-head"><h3>考试倒计时</h3>' +
    action('安排复测', 'data-q-schedule="' + text(firstCourse) + '"') + '</div>' +
    agenda(schedules, summary.today, true, '暂无已记录的后续考试') +
    (uniqueCourses.length ? '<div class="q-retest-links">' + uniqueCourses.map(c =>
      action(c.code + ' 复测', 'data-q-schedule="' + text(c.code) + '" aria-label="安排复测 ' + text(c.code) + '"')).join('') + '</div>' : '') +
    '<div class="q-section-head"><h3>练习记录</h3></div>' +
    recordList(records, r => recordTitle(r, r.course + ' · ' + (r.attemptKind === 'first' ? '闭卷首答' : '错题复测'), text(dateLabel(r.date)) + ' · ' + text(r.correct) + ' / ' + text(r.total)) +
      '<div class="q-meta">' + outcome(r, state) + evidence(r.evidence) + '</div>') + '</article>';
}

function renderExperiments(summary, state) {
  const items = summary.experiments;
  return '<article class="q-card">' + heading('科研', action('记录实验', 'data-q-new="experiment"', true)) +
    (items.length ? recordList(items, (r) => {
      const index = items.indexOf(r);
      const baseline = items.slice(index + 1).find(item => item.question === r.question);
      const comparison = baseline ? compareExperiments(r, baseline) : null;
      return recordTitle(r, r.question, text(dateLabel(r.date)) + ' · ' + text(r.version)) +
        '<div class="q-tags"><span>样本 ' + count(r.samples) + '</span><span>预算 ' + count(r.budget) + ' ' + text(r.budgetUnit) + '</span>' +
        (r.sampleSet ? '<span>' + text(r.sampleSet) + '</span>' : '') + '</div>' +
        '<div class="q-stats q-three">' + metric('严格抓取率', ratio({correct:r.graspCorrect,total:r.graspTotal})) +
        metric('指定区域接触保持率', ratio({correct:r.contactCorrect,total:r.contactTotal}), r.region ? text(r.region) : '') +
        metric('仿真步数', count(r.steps)) + '</div>' +
        (comparison && !comparison.comparable ? '<p class="q-warning">不可直接比较 · ' + text(comparison.reasons?.join('、') || '样本或预算不一致') + '</p>' : '') +
        (comparison && comparison.comparable && !comparison.contactComparable ? '<p class="q-warning">接触指标不可直接比较 · ' + text(comparison.contactReason || '指定区域不同') + '</p>' : '') +
        '<p class="q-secondary-text">结论 · ' + ed(r.conclusion) + '</p><div class="q-meta">' + outcome(r, state) + evidence(r.evidence) + '</div>';
    }) : '<div class="q-stats q-three">' + metric('严格抓取率', '未记录') +
      metric('指定区域接触保持率', '未记录') + metric('仿真步数', '未记录') + '</div>') + '</article>';
}

function renderCareer(summary, state) {
  return '<article class="q-card">' + heading('职业', action('记录机会', 'data-q-new="opportunity"', true)) +
    '<div class="q-module-grid">' + Object.entries(trackNames).map(([track, label]) => '<section><h3>' + label + '</h3>' +
      recordList(summary.opportunities.filter(r => r.track === track), r =>
        recordTitle(r, r.title, ed(r.stage)) + '<p class="q-secondary-text">匹配理由 · ' + ed(r.match) +
        '<br>下一步 · ' + ed(r.next) + '<br>跟进 · ' + ed(r.scheduledDate || r.followUp) + '</p>' +
        '<div class="q-meta">' + outcome(r, state) + evidence(r.evidence) + '</div>') + '</section>').join('') + '</div></article>';
}

function runwayBasis(totals) {
  if (totals.runwayBasis === 'explicit') return '按自填月支出估算';
  if (totals.runwayBasis === 'previous-month') return '按上月已记录支出估算';
  return '需要可动用现金及月支出';
}

function renderFinance(summary, state) {
  const records = Object.values(state.records).filter(r => r.type === 'finance').sort((a,b) => b.date.localeCompare(a.date));
  return '<article class="q-card">' + heading('财务', action('记录财务', 'data-q-new="finance"', true)) +
    '<div class="q-currency-grid">' + Object.entries(summary.finance).map(([currency, totals]) =>
      '<section class="q-currency"><h3>' + text(currency) + '</h3><div class="q-stats q-two">' +
      metric('本月净现金流', money(totals.net)) + metric('可动用现金', money(totals.cash)) +
      metric('现金可覆盖月数', totals.runway == null ? '未记录' : money(totals.runway) + ' 个月', runwayBasis(totals)) +
      metric('待还金额', money(totals.due)) + '</div>' +
      '<div class="q-section-head"><h4>还款日期</h4></div>' +
      recordList(totals.repayments, r => recordTitle(r, (r.title || '待还款') + ' · ' + currency + ' ' + money(r.amount), ed(r.scheduledDate || r.date)) +
        '<div class="q-meta">' + outcome(r, state) + evidence(r.evidence) + '</div>') + '</section>').join('') + '</div>' +
    '<div class="q-section-head"><h3>财务记录</h3></div>' +
    recordList(records, r => recordTitle(r, (r.title || financeNames[r.kind]) + ' · ' + r.currency + ' ' + money(r.amount), text(r.date) + ' · ' + text(r.paid ? '已偿还' : financeNames[r.kind])) + '<div class="q-meta">' +
      outcome(r, state) + evidence(r.evidence) + '</div>') + '</article>';
}

function renderEnergy(summary, state) {
  const energy = summary.energy;
  const records = Object.values(state.records).filter(r => r.type === 'energy').sort((a,b) => b.date.localeCompare(a.date));
  return '<article class="q-card">' + heading('精力', action('记录精力', 'data-q-new="energy"', true)) +
    '<div class="q-stats q-three">' + metric('最近 7 天平均睡眠', duration(energy.sleepAverageMinutes), energy.sleepDays ? '已记录 ' + text(energy.sleepDays) + ' 天' : '') +
    metric('最近 7 天运动次数', count(energy.exerciseCount)) + metric('已完成深度工作时段', count(energy.deepSessions?.length)) + '</div>' +
    recordList(records, r => recordTitle(r, energyNames[r.kind], text(r.date) + (r.start && r.end ? ' · ' + text(r.start) + '–' + text(r.end) : r.minutes != null ? ' · ' + duration(r.minutes) : '')) +
      '<div class="q-meta">' + outcome(r, state) + evidence(r.evidence) + '</div>') + '</article>';
}

function renderReview(summary) {
  const w = summary.weekly;
  const review = summary.review;
  return '<article class="q-card">' + heading('周复盘', action(review ? '编辑下周三条' : '填写下周三条', review ? 'data-q-edit="' + text(review.id) + '"' : 'data-q-new="review"', true)) +
    '<p class="q-muted">' + text(summary.weekStart) + ' 至 ' + text(summary.weekEnd) + ' · 香港时间</p>' +
    '<div class="q-stats q-three">' + metric('本周未完成计划', count(w.scheduled?.length || null)) + metric('实际完成事项', count(w.completed?.length || null)) +
    metric('产出 / 卡点记录', count(w.logs?.length || null)) + metric('练习记录', count(w.attempts?.length || null)) +
    metric('实验记录', count(w.experiments?.length || null)) + metric('机会进展记录', count(w.opportunities?.length || null)) +
    metric('本周闭卷首答正确率', ratio(w.attemptStats?.first)) + metric('本周错题复测正确率', ratio(w.attemptStats?.retest)) +
    metric('HKD 周净额', money(w.finance?.HKD?.net)) + metric('RMB 周净额', money(w.finance?.RMB?.net)) +
    metric('本周平均睡眠', duration(w.energy?.sleepAverageMinutes)) + metric('本周运动次数', count(w.energy?.exerciseCount)) +
    metric('已完成深度工作时段', count(w.energy?.deepSessions?.length)) + '</div>' +
    '<div class="q-section-head"><h3>本周证据</h3></div><div class="q-meta">' +
    (w.evidence?.map(link => evidence(link.url, link.label || '证据')).filter(Boolean).join('') || '<span class="q-muted">未记录</span>') + '</div>' +
    '<dl class="q-review">' +
    [['increase','下周加码'],['maintain','维持'],['pause','暂停']].map(([key,label]) =>
      '<div><dt>' + label + '</dt><dd>' + ed(review?.[key]) + '</dd></div>').join('') + '</dl></article>';
}

const field = (key,label,format = 'text',options = {}) => ({key,label,format,...options});
const number = (key,label,options = {}) => field(key,label,'number',options);
const note = (key,label,options = {}) => field(key,label,'textarea',options);
const link = field('eventId','关联已有日程','event');
const proof = field('evidence','证据链接','url');
const date = field('date','日期','date',{required:true});
const required = {required:true};
const schemas = {
  focus:[field('title','今天最重要的一件事','text',{...required,maxLength:160}), link],
  log:[note('output','产出'), note('blocker','卡点'), link, proof],
  attempt:[date, field('course','课程','course',required),
    field('attemptKind','练习类型','select',{options:{first:'闭卷首答',retest:'错题复测'},required:true}),
    number('correct','答对题数',{required:true,integer:true,min:0}), number('total','总题数',{required:true,integer:true,min:1}), link, proof],
  experiment:[
    date, field('question','研究问题','text',{...required,maxLength:300}), field('version','实验版本','text',{...required,maxLength:120}),
    number('samples','样本数',{required:true,integer:true,min:0}), field('sampleSet','样本集 / 协议标识'),
    number('budget','预算',{required:true,min:0}), field('budgetUnit','预算单位','text',{...required,maxLength:60}),
    number('graspCorrect','严格抓取成功数',{integer:true,min:0}), number('graspTotal','严格抓取样本总数',{integer:true,min:1}),
    field('region','指定接触区域','text',{maxLength:140}), number('contactCorrect','区域接触保持成功数',{integer:true,min:0}),
    number('contactTotal','区域接触样本总数',{integer:true,min:1}), number('steps','仿真步数',{integer:true,min:0}),
    note('conclusion','结论',{maxLength:1800}), link, proof,
  ],
  opportunity:[date, field('track','机会类别','select',{options:trackNames,required:true}),
    field('title','机会名称','text',{...required,maxLength:160}), note('match','匹配理由',required), field('stage','当前阶段','text',{...required,maxLength:80}),
    note('next','下一步',required), field('followUp','跟进日期','date'), link, proof],
  finance:[field('kind','记录类别','select',{options:financeNames,required:true}), date,
    field('currency','币种','select',{options:{HKD:'HKD',RMB:'RMB'},required:true}), number('amount','金额',{required:true,min:0}),
    field('title','名称','text',{maxLength:160}), number('monthlyExpense','月支出估计（可选）',{when:['balance'],min:0.01}),
    field('paid','已偿还','checkbox',{when:['repayment']}), link, proof],
  energy:[field('kind','记录类别','select',{options:energyNames,required:true}), date,
    number('minutes','睡眠时长（分钟）',{integer:true,min:0,max:1440,when:['sleep'],required:true}),
    field('start','开始时间','time',{when:['deep'],required:true}), field('end','结束时间','time',{when:['deep'],required:true}), link, proof],
  review:[note('increase','下周加码'), note('maintain','维持'), note('pause','暂停')],
};

function optionsFor(field, state, draft) {
  if (field.format === 'event') {
    const events = state.events.filter(e => e.date && !e.deleted).slice().sort((a,b) => Math.abs(dayDistance(state.today, a.date)) - Math.abs(dayDistance(state.today,b.date)));
    const existing = events.find(e => e.id === draft.eventId);
    const options = [['','不关联'], ...events.map(e => [e.id, e.date + ' · ' + e.title])];
    if (draft.eventId && !existing) options.push([draft.eventId, '当前关联事项（暂不可见）']);
    return options;
  }
  if (field.format === 'course') {
    const options = [['', '选择课程'], ...state.courses.map(c => [c.code,c.code + ' · ' + c.title])];
    if (draft.course && !state.courses.some(c => c.code === draft.course)) options.push([draft.course,draft.course]);
    return options;
  }
  return Object.entries(field.options);
}

function renderField(f, state, draft) {
  const id = 'quant-' + f.key;
  const value = draft[f.key] ?? '';
  const req = f.required ? ' required' : '';
  const attribute = 'id="' + id + '" name="' + f.key + '"' + req;
  let control;
  if (['select','course','event'].includes(f.format)) {
    control = '<select ' + attribute + '>' + optionsFor(f, state, draft).map(([key,label]) =>
      '<option value="' + text(key) + '"' + (key === String(value) ? ' selected' : '') + '>' + text(label) + '</option>').join('') + '</select>';
  } else if (f.format === 'textarea') {
    control = '<textarea ' + attribute + ' rows="2" maxlength="' + (f.maxLength || 1200) + '">' + text(value) + '</textarea>';
  } else if (f.format === 'checkbox') {
    control = '<input type="checkbox" ' + attribute + (value === true ? ' checked' : '') + '>';
  } else {
    const limits = f.format === 'number'
      ? ' min="' + (f.min ?? 0) + '" step="' + (f.integer ? 1 : '0.01') + '"' + (f.max ? ' max="' + f.max + '"' : '')
      : f.format === 'text' ? ' maxlength="' + (f.maxLength || 200) + '"' : f.format === 'url' ? ' maxlength="1000"' : '';
    control = '<input type="' + f.format + '" ' + attribute + ' value="' + text(value) + '"' + limits + '>';
  }
  return '<label class="q-field' + (f.format === 'checkbox' ? ' q-checkbox' : '') + (f.format === 'textarea' || ['evidence','eventId'].includes(f.key) ? ' q-field-wide' : '') + '" for="' + id + '"' +
    (f.when ? ' data-q-when="' + f.when.join(',') + '"' : '') + '>' +
    '<span' + (f.key === 'date' ? ' data-q-date-label' : '') + '>' + text(f.label) + '</span>' + control + '</label>';
}

function setFormFields(form, type, today) {
  const kind = form.elements.kind?.value;
  for (const label of form.querySelectorAll('[data-q-when]')) {
    const show = label.dataset.qWhen.split(',').includes(kind);
    label.hidden = !show;
    label.querySelector('input,select,textarea').disabled = !show;
  }
  const dateControl = form.elements.date;
  if (dateControl) {
    const actual = ['attempt','experiment','energy'].includes(type) || (type === 'finance' && kind !== 'repayment');
    if (actual) dateControl.max = today;
    else dateControl.removeAttribute('max');
  }
  const dateLabel = form.querySelector('[data-q-date-label]');
  if (dateLabel && type === 'finance') dateLabel.textContent = kind === 'repayment' ? '还款日期' : '日期';
  const amountLabel = form.elements.amount?.closest('label')?.querySelector('span');
  if (amountLabel) amountLabel.textContent = kind === 'balance' ? '可动用现金金额（不含信用额度）' : '金额';
}

function readRecord(form, draft) {
  const record = {id:draft.id,type:draft.type,date:draft.date};
  for (const field of schemas[draft.type]) {
    const input = form.elements[field.key];
    if (!input || input.disabled) continue;
    if (field.format === 'checkbox') {
      record[field.key] = input.checked;
      continue;
    }
    const value = input.value.trim();
    if (!value) continue;
    record[field.key] = field.format === 'number' ? Number(value) : value;
  }
  return record;
}

export function mountQuantDashboard(root, {getState,onSave,onOpenEvent,onScheduleRetest,icon,notify,progress}) {
  let activeSection = 'attempt';
  let offset = 0;
  let draft = null;
  let previous = null;
  root.innerHTML = '<div id="quant-dashboard-content"></div><dialog id="quant-dialog" class="q-dialog" aria-labelledby="quant-dialog-title">' +
    '<form id="quant-form"><header class="q-card-head"><h2 id="quant-dialog-title"></h2><button type="button" class="q-icon" data-q-close aria-label="关闭">×</button></header>' +
    '<div id="quant-fields" class="q-fields"></div><p id="quant-error" class="q-error" role="alert"></p>' +
    '<footer class="q-dialog-actions"><button type="button" class="q-button" data-q-close>取消</button><button id="quant-save" type="submit" class="q-button q-primary">保存记录</button></footer></form></dialog>' +
    '<p id="quant-status" class="q-live" role="status" aria-live="polite"></p>';
  root.insertAdjacentHTML('beforeend',inspector(icon));
  const rail = root.querySelector('.q-inspector');
  mountNotes(rail.querySelector('#day-notes'), onSave, getState, notify);
  const content = root.querySelector('#quant-dashboard-content');
  const dialog = root.querySelector('#quant-dialog');
  const form = root.querySelector('#quant-form');
  const save = root.querySelector('#quant-save');
  const error = root.querySelector('#quant-error');
  const say = root.querySelector('#quant-status');
  const renderers = {attempt:renderAttempts,experiment:renderExperiments,opportunity:renderCareer,finance:renderFinance,energy:renderEnergy,review:renderReview};
  function render() {
    const state = getState();
    const summary = summarizeQuant(state.records, state.events, state.today);
    renderProgress(summary.todayEvents,progress);
    renderInspector(rail,summary,state);
    content.innerHTML = boardDays(state, summary, offset, icon) +
      '<nav class="q-nav" aria-label="看板模块"><button type="button" data-board-top title="回到日程" aria-label="回到日程">'+icon('calendar')+'</button>' + Object.entries(sections).map(([type,label]) =>
        action(label, 'data-q-tab="' + type + '" aria-controls="quant-module" aria-pressed="' + String(activeSection === type) + '"')).join('') +
      '</nav><section id="quant-module" class="q-module" aria-label="' + text(sections[activeSection]) + '">' +
      renderers[activeSection](summary, state) + '</section>';
  }
  function openRecord(type, {id,kind} = {}) {
    const state = getState();
    const summary = summarizeQuant(state.records, state.events, state.today);
    const stableId = type === 'focus' ? 'focus-' + state.today : type === 'review' ? 'review-' + summary.weekStart : null;
    previous = state.records[id || stableId] || null;
    draft = previous ? structuredClone(previous) : {
      id:stableId || 'quant-' + Date.now() + '-' + crypto.randomUUID(),
      type,
      date:type === 'review' ? summary.weekStart : state.today,
      ...(type === 'attempt' ? {attemptKind:kind || 'first'} : {}),
      ...(type === 'opportunity' ? {track:'ra'} : {}),
      ...(type === 'finance' ? {kind:'income',currency:'HKD'} : {}),
      ...(type === 'energy' ? {kind:'sleep'} : {}),
    };
    say.textContent = '';
    error.textContent = '';
    root.querySelector('#quant-dialog-title').textContent = (previous ? '编辑' : '记录') + recordNames[type];
    root.querySelector('#quant-fields').innerHTML = schemas[type].map(f => renderField(f,state,draft)).join('');
    setFormFields(form,type,state.today);
    dialog.showModal();
    form.querySelector('input:not([disabled]),textarea,select')?.focus();
  }
  root.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button || !root.contains(button)) return;
    const {qTab,qNew,qEdit,qEvent,qSchedule} = button.dataset;
    if (button.dataset.boardDay || button.dataset.moveWeek) {
      const state = getState();
      offset = button.dataset.boardDay ? dayDistance(state.today, button.dataset.boardDay) : offset + Number(button.dataset.moveWeek);
      const target = button.dataset.moveWeek ? '[data-move-week="'+button.dataset.moveWeek+'"]' : '.day-picker [aria-pressed="true"]';
      const summary = summarizeQuant(state.records, state.events, state.today);
      content.querySelector('.schedule-sheet').outerHTML = boardDays(state,summary,offset,icon);
      content.querySelector(target)?.focus({preventScroll:true});
    } else if (button.hasAttribute('data-board-top')) {
      content.querySelector('.schedule-sheet').scrollIntoView({block:'start'});
    } else if (qTab) {
      activeSection = qTab;
      render();
      content.querySelector('[data-q-tab="' + qTab + '"]')?.focus({preventScroll:true});
      content.querySelector('#quant-module').scrollIntoView({block:'start'});
    } else if (Object.hasOwn(button.dataset,'qWeek')) {
      activeSection = 'review';
      render();
      content.querySelector('[data-q-tab="review"]')?.focus();
    } else if (qNew) {
      openRecord(qNew, {kind:button.dataset.qKind});
    } else if (qEdit) {
      const found = getState().records[qEdit];
      if (found) openRecord(found.type, {id:qEdit});
    } else if (qEvent) {
      onOpenEvent(qEvent);
    } else if (qSchedule != null) {
      onScheduleRetest({course:qSchedule,title:(qSchedule ? qSchedule + ' ' : '') + '错题复测',date:plusDays(getState().today,1)});
    } else if (Object.hasOwn(button.dataset,'qClose') && !save.disabled) {
      dialog.close();
    }
  });
  dialog.addEventListener('cancel', e => {
    if (save.disabled || error.textContent) e.preventDefault();
  });
  form.addEventListener('change', () => {
    if (draft) setFormFields(form,draft.type,getState().today);
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (save.disabled || !draft) return;
    const record = readRecord(form,draft);
    if (!validateQuantRecord(record)) {
      error.textContent = record.type === 'log' ? '至少填写一项产出或卡点。'
        : record.type === 'energy' && record.kind === 'deep' ? '请确认结束时间晚于开始时间，证据链接有效。'
        : record.type === 'experiment' ? '抓取和接触指标须同时填写成功数和总数。成功数不能大于总数。'
        : '请检查必填项和数值。正确数不能大于总数，证据链接须用 HTTP 或 HTTPS。';
      return;
    }
    error.textContent = '';
    save.disabled = true;
    try {
      await onSave(record,previous);
      dialog.close();
      render();
      say.textContent = '看板记录已加密保存。';
    } catch (failure) {
      error.textContent = failure?.message || '记录未保存，输入已保留，请重试。';
    } finally {
      save.disabled = false;
    }
  });
  return {
    render,
    openQuickRecord:() => openRecord('log'),
    showReview() {
      activeSection = 'review';
      render();
      content.querySelector('[data-q-tab="review"]').focus({preventScroll:true});
      content.querySelector('#quant-module').scrollIntoView({block:'start'});
    }
  };
}
