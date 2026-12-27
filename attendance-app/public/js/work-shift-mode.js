function getRelation(value) {
  return Array.isArray(value) ? value[0] : value;
}

export function getRotatingEmployeeIds(assignments, date) {
  const result = new Set();

  for (const assignment of assignments || []) {
    const shift = getRelation(assignment.work_shifts);
    const workplace = getRelation(assignment.workplaces);

    if (!shift?.is_rotating_shift) continue;
    if (shift.is_active === false) continue;
    if (workplace?.is_active === false) continue;

    if (
      assignment.start_date &&
      assignment.start_date > date
    ) {
      continue;
    }

    if (
      assignment.end_date &&
      assignment.end_date < date
    ) {
      continue;
    }

    result.add(String(assignment.user_id));
  }

  return result;
}