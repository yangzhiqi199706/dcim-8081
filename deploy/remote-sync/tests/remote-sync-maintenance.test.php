<?php

require_once dirname(__DIR__) . '/src/services/RemoteSyncMaintenance.php';

function maintenanceAssertSame($expected, $actual, string $message): void
{
    if ($expected !== $actual) {
        throw new RuntimeException($message . ': ' . var_export($actual, true));
    }
}

maintenanceAssertSame(false, RemoteSyncMaintenance::shouldBlock('/CreateDmpageKey', false), 'inactive maintenance must not block');
maintenanceAssertSame(true, RemoteSyncMaintenance::shouldBlock('/CreateDmpageKey', true), 'business API must be blocked during sync');
maintenanceAssertSame(true, RemoteSyncMaintenance::shouldBlock('/api/local/savePage', true), 'file writes must be blocked during sync');
maintenanceAssertSame(false, RemoteSyncMaintenance::shouldBlock('/api/local/remoteSyncStatus', true), 'status polling must remain available');
maintenanceAssertSame(false, RemoteSyncMaintenance::shouldBlock('/api/local/remoteSyncStatus/', true), 'status polling with trailing slash must remain available');

echo "remote sync maintenance tests passed\n";
