#!/usr/bin/env bash
set -euo pipefail

: "${RELEASE_TAG:?}"
: "${DEFAULT_BRANCH:?}"
: "${GITHUB_OUTPUT:?}"

git check-ref-format "refs/tags/$RELEASE_TAG"
git check-ref-format "refs/heads/$DEFAULT_BRANCH"
workflow_commit=$(git rev-parse HEAD)
git fetch --no-tags origin \
  "+refs/heads/$DEFAULT_BRANCH:refs/remotes/origin/$DEFAULT_BRANCH" \
  "+refs/tags/$RELEASE_TAG:refs/tags/$RELEASE_TAG"

old_tag=$(git rev-parse "refs/tags/$RELEASE_TAG")
tag_commit=$(git rev-parse "refs/tags/$RELEASE_TAG^{commit}")
branch_commit=$(git rev-parse "refs/remotes/origin/$DEFAULT_BRANCH")
if [[ "$tag_commit" != "$workflow_commit" ]]; then
  echo "::error::The remote tag has changed since the workflow started."
  exit 1
fi
if [[ "$tag_commit" != "$branch_commit" ]]; then
  echo "::error::Release tags must point to the current default branch tip."
  exit 1
fi

git checkout --detach "$tag_commit"
node scripts/release-metadata.js prepare "$RELEASE_TAG"
npm ci
npm run check
npm test

if ! git diff --quiet -- README.md package.json package-lock.json; then
  git config user.name 'github-actions[bot]'
  git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
  git add README.md package.json package-lock.json
  git commit -m "Prepare release $RELEASE_TAG"
  git push --atomic \
    "--force-with-lease=refs/heads/$DEFAULT_BRANCH:$branch_commit" \
    "--force-with-lease=refs/tags/$RELEASE_TAG:$old_tag" \
    origin "HEAD:refs/heads/$DEFAULT_BRANCH" "HEAD:refs/tags/$RELEASE_TAG"
fi
