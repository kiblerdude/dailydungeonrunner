#!/usr/bin/env bash
# Deploys Daily Dungeon Runner: the production build, the stack (infra/template.yaml) in us-east-1, the static files,
# then a run of the daily job, which builds today's dungeon and renders the page.
#   DOMAIN=example.com HOSTED_ZONE_ID=Z123... ./deploy.sh
# Needs Node (npm ci), the AWS CLI v2 and credentials. The first deploy waits for the certificate (DNS validated in
# the hosted zone, a few minutes) and CloudFront (up to ~15 minutes).
set -euo pipefail
[ -d "/c/Program Files/nodejs" ] && export PATH="/c/Program Files/nodejs:$PATH"   # Windows: Node from its installer
cd "$(dirname "$0")"
: "${DOMAIN:?set DOMAIN}" "${HOSTED_ZONE_ID:?set HOSTED_ZONE_ID}"
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
STACK=${STACK:-daily-dungeon-runner}
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
ARTIFACTS=${ARTIFACTS:-daily-dungeon-runner-artifacts-$ACCOUNT}

npm ci --no-audit --no-fund
node tools/check.mjs 30          # the next month's dungeons can all be finished
node tools/check.mjs 30 --kids   # and the kids' dungeons (src/kids.js)
node tools/build.mjs

# the Lambdas' code goes up through a small artifacts bucket
if ! aws s3api head-bucket --bucket "$ARTIFACTS" 2>/dev/null; then
  aws s3api create-bucket --bucket "$ARTIFACTS" >/dev/null
  aws s3api put-public-access-block --bucket "$ARTIFACTS" --public-access-block-configuration \
    BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
fi
# the race channel's key: AppSync keeps one at most 365 days, so each deploy puts it 360 days on (to the hour, as it asks)
RACE_KEY_EXPIRES=$(( $(date +%s) / 3600 * 3600 + 360 * 86400 ))
aws cloudformation package --template-file infra/template.yaml --s3-bucket "$ARTIFACTS" --s3-prefix daily-dungeon-runner \
  --output-template-file dist/packaged.yaml >/dev/null
aws cloudformation deploy --template-file dist/packaged.yaml --stack-name "$STACK" \
  --capabilities CAPABILITY_IAM CAPABILITY_AUTO_EXPAND --no-fail-on-empty-changeset \
  --parameter-overrides DomainName="$DOMAIN" HostedZoneId="$HOSTED_ZONE_ID" RaceKeyExpires="$RACE_KEY_EXPIRES"

out() { aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
BUCKET=$(out SiteBucketName); FN=$(out DailyFunctionName)

# the static files: hashed names, kept a year; older ones stay for pages still open (index.html is the daily job's)
aws s3 sync dist/site "s3://$BUCKET" --exclude index.html --exclude favicon.svg --exclude robots.txt \
  --exclude sw.js --exclude manifest.webmanifest --exclude 'icon-*.png' \
  --cache-control "public, max-age=31536000, immutable"
# the app: the icons and manifest kept a day, the service worker checked every visit (so a new one takes over)
aws s3 sync dist/site "s3://$BUCKET" --exclude '*' --include 'icon-*.png' --cache-control "public, max-age=86400"
aws s3 cp dist/site/manifest.webmanifest "s3://$BUCKET/manifest.webmanifest" --content-type application/manifest+json \
  --cache-control "public, max-age=86400"
aws s3 cp dist/site/sw.js "s3://$BUCKET/sw.js" --content-type text/javascript --cache-control "no-cache"
aws s3 cp dist/site/favicon.svg "s3://$BUCKET/favicon.svg" --cache-control "public, max-age=86400"
aws s3 cp dist/site/robots.txt "s3://$BUCKET/robots.txt" --cache-control "public, max-age=86400"

# today's page, with this build's script in it
aws lambda invoke --function-name "$FN" --cli-binary-format raw-in-base64-out --payload '{}' dist/daily-result.json >/dev/null
cat dist/daily-result.json; echo
echo "Deployed: $(out Url)"
