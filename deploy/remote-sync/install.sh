#!/bin/sh

set -eu

PACKAGE_ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
APP_ROOT=${VIBUILDER_APP_ROOT:-/www/wwwroot/localhost_8086/wwwroot}
RUNTIME_ROOT=${VIBUILDER_SYNC_ROOT:-/www/wwwroot/.vibuilder-sync}
TIMESTAMP=$(date +%Y%m%d-%H%M%S)
BACKUP_ROOT="$RUNTIME_ROOT/deploy-backups/$TIMESTAMP"

if [ ! -d "$APP_ROOT/src/controllers" ] || [ ! -f "$APP_ROOT/src/routes.php" ]; then
    echo "Invalid VIBuilder backend root: $APP_ROOT" >&2
    exit 64
fi

mkdir -p "$BACKUP_ROOT" "$RUNTIME_ROOT/jobs" "$RUNTIME_ROOT/backups" "$RUNTIME_ROOT/known_hosts"
chown -R www:www "$RUNTIME_ROOT"
chmod 0770 "$RUNTIME_ROOT" "$RUNTIME_ROOT/jobs" "$RUNTIME_ROOT/backups" "$RUNTIME_ROOT/known_hosts"

backup_file() {
    source_path=$1
    relative_path=$2
    if [ -e "$source_path" ]; then
        mkdir -p "$BACKUP_ROOT/$(dirname -- "$relative_path")"
        cp -a "$source_path" "$BACKUP_ROOT/$relative_path"
    fi
}

backup_file "$APP_ROOT/src/routes.php" "app/src/routes.php"
backup_file "$APP_ROOT/src/bootstrap.php" "app/src/bootstrap.php"
backup_file "$APP_ROOT/src/controllers/RemoteSyncController.php" "app/src/controllers/RemoteSyncController.php"
backup_file "$APP_ROOT/src/services/RemoteSyncPolicy.php" "app/src/services/RemoteSyncPolicy.php"
backup_file "$APP_ROOT/src/services/RemoteSyncJobStore.php" "app/src/services/RemoteSyncJobStore.php"
backup_file "$APP_ROOT/src/services/RemoteSyncProcess.php" "app/src/services/RemoteSyncProcess.php"
backup_file "$APP_ROOT/src/services/RemoteSyncSsh.php" "app/src/services/RemoteSyncSsh.php"
backup_file "$APP_ROOT/src/services/RemoteSyncSnapshotValidator.php" "app/src/services/RemoteSyncSnapshotValidator.php"
backup_file "$APP_ROOT/src/services/RemoteSyncMaintenance.php" "app/src/services/RemoteSyncMaintenance.php"
backup_file "$APP_ROOT/scripts/remote-sync-worker.php" "app/scripts/remote-sync-worker.php"
backup_file "/etc/sudoers.d/vibuilder-remote-sync" "system/etc/sudoers.d/vibuilder-remote-sync"

mkdir -p "$APP_ROOT/src/services" "$APP_ROOT/scripts"
install -o root -g www -m 0640 "$PACKAGE_ROOT/src/controllers/RemoteSyncController.php" "$APP_ROOT/src/controllers/RemoteSyncController.php"
install -o root -g www -m 0640 "$PACKAGE_ROOT/src/services/RemoteSyncPolicy.php" "$APP_ROOT/src/services/RemoteSyncPolicy.php"
install -o root -g www -m 0640 "$PACKAGE_ROOT/src/services/RemoteSyncJobStore.php" "$APP_ROOT/src/services/RemoteSyncJobStore.php"
install -o root -g www -m 0640 "$PACKAGE_ROOT/src/services/RemoteSyncProcess.php" "$APP_ROOT/src/services/RemoteSyncProcess.php"
install -o root -g www -m 0640 "$PACKAGE_ROOT/src/services/RemoteSyncSsh.php" "$APP_ROOT/src/services/RemoteSyncSsh.php"
install -o root -g www -m 0640 "$PACKAGE_ROOT/src/services/RemoteSyncSnapshotValidator.php" "$APP_ROOT/src/services/RemoteSyncSnapshotValidator.php"
install -o root -g www -m 0640 "$PACKAGE_ROOT/src/services/RemoteSyncMaintenance.php" "$APP_ROOT/src/services/RemoteSyncMaintenance.php"
install -o root -g www -m 0750 "$PACKAGE_ROOT/scripts/remote-sync-worker.php" "$APP_ROOT/scripts/remote-sync-worker.php"

if ! grep -q 'VIBUILDER_REMOTE_SYNC_ROUTES' "$APP_ROOT/src/routes.php"; then
    printf '\n' >> "$APP_ROOT/src/routes.php"
    cat "$PACKAGE_ROOT/routes.snippet.php" >> "$APP_ROOT/src/routes.php"
fi

if ! grep -q 'VIBUILDER_REMOTE_SYNC_BOOTSTRAP' "$APP_ROOT/src/bootstrap.php"; then
    printf '\n' >> "$APP_ROOT/src/bootstrap.php"
    cat "$PACKAGE_ROOT/bootstrap.snippet.php" >> "$APP_ROOT/src/bootstrap.php"
fi

SUDOERS_TEMP="/etc/sudoers.d/.vibuilder-remote-sync.tmp.$$"
install -o root -g root -m 0440 "$PACKAGE_ROOT/vibuilder-remote-sync.sudoers" "$SUDOERS_TEMP"
/usr/sbin/visudo -cf "$SUDOERS_TEMP"
mv -f "$SUDOERS_TEMP" /etc/sudoers.d/vibuilder-remote-sync

php -l "$APP_ROOT/src/controllers/RemoteSyncController.php"
php -l "$APP_ROOT/src/services/RemoteSyncPolicy.php"
php -l "$APP_ROOT/src/services/RemoteSyncJobStore.php"
php -l "$APP_ROOT/src/services/RemoteSyncProcess.php"
php -l "$APP_ROOT/src/services/RemoteSyncSsh.php"
php -l "$APP_ROOT/src/services/RemoteSyncSnapshotValidator.php"
php -l "$APP_ROOT/src/services/RemoteSyncMaintenance.php"
php -l "$APP_ROOT/scripts/remote-sync-worker.php"
php -l "$APP_ROOT/src/routes.php"
php -l "$APP_ROOT/src/bootstrap.php"

echo "Remote sync backend installed"
echo "Deployment backup: $BACKUP_ROOT"
