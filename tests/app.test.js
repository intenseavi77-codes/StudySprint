const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../app.js');

const TODAY = '2026-12-10';

test('date helpers handle valid/invalid calendar dates and day diffs', () => {
  assert.deepEqual(app.parseLocalDate('2026-12-10'), {
    year: 2026,
    month: 12,
    day: 10
  });
  assert.equal(app.parseLocalDate('2026-02-30'), null);
  assert.equal(app.parseLocalDate('not-a-date'), null);
  assert.equal(app.diffCalendarDays('2026-12-10', '2026-12-07'), 3);
  assert.equal(app.diffCalendarDays('2026-12-10', '2026-12-11'), -1);
  assert.equal(app.shiftLocalDate('2026-12-10', -4), '2026-12-06');
});

test('sample data creates 4 logs within last 7 days with expected metrics and alerts', () => {
  const samples = app.createSampleSessions(TODAY);
  assert.equal(samples.length, 4);

  const metrics = app.computeMetrics(samples, 10, TODAY);
  assert.equal(metrics.last7Hours, 5.5);
  assert.equal(metrics.last7Count, 4);
  assert.equal(metrics.goalPercent, 55);
  assert.equal(metrics.weakestSubject.subject, 'Science');
  assert.equal(metrics.weakestSubject.minConfidence, 2);

  const alerts = app.computeSmartAlerts(samples, 10, TODAY);
  const stale = alerts.find((a) => a.kind === 'stale-subject');
  assert.ok(stale);
  assert.equal(stale.subject, 'Science');
  assert.equal(stale.daysSince, 4);

  const remaining = alerts.find((a) => a.kind === 'weekly-remaining');
  assert.ok(remaining);
  assert.match(remaining.message, /4\.5 hours short/);
});

test('smart alert disappears when stale subject is logged today', () => {
  const samples = app.createSampleSessions(TODAY);
  const updated = [
    ...samples,
    {
      id: 'new-1',
      date: TODAY,
      subject: 'Science',
      minutes: 60,
      confidence: 4,
      createdAt: Date.now()
    }
  ];
  const alerts = app.computeSmartAlerts(updated, 10, TODAY);
  const stale = alerts.find((a) => a.kind === 'stale-subject' && a.subject === 'Science');
  assert.equal(stale, undefined);
});

test('validateSessionInput rejects future dates, blanks, non-integers, and bad confidence', () => {
  const bad = app.validateSessionInput(
    {
      date: '2026-12-11',
      subject: '   ',
      minutes: '12.5',
      confidence: null
    },
    TODAY
  );
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.date);
  assert.ok(bad.errors.subject);
  assert.ok(bad.errors.minutes);
  assert.ok(bad.errors.confidence);

  const zeroMins = app.validateSessionInput(
    {
      date: TODAY,
      subject: 'Physics',
      minutes: '0',
      confidence: 3
    },
    TODAY
  );
  assert.equal(zeroMins.valid, false);
  assert.ok(zeroMins.errors.minutes);

  const good = app.validateSessionInput(
    {
      date: TODAY,
      subject: '  Physics  ',
      minutes: '45',
      confidence: 4
    },
    TODAY
  );
  assert.equal(good.valid, true);
  assert.deepEqual(good.cleaned, {
    date: TODAY,
    subject: 'Physics',
    minutes: 45,
    confidence: 4
  });
});

test('validateGoalInput validates positive numbers and bounds', () => {
  assert.equal(app.validateGoalInput('').valid, false);
  assert.equal(app.validateGoalInput('-2').valid, false);
  assert.equal(app.validateGoalInput('200').valid, false);
  const ok = app.validateGoalInput('12.5');
  assert.equal(ok.valid, true);
  assert.equal(ok.value, 12.5);
});

test('metrics exclude sessions older than 7 days from 7-day total and recalculate on edit/delete', () => {
  const sessions = [
    { id: '1', date: '2026-12-03', subject: 'Biology', minutes: 120, confidence: 1, createdAt: 1 },
    { id: '2', date: '2026-12-04', subject: 'Math', minutes: 60, confidence: 4, createdAt: 2 },
    { id: '3', date: '2026-12-10', subject: 'Chemistry', minutes: 90, confidence: 3, createdAt: 3 }
  ];

  // 2026-12-03 is 7 days ago (outside today + previous 6 days)
  const m = app.computeMetrics(sessions, 5, TODAY);
  assert.equal(m.last7Hours, 2.5);
  assert.equal(m.weakestSubject.subject, 'Biology');

  // After deleting Biology, weakest becomes Chemistry (confidence 3)
  const withoutBio = sessions.slice(1);
  const m2 = app.computeMetrics(withoutBio, 5, TODAY);
  assert.equal(m2.weakestSubject.subject, 'Chemistry');
});

test('filterSessions sorts newest-first and filters by subject, date range, and search', () => {
  const samples = app.createSampleSessions(TODAY);
  const all = app.filterSessions(samples, {}, TODAY);
  assert.equal(all[0].date, TODAY);
  assert.equal(all[all.length - 1].date, '2026-12-06');

  const bySubj = app.filterSessions(samples, { subject: 'mathematics' }, TODAY);
  assert.equal(bySubj.length, 1);
  assert.equal(bySubj[0].subject, 'Mathematics');

  const bySearch = app.filterSessions(samples, { search: 'hist' }, TODAY);
  assert.equal(bySearch.length, 1);
  assert.equal(bySearch[0].subject, 'History');

  const byCustom = app.filterSessions(
    samples,
    { datePreset: 'custom', fromDate: '2026-12-09', toDate: '2026-12-10' },
    TODAY
  );
  assert.equal(byCustom.length, 2);
});

test('computeStreak calculates consecutive days and Mon-Sun states accurately', () => {
  // Sample data on 2026-12-10 (Thu): logs on -4 (Sun prev), -2 (Tue), -1 (Wed), 0 (Thu)
  const samples = app.createSampleSessions(TODAY);
  const streak = app.computeStreak(samples, TODAY);
  assert.equal(streak.streakCount, 3);
  assert.equal(streak.todayCompleted, true);
  assert.equal(streak.todayMinutes, 105);
  assert.equal(streak.weekDays.length, 7);
  assert.equal(streak.weekDays[0].label, 'Mon');
  assert.equal(streak.weekDays[6].label, 'Sun');

  // Mon (2026-12-07) missed, Tue-Thu completed, Fri-Sun upcoming
  assert.equal(streak.weekDays[0].status, 'missed');
  assert.equal(streak.weekDays[1].status, 'completed');
  assert.equal(streak.weekDays[2].status, 'completed');
  assert.equal(streak.weekDays[3].status, 'completed');
  assert.equal(streak.weekDays[4].status, 'upcoming');

  // When today has no log yet, yesterday's streak stays alive and today is in-progress
  const withoutToday = samples.filter((s) => s.date !== TODAY);
  const s2 = app.computeStreak(withoutToday, TODAY);
  assert.equal(s2.streakCount, 2);
  assert.equal(s2.todayCompleted, false);
  assert.equal(s2.weekDays[3].status, 'today-in-progress');

  // Empty logs -> streak 0, today in-progress
  const empty = app.computeStreak([], TODAY);
  assert.equal(empty.streakCount, 0);
  assert.equal(empty.weekDays[3].status, 'today-in-progress');
});

test('exam countdown helpers validate input and compute DHMS cleanly', () => {
  const def = app.createDefaultExam(TODAY);
  assert.equal(def.name, 'Board Exams');
  assert.equal(def.targetDateTime, '2026-12-24T09:00');

  assert.equal(app.validateExamInput('', '2026-12-24T09:00').valid, false);
  assert.equal(app.validateExamInput('Finals', 'invalid-date').valid, false);
  const valid = app.validateExamInput('  Physics Final  ', '2026-12-24T09:30');
  assert.equal(valid.valid, true);
  assert.equal(valid.cleaned.name, 'Physics Final');

  const nowMs = app.parseLocalDateTime('2026-12-20T12:00:00');
  const targetMs = app.parseLocalDateTime('2026-12-24T06:45:27');
  const cd = app.computeExamCountdown(targetMs, nowMs);
  assert.equal(cd.reached, false);
  assert.equal(cd.formatted.days, '03');
  assert.equal(cd.formatted.hours, '18');
  assert.equal(cd.formatted.minutes, '45');
  assert.equal(cd.formatted.seconds, '27');

  const reached = app.computeExamCountdown(nowMs - 5000, nowMs);
  assert.equal(reached.reached, true);
  assert.equal(reached.formatted.days, '00');
  assert.equal(reached.formatted.seconds, '00');
});

test('focus timer helpers format clock, validate inputs, and compute delta remaining time', () => {
  assert.equal(app.formatTimerClock(25 * 60000), '25:00');
  assert.equal(app.formatTimerClock(24 * 60000 + 45200), '24:46');
  assert.equal(app.formatTimerClock(0), '00:00');

  assert.equal(app.validateFocusInput('0', 'Math', 2).valid, false);
  assert.equal(app.validateFocusInput('241', 'Math', 2).valid, false);
  assert.equal(app.validateFocusInput('12.5', 'Math', 2).valid, false);
  const ok = app.validateFocusInput('45', '  Algorithms  ', 3);
  assert.equal(ok.valid, true);
  assert.deepEqual(ok.cleaned, {
    minutes: 45,
    subject: 'Algorithms',
    totalRounds: 3
  });

  const running = { status: 'running', endTimeMs: 100000, remainingMs: 99999 };
  assert.equal(app.computeFocusRemainingMs(running, 75000), 25000);
  assert.equal(app.computeFocusRemainingMs(running, 120000), 0);

  const paused = { status: 'paused', endTimeMs: null, remainingMs: 42000 };
  assert.equal(app.computeFocusRemainingMs(paused, 999999), 42000);
});
