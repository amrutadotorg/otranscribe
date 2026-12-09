/**
 * storageKeys.ts — Constants for localStorage keys
 *
 * Mirrors the original localStorageManager key scheme for backwards compatibility.
 */

const LSM_PREFIX = 'localStorageManager_';

export const STORAGE_KEYS = {
  /** Autosave HTML — written every second */
  AUTOSAVE: `${LSM_PREFIX}autosave`,

  /** Backup prefix — appended with timestamp */
  BACKUP_PREFIX: `${LSM_PREFIX}oTranscribe-backup-`,

  /** Settings */
  SETTINGS: `${LSM_PREFIX}oTranscribe-settings`,

  /** Language code */
  LANGUAGE: `${LSM_PREFIX}oTranscribe-language`,
} as const;
