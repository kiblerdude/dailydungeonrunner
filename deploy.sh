#!/usr/bin/env bash
# Deploys Daily Dungeon: the stack (infra/template.yaml) in us-east-1, then the site's files, then a cache refresh.
#   DOMAIN=example.com HOSTED_ZONE_ID=Z123... ./deploy.sh
# Needs the AWS CLI v2 with credentials. The first deploy waits for the certificate (DNS validated in the hosted
# zone, a few minutes) and CloudFront (up to ~15 minutes).
set -euo pipefail
cd "$(dirname "$0")"
: "${DOMAIN:?set DOMAIN}" "${HOSTED_ZONE_ID:?set HOSTED_ZONE_ID}"
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
STACK=${STACK:-daily-dungeon}
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
ARTIFACTS=${ARTIFACTS:-daily-dungeon-artifacts-$ACCOUNT}

# the Lambda's code goes up through a small artifacts bucket
if ! aws s3api head-bucket --bucket "$ARTIFACTS" 2>/dev/null; then
  aws s3api create-bucket --bucket "$ARTIFACTS" >/dev/null
  aws s3api put-public-access-block --bucket "$ARTIFACTS" --public-access-block-configuration \
    BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
fi
mkdir -p build
aws cloudformation package --template-file infra/template.yaml --s3-bucket "$ARTIFACTS" --s3-prefix daily-dungeon \
  --output-template-file build/packaged.yaml >/dev/null
aws cloudformation deploy --template-file build/packaged.yaml --stack-name "$STACK" \
  --capabilities CAPABILITY_IAM CAPABILITY_AUTO_EXPAND --no-fail-on-empty-changeset \
  --parameter-overrides DomainName="$DOMAIN" HostedZoneId="$HOSTED_ZONE_ID"

out() { aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
BUCKET=$(out SiteBucketName); DIST=$(out DistributionId)

# the site: the page and its files cached 5 minutes (a deploy refreshes them right away), check.html left out
aws s3 sync site "s3://$BUCKET" --delete --exclude check.html --cache-control "public, max-age=300"
aws cloudfront create-invalidation --distribution-id "$DIST" --paths "/*" >/dev/null
echo "Deployed: $(out Url)"
