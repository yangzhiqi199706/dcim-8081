
if (!defined('VIBUILDER_REMOTE_SYNC_ROUTES')) {
    define('VIBUILDER_REMOTE_SYNC_ROUTES', true);
    Flight::route('POST /api/local/remoteSyncPreflight', array('RemoteSyncController', 'preflight'));
    Flight::route('POST /api/local/remoteSyncStart', array('RemoteSyncController', 'start'));
    Flight::route('POST /api/local/remoteSyncStatus', array('RemoteSyncController', 'status'));
}
