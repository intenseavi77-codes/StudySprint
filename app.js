(function (root) {
  'use strict';

  var STORAGE_KEYS = {
    SESSIONS: 'studysprint_sessions_v1',
    GOAL: 'studysprint_goal_v1',
    THEME: 'studysprint_theme_v1',
    SEEDED: 'studysprint_seeded_v1'
  };

  var DEFAULT_WEEKLY_GOAL = 10;
  var CHART_COLORS = [
    '#7ED957',
    '#38BDF8',
    '#FBBF24',
    '#A78BFA',
    '#FB7185',
    '#2DD4BF',
    '#F97316',
    '#60A5FA'
  ];

  var CONFIDENCE_LABELS = {
    1: 'Low',
    2: 'Fair',
    3: 'Okay',
    4: 'Good',
    5: 'Strong'
  };

  /* ========================================================================
     Date & Formatting Helpers (Pure, Local Calendar Time)
     ======================================================================== */

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatLocalDate(dateObj) {
    var d = dateObj || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function parseLocalDate(dateStr) {
    if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return null;
    }
    var parts = dateStr.split('-');
    var y = Number(parts[0]);
    var m = Number(parts[1]);
    var d = Number(parts[2]);
    var dt = new Date(y, m - 1, d);
    if (
      dt.getFullYear() !== y ||
      dt.getMonth() !== m - 1 ||
      dt.getDate() !== d
    ) {
      return null;
    }
    return { year: y, month: m, day: d };
  }

  function diffCalendarDays(laterDateStr, earlierDateStr) {
    var a = parseLocalDate(laterDateStr);
    var b = parseLocalDate(earlierDateStr);
    if (!a || !b) return NaN;
    var utcA = Date.UTC(a.year, a.month - 1, a.day);
    var utcB = Date.UTC(b.year, b.month - 1, b.day);
    return Math.round((utcA - utcB) / 86400000);
  }

  function shiftLocalDate(baseDateStr, deltaDays) {
    var p = parseLocalDate(baseDateStr);
    if (!p) return '';
    var dt = new Date(p.year, p.month - 1, p.day + deltaDays);
    return formatLocalDate(dt);
  }

  function formatHours(hoursVal) {
    var rounded = Math.round(hoursVal * 100) / 100;
    return Number.isInteger(rounded)
      ? String(rounded)
      : String(Number(rounded.toFixed(1)));
  }

  function formatMinutesHuman(minutes) {
    if (minutes < 60) return minutes + 'm';
    var h = Math.floor(minutes / 60);
    var m = minutes % 60;
    return m === 0 ? h + 'h' : h + 'h ' + m + 'm';
  }

  function formatReadableDate(dateStr, todayStr) {
    var diff = diffCalendarDays(todayStr, dateStr);
    if (diff === 0) return 'Today (' + dateStr + ')';
    if (diff === 1) return 'Yesterday (' + dateStr + ')';
    var p = parseLocalDate(dateStr);
    if (!p) return dateStr;
    var dt = new Date(p.year, p.month - 1, p.day);
    return dt.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }

  /* ========================================================================
     Sample Data & Validation (Pure)
     ======================================================================== */

  function createSampleSessions(todayStr) {
    var base = todayStr || formatLocalDate(new Date());
    var now = Date.now();
    return [
      {
        id: 'sample-1',
        date: shiftLocalDate(base, -4),
        subject: 'Science',
        minutes: 75,
        confidence: 2,
        isSample: true,
        createdAt: now - 400000
      },
      {
        id: 'sample-2',
        date: shiftLocalDate(base, -2),
        subject: 'Mathematics',
        minutes: 90,
        confidence: 4,
        isSample: true,
        createdAt: now - 300000
      },
      {
        id: 'sample-3',
        date: shiftLocalDate(base, -1),
        subject: 'History',
        minutes: 60,
        confidence: 3,
        isSample: true,
        createdAt: now - 200000
      },
      {
        id: 'sample-4',
        date: base,
        subject: 'Computer Science',
        minutes: 105,
        confidence: 5,
        isSample: true,
        createdAt: now - 100000
      }
    ];
  }

  function validateSessionInput(input, todayStr) {
    var errors = {};
    var today = todayStr || formatLocalDate(new Date());

    var dateVal = typeof input.date === 'string' ? input.date.trim() : '';
    if (!dateVal) {
      errors.date = 'Please choose a study date.';
    } else if (!parseLocalDate(dateVal)) {
      errors.date = 'Please enter a valid calendar date.';
    } else if (diffCalendarDays(today, dateVal) < 0) {
      errors.date = 'Future dates are not allowed.';
    }

    var subjectVal = typeof input.subject === 'string' ? input.subject.trim() : '';
    if (!subjectVal) {
      errors.subject = 'Please enter a subject name.';
    } else if (subjectVal.length > 60) {
      errors.subject = 'Subject must be 60 characters or fewer.';
    }

    var rawMinutes = String(input.minutes === undefined || input.minutes === null ? '' : input.minutes).trim();
    if (!rawMinutes) {
      errors.minutes = 'Please enter minutes studied.';
    } else if (!/^\d+$/.test(rawMinutes)) {
      errors.minutes = 'Minutes must be a positive whole number.';
    } else {
      var mins = Number(rawMinutes);
      if (mins <= 0) {
        errors.minutes = 'Minutes must be greater than 0.';
      } else if (mins > 1440) {
        errors.minutes = 'Single session cannot exceed 1440 minutes (24 hours).';
      }
    }

    var confNum = Number(input.confidence);
    if (!Number.isInteger(confNum) || confNum < 1 || confNum > 5) {
      errors.confidence = 'Please select a confidence rating from 1 to 5.';
    }

    var isValid = Object.keys(errors).length === 0;
    return {
      valid: isValid,
      errors: errors,
      cleaned: isValid
        ? {
            date: dateVal,
            subject: subjectVal,
            minutes: Number(rawMinutes),
            confidence: confNum
          }
        : null
    };
  }

  function validateGoalInput(rawGoal) {
    var str = String(rawGoal === undefined || rawGoal === null ? '' : rawGoal).trim();
    if (!str) {
      return { valid: false, error: 'Please enter a weekly goal in hours.' };
    }
    var val = Number(str);
    if (!Number.isFinite(val) || val <= 0) {
      return { valid: false, error: 'Goal must be a positive number of hours.' };
    }
    if (val > 168) {
      return { valid: false, error: 'Weekly goal cannot exceed 168 hours.' };
    }
    return { valid: true, value: Math.round(val * 10) / 10 };
  }

  /* ========================================================================
     Metrics, Alerts & Filtering (Pure)
     ======================================================================== */

  function sortSessionsNewestFirst(sessions) {
    return sessions.slice().sort(function (a, b) {
      if (a.date !== b.date) {
        return a.date < b.date ? 1 : -1;
      }
      var timeA = a.createdAt || 0;
      var timeB = b.createdAt || 0;
      return timeB - timeA;
    });
  }

  function computeMetrics(sessions, weeklyGoal, todayStr) {
    var today = todayStr || formatLocalDate(new Date());
    var last7Minutes = 0;
    var last7Count = 0;
    var subjectMap = {};

    for (var i = 0; i < sessions.length; i++) {
      var s = sessions[i];
      var daysAgo = diffCalendarDays(today, s.date);
      if (daysAgo >= 0 && daysAgo <= 6) {
        last7Minutes += s.minutes;
        last7Count += 1;
      }

      var key = s.subject.trim().toLowerCase();
      if (!subjectMap[key]) {
        subjectMap[key] = {
          key: key,
          subject: s.subject.trim(),
          totalMinutes: 0,
          sessionCount: 0,
          minConfidence: s.confidence,
          confidenceSum: 0,
          latestDate: s.date
        };
      }
      var entry = subjectMap[key];
      entry.totalMinutes += s.minutes;
      entry.sessionCount += 1;
      entry.confidenceSum += s.confidence;
      if (s.confidence < entry.minConfidence) {
        entry.minConfidence = s.confidence;
      }
      if (s.date > entry.latestDate) {
        entry.latestDate = s.date;
        entry.subject = s.subject.trim();
      }
    }

    var last7Hours = last7Minutes / 60;
    var goal = weeklyGoal > 0 ? weeklyGoal : DEFAULT_WEEKLY_GOAL;
    var goalPercent = Math.min(100, Math.round((last7Hours / goal) * 100));

    var subjects = Object.keys(subjectMap).map(function (k) {
      var item = subjectMap[k];
      return {
        subject: item.subject,
        totalMinutes: item.totalMinutes,
        totalHours: item.totalMinutes / 60,
        sessionCount: item.sessionCount,
        minConfidence: item.minConfidence,
        avgConfidence: Math.round((item.confidenceSum / item.sessionCount) * 10) / 10,
        latestDate: item.latestDate
      };
    });

    // Weakest subject based on lowest recorded confidence rating (1-5)
    var weakestSubject = null;
    if (subjects.length > 0) {
      weakestSubject = subjects
        .slice()
        .sort(function (a, b) {
          if (a.minConfidence !== b.minConfidence) {
            return a.minConfidence - b.minConfidence;
          }
          if (a.avgConfidence !== b.avgConfidence) {
            return a.avgConfidence - b.avgConfidence;
          }
          return a.totalMinutes - b.totalMinutes;
        })[0];
    }

    // Subject breakdown sorted by total minutes descending
    var subjectBreakdown = subjects
      .slice()
      .sort(function (a, b) {
        return b.totalMinutes - a.totalMinutes;
      });

    var totalAllMinutes = subjectBreakdown.reduce(function (sum, item) {
      return sum + item.totalMinutes;
    }, 0);

    return {
      last7Minutes: last7Minutes,
      last7Hours: last7Hours,
      last7Count: last7Count,
      weeklyGoal: goal,
      goalPercent: goalPercent,
      weakestSubject: weakestSubject,
      subjectBreakdown: subjectBreakdown,
      totalAllMinutes: totalAllMinutes
    };
  }

  function computeSmartAlerts(sessions, weeklyGoal, todayStr) {
    var today = todayStr || formatLocalDate(new Date());
    var alerts = [];
    var latestBySubject = {};

    for (var i = 0; i < sessions.length; i++) {
      var s = sessions[i];
      var key = s.subject.trim().toLowerCase();
      if (!latestBySubject[key] || s.date > latestBySubject[key].date) {
        latestBySubject[key] = {
          subject: s.subject.trim(),
          date: s.date
        };
      }
    }

    var staleSubjects = [];
    Object.keys(latestBySubject).forEach(function (k) {
      var rec = latestBySubject[k];
      var daysSince = diffCalendarDays(today, rec.date);
      if (daysSince >= 3) {
        staleSubjects.push({
          subject: rec.subject,
          daysSince: daysSince
        });
      }
    });

    staleSubjects.sort(function (a, b) {
      return b.daysSince - a.daysSince;
    });

    staleSubjects.forEach(function (item) {
      alerts.push({
        type: 'warn',
        kind: 'stale-subject',
        subject: item.subject,
        daysSince: item.daysSince,
        message:
          "You haven't studied " +
          item.subject +
          ' for ' +
          item.daysSince +
          ' days. Time to revise it!'
      });
    });

    var metrics = computeMetrics(sessions, weeklyGoal, today);
    var remaining = Math.max(0, metrics.weeklyGoal - metrics.last7Hours);
    var remainingRounded = Math.round(remaining * 100) / 100;

    if (remainingRounded > 0.01) {
      var formattedRem = formatHours(remainingRounded);
      var unit = Number(formattedRem) === 1 ? 'hour' : 'hours';
      alerts.push({
        type: 'info',
        kind: 'weekly-remaining',
        remainingHours: remainingRounded,
        message: "You're " + formattedRem + ' ' + unit + " short of this week's target."
      });
    } else {
      alerts.push({
        type: 'success',
        kind: 'weekly-complete',
        message:
          'Weekly target reached! You studied ' +
          formatHours(metrics.last7Hours) +
          ' hrs in the last 7 days.'
      });
    }

    return alerts;
  }

  function filterSessions(sessions, filters, todayStr) {
    var today = todayStr || formatLocalDate(new Date());
    var query = (filters.search || '').trim().toLowerCase();
    var subjectFilter = filters.subject || 'ALL';
    var datePreset = filters.datePreset || 'all';
    var fromDate = filters.fromDate || '';
    var toDate = filters.toDate || '';

    var sorted = sortSessionsNewestFirst(sessions);

    return sorted.filter(function (s) {
      if (subjectFilter !== 'ALL') {
        if (s.subject.trim().toLowerCase() !== subjectFilter.toLowerCase()) {
          return false;
        }
      }

      if (datePreset === '7d') {
        var diff7 = diffCalendarDays(today, s.date);
        if (diff7 < 0 || diff7 > 6) return false;
      } else if (datePreset === '30d') {
        var diff30 = diffCalendarDays(today, s.date);
        if (diff30 < 0 || diff30 > 29) return false;
      } else if (datePreset === 'custom') {
        if (fromDate && s.date < fromDate) return false;
        if (toDate && s.date > toDate) return false;
      }

      if (query) {
        var haystack = (
          s.subject +
          ' ' +
          s.date +
          ' ' +
          s.minutes +
          'm ' +
          s.confidence +
          '/5 ' +
          (CONFIDENCE_LABELS[s.confidence] || '')
        ).toLowerCase();
        if (haystack.indexOf(query) === -1) return false;
      }

      return true;
    });
  }

  /* ========================================================================
     Browser Application Controller
     ======================================================================== */

  function initApp() {
    if (typeof document === 'undefined') return;

    var state = {
      sessions: [],
      weeklyGoal: DEFAULT_WEEKLY_GOAL,
      theme: 'dark',
      chartMode: 'donut',
      activeTab: 'dashboard',
      filters: {
        search: '',
        subject: 'ALL',
        datePreset: 'all',
        fromDate: '',
        toDate: ''
      },
      selectedConfidence: null,
      editConfidence: null,
      lastDeleted: null,
      toastTimer: null
    };

    // DOM Elements
    var els = {
      landingOverlay: document.getElementById('landing-overlay'),
      getStartedBtn: document.getElementById('get-started-btn'),
      dashboardApp: document.getElementById('dashboard-app'),
      brandHomeBtn: document.getElementById('brand-home-btn'),
      clearSampleBtn: document.getElementById('clear-sample-btn'),
      themeToggleBtn: document.getElementById('theme-toggle-btn'),
      themeIconSun: document.getElementById('theme-icon-sun'),
      themeIconMoon: document.getElementById('theme-icon-moon'),

      smartAlertsList: document.getElementById('smart-alerts-list'),
      alertsCountBadge: document.getElementById('alerts-count-badge'),
      alertsStaleEmpty: document.getElementById('alerts-stale-empty'),
      tabBtns: document.querySelectorAll('.nav-tab-btn'),
      tabPanels: document.querySelectorAll('.tab-panel'),
      navNotifBtn: document.getElementById('tab-btn-notification'),
      navNotifBadge: document.getElementById('nav-notif-badge'),

      goalProgressValue: document.getElementById('goal-progress-value'),
      goalPercentBadge: document.getElementById('goal-percent-badge'),
      goalProgressBarWrap: document.getElementById('goal-progress-bar-wrap'),
      goalProgressFill: document.getElementById('goal-progress-fill'),
      goalSubtext: document.getElementById('goal-subtext'),
      editGoalToggleBtn: document.getElementById('edit-goal-toggle-btn'),
      goalEditorForm: document.getElementById('goal-editor-form'),
      goalHoursInput: document.getElementById('goal-hours-input'),
      cancelGoalBtn: document.getElementById('cancel-goal-btn'),
      goalError: document.getElementById('goal-error'),

      last7HoursValue: document.getElementById('last7-hours-value'),
      last7Subtext: document.getElementById('last7-subtext'),

      weakestSubjectName: document.getElementById('weakest-subject-name'),
      weakestRatingBadge: document.getElementById('weakest-rating-badge'),
      weakestSubjectSubtext: document.getElementById('weakest-subject-subtext'),

      chartModeDonut: document.getElementById('chart-mode-donut'),
      chartModeBar: document.getElementById('chart-mode-bar'),
      subjectChartEmpty: document.getElementById('subject-chart-empty'),
      subjectChartContainer: document.getElementById('subject-chart-container'),
      donutView: document.getElementById('donut-view'),
      barView: document.getElementById('bar-view'),
      subjectDonutSvg: document.getElementById('subject-donut-svg'),
      donutTotalHours: document.getElementById('donut-total-hours'),
      donutLegend: document.getElementById('donut-legend'),

      sessionForm: document.getElementById('session-form'),
      sessionDate: document.getElementById('session-date'),
      sessionSubject: document.getElementById('session-subject'),
      sessionMinutes: document.getElementById('session-minutes'),
      subjectSuggestions: document.getElementById('subject-suggestions'),
      quickSubjectChips: document.getElementById('quick-subject-chips'),
      confidenceSelector: document.getElementById('confidence-selector'),
      errorDate: document.getElementById('error-date'),
      errorSubject: document.getElementById('error-subject'),
      errorMinutes: document.getElementById('error-minutes'),
      errorConfidence: document.getElementById('error-confidence'),

      historyCountBadge: document.getElementById('history-count-badge'),
      resetFiltersBtn: document.getElementById('reset-filters-btn'),
      filterSearch: document.getElementById('filter-search'),
      filterSubject: document.getElementById('filter-subject'),
      filterDatePreset: document.getElementById('filter-date-preset'),
      customDateRange: document.getElementById('custom-date-range'),
      filterFromDate: document.getElementById('filter-from-date'),
      filterToDate: document.getElementById('filter-to-date'),
      historyList: document.getElementById('history-list'),

      editModalBackdrop: document.getElementById('edit-modal-backdrop'),
      closeEditModalBtn: document.getElementById('close-edit-modal-btn'),
      cancelEditBtn: document.getElementById('cancel-edit-btn'),
      editSessionForm: document.getElementById('edit-session-form'),
      editSessionId: document.getElementById('edit-session-id'),
      editDate: document.getElementById('edit-date'),
      editSubject: document.getElementById('edit-subject'),
      editMinutes: document.getElementById('edit-minutes'),
      editConfidenceSelector: document.getElementById('edit-confidence-selector'),
      editErrorDate: document.getElementById('edit-error-date'),
      editErrorSubject: document.getElementById('edit-error-subject'),
      editErrorMinutes: document.getElementById('edit-error-minutes'),
      editErrorConfidence: document.getElementById('edit-error-confidence'),

      toastContainer: document.getElementById('toast-container'),
      toastMessage: document.getElementById('toast-message'),
      toastActionBtn: document.getElementById('toast-action-btn')
    };

    /* ---- Storage ---- */
    function loadState() {
      var todayStr = formatLocalDate(new Date());

      try {
        var savedTheme = localStorage.getItem(STORAGE_KEYS.THEME);
        if (savedTheme === 'light' || savedTheme === 'dark') {
          state.theme = savedTheme;
        }

        var savedGoal = localStorage.getItem(STORAGE_KEYS.GOAL);
        if (savedGoal !== null) {
          var parsedGoal = Number(savedGoal);
          if (Number.isFinite(parsedGoal) && parsedGoal > 0) {
            state.weeklyGoal = parsedGoal;
          }
        }

        var rawSessions = localStorage.getItem(STORAGE_KEYS.SESSIONS);
        var wasSeeded = localStorage.getItem(STORAGE_KEYS.SEEDED) === 'true';

        if (rawSessions !== null) {
          var parsed = JSON.parse(rawSessions);
          if (Array.isArray(parsed)) {
            state.sessions = parsed;
          }
        } else if (!wasSeeded) {
          state.sessions = createSampleSessions(todayStr);
          saveSessions();
          localStorage.setItem(STORAGE_KEYS.SEEDED, 'true');
        }
      } catch (err) {
        state.sessions = createSampleSessions(todayStr);
      }
    }

    function saveSessions() {
      try {
        localStorage.setItem(STORAGE_KEYS.SESSIONS, JSON.stringify(state.sessions));
        localStorage.setItem(STORAGE_KEYS.SEEDED, 'true');
      } catch (err) {
        // Ignore storage quota issues silently
      }
    }

    function saveGoal() {
      try {
        localStorage.setItem(STORAGE_KEYS.GOAL, String(state.weeklyGoal));
      } catch (err) {
        // Ignore
      }
    }

    function applyTheme(theme) {
      state.theme = theme;
      document.documentElement.setAttribute('data-theme', theme);
      if (theme === 'dark') {
        els.themeIconSun.classList.remove('hidden');
        els.themeIconMoon.classList.add('hidden');
      } else {
        els.themeIconSun.classList.add('hidden');
        els.themeIconMoon.classList.remove('hidden');
      }
      try {
        localStorage.setItem(STORAGE_KEYS.THEME, theme);
      } catch (err) {
        // Ignore
      }
    }

    /* ---- Toast ---- */
    function showToast(message, actionLabel, actionCb) {
      if (state.toastTimer) clearTimeout(state.toastTimer);
      els.toastMessage.textContent = message;
      if (actionLabel && typeof actionCb === 'function') {
        els.toastActionBtn.textContent = actionLabel;
        els.toastActionBtn.classList.remove('hidden');
        els.toastActionBtn.onclick = function () {
          actionCb();
          hideToast();
        };
      } else {
        els.toastActionBtn.classList.add('hidden');
        els.toastActionBtn.onclick = null;
      }
      els.toastContainer.classList.remove('hidden');
      state.toastTimer = setTimeout(hideToast, 4500);
    }

    function hideToast() {
      els.toastContainer.classList.add('hidden');
    }

    /* ---- Landing Screen ---- */
    function dismissLanding() {
      els.landingOverlay.classList.add('is-dismissed');
      els.landingOverlay.setAttribute('aria-hidden', 'true');
      els.dashboardApp.setAttribute('aria-hidden', 'false');
    }

    function showLanding() {
      els.landingOverlay.classList.remove('is-dismissed');
      els.landingOverlay.setAttribute('aria-hidden', 'false');
      els.dashboardApp.setAttribute('aria-hidden', 'true');
    }

    /* ---- Rendering ---- */
    function renderAll() {
      var todayStr = formatLocalDate(new Date());
      var metrics = computeMetrics(state.sessions, state.weeklyGoal, todayStr);
      var alerts = computeSmartAlerts(state.sessions, state.weeklyGoal, todayStr);

      renderSampleButton();
      renderAlerts(alerts);
      renderMetrics(metrics);
      renderCharts(metrics);
      renderSubjectOptions();
      renderHistory(todayStr);
    }

    function renderSampleButton() {
      var hasSamples = state.sessions.some(function (s) {
        return Boolean(s.isSample);
      });
      var fullText = hasSamples ? 'Clear Sample Data' : 'Load Sample Data';
      var shortText = hasSamples ? 'Clear Sample' : 'Load Sample';
      var fullEl = els.clearSampleBtn.querySelector('.sample-label-full');
      var shortEl = els.clearSampleBtn.querySelector('.sample-label-short');
      if (fullEl && shortEl) {
        fullEl.textContent = fullText;
        shortEl.textContent = shortText;
      } else {
        els.clearSampleBtn.textContent = fullText;
      }
      els.clearSampleBtn.setAttribute('aria-label', fullText);
      els.clearSampleBtn.dataset.mode = hasSamples ? 'clear' : 'restore';
    }

    function setActiveTab(tabName) {
      var validTabs = {
        dashboard: true,
        add: true,
        history: true,
        notification: true
      };
      var target = validTabs[tabName] ? tabName : 'dashboard';
      state.activeTab = target;

      els.tabBtns.forEach(function (btn) {
        var isMatch = btn.getAttribute('data-tab') === target;
        btn.classList.toggle('is-active', isMatch);
        btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
      });

      els.tabPanels.forEach(function (panel) {
        var isMatch = panel.getAttribute('data-tab-panel') === target;
        panel.classList.toggle('hidden', !isMatch);
      });

      if (typeof window !== 'undefined' && window.scrollY > 0) {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    }

    function renderAlerts(alerts) {
      var staleCount = alerts.filter(function (alert) {
        return alert.kind === 'stale-subject';
      }).length;

      if (els.navNotifBadge) {
        if (staleCount > 0) {
          els.navNotifBadge.textContent = String(staleCount);
          els.navNotifBadge.classList.remove('hidden');
        } else {
          els.navNotifBadge.textContent = '0';
          els.navNotifBadge.classList.add('hidden');
        }
      }

      if (els.navNotifBtn) {
        els.navNotifBtn.setAttribute(
          'aria-label',
          staleCount > 0
            ? 'Notification (' + staleCount + ' active log alerts)'
            : 'Notification'
        );
      }

      if (els.alertsCountBadge) {
        els.alertsCountBadge.textContent = String(staleCount);
      }

      if (els.alertsStaleEmpty) {
        if (staleCount === 0) {
          els.alertsStaleEmpty.textContent =
            state.sessions.length === 0
              ? 'No study logs yet. Add a session to start tracking subject reminders.'
              : 'All subjects have been studied recently. No overdue subject alerts.';
          els.alertsStaleEmpty.classList.remove('hidden');
        } else {
          els.alertsStaleEmpty.classList.add('hidden');
        }
      }

      els.smartAlertsList.innerHTML = '';
      alerts.forEach(function (alert) {
        var banner = document.createElement('div');
        banner.className = 'alert-banner alert-banner--' + alert.type;

        var content = document.createElement('div');
        content.className = 'alert-content';

        var dot = document.createElement('span');
        dot.className = 'alert-dot';
        dot.setAttribute('aria-hidden', 'true');

        var text = document.createElement('span');
        text.textContent = alert.message;

        content.appendChild(dot);
        content.appendChild(text);
        banner.appendChild(content);

        if (alert.kind === 'stale-subject' && alert.subject) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'alert-quick-btn';
          btn.textContent = 'Log ' + alert.subject;
          btn.addEventListener('click', function () {
            prefillSubjectForm(alert.subject);
          });
          banner.appendChild(btn);
        }

        els.smartAlertsList.appendChild(banner);
      });
    }

    function renderMetrics(metrics) {
      var studiedStr = formatHours(metrics.last7Hours);
      var goalStr = formatHours(metrics.weeklyGoal);
      els.goalProgressValue.textContent = studiedStr + ' / ' + goalStr + ' hrs';
      els.goalPercentBadge.textContent = metrics.goalPercent + '%';
      els.goalProgressFill.style.width = metrics.goalPercent + '%';
      els.goalProgressBarWrap.setAttribute('aria-valuenow', String(metrics.goalPercent));
      els.goalSubtext.textContent = 'Target: ' + goalStr + ' hours per week';

      els.last7HoursValue.textContent = studiedStr + ' hrs';
      els.last7Subtext.textContent =
        metrics.last7Count === 1
          ? '1 session across last 7 days'
          : metrics.last7Count + ' sessions across last 7 days';

      if (metrics.weakestSubject) {
        els.weakestSubjectName.textContent = metrics.weakestSubject.subject;
        els.weakestRatingBadge.textContent =
          'Lowest: ' + metrics.weakestSubject.minConfidence + ' / 5';
        els.weakestRatingBadge.classList.remove('hidden');
        els.weakestSubjectSubtext.textContent =
          metrics.weakestSubject.sessionCount > 1
            ? 'Avg ' +
              metrics.weakestSubject.avgConfidence +
              '/5 across ' +
              metrics.weakestSubject.sessionCount +
              ' sessions'
            : 'Lowest recorded confidence (' +
              (CONFIDENCE_LABELS[metrics.weakestSubject.minConfidence] || '') +
              ')';
      } else {
        els.weakestSubjectName.textContent = 'No data yet';
        els.weakestRatingBadge.classList.add('hidden');
        els.weakestSubjectSubtext.textContent =
          'Based on lowest confidence rating (1–5)';
      }
    }

    function renderCharts(metrics) {
      var items = metrics.subjectBreakdown;
      if (items.length === 0) {
        els.subjectChartEmpty.classList.remove('hidden');
        els.subjectChartContainer.classList.add('hidden');
        return;
      }

      els.subjectChartEmpty.classList.add('hidden');
      els.subjectChartContainer.classList.remove('hidden');

      var totalMins = metrics.totalAllMinutes || 1;
      els.donutTotalHours.textContent = formatHours(totalMins / 60) + 'h';

      // SVG Donut rendering
      var svgNS = 'http://www.w3.org/2000/svg';
      els.subjectDonutSvg.innerHTML = '';
      els.donutLegend.innerHTML = '';

      var radius = 64;
      var circumference = 2 * Math.PI * radius;
      var offset = 0;

      // Subtle track ring
      var track = document.createElementNS(svgNS, 'circle');
      track.setAttribute('cx', '90');
      track.setAttribute('cy', '90');
      track.setAttribute('r', String(radius));
      track.setAttribute('fill', 'none');
      track.setAttribute('stroke', 'rgba(128,128,128,0.16)');
      track.setAttribute('stroke-width', '22');
      els.subjectDonutSvg.appendChild(track);

      items.forEach(function (item, idx) {
        var color = CHART_COLORS[idx % CHART_COLORS.length];
        var fraction = item.totalMinutes / totalMins;
        var dashLen = fraction * circumference;

        var seg = document.createElementNS(svgNS, 'circle');
        seg.setAttribute('cx', '90');
        seg.setAttribute('cy', '90');
        seg.setAttribute('r', String(radius));
        seg.setAttribute('fill', 'none');
        seg.setAttribute('stroke', color);
        seg.setAttribute('stroke-width', '22');
        seg.setAttribute(
          'stroke-dasharray',
          dashLen.toFixed(2) + ' ' + circumference.toFixed(2)
        );
        seg.setAttribute('stroke-dashoffset', (-offset).toFixed(2));
        els.subjectDonutSvg.appendChild(seg);

        offset += dashLen;

        // Legend item
        var li = document.createElement('li');
        li.className = 'legend-item';
        var pct = Math.round(fraction * 100);
        li.innerHTML =
          '<span class="legend-left">' +
          '<span class="legend-swatch" style="background:' +
          color +
          '"></span>' +
          '<span class="legend-name"></span>' +
          '</span>' +
          '<span class="legend-val"></span>';
        li.querySelector('.legend-name').textContent = item.subject;
        li.querySelector('.legend-val').textContent =
          formatMinutesHuman(item.totalMinutes) + ' (' + pct + '%)';
        els.donutLegend.appendChild(li);
      });

      // Bar View rendering
      els.barView.innerHTML = '';
      var maxMins = items[0].totalMinutes || 1;
      items.forEach(function (item, idx) {
        var color = CHART_COLORS[idx % CHART_COLORS.length];
        var widthPct = Math.max(4, Math.round((item.totalMinutes / maxMins) * 100));

        var row = document.createElement('div');
        row.className = 'bar-row';

        var head = document.createElement('div');
        head.className = 'bar-row-head';
        var nameSpan = document.createElement('span');
        nameSpan.className = 'legend-name';
        nameSpan.textContent = item.subject;
        var valSpan = document.createElement('span');
        valSpan.className = 'legend-val';
        valSpan.textContent =
          formatMinutesHuman(item.totalMinutes) +
          ' (' +
          formatHours(item.totalHours) +
          'h)';
        head.appendChild(nameSpan);
        head.appendChild(valSpan);

        var trackBar = document.createElement('div');
        trackBar.className = 'bar-row-track';
        var fill = document.createElement('div');
        fill.className = 'bar-row-fill';
        fill.style.width = widthPct + '%';
        fill.style.backgroundColor = color;
        trackBar.appendChild(fill);

        row.appendChild(head);
        row.appendChild(trackBar);
        els.barView.appendChild(row);
      });
    }

    function renderSubjectOptions() {
      var seen = {};
      var subjects = [];
      state.sessions.forEach(function (s) {
        var trimmed = s.subject.trim();
        var lower = trimmed.toLowerCase();
        if (!seen[lower]) {
          seen[lower] = true;
          subjects.push(trimmed);
        }
      });
      subjects.sort(function (a, b) {
        return a.localeCompare(b);
      });

      // Filter dropdown
      var currentFilter = els.filterSubject.value || 'ALL';
      els.filterSubject.innerHTML = '<option value="ALL">All Subjects</option>';
      subjects.forEach(function (subj) {
        var opt = document.createElement('option');
        opt.value = subj;
        opt.textContent = subj;
        els.filterSubject.appendChild(opt);
      });
      if (
        currentFilter === 'ALL' ||
        subjects.some(function (s) {
          return s.toLowerCase() === currentFilter.toLowerCase();
        })
      ) {
        els.filterSubject.value = currentFilter;
      } else {
        els.filterSubject.value = 'ALL';
        state.filters.subject = 'ALL';
      }

      // Datalist + quick subject chips
      var defaults = ['Science', 'Mathematics', 'History', 'Computer Science'];
      var chipSubjects = subjects.slice();
      defaults.forEach(function (d) {
        if (!seen[d.toLowerCase()]) chipSubjects.push(d);
      });

      els.subjectSuggestions.innerHTML = '';
      els.quickSubjectChips.innerHTML = '';
      chipSubjects.slice(0, 6).forEach(function (subj) {
        var dlOpt = document.createElement('option');
        dlOpt.value = subj;
        els.subjectSuggestions.appendChild(dlOpt);

        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'chip-btn';
        chip.textContent = subj;
        chip.addEventListener('click', function () {
          els.sessionSubject.value = subj;
          clearFieldError(els.sessionSubject, els.errorSubject);
          els.sessionMinutes.focus();
        });
        els.quickSubjectChips.appendChild(chip);
      });
    }

    function renderHistory(todayStr) {
      var filtered = filterSessions(state.sessions, state.filters, todayStr);
      els.historyCountBadge.textContent = String(filtered.length);

      var hasActiveFilters =
        Boolean(state.filters.search.trim()) ||
        state.filters.subject !== 'ALL' ||
        state.filters.datePreset !== 'all';

      if (hasActiveFilters) {
        els.resetFiltersBtn.classList.remove('hidden');
      } else {
        els.resetFiltersBtn.classList.add('hidden');
      }

      els.historyList.innerHTML = '';

      if (filtered.length === 0) {
        var empty = document.createElement('div');
        empty.className = 'empty-state';
        var p = document.createElement('p');
        p.textContent =
          state.sessions.length === 0
            ? 'No study sessions saved yet. Log your first session to get started!'
            : 'No study sessions match your current filters.';
        empty.appendChild(p);
        els.historyList.appendChild(empty);
        return;
      }

      filtered.forEach(function (session) {
        var item = document.createElement('div');
        item.className = 'history-item';

        var main = document.createElement('div');
        main.className = 'history-item-main';

        var top = document.createElement('div');
        top.className = 'history-item-top';

        var subjectRow = document.createElement('div');
        subjectRow.className = 'history-subject-row';

        var subj = document.createElement('span');
        subj.className = 'history-subject';
        subj.textContent = session.subject;
        subjectRow.appendChild(subj);

        if (session.isSample) {
          var sampleTag = document.createElement('span');
          sampleTag.className = 'sample-tag';
          sampleTag.textContent = 'Sample';
          subjectRow.appendChild(sampleTag);
        }

        var confPill = document.createElement('span');
        confPill.className =
          'confidence-pill' + (session.confidence <= 2 ? ' is-low' : '');
        confPill.textContent =
          'Confidence ' +
          session.confidence +
          '/5 · ' +
          (CONFIDENCE_LABELS[session.confidence] || '');

        top.appendChild(subjectRow);
        top.appendChild(confPill);

        var meta = document.createElement('div');
        meta.className = 'history-meta';

        var dateSpan = document.createElement('span');
        dateSpan.textContent = formatReadableDate(session.date, todayStr);

        var durationSpan = document.createElement('span');
        durationSpan.textContent =
          session.minutes + ' min (' + formatMinutesHuman(session.minutes) + ')';

        meta.appendChild(dateSpan);
        meta.appendChild(durationSpan);

        main.appendChild(top);
        main.appendChild(meta);

        var actions = document.createElement('div');
        actions.className = 'history-actions';

        var editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn btn-outline btn-sm';
        editBtn.textContent = 'Edit';
        editBtn.setAttribute('aria-label', 'Edit ' + session.subject + ' session');
        editBtn.addEventListener('click', function () {
          openEditModal(session);
        });

        var deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.className = 'btn btn-danger-ghost btn-sm';
        deleteBtn.textContent = 'Delete';
        deleteBtn.setAttribute('aria-label', 'Delete ' + session.subject + ' session');
        deleteBtn.addEventListener('click', function () {
          deleteSession(session.id);
        });

        actions.appendChild(editBtn);
        actions.appendChild(deleteBtn);

        item.appendChild(main);
        item.appendChild(actions);
        els.historyList.appendChild(item);
      });
    }

    /* ---- Form Helpers ---- */
    function setFieldError(inputEl, errorEl, message) {
      if (inputEl) inputEl.classList.add('is-invalid');
      errorEl.textContent = message;
      errorEl.classList.remove('hidden');
    }

    function clearFieldError(inputEl, errorEl) {
      if (inputEl) inputEl.classList.remove('is-invalid');
      errorEl.textContent = '';
      errorEl.classList.add('hidden');
    }

    function setConfidenceUI(containerEl, value) {
      var btns = containerEl.querySelectorAll('.conf-btn');
      btns.forEach(function (btn) {
        var btnVal = Number(btn.getAttribute('data-value'));
        var selected = btnVal === value;
        btn.classList.toggle('is-selected', selected);
        btn.setAttribute('aria-checked', selected ? 'true' : 'false');
      });
    }

    function prefillSubjectForm(subjectName) {
      setActiveTab('add');
      els.sessionSubject.value = subjectName;
      clearFieldError(els.sessionSubject, els.errorSubject);
      els.sessionDate.value = formatLocalDate(new Date());
      els.sessionMinutes.focus();
      var card = document.getElementById('log-session-card');
      if (card && typeof card.scrollIntoView === 'function') {
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }

    /* ---- CRUD Actions ---- */
    function handleCreateSession(e) {
      e.preventDefault();
      var todayStr = formatLocalDate(new Date());
      var result = validateSessionInput(
        {
          date: els.sessionDate.value,
          subject: els.sessionSubject.value,
          minutes: els.sessionMinutes.value,
          confidence: state.selectedConfidence
        },
        todayStr
      );

      clearFieldError(els.sessionDate, els.errorDate);
      clearFieldError(els.sessionSubject, els.errorSubject);
      clearFieldError(els.sessionMinutes, els.errorMinutes);
      clearFieldError(null, els.errorConfidence);

      if (!result.valid) {
        if (result.errors.date) setFieldError(els.sessionDate, els.errorDate, result.errors.date);
        if (result.errors.subject) setFieldError(els.sessionSubject, els.errorSubject, result.errors.subject);
        if (result.errors.minutes) setFieldError(els.sessionMinutes, els.errorMinutes, result.errors.minutes);
        if (result.errors.confidence) setFieldError(null, els.errorConfidence, result.errors.confidence);
        return;
      }

      var newSession = {
        id: 'sess-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
        date: result.cleaned.date,
        subject: result.cleaned.subject,
        minutes: result.cleaned.minutes,
        confidence: result.cleaned.confidence,
        isSample: false,
        createdAt: Date.now()
      };

      state.sessions.push(newSession);
      saveSessions();

      // Reset form cleanly
      els.sessionDate.value = todayStr;
      els.sessionSubject.value = '';
      els.sessionMinutes.value = '';
      state.selectedConfidence = null;
      setConfidenceUI(els.confidenceSelector, null);

      renderAll();
      showToast('Logged ' + newSession.minutes + 'm of ' + newSession.subject);
    }

    function openEditModal(session) {
      var todayStr = formatLocalDate(new Date());
      els.editSessionId.value = session.id;
      els.editDate.max = todayStr;
      els.editDate.value = session.date;
      els.editSubject.value = session.subject;
      els.editMinutes.value = String(session.minutes);
      state.editConfidence = session.confidence;
      setConfidenceUI(els.editConfidenceSelector, session.confidence);

      clearFieldError(els.editDate, els.editErrorDate);
      clearFieldError(els.editSubject, els.editErrorSubject);
      clearFieldError(els.editMinutes, els.editErrorMinutes);
      clearFieldError(null, els.editErrorConfidence);

      els.editModalBackdrop.classList.remove('hidden');
      els.editSubject.focus();
    }

    function closeEditModal() {
      els.editModalBackdrop.classList.add('hidden');
    }

    function handleSaveEdit(e) {
      e.preventDefault();
      var todayStr = formatLocalDate(new Date());
      var id = els.editSessionId.value;
      var result = validateSessionInput(
        {
          date: els.editDate.value,
          subject: els.editSubject.value,
          minutes: els.editMinutes.value,
          confidence: state.editConfidence
        },
        todayStr
      );

      clearFieldError(els.editDate, els.editErrorDate);
      clearFieldError(els.editSubject, els.editErrorSubject);
      clearFieldError(els.editMinutes, els.editErrorMinutes);
      clearFieldError(null, els.editErrorConfidence);

      if (!result.valid) {
        if (result.errors.date) setFieldError(els.editDate, els.editErrorDate, result.errors.date);
        if (result.errors.subject) setFieldError(els.editSubject, els.editErrorSubject, result.errors.subject);
        if (result.errors.minutes) setFieldError(els.editMinutes, els.editErrorMinutes, result.errors.minutes);
        if (result.errors.confidence) setFieldError(null, els.editErrorConfidence, result.errors.confidence);
        return;
      }

      var idx = -1;
      for (var i = 0; i < state.sessions.length; i++) {
        if (state.sessions[i].id === id) {
          idx = i;
          break;
        }
      }
      if (idx === -1) {
        closeEditModal();
        return;
      }

      var existing = state.sessions[idx];
      state.sessions[idx] = {
        id: existing.id,
        date: result.cleaned.date,
        subject: result.cleaned.subject,
        minutes: result.cleaned.minutes,
        confidence: result.cleaned.confidence,
        isSample: false,
        createdAt: existing.createdAt
      };

      saveSessions();
      closeEditModal();
      renderAll();
      showToast('Session updated');
    }

    function deleteSession(id) {
      var idx = -1;
      for (var i = 0; i < state.sessions.length; i++) {
        if (state.sessions[i].id === id) {
          idx = i;
          break;
        }
      }
      if (idx === -1) return;

      var removed = state.sessions.splice(idx, 1)[0];
      state.lastDeleted = { item: removed, index: idx };
      saveSessions();
      renderAll();

      showToast('Deleted ' + removed.subject + ' session', 'Undo', function () {
        if (state.lastDeleted) {
          state.sessions.splice(state.lastDeleted.index, 0, state.lastDeleted.item);
          state.lastDeleted = null;
          saveSessions();
          renderAll();
        }
      });
    }

    /* ---- Event Bindings ---- */
    function bindEvents() {
      els.getStartedBtn.addEventListener('click', dismissLanding);
      els.brandHomeBtn.addEventListener('click', showLanding);

      els.themeToggleBtn.addEventListener('click', function () {
        applyTheme(state.theme === 'dark' ? 'light' : 'dark');
      });

      els.clearSampleBtn.addEventListener('click', function () {
        if (els.clearSampleBtn.dataset.mode === 'clear') {
          state.sessions = state.sessions.filter(function (s) {
            return !s.isSample;
          });
          saveSessions();
          renderAll();
          showToast('Sample data cleared');
        } else {
          var samples = createSampleSessions(formatLocalDate(new Date()));
          state.sessions = state.sessions.concat(samples);
          saveSessions();
          renderAll();
          showToast('Sample data loaded');
        }
      });

      // Goal editor
      els.editGoalToggleBtn.addEventListener('click', function () {
        var isHidden = els.goalEditorForm.classList.contains('hidden');
        els.goalEditorForm.classList.toggle('hidden', !isHidden);
        els.editGoalToggleBtn.setAttribute('aria-expanded', String(isHidden));
        clearFieldError(els.goalHoursInput, els.goalError);
        if (isHidden) {
          els.goalHoursInput.value = String(state.weeklyGoal);
          els.goalHoursInput.focus();
        }
      });

      els.cancelGoalBtn.addEventListener('click', function () {
        els.goalEditorForm.classList.add('hidden');
        els.editGoalToggleBtn.setAttribute('aria-expanded', 'false');
        clearFieldError(els.goalHoursInput, els.goalError);
      });

      els.goalEditorForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var res = validateGoalInput(els.goalHoursInput.value);
        if (!res.valid) {
          setFieldError(els.goalHoursInput, els.goalError, res.error);
          return;
        }
        state.weeklyGoal = res.value;
        saveGoal();
        els.goalEditorForm.classList.add('hidden');
        els.editGoalToggleBtn.setAttribute('aria-expanded', 'false');
        clearFieldError(els.goalHoursInput, els.goalError);
        renderAll();
        showToast('Weekly goal set to ' + formatHours(state.weeklyGoal) + ' hrs');
      });

      // Chart toggle
      [els.chartModeDonut, els.chartModeBar].forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.chartMode = btn.getAttribute('data-chart-mode');
          els.chartModeDonut.classList.toggle('active', state.chartMode === 'donut');
          els.chartModeBar.classList.toggle('active', state.chartMode === 'bar');
          els.donutView.classList.toggle('hidden', state.chartMode !== 'donut');
          els.barView.classList.toggle('hidden', state.chartMode !== 'bar');
        });
      });

      // Create Session Form
      els.sessionForm.addEventListener('submit', handleCreateSession);
      els.sessionDate.addEventListener('input', function () {
        clearFieldError(els.sessionDate, els.errorDate);
      });
      els.sessionSubject.addEventListener('input', function () {
        clearFieldError(els.sessionSubject, els.errorSubject);
      });
      els.sessionMinutes.addEventListener('input', function () {
        clearFieldError(els.sessionMinutes, els.errorMinutes);
      });

      els.confidenceSelector.addEventListener('click', function (e) {
        var btn = e.target.closest('.conf-btn');
        if (!btn) return;
        state.selectedConfidence = Number(btn.getAttribute('data-value'));
        setConfidenceUI(els.confidenceSelector, state.selectedConfidence);
        clearFieldError(null, els.errorConfidence);
      });

      document.querySelectorAll('.duration-preset').forEach(function (btn) {
        btn.addEventListener('click', function () {
          els.sessionMinutes.value = btn.getAttribute('data-minutes');
          clearFieldError(els.sessionMinutes, els.errorMinutes);
        });
      });

      // Filters
      els.filterSearch.addEventListener('input', function () {
        state.filters.search = els.filterSearch.value;
        renderHistory(formatLocalDate(new Date()));
      });

      els.filterSubject.addEventListener('change', function () {
        state.filters.subject = els.filterSubject.value;
        renderHistory(formatLocalDate(new Date()));
      });

      els.filterDatePreset.addEventListener('change', function () {
        state.filters.datePreset = els.filterDatePreset.value;
        els.customDateRange.classList.toggle(
          'hidden',
          state.filters.datePreset !== 'custom'
        );
        renderHistory(formatLocalDate(new Date()));
      });

      els.filterFromDate.addEventListener('change', function () {
        state.filters.fromDate = els.filterFromDate.value;
        renderHistory(formatLocalDate(new Date()));
      });

      els.filterToDate.addEventListener('change', function () {
        state.filters.toDate = els.filterToDate.value;
        renderHistory(formatLocalDate(new Date()));
      });

      els.resetFiltersBtn.addEventListener('click', function () {
        state.filters = {
          search: '',
          subject: 'ALL',
          datePreset: 'all',
          fromDate: '',
          toDate: ''
        };
        els.filterSearch.value = '';
        els.filterSubject.value = 'ALL';
        els.filterDatePreset.value = 'all';
        els.filterFromDate.value = '';
        els.filterToDate.value = '';
        els.customDateRange.classList.add('hidden');
        renderHistory(formatLocalDate(new Date()));
      });

      // Edit Modal
      els.editSessionForm.addEventListener('submit', handleSaveEdit);
      els.closeEditModalBtn.addEventListener('click', closeEditModal);
      els.cancelEditBtn.addEventListener('click', closeEditModal);
      els.editModalBackdrop.addEventListener('click', function (e) {
        if (e.target === els.editModalBackdrop) closeEditModal();
      });

      els.editConfidenceSelector.addEventListener('click', function (e) {
        var btn = e.target.closest('.conf-btn');
        if (!btn) return;
        state.editConfidence = Number(btn.getAttribute('data-value'));
        setConfidenceUI(els.editConfidenceSelector, state.editConfidence);
        clearFieldError(null, els.editErrorConfidence);
      });

      els.editDate.addEventListener('input', function () {
        clearFieldError(els.editDate, els.editErrorDate);
      });
      els.editSubject.addEventListener('input', function () {
        clearFieldError(els.editSubject, els.editErrorSubject);
      });
      els.editMinutes.addEventListener('input', function () {
        clearFieldError(els.editMinutes, els.editErrorMinutes);
      });

      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !els.editModalBackdrop.classList.contains('hidden')) {
          closeEditModal();
        }
      });

      els.tabBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          setActiveTab(btn.getAttribute('data-tab'));
        });
      });
    }

    // Boot
    loadState();
    applyTheme(state.theme);
    var todayStr = formatLocalDate(new Date());
    els.sessionDate.value = todayStr;
    els.sessionDate.max = todayStr;
    setActiveTab(state.activeTab);
    bindEvents();
    renderAll();
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initApp);
    } else {
      initApp();
    }
  }

  // Export pure helpers for unit testing in Node
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      formatLocalDate: formatLocalDate,
      parseLocalDate: parseLocalDate,
      diffCalendarDays: diffCalendarDays,
      shiftLocalDate: shiftLocalDate,
      formatHours: formatHours,
      createSampleSessions: createSampleSessions,
      validateSessionInput: validateSessionInput,
      validateGoalInput: validateGoalInput,
      sortSessionsNewestFirst: sortSessionsNewestFirst,
      computeMetrics: computeMetrics,
      computeSmartAlerts: computeSmartAlerts,
      filterSessions: filterSessions
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
