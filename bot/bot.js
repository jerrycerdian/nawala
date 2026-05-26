const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const TelegramBot = require('node-telegram-bot-api');
const axios = require('axios');

const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:4000';
const BOT_API_KEY = process.env.BOT_API_KEY;

if (!TOKEN) {
  console.error('❌ TELEGRAM_BOT_TOKEN tidak ditemukan di root .env');
  process.exit(1);
}
if (!BOT_API_KEY) {
  console.error('❌ BOT_API_KEY tidak ditemukan di root .env');
  process.exit(1);
}

const bot = new TelegramBot(TOKEN, { polling: true });

function escapeMarkdown(text) {
  return String(text || '').replace(/([_*\[\]()~`>#+\-=|{}.!])/g, '\\$1');
}

function formatResult(result) {
  const emojiMap = {
    BLOCKED_NAWALA: '🔴', POSSIBLY_BLOCKED: '🟠', DOMAIN_NOT_FOUND: '⚫', HTTP_INACCESSIBLE: '🟡', ACCESSIBLE: '🟢'
  };
  const labelMap = {
    BLOCKED_NAWALA: 'DIBLOKIR NAWALA', POSSIBLY_BLOCKED: 'KEMUNGKINAN DIBLOKIR', DOMAIN_NOT_FOUND: 'DOMAIN TIDAK DITEMUKAN', HTTP_INACCESSIBLE: 'TIDAK DAPAT DIAKSES', ACCESSIBLE: 'DAPAT DIAKSES'
  };
  const status = result.status || 'UNKNOWN';
  const hostname = escapeMarkdown(result.hostname || '-');
  let msg = `${emojiMap[status] || '❓'} *Hasil Pengecekan Nawala*\n\n`;
  msg += `🌐 *Domain:* \`${hostname}\`\n`;
  msg += `📊 *Status:* ${escapeMarkdown(labelMap[status] || status)}\n\n`;
  msg += `━━━━━━━━━━━━━━━\n🔍 *Detail DNS:*\n`;
  if (result.nawala?.success) msg += `• Nawala DNS: \`${escapeMarkdown(result.nawala.addresses.join(', '))}\`\n`;
  else msg += `• Nawala DNS: ❌ Gagal \\(${escapeMarkdown(result.nawala?.error || '-')}\\)\n`;
  if (result.google?.success) msg += `• Google DNS: \`${escapeMarkdown(result.google.addresses.join(', '))}\`\n`;
  else msg += `• Google DNS: ❌ Tidak ditemukan\n`;
  msg += `\n🌍 *HTTP:* `;
  if (result.http?.accessible) msg += `✅ ${escapeMarkdown((result.http.protocol || 'http').toUpperCase())} ${escapeMarkdown(String(result.http.statusCode))}\n`;
  else msg += `❌ Tidak bisa diakses\n`;
  return msg;
}

async function runCheck(input, retries = 2) {
  try {
    const response = await axios.post(`${API_BASE_URL}/api/check`, { input }, {
      timeout: 30000,
      headers: { 'x-bot-api-key': BOT_API_KEY }
    });
    return response.data;
  } catch (err) {
    const isTimeout = err.code === 'ECONNABORTED' || String(err.message || '').toLowerCase().includes('timeout');
    if (isTimeout && retries > 0) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      return runCheck(input, retries - 1);
    }
    throw err;
  }
}

bot.onText(/\/start/, async (msg) => {
  const name = msg.from?.first_name || 'User';
  await bot.sendMessage(msg.chat.id,
    `👋 Halo *${escapeMarkdown(name)}*\\!\n\nSelamat datang di *Nawala Checker Bot* 🇮🇩\n\n` +
    `📌 *Cara penggunaan:*\n• \`/cek reddit.com\`\n• \`/cekmulti reddit.com example.com\`\n• Kirim URL/domain langsung\n\nKetik /help untuk bantuan\\.`,
    { parse_mode: 'MarkdownV2' });
});

bot.onText(/\/help/, async (msg) => {
  await bot.sendMessage(msg.chat.id,
    `📖 *Bantuan Nawala Checker Bot*\n\n*Perintah:*\n• \`/cek domain.com\` — cek satu domain\n• \`/cekmulti d1.com d2.com\` — cek beberapa domain \\(maks 5\\)\n• \`/start\`\n• \`/help\`\n`,
    { parse_mode: 'MarkdownV2' });
});

bot.onText(/\/cek (.+)/, async (msg, match) => {
  const chatId = msg.chat.id;
  const input = match[1].trim();
  const loading = await bot.sendMessage(chatId, `🔄 Mengecek \`${escapeMarkdown(input)}\`\\.\\.\\.`, { parse_mode: 'MarkdownV2' });
  try {
    const result = await runCheck(input);
    await bot.editMessageText(formatResult(result), { chat_id: chatId, message_id: loading.message_id, parse_mode: 'MarkdownV2' });
  } catch (err) {
    await bot.editMessageText(`❌ Error: ${escapeMarkdown(err.response?.data?.error || err.message)}`, { chat_id: chatId, message_id: loading.message_id, parse_mode: 'MarkdownV2' });
  }
});

bot.onText(/\/cekmulti (.+)/, async (msg, match) => {
  const chatId = msg.chat.id;
  const inputs = match[1].trim().split(/\s+/).slice(0, 5);
  const loading = await bot.sendMessage(chatId, `🔄 Mengecek ${inputs.length} domain\\.\\.\\.`, { parse_mode: 'MarkdownV2' });
  try {
    const results = await Promise.all(inputs.map((i) => runCheck(i)));
    let response = `📋 *Hasil Cek ${results.length} Domain:*\n\n`;
    const icons = { ACCESSIBLE: '🟢', BLOCKED_NAWALA: '🔴', DOMAIN_NOT_FOUND: '⚫', POSSIBLY_BLOCKED: '🟠', HTTP_INACCESSIBLE: '🟡' };
    for (const r of results) response += `${icons[r.status] || '❓'} \`${escapeMarkdown(r.hostname)}\` — ${escapeMarkdown(r.status.replace(/_/g, ' '))}\n`;
    await bot.editMessageText(response, { chat_id: chatId, message_id: loading.message_id, parse_mode: 'MarkdownV2' });
  } catch (err) {
    await bot.editMessageText(`❌ Error: ${escapeMarkdown(err.message)}`, { chat_id: chatId, message_id: loading.message_id, parse_mode: 'MarkdownV2' });
  }
});

bot.on('message', async (msg) => {
  if (!msg.text || msg.text.startsWith('/')) return;
  const text = msg.text.trim();
  if (!/^(https?:\/\/)?([\w-]+\.)+[\w]{2,}(\/.*)?$/i.test(text)) return;
  const chatId = msg.chat.id;
  const loading = await bot.sendMessage(chatId, `🔄 Mengecek \`${escapeMarkdown(text)}\`\\.\\.\\.`, { parse_mode: 'MarkdownV2' });
  try {
    const result = await runCheck(text);
    await bot.editMessageText(formatResult(result), { chat_id: chatId, message_id: loading.message_id, parse_mode: 'MarkdownV2' });
  } catch (err) {
    await bot.editMessageText(`❌ Error: ${escapeMarkdown(err.response?.data?.error || err.message)}`, { chat_id: chatId, message_id: loading.message_id, parse_mode: 'MarkdownV2' });
  }
});

bot.on('polling_error', (err) => { console.error('Polling error:', err?.message || err); });
console.log('🤖 Nawala Checker Bot berjalan...');
