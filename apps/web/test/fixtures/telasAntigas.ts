import { beforeEach } from 'vitest';
import { setDeviceChoice } from '../../lib/uiMode';

/**
 * Runs the tests that follow on the screens from before DD237, as a device that opened ?ui=antiga does. Those
 * screens are the way back until they are retired (plan SC-14, QT-14 and CP-13), and their tests leave with them.
 * Call it after any beforeEach that clears the storage.
 */
export const onOldScreens = (): void => {
  beforeEach(() => setDeviceChoice('antiga'));
};
