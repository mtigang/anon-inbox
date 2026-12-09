function sanitizeMarkup(markup) {
  if (!markup || typeof markup !== 'object') return markup;
  const out = {};
  if (markup.resize_keyboard != null) out.resize_keyboard = !!markup.resize_keyboard;
  if (markup.one_time_keyboard != null) out.one_time_keyboard = !!markup.one_time_keyboard;
  if (markup.remove_keyboard) {
    out.remove_keyboard = true;
    return out;
  }
  if (Array.isArray(markup.inline_keyboard)) {
    out.inline_keyboard = markup.inline_keyboard
      .map(function (row) {
        if (!Array.isArray(row)) return null;
        return row
          .map(function (b) {
            if (!b || typeof b !== 'object') return null;
            const nb = { text: String(b.text || '•') };
            if (b.callback_data != null) nb.callback_data = String(b.callback_data);
            if (b.style) {
              const st = String(b.style).toLowerCase();
              if (st === 'primary' || st === 'success' || st === 'danger') nb.style = st;
            }
            if (b.url) nb.url = String(b.url);
            return nb;
          })
          .filter(Boolean);
      })
      .filter(function (r) {
        return r && r.length;
      });
  }
  if (Array.isArray(markup.keyboard)) {
    out.keyboard = markup.keyboard.map(function (row) {
      return (row || []).map(function (b) {
        if (typeof b === 'string') return { text: b };
        const nb = { text: String((b && b.text) || '•') };
        // برخی کلاینت‌ها style روی KeyboardButton را نادیده می‌گیرند؛ اگر پشتیبانی شد سبز می‌ماند
        if (b && b.style) {
          const st = String(b.style).toLowerCase();
          if (st === 'primary' || st === 'success' || st === 'danger') nb.style = st;
        }
        return nb;
      });
    });
  }
  return out;
}

/** منوی اصلی کاربر — فقط کیبورد پایین (نه زیر پیام خوش‌آمد) */
export function userKeyboard() {
  return sanitizeMarkup({
    keyboard: [
      [
        { text: 'ارسال پیام', style: 'success' },
        { text: 'فال', style: 'success' },
      ],
    ],
    resize_keyboard: true,
  });
}

/** سازگاری با کدهای قبلی — همان منوی اصلی */
export function userStartInline() {
  return userKeyboard();
}

export function backKeyboard() {
  return sanitizeMarkup({
    keyboard: [[{ text: 'بازگشت' }]],
    resize_keyboard: true,
  });
}

export function ownerKeyboard(botOn) {
  const on = botOn !== false;
  return sanitizeMarkup({
    keyboard: [
      [{ text: 'پیام‌های خوانده‌نشده' }, { text: 'پیام‌های قبلی' }],
      [{ text: 'مشاهده کاربران' }, { text: 'جستجوی کاربر' }],
      [{ text: 'تنظیم پیام فال' }],
      [{ text: on ? 'خاموش کردن ربات' : 'روشن کردن ربات' }],
    ],
    resize_keyboard: true,
  });
}

export function messageActionsInline(msgId, userId) {
  return sanitizeMarkup({
    inline_keyboard: [
      [
        { text: 'مشاهده کاربر', callback_data: 'vu:' + userId, style: 'primary' },
        { text: 'پاسخ', callback_data: 'rp:' + msgId, style: 'success' },
      ],
      [{ text: 'خوانده شد', callback_data: 'rd:' + msgId, style: 'danger' }],
    ],
  });
}

export function backInline() {
  return sanitizeMarkup({
    inline_keyboard: [[{ text: 'بازگشت', callback_data: 'back', style: 'danger' }]],
  });
}

export { sanitizeMarkup };
