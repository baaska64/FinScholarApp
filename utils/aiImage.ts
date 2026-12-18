import * as ImageManipulator from 'expo-image-manipulator';
import {
  isTransientFailure,
  scanBackoffMs,
  MAX_SCAN_ATTEMPTS,
} from '@/utils/scannerErrors';
import { DAILY_LIMIT_FALLBACK_MESSAGE, isDailyLimitPayload } from '@/utils/aiQuota';
import { aiRequestHeaders } from '@/services/installId';

const DOWNSCALE_ABOVE = 2400;
const DOWNSCALE_TO = 2000;
const JPEG_QUALITY = 0.92;

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface PreparedAIImage {
  uri: string;
  base64: string;
  mimeType: string;
  dataUrl: string;
}

/**
 * Only shrinks genuinely oversized camera photos (> 2400px longest edge) so
 * already-lossy picker screenshots are not double-compressed and small text
 * stays sharp for Gemini vision.
 */
export async function downscaleForAIUpload(asset: {
  uri: string;
  width?: number;
  height?: number;
  base64?: string | null;
  mimeType?: string | null;
}): Promise<PreparedAIImage | null> {
  const longestEdge = Math.max(asset.width || 0, asset.height || 0);
  const inferMime = () => {
    if (asset.mimeType && asset.mimeType.startsWith('image/')) return asset.mimeType;
    return /\.png$/i.test(asset.uri || '') ? 'image/png' : 'image/jpeg';
  };

  if (!longestEdge || longestEdge <= DOWNSCALE_ABOVE) {
    if (!asset.base64) return null;
    const mimeType = inferMime();
    return {
      uri: asset.uri,
      base64: asset.base64,
      mimeType,
      dataUrl: `data:${mimeType};base64,${asset.base64}`,
    };
  }

  try {
    const resize = (asset.width || 0) >= (asset.height || 0)
      ? { width: DOWNSCALE_TO }
      : { height: DOWNSCALE_TO };
    const out = await ImageManipulator.manipulateAsync(
      asset.uri,
      [{ resize }],
      { compress: JPEG_QUALITY, format: ImageManipulator.SaveFormat.JPEG, base64: true }
    );
    if (out.base64) {
      return {
        uri: out.uri,
        base64: out.base64,
        mimeType: 'image/jpeg',
        dataUrl: `data:image/jpeg;base64,${out.base64}`,
      };
    }
  } catch (e) {
    console.warn('[ai-upload] downscale failed, falling back to original:', e);
  }

  if (!asset.base64) return null;
  const mimeType = inferMime();
  return {
    uri: asset.uri,
    base64: asset.base64,
    mimeType,
    dataUrl: `data:${mimeType};base64,${asset.base64}`,
  };
}

/**
 * Invokes a Supabase AI Edge Function with automatic backoff retries on
 * transient provider errors (429 / 503 / 529 / timeout) and surfaces the
 * server's own JSON error wording.
 */
export async function invokeAiFunction<T = any>(
  supabaseClient: any,
  functionName: string,
  body: Record<string, any>,
  onRetry?: (nextAttempt: number, maxAttempts: number) => void
): Promise<T> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < MAX_SCAN_ATTEMPTS; attempt++) {
    try {
      const { data, error: funcError } = await supabaseClient.functions.invoke(functionName, {
        body,
        headers: await aiRequestHeaders(),
      });
      if (funcError) {
        let errMsg = funcError.message || 'AI request failed.';
        try {
          if (funcError.context) {
            const raw = typeof funcError.context.text === 'function'
              ? await funcError.context.text()
              : '';
            if (raw) {
              try {
                const parsed = JSON.parse(raw);
                if (parsed?.error) errMsg = parsed.error;
                // Over the daily limit: say so plainly. The message is not a
                // transient one, so the loop below does not retry it.
                if (isDailyLimitPayload(parsed)) errMsg = parsed.error || DAILY_LIMIT_FALLBACK_MESSAGE;
              } catch {
                // Keep errMsg
              }
            }
          }
        } catch {
          // Ignore body read failure
        }
        throw new Error(errMsg);
      }
      return data as T;
    } catch (err: any) {
      lastError = err instanceof Error ? err : new Error(String(err));
      const isLast = attempt === MAX_SCAN_ATTEMPTS - 1;
      if (isLast || !isTransientFailure(lastError.message)) break;
      onRetry?.(attempt + 2, MAX_SCAN_ATTEMPTS);
      await delay(scanBackoffMs(attempt));
    }
  }

  throw lastError || new Error('AI request failed.');
}
