import { randomUUID } from 'node:crypto';

export const DAY = 86_400_000;
const text = value => String(value ?? '').replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
const stamp = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
function fold(line) {
  const lines = []; let current = '', bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (bytes + size > 75) { lines.push(current); current = ' '; bytes = 1; }
    current += char; bytes += size;
  }
  return [...lines, current].join('\r\n');
}

// Keep provider identity separate from dates and array indexes. Match repeated titles
// one-to-one against the nearest previous start; never infer that a missing item was cancelled.
export function reconcile(previous, record, game, now) {
  const items = (previous || []).filter(item => item.endTs >= now - 30 * DAY).map(item => ({ ...item }));
  const used = new Set();
  for (const [side, key] of [['gacha', 'gacha'], ['event', 'events']]) {
    const stale = !!record[side + 'Stale'] || !!record[side + 'Fail'];
    if (stale) {
      for (const item of items.filter(x => x.side === side)) {
        if (!item.stale) { item.stale = true; item.sequence++; item.modifiedAt = now; }
      }
      continue;
    }
    for (const row of Array.isArray(record[key]) ? record[key] : []) {
      const rows = [{ ...row, phaseKey: '' }];
      if (side === 'event' && row.phase?.kind === 'claim') rows.push({ ...row.phase, title: row.phase.show || row.title + ' 兑换截止', phaseKey: 'claim' });
      for (const event of rows) {
        const title = String(event.show || event.title || '').trim();
        const { startTs, endTs } = event;
        if (!title || (startTs !== null && !Number.isFinite(startTs)) || !Number.isFinite(endTs) || (startTs !== null && endTs <= startTs) || endTs < now - 30 * DAY || (startTs !== null && startTs > now + 120 * DAY)) continue;
        const identity = [side, event.phaseKey, title].join('|');
        const distance = x => startTs !== null && x.startTs !== null ? Math.abs(x.startTs-startTs) : Math.abs(x.endTs-endTs);
        let existing = items.filter(x => x.identity === identity && !used.has(x.uid)).sort((a,b) => distance(a)-distance(b))[0];
        // A later rerun with the same title is a new occurrence, not a reschedule.
        if (existing && distance(existing) > 45 * DAY) existing = null;
        const url = /^https:\/\//.test(row.url || '') ? row.url : '';
        const fields = { identity, side, title, gameId: game.id, gameName: game.name, startTs, endTs, raw: String(event.raw || row.raw || ''), ...(url ? {url} : {}), stale: false };
        if (existing) {
          if (Object.keys(fields).some(k => existing[k] !== fields[k])) Object.assign(existing, fields, { sequence: existing.sequence + 1, modifiedAt: now });
        } else { existing = { ...fields, uid: randomUUID(), sequence: 0, modifiedAt: now }; items.push(existing); }
        used.add(existing.uid);
      }
    }
  }
  return items;
}

export function availableItems(choice, profiles, now) {
  return (profiles[choice.profileKey]?.items || []).filter(item=>item.endTs>=now-30*DAY);
}

export function selectedItem(choice, item, preferences) {
  if (!(choice.kinds ?? preferences.kinds).includes(item.side)) return false;
  return choice.selection==='selected' ? (choice.includedItems || []).includes(item.uid) : !(choice.excludedItems || []).includes(item.uid);
}

export function itemView(choice, profiles, now) {
  const profile=profiles[choice.profileKey];
  return {gameId:choice.id,profileKey:choice.profileKey,checkedAt:profile?.checkedAt || 0,
    items:availableItems(choice,profiles,now).map(({uid,title,side,startTs,endTs,stale})=>({uid,title,side,startTs,endTs,stale}))};
}

export function calendarEvents(subscription, profiles, now) {
  const events = [];
  for (const choice of subscription.preferences.games) {
    const mode=choice.mode && choice.mode!=='inherit'?choice.mode:subscription.preferences.mode;
    for (const item of availableItems(choice,profiles,now)) {
      if (!selectedItem(choice,item,subscription.preferences)) continue;
      const base = { ...item, summary: `${item.gameName} · ${item.title}` };
      if (mode === 'range' && Number.isFinite(item.startTs)) events.push({ ...base, suffix: 'range' });
      else for (const [suffix, label, at] of [['start', '开始', item.startTs], ['end', '结束', item.endTs]]) {
        if(!Number.isFinite(at) || (mode==='end' && suffix==='start'))continue;
        events.push({ ...base, suffix, summary: `${base.summary} · ${label}`, startTs: at, endTs: at });
      }
    }
  }
  return events.sort((a,b) => a.startTs-b.startTs || a.uid.localeCompare(b.uid) || a.suffix.localeCompare(b.suffix));
}

export function renderCalendar(subscription, profiles, now) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//gacha-calendar//subscription-prototype//ZH', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:' + text(subscription.preferences.name)];
  for (const event of calendarEvents(subscription, profiles, now)) {
    lines.push('BEGIN:VEVENT', `UID:${event.uid}-${event.suffix}@gacha-calendar`, `DTSTAMP:${stamp(event.modifiedAt)}`, `LAST-MODIFIED:${stamp(event.modifiedAt)}`, `SEQUENCE:${event.sequence}`, `DTSTART:${stamp(event.startTs)}`);
    if (event.endTs > event.startTs) lines.push(`DTEND:${stamp(event.endTs)}`);
    lines.push('SUMMARY:' + text(event.summary), 'DESCRIPTION:' + text([event.raw, event.url, event.stale ? '来源刷新失败，保留上次成功数据' : '', '排期以游戏公告为准'].filter(Boolean).join('\n')), 'TRANSP:TRANSPARENT', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
