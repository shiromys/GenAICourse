# Application Nexus integration (spec v5)

Base address: `https://www.genaicourse.io/api/support/v1` — `Authorization: Bearer <SUPPORT_API_KEY>`

## Endpoints
| Method | Path | Notes |
|---|---|---|
| GET | /health, /manifest, /status | |
| GET | /tickets | status, assignee, updated_since, q, limit, cursor |
| GET, PATCH | /tickets/{id} | PATCH: status, priority, assignee |
| POST | /tickets/{id}/messages | `{type: "reply"\|"note", body_text}`; a reply is emailed |
| GET | /users?email=, /users/{id}, /users/{id}/tickets | ids starting `c-` are contacts with no account |
| GET | /users/{id}/activity, /billing, /billing/events, /sections | read only |
| POST | /users/{id}/actions | `{action: "resend_verification"\|"send_password_reset"}` |

POST and PATCH accept `Idempotency-Key`. Errors: `{"error":{"code","message"}}`.

## Webhooks
`{event, app, timestamp, id, ticket_id?}` with `X-Signature` = hex HMAC-SHA256 of the raw body.
Events: ticket.created, ticket.updated, message.created, user.deleted.

## Settings (Railway variables)
| Variable | Purpose |
|---|---|
| SUPPORT_API_KEY | Required. 16+ characters. SUPPORT_API_KEY_PREVIOUS allows rotation |
| NEXUS_WEBHOOK_URL, NEXUS_WEBHOOK_SECRET | From the Nexus, after adding the app |
| NEXUS_WEBHOOK_SIGNATURE_PREFIX | Only if the Nexus expects `sha256=` |
| SUPPORT_INBOUND_DOMAIN, RESEND_INBOUND_WEBHOOK_SECRET | Email capture (optional) |

## Email capture setup
1. In Resend, add a subdomain such as `reply.genaicourse.io` with receiving enabled, and add the MX record it shows. Use a subdomain so info@genaicourse.io is not affected.
2. In Resend, add a webhook for `email.received` to `https://www.genaicourse.io/api/support/inbound`.
3. Set the two variables above to the subdomain and the webhook's signing secret.

Mail from genaicourse.io addresses and automatic replies is ignored.

## Limits
- Payment method type and failed card attempts stay in Stripe and are not reported.
- Activity history starts at deployment (sign-up and last sign-in are shown for older accounts).
- Receipt send time is recorded from deployment onwards.

## Admin panel

Admin → Operations → Nexus sets the API key, webhook URL and secret, signature format, email capture and limits.
Values saved there take priority over the environment variables. Secrets are encrypted with a key derived from
`SETTINGS_ENCRYPTION_KEY` (or `JWT_SECRET`); if that changes, enter the secrets again.
