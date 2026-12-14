import { COMPONENT_KIND } from '../src/constants.js';

export const COMPONENTS = Object.freeze([
  { id: 'api', name: 'API', kind: COMPONENT_KIND.API_HEALTH, env: 'PROBE_API_HEALTH_URL', maintenanceKey: 'api' },
  { id: 'panel', name: 'Panel', kind: COMPONENT_KIND.HTTP_OK, env: 'PROBE_PANEL_URL', maintenanceKey: 'panel' },
  { id: 'website', name: 'Website', kind: COMPONENT_KIND.HTTP_OK, env: 'PROBE_SITE_URL' },
  { id: 'whatsapp', name: 'WhatsApp OTP messages', kind: COMPONENT_KIND.MANUAL, listed: false },
]);
