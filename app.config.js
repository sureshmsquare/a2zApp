const PRODUCTION_API_BASE_URL = 'https://api.retaila2z.com/api';

function isReleaseBuild() {
  return (
    process.env.NODE_ENV === 'production' ||
    process.env.EAS_BUILD_PROFILE === 'production' ||
    process.env.EXPO_PUBLIC_APP_ENV === 'production'
  );
}

function isLocalOrLanHttpUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '10.0.2.2' ||
      /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host) ||
      host.endsWith('.local')
    );
  } catch {
    return false;
  }
}

function resolveConfiguredApiBaseUrl() {
  const configured = String(process.env.EXPO_PUBLIC_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (!configured) {
    return PRODUCTION_API_BASE_URL;
  }

  if (configured.startsWith('https://')) {
    return configured;
  }

  // Only allow localhost / LAN HTTP URLs during non-release development
  if (!isReleaseBuild() && isLocalOrLanHttpUrl(configured)) {
    return configured;
  }

  if (isReleaseBuild()) {
    throw new Error(
      `Release builds require an HTTPS EXPO_PUBLIC_API_BASE_URL. Received: "${configured}"`
    );
  }

  throw new Error(
    `Invalid EXPO_PUBLIC_API_BASE_URL "${configured}". Use HTTPS or a localhost/LAN HTTP URL for dev.`
  );
}

function mergePlugins(basePlugins = [], overrides = []) {
  const getPluginName = (entry) => (Array.isArray(entry) ? entry[0] : entry);
  const overrideMap = new Map(overrides.map((entry) => [getPluginName(entry), entry]));
  const result = [];
  const seen = new Set();

  for (const entry of basePlugins) {
    const name = getPluginName(entry);
    if (seen.has(name)) continue;
    seen.add(name);
    result.push(overrideMap.has(name) ? overrideMap.get(name) : entry);
  }

  for (const entry of overrides) {
    const name = getPluginName(entry);
    if (!seen.has(name)) {
      seen.add(name);
      result.push(entry);
    }
  }

  return result;
}

export default ({ config }) => {
  const apiBaseUrl = resolveConfiguredApiBaseUrl();

  return {
    ...config,
    name: 'RetailA2Z',
    slug: 'a2zApp',
    extra: {
      ...(config.extra || {}),
      apiBaseUrl,
    },
    ios: {
      ...(config.ios || {}),
      infoPlist: {
        ...(config.ios?.infoPlist || {}),
        NSFaceIDUsageDescription:
          'Allow RetailA2Z to unlock your workspace using Face ID.',
      },
    },
    plugins: mergePlugins(config.plugins || [], [
      'expo-font',
      [
        'expo-secure-store',
        {
          configureAndroidBackup: true,
        },
      ],
      [
        'expo-local-authentication',
        {
          faceIDPermission: 'Allow RetailA2Z to unlock your workspace using Face ID.',
        },
      ],
    ]),
  };
};
