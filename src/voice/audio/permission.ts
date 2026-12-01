import type { MicPermission } from './types';

/** The fields of Expo's `PermissionResponse` the recorder uses. */
export interface PermissionLike {
  status: string;
  granted: boolean;
  canAskAgain: boolean;
}

/**
 * Maps Expo's permission response. iOS reports a restricted microphone (Screen Time, MDM) as
 * denied without a way to ask again, so it becomes `blocked`, like a refused prompt.
 */
export function toMicPermission(response: PermissionLike): MicPermission {
  if (response.granted || response.status === 'granted') return 'granted';
  if (response.status === 'undetermined') return 'undetermined';
  return response.canAskAgain ? 'denied' : 'blocked';
}

export const MIC_PERMISSION_LABELS: Record<MicPermission, string> = {
  granted: 'Allowed',
  undetermined: 'Not asked yet',
  denied: 'Not allowed',
  blocked: 'Not allowed · change in Settings',
};
