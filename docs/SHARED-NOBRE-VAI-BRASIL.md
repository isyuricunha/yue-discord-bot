# Historical Vai Brasil! integration

Retired December 2026. Yue manages native support plans, payments and Discord roles. Vai Brasil! independently verifies the current member's roles using Discord OAuth2.

The former auxiliary API, shared mirror synchronization, partner routes and external workers are no longer supported. Do not restore these services or configure their credentials. The historical database table and migration chain remain intact for auditing; the current application does not consult the mirror for authorization, expiration or support goals.

Native support payments and webhooks are unchanged. See [deployment](DEPLOYMENT.md) and [architecture](ARCHITECTURE.md).
