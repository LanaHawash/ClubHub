# Event invitation key rotation

The API writes an authenticated `v2.<key-id>.<iv>.<tag>.<ciphertext>` envelope. Version 1 rows remain readable with the secret that originally protected them. Both versions authenticate the event, registration, and registration generation. Version 2 also authenticates the key ID. QR payloads, normalized short codes, and client responses keep their existing formats.

## Configure and rotate

1. Choose an independent invitation secret with at least 32 characters from a cryptographically secure generator. Supply it through the deployment secret store in `EVENT_INVITATION_KEYRING`. The JSON shape is `{"activeKeyId":"<id>","keys":[{"id":"<id>","secret":"<secret>"}]}`. Use 1–16 keys with unique 1–32 character IDs made of ASCII letters, digits, hyphens, or underscores.
2. Before changing the current secret, include its exact value in the keyring. If `v2.default` rows have been issued, name the matching entry `default`. For pre-upgrade `v1` rows the ID is irrelevant, but the identical old secret must be present. If the API previously used the JWT fallback, retain that exact former JWT secret in the invitation keyring.
3. Install the expanded keyring on every process while keeping the existing key active. Verify old invitation detail responses and then switch the active ID everywhere. New rows use the active ID and current short-code HMAC. Existing rows keep their ciphertext, QR token, short code, issue time, and revocation state.
4. Retain previous keys while affected credentials must remain usable. During the retention period, short-code lookup can match the event-scoped digests under every retained key. Retire a key only after affected credentials have expired, been revoked, or passed a reviewed re-protection procedure. Version 1 rows have no visible key ID, so age or an ID query alone is insufficient to assess them. Never reuse an ID for different key material.

Without a configured keyring, the API uses `EVENT_INVITATION_SECRET` or the existing `JWT_ACCESS_SECRET` fallback under ID `default`. Configure the dedicated keyring before independently rotating JWT keys in deployments still using the fallback. Malformed keyrings fail closed. A retired or unknown key yields the existing generic invitation-unavailable response for an authorized owner.

The rollout needs no migration. The upgraded binary starts writing version 2 immediately, including with the default key. When introducing this binary, drain older serving processes before enabling writes on the upgraded fleet. Keep a version 2-capable build for subsequent rollback. To reverse an active-key switch, reactivate the old ID while retaining every key that issued a credential.
