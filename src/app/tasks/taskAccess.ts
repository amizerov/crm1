// The calling query must alias Task as t.
export function taskAccessCondition(user: '@actorId' | 'u.id') {
  return `(
    (t.companyId IS NULL AND t.projectId IS NULL AND t.userId = ${user})
    OR EXISTS (SELECT 1 FROM Company c WHERE c.id = t.companyId AND c.ownerId = ${user})
    OR (t.projectId IS NULL AND (
      EXISTS (SELECT 1 FROM User_Company uc WHERE uc.companyId = t.companyId AND uc.userId = ${user})
      OR EXISTS (SELECT 1 FROM Employee e WHERE e.companyId = t.companyId AND e.userId = ${user})
    ))
    OR EXISTS (
      SELECT 1 FROM Project_Employee pe JOIN Employee e ON e.id = pe.employeeId
      WHERE pe.projectId = t.projectId AND e.companyId = t.companyId AND e.userId = ${user}
    )
  )`;
}
