import { api, db } from 'sdk';
import { users, messages, settings } from 'schema';
import { eq, desc, sql, and } from 'sdk/db';
import { OWNER_IDS, isOwner } from 'lib/config';

export async function settingGet(key, fallback) {
  try {
    const rows = (await db.select().from(settings).where(eq(settings.key, key)).limit(1).all()) || [];
    if (rows[0] && rows[0].value != null) return String(rows[0].value);
  } catch (_e) {}
  return fallback != null ? String(fallback) : '';
}

export async function settingSet(key, value) {
  const k = String(key);
  const v = String(value);
  try {
    await db.insert(settings).values({ key: k, value: v }).run();
  } catch (_e) {
    try {
      await db.update(settings).set({ value: v }).where(eq(settings.key, k)).run();
    } catch (e2) {
      console.error('settingSet', e2);
    }
  }
}

export async function isBotOn() {
  return (await settingGet('bot_enabled', '1')) !== '0';
}

export async function setBotOn(on) {
  await settingSet('bot_enabled', on ? '1' : '0');
}

export async function upsertUser(from) {
  if (!from || !from.id) return;
  const uid = Number(from.id);
  const row = {
    userId: uid,
    username: from.username ? String(from.username) : null,
    firstName: from.first_name ? String(from.first_name) : null,
    lastName: from.last_name ? String(from.last_name) : null,
    started: 1,
    lastSeen: new Date(),
  };
  if (isOwner(uid)) row.role = 'owner';
  try {
    const existing = (await db.select().from(users).where(eq(users.userId, uid)).limit(1).all()) || [];
    if (existing[0]) {
      await db
        .update(users)
        .set({
          username: row.username,
          firstName: row.firstName,
          lastName: row.lastName,
          started: 1,
          lastSeen: row.lastSeen,
          role: isOwner(uid) ? 'owner' : existing[0].role || 'user',
        })
        .where(eq(users.userId, uid))
        .run();
    } else {
      await db
        .insert(users)
        .values({
          userId: uid,
          username: row.username,
          firstName: row.firstName,
          lastName: row.lastName,
          role: isOwner(uid) ? 'owner' : 'user',
          started: 1,
        })
        .run();
    }
  } catch (e) {
    console.error('upsertUser', e);
  }
}

export async function getUser(userId) {
  try {
    const rows = (await db.select().from(users).where(eq(users.userId, Number(userId))).limit(1).all()) || [];
    return rows[0] || null;
  } catch (_e) {
    return null;
  }
}

export async function findUserByUsername(uname) {
  const u = String(uname || '')
    .replace(/^@/, '')
    .toLowerCase()
    .trim();
  if (!u) return null;
  try {
    const all = (await db.select().from(users).orderBy(desc(users.lastSeen)).limit(5000).all()) || [];
    return all.find(function (r) {
      return String(r.username || '').toLowerCase() === u;
    }) || null;
  } catch (_e) {
    return null;
  }
}

export async function listRecentUsers(limit) {
  const lim = Math.min(Number(limit) || 10, 30);
  try {
    return (
      (await db.select().from(users).orderBy(desc(users.lastSeen)).limit(lim).all()) || []
    );
  } catch (_e) {
    return [];
  }
}

export async function saveMessage(userId, content) {
  try {
    const ins = await db.insert(messages).values({
      userId: Number(userId),
      content: String(content || ''),
      status: 'unread',
    });
    let id = ins && (ins.lastInsertRowid || ins.insertId || ins.id);
    if (!id) {
      const rows =
        (await db
          .select()
          .from(messages)
          .where(eq(messages.userId, Number(userId)))
          .orderBy(desc(messages.id))
          .limit(1)
          .all()) || [];
      id = rows[0] && rows[0].id;
    }
    return Number(id) || null;
  } catch (e) {
    console.error('saveMessage', e);
    return null;
  }
}

export async function getMessage(id) {
  try {
    const rows = (await db.select().from(messages).where(eq(messages.id, Number(id))).limit(1).all()) || [];
    return rows[0] || null;
  } catch (_e) {
    return null;
  }
}

export async function listUnread(limit) {
  const lim = Math.min(Number(limit) || 20, 40);
  try {
    const rows =
      (await db
        .select()
        .from(messages)
        .where(eq(messages.status, 'unread'))
        .orderBy(desc(messages.id))
        .limit(lim)
        .all()) || [];
    if (rows.length) return rows;
  } catch (e) {
    console.error('listUnread where', e);
  }
  // fallback: آخرین‌ها و فیلتر در حافظه
  try {
    const all =
      (await db.select().from(messages).orderBy(desc(messages.id)).limit(80).all()) || [];
    return all
      .filter(function (r) {
        return String(r.status || '') === 'unread';
      })
      .slice(0, lim);
  } catch (e2) {
    console.error('listUnread fallback', e2);
    return [];
  }
}

export async function listPrevious(limit) {
  const lim = Math.min(Number(limit) || 20, 40);
  try {
    const all =
      (await db.select().from(messages).orderBy(desc(messages.id)).limit(Math.max(lim * 3, 40)).all()) ||
      [];
    return all
      .filter(function (r) {
        return String(r.status || '') !== 'unread';
      })
      .slice(0, lim);
  } catch (e) {
    console.error('listPrevious', e);
    return [];
  }
}

export async function markRead(id) {
  try {
    await db
      .update(messages)
      .set({ status: 'read', readAt: new Date() })
      .where(eq(messages.id, Number(id)))
      .run();
  } catch (e) {
    console.error('markRead', e);
  }
}

export async function setReplied(id, replyText) {
  try {
    await db
      .update(messages)
      .set({ status: 'replied', ownerReply: String(replyText || ''), readAt: new Date() })
      .where(eq(messages.id, Number(id)))
      .run();
  } catch (e) {
    console.error('setReplied', e);
  }
}

export async function notifyOwners(text, extra) {
  for (const oid of OWNER_IDS) {
    try {
      await api.sendMessage({
        chat_id: Number(oid),
        text: String(text || ''),
        ...(extra || {}),
      });
    } catch (e) {
      console.error('notifyOwners', oid, e);
    }
  }
}

export function uidOf(row) {
  if (!row) return 0;
  return Number(row.userId != null ? row.userId : row.user_id) || 0;
}

export function nameOf(u) {
  if (!u) return '—';
  return [u.firstName || u.first_name, u.lastName || u.last_name].filter(Boolean).join(' ') || '—';
}

export function formatUserCard(u) {
  if (!u) return 'کاربر یافت نشد.';
  const name = nameOf(u);
  const un = u.username ? '@' + String(u.username).replace(/^@/, '') : 'ندارد';
  const id = uidOf(u);
  return (
    'پروفایل کاربر\n\n' +
    'نام: ' +
    name +
    '\nیوزرنیم: ' +
    un +
    '\nآیدی عددی: ' +
    id +
    '\nنقش: ' +
    (u.role || 'user')
  );
}

const INFO_MSG_KEY = 'info_button_message';

/** ذخیره پیام اطلاعات با حفظ entities (بولد، نقل‌قول، ایموجی پرمیوم و ...) */
export async function setInfoButtonMessage(text, entities) {
  const payload = {
    text: String(text || ''),
    entities: Array.isArray(entities) ? entities.map(sanitizeEntity).filter(Boolean) : [],
    updatedAt: Date.now(),
  };
  const val = JSON.stringify(payload);
  try {
    await db.insert(settings).values({ key: INFO_MSG_KEY, value: val }).run();
  } catch (_e) {
    try {
      await db.update(settings).set({ value: val }).where(eq(settings.key, INFO_MSG_KEY)).run();
    } catch (e2) {
      console.error('setInfoButtonMessage', e2);
      throw e2;
    }
  }
  return payload;
}

export async function getInfoButtonMessage() {
  try {
    const rows =
      (await db.select().from(settings).where(eq(settings.key, INFO_MSG_KEY)).limit(1).all()) || [];
    if (!rows[0] || !rows[0].value) return null;
    const parsed = JSON.parse(String(rows[0].value));
    if (!parsed || !parsed.text) return null;
    return {
      text: String(parsed.text),
      entities: Array.isArray(parsed.entities) ? parsed.entities.map(sanitizeEntity).filter(Boolean) : [],
    };
  } catch (_e) {
    return null;
  }
}

function sanitizeEntity(e) {
  if (!e || typeof e !== 'object') return null;
  const type = String(e.type || '');
  const offset = Number(e.offset);
  const length = Number(e.length);
  if (!type || !Number.isFinite(offset) || !Number.isFinite(length) || length <= 0) return null;
  const out = { type, offset, length };
  if (e.url) out.url = String(e.url);
  if (e.language) out.language = String(e.language);
  if (e.custom_emoji_id != null) out.custom_emoji_id = String(e.custom_emoji_id);
  // Telegram may send customEmojiId in camelCase from some SDKs
  if (e.customEmojiId != null) out.custom_emoji_id = String(e.customEmojiId);
  if (e.user && typeof e.user === 'object' && e.user.id != null) {
    out.user = { id: Number(e.user.id) };
  }
  return out;
}

/** ارسال پیام ذخیره‌شده با همان قالب entities */
export async function sendInfoButtonMessage(api, chatId) {
  const msg = await getInfoButtonMessage();
  if (!msg || !msg.text) {
    await api.sendMessage({
      chat_id: chatId,
      text: 'هنوز پیامی برای این دکمه تنظیم نشده است.',
    });
    return false;
  }
  const payload = {
    chat_id: chatId,
    text: String(msg.text).slice(0, 4096),
    disable_web_page_preview: true,
  };
  if (msg.entities && msg.entities.length) {
    payload.entities = msg.entities;
  }
  await api.sendMessage(payload);
  return true;
}


/** file_id عکس پروفایل ربات (کش در settings) */
export async function getBotPhotoFileId() {
  try {
    const cached = await settingGet('bot_photo_file_id', '');
    if (cached) return cached;
  } catch (_e) {}
  try {
    const me = await api.getMe();
    const botId = me && (me.id || me.user_id);
    if (!botId) return null;
    const photos = await api.getUserProfilePhotos({ user_id: Number(botId), limit: 1 });
    const groups = (photos && photos.photos) || [];
    if (!groups.length) return null;
    const sizes = groups[0] || [];
    if (!sizes.length) return null;
    const best = sizes[sizes.length - 1];
    const fileId = best && best.file_id;
    if (fileId) {
      try {
        await settingSet('bot_photo_file_id', String(fileId));
      } catch (_e) {}
    }
    return fileId || null;
  } catch (e) {
    console.error('getBotPhotoFileId', e);
    return null;
  }
}

/** اطلاع به مالک‌ها: فقط عکس ربات + کپشن متن کاربر (بدون آیدی/نام) */
export async function notifyOwnersAnonymous(userText, mid, userId) {
  const caption = String(userText || '').slice(0, 1024);
  const photoId = await getBotPhotoFileId();
  const markup = null; // set by caller if needed
  for (const oid of OWNER_IDS) {
    try {
      if (photoId) {
        await api.sendPhoto({
          chat_id: Number(oid),
          photo: photoId,
          caption,
        });
      } else {
        await api.sendMessage({
          chat_id: Number(oid),
          text: caption || 'پیام خالی',
        });
      }
    } catch (e) {
      console.error('notifyOwnersAnonymous', oid, e);
    }
  }
}
