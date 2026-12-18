export type DependencyType = 'SS' | 'FS';

export interface TaskDependency {
  predecessorId: number;
  predecessorName: string;
  successorId: number;
  successorName: string;
  dependencyType: DependencyType;
  blocked: boolean;
}

export const dependencyLabels: Record<DependencyType, string> = {
  SS: 'После начала',
  FS: 'После завершения',
};
