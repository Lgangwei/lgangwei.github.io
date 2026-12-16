import {plusDays, weekday} from './schedule-core.mjs?v=20261103-personal-center';
import {createOrbit} from './ribbon-orbit.mjs?v=1';

const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const make = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
};
const clock = minute => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
function minutes(time) {
  const parsed = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time || '');
  return parsed ? +parsed[1] * 60 + +parsed[2] : null;
}

export function mountScheduleRibbon(root, {timeLabel, dateLabel, states, jumpToToday}) {
  const el = id => root.querySelector('#ribbon-' + id);
  const slider = el('slider');
  const scene = el('scene');
  const band = el('scrub');
  const orbit = createOrbit(el('canvas'));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const dates = [];
  const days = [];
  const rows = new Map();
  const markers = new Map();
  let events = [], dayEvents = [], timed = [], selected = null;
  let start, today, date, preferredDate, currentMinutes;
  let min = 480, max = 1320, motion = true, pointer = null;
  let detailMotion, dayMotion;

  const timeInDay = event => event.timePending || event.allDay ? null : minutes(event.start);
  const animate = (node, shift) => !motion || reduced.matches ? null : node.animate([
    {opacity: .35, transform: `translateY(${shift}px)`}, {opacity: 1, transform: 'translateY(0)'},
  ], {duration: 300, easing: 'cubic-bezier(.22,1,.36,1)'});
  const progress = value => (value - min) / (max - min);

  function displayEvent(event) {
    const previousId = selected?.id;
    selected = event;
    for (const [id, row] of rows) row.setAttribute('aria-pressed', String(id === event?.id));
    for (const [id, marker] of markers) marker.classList.toggle('is-selected', id === event?.id);
    el('event').textContent = event?.title || '暂无安排';
    el('event').hidden = !event;
    el('detail').hidden = !event;
    el('empty').hidden = Boolean(event);
    const details = el('edit');
    const done = el('done');
    if (!event) {
      delete details.dataset.event;
      delete done.dataset.complete;
      return;
    }
    const state = event.state === 'confirmed' ? '' : states[event.state];
    el('meta').textContent = [timeLabel(event), event.location, state].filter(Boolean).join(' · ');
    el('title').textContent = event.title;
    el('note').textContent = event.notes || '';
    el('note').hidden = !event.notes;
    details.dataset.event = event.id;
    done.dataset.complete = event.id;
    if (event.id !== previousId) {
      detailMotion?.cancel();
      detailMotion = animate(el('detail-copy'), 7);
    }
  }

  function moveTo(value, event) {
    const next = value === null ? null : clamp(Math.round(value), min, max);
    slider.value = next ?? min;
    const display = next === null ? '—' : clock(next);
    el('time').textContent = display;
    if (next === null) el('time').removeAttribute('datetime');
    else el('time').dateTime = display;
    slider.setAttribute('aria-valuetext', next === null ? '未选定时间' : `${display} 香港时间`);
    const fraction = next === null ? 0 : progress(next);
    el('controls').style.setProperty('--time-progress', `${fraction * 100}%`);
    orbit.setTime(fraction, weekday(date));
    if (event?.id !== selected?.id || event !== selected) displayEvent(event);
  }

  function scrubTo(value) {
    if (!timed.length) return;
    const minute = clamp(Math.round(value), min, max);
    const closest = timed.reduce((best, item) => Math.abs(item.minute - minute) < Math.abs(best.minute - minute) ? item : best);
    moveTo(minute, closest.event);
  }

  function defaultEvent() {
    if (date !== today) return timed[0]?.event || dayEvents[0];
    const next = timed.find(item => item.minute >= currentMinutes || (minutes(item.event.end) ?? -1) > currentMinutes);
    return next?.event || timed.at(-1)?.event || dayEvents[0];
  }

  function renderDay(preserve = false) {
    const previous = preserve ? selected : null;
    const previousPosition = Number(slider.value);
    dayEvents = events.filter(event => event.date === date);
    timed = dayEvents.map(event => ({event, minute: timeInDay(event)})).filter(item => item.minute !== null);
    min = Math.min(480, ...timed.map(item => Math.floor(item.minute / 60) * 60));
    max = Math.min(1439, Math.max(1320, ...timed.map(item => Math.ceil(item.minute / 60) * 60)));
    if (!dayEvents.length && date === today) { min = 0; max = 1439; }
    el('scene').querySelector('.ribbon-caption').textContent = dayEvents.length ? '浏览时间 · 香港' : date === today ? '香港时间' : '暂无定时安排';
    el('scene').dataset.idle = String(!timed.length);
    slider.min = min;
    slider.max = max;
    slider.disabled = !timed.length;
    el('track-hint').textContent = timed.length ? '拖动查看事项' : '暂无定时事项';
    el('scale').replaceChildren(...[0,1,2,3,4].map(index => make('span', clock(Math.round(min + (max - min) * index / 4)))));
    el('agenda-title').textContent = date === today ? '今天的安排' : `${dateLabel(date)}的安排`;
    const deadlineCount = dayEvents.filter(event => event.isDeadline).length;
    el('count').textContent = `${dayEvents.length} 项${deadlineCount ? ` · ${deadlineCount} 项截止` : ''}`;
    el('add').dataset.addDay = date;

    const ticks = el('ticks');
    ticks.replaceChildren();
    markers.clear();
    for (const {event, minute} of timed) {
      const tick = make('span', '', 'ribbon-tick');
      tick.style.left = `${progress(minute) * 100}%`;
      tick.dataset.deadline = String(Boolean(event.isDeadline));
      markers.set(event.id, tick);
      ticks.append(tick);
    }
    const list = el('list');
    const focusedId = document.activeElement?.dataset.ribbonEvent;
    list.replaceChildren();
    rows.clear();
    for (const [index, event] of dayEvents.entries()) {
      const row = make('button', '', 'ribbon-row');
      row.type = 'button';
      row.dataset.ribbonEvent = event.id;
      row.style.setProperty('--row-index', index);
      const main = make('span', '', 'ribbon-row-main');
      main.append(make('strong', event.title));
      if (event.location) main.append(make('small', event.location, 'ribbon-row-location'));
      const status = make('span', event.state !== 'confirmed' ? states[event.state] : event.isDeadline ? '截止' : '', 'ribbon-row-status');
      status.dataset.deadline = String(Boolean(event.isDeadline));
      row.append(make('span', timeLabel(event), 'ribbon-row-time'), main, status);
      row.addEventListener('click', () => moveTo(timeInDay(event), event));
      rows.set(event.id, row);
      list.append(row);
    }

    const retained = previous && dayEvents.find(event => event.id === previous.id);
    const event = retained || defaultEvent();
    const minute = event ? timeInDay(event) : date === today ? currentMinutes : null;
    const retainedPosition = retained && minute !== null && timeInDay(previous) === minute;
    selected = null;
    moveTo(retainedPosition ? previousPosition : minute, event);
    if (focusedId) rows.get(focusedId)?.focus({preventScroll: true});
    const activeIndex = dates.indexOf(date);
    el('week').style.setProperty('--active-day', activeIndex);
    for (const [index, button] of days.entries()) {
      button.tabIndex = index === activeIndex ? 0 : -1;
      button.setAttribute('aria-pressed', String(index === activeIndex));
    }
    el('date').textContent = date === today ? '今天' : `星期${weekdays[weekday(date)]}`;
    el('day-label').textContent = `${dateLabel(date)} · ${date === today ? `星期${weekdays[weekday(date)]}` : date.slice(0, 4) + '年'}`;
    el('today').disabled = date === today;
    if (!preserve) {
      dayMotion?.cancel();
      dayMotion = animate(el('date'), 9);
    }
  }

  function changeDay(index) {
    const next = dates[clamp(index, 0, dates.length - 1)];
    if (next === date) return;
    date = next;
    renderDay();
  }

  for (let index = 0; index < 7; index++) {
    const button = make('button', '', 'ribbon-day');
    button.type = 'button';
    button.dataset.ribbonDay = '';
    button.append(make('span'), make('strong'));
    button.addEventListener('click', () => changeDay(index));
    days.push(button);
    el('week').append(button);
  }
  el('week').addEventListener('keydown', event => {
    const index = dates.indexOf(date);
    const keys = {ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: 6};
    if (!Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    changeDay(keys[event.key]);
    days[dates.indexOf(date)].focus();
  });
  el('today').addEventListener('click', () => {
    if (dates.includes(today)) changeDay(dates.indexOf(today));
    else jumpToToday();
    days[dates.indexOf(date)]?.focus({preventScroll: true});
  });
  slider.addEventListener('input', () => scrubTo(Number(slider.value)));
  function readPointer(event) {
    const {left, width} = band.getBoundingClientRect();
    if (width) scrubTo(min + (event.clientX - left) / width * (max - min));
  }
  band.addEventListener('pointerdown', event => {
    if (slider.disabled || !event.isPrimary || event.button !== 0) return;
    pointer = event.pointerId;
    band.setPointerCapture(pointer);
    if (event.pointerType !== 'touch') {
      scene.dataset.dragging = '';
      readPointer(event);
    }
  });
  band.addEventListener('pointermove', event => {
    if (event.pointerId !== pointer) return;
    scene.dataset.dragging = '';
    readPointer(event);
  });
  band.addEventListener('pointerup', event => {
    if (event.pointerId === pointer) readPointer(event);
  });
  band.addEventListener('lostpointercapture', () => {
    pointer = null;
    delete scene.dataset.dragging;
  });
  scene.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch' || !motion || reduced.matches) return;
    const box = scene.getBoundingClientRect();
    orbit.setPointer((event.clientX - box.left) / box.width * 2 - 1, (event.clientY - box.top) / box.height * 2 - 1);
  });
  scene.addEventListener('pointerleave', () => orbit.setPointer(0, 0));

  return {
    get date() { return date; },
    tick(time) {
      currentMinutes = minutes(time);
      if (date === today && !dayEvents.length) moveTo(currentMinutes, null);
    },
    selectOnRender(value) { preferredDate = value; },
    render(state) {
      events = state.events;
      today = state.today;
      currentMinutes = minutes(state.currentTime);
      motion = state.motion;
      root.dataset.motion = motion ? 'on' : 'off';
      orbit.setMotion(motion);
      const rangeChanged = state.start !== start;
      start = state.start;
      const previousDate = date;
      for (const [index, button] of days.entries()) {
        const value = plusDays(start, index);
        dates[index] = value;
        button.dataset.ribbonDay = value;
        button.setAttribute('aria-label', `${dateLabel(value)} 星期${weekdays[weekday(value)]}`);
        const entries = events.filter(e => e.date === value);
      const dots = make('i', '', 'date-marks');
      dots.setAttribute('aria-hidden', 'true');
      entries.slice(0, 3).forEach(e => dots.append(make('i','','dot ' + e.category)));
      button.querySelector('.date-marks')?.remove();
      button.append(dots);
      if (entries.length) button.setAttribute('aria-label', button.getAttribute('aria-label') + '，' + entries.length + ' 项');
      button.children[0].textContent = `周${weekdays[weekday(value)]}`;
        button.children[1].textContent = value.slice(-2);
      }
      if (dates.includes(preferredDate)) date = preferredDate;
      else if (rangeChanged || !dates.includes(date)) date = start;
      preferredDate = null;
      renderDay(previousDate === date);
    },
  };
}
