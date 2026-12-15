#!/bin/sh

set -eu

if [ "$#" -ne 1 ]; then
    echo "Usage: $0 /www/wwwroot/.vibuilder-sync/deploy-backups/YYYYMMDD-HHMMSS" >&2
    exit 64
fi

BACKUP_ROOT=$1
APP_ROOT=${VIBUILDER_APP_ROOT:-/www/wwwroot/localhost_8086/wwwroot}

case "$BACKUP_ROOT" in
    /www/wwwroot/.vibuilder-sync/deploy-backups/*) ;;
    *)
        echo "Rejected backup path: $BACKUP_ROOT" >&2
        exit 64
        ;;
esac

if [ ! -f "$BACKUP_ROOT/app/src/routes.php" ] || [ ! -f "$BACKUP_ROOT/app/src/bootstrap.php" ]; then
    echo "Deployment backup is incomplete" >&2
    exit 66
fi

cp -a "$BACKUP_ROOT/app/src/routes.php" "$APP_ROOT/src/routes.php"
cp -a "$BACKUP_ROOT/app/src/bootstrap.php" "$APP_ROOT/src/bootstrap.php"

for relative_path in \
    src/controllers/RemoteSyncController.php \
    src/services/RemoteSyncPolicy.php \
    src/services/RemoteSyncJobStore.php \
    src/services/RemoteSyncProcess.php \
    src/services/RemoteSyncSsh.php \
    src/services/RemoteSyncSnapshotValidator.php \
    src/services/RemoteSyncMaintenance.php \
    scripts/remote-sync-worker.php
do
    if [ -f "$BACKUP_ROOT/app/$relative_path" ]; then
        cp -a "$BACKUP_ROOT/app/$relative_path" "$APP_ROOT/$relative_path"
    else
        rm -f "$APP_ROOT/$relative_path"
    fi
done

if [ -f "$BACKUP_ROOT/system/etc/sudoers.d/vibuilder-remote-sync" ]; then
    cp -a "$BACKUP_ROOT/system/etc/sudoers.d/vibuilder-remote-sync" /etc/sudoers.d/vibuilder-remote-sync
else
    rm -f /etc/sudoers.d/vibuilder-remote-sync
fi

php -l "$APP_ROOT/src/routes.php"
php -l "$APP_ROOT/src/bootstrap.php"
echo "Remote sync backend restored from $BACKUP_ROOT"
