// Очередь проверки (роль «Проверяющий»): value cases «проверить работу»
// и «выставить оценку до окончания курса».

import { service } from '../service.js';
import { escapeHtml, runAction, fmtDate } from '../ui.js';

export async function init(root) {
  const listEl = root.querySelector('#review-list');
  await renderList();

  async function renderList() {
    const works = await service.listWorksUnderReview();
    listEl.innerHTML = works.length
      ? works.map(workCard).join('')
      : '<p class="muted">Нет работ на проверке.</p>';

    works.forEach((w) => {
      const card = listEl.querySelector(`[data-work="${w.id}"]`);
      if (!card) return;
      const acceptBtn = card.querySelector('[data-accept]');
      const returnBtn = card.querySelector('[data-return]');

      acceptBtn.addEventListener('click', async () => {
        const comments = card.querySelector('[data-comments]').value;
        const grade = card.querySelector('[data-grade]').value;
        const ok = await runAction(acceptBtn, () => service.acceptWork(w.id, comments, grade), {
          success: grade ? 'Оценка выставлена — работа принята' : 'Работа принята (сдана)',
        });
        if (ok) await renderList();
      });

      returnBtn.addEventListener('click', async () => {
        const comments = card.querySelector('[data-comments]').value;
        const ok = await runAction(returnBtn, () => service.returnWork(w.id, comments), {
          success: 'Работа возвращена на доработку',
        });
        if (ok) await renderList();
      });
    });
  }

  function workCard(w) {
    return `
      <article class="card" data-work="${w.id}">
        <div class="card-body">
          <h2>${escapeHtml(w.lessonTitle)}</h2>
          <p class="muted">Курс: ${escapeHtml(w.courseTitle)} · Ученик: ${escapeHtml(w.studentName)}</p>
          <p class="muted">Отправок: ${w.submissionCount}</p>
          ${w.deadline ? `<p class="muted">Дата окончания курса: ${fmtDate(w.deadline)}${w.expired ? ' <span class="result warn">— срок истёк</span>' : ''}</p>` : ''}
          <pre class="work-content">${escapeHtml(w.content)}</pre>
        </div>
        <div class="card-actions col">
          ${w.expired ? '<p class="result warn">Срок сдачи истёк — оценка недоступна.</p>' : ''}
          <div class="field">
            <label>Оценка (1–10)</label>
            <input type="number" min="1" max="10" data-grade placeholder="Например, 8" ${w.expired ? 'disabled' : ''} />
          </div>
          <div class="field">
            <label>Комментарий</label>
            <textarea data-comments rows="2" placeholder="Замечания…" ${w.expired ? 'disabled' : ''}></textarea>
          </div>
          <div class="row">
            <button class="btn btn-primary" data-accept ${w.expired ? 'disabled' : ''}>Принять</button>
            <button class="btn btn-danger" data-return ${w.expired ? 'disabled' : ''}>Вернуть на доработку</button>
          </div>
        </div>
      </article>`;
  }
}
