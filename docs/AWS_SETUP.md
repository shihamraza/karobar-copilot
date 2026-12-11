# AWS setup (workstream C)

The whole demo runs offline with `AWS_MOCK=true` — you do **not** need AWS for the hackathon
spine. These steps are for swapping in real AWS (SI-1..SI-4) once access is available.

## 1. Account
- Prefer the **AWSome Build Hackathon** account / credit codes from the organizers.
- Otherwise create one at <https://aws.amazon.com> (free tier covers this workload).

## 2. Bedrock model access (SI-1 — the one AWS service we actually use)
1. Console → **Bedrock** → region **us-east-1** (best model availability).
2. **Model access** → **Manage model access** → enable **Amazon Nova Lite** (this account has no Claude
   access). Copy the exact model ID from the console, e.g. `us.amazon.nova-lite-v1:0`.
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
Transcribe has no Urdu, so voice notes are English-only (`TRANSCRIBE_LANGUAGE_CODES=en-US`).

## 6. Wire it up
Put this in `backend/.env` (never commit it — it is gitignored):

```
AWS_MOCK=false
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
BEDROCK_MODEL_ID=us.amazon.nova-lite-v1:0   # paste the exact ID from the console
S3_BUCKET=karobar-media-demo
```

Then run `cd backend && .venv\Scripts\python -m app.aws.check`: it does one Bedrock parse, one
insights call and one S3 upload and prints what worked. Also `GET /api/health` → `bedrock_available: true`. With `AWS_MOCK=true` everything falls back
to the rule-based parser and rules-based insights, and no AWS call is ever made.
