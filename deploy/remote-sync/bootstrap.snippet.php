
if (!defined('VIBUILDER_REMOTE_SYNC_BOOTSTRAP')) {
    define('VIBUILDER_REMOTE_SYNC_BOOTSTRAP', true);
    require_once __DIR__ . '/services/RemoteSyncPolicy.php';
    require_once __DIR__ . '/services/RemoteSyncMaintenance.php';
    RemoteSyncMaintenance::register();
}
