// Carries settings saved by builds published as "S3CC Organizer" over to the
// current "S3CC Manager" keys. Runs before the other modules read storage.
const KEY_MIGRATIONS = [
  ["s3cc-organizer-preferences-v1", "s3cc-manager-preferences-v1"],
  ["s3cc-organizer-language", "s3cc-manager-language"],
];

try {
  for (const [legacyKey, currentKey] of KEY_MIGRATIONS) {
    const legacyValue = localStorage.getItem(legacyKey);
    if (legacyValue === null) continue;
    if (localStorage.getItem(currentKey) === null) {
      let value = legacyValue;
      if (currentKey === "s3cc-manager-preferences-v1") {
        try {
          const parsed = JSON.parse(legacyValue);
          if (parsed && typeof parsed === "object" && parsed.tab === "organizer") {
            parsed.tab = "manager";
            value = JSON.stringify(parsed);
          }
        } catch (_) { /* keep the raw value */ }
      }
      localStorage.setItem(currentKey, value);
    }
    localStorage.removeItem(legacyKey);
  }
} catch (_) {
  // Storage can be unavailable in some preview contexts; defaults apply.
}
