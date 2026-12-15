#!/bin/sh
# Install complete system assets while retaining site data and endpoint settings.
set -eu
BASE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
MODE=${1:-}
DEFAULT_TARGET=/dcim/admin/localhost_8086/wwwroot/public/VIBuilder
BACKUP=
LOCK=
ACTIVE=0
die() { echo "ERROR: $*" >&2; exit 1; }
safe_path() {
  case "$1" in
    index.html|login.html|runtime-endpoints.js|asset-manifest.json|service-worker.js|.htaccess) ;;
    static/*|Images/icon/*|Images/dcim/*|css/*|js/*|precache-manifest.*.js) ;;
    *) die "Unsupported system path: $1" ;;
  esac
  case "/$1/" in *'/../'*|*'/./'*|*'//'*) die "Unsafe path: $1" ;; esac
  case "$1" in *[!a-zA-Z0-9_./\ \(\)~-]*) die "Unsupported filename: $1" ;; esac
}
no_links() {
  check=$1
  while [ "$check" != / ] && [ "$check" != . ]; do
    [ ! -L "$check" ] || die "Symlink refused: $check"
    check=${check%/*}
    [ -n "$check" ] || check=/
  done
}
validate_target() {
  case "$TARGET" in /*/public/VIBuilder) ;; *) die "Target must be an absolute path ending /public/VIBuilder" ;; esac
  case "$TARGET/" in *'/../'*|*'/./'*|*'//'*) die "Unsafe target" ;; esac
  no_links "$TARGET"
}
restore() {
  last_parent=
  while IFS= read -r rel; do
    safe_path "$rel"
    no_links "$TARGET/$rel"
    if [ -f "$BACKUP/files/$rel" ]; then
      parent=${rel%/*}
      [ "$parent" != "$rel" ] || parent=.
      if [ "$parent" != "$last_parent" ]; then
        mkdir -p -- "$TARGET/$parent" || return 1
        last_parent=$parent
      fi
      cp -p -- "$BACKUP/files/$rel" "$TARGET/$rel.vibuilder-tmp" || return 1
      mv -f -- "$TARGET/$rel.vibuilder-tmp" "$TARGET/$rel" || return 1
    else
      rm -f -- "$TARGET/$rel" "$TARGET/$rel.vibuilder-tmp" || return 1
    fi
  done < "$BACKUP/changed-files.txt"
}
finish() {
  result=$?
  trap - EXIT HUP INT TERM
  if [ "$ACTIVE" = 1 ]; then
    echo "Installation failed; restoring $BACKUP" >&2
    restore || { echo "Automatic restore failed; keep backup: $BACKUP" >&2; result=1; }
  fi
  if [ -n "$LOCK" ]; then
    rm -f -- "$LOCK/manifest-files.txt"
    rmdir -- "$LOCK" 2>/dev/null || true
  fi
  exit "$result"
}
case "$MODE" in
  install) TARGET=${2:-$DEFAULT_TARGET} ;;
  rollback)
    BACKUP=${2:-}; TARGET=${3:-$DEFAULT_TARGET}
    case "$BACKUP" in /*) ;; *) die "Absolute backup path required" ;; esac
    ;;
  *) die "Usage: sh update.sh install [TARGET] | rollback BACKUP [TARGET]" ;;
esac
validate_target
mkdir -p -- "$(dirname -- "$TARGET")"
candidate_lock="$(dirname -- "$TARGET")/.vibuilder-update.lock"
mkdir -- "$candidate_lock" 2>/dev/null || die "Another update is active: $candidate_lock"
LOCK=$candidate_lock
trap finish EXIT
trap 'exit 1' HUP INT TERM
if [ "$MODE" = rollback ]; then
  no_links "$BACKUP"
  [ -f "$BACKUP/complete" ] || die "Backup is incomplete"
  [ "$(cat "$BACKUP/target.txt")" = "$TARGET" ] || die "Backup belongs to another target"
  while IFS= read -r rel; do
    safe_path "$rel"
    no_links "$TARGET/$rel"
    no_links "$BACKUP/files/$rel"
    [ ! -e "$TARGET/$rel.vibuilder-tmp" ] && [ ! -L "$TARGET/$rel.vibuilder-tmp" ] || die "Temporary path already exists: $rel"
  done < "$BACKUP/changed-files.txt"
  if [ -s "$BACKUP/original.sha256" ]; then
    (cd -- "$BACKUP/files" && sha256sum -c ../original.sha256 >/dev/null) || die "Backup checksum failed"
  fi
  restore
  echo "Rollback complete: $TARGET"
  exit 0
fi
[ -f "$BASE/files.txt" ] && [ -f "$BASE/manifest.sha256" ] || die "Package metadata missing"
# Validate the manifest itself against the exact ordered payload inventory.
sed 's/^[a-f0-9]*  //' "$BASE/manifest.sha256" > "$LOCK/manifest-files.txt"
cmp -s "$BASE/files.txt" "$LOCK/manifest-files.txt" || die "Manifest inventory differs"
rm -f -- "$LOCK/manifest-files.txt"
while IFS= read -r rel; do
  safe_path "$rel"
  no_links "$BASE/VIBuilder/$rel"
  no_links "$TARGET/$rel"
  [ -f "$BASE/VIBuilder/$rel" ] || die "Missing payload: $rel"
  [ ! -e "$TARGET/$rel" ] || [ -f "$TARGET/$rel" ] || die "Target is not a regular file: $rel"
  [ ! -e "$TARGET/$rel.vibuilder-tmp" ] || die "Temporary path already exists: $rel"
  [ ! -L "$TARGET/$rel.vibuilder-tmp" ] || die "Temporary path is a symlink: $rel"
done < "$BASE/files.txt"
(cd -- "$BASE/VIBuilder" && sha256sum -c ../manifest.sha256 >/dev/null) || die "Package checksum failed"
backup_root="$(dirname -- "$TARGET")/.vibuilder-backups"
no_links "$backup_root"
mkdir -p -- "$backup_root"
BACKUP="$backup_root/$(date +%Y%m%d-%H%M%S)-$$"
mkdir -- "$BACKUP"
mkdir -- "$BACKUP/files"
printf '%s\n' "$TARGET" > "$BACKUP/target.txt"
: > "$BACKUP/changed-files.txt"
: > "$BACKUP/original.sha256"
last_parent=
while IFS= read -r rel; do
  if [ "$rel" = runtime-endpoints.js ] && [ -f "$TARGET/$rel" ]; then continue; fi
  printf '%s\n' "$rel" >> "$BACKUP/changed-files.txt"
  if [ -f "$TARGET/$rel" ]; then
    parent=${rel%/*}
    [ "$parent" != "$rel" ] || parent=.
    if [ "$parent" != "$last_parent" ]; then
      mkdir -p -- "$BACKUP/files/$parent"
      last_parent=$parent
    fi
    cp -p -- "$TARGET/$rel" "$BACKUP/files/$rel"
  fi
done < "$BASE/files.txt"
(cd -- "$BACKUP/files" && find . -type f -exec sha256sum {} +) > "$BACKUP/original.sha256"
if [ -f "$TARGET/runtime-endpoints.js" ]; then
  sed '/  runtime-endpoints.js$/d' "$BASE/manifest.sha256" > "$BACKUP/installed.sha256"
else
  cp -- "$BASE/manifest.sha256" "$BACKUP/installed.sha256"
fi
touch "$BACKUP/complete"
ACTIVE=1
last_parent=
while IFS= read -r rel; do
  parent=${rel%/*}
  [ "$parent" != "$rel" ] || parent=.
  if [ "$parent" != "$last_parent" ]; then
    mkdir -p -- "$TARGET/$parent"
    last_parent=$parent
  fi
  cp -- "$BASE/VIBuilder/$rel" "$TARGET/$rel.vibuilder-tmp"
  chmod 644 "$TARGET/$rel.vibuilder-tmp"
  mv -f -- "$TARGET/$rel.vibuilder-tmp" "$TARGET/$rel"
done < "$BACKUP/changed-files.txt"
(cd -- "$TARGET" && sha256sum -c "$BACKUP/installed.sha256" >/dev/null) || die "Installed checksum failed"
ACTIVE=0
echo "Installation complete: $TARGET"
echo "Backup: $BACKUP"
echo "Rollback: sh $BASE/update.sh rollback $BACKUP $TARGET"
