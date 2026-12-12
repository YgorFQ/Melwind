/** Validate preferences accepted from the interface and from backup files. */
export function validPreference(name, value) {
  switch (name) {
    case 'theme': return ['light', 'dark', 'system'].includes(value);
    case 'volume': return typeof value === 'number' && value >= 0 && value <= 1;
    case 'shuffle': return typeof value === 'boolean';
    case 'repeat': return ['off', 'all', 'one'].includes(value);
    default: return false;
  }
}
