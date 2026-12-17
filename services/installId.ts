import AsyncStorage from '@react-native-async-storage/async-storage';
import { INSTALL_ID_RE, makeInstallId } from '@/utils/aiQuota';

const INSTALL_ID_KEY = '@install_id_v1';
let cached: string | null = null;

/**
 * A random id for this install, made once and kept. The AI edge functions use
 * it to count a guest's daily requests (signed-in students are counted by
 * account instead). See utils/aiQuota.ts.
 */
export async function getInstallId(): Promise<string> {
    if (cached) return cached;
    try {
        const stored = await AsyncStorage.getItem(INSTALL_ID_KEY);
        if (stored && INSTALL_ID_RE.test(stored)) {
            cached = stored;
            return stored;
        }
        const fresh = makeInstallId();
        await AsyncStorage.setItem(INSTALL_ID_KEY, fresh);
        cached = fresh;
        return fresh;
    } catch {
        // Storage unavailable: a per-session id still keeps this guest in a bucket.
        cached = cached ?? makeInstallId();
        return cached;
    }
}

/** Headers every AI edge-function call sends. */
export async function aiRequestHeaders(): Promise<Record<string, string>> {
    return { 'x-install-id': await getInstallId() };
}
