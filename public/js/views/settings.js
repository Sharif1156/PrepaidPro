import { customToneName, saveCustomTone, clearCustomTone, ALARM_PRESETS } from '../lib/alarm.js';
import { h, icon, card, openModal, closeModal, toast, download } from '../ui.js';
import { updateSettings, clearAll, exportAll, importAll } from '../state.js';
import { formatMoney, formatDate } from '../format.js';
import { languages } from '../i18n.js';
import { applyWelcomeColor, colorSwatches } from '../lib/welcomecolor.js';
import { getDescoAuth, descoLogout } from '../api.js';

function settingRow({ label, desc, control }) {
  return h(
    'div',
    { class: 'setting-row' },
    h('div', {}, h('p', { class: 'label' }, label), desc ? h('p', { class: 'desc' }, desc) : null),
    h('div', { class: 'control' }, control),
  );
}

function segmented(options, current, onSelect) {
  return h(
    'div',
    { class: 'segmented', role: 'group' },
    ...options.map((option) =>
      h(
        'button',
        {
          type: 'button',
          'aria-pressed': current === option.id ? 'true' : 'false',
          onclick: () => onSelect(option.id),
        },
        option.label,
      ),
    ),
  );
}

/** Video logos (data:video/...) are shown muted and looping; images as before. */
function logoPreview(src) {
  const style = { width: '56px', height: '56px', borderRadius: '14px', objectFit: 'cover' };
  return src.startsWith('data:video/')
    ? h('video', { src, muted: true, loop: true, autoplay: true, playsinline: true, style })
    : h('img', { src, alt: '', width: 56, height: 56, style });
}

/** The longest video the person allowed for the logo: 5, 10 or 15 seconds. */
function logoSeconds(settings) {
  return [5, 10, 15].includes(settings.logoSeconds) ? settings.logoSeconds : 15;
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function videoLength(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(video.duration);
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('unreadable'));
    };
    video.src = url;
  });
}

export function renderSettings(ctx) {
  const { t, lang, state } = ctx;
  const settings = state.settings;
  const demoMode = Boolean(ctx.serverConfig?.demoMode);
  const version = ctx.serverConfig?.version || '1.0.0';

  const auth = getDescoAuth();
  const descoCard = card({
    title: t('dlogin.title'),
    subtitle: auth ? t('dlogin.signedInAs', { user: auth.username }) : t('dlogin.subtitle'),
    body: h(
      'div',
      { class: 'row' },
      auth
        ? h(
            'button',
            {
              class: 'btn',
              type: 'button',
              onclick: async () => {
                await descoLogout();
                toast(t('dlogin.signedOut'));
                ctx.afterSignOut();
              },
            },
            t('dlogin.signOut'),
          )
        : h('button', { class: 'btn primary', type: 'button', onclick: () => ctx.navigate('desco-login') }, t('dlogin.signIn')),
    ),
  });

  const logoInput = h('input', { type: 'file', accept: 'image/*,video/mp4,video/webm', hidden: true, id: 'logoInput' });
  logoInput.addEventListener('change', async () => {
    const file = logoInput.files?.[0];
    logoInput.value = '';
    if (!file) return;
    if (file.type.startsWith('video/')) {
      try {
        if (file.size > 1_500_000) throw new Error('too large');
        const seconds = await videoLength(file);
        const limit = logoSeconds(ctx.state.settings);
        if (!(seconds > 0 && seconds <= limit + 0.5)) throw new Error('too long');
        const logo = await readAsDataUrl(file);
        updateSettings({ logo });
        toast(t('settings.logoSaved'));
        ctx.renderChrome();
        ctx.renderView();
      } catch {
        toast(t('settings.logoVideoLimit', { sec: logoSeconds(ctx.state.settings) }), '', { type: 'error' });
      }
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const size = 128;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const g = canvas.getContext('2d');
      const side = Math.min(bitmap.width, bitmap.height); // centre-crop to a square
      g.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
      const logo = canvas.toDataURL('image/png');
      if (logo.length > 80_000) throw new Error('too large');
      updateSettings({ logo });
      toast(t('settings.logoSaved'));
      ctx.renderChrome();
      ctx.renderView();
    } catch {
      toast(t('settings.logoFailed'), '', { type: 'error' });
    }
  });
  const logoCard = card({
    title: t('settings.logoTitle'),
    subtitle: t('settings.logoDesc'),
    body: h(
      'div',
      { class: 'row', style: { alignItems: 'center', gap: '14px' } },
      settings.logo
        ? logoPreview(settings.logo)
        : h('span', { class: 'empty-art', style: { width: '56px', height: '56px' } }, icon('image', { size: 24 })),
      logoInput,
      h('button', { class: 'btn', type: 'button', onclick: () => logoInput.click() }, icon('image', { size: 16 }), t('settings.logoChoose')),
      h(
        'div',
        { class: 'stack', style: { gap: '6px', width: '100%' } },
        h('span', { class: 'muted small' }, t('settings.logoLength')),
        segmented(
          [5, 10, 15].map((sec) => ({ id: sec, label: `${sec}s` })),
          logoSeconds(settings),
          (sec) => {
            updateSettings({ logoSeconds: sec });
            ctx.renderView();
          },
        ),
      ),
      settings.logo
        ? h(
            'button',
            {
              class: 'btn ghost',
              type: 'button',
              onclick: () => {
                updateSettings({ logo: '' });
                ctx.renderChrome();
                ctx.renderView();
              },
            },
            t('settings.logoRemove'),
          )
        : null,
    ),
  });

  const colorCard = card({
    title: t('settings.colorTitle'),
    subtitle: t('settings.colorDesc'),
    body: h(
      'div',
      { class: 'stack' },
      colorSwatches(
        h,
        settings.welcomeColor || '',
        (hex) => {
          updateSettings({ welcomeColor: hex });
          applyWelcomeColor(hex);
          ctx.renderView();
        },
        t('settings.colorTitle'),
      ),
      settings.welcomeColor
        ? h(
            'button',
            {
              class: 'btn ghost',
              type: 'button',
              onclick: () => {
                updateSettings({ welcomeColor: '' });
                applyWelcomeColor('');
                ctx.renderView();
              },
            },
            t('settings.colorReset'),
          )
        : null,
    ),
  });

  const languageCard = card({
    title: t('settings.appearance'),
    subtitle: t('settings.themeDesc'),
    body: h(
      'div',
      { class: 'stack', style: { gap: '0' } },
      settingRow({
        label: t('settings.language'),
        desc: t('settings.languageDesc'),
        control: segmented(
          languages.map((language) => ({ id: language.id, label: language.native })),
          settings.lang,
          (id) => {
            ctx.setLanguage(id);
            toast(t('common.save'), '');
          },
        ),
      }),
      settingRow({
        label: t('settings.theme'),
        desc: t('settings.themeDesc'),
        control: segmented(
          [
            { id: 'dark', label: t('settings.dark') },
            { id: 'light', label: t('settings.light') },
            { id: 'classic', label: t('settings.classic') },
          ],
          settings.theme,
          (id) => ctx.setTheme(id),
        ),
      }),
    ),
  });

  const thresholdInput = h('input', {
    class: 'input',
    type: 'number',
    min: '0',
    step: '50',
    value: String(settings.threshold),
    style: { width: '130px' },
    'aria-label': t('settings.threshold'),
  });

  const notificationsSwitch = h('input', {
    type: 'checkbox',
    checked: settings.notifications,
    onchange: async (event) => {
      if (event.target.checked) {
        const granted = await ctx.requestNotifications();
        if (!granted) {
          event.target.checked = false;
          return;
        }
        updateSettings({ notifications: true });
        ctx.renderView(); // show the "send test" button
      } else {
        updateSettings({ notifications: false });
        toast(t('settings.notificationsOff'));
      }
    },
  });

  const soundSwitch = h('input', {
    type: 'checkbox',
    checked: settings.alarmSound !== false,
    onchange: (event) => {
      updateSettings({ alarmSound: event.target.checked });
      if (event.target.checked) ctx.testAlarm();
    },
  });

  const toneInput = h('input', {
    type: 'file',
    accept: 'audio/*',
    hidden: true,
    onchange: async (event) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      try {
        await saveCustomTone(file);
        updateSettings({ alarmTone: 'custom' });
        toast(t('settings.toneSaved'), file.name);
        ctx.testAlarm('custom');
        ctx.renderView();
      } catch {
        toast(t('settings.toneFailed'), t('settings.toneFailedHelp'), { type: 'error', timeout: 7000 });
      }
    },
  });
  const toneName = customToneName();

  const alarmEntries = state.meters
    .filter((meter) => !meter.demo && settings.alarms?.[meter.id])
    .map((meter) => ({ meter, entry: settings.alarms[meter.id] }));

  const activeAlarms = alarmEntries.length
    ? h(
        'div',
        { class: 'stack', style: { gap: '8px', padding: '12px 0 2px' } },
        h('p', { class: 'label' }, t('settings.alarmActive')),
        ...alarmEntries.map(({ meter, entry }) => {
          const minutes = Math.max(0, Math.ceil((entry.nextAt - Date.now()) / 60000));
          return h(
            'div',
            { class: 'row', style: { justifyContent: 'space-between', gap: '12px' } },
            h(
              'div',
              {},
              h('p', { class: 'list-title' }, meter.label || `${meter.provider.toUpperCase()} ${meter.accountNo}`),
              h(
                'p',
                { class: 'list-sub' },
                entry.muted
                  ? t('settings.alarmMuted')
                  : t('settings.alarmNext', { min: minutes, count: entry.count }),
              ),
            ),
            entry.muted
              ? null
              : h('button', { class: 'btn sm', type: 'button', onclick: () => ctx.stopAlarm(meter.id) }, t('settings.alarmStop')),
          );
        }),
      )
    : null;

  const alertsCard = card({
    title: t('settings.alerts'),
    subtitle: t('settings.savePrefs'),
    body: h(
      'div',
      { class: 'stack', style: { gap: '0' } },
      settingRow({
        label: t('settings.threshold'),
        desc: t('settings.thresholdDesc'),
        control: h(
          'div',
          { class: 'input-group' },
          thresholdInput,
          h(
            'button',
            {
              class: 'btn sm primary',
              type: 'button',
              onclick: () => {
                const value = Number(thresholdInput.value);
                if (!Number.isFinite(value) || value < 0) return;
                updateSettings({ threshold: value });
                ctx.renderChrome();
                ctx.renderView();
                toast(t('common.save'), t('settings.notifThreshold', { amount: formatMoney(value, lang) }));
              },
            },
            t('common.save'),
          ),
        ),
      }),
      settingRow({
        label: t('settings.notifications'),
        desc: t('settings.notificationsDesc'),
        control: h(
          'div',
          { class: 'row', style: { gap: '10px', flexWrap: 'wrap', justifyContent: 'flex-end' } },
          settings.notifications
            ? h(
                'button',
                { class: 'btn sm', type: 'button', onclick: () => ctx.sendTestNotification() },
                t('settings.notificationTest'),
              )
            : null,
          h('label', { class: 'switch' }, notificationsSwitch, h('span', { class: 'track' })),
        ),
      }),
      settingRow({
        label: t('settings.alarmSound'),
        desc: t('settings.alarmSoundDesc'),
        control: h(
          'div',
          { class: 'row', style: { gap: '10px', flexWrap: 'wrap', justifyContent: 'flex-end' } },
          h('button', { class: 'btn sm', type: 'button', onclick: () => ctx.testAlarm() }, t('settings.alarmTest')),
          h('label', { class: 'switch' }, soundSwitch, h('span', { class: 'track' })),
        ),
      }),
      settingRow({
        label: t('settings.toneCustom'),
        desc: toneName ? t('settings.toneCurrent', { name: toneName }) : t('settings.toneCustomDesc'),
        control: h(
          'div',
          { class: 'row', style: { gap: '10px', flexWrap: 'wrap', justifyContent: 'flex-end' } },
          toneInput,
          h('button', { class: 'btn sm', type: 'button', onclick: () => toneInput.click() }, t('settings.toneChoose')),
          toneName
            ? h('button', { class: 'btn sm', type: 'button', onclick: () => {
                clearCustomTone();
                if (settings.alarmTone === 'custom') updateSettings({ alarmTone: 'siren' });
                toast(t('settings.toneRemoved'));
                ctx.renderView();
              } }, t('settings.toneRemove'))
            : null,
        ),
      }),
      h(
        'div',
        { class: 'tone-list', role: 'radiogroup', 'aria-label': t('settings.tonePick') },
        ...ALARM_PRESETS.map((preset) =>
          h(
            'div',
            { class: `tone-row ${settings.alarmTone === preset.id ? 'on' : ''}` },
            h(
              'button',
              {
                type: 'button',
                class: 'tone-name',
                role: 'radio',
                'aria-checked': String(settings.alarmTone === preset.id),
                onclick: () => {
                  updateSettings({ alarmTone: preset.id });
                  ctx.testAlarm(preset.id);
                  ctx.renderView();
                },
              },
              h('span', { class: 'tone-dot' }),
              t(preset.nameKey),
            ),
            h(
              'button',
              { type: 'button', class: 'tone-preview', 'aria-label': t('settings.tonePreview'), onclick: () => ctx.testAlarm(preset.id) },
              icon('play', { size: 14 }),
            ),
          ),
        ),
        h(
          'div',
          { class: `tone-row ${settings.alarmTone === 'custom' ? 'on' : ''}` },
          h(
            'button',
            {
              type: 'button',
              class: 'tone-name',
              role: 'radio',
              'aria-checked': String(settings.alarmTone === 'custom'),
              disabled: !toneName,
              onclick: () => {
                if (!toneName) return;
                updateSettings({ alarmTone: 'custom' });
                ctx.testAlarm('custom');
                ctx.renderView();
              },
            },
            h('span', { class: 'tone-dot' }),
            toneName ? t('settings.toneCurrent', { name: toneName }) : t('settings.toneCustomDesc'),
          ),
          toneName ? h('button', { type: 'button', class: 'tone-preview', 'aria-label': t('settings.tonePreview'), onclick: () => ctx.testAlarm('custom') }, icon('play', { size: 14 })) : null,
        ),
      ),
      activeAlarms,
    ),
    footer: h(
      'div',
      { class: 'row', style: { justifyContent: 'space-between' } },
      h('span', {}, t('settings.notifThreshold', { amount: formatMoney(settings.threshold, lang) })),
      settings.lastNotifiedAt
        ? h('span', { class: 'faint' }, `${t('common.updated')} ${formatDate(settings.lastNotifiedAt, lang, { short: true, withTime: true })}`)
        : null,
    ),
  });

  const metersList = state.meters.length
    ? h(
        'div',
        { class: 'list' },
        ...state.meters.map((meter) =>
          h(
            'div',
            { class: 'list-row' },
            h('span', { class: 'list-icon' }, icon('meter', { size: 16 })),
            h(
              'div',
              { class: 'list-main' },
              h('p', { class: 'list-title' }, meter.label || `${meter.provider.toUpperCase()} ${meter.accountNo}`),
              h(
                'p',
                { class: 'list-sub' },
                `${meter.provider.toUpperCase()} · ${meter.accountNo}`,
                meter.demo ? h('span', { class: 'badge demo' }, t('common.demo')) : null,
              ),
            ),
            h(
              'button',
              {
                class: 'btn sm ghost',
                type: 'button',
                'aria-label': t('meters.remove'),
                // Same confirm + cleanup path as the Meters page, so the
                // dashboard never keeps showing a meter that was removed.
                onclick: () => ctx.confirmRemoveMeter(meter),
              },
              icon('trash', { size: 14 }),
            ),
          ),
        ),
      )
    : h('p', { class: 'muted small' }, t('meters.empty.body'));

  const importInput = h('input', {
    type: 'file',
    accept: 'application/json,.json',
    hidden: true,
    onchange: async (event) => {
      const file = event.target.files?.[0];
      event.target.value = ''; // allow picking the same file again
      if (!file) return;
      try {
        if (file.size > 2 * 1024 * 1024) throw new Error('INVALID_BACKUP');
        const result = importAll(await file.text());
        const settingsNow = ctx.state.settings;
        ctx.setTheme(settingsNow.theme);
        ctx.setLanguage(settingsNow.lang);
        toast(
          t('settings.importDone'),
          t('settings.importSummary', { added: result.added, skipped: result.skipped }),
        );
        // A first meter may have arrived: fetch its balance.
        if (ctx.meter && !ctx.account) ctx.loadActive();
        ctx.renderChrome();
        ctx.renderView();
      } catch {
        toast(t('settings.importFailed'), t('settings.importFailedHelp'), { type: 'error', timeout: 7000 });
      }
    },
  });

  const dataCard = card({
    title: t('settings.data'),
    subtitle: t('settings.privacyDesc'),
    badge: h('span', { class: 'badge' }, icon('shield', { size: 11 }), 'Local only'),
    body: h(
      'div',
      { class: 'stack', style: { gap: '16px' } },
      h('div', {}, h('p', { class: 'setting-row', style: { padding: '0 0 10px', border: '0' } }, h('span', { class: 'label' }, t('settings.meters')), h('span', { class: 'badge' }, t('meters.count', { count: state.meters.length })))),
      metersList,
      h(
        'div',
        { class: 'row' },
        h(
          'button',
          {
            class: 'btn',
            type: 'button',
            onclick: () => {
              download(`prepaidpro-backup-${new Date().toISOString().slice(0, 10)}.json`, exportAll());
              toast(t('common.export'), 'prepaidpro-backup.json');
            },
          },
          icon('download', { size: 16 }),
          t('settings.export'),
        ),
        importInput,
        h(
          'button',
          { class: 'btn', type: 'button', onclick: () => importInput.click() },
          icon('download', { size: 16, className: 'flip-v' }),
          t('settings.import'),
        ),
        h(
          'button',
          {
            class: 'btn danger',
            type: 'button',
            onclick: () => {
              openModal({
                title: t('settings.deleteAll'),
                subtitle: t('settings.deleteAllDesc'),
                body: h('div', { class: 'alert danger' }, icon('alert', { size: 18 }), h('div', {}, t('settings.deleteConfirm'))),
                footer: [
                  h('button', { class: 'btn ghost', type: 'button', onclick: closeModal }, t('common.cancel')),
                  h(
                    'button',
                    {
                      class: 'btn danger',
                      type: 'button',
                      onclick: () => {
                        clearAll();
                        closeModal();
                        ctx.navigate('dashboard');
                        ctx.renderChrome();
                        ctx.renderView();
                        toast(t('settings.cleared'));
                      },
                    },
                    t('settings.deleteAll'),
                  ),
                ],
              });
            },
          },
          icon('trash', { size: 16 }),
          t('settings.deleteAll'),
        ),
      ),
    ),
    footer: t('settings.exportDesc'),
  });

  const aboutCard = card({
    title: t('settings.about'),
    subtitle: t('settings.aboutBody'),
    body: h(
      'div',
      { class: 'stack', style: { gap: '14px' } },
      h(
        'div',
        { class: 'kv' },
        h('div', { class: 'kv-item' }, h('dt', {}, t('settings.version')), h('dd', {}, version)),
        h(
          'div',
          { class: 'kv-item' },
          h('dt', {}, t('settings.api')),
          h('dd', {}, demoMode ? 'Demo' : t('settings.liveActive')),
        ),
        h(
          'div',
          { class: 'kv-item' },
          h('dt', {}, t('settings.openSource')),
          h(
            'dd',
            {},
            h(
              'a',
              { class: 'ghost-link', style: { padding: 0 }, href: 'https://github.com/Sharif1156/PrepaidPro', target: '_blank', rel: 'noreferrer noopener' },
              'github.com/Sharif1156/PrepaidPro',
              icon('external', { size: 12 }),
            ),
          ),
        ),
        h(
          'div',
          { class: 'kv-item' },
          h('dt', {}, t('settings.privacy')),
          h('dd', {}, h('span', { class: 'small muted' }, t('settings.privacyDesc'))),
        ),
      ),
      h(
        'div',
        { class: 'alert warn' },
        icon('alert', { size: 18 }),
        h('div', {}, h('strong', {}, t('settings.disclaimer')), t('settings.disclaimerBody')),
      ),
    ),
    footer: h(
      'div',
      { class: 'row', style: { justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' } },
      h(
        'a',
        { class: 'ghost-link', href: 'https://github.com/Sharif1156/PrepaidPro', target: '_blank', rel: 'noreferrer noopener' },
        icon('external', { size: 14 }),
        `Open source · MIT · ${new Date().getFullYear()}`,
      ),
      h('span', { class: 'faint' }, 'Made for DESCO & NESCO customers'),
    ),
  });

  return h(
    'div',
    { class: 'stack' },
    demoMode ? null : descoCard,
    logoCard,
    colorCard,
    h('div', { class: 'grid cols-2', style: { alignItems: 'start' } }, languageCard, alertsCard),
    dataCard,
    aboutCard,
  );
}
