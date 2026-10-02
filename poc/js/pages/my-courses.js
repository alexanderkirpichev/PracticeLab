// Мои курсы (роль «Ученик»): список курсов с прогрессом и напоминания о сроках.

import { service } from '../service.js';
import { session } from '../session.js';
import { escapeHtml, statusBadge, fmtDate } from '../ui.js';

export async function init(root) {
  const listEl = root.querySelector('#my-courses-list');
  const remindersEl = root.querySelector('#my-reminders');

  const [courses, reminders] = await Promise.all([
    service.listMyCourses(session.userId),
    service.listReminders(session.userId),
  ]);

  listEl.innerHTML = courses.length
    ? courses.map((c) => `
      <a class="card card-link" href="#/course/${c.id}">
        <div class="card-body">
          <h2>${escapeHtml(c.title)}</h2>
          <p class="muted">${escapeHtml(c.description)}</p>
          <div class="meta">
            ${c.lessonsCount} урок(ов) · ${statusBadge(c.progressStatus)}${c.paid ? ' · <span class="badge badge-paid">Оплачен</span>' : ''}
          </div>
        </div>
      </a>`).join('')
    : '<p class="muted">Вы пока не записаны ни на один курс. Загляните в каталог.</p>';

  remindersEl.innerHTML = reminders.length
    ? `<ul class="reminders">${reminders.map((r) => `
        <li class="${r.overdue ? 'overdue' : ''}">
          <a href="#/lesson/${r.lessonId}"><strong>${escapeHtml(r.lessonTitle)}</strong> · ${escapeHtml(r.courseTitle)}</a>
          <span class="muted">срок сдачи: ${fmtDate(r.deadline)}</span>
          ${r.overdue ? '<span class="result warn">— с отставанием</span>' : '<span class="result warn">— приближается</span>'}
        </li>`).join('')}</ul>`
    : '<p class="muted">Напоминаний о сроках нет.</p>';
}
