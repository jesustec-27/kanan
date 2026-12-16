import { defineAuth } from '@aws-amplify/backend';

/**
 * Login por correo. El grupo `admin` es el único que puede cambiar el estado de
 * un aviso (ver la regla `allow.group('admin')` en data/resource.ts).
 */
export const auth = defineAuth({
  loginWith: {
    email: true,
  },
  groups: ['admin'],
});
