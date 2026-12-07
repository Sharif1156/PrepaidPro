import { h, icon, card, stat, skeletonCard, openModal, closeModal } from '../ui.js';
import {
  formatMoney,
  formatNumber,
  formatDate,
  formatDayMonth,
  formatMonth,
  formatDuration,
  formatTimeAgo,
} from '../format.js';
import { barChart, chartDims } from '../charts.js';
import { openRechargeDetail } from './rechargeDetail.js';
import { forecastBalance, monthToDate, rechargePattern, riskLevel } from '../lib/forecast.js';
import { openAddMeterModal, openEditMeterModal } from './meters.js';

/** Top-of-dashboard bar: the selected meter (tap to pick another from a bottom sheet), plus Add and Edit. */
function meterSwitcher(ctx, meter) {
  const { t, state } = ctx;
  const meters = state.meters;
  const label = (item) => item.label || `${item.provider.toUpperCase()} · ${item.accountNo}`;
  const meterNoOf = (item) =>
    (item.id === state.activeMeterId ? ctx.account?.meterNo : null) || ctx.snapshotFor?.(item)?.meterNo || null;

  const pick = (item) => {
    closeModal();
    if (item.id === state.activeMeterId) return;
    ctx.setActiveMeter(item.id);
    ctx.go('dashboard');
    ctx.loadActive();
  };

  const openList = () =>
    openModal({
      title: t('meters.title'),
      sheet: true,
      body: h(
        'div',
        { class: 'sheet-list' },
        ...meters.map((item) => {
          const active = item.id === state.activeMeterId;
          const meterNo = meterNoOf(item);
          return h(
            'button',
            { class: `sheet-row${active ? ' active' : ''}`, type: 'button', onclick: () => pick(item) },
            h('span', { class: 'sheet-icon' }, icon('gauge', { size: 18 })),
            h(
              'span',
              { class: 'sheet-text' },
              h('strong', {}, label(item)),
              h('span', {}, `${item.provider.toUpperCase()} · A/C ${item.accountNo}`),
              meterNo ? h('span', {}, `Meter ${meterNo}`) : null,
            ),
            active ? h('span', { class: 'sheet-check' }, icon('check', { size: 16 })) : null,
          );
        }),
      ),
      footer: h(
        'button',
        { class: 'btn primary', type: 'button', onclick: () => { closeModal(); openAddMeterModal(ctx); } },
        icon('plus', { size: 16 }),
        t('meters.add'),
      ),
    });

  return h(
    'div',
    { class: 'meter-switcher' },
    h(
      'button',
      { class: 'meter-select-wrap', type: 'button', 'aria-haspopup': 'dialog', onclick: openList },
      icon('gauge', { size: 16 }),
      h('span', { class: 'meter-current' }, meter ? label(meter) : t('meters.title')),
      icon('chevronDown', { size: 14 }),
    ),
    h(
      'button',
      { class: 'icon-btn meter-add-btn', type: 'button', 'aria-label': t('meters.add'), title: t('meters.add'), onclick: () => openAddMeterModal(ctx) },
      icon('plus', { size: 18 }),
    ),
    meter
      ? h(
          'button',
          { class: 'btn sm ghost meter-edit-btn', type: 'button', onclick: () => openEditMeterModal(ctx, meter) },
          icon('pencil', { size: 13 }),
          t('meters.edit'),
        )
      : null,
  );
}

const PORTALS = {
  desco: 'https://prepaid.desco.org.bd/customer',
  nesco: 'https://customer.nesco.gov.bd',
};

function statusBanners(ctx, account) {
  const { t, error, fromSnapshot } = ctx;
  const banners = [];

  if (account?.demo) {
    banners.push(
      h(
        'div',
        { class: 'demo-banner' },
        icon('sparkles', { size: 15 }),
        h('span', { class: 'badge demo' }, t('status.demo')),
        h('span', {}, t('dashboard.demoNote')),
      ),
    );
  }

  if (error && account) {
    banners.push(
      h(
        'div',
        { class: 'alert warn', style: { marginBottom: '16px' } },
        icon('alert', { size: 18 }),
        h(
          'div',
          {},
          h('strong', {}, fromSnapshot ? t('status.lastKnown') : t('status.cached')),
          t(`errors.${errorCodeKey(error)}.body`),
        ),
      ),
    );
  }

  if (!navigator.onLine) {
    banners.push(
      h(
        'div',
        { class: 'alert warn', style: { marginBottom: '16px' } },
        icon('alert', { size: 18 }),
        h('div', {}, h('strong', {}, t('errors.offline.title')), t('errors.offline.body')),
      ),
    );
  }
  return banners;
}

function noticeBanners(ctx) {
  const { t } = ctx;
  const offline =
    ctx.account?.meta?.offline && !ctx.account?.meta?.live
      ? [
          h(
            'div',
            { class: 'alert warn has-action', style: { marginBottom: '16px' } },
            icon('alert', { size: 18 }),
            h(
              'div',
              { style: { flex: '1', minWidth: '0' } },
              h('strong', {}, t('dashboard.offlineTitle')),
              h('p', { class: 'small', style: { margin: '2px 0 0' } }, t('dashboard.offlineBody')),
            ),
            h(
              'button',
              { class: 'btn sm', type: 'button', disabled: ctx.realtimeBusy, onclick: () => ctx.readMeterNow() },
              icon('gauge', { size: 14 }),
              ctx.realtimeBusy ? t('dashboard.liveReadingBusy') : t('dashboard.liveReading'),
            ),
          ),
        ]
      : [];
  return [...offline, ...(ctx.notices || [])].map((notice) =>
    notice instanceof Node ? notice :
    h(
      'div',
      { class: `alert ${notice.priority === 'EMERGENCY' ? 'warn' : 'info'}`, style: { marginBottom: '16px' } },
      icon('alert', { size: 18 }),
      h(
        'div',
        { style: { flex: '1', minWidth: '0' } },
        h('strong', {}, `${t('notices.title')}: ${notice.title}`),
        notice.body
          ? h(
              'details',
              {},
              h('summary', { class: 'small', style: { cursor: 'pointer' } }, t('notices.read')),
              h('p', { class: 'small', style: { whiteSpace: 'pre-line', marginTop: '8px' } }, notice.body),
            )
          : null,
      ),
      h(
        'button',
        { class: 'btn sm ghost', type: 'button', 'aria-label': t('notices.dismiss'), onclick: () => ctx.dismissNotice(notice) },
        icon('x', { size: 14 }),
      ),
    ),
  );
}

function errorCodeKey(error) {
  if (!error) return 'generic';
  if (error.code === 'OFFLINE' || error.code === 'NETWORK') return 'network';
  if (error.code === 'ACCOUNT_NOT_FOUND') return 'notfound';
  if (error.code === 'RATE_LIMITED') return 'rate';
  if (['DESCO_LOGIN_REQUIRED', 'DESCO_AUTH_INVALID', 'DESCO_AUTH_EXPIRED'].includes(error.code)) return 'login';
  return 'network';
}

function fullErrorCard(ctx) {
  const { t, error } = ctx;
  const key = errorCodeKey(error);
  return h(
    'section',
    { class: 'card', style: { maxWidth: '640px', margin: '36px auto' } },
    h(
      'div',
      { class: 'card-body', style: { padding: '30px' } },
      h(
        'div',
        { class: 'empty' },
        h('span', { class: 'empty-art' }, icon('alert', { size: 32 })),
        h('h3', {}, t(`errors.${key}.title`)),
        h('p', {}, t(`errors.${key}.body`)),
        h(
          'div',
          { class: 'row', style: { justifyContent: 'center', marginTop: '6px' } },
          key === 'login'
            ? h(
                'button',
                { class: 'btn primary', type: 'button', onclick: () => ctx.navigate('desco-login') },
                icon('shield', { size: 16 }),
                t('dlogin.signIn'),
              )
            : h(
                'button',
                { class: 'btn primary', type: 'button', onclick: () => ctx.refresh(true) },
                icon('refresh', { size: 16 }),
                t('errors.retry'),
              ),
          key !== 'login' && ctx.meter?.provider === 'desco' && !ctx.meter?.demo
            ? h(
                'button',
                { class: 'btn', type: 'button', disabled: ctx.realtimeBusy, onclick: () => ctx.readMeterNow() },
                icon('gauge', { size: 16 }),
                ctx.realtimeBusy ? t('dashboard.liveReadingBusy') : t('dashboard.liveReading'),
              )
            : null,
          key === 'login'
            ? null
            : h(
                'button',
                { class: 'btn ghost', type: 'button', onclick: () => ctx.openAddMeter() },
                icon('plus', { size: 16 }),
                t('meters.add'),
              ),
        ),
        error?.message
          ? h(
              'details',
              { class: 'small muted', style: { marginTop: '10px' } },
              h('summary', { style: { cursor: 'pointer' } }, t('errors.details')),
              h('code', { class: 'mono', style: { display: 'block', marginTop: '6px', fontSize: '11.5px' } }, `${error.code}: ${error.message}`),
            )
          : null,
      ),
    ),
  );
}

function hero(ctx, account, meter, forecast) {
  const { t, lang } = ctx;
  const threshold = meter.threshold ?? ctx.state.settings.threshold;
  const risk = riskLevel(forecast, threshold);
  const days = forecast.daysLeft;
  const runwayPct = days === null ? 0 : Math.min(100, Math.max(2, (days / 30) * 100));
  const fillClass = risk === 'critical' || risk === 'high' ? 'danger' : risk === 'medium' ? 'warn' : '';

  const gaugeTone = risk === 'critical' || risk === 'high' ? 'danger' : risk === 'medium' ? 'warn' : 'accent';
  const gaugePercent = days === null ? 0 : Math.min(1, days / 30);

  return h(
    'section',
    { class: 'hero' },
    h(
      'div',
      { class: 'hero-top' },
      h(
        'div',
        {},
        h(
          'span',
          { class: 'hero-provider' },
          h('span', { class: 'dot' }),
          meter.demo ? `${meter.provider.toUpperCase()} · ${t('common.demo')}` : meter.provider.toUpperCase(),
        ),
        h(
          'div',
          { class: 'hero-meter', style: { marginTop: '6px' } },
          meter.label ? h('strong', { style: { color: 'var(--text)' } }, meter.label) : null,
          h('code', {}, account.accountNo || meter.accountNo),
          account.meterNo ? h('span', { class: 'faint' }, `· ${t('dashboard.meterNo')} ${account.meterNo}`) : null,
        ),
      ),
      h(
        'div',
        { class: 'row', style: { gap: '6px' } },
        account.demo ? h('span', { class: 'badge demo' }, t('dashboard.demoBadge')) : null,
        h('span', { class: `risk-chip ${risk}` }, icon(risk === 'low' ? 'shield' : 'alert', { size: 13 }), t(`dashboard.risk.${risk}`)),
      ),
    ),

    h(
      'div',
      { class: 'hero-grid' },
      h(
        'div',
        { class: 'hero-main' },
        h(
          'p',
          { class: 'hero-label' },
          t('dashboard.balance'),
          account.readingTime && Date.now() - new Date(account.readingTime).getTime() < 6 * 3600 * 1000
            ? h('span', { class: 'live-pill' }, 'LIVE')
            : null,
        ),
        h(
          'div',
          { class: 'hero-amount' },
          h('span', { class: 'currency' }, '৳'),
          h('span', { class: 'value' }, account.balance === null || account.balance === undefined
            ? '--'
            : formatNumber(account.balance, lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 })),
        ),
        h(
          'div',
          { class: 'hero-meta' },
          h('span', { class: 'item' }, icon('clock', { size: 14 }), `${t('dashboard.readingAt')}: ${account.readingTime ? formatTimeAgo(account.readingTime, lang) : t('common.unknown')}`),
          h('span', { class: 'item' }, icon('wallet', { size: 14 }), t('dashboard.thresholdNote', { amount: formatMoney(threshold, lang) })),
        ),

        h(
          'div',
          { class: 'runway' },
          h(
            'div',
            { class: 'runway-head' },
            h('span', {}, t('dashboard.runway')),
            h(
              'strong',
              {},
              days === null ? '--' : formatDuration(days, lang),
              forecast.emptyDate ? h('span', { class: 'faint', style: { fontWeight: '400', fontSize: '12px' } }, ` · ${t('dashboard.runsOut')} ${formatDayMonth(forecast.emptyDate, lang)}`) : null,
            ),
          ),
          h(
            'div',
            { class: 'runway-track', role: 'progressbar', 'aria-valuenow': Math.round(runwayPct), 'aria-valuemin': 0, 'aria-valuemax': 100 },
            h('div', { class: `runway-fill ${fillClass}`, style: { width: `${runwayPct}%` } }),
          ),
          h(
            'div',
            { class: 'runway-scale' },
            h('span', {}, '0'),
            h('span', {}, `15 ${t('common.days')}`),
            h('span', {}, `30 ${t('common.days')}`),
          ),
        ),
      ),
      h(
        'div',
        { class: 'hero-gauge' },
        h(
          'div',
          { class: 'gauge-ring' },
          h('span', { class: 'gauge-value' }, days === null ? '--' : Math.max(0, Math.round(days))),
          h('span', { class: 'gauge-label' }, t('dashboard.daysLeft')),
          h('span', {
            class: 'gauge-fill',
            style: {
              background: `conic-gradient(${
                gaugeTone === 'danger' ? '#fb7185' : gaugeTone === 'warn' ? '#fbbf24' : '#2dd4bf'
              } ${Math.round(gaugePercent * 360)}deg, rgba(255,255,255,.08) 0deg)`,
            },
          }),
        ),
      ),
    ),

    h(
      'div',
      { class: 'hero-foot' },
      h(
        'p',
        { class: 'hero-notice' },
        icon(risk === 'low' ? 'check' : 'alert', { size: 15 }),
        h('span', {}, t(`dashboard.notice.${risk}`)),
      ),
      h(
        'div',
        { class: 'hero-actions' },
        h(
          'a',
          {
            class: 'btn sm primary',
            href: PORTALS[meter.provider],
            target: '_blank',
            rel: 'noreferrer noopener',
          },
          icon('zap', { size: 14 }),
          t('dashboard.rechargeNow'),
          icon('arrowUpRight', { size: 13 }),
        ),
        meter.provider === 'desco' && !meter.demo && !account.demo
          ? h(
              'button',
              {
                class: 'btn sm',
                type: 'button',
                disabled: ctx.realtimeBusy,
                title: t('dashboard.liveReadingHint'),
                onclick: () => ctx.readMeterNow(),
              },
              icon('gauge', { size: 14 }),
              ctx.realtimeBusy ? t('dashboard.liveReadingBusy') : t('dashboard.liveReading'),
            )
          : null,
        h(
          'button',
          { class: 'btn sm', type: 'button', onclick: () => ctx.go('insights') },
          icon('sparkles', { size: 14 }),
          t('nav.insights'),
        ),
      ),
    ),
  );
}

/** Three big shortcut tiles, shown on phones only (see the .quick-tiles CSS). */
function quickTiles(ctx, meter) {
  const { t } = ctx;
  const tile = (label, iconName, tone, action) =>
    h(
      'button',
      { class: 'quick-tile', type: 'button', onclick: action },
      h('span', { class: `quick-tile-ico ${tone}` }, icon(iconName, { size: 20 })),
      h('span', {}, label),
    );
  return h(
    'div',
    { class: 'quick-tiles' },
    meter.provider in PORTALS && !meter.demo
      ? h(
          'a',
          { class: 'quick-tile', href: PORTALS[meter.provider], target: '_blank', rel: 'noreferrer noopener' },
          h('span', { class: 'quick-tile-ico warn' }, icon('zap', { size: 20 })),
          h('span', {}, t('dashboard.quickRecharge')),
        )
      : tile(t('dashboard.quickRecharge'), 'zap', 'warn', () => ctx.go('usage')),
    tile(t('dashboard.quickDetails'), 'chart', 'info', () => ctx.go('usage')),
    tile(t('dashboard.quickAdvisor'), 'sparkles', 'violet', () => ctx.go('insights')),
  );
}

function stats(ctx, account, forecast) {
  const { t, lang } = ctx;
  const mtd = monthToDate(account);
  const pattern = rechargePattern(account.recharges);
  const change = mtd.changePct;

  return h(
    'div',
    { class: 'grid cols-4' },
    stat({
      label: t('dashboard.mtd'),
      value: formatMoney(mtd.spent, lang),
      iconName: 'calendar',
      tone: 'info',
      foot: change === null
        ? h('span', {}, t('dashboard.compareLastMonth'))
        : h(
            'span',
            {},
            h('span', { class: `delta ${change >= 0 ? 'up' : 'down'}` }, change >= 0 ? '+' : '', `${formatNumber(change, lang, { maximumFractionDigits: 1 })}%`),
            t('dashboard.compareLastMonth'),
          ),
    }),
    stat({
      label: t('dashboard.projected'),
      value: formatMoney(mtd.projected, lang),
      iconName: 'trendUp',
      tone: 'violet',
      foot: h('span', {}, `${mtd.dayOfMonth}/${mtd.daysInMonth} ${t('common.days')}`),
    }),
    stat({
      label: t('dashboard.avgDaily'),
      value: formatMoney(forecast.perDay, lang),
      iconName: 'gauge',
      tone: 'warn',
      foot: h('span', {}, t('dashboard.estimated')),
    }),
    stat({
      label: t('dashboard.lastRecharge'),
      value: (account.recharges?.[0]?.amount ?? null) === null ? '--' : formatMoney(account.recharges[0].amount, lang),
      iconName: 'receipt',
      foot: h(
        'span',
        {},
        pattern.lastDate ? formatDate(pattern.lastDate, lang, { short: true }) : t('common.never'),
      ),
    }),
  );
}

function usageCard(ctx, account) {
  const { t, lang } = ctx;
  const daily = (account.daily || []).filter((row) => typeof row.taka === 'number');
  if (daily.length >= 5) {
    const weekday = new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-US', { weekday: 'short', timeZone: 'Asia/Dhaka' });
    const last7 = daily.slice(-7).map((row) => ({
      label: weekday.format(new Date(`${row.date}T12:00:00+06:00`)),
      value: row.taka || 0,
      subtitle: `${formatDayMonth(row.date, lang)} · ${formatNumber(row.unit || 0, lang)} kWh`,
    }));
    return card({
      title: t('dashboard.last7'),
      subtitle: t('dashboard.last7Sub'),
      actions: h(
        'button',
        { class: 'btn sm ghost', type: 'button', onclick: () => ctx.go('usage') },
        t('common.viewAll'),
        icon('arrowRight', { size: 14 }),
      ),
      body: h(
        'div',
        { class: 'chart-wrap usage-chart' },
        barChart({
          data: last7,
          ...chartDims(760, 250),
          formatValue: (value) => formatMoney(value, lang),
        }),
      ),
      footer: `${t('dashboard.estimated')} · ${formatMoney(last7.reduce((sum, row) => sum + row.value, 0), lang)} ${t('common.total')}`,
    });
  }
  const rows = (account.monthly || []).slice(-6).map((row) => ({
    label: formatMonth(row.month, lang),
    value: row.taka || 0,
    subtitle: `${formatMonth(row.month, lang, { short: false })} · ${formatNumber(row.unit, lang)} kWh`,
  }));

  return card({
    title: t('dashboard.usage'),
    subtitle: t('dashboard.usageSub'),
    actions: h(
      'button',
      { class: 'btn sm ghost', type: 'button', onclick: () => ctx.go('usage') },
      t('common.viewAll'),
      icon('arrowRight', { size: 14 }),
    ),
    body: h(
      'div',
      { class: 'chart-wrap usage-chart' },
      barChart({
        data: rows,
        ...chartDims(760, 250),
        formatValue: (value) => formatMoney(value, lang),
      }),
    ),
    footer: `${t('dashboard.estimated')} · ${formatMoney((account.monthly || []).reduce((sum, row) => sum + (row.taka || 0), 0), lang)} ${t('common.total')}`,
  });
}

function nextSteps(ctx, account, forecast, meter) {
  const { t, lang } = ctx;
  const threshold = meter.threshold ?? ctx.state.settings.threshold;
  const risk = riskLevel(forecast, threshold);
  const pattern = rechargePattern(account.recharges);
  const targetAmount = Math.max(
    500,
    Math.round(((forecast.perDay || 0) * 14 - (account.balance || 0)) / 100) * 100,
  );

  const items = [];

  if (risk === 'critical' || risk === 'high' || risk === 'medium') {
    items.push({
      icon: 'zap',
      tone: 'danger',
      title: t('insights.rec1Title', { amount: formatMoney(targetAmount, lang) }),
      body: t('insights.rec1Body', {
        days: Math.round(14),
        threshold: formatMoney(threshold, lang),
      }),
    });
  } else {
    items.push({
      icon: 'shield',
      tone: 'ok',
      title: t(`dashboard.notice.${risk}`),
      body: `${t('dashboard.avgDaily')} ${formatMoney(forecast.perDay, lang)} · ${t('dashboard.daysLeft')} ${formatDuration(forecast.daysLeft, lang)}`,
    });
  }

  items.push({
    icon: 'bell',
    tone: 'info',
    title: t('settings.notifications'),
    body: t('settings.notificationsDesc'),
    action: {
      label: t('common.settings'),
      onClick: () => ctx.go('settings'),
    },
  });

  if (pattern.medianGapDays) {
    items.push({
      icon: 'receipt',
      tone: 'violet',
      title: t('insights.rechargePattern'),
      body: `${t('insights.avgGap')}: ${formatDuration(pattern.medianGapDays, lang)} · ${t('insights.typicalAmount')}: ${formatMoney(pattern.medianAmount, lang)}`,
    });
  }

  return card({
    title: t('dashboard.tipTitle'),
    subtitle: t('dashboard.tipSub'),
    body: h(
      'div',
      { class: 'reco-list' },
      ...items.map((item) =>
        h(
          'div',
          { class: 'reco-item' },
          h('span', { class: `reco-icon ${item.tone}` }, icon(item.icon, { size: 17 })),
          h(
            'div',
            { style: { minWidth: 0 } },
            h('p', { class: 'reco-title' }, item.title),
            h('p', { class: 'reco-body' }, item.body),
            item.action
              ? h(
                  'button',
                  { class: 'btn sm ghost', type: 'button', style: { marginTop: '8px' }, onclick: item.action.onClick },
                  item.action.label,
                  icon('arrowRight', { size: 13 }),
                )
              : null,
          ),
        ),
      ),
    ),
  });
}

function rechargeCard(ctx, account) {
  const { t, lang } = ctx;
  const rows = (account.recharges || []).slice(0, 5);

  const body = rows.length
    ? h(
        'div',
        { class: 'list' },
        ...rows.map((row) =>
          h(
            'button',
            { class: 'list-row clickable', type: 'button', onclick: () => openRechargeDetail(ctx, row) },
            h('span', { class: 'list-icon' }, icon('zap', { size: 16 })),
            h(
              'div',
              { class: 'list-main' },
              h('p', { class: 'list-title' }, row.method || t('dashboard.rechargeNow')),
              h('p', { class: 'list-sub' }, row.date ? formatDate(row.date, lang, { short: true, withTime: true }) : '--'),
            ),
            h(
              'div',
              { class: 'list-amount' },
              formatMoney(row.amount, lang),
              row.energyAmount ? h('small', {}, `${formatNumber(row.energyAmount, lang)} kWh`) : null,
            ),
          ),
        ),
      )
    : h('p', { class: 'muted small' }, t('dashboard.noRecharges'));

  return card({
    title: t('dashboard.recent'),
    subtitle: t('dashboard.recentSub'),
    body,
    footer: h(
      'div',
      { class: 'row', style: { justifyContent: 'space-between' } },
      h('span', {}, `${t('insights.totalSpent')}: ${formatMoney(rechargePattern(account.recharges).totalSpent, lang)}`),
      h(
        'button',
        { class: 'btn sm ghost', type: 'button', onclick: () => ctx.go('usage') },
        t('common.viewAll'),
        icon('arrowRight', { size: 13 }),
      ),
    ),
  });
}

function detailsCard(ctx, account) {
  const { t, lang } = ctx;
  const c = account.customer || {};
  const entries = [
    [t('dashboard.accountNo'), account.accountNo],
    [t('dashboard.meterNo'), account.meterNo || '--'],
    [t('meters.tariff'), c.tariff || '--'],
    [t('meters.lastReading'), account.readingTime ? formatDate(account.readingTime, lang, { withTime: true }) : '--'],
    [t('meters.division'), c.division || '--'],
    [t('dashboard.readingAt'), account.source ? account.source.toUpperCase() : '--'],
  ];
  return card({
    title: t('common.summary'),
    subtitle: c.name || meterName(ctx),
    body: h(
      'dl',
      { class: 'kv' },
      ...entries.map(([label, value]) =>
        h('div', { class: 'kv-item' }, h('dt', {}, label), h('dd', {}, value)),
      ),
    ),
    footer: account.demo ? t('dashboard.demoNote') : `${t('common.updated')} ${formatTimeAgo(account.fetchedAt, lang)}`,
  });
}

function meterName(ctx) {
  const meter = ctx.meter;
  return meter?.label || (meter ? `${meter.provider.toUpperCase()} ${meter.accountNo}` : '');
}

function dashboardSkeleton() {
  return h(
    'div',
    { class: 'dash' },
    h(
      'div',
      { class: 'stack' },
      h('div', { class: 'skeleton', style: { height: '260px', borderRadius: '28px' } }),
      h(
        'div',
        { class: 'grid cols-4' },
        ...[0, 1, 2, 3].map(() => h('div', { class: 'skeleton', style: { height: '104px' } })),
      ),
      skeletonCard(5),
    ),
    h('div', { class: 'stack' }, skeletonCard(4), skeletonCard(4)),
  );
}

export function renderDashboard(ctx) {
  const { account, meter, error } = ctx;
  if (!meter) return h('div');
  if (!account) {
    return h('div', {}, meterSwitcher(ctx, meter), error ? fullErrorCard(ctx) : dashboardSkeleton());
  }

  const threshold = meter.threshold ?? ctx.state.settings.threshold;
  const forecast = forecastBalance(account, { threshold });

  return h(
    'div',
    {},
    meterSwitcher(ctx, meter),
    ...noticeBanners(ctx),
    ...statusBanners(ctx, account),
    h(
      'div',
      { class: 'dash' },
      h(
        'div',
        { class: 'stack' },
        hero(ctx, account, meter, forecast),
        quickTiles(ctx, meter),
        stats(ctx, account, forecast),
        usageCard(ctx, account),
      ),
      h(
        'div',
        { class: 'stack' },
        nextSteps(ctx, account, forecast, meter),
        rechargeCard(ctx, account),
        detailsCard(ctx, account),
      ),
    ),
  );
}
