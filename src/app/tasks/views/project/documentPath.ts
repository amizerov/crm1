export const projectDocumentTokenPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const projectDocumentUrlPrefix = '/api/files/project/';

export function isProjectDocumentUrl(path: string) {
  return path.startsWith(projectDocumentUrlPrefix) &&
    projectDocumentTokenPattern.test(path.slice(projectDocumentUrlPrefix.length));
}
