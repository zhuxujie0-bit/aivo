# AIVO Public Media API

The AIVO API key is a server-side credential. Store it in your website
backend's environment variables. Never place it in browser JavaScript, mobile
app bundles, source control, or public screenshots.

## Create and rotate a key

1. Sign in to AIVO.
2. Open `API` in the left navigation.
3. Select `Generate key` or `Rotate key`.
4. Copy the complete `aivo_live_...` value immediately. AIVO stores only its
   SHA-256 hash and cannot display the complete value again.

Rotating a key revokes all older active keys for the same AIVO account.

## Environment

```bash
AIVO_API_BASE_URL=https://aivo.szyqai.com
AIVO_API_KEY=aivo_live_replace_with_your_key
```

## Submit a poster job

```bash
curl --request POST \
  "$AIVO_API_BASE_URL/api/v1/media/image-jobs" \
  --header "Authorization: Bearer $AIVO_API_KEY" \
  --header "Content-Type: application/json" \
  --header "Idempotency-Key: poster-$(date +%s)" \
  --data '{
    "operation": "poster",
    "request": {
      "prompt": "为一款高端咖啡机生成简洁的电商主图",
      "imageUrls": [],
      "aspectRatio": "1:1",
      "language": "zh-CN",
      "metadata": {
        "source": "partner-website"
      }
    }
  }'
```

The first submission returns `202`. Reusing the same `Idempotency-Key` returns
the original job with `200`, so a network retry does not create duplicate paid
generation jobs.

Supported aspect ratios are `1:1`, `4:5`, `16:9`, and `9:16`.
Each accepted poster job currently charges 20 AIVO credits. A failed provider
job is refunded automatically when its terminal status is retrieved.

## Poll a job

```bash
curl \
  "$AIVO_API_BASE_URL/api/v1/media/jobs/JOB_ID" \
  --header "Authorization: Bearer $AIVO_API_KEY"
```

Continue polling while `state` is `queued` or `running`. A completed job has
`state: "succeeded"` and returns its files in `result.outputUrls`.

## Cancel a job

```bash
curl --request POST \
  "$AIVO_API_BASE_URL/api/v1/media/jobs/JOB_ID/cancel" \
  --header "Authorization: Bearer $AIVO_API_KEY"
```

## Next.js server example

```ts
const baseUrl = process.env.AIVO_API_BASE_URL!;
const apiKey = process.env.AIVO_API_KEY!;

export async function createAivoPoster(prompt: string) {
  const response = await fetch(`${baseUrl}/api/v1/media/image-jobs`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": crypto.randomUUID(),
    },
    body: JSON.stringify({
      operation: "poster",
      request: {
        prompt,
        imageUrls: [],
        aspectRatio: "1:1",
        language: "zh-CN",
      },
    }),
  });

  const body = await response.json();
  if (!response.ok) {
    throw new Error(body.error ?? `AIVO request failed (${response.status})`);
  }
  return body;
}
```

## Reference images

Reference images must be public HTTPS URLs from hosts allowed by AIVO's
`AIVO_PUBLIC_MEDIA_INPUT_HOSTS` server configuration. Upload private product
images to an approved object-storage host before passing their URLs.
Requests without reference images use Seedream text-to-image. Requests with
one or more reference images automatically use the configured Seedream image
editing provider.

The service refreshes pending jobs in the background. If the provider reports
a terminal failure, AIVO automatically returns the charged credits even when
the calling website has stopped polling.

## Common errors

- `AIVO_API_KEY_INVALID`: missing, malformed, expired, or revoked key.
- `AIVO_API_SCOPE_DENIED`: key does not have the required operation scope.
- `AIVO_INSUFFICIENT_CREDITS`: the key owner's AIVO account has fewer than 20
  available credits (`HTTP 402`).
- `AIVO_IDEMPOTENCY_KEY_REQUIRED`: missing `Idempotency-Key` header.
- `AIVO_IDEMPOTENCY_CONFLICT`: the same `Idempotency-Key` was reused with a
  different request body.
- `AIVO_REQUEST_INVALID`: invalid request body, URL, or aspect ratio.
- `AIVO_CONFIGURATION_MISSING`: required AIVO provider configuration is absent.
