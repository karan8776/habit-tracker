import { safeLocalStorage } from './storage';

const KEY = 'habit.welcomeSeen';

/** Has this device shown the welcome cards (or the user gone straight to Log in or Sign up)? */
export const welcomeSeen = (): boolean => safeLocalStorage.get(KEY) === '1';

export const markWelcomeSeen = (): void => safeLocalStorage.set(KEY, '1');
