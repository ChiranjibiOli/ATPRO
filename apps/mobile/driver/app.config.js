// Build settings are specific to the Driver app. Keep credentials outside the repo.
module.exports = ({ config }) => {
  const id = process.env.ATPRO_DRIVER_PROJECT_ID ?? config.extra?.eas?.projectId;
  const file = process.env.ATPRO_GOOGLE_SERVICES_FILE;
  return {
    ...config,
    extra: { ...config.extra, ...(id ? { eas: { projectId: id } } : {}) },
    android: { ...config.android, ...(file ? { googleServicesFile: file } : {}) },
    plugins: [...(config.plugins ?? []), 'expo-notifications'],
  };
};
