// Общие UI-хелперы: экранирование, тосты, бейджи, запуск действия с индикацией.

export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function toast(message, type = 'info') {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.className = 'toast ' + type;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 2800);
}

export function statusLabel(status) {
  const map = {
    developing: 'Разрабатываемый',
    active: 'Активный',
    archived: 'Архивный',
    in_work: 'В работе',
    under_review: 'На проверке',
    submitted: 'Сдана',
    started: 'Начат',
    completed: 'Завершён',
    accepted: 'Принята',
    returned: 'Возвращена на доработку',
  };
  return map[status] || status;
}

export function statusBadge(status) {
  return `<span class="badge badge-${status}">${escapeHtml(statusLabel(status))}</span>`;
}

export function fmtDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('ru-RU', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

// Запускает асинхронное действие с индикацией на кнопке и тостом об ошибке.
export async function runAction(btn, fn, { success, doneLabel } = {}) {
  const original = btn.textContent;
  btn.disabled = true;
  btn.textContent = '…';
  try {
    await fn();
    toast(success || 'Готово', 'success');
    if (doneLabel) {
      btn.textContent = doneLabel;
      btn.disabled = true;
    } else {
      btn.textContent = original;
      btn.disabled = false;
    }
    return true;
  } catch (err) {
    toast(err.message, 'error');
    btn.textContent = original;
    btn.disabled = false;
    return false;
  }
}

const METHOD_COLORS = {
  GET: 'method-get',
  POST: 'method-post',
  PATCH: 'method-patch',
  DELETE: 'method-delete',
};

// Отрисовка журнала запросов веб-сервиса.
export function networkLogHtml(entries) {
  if (!entries.length) return '<p class="muted">Запросов к веб-сервису ещё не было.</p>';
  return `<table class="net-table">
    <thead><tr><th>Метод</th><th>Конечная точка</th><th>Статус</th><th>Время</th></tr></thead>
    <tbody>${entries.map((e) => `
      <tr>
        <td><span class="method ${METHOD_COLORS[e.method] || ''}">${escapeHtml(e.method)}</span></td>
        <td class="net-path">${escapeHtml(e.path)}</td>
        <td>${e.status >= 400 ? `<span class="net-status err">${e.status}</span>` : `<span class="net-status ok">${e.status}</span>`}</td>
        <td class="muted">${e.duration} мс</td>
      </tr>`).join('')}</tbody>
  </table>`;
}
