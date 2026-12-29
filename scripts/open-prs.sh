#!/usr/bin/env bash
# Opens one pull request per line of .drafts/manifest.tsv. Runs in GitHub Actions only.
set -euo pipefail
[ -s .drafts/manifest.tsv ] || { echo "nothing to open"; exit 0; }

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
base=$(git rev-parse HEAD)

while IFS=$'\t' read -r branch file body title; do
  git switch --quiet --create "$branch" "$base"
  git add -- "$file"
  git commit --quiet -m "$title"
  git push --quiet origin "$branch"
  gh pr create --base main --head "$branch" --title "$title" --body-file "$body" </dev/null
done < .drafts/manifest.tsv
