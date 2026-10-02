// Веб-сервис PracticeLab: контракт операций + эмуляция HTTP-транспорта.
// Платформа (страницы) обращается к данным только через этот модуль,
// не зная деталей реализации (in-memory store).

import { store } from './store.js';

const LATENCY = 450;
const DAY = 24 * 60 * 60 * 1000;
const daysFromNow = (days) => new Date(Date.now() + days * DAY).toISOString();

export class ServiceError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function delay() {
  return new Promise((resolve) => setTimeout(resolve, LATENCY + Math.random() * 200));
}

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 10000)}`;
}

const findCourse = (id) => store.courses.find((c) => c.id === id);
const findLesson = (id) => store.lessons.find((l) => l.id === id);
const findWork = (id) => store.works.find((w) => w.id === id);
const findUser = (id) => store.users.find((u) => u.id === id);

function lessonsOfCourse(courseId) {
  return store.lessons.filter((l) => l.courseId === courseId).sort((a, b) => a.order - b.order);
}
function stepsOfLesson(lessonId) {
  return store.steps.filter((s) => s.lessonId === lessonId).sort((a, b) => a.order - b.order);
}
function workOf(studentId, lessonId) {
  return store.works.find((w) => w.studentId === studentId && w.lessonId === lessonId);
}
function completedSteps(studentId, lessonId) {
  return new Set(
    store.stepCompletions
      .filter((c) => c.studentId === studentId && c.lessonId === lessonId)
      .map((c) => c.stepId)
  );
}
function publishedLessonsOfCourse(courseId) {
  return store.lessons.filter((l) => l.courseId === courseId && !l.draft).sort((a, b) => a.order - b.order);
}
function commentsOfStep(stepId) {
  return store.stepComments
    .filter((c) => c.stepId === stepId)
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
}
function isExpired(course) {
  return !!course && !!course.deadline && new Date(course.deadline).getTime() < Date.now();
}

// ---------- Контракт ----------
// operation -> { method, path, summary }. Путь параметризуется через params.
const CONTRACT = {
  'courses:listActive': { method: 'GET', path: '/courses?status=active', summary: 'Список активных курсов' },
  'courses:get': { method: 'GET', path: '/courses/:courseId', summary: 'Данные курса' },
  'courses:enroll': { method: 'POST', path: '/courses/:courseId/enroll', summary: 'Запись на курс' },
  'courses:pay': { method: 'POST', path: '/courses/:courseId/pay', summary: 'Оплата курса' },
  'courses:create': { method: 'POST', path: '/courses', summary: 'Создание курса' },
  'courses:assignReviewer': { method: 'POST', path: '/courses/:courseId/reviewer', summary: 'Назначение проверяющего' },
  'courses:publish': { method: 'POST', path: '/courses/:courseId/publish', summary: 'Публикация курса' },
  'courses:deadline': { method: 'PATCH', path: '/courses/:courseId', summary: 'Дата окончания курса' },
  'me:courses': { method: 'GET', path: '/me/courses', summary: 'Мои курсы' },
  'me:reminders': { method: 'GET', path: '/me/reminders', summary: 'Напоминания о сроках' },
  'lessons:get': { method: 'GET', path: '/lessons/:lessonId', summary: 'Урок (для ученика)' },
  'lessons:editor': { method: 'GET', path: '/lessons/:lessonId/editor', summary: 'Урок (для автора)' },
  'lessons:create': { method: 'POST', path: '/courses/:courseId/lessons', summary: 'Создание урока' },
  'lessons:publish': { method: 'POST', path: '/lessons/:lessonId/publish', summary: 'Публикация урока' },
  'steps:complete': { method: 'POST', path: '/lessons/:lessonId/steps/:stepId/complete', summary: 'Выполнение шага' },
  'steps:check': { method: 'POST', path: '/lessons/:lessonId/steps/:stepId/check', summary: 'Проверка решения' },
  'steps:create': { method: 'POST', path: '/lessons/:lessonId/steps', summary: 'Создание шага' },
  'steps:comment': { method: 'POST', path: '/steps/:stepId/comments', summary: 'Комментарий к шагу' },
  'steps:illustration': { method: 'POST', path: '/steps/:stepId/illustration', summary: 'Получение иллюстрации' },
  'works:submit': { method: 'POST', path: '/lessons/:lessonId/work', summary: 'Отправка работы' },
  'works:listUnderReview': { method: 'GET', path: '/works?status=under_review', summary: 'Работы на проверке' },
  'works:accept': { method: 'POST', path: '/works/:workId/accept', summary: 'Приём работы и оценка' },
  'works:return': { method: 'POST', path: '/works/:workId/return', summary: 'Возврат на доработку' },
  'reviewers:list': { method: 'GET', path: '/reviewers', summary: 'Список проверяющих' },
  'author:courses': { method: 'GET', path: '/author/courses', summary: 'Курсы автора' },
  'sessions:list': { method: 'GET', path: '/author/sessions', summary: 'Расписание занятий' },
  'sessions:conduct': { method: 'POST', path: '/sessions/:sessionId/conduct', summary: 'Проведение занятия' },
};

// ---------- Обработчики операций ----------
// Каждый возвращает данные (или null) и кидает ServiceError при ошибке.

const handlers = {
  // Ученик
  async 'courses:listActive'({ studentId }) {
    const enrolled = new Set(store.progress.filter((p) => p.studentId === studentId).map((p) => p.courseId));
    return store.courses
      .filter((c) => c.status === 'active')
      .map((c) => ({ ...c, enrolled: enrolled.has(c.id) }));
  },

  async 'courses:get'({ courseId }) {
    const course = findCourse(courseId);
    if (!course) throw new ServiceError('Курс не найден', 404);
    const reviewer = course.reviewerId ? findUser(course.reviewerId) : null;
    const published = publishedLessonsOfCourse(courseId);
    const developed = published.length > 0 && published.every((l) => stepsOfLesson(l.id).length > 0);
    return {
      ...course,
      reviewerName: reviewer ? reviewer.name : null,
      lessons: lessonsOfCourse(courseId).map((l) => ({ ...l, stepsCount: stepsOfLesson(l.id).length })),
      expired: isExpired(course),
      developed,
    };
  },

  async 'courses:enroll'({ studentId, courseId }) {
    const course = findCourse(courseId);
    if (!course) throw new ServiceError('Курс не найден', 404);
    if (course.status !== 'active') throw new ServiceError('Нельзя записаться на неопубликованный курс');
    if (store.progress.some((p) => p.studentId === studentId && p.courseId === courseId)) {
      throw new ServiceError('Вы уже записаны на этот курс');
    }
    store.progress.push({ id: uid('prg'), courseId, studentId, status: 'started' });
    return { enrolled: true };
  },

  async 'courses:pay'({ studentId, courseId, cardNumber }) {
    const course = findCourse(courseId);
    if (!course) throw new ServiceError('Курс не найден', 404);
    if (course.status !== 'active') throw new ServiceError('Нельзя оплатить неопубликованный курс');
    if (!course.price) throw new ServiceError('Этот курс бесплатный — просто запишитесь');
    if (store.progress.some((p) => p.studentId === studentId && p.courseId === courseId)) {
      throw new ServiceError('Вы уже записаны на этот курс');
    }
    const digits = (cardNumber || '').replace(/\D/g, '');
    if (digits.length < 16) throw new ServiceError('Платёж отклонён: неверный номер карты', 422);
    store.progress.push({ id: uid('prg'), courseId, studentId, status: 'started', paid: true });
    return { paid: true };
  },

  async 'me:courses'({ studentId }) {
    return store.progress
      .filter((p) => p.studentId === studentId)
      .map((p) => {
        const course = findCourse(p.courseId);
        return { ...course, progressStatus: p.status, lessonsCount: publishedLessonsOfCourse(course.id).length, paid: !!p.paid };
      });
  },

  async 'me:reminders'({ studentId }) {
    return store.works
      .filter((w) => w.studentId === studentId && w.status === 'in_work' && w.deadline)
      .map((w) => {
        const lesson = findLesson(w.lessonId);
        const course = lesson ? findCourse(lesson.courseId) : null;
        const d = new Date(w.deadline);
        return {
          workId: w.id,
          lessonId: w.lessonId,
          lessonTitle: lesson ? lesson.title : '—',
          courseTitle: course ? course.title : '—',
          deadline: w.deadline,
          overdue: d.getTime() < Date.now(),
        };
      });
  },

  async 'lessons:get'({ lessonId, studentId }) {
    const lesson = findLesson(lessonId);
    if (!lesson) throw new ServiceError('Урок не найден', 404);
    const course = findCourse(lesson.courseId);
    if (lesson.draft && course.authorId !== studentId) throw new ServiceError('Урок ещё в черновике');
    const enrolled = store.progress.some((p) => p.studentId === studentId && p.courseId === course.id);
    if (!enrolled) throw new ServiceError('Вы не записаны на этот курс');
    const steps = stepsOfLesson(lessonId);
    const done = completedSteps(studentId, lessonId);
    const stepsView = steps.map((s) => {
      const { answer, ...rest } = s;
      return { ...rest, done: done.has(s.id), comments: commentsOfStep(s.id) };
    });
    const work = workOf(studentId, lessonId);
    return {
      ...lesson,
      courseTitle: course.title,
      courseId: course.id,
      deadline: course.deadline || null,
      expired: isExpired(course),
      steps: stepsView,
      completedCount: stepsView.filter((s) => s.done).length,
      totalCount: stepsView.length,
      passed: stepsView.length > 0 && stepsView.every((s) => s.done),
      work: work ? { ...work } : null,
    };
  },

  async 'steps:complete'({ studentId, lessonId, stepId }) {
    const step = store.steps.find((s) => s.id === stepId);
    if (!step || step.lessonId !== lessonId) throw new ServiceError('Шаг не найден', 404);
    if (store.stepCompletions.some((c) => c.studentId === studentId && c.stepId === stepId)) {
      throw new ServiceError('Шаг уже выполнен');
    }
    store.stepCompletions.push({ studentId, lessonId, stepId });
    return { completed: true };
  },

  async 'steps:check'({ studentId, lessonId, stepId, answer }) {
    const step = store.steps.find((s) => s.id === stepId);
    if (!step || step.lessonId !== lessonId) throw new ServiceError('Шаг не найден', 404);
    if (step.type !== 'practice') throw new ServiceError('Этот шаг не является практическим');
    if (store.stepCompletions.some((c) => c.studentId === studentId && c.stepId === stepId)) {
      throw new ServiceError('Шаг уже выполнен');
    }
    const normalized = (answer || '').trim().toLowerCase();
    if (!normalized) return { ok: false, error: 'Введите решение' };
    const expected = (step.answer || '').trim().toLowerCase();
    if (normalized === expected) {
      store.stepCompletions.push({ studentId, lessonId, stepId });
      return { ok: true };
    }
    return {
      ok: false,
      error: step.hint ? `Неверное решение. Подсказка: ${step.hint}` : 'Неверное решение. Попробуйте ещё раз.',
    };
  },

  async 'steps:comment'({ studentId, stepId, text }) {
    if (!text || !text.trim()) throw new ServiceError('Введите текст комментария');
    const step = store.steps.find((s) => s.id === stepId);
    if (!step) throw new ServiceError('Шаг не найден', 404);
    const user = findUser(studentId);
    store.stepComments.push({
      id: uid('cmt'),
      stepId,
      studentId,
      authorName: user ? user.name : 'Ученик',
      text: text.trim(),
      createdAt: new Date().toISOString(),
    });
    return { commented: true };
  },

  async 'works:submit'({ studentId, lessonId, content }) {
    const lesson = findLesson(lessonId);
    if (!lesson) throw new ServiceError('Урок не найден', 404);
    if (!lesson.hasReview) throw new ServiceError('Этот урок без ревью — работу отправлять не нужно');
    const course = findCourse(lesson.courseId);
    if (isExpired(course)) throw new ServiceError('Срок сдачи истёк: после окончания курса работу нельзя отправить');
    if (!content || !content.trim()) throw new ServiceError('Введите текст работы');
    const existing = workOf(studentId, lessonId);
    if (existing && existing.status === 'under_review') {
      throw new ServiceError('Работа уже на проверке');
    }
    if (existing) {
      existing.content = content.trim();
      existing.status = 'under_review';
      existing.submissionCount += 1;
      existing.review = null;
    } else {
      store.works.push({
        id: uid('wrk'),
        lessonId,
        studentId,
        status: 'under_review',
        submissionCount: 1,
        content: content.trim(),
        review: null,
      });
    }
    return { submitted: true };
  },

  // Проверяющий
  async 'works:listUnderReview'() {
    return store.works
      .filter((w) => w.status === 'under_review')
      .map((w) => {
        const lesson = findLesson(w.lessonId);
        const course = lesson ? findCourse(lesson.courseId) : null;
        const student = findUser(w.studentId);
        return {
          ...w,
          lessonTitle: lesson ? lesson.title : '—',
          courseTitle: course ? course.title : '—',
          studentName: student ? student.name : '—',
          deadline: course ? course.deadline || null : null,
          expired: isExpired(course),
        };
      });
  },

  async 'works:accept'({ workId, comments, grade }) {
    const work = findWork(workId);
    if (!work) throw new ServiceError('Работа не найдена', 404);
    if (work.status !== 'under_review') throw new ServiceError('Работа не на проверке');
    const lesson = findLesson(work.lessonId);
    const course = lesson ? findCourse(lesson.courseId) : null;
    if (isExpired(course)) throw new ServiceError('Срок сдачи истёк: после окончания курса оценку выставить нельзя');
    const parsed = grade === '' || grade === null || grade === undefined ? null : Number(grade);
    if (parsed !== null && (!Number.isFinite(parsed) || parsed < 1 || parsed > 10)) {
      throw new ServiceError('Оценка должна быть числом от 1 до 10');
    }
    work.status = 'submitted';
    work.review = {
      result: 'accepted',
      comments: (comments || '').trim(),
      grade: parsed,
      reviewedAt: new Date().toISOString(),
    };
    return { accepted: true, grade: parsed };
  },

  async 'works:return'({ workId, comments }) {
    const work = findWork(workId);
    if (!work) throw new ServiceError('Работа не найдена', 404);
    if (work.status !== 'under_review') throw new ServiceError('Работа не на проверке');
    const lesson = findLesson(work.lessonId);
    const course = lesson ? findCourse(lesson.courseId) : null;
    if (isExpired(course)) throw new ServiceError('Срок сдачи истёк: после окончания курса оценку выставить нельзя');
    if (!comments || !comments.trim()) throw new ServiceError('Укажите замечания для возврата на доработку');
    work.status = 'in_work';
    work.review = { result: 'returned', comments: comments.trim(), reviewedAt: new Date().toISOString() };
    work.deadline = daysFromNow(7);
    return { returned: true };
  },

  // Автор курса
  async 'author:courses'() {
    return store.courses.map((c) => {
      const reviewer = c.reviewerId ? findUser(c.reviewerId) : null;
      const published = publishedLessonsOfCourse(c.id).length;
      const all = lessonsOfCourse(c.id).length;
      return {
        ...c,
        reviewerName: reviewer ? reviewer.name : null,
        lessonsCount: published,
        draftLessonsCount: all - published,
      };
    });
  },

  async 'reviewers:list'() {
    return store.users.filter((u) => u.role === 'reviewer');
  },

  async 'courses:create'({ authorId, title, description }) {
    if (!title || !title.trim()) throw new ServiceError('Укажите название курса');
    const course = {
      id: uid('crs'),
      authorId,
      title: title.trim(),
      description: (description || '').trim(),
      status: 'developing',
      reviewerId: null,
    };
    store.courses.push(course);
    return course;
  },

  async 'courses:assignReviewer'({ courseId, reviewerId }) {
    const course = findCourse(courseId);
    if (!course) throw new ServiceError('Курс не найден', 404);
    if (!reviewerId) throw new ServiceError('Выберите проверяющего');
    if (!findUser(reviewerId)) throw new ServiceError('Проверяющий не найден', 404);
    if (course.status === 'active') throw new ServiceError('Нельзя менять проверяющего у опубликованного курса');
    if (course.reviewerId) throw new ServiceError('Проверяющий уже назначен');
    if (publishedLessonsOfCourse(courseId).length === 0) throw new ServiceError('Курс ещё не разработан — добавьте хотя бы один опубликованный урок');
    course.reviewerId = reviewerId;
    return { assigned: true };
  },

  async 'courses:publish'({ courseId }) {
    const course = findCourse(courseId);
    if (!course) throw new ServiceError('Курс не найден', 404);
    if (course.status === 'active') throw new ServiceError('Курс уже опубликован');
    if (!course.reviewerId) throw new ServiceError('Сначала назначьте проверяющего на курс');
    if (publishedLessonsOfCourse(courseId).length === 0) throw new ServiceError('Добавьте хотя бы один опубликованный урок перед публикацией');
    course.status = 'active';
    return { published: true };
  },

  async 'courses:deadline'({ courseId, deadline }) {
    const course = findCourse(courseId);
    if (!course) throw new ServiceError('Курс не найден', 404);
    course.deadline = deadline ? new Date(deadline).toISOString() : null;
    return { deadline: course.deadline };
  },

  async 'lessons:create'({ authorId, courseId, title, description, hasReview, draft }) {
    const course = findCourse(courseId);
    if (!course) throw new ServiceError('Курс не найден', 404);
    if (course.authorId !== authorId) throw new ServiceError('Вы не автор этого курса', 403);
    if (!title || !title.trim()) throw new ServiceError('Укажите название урока');
    const lessons = lessonsOfCourse(courseId);
    const lesson = {
      id: uid('lsn'),
      courseId,
      title: title.trim(),
      description: (description || '').trim(),
      order: lessons.length + 1,
      hasReview: !!hasReview,
      draft: !!draft,
    };
    store.lessons.push(lesson);
    return lesson;
  },

  async 'lessons:publish'({ authorId, lessonId }) {
    const lesson = findLesson(lessonId);
    if (!lesson) throw new ServiceError('Урок не найден', 404);
    const course = findCourse(lesson.courseId);
    if (course.authorId !== authorId) throw new ServiceError('Вы не автор этого курса', 403);
    if (!lesson.draft) throw new ServiceError('Урок уже опубликован');
    lesson.draft = false;
    return { published: true };
  },

  async 'lessons:editor'({ lessonId, authorId }) {
    const lesson = findLesson(lessonId);
    if (!lesson) throw new ServiceError('Урок не найден', 404);
    const course = findCourse(lesson.courseId);
    if (course.authorId !== authorId) throw new ServiceError('Вы не автор этого курса', 403);
    return {
      ...lesson,
      courseTitle: course.title,
      courseId: course.id,
      steps: stepsOfLesson(lessonId).map((s) => ({ ...s })),
    };
  },

  async 'steps:create'({ authorId, lessonId, title, type, answer, hint }) {
    const lesson = findLesson(lessonId);
    if (!lesson) throw new ServiceError('Урок не найден', 404);
    const course = findCourse(lesson.courseId);
    if (course.authorId !== authorId) throw new ServiceError('Вы не автор этого курса', 403);
    if (!title || !title.trim()) throw new ServiceError('Укажите название шага');
    const steps = stepsOfLesson(lessonId);
    const isPractice = type === 'practice';
    const step = {
      id: uid('stp'),
      lessonId,
      title: title.trim(),
      order: steps.length + 1,
      type: isPractice ? 'practice' : 'reading',
      answer: isPractice ? (answer || '').trim() : undefined,
      hint: isPractice ? (hint || '').trim() : undefined,
      illustration: null,
    };
    store.steps.push(step);
    return step;
  },

  async 'steps:illustration'({ stepId }) {
    const step = store.steps.find((s) => s.id === stepId);
    if (!step) throw new ServiceError('Шаг не найден', 404);
    const illustration = `https://cdn.example.com/${stepId}.png`;
    step.illustration = illustration;
    return { illustration };
  },

  async 'sessions:list'({ authorId }) {
    return store.sessions
      .map((s) => {
        const course = findCourse(s.courseId);
        return { ...s, courseTitle: course ? course.title : '—' };
      })
      .filter((s) => {
        const course = findCourse(s.courseId);
        return course && course.authorId === authorId;
      })
      .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
  },

  async 'sessions:conduct'({ sessionId }) {
    const session = store.sessions.find((s) => s.id === sessionId);
    if (!session) throw new ServiceError('Занятие не найдено', 404);
    if (session.status === 'conducted') throw new ServiceError('Занятие уже проведено');
    session.status = 'conducted';
    return { conducted: true };
  },
};

// ---------- Транспорт ----------

const networkLog = [];
let logCounter = 0;

function fillPath(template, params) {
  return template.replace(/:([a-zA-Z]+)/g, (_, key) => (params && params[key] != null ? params[key] : `:${key}`));
}

async function call(operation, params = {}, body = null) {
  const contract = CONTRACT[operation];
  if (!contract) throw new ServiceError(`Неизвестная операция: ${operation}`, 501);
  const path = fillPath(contract.path, params);
  const entry = {
    id: ++logCounter,
    operation,
    method: contract.method,
    path,
    status: null,
    duration: 0,
  };
  const started = Date.now();
  await delay();
  try {
    const data = await handlers[operation](params, body);
    entry.status = 200;
    entry.duration = Date.now() - started;
    networkLog.push(entry);
    return data;
  } catch (err) {
    entry.status = err instanceof ServiceError ? err.status : 500;
    entry.duration = Date.now() - started;
    networkLog.push(entry);
    throw err;
  }
}

export function getContract() {
  return Object.entries(CONTRACT).map(([operation, meta]) => ({ operation, ...meta }));
}

export function getNetworkLog() {
  return [...networkLog].reverse();
}

// Публичное API веб-сервиса: именованные методы -> операции контракта.
export const service = {
  listActiveCourses: (studentId) => call('courses:listActive', { studentId }),
  getCourse: (courseId) => call('courses:get', { courseId }),
  enroll: (studentId, courseId) => call('courses:enroll', { studentId, courseId }),
  payForCourse: (studentId, courseId, cardNumber) => call('courses:pay', { studentId, courseId, cardNumber }),
  listMyCourses: (studentId) => call('me:courses', { studentId }),
  listReminders: (studentId) => call('me:reminders', { studentId }),
  getLesson: (lessonId, studentId) => call('lessons:get', { lessonId, studentId }),
  completeStep: (studentId, lessonId, stepId) => call('steps:complete', { studentId, lessonId, stepId }),
  checkPractice: (studentId, lessonId, stepId, answer) => call('steps:check', { studentId, lessonId, stepId, answer }),
  addStepComment: (studentId, stepId, text) => call('steps:comment', { studentId, stepId, text }),
  submitWork: (studentId, lessonId, content) => call('works:submit', { studentId, lessonId, content }),
  listWorksUnderReview: () => call('works:listUnderReview'),
  acceptWork: (workId, comments, grade) => call('works:accept', { workId, comments, grade }),
  returnWork: (workId, comments) => call('works:return', { workId, comments }),
  listAllCourses: () => call('author:courses'),
  listReviewers: () => call('reviewers:list'),
  createCourse: (authorId, title, description) => call('courses:create', { authorId, title, description }),
  assignReviewer: (courseId, reviewerId) => call('courses:assignReviewer', { courseId, reviewerId }),
  publishCourse: (courseId) => call('courses:publish', { courseId }),
  setCourseDeadline: (courseId, deadline) => call('courses:deadline', { courseId, deadline }),
  createLesson: (authorId, courseId, opts) => call('lessons:create', { authorId, courseId, ...opts }),
  publishLesson: (authorId, lessonId) => call('lessons:publish', { authorId, lessonId }),
  getLessonForEditor: (lessonId, authorId) => call('lessons:editor', { lessonId, authorId }),
  createStep: (authorId, lessonId, opts) => call('steps:create', { authorId, lessonId, ...opts }),
  attachIllustration: (stepId) => call('steps:illustration', { stepId }),
  listSessions: (authorId) => call('sessions:list', { authorId }),
  conductSession: (sessionId) => call('sessions:conduct', { sessionId }),
};
