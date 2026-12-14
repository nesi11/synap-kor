/* «Сынап көр» — проба профессии в своём городе. Без сервера: всё хранится в localStorage. */
(function () {
  'use strict';
  var D = window.DATA, T = window.T;
  var app = document.getElementById('app');

  // ---------- состояние ----------
  var S = load();
  function load() {
    try { return JSON.parse(localStorage.getItem('sk') || '{}'); } catch (e) { return {}; }
  }
  function save() { localStorage.setItem('sk', JSON.stringify(S)); }
  S.lang = S.lang || 'kk';
  S.sel = S.sel || [];
  S.bookings = S.bookings || [];
  S.fb = S.fb || {};
  S.custom = S.custom || [];

  function ic(id) { return '<span class="ic">' + ((window.ICONS || {})[id] || '') + '</span>'; }
  function t(k) { return T[S.lang][k] || k; }
  function L(o) { return o && typeof o === 'object' ? (o[S.lang] || o.ru) : o; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function money(n) { return Math.round(n).toLocaleString('ru-RU').replace(/,/g, ' '); }
  function base() { return location.href.split('#')[0]; }

  // base64url для unicode JSON (ссылки без сервера)
  function enc(obj) { return btoa(unescape(encodeURIComponent(JSON.stringify(obj)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function dec(s) {
    try { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return JSON.parse(decodeURIComponent(escape(atob(s)))); }
    catch (e) { return null; }
  }

  function allTrials() { return D.trials.concat(S.custom); }
  function pathById(id) { return D.paths.filter(function (p) { return p.id === id; })[0]; }
  function trialById(id) { return allTrials().filter(function (x) { return x.id === id; })[0]; }
  function trialsFor(pid) { return allTrials().filter(function (x) { return x.path === pid; }); }
  function interest(id) { return D.interests.filter(function (i) { return i.id === id; })[0]; }

  function fmtDate(iso) {
    var d = new Date(iso + 'T00:00:00');
    if (isNaN(d)) return iso;
    var m = S.lang === 'kk'
      ? ['қаң', 'ақп', 'нау', 'сәу', 'мам', 'мау', 'шіл', 'там', 'қыр', 'қаз', 'қар', 'жел']
      : ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
    var w = S.lang === 'kk' ? ['жс', 'дс', 'сс', 'ср', 'бс', 'жм', 'сб'] : ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
    return d.getDate() + ' ' + m[d.getMonth()] + ', ' + w[d.getDay()];
  }

  // ---------- собственная логика: подбор путей ----------
  // score = 0.55 * доля «веса» профессии, которую покрывают интересы
  //       + 0.30 * доля выбранных интересов, которые профессия использует
  //       + 0.15 * спрос (вакансии относительно максимума)
  //       + поправка по отзывам после проб (понравилось / нет) и по похожим профессиям
  function rank() {
    var maxVac = Math.max.apply(null, D.paths.map(function (p) { return p.vacancies; }));
    var liked = {}, disliked = {};
    Object.keys(S.fb).forEach(function (pid) {
      var f = S.fb[pid], p = pathById(pid); if (!p) return;
      Object.keys(p.w).forEach(function (k) {
        if (f.like === 'yes') liked[k] = (liked[k] || 0) + p.w[k];
        if (f.like === 'no') disliked[k] = (disliked[k] || 0) + p.w[k];
      });
    });
    return D.paths.map(function (p) {
      var keys = Object.keys(p.w), total = 0, got = 0, used = [];
      keys.forEach(function (k) { total += p.w[k]; if (S.sel.indexOf(k) >= 0) { got += p.w[k]; used.push(k); } });
      var cover = S.sel.length ? used.length / S.sel.length : 0;
      var score = 0.55 * (got / total) + 0.30 * cover + 0.15 * (p.vacancies / maxVac);
      // обучение на отзывах
      var f = S.fb[p.id];
      if (f) score += f.like === 'yes' ? 0.15 : f.like === 'no' ? -0.25 : 0;
      keys.forEach(function (k) {
        score += 0.02 * (liked[k] || 0) * p.w[k] / 3;
        score -= 0.02 * (disliked[k] || 0) * p.w[k] / 3;
      });
      if (!got) score *= 0.4;
      return { p: p, score: Math.max(0, Math.min(1, score)), used: used };
    }).sort(function (a, b) { return b.score - a.score; });
  }

  // калькулятор «остаться или уехать»
  function calc(p, withFamily) {
    var h = D.costs.home, a = D.costs.almaty;
    var homeRent = withFamily ? 0 : h.rent;
    var sa = Math.round(p.salary * (D.almatyRatio || 1.7) / 5000) * 5000;
    return {
      home: { inc: p.salary, rent: homeRent, life: h.life, left: p.salary - homeRent - h.life },
      almaty: { inc: sa, rent: a.rent, life: a.life, left: sa - a.rent - a.life }
    };
  }

  // ---------- проверка пробы работодателя ----------
  var DANGER = ['высот', 'химик', 'кислот', 'ночью', 'ночн', 'тяжёл', 'тяжел', 'грузчик', 'погруз', 'сварк', 'болгарк', 'пил', 'нож', 'электрощит', 'под напряж', 'алкогол', 'табак', 'кальян', 'бар ', 'биіктік', 'химия', 'түнде', 'ауыр жүк', 'арақ', 'темекі'];
  // Ключевые слова — только подсказка. Главная защита — чек-лист, который работодатель подтверждает целиком.
  var SAFETY = ['sf1', 'sf2', 'sf3', 'sf4', 'sf5'];
  // Пробы только вне учёбы: выходные и школьные каникулы РК (примерные даты 2026–2027 уч. года)
  var HOLIDAYS = [[10, 27, 11, 2], [12, 29, 1, 7], [3, 19, 3, 29], [6, 1, 8, 31]]; // [мес, день, мес, день]
  function inRange(m, d, r) {
    var v = m * 100 + d, a = r[0] * 100 + r[1], b = r[2] * 100 + r[3];
    return a <= b ? (v >= a && v <= b) : (v >= a || v <= b);
  }
  function isTrialDay(iso) {
    var dt = new Date(iso + 'T00:00:00'); if (isNaN(dt)) return false;
    var wd = dt.getDay(), m = dt.getMonth() + 1, d = dt.getDate();
    if (wd === 0 || wd === 6) return true;
    for (var i = 0; i < HOLIDAYS.length; i++) if (inRange(m, d, HOLIDAYS[i])) return true;
    return false;
  }
  function minutes(hm) { var p = (hm || '').split(':'); return (+p[0]) * 60 + (+p[1] || 0); }
  function validateTrial(x) {
    if (!x.org || !x.path || !x.date || !x.from || !x.to || !x.tasks || !x.mentor) return t('eFill');
    if (!/^7\d{10}$/.test(x.phone || '')) return t('ePhone');
    if (!x.safe) return t('eSafe');
    var len = minutes(x.to) - minutes(x.from);
    if (!(len > 0) || len > 240) return t('eLong');
    if (!isTrialDay(x.date)) return t('eDay');
    var txt = (x.tasks + ' ' + x.mentor).toLowerCase();
    for (var i = 0; i < DANGER.length; i++) if (txt.indexOf(DANGER[i]) >= 0) return t('eDanger');
    return '';
  }

  // ---------- экраны ----------
  function steps(n) { var h = '<div class="steps">'; for (var i = 1; i <= 4; i++) h += '<i class="' + (i <= n ? 'on' : '') + '"></i>'; return h + '</div>'; }
  function testTag(x) { return x && x.test ? ' <span class="tag">' + t('test') + '</span>' : ''; }
  function demoTag(x) { return x && x.test ? ' <span class="tag">' + t('demo') + '</span>' : ''; }

  function phone3d() {
    var kk = S.lang === 'kk', layers = '';
    for (var i = 1; i <= 7; i++) layers += '<i class="ph-l" style="transform:translateZ(' + (-i * 1.6) + 'px)"></i>';
    return '<div class="ph3">' + layers +
      '<div class="ph-front"><div class="ph-notch"></div><div class="ph-scr">' +
        '<small>' + (kk ? 'Саған сай' : 'Тебе подходит') + '</small><b>' + (kk ? 'Бағдарламашы' : 'Программист') + '</b><div class="ph-bar"><i></i></div>' +
        '<div class="ph-row"><span>ЕНТ</span><em>50+</em></div><div class="ph-row"><span>QS</span><em>#166</em></div><div class="ph-row"><span>' + (kk ? 'Жалақы' : 'Зарплата') + '</span><em>300k ₸</em></div>' +
        '<div class="ph-btn">' + (kk ? 'Сынап көр' : 'Попробовать') + '</div></div></div>' +
      '<div class="ph-back"><div class="ph-cam"><i></i><i></i><i></i></div><b>СЫНАП КӨР<span>.</span></b></div>' +
      '<div class="chip3 c1">QS #166</div><div class="chip3 c2">' + (kk ? 'грант ✓' : 'грант ✓') + '</div><div class="chip3 c3">27 ' + (kk ? 'мамандық' : 'профессий') + '</div>' +
      '</div>';
  }
  function diploma3d(u, c, kk) {
    var layers = '';
    for (var i = 1; i <= 5; i++) layers += '<i class="dp-l" style="transform:translateZ(' + (-i * 1.4) + 'px)"></i>';
    return '<div class="dip3d t3d" data-max="35" data-flip="1"><div class="t3d-in"><div class="dp">' + layers +
      '<div class="dp-f"><span class="dp-seal">QS<br>' + esc(u.qs ? '#' + u.qs : '—') + '</span><small>' + (kk ? 'ДИПЛОМ · БАКАЛАВР' : 'ДИПЛОМ · БАКАЛАВР') + '</small><b>' + esc(L(u.n)) + '</b><em>' + esc(L(c)) + '</em><span class="dp-hint">' + (kk ? 'бұра немесе бас ↻' : 'крути или нажми ↻') + '</span></div>' +
      '<div class="dp-b"><b>' + (kk ? 'Қазақстанда жарамды ✓' : 'Действует в Казахстане ✓') + '</b><p>' + (u.grant ? (kk ? 'Мемлекеттік грант бар' : 'Есть госгранты') : '') + '</p><p>' + (u.dorm ? (kk ? 'Жатақхана бар' : 'Есть общежитие') : '') + '</p>' + (u.serpin ? '<p>«Серпін»</p>' : '') + '</div>' +
      '</div></div><div class="t3d-shine"></div></div>';
  }

  function trialCards(n) {
    var list = allTrials().slice().sort(function (x, y) { return x.date < y.date ? -1 : 1; });
    if (n) list = list.slice(0, n);
    return list.map(function (x, i) {
      var p = pathById(x.path);
      return '<div class="card trial rv" style="--d:' + (i * 50) + 'ms"><div class="tr-h">' + ic(x.path) + '<div><small>' + esc(p ? L(p) : '') + '</small><b>' + esc(x.org) + '</b>' + demoTag(x) + '</div></div>' +
        '<p class="when">' + ic('cal') + ' ' + fmtDate(x.date) + ', ' + esc(x.from) + '–' + esc(x.to) + ' · ' + x.seats + ' ' + t('seats') + '</p>' +
        '<p>' + esc(L(x.tasks)) + '</p><a class="btn" href="#/book/' + x.id + '">' + t('book') + ' ' + ic('arrow') + '</a></div>';
    }).join('');
  }
  function trialsView() {
    return '<a href="#/" class="muted">' + t('back') + '</a><h1>' + (S.lang === 'kk' ? 'Барлық сынақтар' : 'Все пробы') + '</h1><p class="muted">' +
      (S.lang === 'kk' ? '2–4 сағат, демалыс немесе каникул күні, тәлімгер қасында.' : '2–4 часа, в выходной или на каникулах, рядом наставник.') + '</p>' + trialCards(0);
  }

  function home() {
    var h = '<section class="hero"><div class="scene t3d" data-max="40" aria-hidden="true"><div class="t3d-in">' + phone3d() + '</div><div class="t3d-shine"></div></div><span class="drag-hint">↻ ' + (S.lang === 'kk' ? 'бұрап көр' : 'покрути') + '</span><p class="eyebrow">' + ic('pin') + ' ' + esc(L(D.city)) + '</p>' +
      '<h1>' + t('hero') + '</h1><p class="lead">' + t('heroSub') + '</p></section>' +
      '<div class="stats"><div><b>54 000+</b><span>' + t('st1') + '</span></div><div><b>800 000</b><span>' + t('st2') + '</span></div><div><b>3 ' + t('min') + '</b><span>' + t('st3') + '</span></div></div>' +
      '<a class="btn" href="#/quiz">' + t('start') + ' ' + ic('arrow') + '</a>';
    if (S.bookings.length) h += '<a class="btn sec" href="#/my">' + t('myBookings') + ' (' + S.bookings.length + ')</a>';
    h += '<h2>' + (S.lang === 'kk' ? 'Түркістандағы сынақтар' : 'Пробы в Туркестане') + '</h2><p class="muted">' + (S.lang === 'kk' ? 'Басты әрекет: бір күн нақты жұмыс орнында. Өтінімді ата-анаң жібереді.' : 'Главное действие: один день на настоящей работе. Заявку отправляет родитель.') + '</p>' + trialCards(4) +
      '<a class="btn sec" href="#/trials">' + (S.lang === 'kk' ? 'Барлық сынақтар' : 'Все пробы') + ' (' + allTrials().length + ') ' + ic('arrow') + '</a>';
    h += '<h2>' + (S.lang === 'kk' ? '27 мамандық' : '27 профессий') + '</h2><div class="car">' + D.paths.map(function (p, i) {
      return '<a class="car-i" href="#/path/' + p.id + '" style="--d:' + (i * 40) + 'ms">' + ic(p.id) + '<b>' + esc(L(p)) + '</b><small>' + money(p.salary) + ' ₸</small></a>'; }).join('') + '</div>';
    h += '<a class="btn sec" href="#/emp">' + t('forEmp') + '</a>';
    h += '<p class="note">' + ic('lock') + ' ' + t('privacy') + '</p>';
    return h;
  }

  function quiz() {
    var h = steps(1) + '<h1>' + t('step1') + '</h1><div class="grid">';
    [7, 8, 9, 10, 11].forEach(function (g) {
      h += '<button class="chip ' + (S.grade === g ? 'on' : '') + '" data-grade="' + g + '"><span class="e">' + g + '</span></button>';
    });
    h += '</div><h2>' + t('step2') + '</h2><div class="grid">';
    D.interests.forEach(function (i) {
      h += '<button class="chip ' + (S.sel.indexOf(i.id) >= 0 ? 'on' : '') + '" data-int="' + i.id + '">' + ic(i.id) + esc(L(i)) + '</button>';
    });
    var ok = S.grade && S.sel.length >= 2 && S.sel.length <= 4;
    h += '</div><button class="btn" id="go" ' + (ok ? '' : 'disabled') + '>' + t('next') + '</button>';
    return h;
  }

  function results() {
    var r = rank();
    var h = steps(2) + '<h1>' + t('resultsT') + '</h1><p class="muted">' + t('resultsSub') + '</p>';
    r.forEach(function (x, idx) {
      if (idx > 5) return;
      var p = x.p, n = trialsFor(p.id).length, pct = Math.round(x.score * 100);
      h += '<a class="card pcard" href="#/path/' + p.id + '">' +
        '<div class="ph">' + ic(p.id) + '<div class="pt"><b>' + esc(L(p)) + '</b><small>' + p.vacancies + ' ' + t('vac') + (n ? ' · ' + t('trials') + ': ' + n : '') + '</small></div><div class="pm">' + pct + '<i>%</i></div></div>' +
        '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
        '<div class="ps"><b>' + money(p.salary) + ' ₸</b><span>' + t('salary').toLowerCase() + testTag(p) + '</span></div>' +
        (x.used.length ? '<p class="why">' + t('because') + ' ' + x.used.map(function (k) { return L(interest(k)).toLowerCase(); }).join(', ') + '</p>' : '') +
        '</a>';
    });
    return h;
  }

  function pathView(id) {
    var p = pathById(id); if (!p) return home();
    var fam = !!S.family, c = calc(p, fam);
    var h = steps(3) + '<a href="#/results" class="muted">' + t('back') + '</a><h1 class="ptitle">' + ic(p.id) + esc(L(p)) + '</h1>' +
      '<div class="card"><p><b>' + t('whyHere') + ':</b> ' + esc(L(p.why)) + '</p><p><b>' + t('growth') + ':</b> ' + esc(L(p.grow)) + '</p></div>' +
      '<a class="btn sec" href="#/edu/' + p.id + '">' + (S.lang === 'kk' ? 'Қалай оқуға түсуге болады' : 'Как поступить на эту профессию') + ' ' + ic('arrow') + '</a>' +
      '<div class="card"><b>' + t('calcT') + '</b>' + testTag(D.costs.home) +
      '<label class="check"><input type="checkbox" id="fam" ' + (fam ? 'checked' : '') + '> ' + t('liveWithFamily') + '</label>' +
      '<table class="cmp"><tr><th></th><th>' + esc(L(D.city)) + '</th><th>Алматы</th></tr>' +
      '<tr><td>' + t('income') + '</td><td>' + money(c.home.inc) + '</td><td>' + money(c.almaty.inc) + '</td></tr>' +
      '<tr><td>' + t('rent') + '</td><td>−' + money(c.home.rent) + '</td><td>−' + money(c.almaty.rent) + '</td></tr>' +
      '<tr><td>' + t('life') + '</td><td>−' + money(c.home.life) + '</td><td>−' + money(c.almaty.life) + '</td></tr>' +
      '<tr><td><b>' + t('left') + '</b></td><td class="big ' + (c.home.left >= c.almaty.left ? 'good' : '') + '">' + money(c.home.left) + '</td>' +
      '<td class="big ' + (c.almaty.left > c.home.left ? 'good' : '') + '">' + money(c.almaty.left) + '</td></tr></table>' +
      '<p class="muted">' + t('calcNote') + '</p><p class="muted" style="font-size:12px">' + t('calcSrc') + '</p></div><h2>' + t('trialsT') + '</h2>';
    var tr = trialsFor(p.id);
    if (!tr.length) h += '<div class="notrial"><b>' + t('noTrials') + '</b><p>' + t('noTrialsTxt') + '</p><a class="btn sec" href="#/trials">' + (S.lang === 'kk' ? 'Барлық сынақтар' : 'Все пробы') + ' ' + ic('arrow') + '</a></div>';
    tr.forEach(function (x) {
      h += '<div class="card"><b>' + esc(x.org) + '</b>' + demoTag(x) +
        '<p class="when">' + ic('cal') + ' ' + fmtDate(x.date) + ', ' + esc(x.from) + '–' + esc(x.to) + ' · ' + x.seats + ' ' + t('seats') + '</p>' +
        '<p>' + esc(L(x.tasks)) + '</p><p class="muted">' + t('mentor') + ': ' + esc(x.mentor) + '</p>' +
        '<a class="btn" href="#/book/' + x.id + '">' + t('book') + '</a></div>';
    });
    return h;
  }

  function bookView(id) {
    var x = trialById(id); if (!x) return home();
    var p = pathById(x.path);
    var h = steps(4) + '<a href="#/path/' + x.path + '" class="muted">' + t('back') + '</a><h1>' + esc(x.org) + '</h1>' +
      '<p class="when">' + ic('cal') + ' ' + fmtDate(x.date) + ', ' + esc(x.from) + '–' + esc(x.to) + '</p><div class="card"><b>' + t('safetyT') + '</b>';
    ['s1', 's2', 's3', 's4'].forEach(function (k) { h += '<label class="check"><input type="checkbox" class="sf"> ' + t(k) + '</label>'; });
    h += '</div><p class="muted">' + t('parentHint') + '</p><button class="btn wa" id="send" disabled>' + t('toParent') + '</button>';
    return h;
  }

  function newCode() { return 'SK-' + Math.random().toString(36).slice(2, 6).toUpperCase(); }

  function parentLink(x, code) {
    var trial = { id: x.id, path: x.path, org: x.org, date: x.date, from: x.from, to: x.to, tasks: L(x.tasks), mentor: x.mentor, phone: x.phone || '' };
    return base() + '#/p/' + enc({ t: trial, g: S.grade, c: code, l: S.lang });
  }

  function sentView(code) {
    var b = S.bookings.filter(function (z) { return z.code === code; })[0];
    if (!b) return home();
    var x = trialById(b.trial) || {};
    return '<h1>' + t('sentT') + '</h1><div class="card"><p>' + t('code') + ': <span class="code">' + code + '</span></p>' +
      '<p><b>' + esc(x.org || '') + '</b> · ' + (x.date ? fmtDate(x.date) : '') + '</p></div>' +
      '<a class="btn sec" href="#/fb/' + code + '">' + t('afterTrial') + '</a><a class="btn sec" href="#/results">' + t('back') + '</a>';
  }

  function myView() {
    var h = '<a href="#/" class="muted">' + t('back') + '</a><h1>' + t('myBookings') + '</h1>';
    if (!S.bookings.length) return h + '<p class="muted">' + t('empty') + '</p>';
    S.bookings.slice().reverse().forEach(function (b) {
      var x = trialById(b.trial) || {}, p = pathById(x.path) || {};
      h += '<div class="card"><div class="row"><b>' + esc(x.org || '') + '</b><span class="code" style="font-size:14px">' + b.code + '</span></div>' +
        '<p>' + (x.date ? fmtDate(x.date) + ', ' + x.from + '–' + x.to : '') + '</p>' +
        (S.fb[x.path] ? '<span class="tag ok">✓</span>' : '<a href="#/fb/' + b.code + '">' + t('afterTrial') + '</a>') + '</div>';
    });
    return h;
  }

  function parentView(payload) {
    var d = dec(payload); if (!d || !d.t) return home();
    if (d.l && !S.parentLangSet) { S.lang = d.l; }
    var x = d.t, p = pathById(x.path) || { e: '', ru: x.path, kk: x.path };
    var phone = (x.phone || D.demoPhone || '').replace(/\D/g, '');
    var msg = (S.lang === 'kk'
      ? 'Сәлеметсіз бе! Мен ' + d.g + '-сынып оқушысының ата-анасымын. «Сынап көр» арқылы «' + L(p) + '» сынағына жазылғымыз келеді: ' + fmtDate(x.date) + ', ' + x.from + '–' + x.to + '. Өтінім коды: ' + d.c + '. Растап жібересіз бе?'
      : 'Здравствуйте! Я родитель ученика ' + d.g + ' класса. Хотим записаться через «Сынап көр» на пробу «' + L(p) + '»: ' + fmtDate(x.date) + ', ' + x.from + '–' + x.to + '. Код заявки: ' + d.c + '. Подтвердите, пожалуйста?');
    var url = 'https://wa.me/' + phone + '?text=' + encodeURIComponent(msg);
    var noPhone = !phone;
    return '<h1>' + t('parentT') + '</h1><p class="muted">' + t('parentSub') + '</p>' +
      '<div class="card"><b class="ptitle">' + ic(p.id) + esc(L(p)) + '</b><p>' + esc(x.org) + '</p><p class="when">' + ic('cal') + ' ' + fmtDate(x.date) + ', ' + esc(x.from) + '–' + esc(x.to) + '</p>' +
      '<p>' + esc(x.tasks) + '</p><p class="muted">' + t('mentor') + ': ' + esc(x.mentor) + '</p><p>' + t('code') + ': <span class="code">' + esc(d.c) + '</span></p></div>' +
      '<div class="card"><b>' + t('safetyT') + '</b><p>• ' + t('s1') + '</p><p>• ' + t('s2') + '</p><p>• ' + t('s4p') + '</p></div>' +
      (noPhone ? '<div class="card" style="border-color:#ff5c1a"><b>' + t('demoT') + '</b><p>' + t('demoP') + '</p></div>' : '') +
      '<a class="btn wa" href="' + url + '" target="_blank" rel="noopener">' + (noPhone ? t('parentSendDemo') : t('parentSend')) + '</a><p class="muted">' + t('parentNote') + '</p>';
  }

  function fbView(code) {
    var b = S.bookings.filter(function (z) { return z.code === code; })[0];
    var x = b && trialById(b.trial); if (!x) return home();
    var h = '<h1>' + t('fbT') + '</h1><p><b>' + esc(x.org) + '</b></p>';
    [['like', 'fb1'], ['want', 'fb2'], ['mentor', 'fb3']].forEach(function (q) {
      h += '<h2>' + t(q[1]) + '</h2><div class="grid" style="grid-template-columns:1fr 1fr 1fr">';
      ['yes', 'maybe', 'no'].forEach(function (v) { h += '<button class="chip" data-q="' + q[0] + '" data-v="' + v + '">' + t(v) + '</button>'; });
      h += '</div>';
    });
    return h + '<button class="btn" id="fbsave" data-path="' + x.path + '" disabled>' + t('fbSave') + '</button>';
  }

  function empView() {
    var opts = D.paths.map(function (p) { return '<option value="' + p.id + '">' + esc(L(p)) + '</option>'; }).join('');
    return '<a href="#/" class="muted">' + t('back') + '</a><h1>' + t('empT') + '</h1><p class="muted">' + t('empSub') + '</p>' +
      '<div class="card">' +
      '<label>' + t('org') + '</label><input id="f-org" maxlength="60">' +
      '<label>' + t('path') + '</label><select id="f-path">' + opts + '</select>' +
      '<label>' + t('date') + '</label><input id="f-date" type="date">' +
      '<div class="grid"><div><label>' + t('from') + '</label><input id="f-from" type="time" value="10:00"></div><div><label>' + t('to') + '</label><input id="f-to" type="time" value="13:00"></div></div>' +
      '<label>' + t('seatsF') + '</label><input id="f-seats" type="number" min="1" max="5" value="2">' +
      '<label>' + t('tasks') + '</label><textarea id="f-tasks" rows="3" maxlength="200"></textarea>' +
      '<label>' + t('mentorF') + '</label><input id="f-mentor" maxlength="60">' +
      '<label>' + t('phone') + '</label><input id="f-phone" type="tel" placeholder="77001234567" maxlength="15">' +
      '<p style="margin-top:14px"><b>' + t('safeT') + '</b></p>' + SAFETY.map(function (k) { return '<label class="check"><input type="checkbox" class="esf"> ' + t(k) + '</label>'; }).join('') +
      '<p class="err" id="f-err"></p><button class="btn" id="f-go">' + t('create') + '</button></div><div id="f-out"></div>';
  }

  function importTrial(payload) {
    var x = dec(payload);
    if (x && x.id && x.path && !validateTrial(x) && !trialById(x.id)) { S.custom.push(x); save(); }
    location.replace('#/path/' + (x && x.path ? x.path : ''));
    return '';
  }

  // ---------- поступление ----------
  var BUD = [[0, { kk: 'Тек грант', ru: 'Только грант' }], [1000000, { kk: 'Жылына 1 млн-ға дейін', ru: 'До 1 млн в год' }],
    [3000000, { kk: '1–3 млн', ru: '1–3 млн' }], [99000000, { kk: '3 млн-нан көп', ru: 'Больше 3 млн' }]];
  var WH = [['turk', { kk: 'Түркістанда', ru: 'В Туркестане' }], ['kz', { kk: 'Қазақстанда', ru: 'В Казахстане' }],
    ['abroad', { kk: 'Шетелде', ru: 'За границей' }], ['any', { kk: 'Әлі шешпедім', ru: 'Ещё не решил(а)' }]];
  function eduView(id) {
    var E = window.EDU, p = pathById(id), e = E && E.paths[id]; if (!p || !e) return home();
    var where = S.where || 'any', bud = S.bud == null ? -1 : S.bud, kk = S.lang === 'kk';
    var h = '<a href="#/path/' + p.id + '" class="muted">' + t('back') + '</a><h1 class="ptitle">' + ic(p.id) + esc(L(p)) + '</h1>' +
      '<p class="muted">' + (kk ? 'Қайда оқуға түсуге болады, не тапсыру керек, қанша тұрады' : 'Куда поступить, что сдавать и сколько это стоит') + '</p>' +
      '<div class="card"><b>' + (kk ? 'ҰБТ бейіндік пәндері' : 'Профильные предметы ЕНТ') + ':</b> ' +
      (e.ent ? esc(L(e.ent)) + '<br><span class="muted">' + (kk ? 'Грантқа ең аз шек' : 'Минимальный порог для гранта') + ': ' + e.min + ' / 140</span>'
        : (kk ? 'ҰБТ керек емес: колледж арқылы, аттестат бойынша' : 'ЕНТ не нужен: через колледж, по аттестату')) +
      (e.col ? '<br><span class="muted">' + (kk ? 'Колледж арқылы да болады (9 немесе 11 сыныптан кейін)' : 'Можно и через колледж (после 9 или 11 класса)') + '</span>' : '') +
      '<p class="muted" style="font-size:12px">' + (kk ? 'Пәндер үйлесімін testcenter.kz-тен тексер' : 'Сочетание предметов проверь на testcenter.kz') + '</p></div>';
    h += '<h2>' + (kk ? 'Қайда оқығың келеді?' : 'Где хочешь учиться?') + '</h2><div class="grid">';
    WH.forEach(function (w) { h += '<button class="chip ' + (where === w[0] ? 'on' : '') + '" data-where="' + w[0] + '">' + esc(L(w[1])) + '</button>'; });
    h += '</div><h2>' + (kk ? 'Отбасы жылына қанша төлей алады?' : 'Сколько семья может платить в год?') + '</h2>' +
      '<p class="muted">' + (kk ? 'Ата-анаңмен бірге таңда. Бұл ешқайда жіберілмейді.' : 'Выбери вместе с родителями. Это никуда не отправляется.') + '</p><div class="grid">';
    BUD.forEach(function (b, i) { h += '<button class="chip ' + (bud === i ? 'on' : '') + '" data-bud="' + i + '">' + esc(L(b[1])) + '</button>'; });
    h += '</div>';
    var max = bud < 0 ? 99000000 : BUD[bud][0];
    var AL = D.costs.almaty, liveYear = (AL.rent + AL.life) * 10, stip = 52372 * 10;
    if (bud === 0) h += '<div class="card"><b>' + (kk ? 'Сенің жолың: грант' : 'Твой путь: грант') + '</b><p>' +
      (e.ent ? (kk ? 'Мақсат: ҰБТ-дан ' + Math.max(e.min + 30, 90) + '+ балл. Шек ' + e.min + ', бірақ грант конкурсы жоғары. 10 сыныптан дайындал.'
                   : 'Цель: ' + Math.max(e.min + 30, 90) + '+ баллов ЕНТ. Порог ' + e.min + ', но конкурс на грант выше. Готовься с 10 класса.')
             : (kk ? 'Мақсат: колледж гранты, аттестаттың жоғары орташа балы.' : 'Цель: грант колледжа, высокий средний балл аттестата.')) + '</p></div>';
    // вузы
    var UC = { turk: ['turkestan'], kz: null, any: null };
    var unis = (where === 'abroad') ? [] : E.unis.filter(function (u) {
      if (u.f.indexOf(e.f) < 0) return false;
      if (where === 'turk' && u.city !== 'turkestan') return false;
      return true;
    });
    if (unis.length) {
      h += '<h2>' + (kk ? 'Саған сай ЖОО-лар' : 'Вузы для тебя') + '</h2><p class="muted">' + (kk ? 'Басып, қала, тұру және мотивацияны қара' : 'Нажми: город, жильё, рейтинг и почему стоит') + '</p><div class="unis">';
      unis.forEach(function (u, i) {
        var c = E.cities[u.city];
        h += '<a class="uni rv" style="--d:' + (i * 60) + 'ms" href="#/uni/' + u.id + '/' + id + '"><span class="uc">' + esc(L(c)) + '</span><b>' + esc(L(u.n)) + '</b>' +
          '<span class="ur">' + (u.qs ? 'QS #' + esc(u.qs) : (u.en ? (kk ? 'ағылшынша' : 'на английском') : '')) + '</span><span class="ua">' + ic('arrow') + '</span></a>';
      });
      h += '</div>';
    }
    h += '<h2>' + (kk ? 'Грант пен бағдарламалар' : 'Гранты и программы') + '</h2>';
    var shown = 0;
    E.options.forEach(function (o) {
      if (o.id === 'yasawi' || o.id === 'nu') return;
      if (where !== 'any' && o.where !== where) return;
      if (o.colOnly && !e.col) return;
      if (!o.grant && o.cost > max) return;
      shown++;
      h += '<div class="card rv"><b>' + esc(L(o.t)) + '</b> <span class="tag ' + (o.grant ? 'ok' : '') + '">' + (o.grant ? 'грант' : (kk ? 'ақылы' : 'платно')) + '</span>' +
        '<p>' + esc(L(o.d)) + '</p>';
      if (o.cost && !o.grant) h += '<p><b>' + (kk ? 'Жылына оқу' : 'Учёба в год') + ': ≈' + money(o.cost) + '+ ₸</b>' + (o.est ? ' <span class="tag">' + t('test') + '</span>' : '') + '</p>';
      h += '<p class="src"><a href="' + esc(o.src) + '" target="_blank" rel="noopener">' + (kk ? 'Дереккөз' : 'Источник') + '</a></p></div>';
    });
    if (where === 'abroad' || where === 'any') {
      h += '<div class="card dip rv"><b>' + (kk ? 'Шетел дипломы Қазақстанда жұмыс істей ме?' : 'Работает ли зарубежный диплом в Казахстане?') + '</b>' +
        E.diploma[S.lang].map(function (x) { return '<p>' + x + '</p>'; }).join('') +
        '<p class="src">' + E.diploma.src.map(function (u, i) { return '<a href="' + u + '" target="_blank" rel="noopener">' + (kk ? 'Дереккөз ' : 'Источник ') + (i + 1) + '</a>'; }).join(' · ') + '</p></div>';
    }
    h += '<h2>' + (kk ? 'Не тапсыру керек' : 'Что сдавать') + '</h2>';
    E.exams.forEach(function (x) {
      if (where !== 'any' && x.for.indexOf(where) < 0) return;
      if (x.only && x.only.indexOf(id) < 0) return;
      h += '<div class="card"><b>' + esc(L(x.n)) + '</b> <span class="tag">' + esc(L(x.price)) + '</span><p>' + esc(L(x.d)) + '</p>' +
        (x.link ? '<p style="font-size:13px"><a href="' + esc(x.link) + '" target="_blank" rel="noopener">' + esc(x.link.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]) + '</a></p>' : '') + '</div>';
    });
    h += '<h2>' + (kk ? 'Тегін дайындық' : 'Где готовиться бесплатно') + '</h2><div class="card">';
    E.prep.forEach(function (x) { h += '<p><a href="' + esc(x.link) + '" target="_blank" rel="noopener"><b>' + esc(x.n) + '</b></a>: ' + esc(L(x.d)) + '</p>'; });
    h += '</div><div class="card"><b>' + (kk ? 'Алдымен сынап көр' : 'Сначала попробуй') + '</b><p>' +
      (kk ? 'Оқуға 4 жыл мен ақша жұмсамас бұрын, мамандықты бір күн сынап көр.' : 'Прежде чем тратить 4 года и деньги на учёбу, попробуй профессию один день.') + '</p>' +
      '<a class="btn" href="#/path/' + p.id + '">' + (kk ? 'Сынақтарды көру' : 'Смотреть пробы') + ' ' + ic('arrow') + '</a></div>' +
      '<p class="muted" style="font-size:12px">' + (kk ? 'Деректер 14.12.2026 тексерілді. Әр карточкада дереккөз бар.' : 'Данные проверены 14.12.2026. Источник у каждой карточки.') + '</p>';
    return h;
  }

  function uniView(arg) {
    var E = window.EDU, kk = S.lang === 'kk', parts = arg.split('/'), u = E.unis.filter(function (x) { return x.id === parts[0]; })[0];
    if (!u) return home();
    var p = pathById(parts[1]), e = p && E.paths[p.id], c = E.cities[u.city], home = E.cities.turkestan;
    var life = u.city === 'almaty' ? D.costs.almaty.life : u.city === 'turkestan' ? D.costs.home.life : 110000;
    var away = u.city !== 'turkestan', yearRent = c.rent * 10, yearLife = life * 10, stip = 52372 * 10;
    var h = '<a href="#/edu/' + (p ? p.id : '') + '" class="muted">' + t('back') + '</a>' +
      '<div class="uhero rv"><div class="uh-top"><div class="cityart">' + ((window.ART || {})[u.city] || (window.ART || {}).city || '') + '</div>' + diploma3d(u, c, kk) + '</div><span class="uc">' + ic('pin') + ' ' + esc(L(c)) + (c.km ? ' · ≈' + c.km + ' ' + (kk ? 'км Түркістаннан' : 'км от Туркестана') : '') + '</span>' +
      '<h1>' + esc(L(u.n)) + '</h1>' +
      (u.qs ? '<div class="qs"><b>#' + esc(u.qs) + '</b><span>QS World University Rankings 2026<br>' + (kk ? 'әлемнің ең үздік ЖОО-лары' : 'лучшие вузы мира') + '</span></div>' : '') + '</div>';
    if (p && e) h += '<div class="card rv"><b>' + esc(L(p)) + '</b><p>' + (kk ? 'ҰБТ' : 'ЕНТ') + ': ' + (e.ent ? esc(L(e.ent)) : '—') + ' · ' + (kk ? 'шек' : 'порог') + ' ' + (u.id === 'nu' ? '85 (англ.) + IELTS 6.0' : e.min) + '</p>' +
      (u.cost ? '<p>' + (kk ? 'Ақылы: жылына ' : 'Платно: ') + esc(u.cost) + (kk ? '' : ' в год') + '</p>' : '') +
      (u.serpin ? '<p><span class="tag ok">«Серпін»</span> ' + (kk ? 'ауыл мектебінің түлегі болсаң: грант + жатақхана' : 'если ты из сельской школы: грант + общежитие') + '</p>' : '') + '</div>';
    h += '<h2>' + (kk ? 'Қала' : 'Город') + '</h2><div class="card rv"><p>' + esc(L(c.about)) + '</p></div>';
    h += '<h2>' + (kk ? 'Тұру' : 'Проживание') + '</h2><div class="card rv"><table class="cmp">' +
      '<tr><td>' + (kk ? '1 бөлмелі пәтер' : 'Квартира 1-комн.') + '</td><td class="big">' + (away ? money(c.rent) : '0') + ' ₸</td></tr>' +
      '<tr><td>' + (kk ? 'Тамақ, жол' : 'Еда, транспорт') + '</td><td>' + money(life) + ' ₸</td></tr>' +
      '<tr><td><b>' + (kk ? 'Оқу жылына (10 ай)' : 'За учебный год (10 мес.)') + '</b></td><td class="big">' + money((away ? yearRent : 0) + yearLife) + ' ₸</td></tr></table>' +
      '<p class="muted">' + (away ? (kk ? 'Жатақхана: пәтерден бірнеше есе арзан, орын болса беріледі. Грант стипендиясы жылына ' + money(stip) + ' ₸ жабады.' : 'Общежитие: в разы дешевле квартиры, даётся при наличии мест. Стипендия на гранте покроет ' + money(stip) + ' ₸ в год.')
        : (kk ? 'Үйде тұрасың: Алматымен салыстырғанда жылына ≈' + money(D.costs.almaty.rent * 10) + ' ₸ үнем.' : 'Живёшь дома: экономия ≈' + money(D.costs.almaty.rent * 10) + ' ₸ в год по сравнению с Алматы.')) + '</p>' +
      '<p class="src">' + (kk ? 'Пәтер: krisha.kz / zakon.kz (м² бағасы × 40 м²), тамақ — бағалау' : 'Аренда: krisha.kz / zakon.kz (цена м² × 40 м²), еда — оценка') + '</p></div>';
    // мотивация
    var mot = [];
    if (u.qs) mot.push(kk ? 'Бұл ЖОО әлемдік QS рейтингінде #' + u.qs + '. Мұндай диплом бүкіл елде бағаланады.' : 'Этот вуз в мировом рейтинге QS на месте #' + u.qs + '. Такой диплом ценят по всей стране.');
    if (away) mot.push(kk ? 'Мықты дипломмен Түркістанға оралсаң, сирек маман боласың. Пәтер мұнда ' + money(c.rent - home.rent) + ' ₸ арзан: сол жалақымен айына көбірек ақша қалады.'
      : 'Вернёшься в Туркестан с сильным дипломом — станешь редким специалистом. Жильё здесь на ' + money(c.rent - home.rent) + ' ₸ дешевле: с той же зарплатой у тебя будет оставаться больше.');
    else mot.push(kk ? 'Әлемдік рейтингтегі ЖОО-да үйден шықпай оқисың: пәтерге жылына ' + money(D.costs.almaty.rent * 10) + ' ₸ төлемейсің.' : 'Учишься в вузе из мирового рейтинга, не уезжая из дома: не платишь ' + money(D.costs.almaty.rent * 10) + ' ₸ в год за квартиру.');
    if (e && (e.f === 'it' || e.f === 'arts' || e.f === 'econ')) mot.push(kk ? 'Диплом + портфолио + ағылшын = Түркістаннан бүкіл әлемге қашықтан жұмыс.' : 'Диплом + портфолио + английский = удалённая работа на весь мир прямо из Туркестана.');
    if (u.serpin) mot.push(kk ? '«Серпін» бойынша оқу бітірген соң жұмысқа орналасуға көмектеседі.' : 'По «Серпін» после учёбы помогают с трудоустройством.');
    h += '<div class="mot rv"><b>' + (kk ? 'Неге бұл тұрарлық' : 'Почему это стоит того') + '</b>' + mot.map(function (m) { return '<p>' + m + '</p>'; }).join('') + '</div>';
    h += '<a class="btn sec" target="_blank" rel="noopener" href="https://2gis.kz/' + (u.city === 'turkestan' ? 'turkestan' : u.city === 'astana' ? 'astana' : u.city === 'shymkent' ? 'shymkent' : 'almaty') + '/search/' + encodeURIComponent(L(u.n)) + '">' + (kk ? '2ГИС-тегі нақты пікірлер' : 'Реальные отзывы в 2ГИС') + '</a>' +
      '<a class="btn sec" target="_blank" rel="noopener" href="https://univision.kz/search?q=' + encodeURIComponent(L(u.n)) + '">' + (kk ? 'Бағасы мен мамандықтар: univision.kz' : 'Цены и специальности: univision.kz') + '</a>' +
      (p ? '<a class="btn" href="#/path/' + p.id + '">' + (kk ? 'Алдымен мамандықты сынап көр' : 'Сначала попробуй профессию') + ' ' + ic('arrow') + '</a>' : '');
    return h;
  }

  // ---------- роутер ----------
  function render(anim) {
    var hsh = location.hash.replace(/^#\/?/, ''), parts = hsh.split('/'), r = parts[0], arg = parts.slice(1).join('/');
    document.documentElement.lang = S.lang;
    document.getElementById('lang').textContent = t('other');
    document.getElementById('city').textContent = L(D.city);
    document.getElementById('foot').innerHTML = 'Youthera Hackathon 2026 · <a href="#/emp">' + t('forEmp') + '</a>';
    var html =
      r === 'quiz' ? quiz() :
      r === 'results' ? (S.sel.length ? results() : quiz()) :
      r === 'path' ? pathView(arg) :
      r === 'edu' ? eduView(arg) :
      r === 'uni' ? uniView(arg) :
      r === 'trials' ? trialsView() :
      r === 'book' ? bookView(arg) :
      r === 'sent' ? sentView(arg) :
      r === 'my' ? myView() :
      r === 'p' ? parentView(arg) :
      r === 'fb' ? fbView(arg) :
      r === 'emp' ? empView() :
      r === 't' ? importTrial(arg) : home();
    app.innerHTML = html;
    if (anim !== false) { app.classList.remove('enter'); void app.offsetWidth; app.classList.add('enter'); }
    window.scrollTo(0, 0);
    if (window.T3D) T3D.scan(app);
    app.querySelectorAll('.stats b').forEach(function (b) {
      var m = b.textContent.match(/^(\d[\d ]*\d|\d)(.*)$/); if (!m) return; var n = +m[1].replace(/\s/g, ''), t0 = performance.now();
      (function step(now) { var k = Math.min(1, (now - t0) / 1200); k = 1 - Math.pow(1 - k, 3); b.textContent = money(Math.round(n * k)) + m[2]; if (k < 1) requestAnimationFrame(step); })(t0);
    });
  }

  // Без перерисовки страницы: школьница на тесте сказала, что при выборе интересов «страница будто обновляется»
  function quizOk() { var g = document.getElementById('go'); if (g) g.disabled = !(S.grade && S.sel.length >= 2 && S.sel.length <= 4); }

  // ---------- события ----------
  app.addEventListener('click', function (e) {
    var el = e.target.closest('button'); if (!el) return;
    if (el.dataset.grade) { S.grade = +el.dataset.grade; save(); app.querySelectorAll('[data-grade]').forEach(function (b) { b.classList.toggle('on', +b.dataset.grade === S.grade); }); quizOk(); return; }
    if (el.dataset.int) {
      var i = S.sel.indexOf(el.dataset.int);
      if (i >= 0) S.sel.splice(i, 1); else if (S.sel.length < 4) S.sel.push(el.dataset.int);
      save(); el.classList.toggle('on', S.sel.indexOf(el.dataset.int) >= 0); quizOk(); return;
    }
    if (el.dataset.where) { S.where = el.dataset.where; save(); var yw = window.scrollY; render(false); window.scrollTo(0, yw); return; }
    if (el.dataset.bud) { S.bud = +el.dataset.bud; save(); var yb = window.scrollY; render(false); window.scrollTo(0, yb); return; }
    if (el.id === 'go') { location.hash = '#/results'; return; }
    if (el.id === 'send') {
      var id = location.hash.split('/')[2], x = trialById(id), code = newCode();
      S.bookings.push({ code: code, trial: id, at: Date.now() }); save();
      var p = pathById(x.path);
      var msg = (S.lang === 'kk'
        ? 'Анашым/әкешім, мен «' + L(p) + '» мамандығын бір күн сынап көргім келеді: ' + x.org + ', ' + fmtDate(x.date) + ', ' + x.from + '–' + x.to + '. Толығы және жұмыс берушіге жазу: '
        : 'Мам/пап, я хочу один день попробовать профессию «' + L(p) + '»: ' + x.org + ', ' + fmtDate(x.date) + ', ' + x.from + '–' + x.to + '. Подробности и как написать работодателю: ') + parentLink(x, code);
      window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank');
      location.hash = '#/sent/' + code; return;
    }
    if (el.dataset.q) {
      el.parentNode.querySelectorAll('.chip').forEach(function (c) { c.classList.remove('on'); });
      el.classList.add('on');
      document.getElementById('fbsave').disabled = app.querySelectorAll('.chip.on').length < 3; return;
    }
    if (el.id === 'fbsave') {
      var f = {}; app.querySelectorAll('.chip.on').forEach(function (c) { f[c.dataset.q] = c.dataset.v; });
      S.fb[el.dataset.path] = f; save();
      app.innerHTML = '<h1>' + t('fbThanks') + '</h1><a class="btn" href="#/results">' + t('resultsT') + '</a>'; return;
    }
    if (el.id === 'f-go') {
      var g = function (k) { return document.getElementById('f-' + k).value.trim(); };
      var nt = { id: 'C' + Date.now().toString(36), path: g('path'), org: g('org'), date: g('date'), from: g('from'), to: g('to'),
        seats: Math.max(1, Math.min(5, +g('seats') || 1)), tasks: g('tasks'), mentor: g('mentor'), phone: g('phone').replace(/\D/g, '').replace(/^8(\d{10})$/, '7$1'),
        safe: [].every.call(app.querySelectorAll('.esf'), function (c) { return c.checked; }) };
      var err = validateTrial(nt);
      document.getElementById('f-err').textContent = err;
      if (err) return;
      S.custom.push(nt); save();
      var link = base() + '#/t/' + enc(nt);
      document.getElementById('f-out').innerHTML = '<div class="card"><p>' + t('created') + '</p><input readonly value="' + esc(link) + '" onclick="this.select()">' +
        '<a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(nt.org + ': ' + link) + '">' + t('share') + '</a>' +
        '<a class="btn sec" href="#/path/' + nt.path + '">' + t('detail') + '</a>' +
        '<p class="muted">' + t('forTeam') + '</p><textarea readonly rows="5" onclick="this.select()">' + esc(JSON.stringify(nt) + ',') + '</textarea></div>';
      return;
    }
  });
  app.addEventListener('change', function (e) {
    if (e.target.id === 'fam') { S.family = e.target.checked; save(); var y = window.scrollY; render(false); window.scrollTo(0, y); }
    if (e.target.classList.contains('sf')) {
      var all = app.querySelectorAll('.sf'), ok = true;
      all.forEach(function (c) { if (!c.checked) ok = false; });
      document.getElementById('send').disabled = !ok;
    }
  });
  document.getElementById('lang').addEventListener('click', function () {
    S.lang = S.lang === 'kk' ? 'ru' : 'kk'; S.parentLangSet = true; save(); render();
  });
  window.addEventListener('hashchange', function () { render(true); });
  render();

  // для тестов в node
  window.SK = { rank: rank, calc: calc, validateTrial: validateTrial, enc: enc, dec: dec, S: S };
})();
