/* Рейтинг ігор удвох: після партії гра повідомляє боту результат і показує твоє місце.
   Працює, якщо бот передав адресу сервера (?api=…) і гру відкрито з Telegram (є підпис initData). */
window.Rating = (() => {
  const q = new URLSearchParams(location.search);
  const api = (q.get('api') || '').replace(/\/+$/, '');
  const room = q.get('room') || '';
  const tg = window.Telegram && window.Telegram.WebApp;
  const initData = (tg && tg.initData) || '';
  const on = !!(api && room && initData && /^https:\/\//.test(api));

  async function post(path, body) {
    try {
      // text/plain — «простий» запит, без зайвої перевірки CORS
      const r = await fetch(api + path, { method: 'POST', headers: { 'Content-Type': 'text/plain' },
                                          body: JSON.stringify(Object.assign({ initData }, body)) });
      return r.ok ? await r.json() : null;
    } catch (e) { return null; }
  }
  // результат: 'win' | 'lose'; повертає текст для екрана кінця гри (або '')
  async function finish(game, result) {
    if (!on) return '';
    await post('/api/result', { game, room, result });
    await new Promise((r) => setTimeout(r, 1500));     // даємо суперникові теж відзвітувати
    const me = await post('/api/me', { game });
    if (!me || !me.ok) return '';
    return `🏆 Рейтинг: ${me.rating}` + (me.place ? ` · місце ${me.place} з ${me.total}` : '');
  }
  return { on, finish };
})();
