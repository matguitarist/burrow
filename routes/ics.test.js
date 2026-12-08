// node --test routes/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseICS, mergeImported } from './ics.js'

const SAMPLE = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'BEGIN:VEVENT',
  'UID:one@example',
  'SUMMARY:Dentist\\, Dr. Roy',
  'DTSTART;TZID=America/Toronto:20991201T093000',
  'DESCRIPTION:Bring the card\\nand the form',
  'BEGIN:VALARM',
  'DESCRIPTION:Reminder',
  'END:VALARM',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:bins@example',
  'SUMMARY:Recycling',
  'DTSTART;VALUE=DATE:20250106',
  'RRULE:FREQ=WEEKLY;INTERVAL=2',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:yoga@example',
  'SUMMARY:Yoga',
  'DTSTART:20991201T180000',
  'RRULE:FREQ=WEEKLY;BYDAY=MO,WE',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:long@example',
  'SUMMARY:A title that goes on',
  '  and on', // the fold's own space, then the text's
  'DTSTART;VALUE=DATE:20991231',
  'RRULE:FREQ=YEARLY',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:gone@example',
  'SUMMARY:Cancelled',
  'STATUS:CANCELLED',
  'DTSTART;VALUE=DATE:20991231',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:old@example',
  'SUMMARY:Long ago',
  'DTSTART;VALUE=DATE:20200101',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n')

test('reads titles, days, times, repeats and notes', () => {
  const events = parseICS(SAMPLE)
  assert.deepEqual(events.map(e => e.title), ['Dentist, Dr. Roy', 'Recycling', 'Yoga', 'A title that goes on and on', 'Long ago'])
  const [dentist, bins, yoga, long] = events
  assert.equal(dentist.date, '2099-12-01')
  assert.equal(dentist.time, '09:30')
  assert.equal(dentist.notes, 'Bring the card\nand the form')
  assert.equal(bins.time, null)
  assert.equal(bins.repeat, 'biweekly')
  assert.equal(yoga.repeat, null)
  assert.equal(yoga.simplified, true)
  assert.equal(long.repeat, 'annually')
})

test('a UTC time comes in as local time', () => {
  const [ev] = parseICS('BEGIN:VEVENT\nSUMMARY:Call\nDTSTART:20991201T120000Z\nEND:VEVENT')
  const local = new Date(Date.UTC(2099, 11, 1, 12, 0))
  assert.equal(ev.time, `${String(local.getHours()).padStart(2, '0')}:${String(local.getMinutes()).padStart(2, '0')}`)
})

test('importing twice updates instead of adding, and past one-time events stay out', () => {
  const store = []
  let n = 0
  const opts = { today: '2026-12-08', newId: () => `id${++n}` }
  const first = mergeImported(store, parseICS(SAMPLE), opts)
  assert.deepEqual(first, { added: 4, updated: 0, past: 1, simplified: 1 })
  const again = mergeImported(store, parseICS(SAMPLE), opts)
  assert.deepEqual(again, { added: 0, updated: 4, past: 1, simplified: 1 })
  assert.equal(store.length, 4)
  assert.equal(store[0].importUid, 'one@example')
  assert.equal(store[0].type, 'user')
})
