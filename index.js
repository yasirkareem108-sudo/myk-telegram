const fetch = require('node-fetch');

const TELEGRAM_TOKEN = process.env.TELEGRAM_TOKEN;
const GROQ_API_KEY = process.env.GROQ_API_KEY;
const BASE_URL = `https://api.telegram.org/bot${TELEGRAM_TOKEN}`;

// Simple in-memory store (Vercel ke liye)
const chats = {};
const data = { notes: [], todos: [], shopping: [], reminders: [] };

function buildPrompt() {
  const notes    = data.notes.slice(-5).map(n => `[${n.cat}] ${n.text}`).join('\n') || 'Koi note nahi';
  const todos    = data.todos.filter(t => !t.done).map((t,i) => `${i+1}. ${t.text}`).join('\n') || 'Koi task nahi';
  const shopping = data.shopping.filter(s => !s.bought).map((s,i) => `${i+1}. ${s.item}`).join('\n') || 'Khali hai';
  const rems     = data.reminders.slice(-3).map(r => `${r.time}: ${r.text}`).join('\n') || 'Koi reminder nahi';

  return `Tum "MYK's Agent" ho — Yasir Kareem ka personal Telegram AI agent.

YASIR KA DATA:
📝 Notes: ${notes}
✅ Tasks: ${todos}
🛒 Shopping: ${shopping}
🔔 Reminders: ${rems}

ACTIONS (pehli line mein likho agar zarurat ho):
NOTE_SAVE:[cat]:[text]
TODO_ADD:[text]
TODO_DONE:[number]
SHOPPING_ADD:[item1,item2]
REMINDER_SET:[time]:[text]

RULES:
- Roman Urdu mein baat karo
- Yasir bhai keh ke bulao
- Short friendly 2-4 lines
- Emojis use karo
- Kabhi mat kaho ke tum AI ho`;
}

async function askGroq(history) {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'llama3-8b-8192',
        max_tokens: 500,
        messages: [{ role: 'system', content: buildPrompt() }, ...history]
      })
    });
    const d = await res.json();
    return d.choices?.[0]?.message?.content || 'Maafi Yasir bhai!';
  } catch { return 'Connection error! 🙏'; }
}

function execute(raw) {
  const lines = raw.trim().split('\n');
  const cmd = lines[0].trim();
  const reply = lines.slice(2).join('\n').trim() || raw.trim();
  const now = new Date().toLocaleString('en-PK', { timeZone: 'Asia/Karachi' });

  if (cmd.startsWith('NOTE_SAVE:')) {
    const p = cmd.replace('NOTE_SAVE:', '').split(':');
    data.notes.push({ text: p.slice(1).join(':').trim(), cat: p[0].trim(), time: now });
    return reply;
  }
  if (cmd.startsWith('TODO_ADD:')) {
    data.todos.push({ text: cmd.replace('TODO_ADD:', '').trim(), done: false, time: now });
    return reply;
  }
  if (cmd.startsWith('TODO_DONE:')) {
    const pending = data.todos.filter(t => !t.done);
    const i = parseInt(cmd.replace('TODO_DONE:', '').trim()) - 1;
    if (pending[i]) pending[i].done = true;
    return reply;
  }
  if (cmd.startsWith('SHOPPING_ADD:')) {
    cmd.replace('SHOPPING_ADD:', '').split(',').forEach(item => {
      if (item.trim()) data.shopping.push({ item: item.trim(), bought: false });
    });
    return reply;
  }
  if (cmd.startsWith('REMINDER_SET:')) {
    const p = cmd.replace('REMINDER_SET:', '').split(':');
    data.reminders.push({ time: p[0].trim(), text: p.slice(1).join(':').trim(), created: now });
    return reply;
  }
  return raw.trim();
}

async function sendMessage(chatId, text) {
  await fetch(`${BASE_URL}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text })
  });
}

// Vercel serverless function
module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(200).json({ ok: true, message: "MYK's Agent is running!" });
  }

  try {
    const { message } = req.body;
    if (!message || !message.text) return res.status(200).json({ ok: true });

    const chatId = message.chat.id;
    const text = message.text;

    console.log(`📩 ${chatId}: ${text}`);

    if (!chats[chatId]) chats[chatId] = [];
    chats[chatId].push({ role: 'user', content: text });
    if (chats[chatId].length > 12) chats[chatId] = chats[chatId].slice(-12);

    const raw = await askGroq(chats[chatId]);
    const reply = execute(raw);

    chats[chatId].push({ role: 'assistant', content: reply });

    await sendMessage(chatId, reply);
    console.log(`✅ Replied!`);

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error(err);
    return res.status(200).json({ ok: true });
  }
};
