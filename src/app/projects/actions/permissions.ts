'use server';
import { getProjectPermissions } from '@/lib/projectPermissions';
export async function getProjectCapabilities(projectId: number) {
    return getProjectPermissions(projectId);
}
