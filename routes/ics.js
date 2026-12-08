// Reads an iCalendar file (.ics, as Apple Calendar, Google Calendar and Outlook export them) into
// Burrow's own events: a title, a day, an optional time, a repeat Burrow knows, and notes.

// Lines longer than 75 octets go on in lines that start with a space or a tab.
function unfold(text) {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n[ \t]/g, '')
}

// TEXT values escape commas, semicolons, backslashes and newlines.
function unescape(value) {
  return value.replace(/\\([\\;,nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c))
}

const pad = n => String(n).padStart(2, '0')

// "NAME;PARAM=x:value" → { name, params, value }
function parseLine(line) {
  const colon = line.search(/:(?=(?:[^"]*"[^"]*")*[^"]*$)/)
  if (colon < 0) return null
  const [name, ...params] = line.slice(0, colon).split(';')
  return {
    name: name.toUpperCase(),
    params: Object.fromEntries(params.map(p => { const i = p.indexOf('='); return [p.slice(0, i).toUpperCase(), p.slice(i + 1)] })),
    value: line.slice(colon + 1),
  }
}

// A DTSTART: a whole day (20261224), a wall-clock time (20261224T180000, with or without TZID,
// kept as written) or a UTC time (…Z, turned into this server's local time).
function parseStart(prop) {
  const m = prop.value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/)
  if (!m) return null
  const [, y, mo, d, h, mi, , z] = m
  if (h === undefined || prop.params.VALUE === 'DATE') return { date: `${y}-${mo}-${d}`, time: null }
  if (z) {
    const local = new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi))
    return {
      date: `${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())}`,
      time: `${pad(local.getHours())}:${pad(local.getMinutes())}`,
    }
  }
  return { date: `${y}-${mo}-${d}`, time: `${h}:${mi}` }
}

// The repeats Burrow has: weekly, every two weeks, monthly, yearly, forever. Anything else
// (daily, several days a week, an end) comes in as its first day only.
function parseRepeat(rule) {
  if (!rule) return { repeat: null, simplified: false }
  const parts = Object.fromEntries(rule.split(';').map(p => p.split('=')).map(([k, v]) => [k.toUpperCase(), v]))
  const interval = Number(parts.INTERVAL || 1)
  const single = !parts.COUNT && !parts.UNTIL && !(parts.BYDAY || '').includes(',') && !parts.BYSETPOS
  const repeat =
    !single ? null
    : parts.FREQ === 'WEEKLY' && interval === 1 ? 'weekly'
    : parts.FREQ === 'WEEKLY' && interval === 2 ? 'biweekly'
    : parts.FREQ === 'MONTHLY' && interval === 1 && !parts.BYDAY ? 'monthly'
    : parts.FREQ === 'YEARLY' && interval === 1 && !parts.BYDAY ? 'annually'
    : null
  return { repeat, simplified: repeat === null }
}

// Every VEVENT with a summary and a start. `simplified` marks a repeat Burrow can't keep.
export function parseICS(text) {
  const events = []
  let current = null
  let depth = 0 // inside a VALARM or other component of the event
  for (const line of unfold(String(text)).split('\n')) {
    const prop = parseLine(line.trim())
    if (!prop) continue
    if (prop.name === 'BEGIN') {
      if (prop.value.toUpperCase() === 'VEVENT' && !current) current = {}
      else if (current) depth++
      continue
    }
    if (prop.name === 'END') {
      if (current && depth > 0) { depth--; continue }
      if (prop.value.toUpperCase() === 'VEVENT' && current) {
        if (current.title && current.start && current.status !== 'CANCELLED') {
          const { repeat, simplified } = parseRepeat(current.rule)
          events.push({
            uid: current.uid || null,
            title: current.title,
            date: current.start.date,
            time: current.start.time,
            repeat,
            notes: current.notes || null,
            simplified,
          })
        }
        current = null
      }
      continue
    }
    if (!current || depth > 0) continue
    switch (prop.name) {
      case 'UID': current.uid = prop.value; break
      case 'SUMMARY': current.title = unescape(prop.value).trim(); break
      case 'DESCRIPTION': current.notes = unescape(prop.value).trim(); break
      case 'DTSTART': current.start = parseStart(prop); break
      case 'RRULE': current.rule = prop.value; break
      case 'STATUS': current.status = prop.value.toUpperCase(); break
      case 'RECURRENCE-ID': current.title = null; break // a moved occurrence: its series is enough
    }
  }
  return events
}

// Adds the file's events to `existing` (Burrow's events.json), in place. An event imported
// before (same UID and day) is updated rather than added twice; a one-time event already over
// is left out. Returns what it did.
export function mergeImported(existing, imported, { today, color, newId, now = new Date().toISOString() }) {
  const result = { added: 0, updated: 0, past: 0, simplified: 0 }
  for (const ev of imported) {
    if (!ev.repeat && ev.date < today) { result.past++; continue }
    if (ev.simplified) result.simplified++
    const fields = { title: ev.title, date: ev.date, time: ev.time, repeat: ev.repeat, notes: ev.notes }
    const same = ev.uid && existing.find(e => e.importUid === ev.uid && (e.repeat || e.date === ev.date))
    if (same) {
      Object.assign(same, fields)
      result.updated++
    } else {
      existing.push({ id: newId(), ...fields, color: color || null, type: 'user', importUid: ev.uid, createdAt: now })
      result.added++
    }
  }
  return result
}
