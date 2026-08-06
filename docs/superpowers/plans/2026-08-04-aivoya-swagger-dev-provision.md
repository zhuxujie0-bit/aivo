# DEPRECATED: AIVOYA Swagger and DEV Provisioning Plan

> Retired on 2026-08-06. Do not execute this historical plan.

This plan described a superseded authentication and rollout design. The active
AIVOYA integration uses an AIVO account API Key (`aivo_live_...`) supplied only
to AIVOYA's backend or Worker. It is billed to the account that owns that Key.

Use the current documents instead:

- [AIVOYA API catalog](../../aivoya-api-catalog.md)
- [AIVO account-key media API design](../specs/2026-08-06-aivoya-account-token-media-api-design.md)

For DEV enablement, use the current manual workflow from the `dev` branch with
the existing pinned ECS SSH prerequisites. It must not create a media task or
invoke a paid provider during its smoke check.
