# AWS setup (workstream C)

The whole demo runs offline with `AWS_MOCK=true` — you do **not** need AWS for the hackathon
spine. These steps are for swapping in real AWS (SI-1..SI-4) once access is available.

## 1. Account
- Prefer the **AWSome Build Hackathon** account / credit codes from the organizers.
- Otherwise create one at <https://aws.amazon.com> (free tier covers this workload).

## 2. Bedrock model access (SI-1 — the one AWS service we actually use)
1. Console → **Bedrock** → region **us-east-1** (best model availability).
2. **Model access** → **Manage model access** → enable an **Anthropic Claude** model.
   The default in `config.py` is `anthropic.claude-3-5-haiku-20241022-v1:0`.
3. Approval is usually instant to a few minutes.

## 3. Least-privilege credentials (NFR-SEC-5)
1. Console → **IAM** → **Users** → create `karobar-dev` (no console sign-in).
2. Attach an inline policy limited to what we call:
   - `bedrock:InvokeModel`
   - `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject` on `arn:aws:s3:::YOUR_BUCKET/*`
   - (stretch) `transcribe:StartTranscriptionJob`, `transcribe:GetTranscriptionJob`
3. Create an **access key** (use case: application outside AWS) and copy the ID + secret.

## 4. S3 bucket (SI-2)
Console → **S3** → create `karobar-media-demo` in the same region, block all public access.

## 5. Transcribe (SI-3, stretch only)
Verify `ur-PK` is supported in your region before relying on it; voice notes stay mock otherwise.

## 6. Wire it up
Put this in `backend/.env` (never commit it — it is gitignored):

```
AWS_MOCK=false
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
BEDROCK_MODEL_ID=anthropic.claude-3-5-haiku-20241022-v1:0
S3_BUCKET=karobar-media-demo
```

Check `GET /api/health` → `bedrock_available: true`. With `AWS_MOCK=true` everything falls back
to the rule-based parser and rules-based insights, and no AWS call is ever made.
