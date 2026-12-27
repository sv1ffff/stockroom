import { gql, session } from './api';
import { resetLiveClient } from './live';

export const DEMO_EMAIL = 'owner@nahas.test';
export const DEMO_PASSWORD = 'stockroom123';

/**
 * Sign the visitor into the seeded demo shop so the product is visible without
 * an account. The demo tenant is shared: the shell shows a banner and the data
 * can be reseeded at any time.
 */
export async function enterDemoShop() {
  const data = await gql<{ login: any }>(
    `mutation DemoLogin($input: LoginInput!) {
      login(input: $input) {
        accessToken
        refreshToken
        user { name role tenant { name slug } }
      }
    }`,
    { input: { email: DEMO_EMAIL, password: DEMO_PASSWORD } },
  );

  resetLiveClient();
  session.set({
    accessToken: data.login.accessToken,
    refreshToken: data.login.refreshToken,
    name: data.login.user.name,
    shop: data.login.user.tenant.name,
    role: data.login.user.role,
    demo: true,
  });
}
