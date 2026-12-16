// Queries using this condition alias the project as p.
export function projectAccessCondition(userId: '@userId' | 'u.id') {
  return `(
    EXISTS (SELECT 1 FROM Company c WHERE c.id = p.companyId AND c.ownerId = ${userId})
    OR EXISTS (
      SELECT 1 FROM Project_Employee pe
      JOIN Employee e ON e.id = pe.employeeId
      WHERE pe.projectId = p.id AND e.companyId = p.companyId AND e.userId = ${userId}
    )
  )`;
}
