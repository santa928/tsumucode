#!/usr/bin/env bash
# Invoked only by the manually dispatched, main-owned preflight workflow.
set -euo pipefail
umask 077
pin=1ebe69f84df3a3992da8eda104498f15b15f53d9
node_image=node:24.18.0-bookworm-slim@sha256:cb4e8f7c443347358b7875e717c29e27bf9befc8f5a26cf18af3c3dec80e58c5
image=tsumucode-movement-preflight
scratch="${RUNNER_TEMP:?}/react-movement-preflight"
checkout="${GITHUB_WORKSPACE:?}"
clone="$scratch/subject"
stage=identity
trap 'echo "Preflight failed at $stage" >&2' ERR
[[ "$PR_NUMBER" =~ ^[1-9][0-9]{0,8}$ && "$HEAD_SHA" =~ ^[0-9a-f]{40}$ ]]
[[ "$GITHUB_SHA" =~ ^[0-9a-f]{40}$ && "$(git -C "$checkout" rev-parse HEAD)" == "$GITHUB_SHA" ]]
export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null GIT_NO_REPLACE_OBJECTS=1 GIT_TERMINAL_PROMPT=0
export GIT_LFS_SKIP_SMUDGE=1
sandbox=(--rm --user "$(id -u):$(id -g)" --read-only --cap-drop ALL --security-opt no-new-privileges --tmpfs /tmp:rw,nosuid,nodev --pids-limit 256)
git_env=(-e GIT_CONFIG_COUNT=1 -e GIT_CONFIG_KEY_0=safe.directory -e GIT_CONFIG_VALUE_0=/workspace -e GIT_OPTIONAL_LOCKS=0 -e GIT_NO_REPLACE_OBJECTS=1 -e GIT_NO_LAZY_FETCH=1)
subject=(-v "$checkout/scripts/preflight/subject.mjs:/checks/subject.mjs:ro")

resolve() {
  docker run "${sandbox[@]}" "${subject[@]}" "$node_image" node /checks/subject.mjs resolve "$PR_NUMBER" "$HEAD_SHA" "$GITHUB_SHA"
}

case "${1:-}" in
admit)
  resolve >/dev/null 2>&1
  ;;
reader)
  # Fresh runner. Only trusted main and the immutable reader exist before the credentialed step.
  stage=reader
  mkdir -m 700 "$scratch" "$scratch/archives"
  git init --quiet --bare "$scratch/reader.git"
  git -C "$scratch/reader.git" fetch --quiet --depth=1 --no-tags https://github.com/santa928/tsumucode.git "$pin" 2>/dev/null
  git -C "$scratch/reader.git" cat-file blob "$pin:scripts/release/v2/recordedArchiveTransport.ts" > "$scratch/downloader.mts"
  echo "413d1ca0e764f5fad032e73194d6b4e12861aea2ebd0a28e50ca8e567ee85995  $scratch/downloader.mts" | sha256sum --status -c
  chmod 400 "$scratch/downloader.mts"
  ;;
prepare)
  resolve > "$scratch/admission.json" 2>/dev/null
  ref=$(jq -er '.headRef' "$scratch/admission.json")
  stage=source
  git clone --quiet --no-checkout https://github.com/santa928/tsumucode.git "$clone" 2>/dev/null
  git -C "$clone" fetch --quiet --no-recurse-submodules --update-head-ok origin \
    '+refs/heads/main:refs/heads/main' '+refs/heads/*:refs/remotes/origin/*' \
    "+refs/pull/$PR_NUMBER/head:refs/pull/$PR_NUMBER/head" '+refs/tags/*:refs/tags/*' 2>/dev/null
  mkdir "$scratch/verifier" "$scratch/inputs"
  # All build instructions, dependencies, compiler and release checks come from this reviewed object.
  git -C "$clone" archive "$pin" | tar -xp -C "$scratch/verifier"
  stage=image
  docker build --no-cache --target development --tag "$image" "$scratch/verifier" >/dev/null 2>&1
  stage=projection
  cp -R "$scratch/verifier/docs/quality" "$scratch/quality"
  docker run "${sandbox[@]}" --network none "${subject[@]}" \
    -v "$clone:/subject" -v "$scratch/quality:/quality" \
    "$image" node /checks/subject.mjs project "$PR_NUMBER" "$HEAD_SHA" "$GITHUB_SHA" "$ref" /subject /quality >/dev/null 2>&1
  stage=live-parent
  docker run "${sandbox[@]}" "${git_env[@]}" \
    -v "$clone/.git:/workspace/.git:ro" -v "$scratch/inputs:/workspace/.release-v2" \
    "$image" node --import tsx scripts/release/v2/cli.ts baseline --repository santa928/tsumucode \
    --site-url https://santa928.github.io/tsumucode/ --output .release-v2/baseline.json >/dev/null 2>&1
  ;;
download)
  stage=history-acquisition
  # This process sees only the fixed downloader and its empty output directory.
  docker run "${sandbox[@]}" -e GH_TOKEN -v "$scratch/downloader.mts:/download.mts:ro" \
    -v "$scratch/archives:/archives" "$node_image" node /download.mts >/dev/null 2>&1
  ;;
verify)
  stage=offline-verification
  status=0
  docker run "${sandbox[@]}" --network none "${git_env[@]}" \
    -v "$clone/.git:/workspace/.git:ro" -v "$scratch/quality:/workspace/docs/quality:ro" \
    -v "$scratch/inputs:/workspace/.release-v2" -v "$scratch/archives:/archives:ro" \
    -v "$checkout/scripts/preflight/verify.mts:/workspace/.preflight-verify.mts:ro" \
    "$image" node --import tsx .preflight-verify.mts > "$scratch/result" 2>/dev/null || status=$?
  stage=recheck-subject
  resolve > "$scratch/final-admission.json" 2>/dev/null
  cmp -s "$scratch/admission.json" "$scratch/final-admission.json"
  stage=report
  # Only the reviewed, closed result schema may reach the Actions log.
  docker run "${sandbox[@]}" --network none -v "$scratch/result:/result:ro" \
    -v "$checkout/scripts/preflight/report.mjs:/report.mjs:ro" \
    "$node_image" node /report.mjs /result "$status" "$GITHUB_SHA" "$HEAD_SHA"
  ;;
*) exit 2 ;;
esac
