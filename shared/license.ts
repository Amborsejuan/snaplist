export const PRO_STORAGE_KEY = 'snaplist_pro_state';
export const TEST_LICENSE_KEY = 'SNAPLIST-PRO-TEST';

// Replace these two values with your live Polar.sh Organization ID & Checkout Link
export const POLAR_ORGANIZATION_ID = 'b81b2836-51f3-4e5b-a29b-1f0ec7df137e';
export const PRO_CHECKOUT_URL =
  'https://buy.polar.sh/polar_cl_bv8T1KfGMnJA3BxHHmA7zoaXhCnCUMUByscUO0A15dT';

export interface ProLicenseState {
  isPro: boolean;
  licenseKey?: string;
  activationId?: string;
  activatedAt?: number;
  isTestMode?: boolean;
}

export interface LicenseActivationResult {
  ok: boolean;
  error?: string;
  state?: ProLicenseState;
}

export async function getStoredLicenseState(): Promise<ProLicenseState> {
  return new Promise((resolve) => {
    chrome.storage?.local?.get([PRO_STORAGE_KEY], (res: Record<string, unknown>) => {
      const saved = res?.[PRO_STORAGE_KEY] as ProLicenseState | undefined;
      resolve(saved?.isPro ? saved : { isPro: false });
    });
  });
}

export async function clearStoredLicenseState(): Promise<void> {
  return new Promise((resolve) => {
    chrome.storage?.local?.remove([PRO_STORAGE_KEY], () => resolve());
  });
}

async function saveLicenseState(state: ProLicenseState): Promise<void> {
  await new Promise<void>((resolve) => {
    chrome.storage?.local?.set({ [PRO_STORAGE_KEY]: state }, () => resolve());
  });
}

export async function activateLicense(rawKey: string): Promise<LicenseActivationResult> {
  const key = rawKey.trim();
  if (!key) {
    return { ok: false, error: 'Please enter a license key.' };
  }

  // Local development / QA test key
  if (key.toUpperCase() === TEST_LICENSE_KEY) {
    const state: ProLicenseState = {
      isPro: true,
      licenseKey: TEST_LICENSE_KEY,
      activatedAt: Date.now(),
      isTestMode: true,
    };
    await saveLicenseState(state);
    return { ok: true, state };
  }

  // Official Polar.sh Customer Portal License API (no secret token required)
  try {
    const activateRes = await fetch(
      'https://api.polar.sh/v1/customer-portal/license-keys/activate',
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          key,
          organization_id: POLAR_ORGANIZATION_ID,
          label: 'SnapList Chrome Extension',
        }),
      },
    );

    if (activateRes.ok) {
      const data = (await activateRes.json()) as { id?: string };
      const state: ProLicenseState = {
        isPro: true,
        licenseKey: key,
        activationId: data.id,
        activatedAt: Date.now(),
        isTestMode: false,
      };
      await saveLicenseState(state);
      return { ok: true, state };
    }

    // If activation limit is not enabled on the Polar benefit, Polar returns 403;
    // fall back to /validate to check key validity.
    if (activateRes.status === 403) {
      const validateRes = await fetch(
        'https://api.polar.sh/v1/customer-portal/license-keys/validate',
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            key,
            organization_id: POLAR_ORGANIZATION_ID,
          }),
        },
      );

      if (validateRes.ok) {
        const valData = (await validateRes.json()) as { status?: string };
        if (!valData.status || valData.status === 'granted') {
          const state: ProLicenseState = {
            isPro: true,
            licenseKey: key,
            activatedAt: Date.now(),
            isTestMode: false,
          };
          await saveLicenseState(state);
          return { ok: true, state };
        }
      }
    }

    const errData = (await activateRes.json().catch(() => ({}))) as {
      detail?: string;
    };
    return {
      ok: false,
      error:
        errData.detail ||
        `License could not be activated. (For local testing, use ${TEST_LICENSE_KEY})`,
    };
  } catch {
    return {
      ok: false,
      error: 'Network error while verifying license. Please check your connection.',
    };
  }
}
