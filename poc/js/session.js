// Клиентское состояние сессии (роль и текущий пользователь).
// Не является частью веб-сервиса: это «логин» на стороне платформы.

export const ROLES = {
  student:  { userId: 'stu-1', name: 'Пётр Сидоров' },
  reviewer: { userId: 'rev-1', name: 'Иван Петров' },
  author:   { userId: 'aut-1', name: 'Анна Смирнова' },
};

export const session = {
  role: 'student',
  userId: ROLES.student.userId,
  name: ROLES.student.name,
};

export function setRole(role) {
  const r = ROLES[role];
  if (!r) return;
  session.role = role;
  session.userId = r.userId;
  session.name = r.name;
}
